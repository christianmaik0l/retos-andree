// Compila «Retos de Andree»: valida el contenido y copia src/ a dist/ con versión para caché.
import { readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync, copyFileSync, cpSync, existsSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import vm from "node:vm";
import { join } from "node:path";

const SRC = "src", DIST = "dist";
const errores = [];
const err = (m) => errores.push(m);

// 1) Sintaxis de los scripts
for (const f of ["data.js", "sync.js", "app.js"]) {
  try { new vm.Script(readFileSync(join(SRC, f), "utf8"), { filename: f }); }
  catch (e) { err(`${f}: ${e.message}`); }
}

// 2) Validación del contenido
const ctx = { window: {} };
vm.runInNewContext(readFileSync(join(SRC, "data.js"), "utf8"), ctx);
const D = ctx.window.DATA;
const niveles = D.niveles.map((n) => n.n);
for (const n of niveles) {
  for (const k of ["dictado", "elige", "corregir", "ordenar", "papel"]) if (!D[k][n]?.length) err(`Falta ${k} para nivel ${n}`);
  if (D.dictado[n].length < 3) err(`Dictado nivel ${n}: se necesitan al menos 3 palabras`);
  const ws = D.dictado[n].map((x) => x.w); if (new Set(ws).size !== ws.length) err(`Dictado nivel ${n}: palabras repetidas`);
  D.dictado[n].forEach((x) => { if (x.w !== x.w.toLowerCase()) err(`Dictado «${x.w}» debe ir en minúsculas`); if (!x.ctx.endsWith(".")) err(`Dictado «${x.w}»: el contexto debe terminar en punto`); });
  D.elige[n].forEach((e, i) => {
    if (!e.o.includes("___")) err(`Elige n${n}#${i}: falta ___`);
    if (!(e.a >= 0 && e.a < e.ops.length)) err(`Elige n${n}#${i}: respuesta fuera de rango`);
    if (new Set(e.ops).size !== e.ops.length) err(`Elige n${n}#${i}: opciones repetidas`);
  });
  D.corregir[n].forEach((c, i) => {
    if (!c.bien.length) err(`Corregir n${n}#${i}: sin respuesta`);
    c.bien.forEach((b) => { if (!/^[¿¡]?[A-ZÁÉÍÓÚÑ]/.test(b) || !/[.?!]$/.test(b)) err(`Corregir n${n}#${i}: «${b}» debe iniciar con mayúscula y cerrar con signo`); });
    if (c.bien.includes(c.mal)) err(`Corregir n${n}#${i}: la oración «mal» ya es correcta`);
  });
  D.ordenar[n].forEach((o) => { if (o.split(" ").length < 3) err(`Ordenar: «${o}» es muy corta`); });
  if (!D.lecturas.some((l) => l.nivel === n)) err(`No hay lecturas de nivel ${n}`);
}
const ids = new Set();
D.lecturas.forEach((l) => {
  if (ids.has(l.id)) err(`Lectura repetida: ${l.id}`); ids.add(l.id);
  if (!niveles.includes(l.nivel)) err(`Lectura ${l.id}: nivel inválido`);
  if (l.preguntas.length !== 3) err(`Lectura ${l.id}: deben ser 3 preguntas`);
  l.preguntas.forEach((p, i) => { if (!(p.a >= 0 && p.a < p.ops.length)) err(`Lectura ${l.id} pregunta ${i}: respuesta fuera de rango`); });
  if (!l.abierta) err(`Lectura ${l.id}: falta pregunta abierta`);
});
for (const id of D.audiosLectura || []) {
  const l = D.lecturas.find((x) => x.id === id);
  if (!l) err(`Audio de lectura sin lectura: ${id}`);
  else if (!existsSync(join(SRC, "audio", `lectura-n${l.nivel}-${id}.mp3`))) err(`Falta el audio audio/lectura-n${l.nivel}-${id}.mp3`);
}
// Audios grabados de dictado (palabra y oración) y de la palabra del día
const slugA = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
for (const n of niveles) D.dictado[n].forEach((x, i) => { const b = `dictado-n${n}-${String(i + 1).padStart(2, "0")}-${slugA(x.w)}`; for (const f of [b, b + "-oracion"]) if (!existsSync(join(SRC, "audio", "dictado", f + ".mp3"))) err(`Falta audio/dictado/${f}.mp3`); });
D.palabras.forEach((p, i) => { const f = `palabra-${String(i + 1).padStart(2, "0")}-${slugA(p.p)}.mp3`; if (!existsSync(join(SRC, "audio", "palabras", f))) err(`Falta audio/palabras/${f}`); });
// Cada emoción que usa la app debe tener su imagen en src/avatar/
const appSrc = readFileSync(join(SRC, "app.js"), "utf8");
const emociones = JSON.parse(/const EMOCIONES = (\[[^\]]+\])/.exec(appSrc)[1]);
for (const e of emociones) if (!existsSync(join(SRC, "avatar", `${e}.webp`))) err(`Falta avatar/${e}.webp`);
for (const m of appSrc.matchAll(/avImg\("([a-z]+)"/g)) if (!emociones.includes(m[1])) err(`Emoción desconocida: ${m[1]}`);
for (const m of appSrc.matchAll(/(?:festejar|fbAv)\("[a-z]*",?\s*"([a-z]+)"/g)) if (!emociones.includes(m[1])) err(`Emoción desconocida: ${m[1]}`);
if (D.palabras.length < 30) err("Se necesitan al menos 30 palabras del día");
new Set(D.palabras.map((p) => p.p)).size !== D.palabras.length && err("Palabras del día repetidas");

if (errores.length) { console.error("✗ La compilación falló:\n - " + errores.join("\n - ")); process.exit(1); }

// 3) Salida
rmSync(DIST, { recursive: true, force: true });
mkdirSync(DIST, { recursive: true });
const archivos = readdirSync(SRC).filter((f) => statSync(join(SRC, f)).isFile());
const version = createHash("sha1").update(archivos.map((f) => readFileSync(join(SRC, f))).join("")).digest("hex").slice(0, 10);
for (const d of readdirSync(SRC).filter((f) => statSync(join(SRC, f)).isDirectory())) cpSync(join(SRC, d), join(DIST, d), { recursive: true });
for (const f of archivos) {
  if (f === "index.html") writeFileSync(join(DIST, f), readFileSync(join(SRC, f), "utf8").replaceAll("__VERSION__", version));
  else copyFileSync(join(SRC, f), join(DIST, f));
}
const total = niveles.reduce((s, n) => s + D.dictado[n].length + D.elige[n].length + D.corregir[n].length + D.ordenar[n].length + D.papel[n].length, 0) + D.lecturas.length;
console.log(`✓ Compilado en dist/ (versión ${version}) · ${niveles.length} niveles · ${total} ejercicios · ${D.lecturas.length} lecturas · ${D.palabras.length} palabras del día · ${(D.audiosLectura || []).length} lecturas con audio`);
