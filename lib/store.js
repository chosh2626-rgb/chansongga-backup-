// 게임 상태 저장소: Vercel 에서는 Upstash Redis, 내 컴퓨터에서는 메모리
const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;

if (url && token) {
  const { Redis } = require("@upstash/redis");
  module.exports = new Redis({ url, token });
} else if (process.env.VERCEL) {
  const err = () => { const e = new Error("Upstash Redis가 연결되지 않았습니다. Vercel → Storage 에서 Upstash Redis를 연결해 주세요."); e.status = 500; throw e; };
  module.exports = new Proxy({}, { get: () => err });
} else {
  const data = new Map(); const exp = new Map();
  const clone = (v) => (v === undefined ? null : JSON.parse(JSON.stringify(v)));
  const alive = (k) => { if (exp.has(k) && exp.get(k) < Date.now()) { data.delete(k); exp.delete(k); } return data.has(k); };
  const hash = (k) => { if (!alive(k)) data.set(k, new Map()); return data.get(k); };
  module.exports = {
    async get(k) { return alive(k) ? clone(data.get(k)) : null; },
    async set(k, v, o = {}) {
      if (o.nx && alive(k)) return null;
      data.set(k, clone(v)); if (o.ex) exp.set(k, Date.now() + o.ex * 1000); return "OK";
    },
    async hset(k, obj) { const h = hash(k); for (const f in obj) h.set(f, clone(obj[f])); return Object.keys(obj).length; },
    async hsetnx(k, f, v) { const h = hash(k); if (h.has(f)) return 0; h.set(f, clone(v)); return 1; },
    async hget(k, f) { return alive(k) && data.get(k).has(f) ? clone(data.get(k).get(f)) : null; },
    async hgetall(k) { if (!alive(k) || !data.get(k).size) return null; return Object.fromEntries([...data.get(k)].map(([f, v]) => [f, clone(v)])); },
    async hlen(k) { return alive(k) ? data.get(k).size : 0; },
    async hexists(k, f) { return alive(k) && data.get(k).has(f) ? 1 : 0; },
    async expire(k, s) { if (alive(k)) exp.set(k, Date.now() + s * 1000); return 1; },
  };
}
