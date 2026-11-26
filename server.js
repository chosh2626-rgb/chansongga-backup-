const express = require("express");
const http = require("http");
const path = require("path");
const QRCode = require("qrcode");
const { Server } = require("socket.io");
const { hymns, extraTitles } = require("./data/hymns");

const AGE_GROUPS = ["30대 미만", "40대", "50대", "60대", "70대", "80대 이상"];
const TIME_LIMIT = Number(process.env.TIME_LIMIT || 20); // 문제당 제한 시간(초)

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

app.use((req, res, next) => { res.set("Access-Control-Allow-Origin", "*"); next(); });
app.use(express.static(path.join(__dirname, "public")));
app.get("/api/qr", async (req, res) => {
  try {
    const png = await QRCode.toBuffer(String(req.query.text || ""), { width: 400, margin: 1 });
    res.type("png").send(png);
  } catch (e) { res.status(400).send("bad request"); }
});
app.get("/api/config", (req, res) => res.json({ ageGroups: AGE_GROUPS, total: hymns.length, timeLimit: TIME_LIMIT }));
app.get("/healthz", (req, res) => res.send("ok"));

const rooms = new Map();
const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
function newCode() { let c; do { c = String(Math.floor(1000 + Math.random() * 9000)); } while (rooms.has(c)); return c; }

function buildQuestions(count) {
  const allTitles = [...hymns.map((h) => h.title), ...extraTitles];
  return shuffle(hymns).slice(0, count).map((h) => {
    const wrong = shuffle(allTitles.filter((t) => t !== h.title)).slice(0, 3);
    const options = shuffle([h.title, ...wrong]);
    return { hymn: h, options, correct: options.indexOf(h.title) };
  });
}

function playerList(room) {
  return [...room.players.values()].map((p) => ({ name: p.name, age: p.age, score: p.score, online: !!p.socketId }));
}
function leaderboard(room) {
  return playerList(room).sort((a, b) => b.score - a.score);
}

function sendQuestion(room) {
  const q = room.questions[room.qIndex];
  room.state = "question";
  room.answers = new Map();
  room.qStart = Date.now();
  const base = { index: room.qIndex, total: room.questions.length, timeLimit: TIME_LIMIT, options: q.options };
  io.to(room.hostId).emit("question", { ...base, hymn: { bpm: q.hymn.bpm, melody: q.hymn.melody, audio: q.hymn.audio || null } });
  io.to("p:" + room.code).emit("question", base);
  clearTimeout(room.timer);
  room.timer = setTimeout(() => reveal(room), TIME_LIMIT * 1000 + 500);
}

function reveal(room) {
  if (room.state !== "question") return;
  clearTimeout(room.timer);
  room.state = "reveal";
  const q = room.questions[room.qIndex];
  const correctOnes = [...room.answers.values()].filter((a) => a.choice === q.correct).sort((a, b) => a.time - b.time);
  correctOnes.forEach((a, i) => {
    const p = room.players.get(a.key);
    if (!p) return;
    const speed = Math.max(0, 1 - a.time / (TIME_LIMIT * 1000));
    a.points = Math.round(500 + 500 * speed) + (i === 0 ? 200 : 0); // 1등 보너스 200
    p.score += a.points;
  });
  const fastest = correctOnes.slice(0, 5).map((a) => ({ name: room.players.get(a.key).name, age: room.players.get(a.key).age, time: a.time }));
  const byAge = {};
  for (const a of correctOnes) { const p = room.players.get(a.key); if (!byAge[p.age]) byAge[p.age] = { name: p.name, time: a.time }; }
  const counts = [0, 0, 0, 0];
  for (const a of room.answers.values()) counts[a.choice]++;
  const isLast = room.qIndex >= room.questions.length - 1;
  io.to(room.hostId).emit("reveal", {
    correct: q.correct, answer: `${q.hymn.no}장 ${q.hymn.title}`, fastest, byAge, counts,
    answered: room.answers.size, leaderboard: leaderboard(room).slice(0, 10), isLast,
  });
  const lb = leaderboard(room);
  for (const [key, p] of room.players) {
    if (!p.socketId) continue;
    const a = room.answers.get(key);
    io.to(p.socketId).emit("reveal", {
      correct: q.correct, answer: `${q.hymn.no}장 ${q.hymn.title}`, answered: !!a,
      right: !!a && a.choice === q.correct, points: a?.points || 0, score: p.score,
      rank: lb.findIndex((x) => x.name === p.name) + 1, first: fastest[0]?.name === p.name,
    });
  }
}

io.on("connection", (socket) => {
  socket.on("host:create", (_, ack) => {
    const code = newCode();
    rooms.set(code, { code, hostId: socket.id, players: new Map(), state: "lobby", qIndex: -1, questions: [], answers: new Map() });
    socket.data.hostOf = code;
    ack?.({ code, ageGroups: AGE_GROUPS, max: hymns.length });
  });

  socket.on("host:start", ({ count } = {}) => {
    const room = rooms.get(socket.data.hostOf); if (!room) return;
    const n = Math.min(Math.max(Number(count) || 10, 1), hymns.length);
    room.questions = buildQuestions(n);
    for (const p of room.players.values()) p.score = 0;
    room.qIndex = 0;
    sendQuestion(room);
  });

  socket.on("host:reveal", () => { const room = rooms.get(socket.data.hostOf); if (room) reveal(room); });

  socket.on("host:next", () => {
    const room = rooms.get(socket.data.hostOf); if (!room || room.state !== "reveal") return;
    if (room.qIndex >= room.questions.length - 1) {
      room.state = "over";
      const lb = leaderboard(room);
      io.to(room.hostId).emit("game:over", { leaderboard: lb });
      io.to("p:" + room.code).emit("game:over", { leaderboard: lb.slice(0, 3) });
      return;
    }
    room.qIndex++;
    sendQuestion(room);
  });

  socket.on("host:lobby", () => {
    const room = rooms.get(socket.data.hostOf); if (!room) return;
    room.state = "lobby"; room.qIndex = -1;
    io.to("p:" + room.code).emit("lobby");
    io.to(room.hostId).emit("players", playerList(room));
  });

  socket.on("player:join", ({ code, name, age } = {}, ack) => {
    const room = rooms.get(String(code || "").trim());
    name = String(name || "").trim().slice(0, 12);
    if (!room) return ack?.({ ok: false, error: "방을 찾을 수 없어요. QR을 다시 찍어 주세요." });
    if (!name) return ack?.({ ok: false, error: "이름을 입력해 주세요." });
    if (!AGE_GROUPS.includes(age)) return ack?.({ ok: false, error: "나이대를 선택해 주세요." });
    const key = name + "|" + age; // 같은 이름+나이대로 다시 들어오면 점수 유지(재접속)
    let p = room.players.get(key);
    if (p && p.socketId && p.socketId !== socket.id && io.sockets.sockets.get(p.socketId)) {
      return ack?.({ ok: false, error: "같은 이름이 이미 있어요. 다른 이름을 써 주세요." });
    }
    if (!p) { p = { name, age, score: 0 }; room.players.set(key, p); }
    p.socketId = socket.id;
    socket.data.room = room.code; socket.data.key = key;
    socket.join("p:" + room.code);
    io.to(room.hostId).emit("players", playerList(room));
    ack?.({ ok: true, state: room.state, score: p.score });
  });

  socket.on("player:answer", ({ index, choice } = {}, ack) => {
    const room = rooms.get(socket.data.room);
    if (!room || room.state !== "question" || index !== room.qIndex) return ack?.({ ok: false });
    const key = socket.data.key;
    if (room.answers.has(key) || ![0, 1, 2, 3].includes(choice)) return ack?.({ ok: false });
    room.answers.set(key, { key, choice, time: Date.now() - room.qStart });
    ack?.({ ok: true });
    io.to(room.hostId).emit("answered", { answered: room.answers.size, total: [...room.players.values()].filter((p) => p.socketId).length });
    const online = [...room.players.entries()].filter(([, p]) => p.socketId).map(([k]) => k);
    if (online.every((k) => room.answers.has(k))) reveal(room);
  });

  socket.on("disconnect", () => {
    if (socket.data.hostOf) {
      const code = socket.data.hostOf;
      // 호스트가 새로고침해도 10분 동안은 방 유지
      setTimeout(() => { const r = rooms.get(code); if (r && r.hostId === socket.id) { clearTimeout(r.timer); rooms.delete(code); } }, 10 * 60 * 1000);
    }
    const room = rooms.get(socket.data.room);
    if (room) {
      const p = room.players.get(socket.data.key);
      if (p && p.socketId === socket.id) p.socketId = null;
      io.to(room.hostId).emit("players", playerList(room));
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`찬송가 퀴즈 서버 실행: http://localhost:${PORT}`));
