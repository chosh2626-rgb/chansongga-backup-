// 내 컴퓨터(또는 Render)에서 실행하는 서버. Vercel 과 같은 api/ 코드를 그대로 사용합니다.
const http = require("http");
const fs = require("fs");
const path = require("path");
const routes = { "/api/game": require("./api/game"), "/api/qr": require("./api/qr") };
const PUB = path.join(__dirname, "public");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".png": "image/png", ".mp3": "audio/mpeg", ".svg": "image/svg+xml" };

http.createServer((req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (routes[pathname]) return routes[pathname](req, res);
  let file = path.normalize(path.join(PUB, pathname === "/" ? "index.html" : pathname));
  if (!file.startsWith(PUB)) { res.statusCode = 403; return res.end(); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.statusCode = 404; return res.end("Not found"); }
    res.setHeader("Content-Type", TYPES[path.extname(file)] || "application/octet-stream");
    res.end(buf);
  });
}).listen(process.env.PORT || 3000, () => console.log(`찬송가 퀴즈: http://localhost:${process.env.PORT || 3000}`));
