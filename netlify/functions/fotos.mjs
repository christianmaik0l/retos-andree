// Fotos de las hojas escritas a mano: se guardan en la nube para revisarlas desde cualquier dispositivo.
//   GET                → lista (sin imágenes)
//   GET ?id=…          → la imagen
//   POST {foto}        → sube una foto nueva (queda «pendiente»)
//   PATCH {id, estado, nota}  + encabezado x-pin → aprobar o pedir que la repita
//   DELETE             + encabezado x-pin → borra todas (reinicio desde la zona de papás)
import { tienda, pinValido } from "../lib/tienda.mjs";

const MAX_IMG = 4_000_000;
const ESTADOS = new Set(["pendiente", "aprobada", "rechazada"]);
const sinCache = { "cache-control": "no-store" };
const texto = (v, n) => String(v ?? "").slice(0, n);

export default async (req) => {
  const store = await tienda();
  const url = new URL(req.url);
  const lista = (await store.get("fotos-indice", { type: "json" })) || [];

  if (req.method === "GET") {
    const id = url.searchParams.get("id");
    if (!id) return Response.json({ fotos: lista }, { headers: sinCache });
    const dataUrl = await store.get(`foto-${id}`);
    const m = dataUrl && /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(dataUrl);
    if (!m) return new Response("No encontrada", { status: 404 });
    return new Response(Buffer.from(m[2], "base64"), { headers: { "content-type": m[1], "cache-control": "private, max-age=31536000, immutable" } });
  }

  if (req.method === "POST") {
    const body = await req.json().catch(() => null);
    const f = body?.foto;
    if (!f || !/^[a-z0-9-]{6,40}$/i.test(f.id || "") || typeof f.img !== "string" || !f.img.startsWith("data:image/")) return Response.json({ error: "Foto inválida" }, { status: 400 });
    if (f.img.length > MAX_IMG) return Response.json({ error: "Foto demasiado grande" }, { status: 413 });
    if (!lista.some((x) => x.id === f.id)) {
      await store.set(`foto-${f.id}`, f.img);
      lista.push({ id: f.id, f: texto(f.f, 40), clave: texto(f.clave, 40), titulo: texto(f.titulo, 120), desc: texto(f.desc, 400), nivel: +f.nivel || 1, estado: "pendiente", nota: "" });
      await store.setJSON("fotos-indice", lista);
    }
    return Response.json({ ok: true, fotos: lista }, { headers: sinCache });
  }

  if (req.method === "PATCH" || req.method === "DELETE") {
    if (!(await pinValido(store, req.headers.get("x-pin")))) return Response.json({ error: "PIN incorrecto" }, { status: 401 });
    if (req.method === "DELETE") {
      for (const x of lista) await store.delete(`foto-${x.id}`);
      await store.setJSON("fotos-indice", []);
      return Response.json({ ok: true, fotos: [] });
    }
    const body = await req.json().catch(() => ({}));
    const x = lista.find((y) => y.id === body.id);
    if (!x || !ESTADOS.has(body.estado)) return Response.json({ error: "Datos inválidos" }, { status: 400 });
    x.estado = body.estado; x.nota = texto(body.nota, 300); x.revisada = new Date().toISOString();
    await store.setJSON("fotos-indice", lista);
    return Response.json({ ok: true, fotos: lista }, { headers: sinCache });
  }

  return new Response("Método no permitido", { status: 405 });
};

export const config = { path: "/api/fotos" };
