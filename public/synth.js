// 찬송가 첫 소절을 브라우저에서 직접 연주 (Web Audio)
const HymnPlayer = (() => {
  let ctx, stopAt = 0, nodes = [], audioEl;
  const SEMI = { C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 };
  function freq(n) {
    const m = n.match(/^([A-G])([#b]?)(\d)$/); if (!m) return null;
    let s = SEMI[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0) + (Number(m[3]) - 4) * 12;
    return 440 * Math.pow(2, s / 12);
  }
  function stop() {
    nodes.forEach((o) => { try { o.stop(); } catch (e) {} }); nodes = [];
    if (audioEl) { audioEl.pause(); audioEl = null; }
  }
  function playMelody(melody, bpm) {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === "suspended") ctx.resume();
    stop();
    const beat = 60 / (bpm || 100);
    let t = ctx.currentTime + 0.15;
    const master = ctx.createGain(); master.gain.value = 0.35; master.connect(ctx.destination);
    for (const tok of melody.trim().split(/\s+/)) {
      const [n, d] = tok.split(":"); const dur = Number(d || 1) * beat;
      const f = n === "R" ? null : freq(n);
      if (f) {
        const g = ctx.createGain(); g.connect(master);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(1, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.35, t + 0.3);
        g.gain.setValueAtTime(0.35, t + Math.max(0.3, dur * 0.9));
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.98 + 0.05);
        [["triangle", 1, 1], ["sine", 2, 0.25]].forEach(([type, mul, vol]) => {
          const o = ctx.createOscillator(); const og = ctx.createGain();
          o.type = type; o.frequency.value = f * mul; og.gain.value = vol;
          o.connect(og); og.connect(g); o.start(t); o.stop(t + dur + 0.1); nodes.push(o);
        });
      }
      t += dur;
    }
    return (t - ctx.currentTime) * 1000;
  }
  function playAudio(a) {
    stop();
    audioEl = new Audio((window.SERVER_URL || "") + a.src);
    audioEl.currentTime = a.start || 0;
    audioEl.play();
    const el = audioEl;
    setTimeout(() => { if (el === audioEl) stop(); }, (a.duration || 8) * 1000);
    return (a.duration || 8) * 1000;
  }
  function unlock() { ctx = ctx || new (window.AudioContext || window.webkitAudioContext)(); ctx.resume(); }
  return { play: (h) => (h.audio ? playAudio(h.audio) : playMelody(h.melody, h.bpm)), stop, unlock };
})();
