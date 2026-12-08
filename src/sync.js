/* Fusión del progreso de Andree entre dispositivos.
   Lo usan la página (navegador) y la función de Netlify (/api/estado), así ambos fusionan igual. */
(function (g) {
  "use strict";
  const LISTAS = ["log", "lecturas", "respuestas", "canjes", "examenes", "ejercicios", "reflexiones"];
  const ESCALARES = ["nivel", "nivelMax", "retosNivel", "examUnlock", "racha", "ajustes", "aciertos", "intentos"];
  const MAX_RETOS = 90;

  const idDe = (x, k) => x.id || `${k}|${x.f}|${x.m || x.titulo || x.robux || x.nivel || ""}`;
  // Entre dos copias del mismo examen gana la terminada, y luego la de más aciertos.
  const mejorExamen = (x, y) => (!!x.enCurso !== !!y.enCurso ? (x.enCurso ? y : x) : (y.aciertos || 0) > (x.aciertos || 0) ? y : x);
  const avanceReto = (r) => (r.completado ? 1000 : 0) + (r.paso || 0);

  function fusionar(a, b) {
    if (!a || typeof a !== "object") return b;
    if (!b || typeof b !== "object") return a;
    // Un reinicio desde la zona de papás sube la «época»: la más nueva reemplaza todo.
    const ea = a.epoca || 0, eb = b.epoca || 0;
    if (ea !== eb) return ea > eb ? a : b;

    const r = { ...a };
    for (const k of LISTAS) {
      const m = new Map();
      for (const x of a[k] || []) m.set(idDe(x, k), x);
      for (const x of b[k] || []) {
        const id = idDe(x, k);
        if (!m.has(id)) m.set(id, x);
        else if (k === "examenes") m.set(id, mejorExamen(m.get(id), x));
      }
      r[k] = [...m.values()].sort((x, y) => String(x.f).localeCompare(String(y.f)));
    }

    r.retos = { ...(a.retos || {}) };
    for (const [f, rb] of Object.entries(b.retos || {})) {
      const ra = r.retos[f];
      if (!ra || avanceReto(rb) > avanceReto(ra)) r.retos[f] = rb;
    }
    const fechas = Object.keys(r.retos).sort();
    while (fechas.length > MAX_RETOS) delete r.retos[fechas.shift()];

    r.hechas = { ...(b.hechas || {}), ...(a.hechas || {}) };

    const fuente = (b.tsEsc || 0) > (a.tsEsc || 0) ? b : a;
    for (const k of ESCALARES) if (k in fuente) r[k] = fuente[k];
    r.tsEsc = Math.max(a.tsEsc || 0, b.tsEsc || 0);

    calcularPuntos(r);
    return r;
  }

  // Los puntos salen del registro de movimientos, así nunca se cuentan dos veces.
  function calcularPuntos(s) {
    let p = 0, t = 0;
    for (const e of s.log || []) { const n = +e.n || 0; p += n; if (n > 0) t += n; }
    s.puntos = Math.max(0, p);
    s.totales = t;
    return s;
  }

  g.RetosSync = { fusionar, calcularPuntos, ESCALARES };
})(typeof globalThis !== "undefined" ? globalThis : window);
