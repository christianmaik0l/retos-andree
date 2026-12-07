// Progreso de Andree en la nube: el mismo en cualquier dispositivo.
// Cada dispositivo manda su copia; aquí se fusiona con la guardada y se regresa el resultado.
import { tienda, fusionar } from "../lib/tienda.mjs";

const MAX_BYTES = 3_000_000;
const sinCache = { "cache-control": "no-store" };

export default async (req) => {
  const store = await tienda();
  let guardado = await store.get("estado", { type: "json" });

  if (req.method === "POST") {
    const texto = await req.text();
    if (texto.length > MAX_BYTES) return Response.json({ error: "Progreso demasiado grande" }, { status: 413 });
    let entrada;
    try { entrada = JSON.parse(texto).estado; } catch { return Response.json({ error: "JSON inválido" }, { status: 400 }); }
    if (!entrada || typeof entrada !== "object" || !Array.isArray(entrada.log || [])) return Response.json({ error: "Progreso inválido" }, { status: 400 });
    // El PIN solo se cambia desde la zona de papás de un dispositivo que ya lo conocía; aquí se conserva tal cual llegue fusionado.
    guardado = fusionar(guardado, entrada);
    guardado.actualizado = Date.now();
    await store.setJSON("estado", guardado);
  } else if (req.method !== "GET") {
    return new Response("Método no permitido", { status: 405 });
  }
  return Response.json({ estado: guardado }, { headers: sinCache });
};

export const config = { path: "/api/estado" };
