const SERVER = window.SERVER_URL || "";
const socket = io(SERVER || undefined);
const $ = (id) => document.getElementById(id);
const SHAPES = ["▲", "◆", "●", "■"];
let ageGroups = [], players = [], current = null, timerId = null, code = null;

function show(id) { document.querySelectorAll(".screen").forEach((s) => s.classList.toggle("active", s.id === id)); }
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const sec = (ms) => (ms / 1000).toFixed(2) + "초";

$("btn-create").onclick = () => {
  HymnPlayer.unlock();
  socket.emit("host:create", null, (r) => {
    code = r.code; ageGroups = r.ageGroups;
    $("qcount").max = r.max; $("qcount").value = Math.min(10, r.max);
    const base = location.href.replace(/[^/]*(\?.*)?$/, "");
    const url = `${base}join.html?room=${code}`;
    $("qr").src = `${SERVER}/api/qr?text=${encodeURIComponent(url)}`;
    $("code").textContent = code; $("joinurl").textContent = url;
    renderPlayers(); show("s-lobby");
  });
};

function renderPlayers() {
  $("pcount").textContent = `참가자 ${players.filter((p) => p.online).length}명`;
  $("groups").innerHTML = ageGroups.map((g) => `<div class="card group"><h3>${g}</h3>${
    players.filter((p) => p.age === g).map((p) => `<span class="chip ${p.online ? "" : "off"}">${esc(p.name)}</span>`).join("") || '<span class="muted">-</span>'
  }</div>`).join("");
}
socket.on("players", (list) => { players = list; renderPlayers(); });

$("btn-start").onclick = () => { HymnPlayer.unlock(); socket.emit("host:start", { count: Number($("qcount").value) }); };
$("btn-replay").onclick = () => current && HymnPlayer.play(current.hymn);
$("btn-skip").onclick = () => socket.emit("host:reveal");
$("btn-next").onclick = () => socket.emit("host:next");
$("btn-again").onclick = () => { socket.emit("host:lobby"); show("s-lobby"); };

socket.on("question", (q) => {
  current = q; show("s-question");
  $("qnum").textContent = `${q.index + 1} / ${q.total}`;
  $("acount").textContent = "0명 답함";
  $("options").innerHTML = q.options.map((o, i) => `<div class="opt c${i}"><span class="shape">${SHAPES[i]}</span>${esc(o)}<span class="cnt" id="cnt${i}"></span></div>`).join("");
  let left = q.timeLimit; $("timer").textContent = left;
  clearInterval(timerId);
  timerId = setInterval(() => { left = Math.max(0, left - 1); $("timer").textContent = left; if (!left) clearInterval(timerId); }, 1000);
  setTimeout(() => HymnPlayer.play(q.hymn), 400);
});
socket.on("answered", ({ answered, total }) => { $("acount").textContent = `${answered} / ${total}명 답함`; });

socket.on("reveal", (r) => {
  clearInterval(timerId); HymnPlayer.stop();
  document.querySelectorAll("#options .opt").forEach((el, i) => { el.classList.add(i === r.correct ? "right" : "dim"); $("cnt" + i).textContent = r.counts[i] + "명"; });
  setTimeout(() => {
    show("s-reveal");
    $("answer").textContent = "정답: " + r.answer;
    const w = r.fastest[0];
    $("winner").innerHTML = w ? `🥇 ${esc(w.name)} <span style="font-size:2rem">(${esc(w.age)} · ${sec(w.time)})</span>` : "맞힌 사람이 없어요 😢";
    $("winner").style.animation = "none"; void $("winner").offsetWidth; $("winner").style.animation = "";
    $("fastest").innerHTML = r.fastest.map((f) => `<li>${esc(f.name)} <span class="muted">${esc(f.age)} · ${sec(f.time)}</span></li>`).join("") || "<li>-</li>";
    $("byage").innerHTML = ageGroups.map((g) => `<li>${g}: ${r.byAge[g] ? `<b>${esc(r.byAge[g].name)}</b> <span class="muted">${sec(r.byAge[g].time)}</span>` : '<span class="muted">-</span>'}</li>`).join("");
    $("board").innerHTML = r.leaderboard.map((p) => `<li>${esc(p.name)} <span class="muted">${p.score}점</span></li>`).join("");
    $("btn-next").textContent = r.isLast ? "최종 결과 보기 🏆" : "다음 문제 ▶";
  }, 2500);
});

socket.on("game:over", ({ leaderboard }) => {
  show("s-over");
  const [a, b, c] = leaderboard;
  const col = (p, medal, h) => `<div style="height:${h}px">${medal}<br>${p ? esc(p.name) + "<br>" + p.score + "점" : "-"}</div>`;
  $("podium").innerHTML = col(b, "🥈", 170) + col(a, "🥇", 230) + col(c, "🥉", 130);
  $("final").innerHTML = leaderboard.map((p) => `<li>${esc(p.name)} (${esc(p.age)}) — ${p.score}점</li>`).join("");
});
