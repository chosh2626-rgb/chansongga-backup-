// 진행자(큰 화면) — 1초마다 서버 상태를 불러와 화면을 바꿉니다
const $ = (id) => document.getElementById(id);
const SHAPES = ["▲", "◆", "●", "■"];
const AGES = ["30대 미만", "40대", "50대", "60대", "70대", "80대 이상"];
let room = JSON.parse(sessionStorage.getItem("hq-host") || "null"); // {code, token}
let last = { state: null, qIndex: null }, current = null, timers = [], tick = null, playersSig = "";

function show(id) { document.querySelectorAll(".screen").forEach((s) => s.classList.toggle("active", s.id === id)); }
const sec = (ms) => (ms / 1000).toFixed(2) + "초";
function err(msg) { $("errbar").textContent = msg || ""; $("errbar").classList.toggle("show", !!msg); }
function clearTimers() { timers.forEach(clearTimeout); timers = []; clearInterval(tick); }
const host = (action, data = {}) => api(action, { ...room, ...data });

$("btn-create").onclick = async () => {
  HymnPlayer.unlock();
  try {
    const r = await api("create");
    room = { code: r.code, token: r.token };
    sessionStorage.setItem("hq-host", JSON.stringify(room));
    $("qcount").max = r.max; $("qcount").value = Math.min(10, r.max);
    enterLobby(); poll();
  } catch (e) { err(e.message); }
};
$("btn-start").onclick = () => { HymnPlayer.unlock(); host("start", { count: Number($("qcount").value) }).then(poll).catch((e) => err(e.message)); };
$("btn-replay").onclick = () => current && HymnPlayer.play(current.hymn);
$("btn-skip").onclick = () => host("reveal").then(poll).catch((e) => err(e.message));
$("btn-next").onclick = () => host("next").then(poll).catch((e) => err(e.message));
$("btn-again").onclick = () => host("lobby").then(poll).catch((e) => err(e.message));

function enterLobby() {
  const base = location.href.replace(/[^/]*([?#].*)?$/, "");
  const url = `${base}join.html?room=${room.code}`;
  $("qr").src = `${window.SERVER_URL || ""}/api/qr?text=${encodeURIComponent(url)}`;
  $("code").textContent = room.code; $("joinurl").textContent = url;
  show("s-lobby");
}

function renderPlayers(players) {
  const sig = JSON.stringify(players); if (sig === playersSig) return; playersSig = sig;
  $("pcount").textContent = `참가자 ${players.length}명`;
  $("groups").innerHTML = AGES.map((g) => `<div class="card group"><h3>${g}</h3>${
    players.filter((p) => p.age === g).map((p) => `<span class="chip">${esc(p.name)}</span>`).join("") || '<span class="muted">-</span>'
  }</div>`).join("");
}

function newQuestion(s) {
  clearTimers(); HymnPlayer.stop(); current = s; show("s-question");
  $("qnum").textContent = `${s.qIndex + 1} / ${s.total}`;
  $("options").innerHTML = s.options.map((o, i) => `<div class="opt c${i}"><span class="shape">${SHAPES[i]}</span>${esc(o)}<span class="cnt" id="cnt${i}"></span></div>`).join("");
  $("options").style.visibility = "hidden";
  const startAt = Date.now() + Math.max(0, s.startsIn);
  const endAt = Date.now() + s.remaining;
  $("timer").textContent = s.timeLimit;
  tick = setInterval(() => {
    const now = Date.now();
    if (now < startAt) { $("qnote").innerHTML = `<span class="count">${Math.ceil((startAt - now) / 1000)}</span>`; $("qtitle").textContent = "준비하세요!"; return; }
    $("timer").textContent = Math.max(0, Math.ceil((endAt - now) / 1000));
  }, 100);
  timers.push(setTimeout(() => {
    $("qnote").textContent = "🎶"; $("qtitle").textContent = "이 찬송가의 제목은?";
    $("options").style.visibility = "visible";
    HymnPlayer.play(s.hymn);
  }, Math.max(0, s.startsIn)));
}

function showReveal(r) {
  clearTimers(); HymnPlayer.stop();
  $("options").style.visibility = "visible";
  document.querySelectorAll("#options .opt").forEach((el, i) => { el.classList.add(i === r.correct ? "right" : "dim"); $("cnt" + i).textContent = r.counts[i] + "명"; });
  timers.push(setTimeout(() => {
    show("s-reveal");
    $("answer").textContent = "정답: " + r.answer;
    const w = r.fastest[0];
    $("winner").innerHTML = w ? `🥇 ${esc(w.name)} <span style="font-size:2rem">(${esc(w.age)} · ${sec(w.time)})</span>` : "맞힌 사람이 없어요 😢";
    $("winner").style.animation = "none"; void $("winner").offsetWidth; $("winner").style.animation = "";
    $("fastest").innerHTML = r.fastest.map((f) => `<li>${esc(f.name)} <span class="muted">${esc(f.age)} · ${sec(f.time)}</span></li>`).join("") || "<li>-</li>";
    $("byage").innerHTML = AGES.map((g) => `<li>${g}: ${r.byAge[g] ? `<b>${esc(r.byAge[g].name)}</b> <span class="muted">${sec(r.byAge[g].time)}</span>` : '<span class="muted">-</span>'}</li>`).join("");
    $("board").innerHTML = r.leaderboard.map((p) => `<li>${esc(p.name)} <span class="muted">${p.score}점</span></li>`).join("");
    $("btn-next").textContent = r.isLast ? "최종 결과 보기 🏆" : "다음 문제 ▶";
  }, 2500));
}

function showOver(lb) {
  clearTimers(); show("s-over");
  const [a, b, c] = lb;
  const col = (p, medal, h) => `<div style="height:${h}px">${medal}<br>${p ? esc(p.name) + "<br>" + p.score + "점" : "-"}</div>`;
  $("podium").innerHTML = col(b, "🥈", 170) + col(a, "🥇", 230) + col(c, "🥉", 130);
  $("final").innerHTML = lb.map((p) => `<li>${esc(p.name)} (${esc(p.age)}) — ${p.score}점</li>`).join("");
}

let pollTimer = null;
async function poll() {
  clearTimeout(pollTimer);
  if (!room) return;
  try {
    const s = await host("host");
    err("");
    const changed = s.state !== last.state || s.qIndex !== last.qIndex;
    if (s.state === "lobby") { if (changed) enterLobby(); renderPlayers(s.players); }
    else if (s.state === "question") {
      if (changed) newQuestion(s);
      $("acount").textContent = `${s.answered} / ${s.players}명 답함`;
    } else if (s.state === "reveal" && changed) showReveal(s.reveal);
    else if (s.state === "over" && changed) showOver(s.leaderboard);
    last = { state: s.state, qIndex: s.qIndex };
  } catch (e) {
    if (e.status === 404 || e.status === 403) { sessionStorage.removeItem("hq-host"); room = null; show("s-start"); err("방이 끝났어요. 새로 만들어 주세요."); return; }
    err("서버 연결이 불안정해요… " + e.message);
  }
  pollTimer = setTimeout(poll, 1000);
}

if (room) poll(); // 새로고침해도 진행 중인 방으로 복귀
