import { readFileSync, writeFileSync } from "node:fs";
import vm from "node:vm";
const ctx = { window: {} }; vm.runInNewContext(readFileSync("src/data.js", "utf8"), ctx); const D = ctx.window.DATA;
const slug = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/ñ/g, "n").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const rows = [];
for (const n of [1, 2, 3, 4]) D.dictado[n].forEach((x, i) => {
  const b = `dictado-n${n}-${String(i + 1).padStart(2, "0")}-${slug(x.w)}`;
  rows.push(["Dictado", n, `${b}.mp3`, x.w, "Palabra sola, despacio y clara"]);
  rows.push(["Dictado", n, `${b}-oracion.mp3`, `${x.w}. ${x.ctx} ${x.w}.`, "Palabra, oración y otra vez la palabra"]);
});
D.palabras.forEach((p, i) => rows.push(["Palabra del día", "", `palabra-${String(i + 1).padStart(2, "0")}-${slug(p.p)}.mp3`, `${p.p}. ${p.def} Por ejemplo: ${p.ej}`, ""]));
D.lecturas.forEach((l) => rows.push(["Lectura", l.nivel, `lectura-n${l.nivel}-${l.id}.mp3`, `${l.titulo}. ${l.texto}`, "Ritmo natural de lectura"]));
writeFileSync("/home/claude/audios.json", JSON.stringify(rows));
const csv = [["Tipo","Nivel","Archivo","Texto","Nota"], ...rows].map(r => r.map(c => `"${String(c).replace(/"/g,'""')}"`).join(",")).join("\n");
writeFileSync("/home/claude/textos-para-audio.csv", "﻿" + csv);
console.log(rows.length, new Set(rows.map(r=>r[2])).size);
