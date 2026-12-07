// Acceso al almacenamiento (Netlify Blobs). En pruebas locales se usa memoria (TIENDA_MEMORIA=1).
import { createHash } from "node:crypto";
import "../../src/sync.js";

export const { fusionar, calcularPuntos } = globalThis.RetosSync;
export const PIN_INICIAL = "1d202994285cac8bed234810b1d1b6c5099e412eca17febb7447aa14946d224f";
export const hashPin = (pin) => createHash("sha256").update(`retos-andree:${pin}`).digest("hex");

const memoria = new Map();
const tiendaMemoria = {
  async get(k, o) { const v = memoria.get(k); return v === undefined ? null : o?.type === "json" ? JSON.parse(v) : v; },
  async set(k, v) { memoria.set(k, v); },
  async setJSON(k, v) { memoria.set(k, JSON.stringify(v)); },
  async delete(k) { memoria.delete(k); }
};

export async function tienda() {
  if (process.env.TIENDA_MEMORIA) return tiendaMemoria;
  const { getStore } = await import("@netlify/blobs");
  return getStore({ name: "andree", consistency: "strong" });
}

// Confirma el PIN de papás contra el que está guardado en el progreso.
export async function pinValido(store, pin) {
  if (!pin) return false;
  const estado = await store.get("estado", { type: "json" });
  const guardado = estado?.ajustes?.pinHash || PIN_INICIAL;
  return hashPin(pin) === guardado;
}
