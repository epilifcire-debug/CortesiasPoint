// Servidor estático mínimo para a Shard Cloud: entrega dist/ com fallback de SPA.
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

const DIST = join(process.cwd(), "dist");
const PORT = Number(process.env.PORT) || 80;
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css",
  ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json",
  ".webmanifest": "application/manifest+json", ".ico": "image/x-icon", ".woff2": "font/woff2",
};
const SEC = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};

createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? "/", "http://x");
    if (url.pathname === "/health") { res.writeHead(200, SEC); return res.end("ok"); }
    let path = normalize(join(DIST, decodeURIComponent(url.pathname)));
    if (path !== DIST && !path.startsWith(DIST + "/")) { res.writeHead(400, SEC); return res.end(); }
    let isFile = false;
    try { isFile = (await stat(path)).isFile(); } catch {}
    if (!isFile) {
      // arquivo de build que não existe mais (deploy novo): 404 de verdade, não o index.html
      if (url.pathname.startsWith("/assets/") || /\.(js|css|png|svg|json|woff2|ico|webmanifest)$/.test(url.pathname)) {
        res.writeHead(404, { ...SEC, "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-cache" });
        return res.end("Não encontrado");
      }
      path = join(DIST, "index.html");          // fallback SPA
    }
    const ext = extname(path);
    const cache = ext === ".html" || ext === ".json" || path.endsWith("sw.js") || ext === ".webmanifest"
      ? "no-cache" : url.pathname.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "public, max-age=86400";
    res.writeHead(200, { ...SEC, "Content-Type": TYPES[ext] ?? "application/octet-stream", "Cache-Control": cache });
    res.end(await readFile(path));
  } catch {
    res.writeHead(500, SEC); res.end("Erro interno");
  }
}).listen(PORT, () => console.log(`Cortesias rodando na porta ${PORT}`));
