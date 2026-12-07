const QRCode = require("qrcode");
module.exports = async (req, res) => {
  const text = new URL(req.url, "http://x").searchParams.get("text") || "";
  try {
    const png = await QRCode.toBuffer(text, { width: 400, margin: 1 });
    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", "public, max-age=86400");
    res.end(png);
  } catch (e) { res.statusCode = 400; res.end("bad request"); }
};
