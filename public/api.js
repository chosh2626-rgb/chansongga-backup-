// 서버 API 호출 도우미
async function api(action, data = {}) {
  const res = await fetch((window.SERVER_URL || "") + "/api/game", {
    method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store",
    body: JSON.stringify({ action, ...data }),
  });
  const json = await res.json().catch(() => ({ error: "서버 응답 오류" }));
  if (!res.ok) { const e = new Error(json.error || "오류"); e.status = res.status; throw e; }
  return json;
}
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
