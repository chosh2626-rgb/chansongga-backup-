// 찬송가 퀴즈 게임 API (Vercel 서버리스 함수)
// 모든 요청: POST /api/game  { action, ... }
const crypto = require("crypto");
const { hymns, extraTitles } = require("../data/hymns");
const db = require("../lib/store");

const AGE_GROUPS = ["30대 미만", "40대", "50대", "60대", "70대", "80대 이상"];
const TIME_LIMIT = Number(process.env.TIME_LIMIT || 20); // 문제당 제한 시간(초)
const LEAD_MS = 3000; // 문제 시작 전 3,2,1 준비 시간
const TTL = 6 * 3600; // 방 보관 시간(초)

const K = {
  room: (c) => `hq:room:${c}`,
  players: (c) => `hq:room:${c}:players`,
  ans: (c, i) => `hq:room:${c}:ans:${i}`,
  lock: (c, i) => `hq:room:${c}:lock:${i}`,
};
const fail = (msg, status = 400) => { const e = new Error(msg); e.status = status; throw e; };
const rand = () => crypto.randomBytes(12).toString("hex");
const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const qid = (room) => `${room.round || 0}-${room.qIndex}`; // 회차-문제번호
const hymnByNo = (no) => hymns.find((h) => h.no === no);

function buildQuestions(count) {
  const allTitles = [...hymns.map((h) => h.title), ...extraTitles];
  return shuffle(hymns).slice(0, count).map((h) => {
    const options = shuffle([h.title, ...shuffle(allTitles.filter((t) => t !== h.title)).slice(0, 3)]);
    return { no: h.no, options, correct: options.indexOf(h.title) };
  });
}

async function loadRoom(code) {
  const room = await db.get(K.room(code));
  if (!room) fail("방을 찾을 수 없어요. QR을 다시 찍어 주세요.", 404);
  return room;
}
async function saveRoom(room) { await db.set(K.room(room.code), room, { ex: TTL }); }
async function hostRoom(q) {
  const room = await loadRoom(q.code);
  if (!q.token || q.token !== room.token) fail("진행자 권한이 없어요.", 403);
  return room;
}
const sortPlayers = (obj) => Object.entries(obj || {}).map(([key, p]) => ({ key, name: p.name, age: p.age, score: p.score }))
  .sort((a, b) => b.score - a.score);

async function startQuestion(room, index) {
  room.state = "question"; room.qIndex = index; room.qStart = Date.now() + LEAD_MS; room.reveal = null;
  await saveRoom(room);
}

async function reveal(room) {
  if (room.state !== "question") return room;
  const got = await db.set(K.lock(room.code, qid(room)), 1, { nx: true, ex: TTL });
  if (!got) return loadRoom(room.code); // 다른 요청이 이미 정답 공개 중
  const q = room.questions[room.qIndex];
  const hymn = hymnByNo(q.no);
  const players = (await db.hgetall(K.players(room.code))) || {};
  const answers = (await db.hgetall(K.ans(room.code, qid(room)))) || {};
  const correctOnes = Object.entries(answers).filter(([, a]) => a.choice === q.correct).sort((x, y) => x[1].time - y[1].time);
  const points = {}; const changed = {};
  correctOnes.forEach(([key, a], i) => {
    const p = players[key]; if (!p) return;
    const speed = Math.max(0, 1 - a.time / (TIME_LIMIT * 1000));
    points[key] = Math.round(500 + 500 * speed) + (i === 0 ? 200 : 0); // 1등 보너스 200
    p.score += points[key]; changed[key] = p;
  });
  if (Object.keys(changed).length) await db.hset(K.players(room.code), changed);
  const fastest = correctOnes.slice(0, 5).filter(([k]) => players[k]).map(([k, a]) => ({ name: players[k].name, age: players[k].age, time: a.time }));
  const byAge = {};
  for (const [k, a] of correctOnes) { const p = players[k]; if (p && !byAge[p.age]) byAge[p.age] = { name: p.name, time: a.time }; }
  const counts = [0, 0, 0, 0];
  for (const a of Object.values(answers)) counts[a.choice]++;
  const board = sortPlayers(players);
  const perPlayer = {};
  board.forEach((p, i) => {
    const a = answers[p.key];
    perPlayer[p.key] = { answered: !!a, right: !!a && a.choice === q.correct, points: points[p.key] || 0, score: p.score, rank: i + 1 };
  });
  room.state = "reveal";
  room.reveal = {
    correct: q.correct, answer: `${hymn.no}장 ${hymn.title}`, fastest, byAge, counts,
    answered: Object.keys(answers).length, leaderboard: board.slice(0, 10).map(({ key, ...r }) => r),
    isLast: room.qIndex >= room.questions.length - 1, firstKey: correctOnes[0]?.[0] || null, perPlayer,
  };
  await saveRoom(room);
  return room;
}

const actions = {
  async config() { return { ageGroups: AGE_GROUPS, total: hymns.length, timeLimit: TIME_LIMIT }; },

  async create() {
    for (let i = 0; i < 20; i++) {
      const code = String(Math.floor(1000 + Math.random() * 9000));
      const room = { code, token: rand(), state: "lobby", qIndex: -1, questions: [], qStart: 0, reveal: null, final: null };
      if (await db.set(K.room(code), room, { nx: true, ex: TTL })) return { code, token: room.token, ageGroups: AGE_GROUPS, max: hymns.length };
    }
    fail("방을 만들지 못했어요. 다시 시도해 주세요.", 500);
  },

  async join(q) {
    const room = await loadRoom(String(q.code || "").trim());
    const name = String(q.name || "").trim().slice(0, 12);
    if (!name) fail("이름을 입력해 주세요.");
    if (!AGE_GROUPS.includes(q.age)) fail("나이대를 선택해 주세요.");
    const key = `${name}|${q.age}`;
    const pid = q.pid || rand();
    const added = await db.hsetnx(K.players(room.code), key, { name, age: q.age, score: 0, pid });
    await db.expire(K.players(room.code), TTL);
    if (!added) {
      const p = await db.hget(K.players(room.code), key);
      if (!p || p.pid !== q.pid) fail("같은 이름이 이미 있어요. 이름 뒤에 숫자나 글자를 붙여 주세요.");
    }
    return { ok: true, key, pid };
  },

  async answer(q) {
    const room = await loadRoom(q.code);
    const now = Date.now();
    if (room.state !== "question" || room.qIndex !== q.qIndex) fail("지금은 답할 수 없어요.");
    if (now < room.qStart) fail("아직 시작 전이에요.");
    if (now > room.qStart + TIME_LIMIT * 1000 + 1500) fail("시간이 지났어요.");
    if (![0, 1, 2, 3].includes(q.choice)) fail("잘못된 선택이에요.");
    const p = await db.hget(K.players(room.code), q.key);
    if (!p || p.pid !== q.pid) fail("참가 정보가 없어요. 다시 입장해 주세요.", 403);
    const ok = await db.hsetnx(K.ans(room.code, qid(room)), q.key, { choice: q.choice, time: now - room.qStart });
    await db.expire(K.ans(room.code, qid(room)), TTL);
    return { ok: !!ok };
  },

  // 참가자 화면이 1초마다 불러가는 상태
  async player(q) {
    const room = await loadRoom(q.code);
    const now = Date.now();
    const out = { state: room.state, qIndex: room.qIndex, total: room.questions.length };
    if (room.state === "question") {
      out.options = room.questions[room.qIndex].options;
      out.startsIn = room.qStart - now;
      out.remaining = room.qStart + TIME_LIMIT * 1000 - now;
      out.answered = !!(await db.hexists(K.ans(room.code, qid(room)), q.key));
    } else if (room.state === "reveal") {
      const r = room.reveal;
      out.result = { answer: r.answer, first: r.firstKey === q.key, ...(r.perPlayer[q.key] || { answered: false, right: false, points: 0, score: 0, rank: 0 }) };
    } else if (room.state === "over") {
      out.top3 = room.final.slice(0, 3);
      out.me = room.final.find((p) => p.key === q.key) || null;
    }
    return out;
  },

  // 진행자(큰 화면)가 1초마다 불러가는 상태
  async host(q) {
    let room = await hostRoom(q);
    const now = Date.now();
    const players = (await db.hgetall(K.players(room.code))) || {};
    const total = Object.keys(players).length;
    if (room.state === "question") {
      const answered = await db.hlen(K.ans(room.code, qid(room)));
      const timeUp = now > room.qStart + TIME_LIMIT * 1000 + 500;
      if (timeUp || (total > 0 && answered >= total)) room = await reveal(room);
      else {
        const qq = room.questions[room.qIndex]; const h = hymnByNo(qq.no);
        return {
          state: "question", code: room.code, qIndex: room.qIndex, total: room.questions.length, timeLimit: TIME_LIMIT,
          options: qq.options, hymn: { bpm: h.bpm, melody: h.melody, audio: h.audio || null },
          startsIn: room.qStart - now, remaining: room.qStart + TIME_LIMIT * 1000 - now, answered, players: total,
        };
      }
    }
    const out = { state: room.state, code: room.code, qIndex: room.qIndex, total: room.questions.length };
    if (room.state === "lobby") out.players = sortPlayers(players).map(({ name, age }) => ({ name, age }));
    if (room.state === "reveal") { const { perPlayer, firstKey, ...r } = room.reveal; out.reveal = r; }
    if (room.state === "over") out.leaderboard = room.final.map(({ key, ...r }) => r);
    return out;
  },

  async start(q) {
    const room = await hostRoom(q);
    const n = Math.min(Math.max(Number(q.count) || 10, 1), hymns.length);
    room.questions = buildQuestions(n); room.round = (room.round || 0) + 1;
    // 새 게임: 점수 초기화
    const players = (await db.hgetall(K.players(room.code))) || {};
    for (const p of Object.values(players)) p.score = 0;
    if (Object.keys(players).length) await db.hset(K.players(room.code), players);
    await startQuestion(room, 0);
    return { ok: true };
  },

  async reveal(q) { await reveal(await hostRoom(q)); return { ok: true }; },

  async next(q) {
    const room = await hostRoom(q);
    if (room.state !== "reveal") return { ok: false };
    if (room.qIndex >= room.questions.length - 1) {
      room.state = "over";
      room.final = sortPlayers(await db.hgetall(K.players(room.code)));
      await saveRoom(room);
    } else await startQuestion(room, room.qIndex + 1);
    return { ok: true };
  },

  async lobby(q) {
    const room = await hostRoom(q);
    room.state = "lobby"; room.qIndex = -1; room.reveal = null;
    await saveRoom(room);
    return { ok: true };
  },
};

async function readBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") return JSON.parse(req.body || "{}");
  let raw = ""; for await (const c of req) raw += c;
  return raw ? JSON.parse(raw) : {};
}

module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  if (req.method === "OPTIONS") { res.statusCode = 204; return res.end(); }
  try {
    const q = await readBody(req);
    const fn = actions[q.action];
    if (!fn) fail("알 수 없는 요청");
    res.statusCode = 200;
    res.end(JSON.stringify(await fn(q)));
  } catch (e) {
    res.statusCode = e.status || 500;
    res.end(JSON.stringify({ error: e.message }));
  }
};
