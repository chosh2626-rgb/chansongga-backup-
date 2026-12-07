// 게임 상태 저장소
//  - Upstash Redis (REST)       : UPSTASH_REDIS_REST_URL / KV_REST_API_URL (+ TOKEN) — 접두어가 붙어 있어도 찾아냄
//  - 일반 Redis (Redis Cloud 등) : REDIS_URL / KV_URL (redis:// 또는 rediss://)
//  - 둘 다 없으면                : 내 컴퓨터용 메모리 저장소 (Vercel 에서는 오류 안내)
const env = process.env;
const findEnv = (suffix) => Object.keys(env).find((k) => k.endsWith(suffix) && env[k]);

function upstash() {
  for (const [u, t] of [["UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN"], ["KV_REST_API_URL", "KV_REST_API_TOKEN"]]) {
    const uk = findEnv(u); if (!uk) continue;
    const tk = uk.slice(0, -u.length) + t;
    if (env[tk]) { const { Redis } = require("@upstash/redis"); return new Redis({ url: env[uk], token: env[tk] }); }
  }
  return null;
}

function tcpRedis() {
  const uk = findEnv("REDIS_URL") || findEnv("KV_URL");
  if (!uk || !/^rediss?:\/\//.test(env[uk])) return null;
  const { createClient } = require("redis");
  const client = createClient({ url: env[uk] });
  client.on("error", (e) => console.error("redis error", e.message));
  let ready = null;
  const c = () => (ready = ready || client.connect().then(() => client).catch((e) => { ready = null; throw e; }));
  const enc = (v) => JSON.stringify(v), dec = (v) => (v == null ? null : JSON.parse(v));
  return {
    async get(k) { return dec(await (await c()).get(k)); },
    async set(k, v, o = {}) { const opt = {}; if (o.nx) opt.NX = true; if (o.ex) opt.EX = o.ex; return (await c()).set(k, enc(v), opt); },
    async hset(k, obj) { const m = {}; for (const f in obj) m[f] = enc(obj[f]); return (await c()).hSet(k, m); },
    async hsetnx(k, f, v) { return Number(await (await c()).hSetNX(k, f, enc(v))); },
    async hget(k, f) { return dec(await (await c()).hGet(k, f)); },
    async hgetall(k) { const r = await (await c()).hGetAll(k); const keys = Object.keys(r || {}); return keys.length ? Object.fromEntries(keys.map((f) => [f, dec(r[f])])) : null; },
    async hlen(k) { return Number(await (await c()).hLen(k)); },
    async hexists(k, f) { return Number(await (await c()).hExists(k, f)); },
    async expire(k, s) { return (await c()).expire(k, s); },
  };
}

function memory() {
  const data = new Map(); const exp = new Map();
  const clone = (v) => (v === undefined ? null : JSON.parse(JSON.stringify(v)));
  const alive = (k) => { if (exp.has(k) && exp.get(k) < Date.now()) { data.delete(k); exp.delete(k); } return data.has(k); };
  const hash = (k) => { if (!alive(k)) data.set(k, new Map()); return data.get(k); };
  return {
    async get(k) { return alive(k) ? clone(data.get(k)) : null; },
    async set(k, v, o = {}) { if (o.nx && alive(k)) return null; data.set(k, clone(v)); if (o.ex) exp.set(k, Date.now() + o.ex * 1000); return "OK"; },
    async hset(k, obj) { const h = hash(k); for (const f in obj) h.set(f, clone(obj[f])); return Object.keys(obj).length; },
    async hsetnx(k, f, v) { const h = hash(k); if (h.has(f)) return 0; h.set(f, clone(v)); return 1; },
    async hget(k, f) { return alive(k) && data.get(k).has(f) ? clone(data.get(k).get(f)) : null; },
    async hgetall(k) { if (!alive(k) || !data.get(k).size) return null; return Object.fromEntries([...data.get(k)].map(([f, v]) => [f, clone(v)])); },
    async hlen(k) { return alive(k) ? data.get(k).size : 0; },
    async hexists(k, f) { return alive(k) && data.get(k).has(f) ? 1 : 0; },
    async expire(k, s) { if (alive(k)) exp.set(k, Date.now() + s * 1000); return 1; },
  };
}

function missing() {
  const seen = Object.keys(env).filter((k) => /REDIS|KV_|UPSTASH/.test(k));
  const msg = "Redis 저장소가 연결되지 않았습니다. Vercel 프로젝트 → Storage 에서 Upstash(Redis)를 Connect 한 뒤 Redeploy 해 주세요."
    + (seen.length ? ` (발견된 변수: ${seen.join(", ")})` : " (Redis 관련 환경변수가 하나도 없습니다)");
  const fail = () => { const e = new Error(msg); e.status = 500; throw e; };
  return new Proxy({}, { get: () => fail });
}

module.exports = upstash() || tcpRedis() || (env.VERCEL ? missing() : memory());
