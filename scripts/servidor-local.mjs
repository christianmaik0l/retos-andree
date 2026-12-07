// Servidor de prueba: sirve dist/ y las funciones /api/* con almacenamiento en memoria.
// Uso: npm run build && node scripts/servidor-local.mjs  (http://localhost:8888)
import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
process.env.TIENDA_MEMORIA = "1";
const estado = (await import("../netlify/functions/estado.mjs")).default;
const fotos = (await import("../netlify/functions/fotos.mjs")).default;
const TIPOS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".mp3": "audio/mpeg", ".mp4": "video/mp4", ".jpg": "image/jpeg", ".webp": "image/webp", ".webmanifest": "application/manifest+json" };
const PUERTO = +process.env.PORT || 8888;
http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PUERTO}`);
  const fn = { "/api/estado": estado, "/api/fotos": fotos }[url.pathname];
  if (fn) {
    const chunks = []; for await (const c of req) chunks.push(c);
    const body = ["GET", "HEAD"].includes(req.method) ? undefined : Buffer.concat(chunks);
    const r = await fn(new Request(url, { method: req.method, headers: req.headers, body }));
    res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer())); return;
  }
  const ruta = normalize(url.pathname === "/" ? "/index.html" : url.pathname).replace(/^(\.\.[/\\])+/, "");
  try {
    const d = await readFile(join("dist", ruta)); const tipo = TIPOS[extname(ruta)] || "application/octet-stream";
    const rango = /bytes=(\d*)-(\d*)/.exec(req.headers.range || "");
    if (rango) {
      const ini = rango[1] ? +rango[1] : 0, fin = rango[2] ? Math.min(+rango[2], d.length - 1) : d.length - 1;
      res.writeHead(206, { "content-type": tipo, "accept-ranges": "bytes", "content-range": `bytes ${ini}-${fin}/${d.length}`, "content-length": fin - ini + 1 });
      res.end(d.subarray(ini, fin + 1)); return;
    }
    res.writeHead(200, { "content-type": tipo, "accept-ranges": "bytes" }); res.end(d);
  }
  catch { res.writeHead(404); res.end("No encontrado"); }
}).listen(PUERTO, () => console.log(`http://localhost:${PUERTO}`));
