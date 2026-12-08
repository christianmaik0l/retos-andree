/* Retos de Andree — app principal (sin dependencias). */
(() => {
  "use strict";
  const D = window.DATA;
  const KEY = "retosAndree.v1";
  const RETOS_PARA_EXAMEN = 3;
  const PIN_INICIAL = "1d202994285cac8bed234810b1d1b6c5099e412eca17febb7447aa14946d224f";
  const SYNC = window.RetosSync;
  async function hashPin(pin) {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`retos-andree:${pin}`));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
  }
  const APROBAR = 8;
  const PTS = { dictado: 10, dictado2: 5, elige: 5, corregir: 10, corregir2: 5, ordenar: 10, ordenar2: 5, pregunta: 10, abierta: 10, papel: 30, reto: 20, examen: 50 };
  const MIN_PALABRAS = { 1: 8, 2: 12, 3: 18, 4: 25 };

  // ---------- Utilidades ----------
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const app = $("#app");
  const pad = (n) => String(n).padStart(2, "0");
  const fechaLocal = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const hoy = () => fechaLocal(new Date());
  const ayer = () => { const d = new Date(); d.setDate(d.getDate() - 1); return fechaLocal(d); };
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const sinAcentos = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "");
  const normTexto = (s) => s.replace(/[“”«»]/g, '"').replace(/[‘’]/g, "'").trim().replace(/\s+/g, " ").replace(/\s+([.,!?;:])/g, "$1");
  const contarPalabras = (s) => (s.match(/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9]+/g) || []).length;
  const fmtFecha = (iso, opts = { day: "numeric", month: "short" }) => (iso.includes("T") ? new Date(iso) : new Date(...iso.split("-").map((x, i) => (i === 1 ? x - 1 : +x)))).toLocaleDateString("es-MX", opts);
  const diaLocal = (iso) => fechaLocal(new Date(iso));
  const pl = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

  function hash(str) { let h = 1779033703 ^ str.length; for (let i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); } return h >>> 0; }
  function rngDe(seed) { let a = typeof seed === "number" ? seed : hash(seed); return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function barajar(arr, rng = Math.random) { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  function indices(n, k, rng) { return barajar([...Array(n).keys()], rng).slice(0, k); }

  // ---------- Estado ----------
  const BASE = {
    v: 1, puntos: 0, totales: 0, nivel: 1, nivelMax: 1, retosNivel: 0,
    racha: { ultima: null, dias: 0 }, retos: {}, lecturas: [], respuestas: [], canjes: [], examenes: [],
    examUnlock: false, hechas: {}, log: [], ejercicios: [], reflexiones: [], aciertos: 0, intentos: 0,
    epoca: 0, tsEsc: 0,
    ajustes: { tasa: 20, pinHash: PIN_INICIAL }
  };
  const nuevoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  function cargar() {
    try {
      const r = JSON.parse(localStorage.getItem(KEY));
      if (!r) return clone(BASE);
      const s = { ...clone(BASE), ...r, ajustes: { ...BASE.ajustes, ...(r.ajustes || {}) }, racha: { ...BASE.racha, ...(r.racha || {}) } };
      delete s.ajustes.pin;
      return SYNC.calcularPuntos(s);
    } catch { return clone(BASE); }
  }
  let S = cargar();
  const escalares = () => JSON.stringify(SYNC.ESCALARES.map((k) => S[k]));
  let fotoEsc = escalares();
  function guardarLocal() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { toast("No se pudo guardar el progreso en este dispositivo."); }
  }
  function guardar() {
    const fechas = Object.keys(S.retos).sort();
    while (fechas.length > 90) delete S.retos[fechas.shift()];
    SYNC.calcularPuntos(S);
    const e = escalares(); if (e !== fotoEsc) { S.tsEsc = Date.now(); fotoEsc = e; }
    guardarLocal();
    pintarChips();
    programarSubida();
  }
  const robux = () => Math.floor(S.puntos / S.ajustes.tasa);
  const nivelInfo = (n = S.nivel) => D.niveles[n - 1];

  function sumar(n, motivo, id) {
    if (!n) return;
    id = id || nuevoId();
    if (S.log.some((e) => e.id === id)) return;
    S.log.push({ id, f: new Date().toISOString(), n, m: motivo });
    guardar();
    if (n > 0) toast(`+${n} puntos · ${motivo}`);
  }
  // Cada ejercicio queda registrado para el reporte de papás (tipo, si salió al primer intento y qué se practicó).
  function registrarIntento(ok, tipo, item, ctx) {
    S.intentos++; if (ok) S.aciertos++;
    if (!tipo) return;
    (S.ejercicios ||= []).push({ id: nuevoId(), f: new Date().toISOString(), tipo, ok: !!ok, item: String(item || "").slice(0, 120), examen: ctx && ctx.modo === "examen" ? true : undefined });
  }

  function pintarChips() {
    $("#chip-nivel").textContent = `Nivel ${S.nivel} · ${nivelInfo().nombre}`;
    $("#chip-pts").textContent = `★ ${S.puntos.toLocaleString("es-MX")} pts`;
    $("#chip-robux").textContent = `R$ ${robux()}`;
  }

  // ---------- Fotos (IndexedDB) ----------
  const fotosDB = {
    db: null,
    abrir() {
      return new Promise((res, rej) => {
        if (this.db) return res(this.db);
        if (!("indexedDB" in window)) return rej(new Error("sin indexedDB"));
        const r = indexedDB.open("retosAndree", 1);
        r.onupgradeneeded = () => r.result.createObjectStore("fotos", { keyPath: "id" });
        r.onsuccess = () => { this.db = r.result; res(this.db); };
        r.onerror = () => rej(r.error);
      });
    },
    async tx(modo, fn) {
      const db = await this.abrir();
      return new Promise((res, rej) => {
        const t = db.transaction("fotos", modo); const st = t.objectStore("fotos");
        const r = fn(st); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error);
      });
    },
    poner(o) { return this.tx("readwrite", (s) => s.put(o)); },
    todas() { return this.tx("readonly", (s) => s.getAll()).then((a) => (a || []).sort((x, y) => y.f.localeCompare(x.f))); },
    borrarTodo() { return this.tx("readwrite", (s) => s.clear()); }
  };
  function comprimir(file) {
    return new Promise((res, rej) => {
      const img = new Image(); const url = URL.createObjectURL(file);
      img.onload = () => {
        const max = 1400; let { width: w, height: h } = img;
        if (w > max || h > max) { const k = max / Math.max(w, h); w = Math.round(w * k); h = Math.round(h * k); }
        const c = document.createElement("canvas"); c.width = w; c.height = h;
        c.getContext("2d").drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url); res(c.toDataURL("image/jpeg", 0.75));
      };
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error("imagen")); };
      img.src = url;
    });
  }

  // ---------- Nube: el mismo progreso en cualquier dispositivo ----------
  const NUBE = /^https?:$/.test(location.protocol);
  let nubeEstado = NUBE ? "conectando" : "local";
  let subidaT = null, sincronizando = false, otraVez = false;
  let fotosNube = null, fotosCache = [];
  function programarSubida(ms = 1500) { if (!NUBE) return; clearTimeout(subidaT); subidaT = setTimeout(sincronizar, ms); }
  async function sincronizar() {
    if (!NUBE) return;
    if (sincronizando) { otraVez = true; return; }
    sincronizando = true; clearTimeout(subidaT); subidaT = null;
    try {
      const r = await fetch("/api/estado", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ estado: S }), cache: "no-store" });
      if (!r.ok) throw new Error(String(r.status));
      const d = await r.json();
      if (d.estado) aplicarRemoto(d.estado);
      nubeEstado = "ok";
      await subirFotosPendientes();
      await cargarFotosNube();
    } catch { nubeEstado = "sin-conexion"; }
    sincronizando = false; pintarNube();
    if (otraVez) { otraVez = false; programarSubida(300); }
  }
  function aplicarRemoto(remoto) {
    const antes = JSON.stringify(S);
    const m = SYNC.fusionar(S, remoto);
    if (m !== S) { for (const k of Object.keys(S)) delete S[k]; Object.assign(S, m); }
    S.ajustes = { ...BASE.ajustes, ...(S.ajustes || {}) };
    SYNC.calcularPuntos(S);
    fotoEsc = escalares(); guardarLocal(); pintarChips();
    if (JSON.stringify(S) !== antes) refrescarVista();
  }
  function pintarNube() {
    const el = $("#nube"); if (!el) return;
    el.textContent = { ok: "☁️ Progreso guardado en la nube: es el mismo en cualquier dispositivo.", "sin-conexion": "⚠️ Sin conexión: el progreso se guarda aquí y se sube en cuanto haya internet.", conectando: "Conectando con la nube…", local: "Tu progreso se guarda en este dispositivo." }[nubeEstado];
  }
  // Vuelve a dibujar las pantallas de consulta cuando llegan cambios de otro dispositivo.
  function refrescarVista() {
    if (!$("#modal").hidden) return;
    const r = location.hash.replace(/^#\/?/, "").split("/")[0];
    if (["", "robux", "lectura", "escritura", "fotos"].includes(r) || (r === "escribir" && location.hash.endsWith("/papel"))) ruta(true);
  }
  async function subirFotosPendientes() {
    let locales = [];
    try { locales = await fotosDB.todas(); } catch { return; }
    for (const f of locales.filter((x) => !x.subida && x.img)) {
      const r = await fetch("/api/fotos", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ foto: f }) });
      if (!r.ok) throw new Error("foto");
      await fotosDB.poner({ ...f, subida: true, img: null });
    }
  }
  async function cargarFotosNube() {
    const r = await fetch("/api/fotos", { cache: "no-store" });
    if (!r.ok) throw new Error("fotos");
    const nuevas = (await r.json()).fotos || [];
    const cambio = JSON.stringify(nuevas) !== JSON.stringify(fotosNube);
    fotosNube = nuevas;
    await listaFotos();
    if (cambio) refrescarVista();
  }
  // Fotos que aún no suben (con su imagen local) + las de la nube.
  async function listaFotos() {
    let locales = [];
    try { locales = await fotosDB.todas(); } catch { }
    const enNube = new Set((fotosNube || []).map((f) => f.id));
    const pend = locales.filter((f) => !enNube.has(f.id) && f.img).map((f) => ({ ...f, estado: "pendiente", src: f.img, sinSubir: true }));
    const nube = (fotosNube || []).map((f) => ({ ...f, src: `/api/fotos?id=${encodeURIComponent(f.id)}` }));
    fotosCache = [...pend, ...nube].sort((a, b) => String(b.f).localeCompare(String(a.f)));
    return fotosCache;
  }
  const estadoPapel = (clave) => (fotosCache.find((f) => f.clave === clave) || {}).estado;
  if (NUBE) {
    setInterval(() => { if (document.visibilityState === "visible") sincronizar(); }, 30000);
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") sincronizar(); });
    window.addEventListener("online", () => sincronizar());
    window.addEventListener("pagehide", () => {
      if (!subidaT || !navigator.sendBeacon) return;
      try { navigator.sendBeacon("/api/estado", new Blob([JSON.stringify({ estado: S })], { type: "application/json" })); } catch { }
    });
  }

  // ---------- Voz ----------
  const ttsOk = "speechSynthesis" in window;
  let voz = null;
  function cargarVoz() {
    if (!ttsOk) return;
    const vs = speechSynthesis.getVoices();
    voz = vs.find((v) => /es[-_]MX/i.test(v.lang)) || vs.find((v) => /es[-_](US|419)/i.test(v.lang)) || vs.find((v) => /^es/i.test(v.lang)) || null;
  }
  if (ttsOk) { cargarVoz(); speechSynthesis.onvoiceschanged = cargarVoz; }
  let audioActual = null;
  function callar() {
    if (audioActual) { audioActual.pause(); audioActual = null; }
    if (ttsOk) speechSynthesis.cancel();
  }
  // Reproduce la grabación de una lectura; si no existe o falla, usa la voz del navegador.
  // Reproduce grabaciones en orden; si alguna falla, usa la voz del navegador con el texto indicado.
  const slugAudio = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  function reproducirLista(urls, textoRespaldo, rate = 0.8) {
    callar();
    let i = 0;
    const siguiente = () => {
      if (i >= urls.length) { audioActual = null; return; }
      const a = new Audio(urls[i++]); audioActual = a;
      a.onended = () => { if (audioActual === a) siguiente(); };
      a.play().catch(() => { if (audioActual === a) { audioActual = null; hablar(textoRespaldo, rate); } });
    };
    siguiente();
  }
  function audioDictado(nivel, idx) {
    const w = D.dictado[nivel][idx];
    return `audio/dictado/dictado-n${nivel}-${String(idx + 1).padStart(2, "0")}-${slugAudio(w.w)}`;
  }
  function leerEnVoz(L, alTerminar) {
    callar();
    const conAudio = (D.audiosLectura || []).includes(L.id);
    if (!conAudio) { hablar(`${L.titulo}. ${L.texto}`, 0.9); return; }
    const a = new Audio(`audio/lectura-n${L.nivel}-${L.id}.mp3`);
    audioActual = a;
    a.onended = () => { if (audioActual === a) audioActual = null; alTerminar && alTerminar(); };
    a.play().catch(() => { if (audioActual === a) { audioActual = null; hablar(`${L.titulo}. ${L.texto}`, 0.9); } });
  }
  function hablar(t, rate = 0.8) {
    if (!ttsOk) return false;
    callar();
    const u = new SpeechSynthesisUtterance(t); u.lang = "es-MX"; if (voz) u.voice = voz; u.rate = rate;
    speechSynthesis.speak(u); return true;
  }

  // ---------- Interfaz común ----------
  let toastT;
  function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("ver"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("ver"), 2400); }
  function modal(html, alMontar, ancho = false) {
    const m = $("#modal");
    m.innerHTML = `<div class="card modal-box ${ancho ? "ancho" : ""} pop" role="dialog" aria-modal="true">${html}</div>`;
    m.hidden = false;
    const cerrar = () => { m.hidden = true; m.innerHTML = ""; document.removeEventListener("keydown", onEsc); };
    const onEsc = (e) => { if (e.key === "Escape") cerrar(); };
    document.addEventListener("keydown", onEsc);
    m.onclick = (e) => { if (e.target === m) cerrar(); };
    alMontar && alMontar($(".modal-box", m), cerrar);
    const f = $("input, button", m); f && f.focus();
    return cerrar;
  }
  function pedirPin(motivo, ok) {
    modal(`<h2>Solo para papás</h2><p>${esc(motivo)}</p>
      <input class="campo pin-input" id="pin" type="password" inputmode="numeric" maxlength="8" autocomplete="off" aria-label="PIN">
      <p class="small muted" id="pin-msg"></p>
      <div class="row"><button class="btn btn-azul" id="pin-ok">Entrar</button><button class="btn" id="pin-no">Cancelar</button></div>`,
    (box, cerrar) => {
      const go = async () => {
        const pin = $("#pin", box).value.trim();
        if (pin && (await hashPin(pin)) === S.ajustes.pinHash) { cerrar(); ok(pin); }
        else { $("#pin-msg", box).textContent = "PIN incorrecto."; $("#pin", box).value = ""; $("#pin", box).focus(); }
      };
      $("#pin-ok", box).onclick = go; $("#pin-no", box).onclick = cerrar;
      $("#pin", box).onkeydown = (e) => { if (e.key === "Enter") go(); };
    });
  }
  function confeti() {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const cols = ["#FF7A1A", "#FFC531", "#1FA45A", "#2F57D0", "#7A5AF8", "#E5484D"];
    for (let i = 0; i < 60; i++) {
      const c = document.createElement("i"); c.className = "confeti";
      c.style.left = Math.random() * 100 + "vw"; c.style.background = cols[i % cols.length];
      c.style.animationDelay = Math.random() * 0.5 + "s"; c.style.borderRadius = i % 3 ? "2px" : "50%";
      document.body.appendChild(c); setTimeout(() => c.remove(), 2400);
    }
  }
  // ---------- Avatar de Andree (25 emociones) ----------
  const EMOCIONES = ["neutral", "saluda", "risa", "emocionado", "orgulloso", "triste", "llora", "desanimado", "enfurrunado", "nervioso", "sorprendido", "asombrado", "asustado", "ups", "alivio", "dudoso", "enojado", "furioso", "frustrado", "guacala", "confundido", "curioso", "apenado", "pensando", "guino"];
  const ALEGRE = ["risa", "guino", "orgulloso", "emocionado"];
  const alAzar = (a) => a[Math.floor(Math.random() * a.length)];
  const avImg = (emo, alto = 96, extra = "") => `<img class="av-img av-pop ${extra}" src="avatar/${emo}.webp" alt="" aria-hidden="true" style="height:${alto}px" decoding="async">`;
  const fbAv = (clase, emo, html) => `<div class="feedback con-av ${clase}">${avImg(emo)}<div>${html}</div></div>`;
  // Video del monito leyendo: se reproduce completo una vez y luego repite solo la parte en que lee.
  const MONITO_LOOP = 6.3;
  const monitoHTML = (clase = "") => `<video class="video-monito ${clase}" src="video/monito-leyendo.mp4" poster="video/monito-leyendo.jpg" muted playsinline preload="auto" aria-label="El monito de Andree toma un libro del librero y se pone a leer"></video>`;
  function activarMonito(raiz, desdeLectura = false) {
    const v = $(".video-monito", raiz); if (!v) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    v.addEventListener("ended", () => { v.currentTime = MONITO_LOOP; v.play().catch(() => { }); });
    if (desdeLectura) { if (v.readyState >= 1) v.currentTime = MONITO_LOOP; else v.addEventListener("loadedmetadata", () => { v.currentTime = MONITO_LOOP; }, { once: true }); }
    v.play().catch(() => { });
  }
  function festejar(emo, titulo, texto = "") {
    const f = document.createElement("div");
    f.className = "festejo"; f.setAttribute("role", "status");
    f.innerHTML = `<div class="festejo-box">${avImg(emo, 210)}<strong>${esc(titulo)}</strong>${texto ? `<span>${esc(texto)}</span>` : ""}</div>`;
    const quitar = () => { f.classList.add("fuera"); setTimeout(() => f.remove(), 300); };
    f.onclick = quitar; document.body.appendChild(f); setTimeout(quitar, 2600);
    confeti();
  }
  // Precarga para que la cara aparezca al instante.
  window.addEventListener("load", () => EMOCIONES.forEach((e) => { const i = new Image(); i.src = `avatar/${e}.webp`; }));

  const TECLAS = ["á", "é", "í", "ó", "ú", "ü", "ñ", "¿", "?", "¡", "!", ","];
  function tecladoHTML(objetivo) {
    return `<div class="row" style="margin-top:10px" aria-label="Letras y signos especiales">${TECLAS.map((k) => `<button type="button" class="btn btn-sm" data-ins="${k}" data-obj="${objetivo}">${k}</button>`).join("")}</div>`;
  }
  function activarTeclado(raiz) {
    $$("[data-ins]", raiz).forEach((b) => (b.onclick = () => {
      const inp = $("#" + b.dataset.obj, raiz); if (!inp || inp.disabled) return;
      const s = inp.selectionStart ?? inp.value.length, e = inp.selectionEnd ?? inp.value.length;
      inp.value = inp.value.slice(0, s) + b.dataset.ins + inp.value.slice(e);
      inp.focus(); inp.setSelectionRange(s + 1, s + 1);
    }));
  }
  function diffPalabras(resp, bien) {
    const a = resp.split(" "), b = bien.split(" ");
    return a.map((w, i) => `<span class="${w === b[i] ? "" : "d-mal"}">${esc(w)}</span>`).join(" ");
  }

  // ---------- Fecha de canje ----------
  const esViernes = () => new Date().getDay() === 5;
  function proximoViernes() { const d = new Date(); const dif = (5 - d.getDay() + 7) % 7; d.setDate(d.getDate() + dif); return { d, dif }; }

  // ---------- Palabra del día ----------
  function palabraDelDia() {
    const d = new Date(); const dias = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
    return D.palabras[dias % D.palabras.length];
  }

  // ---------- Reto de hoy ----------
  function retoDeHoy() {
    const f = hoy();
    if (S.retos[f]) return S.retos[f];
    const n = S.nivel, rng = rngDe(`${f}-n${n}`);
    const lects = D.lecturas.filter((l) => l.nivel === n);
    const pendientes = lects.filter((l) => !S.hechas["lec-" + l.id]);
    const lec = (pendientes.length ? pendientes : lects)[Math.floor(rng() * (pendientes.length || lects.length))];
    const items = [
      ...indices(D.dictado[n].length, 3, rng).map((idx) => ({ tipo: "dictado", nivel: n, idx })),
      { tipo: "elige", nivel: n, idx: Math.floor(rng() * D.elige[n].length) },
      { tipo: "corregir", nivel: n, idx: Math.floor(rng() * D.corregir[n].length) },
      { tipo: "ordenar", nivel: n, idx: Math.floor(rng() * D.ordenar[n].length) },
      { tipo: "lectura", id: lec.id },
      { tipo: "papel", nivel: n, idx: Math.floor(rng() * D.papel[n].length) }
    ];
    S.retos[f] = { nivel: n, items, paso: 0, completado: false, pts: 0, aciertos: 0, total: 0 };
    guardar();
    return S.retos[f];
  }
  function actualizarRacha() {
    const f = hoy();
    if (S.racha.ultima === f) return;
    S.racha.dias = S.racha.ultima === ayer() ? S.racha.dias + 1 : 1;
    S.racha.ultima = f;
  }

  // ---------- Motor de ejercicios ----------
  function runner({ titulo, items, modo = "practica", inicio = 0, salir = "#/", onPaso, onFin }) {
    let i = inicio; const res = [];
    function paso() {
      if (i >= items.length) return onFin(res);
      app.innerHTML = `
        <div class="ej-head">
          <button class="btn btn-sm btn-naranja" data-terminar title="Guarda tu avance y termina por hoy">■ Terminar ejercicio</button>
          <div class="progreso">
            <div class="small muted"><b>${esc(titulo)}</b> · ${modo === "examen" ? "parte" : "paso"} ${i + 1} de ${items.length}${modo === "examen" ? " · sin segundas oportunidades" : ""}</div>
            <div class="barra" role="progressbar" aria-valuemin="0" aria-valuemax="${items.length}" aria-valuenow="${i}"><i style="width:${(i / items.length) * 100}%"></i></div>
          </div>
        </div>
        <section class="card ej-card pop" id="ej"></section>`;
      const it = items[i];
      EJ[it.tipo]($("#ej"), it, {
        modo,
        listo(r) { res.push(r); i++; onPaso && onPaso(i, r); window.scrollTo(0, 0); paso(); }
      });
    }
    paso();
  }

  // Muestra la retroalimentación y el botón «Siguiente».
  function cerrarPaso(el, ctx, { clase, html, r, pts, motivo, emo }) {
    emo = ctx.modo === "examen" ? "neutral" : emo || (clase === "ok" ? alAzar(ALEGRE) : clase === "mal" ? "triste" : "ups");
    if (ctx.modo !== "examen" && pts) sumar(pts, motivo);
    if (ctx.modo === "examen") html = "<span class='grande'>Respuesta registrada.</span>Sigue con la próxima pregunta.";
    const fb = $("#fb", el);
    fb.innerHTML = `${fbAv(ctx.modo === "examen" ? "" : clase, emo, html)}
      <div class="row" style="margin-top:14px"><button class="btn btn-azul" id="sig">Siguiente →</button></div>`;
    $$("input, textarea, .op, .ficha, #comp, [data-ins]", el).forEach((x) => (x.disabled = true));
    const sig = $("#sig", el); sig.focus();
    sig.onclick = () => ctx.listo({ ...r, pts: ctx.modo === "examen" ? 0 : pts || 0 });
  }

  const EJ = {
    dictado(el, it, ctx) {
      const w = D.dictado[it.nivel][it.idx]; let intento = 0;
      el.innerHTML = `
        <div class="ej-tipo">Dictado · ortografía</div>
        <p class="ej-instr">Escucha la palabra y escríbela con cuidado. Revisa letras y acentos antes de comprobar.</p>
        <div class="row">
          <button class="btn btn-azul" id="oir">🔊 Escuchar palabra</button>
          <button class="btn" id="oir2">🔊 Escuchar en una oración</button>
        </div>
        ${ttsOk ? "" : `<p class="feedback casi small">Este navegador no puede leer en voz alta. Pide a un adulto que te dicte la palabra. <button class="btn-link" id="ver-adulto">Mostrar palabra al adulto</button></p>`}
        <div style="margin-top:16px"><input class="campo" id="resp" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" aria-label="Escribe la palabra"></div>
        ${tecladoHTML("resp")}
        <div class="row" style="margin-top:16px"><button class="btn btn-verde" id="comp">Comprobar</button></div>
        <div id="fb"></div>`;
      activarTeclado(el);
      const base = audioDictado(it.nivel, it.idx);
      const oirPalabra = () => reproducirLista([`${base}.mp3`], w.w, 0.7);
      $("#oir", el).onclick = oirPalabra;
      $("#oir2", el).onclick = () => reproducirLista([`${base}.mp3`, `${base}-oracion.mp3`, `${base}.mp3`], `${w.w}. ${w.ctx} ${w.w}.`, 0.8);
      const va = $("#ver-adulto", el); if (va) va.onclick = () => pedirPin("Para mostrar la palabra del dictado.", () => toast(`Dicta: «${w.w}». ${w.ctx}`));
      setTimeout(oirPalabra, 350);
      const inp = $("#resp", el);
      const comp = () => {
        const r = inp.value.trim().toLowerCase();
        if (!r) { toast("Primero escribe la palabra."); inp.focus(); return; }
        if (r === w.w) {
          registrarIntento(intento === 0, "dictado", w.w, ctx);
          const pts = intento === 0 ? PTS.dictado : PTS.dictado2;
          return cerrarPaso(el, ctx, { clase: "ok", html: `<span class="grande">¡Perfecto! ✅</span>«${esc(w.w)}» está escrita sin errores.`, r: { aciertos: intento === 0 ? 1 : 0, total: 1 }, pts, motivo: "Dictado", emo: intento ? "alivio" : undefined });
        }
        const casi = sinAcentos(r) === sinAcentos(w.w);
        if (intento === 0 && ctx.modo !== "examen") {
          intento++;
          $("#fb", el).innerHTML = fbAv("casi", casi ? "ups" : "pensando", `${casi ? "<b>¡Casi!</b> Las letras están bien, pero revisa los acentos y la diéresis." : "<b>Revisa con calma.</b> Escúchala otra vez y fíjate en cada letra."} Tienes otro intento.`);
          inp.focus(); inp.select(); return;
        }
        registrarIntento(false, "dictado", w.w, ctx);
        cerrarPaso(el, ctx, { clase: "mal", html: `<span class="grande">Se escribe: ${esc(w.w)}</span>Tú escribiste: «${esc(r)}». Cópiala en tu cuaderno tres veces para recordarla.`, r: { aciertos: 0, total: 1 }, pts: 0 });
      };
      $("#comp", el).onclick = comp; inp.onkeydown = (e) => { if (e.key === "Enter") comp(); };
      inp.focus();
    },

    elige(el, it, ctx) {
      const e = D.elige[it.nivel][it.idx];
      el.innerHTML = `
        <div class="ej-tipo">Elige la correcta · ortografía</div>
        <p class="ej-instr">¿Cuál palabra está bien escrita?</p>
        <p class="huecos">${esc(e.o).replace("___", "<b>?</b>")}</p>
        <div class="ops">${e.ops.map((o, k) => `<button class="op" data-k="${k}">${esc(o)}</button>`).join("")}</div>
        <div id="fb"></div>`;
      $$(".op", el).forEach((b) => (b.onclick = () => {
        const k = +b.dataset.k, ok = k === e.a;
        registrarIntento(ok, "elige", e.ops[e.a], ctx);
        if (ctx.modo !== "examen") { b.classList.add(ok ? "ok" : "mal"); $$(".op", el)[e.a].classList.add("ok"); }
        $(".huecos b", el).textContent = e.ops[e.a];
        cerrarPaso(el, ctx, { clase: ok ? "ok" : "mal", html: `<span class="grande">${ok ? "¡Correcto! ✅" : "Esta vez no."}</span>${esc(e.tip)}`, r: { aciertos: ok ? 1 : 0, total: 1 }, pts: ok ? PTS.elige : 0, motivo: "Elige la correcta" });
      }));
    },

    corregir(el, it, ctx) {
      const c = D.corregir[it.nivel][it.idx]; let intento = 0;
      el.innerHTML = `
        <div class="ej-tipo">Corrige la oración · mayúsculas y puntuación</div>
        <p class="ej-instr">Esta oración tiene errores. Escríbela bien: mayúsculas, acentos y signos.</p>
        <p class="oracion-mal">${esc(c.mal)}</p>
        <input class="campo" id="resp" autocomplete="off" autocorrect="off" spellcheck="false" aria-label="Escribe la oración corregida">
        ${tecladoHTML("resp")}
        <div class="row" style="margin-top:16px"><button class="btn btn-verde" id="comp">Comprobar</button></div>
        <div id="fb"></div>`;
      activarTeclado(el);
      const inp = $("#resp", el); inp.focus();
      const comp = () => {
        const r = normTexto(inp.value);
        if (!r) { toast("Escribe la oración corregida."); return; }
        if (c.bien.includes(r)) {
          registrarIntento(intento === 0, "corregir", c.bien[0], ctx);
          return cerrarPaso(el, ctx, { clase: "ok", html: `<span class="grande">¡Excelente! ✅</span>${esc(c.tip)}`, r: { aciertos: intento === 0 ? 1 : 0, total: 1 }, pts: intento === 0 ? PTS.corregir : PTS.corregir2, motivo: "Oración corregida", emo: intento ? "alivio" : undefined });
        }
        if (intento === 0 && ctx.modo !== "examen") {
          intento++;
          $("#fb", el).innerHTML = fbAv("casi", "pensando", `<b>Pista:</b> ${esc(c.tip)}<div class="diff" style="margin-top:8px">Revisa lo marcado: ${diffPalabras(r, c.bien[0])}</div>`);
          inp.focus(); return;
        }
        registrarIntento(false, "corregir", c.bien[0], ctx);
        cerrarPaso(el, ctx, { clase: "mal", html: `<span class="grande">Así queda:</span><span style="font-size:1.3rem">${esc(c.bien[0])}</span><br><span class="small">${esc(c.tip)}</span>`, r: { aciertos: 0, total: 1 }, pts: 0 });
      };
      $("#comp", el).onclick = comp; inp.onkeydown = (e) => { if (e.key === "Enter") comp(); };
    },

    ordenar(el, it, ctx) {
      const oracion = D.ordenar[it.nivel][it.idx];
      const tokens = oracion.split(" ");
      let mezcla = barajar(tokens.map((t, k) => ({ t, k })));
      if (mezcla.every((m, k) => m.k === k)) mezcla.reverse();
      let resp = []; let intento = 0;
      el.innerHTML = `
        <div class="ej-tipo">Ordena la oración · escritura precisa</div>
        <p class="ej-instr">Toca las palabras en orden para formar una oración. Pista: la mayúscula va al inicio y el signo al final.</p>
        <div class="fichas respuesta" id="r" aria-label="Tu oración"></div>
        <p class="small muted" style="margin:8px 0">Toca una palabra de arriba para regresarla.</p>
        <div class="fichas" id="m" aria-label="Palabras disponibles"></div>
        <div class="row" style="margin-top:16px"><button class="btn btn-verde" id="comp">Comprobar</button><button class="btn" id="borrar">Empezar de nuevo</button></div>
        <div id="fb"></div>`;
      const pintar = () => {
        $("#r", el).innerHTML = resp.map((m, k) => `<button class="ficha" data-r="${k}">${esc(m.t)}</button>`).join("");
        $("#m", el).innerHTML = mezcla.map((m, k) => `<button class="ficha" data-m="${k}">${esc(m.t)}</button>`).join("");
        $$("[data-r]", el).forEach((b) => (b.onclick = () => { mezcla.push(resp.splice(+b.dataset.r, 1)[0]); pintar(); }));
        $$("[data-m]", el).forEach((b) => (b.onclick = () => { resp.push(mezcla.splice(+b.dataset.m, 1)[0]); pintar(); }));
      };
      pintar();
      $("#borrar", el).onclick = () => { mezcla = mezcla.concat(resp); resp = []; pintar(); };
      $("#comp", el).onclick = () => {
        if (mezcla.length) { toast("Usa todas las palabras."); return; }
        const r = resp.map((m) => m.t).join(" ");
        if (r === oracion) {
          registrarIntento(intento === 0, "ordenar", oracion, ctx);
          return cerrarPaso(el, ctx, { clase: "ok", html: `<span class="grande">¡Muy bien! ✅</span>${esc(oracion)}`, r: { aciertos: intento === 0 ? 1 : 0, total: 1 }, pts: intento === 0 ? PTS.ordenar : PTS.ordenar2, motivo: "Oración ordenada", emo: intento ? "alivio" : undefined });
        }
        if (intento === 0 && ctx.modo !== "examen") {
          intento++;
          $("#fb", el).innerHTML = fbAv("casi", "confundido", `<b>Todavía no.</b> Lee tu oración en voz alta: ¿tiene sentido? Empieza con la palabra que lleva mayúscula: <b>${esc(tokens[0])}</b>.`);
          return;
        }
        registrarIntento(false, "ordenar", oracion, ctx);
        cerrarPaso(el, ctx, { clase: "mal", html: `<span class="grande">Así queda:</span>${esc(oracion)}`, r: { aciertos: 0, total: 1 }, pts: 0 });
      };
    },

    lectura(el, it, ctx) {
      const L = D.lecturas.find((l) => l.id === it.id);
      const nPal = contarPalabras(L.texto);
      const acum = { aciertos: 0, total: 0, pts: 0 };
      const soloPreg = ctx.modo === "examen";

      const fluidez = () => {
        let t0 = 0, timer = null;
        el.innerHTML = `
          <div class="ej-tipo">Lectura · ${esc(L.titulo)}</div>
          <p class="ej-instr">Lee en voz alta, con calma y sin saltarte palabras. <b>Leer bien es más importante que leer rápido.</b> Pide a un adulto que te escuche.</p>
          <div class="row" style="justify-content:space-between"><span class="crono" id="crono" aria-live="off">0:00</span><span class="tag">${nPal} palabras</span></div>
          <div class="monito-previo" id="monito">${monitoHTML("chico")}<p class="small muted">¡Prepárate! Cuando estés listo, presiona «Empezar a leer».</p></div>
          <div class="lectura-texto oculto" id="txt" aria-hidden="true">${esc(L.texto)}</div>
          <div class="row" style="margin-top:16px"><button class="btn btn-verde" id="ini">▶ Empezar a leer</button><button class="btn btn-naranja" id="fin" hidden>■ Terminé</button><button class="btn" id="oir">🔊 Escuchar el texto primero</button></div>
          <div id="fb"></div>`;
        const oir = $("#oir", el);
        const etiqueta = () => (oir.textContent = "🔊 Escuchar el texto primero");
        oir.onclick = () => {
          $("#txt", el).classList.remove("oculto"); $("#txt", el).removeAttribute("aria-hidden");
          if (oir.dataset.sonando) { callar(); delete oir.dataset.sonando; etiqueta(); return; }
          oir.dataset.sonando = "1"; oir.textContent = "■ Detener audio";
          leerEnVoz(L, () => { delete oir.dataset.sonando; etiqueta(); });
        };
        activarMonito(el, true);
        $("#ini", el).onclick = () => {
          callar();
          const mon = $("#monito", el); if (mon) { $("video", mon)?.pause(); mon.remove(); }
          $("#txt", el).classList.remove("oculto"); $("#txt", el).removeAttribute("aria-hidden");
          $("#ini", el).hidden = true; $("#oir", el).hidden = true; $("#fin", el).hidden = false; $("#fin", el).focus();
          t0 = Date.now();
          timer = setInterval(() => { const s = Math.floor((Date.now() - t0) / 1000); $("#crono", el).textContent = `${Math.floor(s / 60)}:${pad(s % 60)}`; }, 250);
          limpiar.push(() => clearInterval(timer));
        };
        $("#fin", el).onclick = () => {
          clearInterval(timer);
          const seg = Math.max(1, Math.round((Date.now() - t0) / 1000));
          $("#fin", el).hidden = true;
          $("#fb", el).innerHTML = `
            <div class="feedback">
              <p><b>Adulto que escuchó:</b> ¿cuántas palabras leyó mal o se saltó?</p>
              <div class="errores-ops">${["0", "1", "2", "3", "4", "5+"].map((x, k) => `<button class="op" data-e="${k === 5 ? 6 : k}">${x}</button>`).join("")}</div>
            </div>`;
          $$("[data-e]", el).forEach((b) => (b.onclick = () => {
            const err = +b.dataset.e, prec = Math.max(0, (nPal - err) / nPal), ppm = Math.round(nPal / (seg / 60));
            if (ppm > 220) {
              $("#fb", el).innerHTML = `${fbAv("casi", "sorprendido", `<span class="grande">¡Uy, fue demasiado rápido!</span>Para que cuente, lee el texto completo en voz alta, palabra por palabra.`)}
                <div class="row" style="margin-top:14px"><button class="btn btn-azul" id="otra">Leer otra vez</button></div>`;
              $("#otra", el).onclick = fluidez; return;
            }
            const pts = prec >= 0.97 ? 10 : prec >= 0.9 ? 5 : 2;
            S.lecturas.push({ id: nuevoId(), lectura: L.id, f: new Date().toISOString(), titulo: L.titulo, palabras: nPal, seg, ppm, errores: err, prec: Math.round(prec * 100) });
            sumar(pts, "Lectura en voz alta");
            acum.pts += pts;
            const msg = prec >= 0.97 ? "¡Lectura muy precisa! 🌟" : prec >= 0.9 ? "¡Buena lectura! Sigue cuidando cada palabra." : "Vuelve a leerlo despacio; la práctica te hará más preciso.";
            $("#fb", el).innerHTML = `
              ${fbAv(prec >= 0.9 ? "ok" : "casi", prec >= 0.97 ? "orgulloso" : prec >= 0.9 ? "risa" : "pensando", `<span class="grande">${msg}</span>
                Precisión: <b>${Math.round(prec * 100)}%</b> · Tiempo: <b>${Math.floor(seg / 60)}:${pad(seg % 60)}</b> · <b>${ppm}</b> palabras por minuto`)}
              <div class="row" style="margin-top:14px"><button class="btn btn-azul" id="sig">Ahora, las preguntas →</button></div>`;
            $("#sig", el).focus(); $("#sig", el).onclick = () => pregunta(0);
          }));
        };
      };

      const pregunta = (k) => {
        if (k >= L.preguntas.length) return soloPreg ? terminar() : abierta();
        const P = L.preguntas[k];
        el.innerHTML = `
          <div class="ej-tipo">Comprensión · ${esc(P.t)}</div>
          <details ${soloPreg || k === 0 ? "open" : ""} style="margin-bottom:14px"><summary><b>${esc(L.titulo)}</b> (toca para ${soloPreg || k === 0 ? "ocultar" : "ver"} la lectura)</summary><div class="lectura-texto" style="margin-top:10px;font-size:1.15rem">${esc(L.texto)}</div></details>
          <p class="ej-instr">${esc(P.q)}</p>
          <div class="ops ops-texto">${P.ops.map((o, j) => `<button class="op" data-k="${j}">${esc(o)}</button>`).join("")}</div>
          <div id="fb"></div>`;
        $$(".op", el).forEach((b) => (b.onclick = () => {
          const ok = +b.dataset.k === P.a; registrarIntento(ok, "comp-" + P.t, L.titulo, ctx);
          acum.total++; if (ok) acum.aciertos++;
          $$(".op", el).forEach((x) => (x.disabled = true));
          if (!soloPreg) { b.classList.add(ok ? "ok" : "mal"); $$(".op", el)[P.a].classList.add("ok"); if (ok) { sumar(PTS.pregunta, "Comprensión"); acum.pts += PTS.pregunta; } }
          $("#fb", el).innerHTML = `${fbAv(soloPreg ? "" : ok ? "ok" : "mal", soloPreg ? "neutral" : ok ? alAzar(ALEGRE) : "confundido", soloPreg ? "Respuesta registrada." : ok ? "<span class='grande'>¡Correcto! ✅</span>" : `<span class="grande">La respuesta es:</span>${esc(P.ops[P.a])} Busca en el texto la parte que lo dice.`)}
            <div class="row" style="margin-top:14px"><button class="btn btn-azul" id="sig">Siguiente →</button></div>`;
          $("#sig", el).focus(); $("#sig", el).onclick = () => pregunta(k + 1);
        }));
      };

      const abierta = () => {
        const min = MIN_PALABRAS[L.nivel];
        el.innerHTML = `
          <div class="ej-tipo">Explícalo con tus palabras</div>
          <details style="margin-bottom:14px"><summary><b>${esc(L.titulo)}</b> (toca para ver la lectura)</summary><div class="lectura-texto" style="margin-top:10px;font-size:1.15rem">${esc(L.texto)}</div></details>
          <p class="ej-instr">${esc(L.abierta)}</p>
          <textarea class="campo" id="resp" aria-label="Tu respuesta" spellcheck="false"></textarea>
          ${tecladoHTML("resp")}
          <ul class="small" id="check" style="margin:12px 0 0;padding-left:20px">
            <li data-c="pal"><span class="mk"></span>Al menos ${min} palabras (llevas <span id="cuenta">0</span>)</li>
            <li data-c="may"><span class="mk"></span>Empieza con mayúscula</li>
            <li data-c="pun"><span class="mk"></span>Termina con punto (o ? o !)</li>
          </ul>
          <div class="row" style="margin-top:16px"><button class="btn btn-verde" id="comp">Entregar respuesta</button></div>
          <div id="fb"></div>`;
        activarTeclado(el);
        const ta = $("#resp", el);
        const revisar = () => {
          const v = ta.value.trim(); const n = contarPalabras(v);
          const r = { pal: n >= min, may: /^[¿¡"«]?[A-ZÁÉÍÓÚÑÜ]/.test(v), pun: /[.!?]["»]?$/.test(v) };
          $("#cuenta", el).textContent = n;
          $$("#check li", el).forEach((li) => { const ok = r[li.dataset.c]; li.style.color = ok ? "var(--verde)" : ""; li.style.fontWeight = ok ? "800" : ""; $(".mk", li).textContent = ok ? "✓ " : ""; });
          return r;
        };
        ta.oninput = () => { revisar(); };
        ta.focus();
        $("#comp", el).onclick = () => {
          const r = revisar();
          if (!r.pal || !r.may || !r.pun) {
            $("#fb", el).innerHTML = fbAv("casi", "pensando", `Revisa la lista: ${!r.pal ? "escribe un poco más, explica el <b>porqué</b>. " : ""}${!r.may ? "empieza con mayúscula. " : ""}${!r.pun ? "cierra con punto." : ""}`);
            return;
          }
          S.respuestas.push({ id: nuevoId(), lectura: L.id, f: new Date().toISOString(), titulo: L.titulo, pregunta: L.abierta, texto: ta.value.trim() });
          sumar(PTS.abierta, "Respuesta escrita"); acum.pts += PTS.abierta;
          terminar();
        };
      };

      const terminar = () => {
        if (!soloPreg) { S.hechas["lec-" + L.id] = true; guardar(); }
        ctx.listo({ aciertos: acum.aciertos, total: acum.total || L.preguntas.length, pts: acum.pts });
      };

      soloPreg ? pregunta(0) : fluidez();
    },

    papel(el, it, ctx) {
      const P = D.papel[it.nivel][it.idx]; const clave = `pap-${it.nivel}-${it.idx}`; let foto = null;
      el.innerHTML = `
        <div class="ej-tipo">Reto en papel · letra a mano</div>
        <h2>${esc(P.t)}</h2>
        <p class="ej-instr">${esc(P.d)}</p>
        <p class="muted">Usa lápiz y cuaderno. Cuando termines, tómale una foto clara a tu hoja y súbela. Un adulto la revisará y ganarás <b>${PTS.papel} puntos</b>.</p>
        <label class="foto-zona" id="zona">
          <input type="file" id="file" accept="image/*" capture="environment">
          <span style="font-size:2.4rem" aria-hidden="true">📷</span>
          <b>Tomar o elegir foto</b>
          <span class="small muted">La foto se guarda solo en este dispositivo.</span>
        </label>
        <div class="row" style="margin-top:16px">
          <button class="btn btn-verde" id="enviar" disabled>Enviar a revisión</button>
          ${ctx.modo === "reto" ? `<button class="btn" id="luego">La haré más tarde</button>` : ""}
        </div>
        <div id="fb"></div>`;
      $("#file", el).onchange = async (e) => {
        const f = e.target.files[0]; if (!f) return;
        try {
          foto = await comprimir(f);
          $("#zona", el).innerHTML = `<img src="${foto}" alt="Foto de tu hoja"><span class="small">Toca para cambiar la foto</span>`;
          $("#zona", el).appendChild(e.target);
          $("#enviar", el).disabled = false;
        } catch { toast("No se pudo abrir la foto. Intenta con otra."); }
      };
      $("#enviar", el).onclick = async () => {
        if (!foto) return;
        $("#enviar", el).disabled = true;
        try {
          await fotosDB.poner({ id: nuevoId(), f: new Date().toISOString(), clave, titulo: P.t, desc: P.d, nivel: it.nivel, img: foto, subida: false });
          await listaFotos(); programarSubida(100);
          cerrarPaso(el, { ...ctx, modo: ctx.modo === "examen" ? "practica" : ctx.modo }, { clase: "ok", html: `<span class="grande">¡Foto enviada! 📸</span>Cuando un adulto la revise en la Zona de papás, recibirás ${PTS.papel} puntos.`, r: { aciertos: 1, total: 1 }, pts: 0, emo: "apenado" });
        } catch {
          $("#enviar", el).disabled = false;
          toast("No se pudo guardar la foto en este dispositivo.");
        }
      };
      const luego = $("#luego", el);
      if (luego) luego.onclick = () => ctx.listo({ aciertos: 0, total: 0, pts: 0, pospuesto: true });
    }
  };

  // ---------- Terminar ejercicio: tres preguntas y se guarda el avance ----------
  const OPCIONES_REFLEXION = ["El dictado", "Elegir la palabra correcta", "Corregir oraciones", "Ordenar oraciones", "Leer en voz alta", "Las preguntas de la lectura", "Escribir mi respuesta", "La hoja en papel"];
  function reflexionDeHoy() { const f = hoy(); return [...(S.reflexiones || [])].reverse().find((r) => diaLocal(r.f) === f); }
  function terminarEjercicio() {
    callar();
    const previa = reflexionDeHoy() || {};
    const enExamen = /^#\/examen/.test(location.hash) && $(".ej-card");
    const chips = (nombre, sel) => `<div class="chips-op" role="group" data-grupo="${nombre}">${OPCIONES_REFLEXION.map((o) => `<button type="button" class="chip-op" aria-pressed="${sel === o}">${esc(o)}</button>`).join("")}</div>`;
    modal(`
      <div class="titulo-av">${avImg("alivio", 100)}<div><span class="eyebrow">Terminar ejercicio</span><h2>¡Buen trabajo, Andree!</h2></div></div>
      <p class="aviso-guardar">💾 Aquí <b>se guardará tu avance</b>. Antes de irte, contesta tres preguntas.</p>
      ${enExamen ? `<p class="small muted">Si terminas ahora, el examen de hoy cuenta con lo que llevas y no se puede retomar hasta mañana.</p>` : ""}
      <form id="reflexion" class="reflexion" novalidate>
        <fieldset><legend>1. ¿Qué fue lo que se te hizo más fácil?</legend>${chips("facil", previa.facil)}
          <input class="campo campo-sm" name="facilTxt" maxlength="200" placeholder="Cuéntame más (si quieres)" value="${esc(previa.facilTxt || "")}"></fieldset>
        <fieldset><legend>2. ¿Qué se te hizo más difícil?</legend>${chips("dificil", previa.dificil)}
          <input class="campo campo-sm" name="dificilTxt" maxlength="200" placeholder="Cuéntame más (si quieres)" value="${esc(previa.dificilTxt || "")}"></fieldset>
        <fieldset><legend>3. ¿De qué estás agradecido hoy?</legend>
          <textarea class="campo campo-sm" name="gracias" maxlength="300" rows="2" placeholder="Hoy estoy agradecido por…">${esc(previa.gracias || "")}</textarea></fieldset>
        <p class="small" id="ref-msg" role="alert"></p>
        <div class="row"><button class="btn btn-verde" type="submit">💾 Guardar y terminar</button><button class="btn" type="button" id="ref-no">Seguir practicando</button></div>
      </form>`, (box, cerrar) => {
      $$(".chips-op", box).forEach((g) => $$(".chip-op", g).forEach((b) => (b.onclick = () => { $$(".chip-op", g).forEach((x) => x.setAttribute("aria-pressed", x === b && x.getAttribute("aria-pressed") !== "true")); })));
      $("#ref-no", box).onclick = cerrar;
      $("#reflexion", box).onsubmit = async (e) => {
        e.preventDefault();
        const f = e.target, elegido = (g) => $(`[data-grupo="${g}"] [aria-pressed="true"]`, box)?.textContent || "";
        const r = { facil: elegido("facil"), facilTxt: f.facilTxt.value.trim(), dificil: elegido("dificil"), dificilTxt: f.dificilTxt.value.trim(), gracias: f.gracias.value.trim() };
        const falta = !(r.facil || r.facilTxt) ? "Dime qué se te hizo más fácil." : !(r.dificil || r.dificilTxt) ? "Dime qué se te hizo más difícil." : contarPalabras(r.gracias) < 2 ? "Escribe de qué estás agradecido hoy." : "";
        if (falta) { $("#ref-msg", box).textContent = falta; return; }
        (S.reflexiones ||= []).push({ id: nuevoId(), f: new Date().toISOString(), ...r });
        const primera = !previa.f;
        guardar();
        if (primera) sumar(5, "Reflexión del día", `reflexion-${hoy()}`);
        $("#reflexion", box).innerHTML = `<p class="aviso-guardar">⏳ Guardando tu avance…</p>`;
        if (NUBE) await sincronizar();
        cerrar();
        festejar("orgulloso", "¡Tu avance quedó guardado!", nubeEstado === "sin-conexion" ? "Se subirá a la nube en cuanto haya internet." : "Nos vemos en el próximo reto.");
        location.hash = "#/";
      };
    });
  }
  document.addEventListener("click", (e) => { const b = e.target.closest("[data-terminar]"); if (b) { e.preventDefault(); terminarEjercicio(); } });

  // ---------- Vistas ----------
  let limpiar = [];
  let nivelPractica = null;

  function vistaInicio() {
    const p = palabraDelDia(); const r = S.retos[hoy()];
    const estadoReto = !r ? "8 pasos · ~20 min" : r.completado ? "✓ Completado hoy" : `Vas en el paso ${r.paso + 1} de ${r.items.length}`;
    const fecha = new Date().toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long" });
    const pv = proximoViernes();
    const prog = Math.min(S.retosNivel, RETOS_PARA_EXAMEN);
    const racha = S.racha.ultima === hoy() || S.racha.ultima === ayer() ? S.racha.dias : 0;
    const prec = S.intentos ? Math.round((S.aciertos / S.intentos) * 100) : null;
    const ul = S.lecturas[S.lecturas.length - 1];
    app.innerHTML = `
      <div class="bento">
        <section class="tile b-hero">
          <div class="hero-av">${avImg(r && r.completado ? "orgulloso" : "saluda", 200)}</div>
          <div class="hero-txt">
            <span class="eyebrow">${esc(fecha)}</span>
            <h1>¡Hola, Andree!</h1>
            <p>Lee con calma, escribe con cuidado y gana Robux.</p>
            <a class="btn btn-primario" href="#/reto">${r && r.completado ? "Ver mi reto de hoy" : r && r.paso ? "Continuar mi reto" : "Empezar el reto de hoy"} →</a>
          </div>
        </section>

        <article class="tile b-palabra" aria-labelledby="pdd">
          <span class="eyebrow">Palabra del día</span>
          <p class="palabra-p" id="pdd">${esc(p.p)}</p>
          <div class="palabra-cat">${esc(p.cat)}</div>
          <p>${esc(p.def)}</p>
          <p class="palabra-ej">«${esc(p.ej)}»</p>
          <button class="btn btn-sm btn-vidrio" id="oir-pdd">🔊 Escuchar</button>
        </article>

        <a class="tile accion accion-reto" href="#/reto"><span class="ico" aria-hidden="true">🏆</span><strong>Reto de hoy</strong><span>Dictado, oraciones, lectura y papel</span><span class="estado">${estadoReto}</span></a>
        <a class="tile accion accion-lectura" href="#/lectura"><span class="ico" aria-hidden="true">📖</span><strong>Practicar lectura</strong><span>Lee en voz alta y responde</span><span class="estado">${D.lecturas.filter((l) => l.nivel <= S.nivelMax).length} lecturas</span></a>
        <a class="tile accion accion-escritura" href="#/escritura"><span class="ico" aria-hidden="true">✏️</span><strong>Practicar escritura</strong><span>Ortografía, signos y letra a mano</span><span class="estado">5 tipos de ejercicio</span></a>

        <div class="tile stat"><span class="eyebrow">Racha</span><span class="stat-num">🔥 ${racha}</span><span class="small muted">${racha === 1 ? "día seguido" : "días seguidos"}</span></div>
        <div class="tile stat"><span class="eyebrow">Puntos</span><span class="stat-num">${S.puntos.toLocaleString("es-MX")}</span><span class="small muted">${S.totales.toLocaleString("es-MX")} ganados en total</span></div>
        <div class="tile b-nivel">
          <span class="eyebrow">Nivel ${S.nivel} · ${esc(nivelInfo().nombre)}</span>
          <p class="small muted" style="margin:4px 0 10px">${esc(nivelInfo().meta)}</p>
          <div class="barra"><i style="width:${(prog / RETOS_PARA_EXAMEN) * 100}%"></i></div>
          <p class="small" style="margin:8px 0 0">${prog >= RETOS_PARA_EXAMEN ? `<a href="#/examen"><b>¡Ya puedes presentar el examen!</b></a>` : `${prog} de ${RETOS_PARA_EXAMEN} retos para el examen.`}</p>
        </div>
        <div class="tile b-prec">
          <span class="eyebrow">Precisión</span>
          <span class="stat-num">${prec !== null ? prec + "%" : "—"}</span>
          <span class="small muted">${prec !== null ? "de aciertos al primer intento" : "Aquí verás qué tan preciso eres."}</span>
          ${ul ? `<span class="small">Última lectura: <b>${ul.prec}%</b> en «${esc(ul.titulo)}»</span>` : ""}
        </div>

        <a class="tile b-robux" href="#/robux">
          <div>
            <span class="eyebrow">Mis Robux</span>
            <span class="stat-num">R$ ${robux()}</span>
            <span class="small">${esViernes() ? "<b>¡Hoy es viernes! Puedes canjear.</b>" : `Próximo canje: <b>viernes ${pv.d.getDate()}</b> · ${pv.dif === 1 ? "falta 1 día" : `faltan ${pv.dif} días`}`}${S.examUnlock ? "<br>Tienes un canje por examen aprobado." : ""}</span>
          </div>
          <div class="robux-av">${avImg(esViernes() || S.examUnlock ? "emocionado" : "pensando", 130)}</div>
        </a>
        <a class="tile b-monito" href="#/lectura" aria-label="Ir a practicar lectura">${monitoHTML()}</a>
        <section class="tile b-clima" aria-labelledby="clima-t">
          <div class="clima-top"><div><span class="eyebrow">Clima en Tijuana</span><h2 id="clima-t">Esta semana</h2></div><p class="clima-ahora" id="climaAhora"></p></div>
          <ol class="clima-dias" id="climaDias"><li class="small muted">Cargando el pronóstico…</li></ol>
          <p class="small muted" style="margin:10px 0 0">Pronóstico: <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo.com</a> (CC BY 4.0). Se actualiza cada 30 minutos.</p>
        </section>
      </div>`;
    pintarClima();
    $("#oir-pdd").onclick = () => reproducirLista([`audio/palabras/palabra-${String(D.palabras.indexOf(p) + 1).padStart(2, "0")}-${slugAudio(p.p)}.mp3`], `${p.p}. ${p.def} Por ejemplo: ${p.ej}`, 0.85);
    activarMonito(app, true);
  }
  // ---------- Clima de Tijuana (Open-Meteo, sin llave) ----------
  const CLIMA_URL = "https://api.open-meteo.com/v1/forecast?latitude=32.5149&longitude=-117.0382&current=temperature_2m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max&timezone=America%2FTijuana&forecast_days=7";
  const CLIMA_KEY = "andree-clima-v1";
  const DIAS_SEM = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
  function climaInfo(c) {
    if (c === 0) return ["☀️", "Soleado"]; if (c <= 2) return ["🌤️", "Algo nublado"]; if (c === 3) return ["☁️", "Nublado"];
    if (c === 45 || c === 48) return ["🌫️", "Neblina"]; if (c >= 51 && c <= 57) return ["🌦️", "Llovizna"];
    if ((c >= 61 && c <= 67) || (c >= 80 && c <= 82)) return ["🌧️", "Lluvia"]; if ((c >= 71 && c <= 77) || c === 85 || c === 86) return ["🌨️", "Nieve"];
    if (c >= 95) return ["⛈️", "Tormenta"]; return ["🌤️", "Variable"];
  }
  function climaConsejo(mx, mn, ll, vi) {
    if (ll >= 60) return "Lleva paraguas"; if (ll >= 35) return "Puede llover"; if (vi >= 35) return "Mucho viento";
    if (mn <= 8) return "Ponte chamarra"; if (mx >= 30) return "Toma mucha agua"; if (mn <= 12) return "Sudadera temprano"; return "Buen día para salir";
  }
  async function pintarClima() {
    let c = null; try { c = JSON.parse(localStorage.getItem(CLIMA_KEY) || "null"); } catch { }
    if (c) dibujarClima(c.data);
    if (c && Date.now() - c.at < 30 * 60e3) return;
    let data = null;
    for (const u of (NUBE ? ["/api/clima", CLIMA_URL] : [CLIMA_URL])) { try { const r = await fetch(u, { cache: "no-store" }); if (r.ok) { data = await r.json(); if (data && data.daily) break; } } catch { } }
    if (!data || !data.daily) { if (!c && $("#climaDias")) $("#climaDias").innerHTML = '<li class="small muted">No pudimos cargar el clima. Revisa el internet.</li>'; return; }
    try { localStorage.setItem(CLIMA_KEY, JSON.stringify({ at: Date.now(), data })); } catch { }
    dibujarClima(data);
  }
  function dibujarClima(d) {
    const box = $("#climaDias"), ah = $("#climaAhora"); if (!box || !d || !d.daily) return;
    const t = d.daily;
    if (ah && d.current) { const [e, n] = climaInfo(d.current.weather_code); ah.innerHTML = `<span class="clima-big">${e}</span><b>${Math.round(d.current.temperature_2m)}°C</b><span>Ahorita · ${n}</span>`; }
    box.innerHTML = t.time.map((dia, i) => {
      const [e, n] = climaInfo(t.weather_code[i]), mx = Math.round(t.temperature_2m_max[i]), mn = Math.round(t.temperature_2m_min[i]);
      const ll = (t.precipitation_probability_max || [])[i] ?? 0, vi = Math.round((t.wind_speed_10m_max || [])[i] ?? 0);
      const f = new Date(dia + "T12:00:00"), nom = i === 0 ? "Hoy" : i === 1 ? "Mañana" : DIAS_SEM[f.getDay()];
      return `<li class="${i === 0 ? "hoy" : ""}"><b>${nom}</b><span class="clima-e" role="img" aria-label="${n}">${e}</span><span class="clima-t"><b>${mx}°</b> ${mn}°</span><span class="small muted">💧 ${ll}%</span><span class="clima-tip">${climaConsejo(mx, mn, ll, vi)}</span></li>`;
    }).join("");
  }

  function ultimaLectura() {
    const l = S.lecturas[S.lecturas.length - 1];
    return l ? `<p class="small" style="margin:0">Última lectura: <b>${l.prec}%</b> de precisión en «${esc(l.titulo)}».</p>` : "";
  }

  function vistaReto() {
    const f = hoy(); const r = retoDeHoy();
    if (r.completado) {
      app.innerHTML = `
        <section class="card center pop" style="max-width:640px;margin:0 auto">
          ${avImg("orgulloso", 190)}
          <h1>¡Reto de hoy completado!</h1>
          <p>Ganaste <b>${r.pts} puntos</b> hoy en el reto. Acertaste ${r.aciertos} de ${r.total} al primer intento.</p>
          <p class="muted">Mañana habrá un reto nuevo. Mientras tanto, puedes seguir practicando.</p>
          <div class="row" style="justify-content:center"><a class="btn btn-amarillo" href="#/lectura">Practicar lectura</a><a class="btn" href="#/escritura">Practicar escritura</a><button class="btn btn-naranja" data-terminar>■ Terminar ejercicio</button></div>
        </section>`;
      return;
    }
    const nombres = { dictado: "Dictado", elige: "Elige la correcta", corregir: "Corrige la oración", ordenar: "Ordena la oración", lectura: "Lectura y comprensión", papel: "Reto en papel" };
    app.innerHTML = `
      <section class="card" style="max-width:720px;margin:0 auto">
        <div class="titulo-av">${avImg(r.paso ? "guino" : "curioso", 120)}<div>
        <span class="tag">Nivel ${r.nivel} · ${esc(nivelInfo(r.nivel).nombre)}</span>
        <h1 style="margin-top:10px">Reto de hoy</h1></div></div>
        <p>Haz cada paso con calma. Si te equivocas, tienes un segundo intento. Al terminar ganas <b>${PTS.reto} puntos extra</b>.</p>
        <ol style="padding-left:22px;line-height:1.9">${r.items.map((it, k) => `<li style="${k < r.paso ? "text-decoration:line-through;color:var(--gris)" : ""}">${nombres[it.tipo]}${it.tipo === "lectura" ? `: «${esc(D.lecturas.find((l) => l.id === it.id).titulo)}»` : ""}${k < r.paso ? " ✓" : ""}</li>`).join("")}</ol>
        <div class="row"><button class="btn btn-naranja" id="go">${r.paso ? `Continuar (paso ${r.paso + 1})` : "¡Empezar!"}</button><a class="btn" href="#/">Volver</a></div>
      </section>`;
    $("#go").onclick = () => runner({
      titulo: "Reto de hoy", items: r.items, modo: "reto", inicio: r.paso,
      onPaso(i, res) { const r = S.retos[f]; r.paso = Math.max(r.paso, i); r.pts += res.pts || 0; r.aciertos += res.aciertos || 0; r.total += res.total || 0; guardar(); },
      onFin() {
        const r = S.retos[f];
        r.completado = true; r.pts += PTS.reto; S.retosNivel++; actualizarRacha(); guardar();
        sumar(PTS.reto, "¡Reto de hoy completado!", `reto-${f}`); vistaReto(); festejar("emocionado", "¡Reto de hoy completado!", `+${PTS.reto} puntos extra`);
      }
    });
  }

  function tabsNivel(onCambio) {
    if (!nivelPractica || nivelPractica > S.nivelMax) nivelPractica = S.nivel;
    const html = `<div class="niveles-tabs" role="group" aria-label="Nivel">${D.niveles.map((n) => `<button class="nivel-tab" data-n="${n.n}" aria-pressed="${n.n === nivelPractica}" ${n.n > S.nivelMax ? "disabled title='Aprueba el examen para desbloquear'" : ""}>${n.n > S.nivelMax ? "🔒 " : ""}Nivel ${n.n} · ${esc(n.nombre)}</button>`).join("")}</div>`;
    setTimeout(() => $$(".nivel-tab").forEach((b) => (b.onclick = () => { if (b.disabled) return; nivelPractica = +b.dataset.n; onCambio(); })));
    return html;
  }

  function vistaLecturaMenu() {
    app.innerHTML = `
      <section class="lectura-hero">
        <div>
          <h1>Practicar lectura</h1>
          <p>Elige una lectura. Primero la lees en voz alta (lo importante es leer cada palabra bien), luego respondes qué pasó, por qué pasó y cuál es la idea principal.</p>
        </div>
        ${monitoHTML()}
      </section>
      ${tabsNivel(vistaLecturaMenu)}
      <div class="opciones-grid">${D.lecturas.filter((l) => l.nivel === nivelPractica).map((l) => {
        const hist = S.lecturas.filter((x) => (x.lectura || x.id) === l.id); const mejor = hist.length ? Math.max(...hist.map((x) => x.prec)) : null;
        return `<a class="opcion-card ${S.hechas["lec-" + l.id] ? "hecha" : ""}" href="#/leer/${l.id}">
          <span class="tag">${contarPalabras(l.texto)} palabras</span><strong>${esc(l.titulo)}</strong>
          <span class="small muted">${mejor !== null ? `Mejor precisión: ${mejor}% · leída ${hist.length} ${hist.length === 1 ? "vez" : "veces"}` : "Nueva"}</span></a>`;
      }).join("")}</div>`;
    activarMonito(app);
  }

  function vistaLeer(id) {
    const L = D.lecturas.find((l) => l.id === id);
    if (!L || L.nivel > S.nivelMax) { location.hash = "#/lectura"; return; }
    runner({
      titulo: L.titulo, items: [{ tipo: "lectura", id }], salir: "#/lectura",
      onFin(res) { resumen("Lectura terminada", res, "#/lectura", `#/leer/${id}`); }
    });
  }

  const TIPOS_ESC = {
    dictado: { t: "Dictado", d: "Escucha 5 palabras y escríbelas sin errores.", n: 5, ico: "🔊" },
    elige: { t: "Elige la correcta", d: "Encuentra la palabra bien escrita.", n: 6, ico: "✅" },
    corregir: { t: "Corrige la oración", d: "Mayúsculas, acentos, comas y signos.", n: 4, ico: "🛠️" },
    ordenar: { t: "Ordena la oración", d: "Arma oraciones con sentido.", n: 4, ico: "🧩" },
    papel: { t: "Retos en papel", d: "Escribe a mano y sube una foto.", n: 1, ico: "📷" }
  };
  function vistaEscrituraMenu() {
    app.innerHTML = `
      <div class="titulo-av">${avImg("guino", 110)}<h1>Practicar escritura</h1></div>
      <p>Escribir bien es escribir con cuidado: revisa cada letra, cada acento y cada signo antes de comprobar.</p>
      ${tabsNivel(vistaEscrituraMenu)}
      <div class="opciones-grid">${Object.entries(TIPOS_ESC).map(([k, v]) => `<a class="opcion-card" href="#/escribir/${k}"><span style="font-size:1.8rem" aria-hidden="true">${v.ico}</span><strong>${v.t}</strong><span class="small muted">${v.d}</span></a>`).join("")}
        <a class="opcion-card" href="#/fotos"><span style="font-size:1.8rem" aria-hidden="true">🖼️</span><strong>Mis fotos</strong><span class="small muted">Revisa qué hojas ya aprobaron.</span></a>
      </div>`;
  }

  function vistaEscribir(tipo) {
    if (!TIPOS_ESC[tipo]) { location.hash = "#/escritura"; return; }
    if (!nivelPractica || nivelPractica > S.nivelMax) nivelPractica = S.nivel;
    const n = nivelPractica;
    if (tipo === "papel") {
      app.innerHTML = `
        <a class="btn btn-sm" href="#/escritura">← Volver</a>
        <h1 style="margin-top:16px">Retos en papel · Nivel ${n}</h1>
        <p>Elige un reto, escríbelo en tu cuaderno con tu mejor letra y sube la foto.</p>
        <div class="opciones-grid">${D.papel[n].map((p, k) => {
          const st = estadoPapel(`pap-${n}-${k}`);
          return `<button class="opcion-card ${st === "aprobada" ? "hecha" : ""}" data-k="${k}"><strong>${esc(p.t)}</strong><span class="small">${esc(p.d)}</span><span class="small muted">${st === "aprobada" ? "✓ Aprobada" : st === "pendiente" ? "⏳ En revisión" : st === "rechazada" ? "↺ Hay que repetirla" : `+${PTS.papel} puntos`}</span></button>`;
        }).join("")}</div>`;
      $$("[data-k]").forEach((b) => (b.onclick = () => runner({ titulo: "Reto en papel", items: [{ tipo: "papel", nivel: n, idx: +b.dataset.k }], salir: "#/escritura", onFin: (res) => resumen("¡Hoja enviada!", res, "#/escritura", "#/escribir/papel") })));
      return;
    }
    const banco = { dictado: D.dictado, elige: D.elige, corregir: D.corregir, ordenar: D.ordenar }[tipo][n];
    const items = indices(banco.length, Math.min(TIPOS_ESC[tipo].n, banco.length)).map((idx) => ({ tipo, nivel: n, idx }));
    runner({ titulo: TIPOS_ESC[tipo].t, items, salir: "#/escritura", onFin: (res) => resumen(TIPOS_ESC[tipo].t, res, "#/escritura", `#/escribir/${tipo}`) });
  }

  function resumen(titulo, res, volver, otra) {
    const a = res.reduce((s, r) => s + (r.aciertos || 0), 0), t = res.reduce((s, r) => s + (r.total || 0), 0), p = res.reduce((s, r) => s + (r.pts || 0), 0);
    if (t && a === t) confeti();
    app.innerHTML = `
      <section class="card center pop" style="max-width:620px;margin:0 auto">
        ${avImg(!t ? "apenado" : a / t >= 0.8 ? alAzar(["orgulloso", "guino", "risa"]) : a / t >= 0.5 ? "pensando" : "desanimado", 180)}
        <h1>${esc(titulo)}</h1>
        ${t ? `<p style="font-size:1.25rem">Aciertos al primer intento: <b>${a} de ${t}</b></p>` : ""}
        <p>Puntos ganados: <b>${p}</b></p>
        <p class="muted">${t && a / t >= 0.8 ? "¡Muy preciso! Así se hace." : "Cada error es una pista para mejorar. ¡Inténtalo otra vez!"}</p>
        <div class="row" style="justify-content:center"><a class="btn btn-azul" href="${otra}" id="otra">Otra vez</a><a class="btn" href="${volver}">Volver</a><button class="btn btn-naranja" data-terminar>■ Terminar ejercicio</button></div>
      </section>`;
    $("#otra").onclick = (e) => { if (location.hash === otra) { e.preventDefault(); ruta(); } };
  }

  async function vistaFotos() {
    app.innerHTML = `<a class="btn btn-sm" href="#/escritura">← Volver</a><h1 style="margin-top:16px">Mis fotos</h1><div id="lista" class="stack"><p>Cargando…</p></div>`;
    const fotos = await listaFotos();
    if (!$("#lista")) return;
    const etiqueta = { pendiente: "⏳ En revisión", aprobada: "✓ Aprobada", rechazada: "↺ Repetir" };
    $("#lista").innerHTML = fotos.length ? `<div class="opciones-grid">${fotos.map((f) => `
      <div class="opcion-card ${f.estado === "aprobada" ? "hecha" : ""}" style="cursor:default">
        <img src="${f.src}" alt="Hoja: ${esc(f.titulo)}" loading="lazy" style="width:100%;border:2px solid var(--tinta);border-radius:10px">
        <strong>${esc(f.titulo)}</strong><span class="small">${fmtFecha(f.f)} · ${f.sinSubir ? "⬆️ Por subir" : etiqueta[f.estado]}</span>
        ${f.nota ? `<span class="small"><b>Nota:</b> ${esc(f.nota)}</span>` : ""}
      </div>`).join("")}</div>` : `<div class="titulo-av">${avImg("confundido", 110)}<p class="muted">Todavía no has subido fotos. Haz un reto en papel para empezar.</p></div>`;
  }

  function vistaRobux() {
    const pv = proximoViernes(); const puede = (esViernes() || S.examUnlock) && robux() > 0;
    app.innerHTML = `
      <section class="card robux-hero">
        <div class="robux-av">${avImg(puede ? "emocionado" : robux() > 0 ? "pensando" : "dudoso", 150)}<div class="moneda moneda-sm" aria-hidden="true">R$</div></div>
        <div>
          <div class="small" style="font-weight:800;opacity:.9">TUS ROBUX PARA CANJEAR</div>
          <div class="robux-num">${robux()} Robux</div>
          <p style="margin:6px 0 0">Tienes ${S.puntos.toLocaleString("es-MX")} puntos. Cada <b>${S.ajustes.tasa} puntos = 1 Robux</b>.</p>
        </div>
      </section>
      <div class="mini-grid">
        <div class="mini">
          <h3>¿Cuándo canjeo?</h3>
          <p class="small">Puedes canjear <b>cada viernes</b> y <b>después de aprobar un examen</b>. Un adulto confirma el canje con su PIN.</p>
          <p class="small">${esViernes() ? "✅ <b>Hoy es viernes.</b>" : `Próximo viernes: <b>${pv.d.toLocaleDateString("es-MX", { day: "numeric", month: "long" })}</b> (${pv.dif === 1 ? "falta 1 día" : `faltan ${pv.dif} días`}).`}${S.examUnlock ? "<br>✅ <b>Tienes un canje por examen aprobado.</b>" : ""}</p>
          <button class="btn btn-verde" id="canjear" ${puede ? "" : "disabled"}>Canjear ${robux()} Robux</button>
        </div>
        <div class="mini">
          <h3>Examen de nivel ${S.nivel}</h3>
          <p class="small">10 preguntas. Necesitas ${APROBAR} para aprobar. Si apruebas: subes de nivel, ganas ${PTS.examen} puntos y desbloqueas un canje.</p>
          <a class="btn btn-naranja btn-sm" href="#/examen">Ir al examen</a>
        </div>
      </div>
      <section class="card" style="margin-top:24px">
        <h2>Mis canjes</h2>
        ${S.canjes.length ? `<div class="tabla-wrap"><table class="tabla"><thead><tr><th>Fecha</th><th>Robux</th><th>Motivo</th></tr></thead><tbody>${S.canjes.slice().reverse().map((c) => `<tr><td>${fmtFecha(c.f, { day: "numeric", month: "long", year: "numeric" })}</td><td><b>${c.robux}</b></td><td>${c.motivo === "examen" ? "Examen aprobado" : "Viernes"}</td></tr>`).join("")}</tbody></table></div>` : `<p class="muted">Aún no hay canjes. ¡Sigue sumando puntos!</p>`}
      </section>`;
    $("#canjear").onclick = () => pedirPin(`Confirmar el canje de ${robux()} Robux para Andree.`, () => {
      const rb = robux(); if (!rb) return;
      const motivo = esViernes() ? "viernes" : "examen";
      const id = nuevoId(), f = new Date().toISOString();
      S.canjes.push({ id, f, robux: rb, puntos: rb * S.ajustes.tasa, motivo });
      S.log.push({ id: "canje-" + id, f, n: -rb * S.ajustes.tasa, m: `Canje de ${rb} Robux` });
      if (motivo === "examen") S.examUnlock = false;
      guardar(); vistaRobux(); festejar("risa", `¡${rb} Robux canjeados!`, "Un adulto te los pasará a tu cuenta.");
    });
  }

  function vistaExamen() {
    const hecho = S.examenes.find((e) => diaLocal(e.f) === hoy());
    const listo = S.retosNivel >= RETOS_PARA_EXAMEN;
    if (!listo || hecho) {
      app.innerHTML = `
        <section class="card" style="max-width:640px;margin:0 auto">
          <div class="titulo-av">${avImg(hecho ? "desanimado" : "dudoso", 120)}<h1>Examen de nivel ${S.nivel}</h1></div>
          ${hecho ? `<p>Ya presentaste un examen hoy (${hecho.aciertos} de 10). Puedes volver a intentarlo mañana.</p>` :
            `<p>Para presentar el examen necesitas completar <b>${RETOS_PARA_EXAMEN} retos de hoy</b> en este nivel. Llevas <b>${S.retosNivel}</b>.</p>
             <div class="barra"><i style="width:${(S.retosNivel / RETOS_PARA_EXAMEN) * 100}%"></i></div>`}
          <div class="row" style="margin-top:16px"><a class="btn btn-naranja" href="#/reto">Ir al reto de hoy</a><a class="btn" href="#/">Inicio</a></div>
        </section>`;
      return;
    }
    const n = S.nivel, rng = Math.random;
    const lects = D.lecturas.filter((l) => l.nivel === n);
    const items = [
      ...indices(D.dictado[n].length, 2, rng).map((idx) => ({ tipo: "dictado", nivel: n, idx })),
      ...indices(D.elige[n].length, 3, rng).map((idx) => ({ tipo: "elige", nivel: n, idx })),
      { tipo: "corregir", nivel: n, idx: Math.floor(rng() * D.corregir[n].length) },
      { tipo: "ordenar", nivel: n, idx: Math.floor(rng() * D.ordenar[n].length) },
      { tipo: "lectura", id: lects[Math.floor(rng() * lects.length)].id }
    ];
    app.innerHTML = `
      <section class="card" style="max-width:640px;margin:0 auto">
        <div class="titulo-av">${avImg("nervioso", 120)}<div>
        <span class="tag">Nivel ${n} · ${esc(nivelInfo().nombre)}</span>
        <h1 style="margin-top:10px">Examen de nivel</h1></div></div>
        <p>Son <b>10 preguntas</b>: dictado, ortografía, una oración para corregir, una para ordenar y 3 preguntas de una lectura.</p>
        <p>En el examen <b>no hay segundo intento</b>. Tómate tu tiempo y revisa antes de comprobar. Necesitas <b>${APROBAR} de 10</b>.</p>
        <p class="muted small">Solo se puede presentar un examen al día.</p>
        <div class="row"><button class="btn btn-naranja" id="go">Empezar examen</button><a class="btn" href="#/">Todavía no</a></div>
      </section>`;
    $("#go").onclick = () => {
      S.examenes.push({ id: nuevoId(), f: new Date().toISOString(), nivel: n, aciertos: 0, aprobado: false, enCurso: true }); guardar();
      const reg = S.examenes[S.examenes.length - 1];
      runner({
        titulo: `Examen nivel ${n}`, items, modo: "examen", salir: "#/",
        onPaso(i, r) { reg.aciertos += r.aciertos || 0; guardar(); },
        onFin() {
          delete reg.enCurso; reg.aprobado = reg.aciertos >= APROBAR;
          let extra = "";
          if (reg.aprobado) {
            S.examUnlock = true; S.retosNivel = 0;
            if (S.nivel < D.niveles.length) { S.nivel++; S.nivelMax = Math.max(S.nivelMax, S.nivel); extra = `¡Subiste al nivel ${S.nivel}: ${nivelInfo().nombre}!`; }
            else extra = "¡Eres Leyenda! Sigue practicando para mantener tu nivel.";
            guardar(); sumar(PTS.examen, "Examen aprobado"); setTimeout(() => festejar("emocionado", "¡Aprobaste el examen!", extra), 50);
          } else guardar();
          app.innerHTML = `
            <section class="card center pop" style="max-width:620px;margin:0 auto">
              ${avImg(reg.aprobado ? "orgulloso" : "desanimado", 190)}
              <h1>${reg.aprobado ? "¡Aprobaste!" : "Casi lo logras"}</h1>
              <p style="font-size:1.3rem">Obtuviste <b>${reg.aciertos} de 10</b>.</p>
              <p>${reg.aprobado ? `${extra} Además, desbloqueaste un canje de Robux.` : `Necesitas ${APROBAR}. Practica un poco más y vuelve a intentarlo mañana.`}</p>
              <div class="row" style="justify-content:center">${reg.aprobado ? `<a class="btn btn-verde" href="#/robux">Canjear Robux</a>` : `<a class="btn btn-azul" href="#/escritura">Practicar</a>`}<button class="btn btn-naranja" data-terminar>■ Terminar ejercicio</button></div>
            </section>`;
        }
      });
    };
  }

  // ---------- Zona de papás ----------
  let papasOK = false, papasPin = "";
  // ---------- Reporte para papás ----------
  const NOMBRES_HAB = { dictado: "Dictado", elige: "Elegir la palabra correcta", corregir: "Corregir oraciones", ordenar: "Ordenar oraciones", "comp-¿Qué pasó?": "Comprensión: ¿qué pasó?", "comp-¿Por qué pasó?": "Comprensión: ¿por qué pasó?", "comp-Idea principal": "Comprensión: idea principal" };
  const CONSEJO = {
    dictado: "Dictado: díctele 5 palabras de su nivel en papel y que las revise con el sitio.",
    elige: "Ortografía: repasen juntos las reglas que aparecen al fallar (b/v, h, acentos).",
    corregir: "Puntuación: que lea en voz alta cada oración antes de corregirla y revise mayúscula, comas y signos.",
    ordenar: "Oraciones: que diga la oración en voz alta antes de armarla.",
    "comp-¿Qué pasó?": "Comprensión: al terminar cada lectura, pídale que le cuente qué pasó con sus palabras.",
    "comp-¿Por qué pasó?": "Comprensión: pregúntele «¿por qué crees que pasó?» y que busque la frase en el texto.",
    "comp-Idea principal": "Idea principal: pídale que resuma la lectura en una sola oración."
  };
  const diaDe = (iso) => fechaLocal(new Date(iso));
  function calcularReporte() {
    const dias = [];
    for (let i = 13; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); dias.push({ f: fechaLocal(d), d, pts: 0 }); }
    const idx = Object.fromEntries(dias.map((x, i) => [x.f, i]));
    for (const e of S.log) if (e.n > 0 && idx[diaDe(e.f)] !== undefined) dias[idx[diaDe(e.f)]].pts += e.n;
    const sem = new Set(dias.slice(7).map((x) => x.f)), prev = new Set(dias.slice(0, 7).map((x) => x.f));
    const ejs = (S.ejercicios || []).filter((e) => !e.examen);
    const pct = (arr) => (arr.length ? Math.round((arr.filter((e) => e.ok).length / arr.length) * 100) : null);
    const ejSem = ejs.filter((e) => sem.has(diaDe(e.f))), ejPrev = ejs.filter((e) => prev.has(diaDe(e.f)));
    const hace30 = Date.now() - 30 * 864e5, ej30 = ejs.filter((e) => new Date(e.f).getTime() >= hace30);
    const habilidades = Object.keys(NOMBRES_HAB).map((k) => { const a = ej30.filter((e) => e.tipo === k); return { k, nombre: NOMBRES_HAB[k], n: a.length, p: pct(a) }; });
    const fallos = {};
    for (const e of ej30) if (!e.ok && ["dictado", "elige", "corregir", "ordenar"].includes(e.tipo)) { const key = e.tipo + "|" + e.item; (fallos[key] ||= { item: e.item, tipo: NOMBRES_HAB[e.tipo], n: 0 }).n++; }
    const repasar = Object.values(fallos).sort((a, b) => b.n - a.n).slice(0, 8);
    const ult = S.lecturas.slice(-5), lectN = ult.length;
    const lectPrec = lectN ? Math.round(ult.reduce((s, l) => s + l.prec, 0) / lectN) : null;
    const ppm = lectN ? Math.round(ult.reduce((s, l) => s + l.ppm, 0) / lectN) : null;
    const retosSemana = Object.entries(S.retos).filter(([f, r]) => sem.has(f) && r.completado).length;
    const ptsSemana = dias.slice(7).reduce((s, x) => s + x.pts, 0);
    const racha = S.racha.ultima === hoy() || S.racha.ultima === ayer() ? S.racha.dias : 0;
    const precSemana = pct(ejSem), precPrev = pct(ejPrev);

    const frases = [], recs = [];
    if (!ejs.length && !S.lecturas.length) frases.push("Todavía no hay actividad registrada. En cuanto Andree haga su primer reto, aquí verás cómo va.");
    else {
      frases.push(`Completó <b>${pl(retosSemana, "reto de hoy", "retos de hoy")}</b> en los últimos 7 días${retosSemana >= 5 ? ": ¡muy constante!" : retosSemana >= 3 ? "." : ". Conviene que haga el reto casi todos los días."}`);
      if (precSemana !== null) frases.push(`Al escribir acertó <b>${precSemana}%</b> al primer intento en ${pl(ejSem.length, "ejercicio", "ejercicios")}${precPrev !== null ? (precSemana > precPrev + 2 ? `, mejor que la semana anterior (${precPrev}%)` : precSemana < precPrev - 2 ? `, abajo de la semana anterior (${precPrev}%)` : `, igual que la semana anterior`) : ""}.`);
      if (lectPrec !== null) frases.push(`Lee en voz alta con <b>${lectPrec}%</b> de precisión y unas <b>${ppm}</b> palabras por minuto${lectPrec >= 95 ? "; lee con cuidado" : lectPrec < 90 ? "; está leyendo con varios errores, conviene bajar el ritmo" : ""}.`);
      const conDatos = habilidades.filter((h) => h.n >= 3 && h.p !== null);
      if (conDatos.length >= 2) {
        const mejor = conDatos.reduce((a, b) => (b.p > a.p ? b : a)), peor = conDatos.reduce((a, b) => (b.p < a.p ? b : a));
        if (mejor.k !== peor.k) frases.push(`Su punto fuerte: <b>${esc(mejor.nombre.toLowerCase())}</b> (${mejor.p}%). Lo que más le cuesta: <b>${esc(peor.nombre.toLowerCase())}</b> (${peor.p}%).`);
      }
      conDatos.filter((h) => h.p < 75).sort((a, b) => a.p - b.p).slice(0, 2).forEach((h) => recs.push(CONSEJO[h.k]));
      if (lectPrec !== null && lectPrec < 90) recs.push("Lectura: que lea más despacio, señalando cada palabra con el dedo.");
      if (repasar.length) recs.push(`Palabras para repasar en papel: ${repasar.slice(0, 4).map((x) => `«${esc(x.item)}»`).join(", ")}.`);
      if (retosSemana < 3) recs.push("Constancia: fijen un horario diario corto (unos 20 minutos) para el reto de hoy.");
    }
    const titular = !ejs.length && !S.lecturas.length ? "Aún sin actividad" : retosSemana >= 5 && (precSemana ?? 0) >= 80 ? "¡Va muy bien!" : retosSemana >= 3 ? "Va avanzando" : "Necesita más constancia";
    const animo = titular === "¡Va muy bien!" ? "orgulloso" : titular === "Va avanzando" ? "guino" : titular === "Aún sin actividad" ? "curioso" : "pensando";
    return { dias, habilidades, repasar, lectPrec, lectN, ppm, retosSemana, ptsSemana, racha, precSemana, precPrev, nSemana: ejSem.length, frases, recs, titular, animo };
  }

  // ---------- Gráficas (SVG, un solo color, con tooltip) ----------
  function graficaBarras(dias) {
    const W = 520, H = 190, pl_ = 34, pb = 26, pt = 10, max = Math.max(10, ...dias.map((d) => d.pts));
    const tope = Math.ceil(max / 10) * 10, bw = (W - pl_ - 8) / dias.length;
    const y = (v) => pt + (H - pt - pb) * (1 - v / tope);
    const grid = [0, tope / 2, tope].map((v) => `<line x1="${pl_}" x2="${W}" y1="${y(v)}" y2="${y(v)}" class="g-grid"/><text x="${pl_ - 6}" y="${y(v) + 4}" class="g-eje" text-anchor="end">${v}</text>`).join("");
    const barras = dias.map((d, i) => {
      const x = pl_ + i * bw + 3, w = bw - 6, h = Math.max(0, H - pb - y(d.pts));
      const lbl = d.d.toLocaleDateString("es-MX", { weekday: "short", day: "numeric" });
      return `<g class="g-hit" data-tip="${esc(lbl)}: ${d.pts} puntos"><rect x="${x - 3}" y="${pt}" width="${bw}" height="${H - pt - pb}" fill="transparent"/>${h ? `<path class="g-barra" d="M${x},${H - pb} v${-(h - 4)} q0,-4 4,-4 h${w - 8} q4,0 4,4 v${h - 4} z"/>` : ""}<text x="${x + w / 2}" y="${H - 8}" class="g-eje" text-anchor="middle">${d.d.toLocaleDateString("es-MX", { weekday: "narrow" })}</text></g>`;
    }).join("");
    return `<div class="grafica"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Puntos ganados por día en los últimos 14 días">${grid}${barras}</svg></div>
      <details class="tabla-datos"><summary>Ver datos</summary><table class="tabla"><tbody>${dias.map((d) => `<tr><td>${d.d.toLocaleDateString("es-MX", { weekday: "short", day: "numeric", month: "short" })}</td><td>${d.pts}</td></tr>`).join("")}</tbody></table></details>`;
  }
  function graficaHabilidades(hab) {
    return `<div class="hab">${hab.map((h) => `
      <div class="hab-fila g-hit" data-tip="${esc(h.nombre)}: ${h.p === null ? "sin intentos" : `${h.p}% de ${h.n}`}">
        <span class="hab-nom">${esc(h.nombre)}</span>
        <span class="hab-barra"><i style="width:${h.p ?? 0}%"></i></span>
        <span class="hab-val">${h.p === null ? "—" : h.p + "%"}<small> ${h.n ? `(${h.n})` : ""}</small></span>
      </div>`).join("")}</div>`;
  }
  function graficaLinea(lects) {
    if (!lects.length) return `<p class="muted">Sin lecturas todavía.</p>`;
    const W = 520, H = 190, pl_ = 40, pb = 22, pt = 12, pr = 14, min = 50;
    const x = (i) => pl_ + (lects.length === 1 ? (W - pl_ - pr) / 2 : (i * (W - pl_ - pr)) / (lects.length - 1));
    const y = (v) => pt + (H - pt - pb) * (1 - (Math.max(min, v) - min) / (100 - min));
    const grid = [50, 75, 100].map((v) => `<line x1="${pl_}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}" class="g-grid"/><text x="${pl_ - 6}" y="${y(v) + 4}" class="g-eje" text-anchor="end">${v}%</text>`).join("");
    const pts = lects.map((l, i) => `${x(i)},${y(l.prec)}`).join(" ");
    const dots = lects.map((l, i) => `<g class="g-hit" data-tip="${esc(l.titulo)} · ${fmtFecha(l.f)}: ${l.prec}% de precisión, ${l.ppm} palabras/min"><circle cx="${x(i)}" cy="${y(l.prec)}" r="14" fill="transparent"/><circle cx="${x(i)}" cy="${y(l.prec)}" r="5" class="g-punto"/></g>`).join("");
    return `<div class="grafica"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Precisión de las últimas lecturas en voz alta">${grid}<polyline points="${pts}" class="g-linea"/>${dots}</svg></div>
      <details class="tabla-datos"><summary>Ver datos</summary><table class="tabla"><tbody>${lects.map((l) => `<tr><td>${fmtFecha(l.f)}</td><td>${esc(l.titulo)}</td><td>${l.prec}%</td><td>${l.ppm} p/min</td></tr>`).join("")}</tbody></table></details>`;
  }
  function activarTooltips(raiz) {
    let tip = $("#g-tip");
    if (!tip) { tip = document.createElement("div"); tip.id = "g-tip"; tip.setAttribute("role", "tooltip"); document.body.appendChild(tip); }
    $$(".g-hit", raiz).forEach((g) => {
      g.addEventListener("pointermove", (e) => { tip.textContent = g.dataset.tip; tip.style.opacity = 1; tip.style.left = e.clientX + "px"; tip.style.top = e.clientY - 12 + "px"; });
      g.addEventListener("pointerleave", () => { tip.style.opacity = 0; });
    });
  }

  function vistaPapas() {
    if (!papasOK) {
      app.innerHTML = `<section class="card" style="max-width:520px;margin:0 auto"><h1>Zona de papás</h1><p>Aquí se revisan las fotos, se confirman los canjes y se ajustan las reglas.</p><button class="btn btn-azul" id="entrar">Entrar con PIN</button>${S.ajustes.pinHash === PIN_INICIAL ? `<p class="small muted" style="margin-top:12px">El PIN inicial es <b>1234</b>. Cámbialo al entrar.</p>` : ""}</section>`;
      $("#entrar").onclick = () => pedirPin("Escribe el PIN de papás.", (pin) => { papasOK = true; papasPin = pin; vistaPapas(); });
      return;
    }
    const R = calcularReporte();
    const lect = S.lecturas.slice(-12).reverse();
    const flecha = (a, b) => (a === null || b === null ? "" : a > b + 2 ? `<span class="delta sube">▲ ${a - b} pts vs. semana anterior</span>` : a < b - 2 ? `<span class="delta baja">▼ ${b - a} pts vs. semana anterior</span>` : `<span class="delta">= igual que la semana anterior</span>`);
    const ahora = new Date().toLocaleString("es-MX", { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" });
    app.innerHTML = `
      <div class="bento reporte">
        <header class="tile b-full rep-head">
          <div>
            <span class="eyebrow">Zona de papás</span>
            <h1>Reporte de Andree</h1>
            <p class="small muted">Actualizado: ${esc(ahora)} · ${nubeEstado === "ok" ? "datos de todos sus dispositivos" : "datos de este dispositivo"}</p>
          </div>
          <div class="row no-print">
            <button class="btn btn-sm btn-vidrio" id="actualizar">↻ Actualizar</button>
            <button class="btn btn-sm btn-vidrio" id="imprimir">🖨️ Imprimir o guardar PDF</button>
            <button class="btn btn-sm btn-vidrio" id="salir">Cerrar sesión</button>
          </div>
        </header>
        ${S.ajustes.pinHash === PIN_INICIAL ? `<p class="tile b-full aviso no-print">Cambia el PIN inicial (1234) en <a href="#ajustes">Ajustes</a> para que Andree no pueda confirmar canjes por su cuenta.</p>` : ""}

        <section class="tile b-resumen">
          <div class="titulo-av">${avImg(R.animo, 110)}<div><span class="eyebrow">Cómo va esta semana</span><h2>${esc(R.titular)}</h2></div></div>
          <ul class="rep-lista">${R.frases.map((f) => `<li>${f}</li>`).join("")}</ul>
          ${R.recs.length ? `<h3>Qué conviene practicar</h3><ul class="rep-lista recs">${R.recs.map((f) => `<li>${f}</li>`).join("")}</ul>` : ""}
        </section>

        <div class="tile stat"><span class="eyebrow">Nivel</span><span class="stat-num">${S.nivel}</span><span class="small muted">${esc(nivelInfo().nombre)} · ${S.retosNivel}/${RETOS_PARA_EXAMEN} retos para el examen</span></div>
        <div class="tile stat"><span class="eyebrow">Retos esta semana</span><span class="stat-num">${R.retosSemana}<small>/7</small></span><span class="small muted">Racha actual: ${pl(R.racha, "día", "días")}</span></div>
        <div class="tile stat"><span class="eyebrow">Escritura · 1er intento</span><span class="stat-num">${R.precSemana !== null ? R.precSemana + "%" : "—"}</span>${flecha(R.precSemana, R.precPrev)}<span class="small muted">${pl(R.nSemana, "ejercicio", "ejercicios")} esta semana</span></div>
        <div class="tile stat"><span class="eyebrow">Lectura · precisión</span><span class="stat-num">${R.lectPrec !== null ? R.lectPrec + "%" : "—"}</span><span class="small muted">${R.lectPrec !== null ? `promedio de las últimas ${R.lectN}` : "Sin lecturas todavía"}</span></div>
        <div class="tile stat"><span class="eyebrow">Palabras por minuto</span><span class="stat-num">${R.ppm ?? "—"}</span><span class="small muted">${R.ppm ? "promedio de sus últimas lecturas" : "Sin lecturas todavía"}</span></div>
        <div class="tile stat"><span class="eyebrow">Puntos esta semana</span><span class="stat-num">${R.ptsSemana.toLocaleString("es-MX")}</span><span class="small muted">${robux()} Robux disponibles · ${S.puntos} pts</span></div>

        <section class="tile b-mitad">
          <h3>Puntos por día</h3><p class="small muted">Últimos 14 días</p>
          ${graficaBarras(R.dias)}
        </section>
        <section class="tile b-mitad">
          <h3>Precisión por habilidad</h3><p class="small muted">Aciertos al primer intento · últimos 30 días</p>
          ${graficaHabilidades(R.habilidades)}
        </section>
        <section class="tile b-mitad">
          <h3>Precisión al leer en voz alta</h3><p class="small muted">Últimas ${Math.min(10, S.lecturas.length) || 10} lecturas</p>
          ${graficaLinea(S.lecturas.slice(-10))}
        </section>
        <section class="tile b-mitad">
          <h3>Para repasar</h3><p class="small muted">Lo que más se le ha dificultado en los últimos 30 días</p>
          ${R.repasar.length ? `<ul class="repasar">${R.repasar.map((x) => `<li><span>${esc(x.item)}</span><span class="small muted">${x.tipo} · ${pl(x.n, "error", "errores")}</span></li>`).join("")}</ul>` : `<p class="muted">Nada pendiente por ahora. ✨</p>`}
        </section>

        <section class="tile b-full"><h2>Fotos por revisar</h2><div id="fotos"><p>Cargando…</p></div></section>

        <section class="tile b-full"><h2>Lo que dijo Andree al terminar</h2>
          ${(S.reflexiones || []).length ? `<div class="tabla-wrap scroll"><table class="tabla"><thead><tr><th>Fecha</th><th>Más fácil</th><th>Más difícil</th><th>Agradecido por</th></tr></thead><tbody>${[...S.reflexiones].reverse().slice(0, 20).map((r) => `<tr><td>${fmtFecha(r.f)}</td><td>${esc([r.facil, r.facilTxt].filter(Boolean).join(": "))}</td><td>${esc([r.dificil, r.dificilTxt].filter(Boolean).join(": "))}</td><td>${esc(r.gracias)}</td></tr>`).join("")}</tbody></table></div>` : `<p class="muted">Cuando Andree presione «Terminar ejercicio», aquí aparecerán sus respuestas.</p>`}
        </section>

        <section class="tile b-mitad"><h2>Respuestas escritas</h2>
          <div class="scroll">${S.respuestas.length ? S.respuestas.slice(-20).reverse().map((r) => `<div class="resp"><div class="small muted">${fmtFecha(r.f)} · ${esc(r.titulo)}</div><div class="small"><b>${esc(r.pregunta)}</b></div><p>${esc(r.texto)}</p></div>`).join("") : `<p class="muted">Aún no hay respuestas.</p>`}</div>
        </section>
        <section class="tile b-mitad"><h2>Lectura en voz alta</h2>
          ${lect.length ? `<div class="tabla-wrap scroll"><table class="tabla"><thead><tr><th>Fecha</th><th>Lectura</th><th>Precisión</th><th>Errores</th><th>Pal./min</th></tr></thead><tbody>${lect.map((l) => `<tr><td>${fmtFecha(l.f)}</td><td>${esc(l.titulo)}</td><td><b>${l.prec}%</b></td><td>${l.errores >= 6 ? "5+" : l.errores}</td><td>${l.ppm}</td></tr>`).join("")}</tbody></table></div>` : `<p class="muted">Sin lecturas todavía.</p>`}
        </section>

        <section class="tile b-full"><h2>Exámenes y canjes</h2>
          <div class="tabla-wrap"><table class="tabla"><thead><tr><th>Fecha</th><th>Evento</th><th>Detalle</th></tr></thead><tbody>
            ${[...S.examenes.map((e) => ({ f: e.f, ev: `Examen nivel ${e.nivel}`, d: `${e.aciertos}/10 · ${e.enCurso ? "sin terminar" : e.aprobado ? "aprobado" : "no aprobado"}` })), ...S.canjes.map((c) => ({ f: c.f, ev: "Canje", d: `${c.robux} Robux (${c.puntos} pts) · ${c.motivo}` }))].sort((a, b) => b.f.localeCompare(a.f)).map((x) => `<tr><td>${fmtFecha(x.f)}</td><td>${x.ev}</td><td>${esc(x.d)}</td></tr>`).join("") || `<tr><td colspan="3" class="muted">Sin registros.</td></tr>`}
          </tbody></table></div>
        </section>

        <section class="tile b-mitad no-print" id="ajustes"><h2>Ajustes</h2>
          <div class="ajuste"><label for="a-tasa">Puntos por 1 Robux</label><input id="a-tasa" type="number" min="1" max="1000" value="${S.ajustes.tasa}"><button class="btn btn-sm btn-vidrio" id="g-tasa">Guardar</button></div>
          <div class="ajuste"><label for="a-pin">Nuevo PIN</label><input id="a-pin" type="password" inputmode="numeric" maxlength="8" placeholder="4 a 8 dígitos"><button class="btn btn-sm btn-vidrio" id="g-pin">Cambiar PIN</button></div>
          <div class="ajuste"><label for="a-nivel">Nivel actual</label><select id="a-nivel">${D.niveles.map((n) => `<option value="${n.n}" ${n.n === S.nivel ? "selected" : ""}>${n.n} · ${esc(n.nombre)}</option>`).join("")}</select><button class="btn btn-sm btn-vidrio" id="g-nivel">Cambiar nivel</button></div>
          <div class="ajuste"><label for="a-pts">Ajustar puntos</label><input id="a-pts" type="number" placeholder="+10 o -10"><input id="a-mot" placeholder="Motivo" class="ancho"><button class="btn btn-sm btn-vidrio" id="g-pts">Aplicar</button></div>
        </section>
        <section class="tile b-mitad no-print"><h2>Respaldo</h2>
          <p class="small muted">El progreso se guarda en la nube y en cada dispositivo. Si quieres, descarga un respaldo de vez en cuando (las fotos no se incluyen).</p>
          <div class="row"><button class="btn btn-sm btn-vidrio" id="exp">Descargar respaldo</button><label class="btn btn-sm btn-vidrio">Restaurar respaldo<input type="file" id="imp" accept="application/json" hidden></label><button class="btn btn-sm btn-rojo" id="reset">Borrar todo el progreso</button></div>
        </section>
      </div>`;
    activarTooltips(app);
    $("#actualizar").onclick = async () => { $("#actualizar").disabled = true; await sincronizar(); vistaPapas(); toast("Reporte actualizado."); };
    $("#imprimir").onclick = () => window.print();
    $("#salir").onclick = () => { papasOK = false; papasPin = ""; location.hash = "#/"; };
    $("#g-tasa").onclick = () => { const v = Math.round(+$("#a-tasa").value); if (v >= 1 && v <= 1000) { S.ajustes.tasa = v; guardar(); toast("Tasa guardada."); vistaPapas(); } else toast("Escribe un número entre 1 y 1000."); };
    $("#g-pin").onclick = async () => { const v = $("#a-pin").value.trim(); if (/^\d{4,8}$/.test(v)) { S.ajustes.pinHash = await hashPin(v); papasPin = v; guardar(); toast("PIN actualizado en todos los dispositivos."); vistaPapas(); } else toast("El PIN debe tener de 4 a 8 números."); };
    $("#g-nivel").onclick = () => { const v = +$("#a-nivel").value; S.nivel = v; S.nivelMax = Math.max(S.nivelMax, v); guardar(); toast(`Nivel cambiado a ${v}.`); vistaPapas(); };
    $("#g-pts").onclick = () => { const v = Math.round(+$("#a-pts").value); if (!v) return toast("Escribe una cantidad."); sumar(v, $("#a-mot").value.trim() || "Ajuste de papás"); vistaPapas(); };
    $("#exp").onclick = () => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([JSON.stringify(S, null, 2)], { type: "application/json" }));
      a.download = `respaldo-retos-andree-${hoy()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
    $("#imp").onchange = async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try {
        const o = JSON.parse(await f.text()); if (!Array.isArray(o.log) || !o.ajustes) throw 0;
        const epoca = (S.epoca || 0) + 1;
        localStorage.setItem(KEY, JSON.stringify({ ...o, epoca, tsEsc: Date.now() })); S = cargar(); guardar(); sincronizar();
        toast("Respaldo restaurado en todos los dispositivos."); vistaPapas();
      }
      catch { toast("Ese archivo no es un respaldo válido."); }
    };
    $("#reset").onclick = () => modal(`<h2>¿Borrar todo?</h2><p>Se perderán puntos, niveles, historial y fotos <b>en todos los dispositivos</b>. El PIN y la tasa de Robux se conservan. Escribe <b>BORRAR</b> para confirmar.</p><input class="campo" id="conf" autocomplete="off"><div class="row" style="margin-top:14px"><button class="btn btn-rojo" id="si">Borrar</button><button class="btn" id="no">Cancelar</button></div>`, (box, cerrar) => {
      $("#no", box).onclick = cerrar;
      $("#si", box).onclick = async () => {
        if ($("#conf", box).value.trim().toUpperCase() !== "BORRAR") return;
        if (NUBE) {
          try { const r = await fetch("/api/fotos", { method: "DELETE", headers: { "x-pin": papasPin } }); if (!r.ok) throw 0; }
          catch { toast("Se necesita internet para borrar el progreso de todos los dispositivos."); return; }
        }
        const ajustes = S.ajustes, epoca = (S.epoca || 0) + 1;
        S = { ...clone(BASE), ajustes, epoca, tsEsc: Date.now() };
        try { await fotosDB.borrarTodo(); } catch { }
        fotosNube = []; fotosCache = [];
        guardar(); sincronizar(); cerrar(); papasOK = false; papasPin = ""; toast("Progreso borrado."); location.hash = "#/";
      };
    });
    pintarFotosPapas();
  }

  async function pintarFotosPapas() {
    const cont = $("#fotos"); if (!cont) return;
    if (NUBE) { try { await cargarFotosNube(); } catch { } }
    const fotos = await listaFotos();
    if (!$("#fotos")) return;
    const pend = fotos.filter((f) => f.estado === "pendiente"), otras = fotos.filter((f) => f.estado !== "pendiente").slice(0, 12);
    cont.innerHTML = (pend.length ? pend.map((f) => `
      <div class="foto-rev">
        <img src="${f.src}" alt="Hoja de Andree: ${esc(f.titulo)}" data-zoom="${f.id}">
        <div>
          <span class="tag">Nivel ${f.nivel} · ${fmtFecha(f.f)}${f.sinSubir ? " · aún no sube" : ""}</span>
          <h3 style="margin-top:8px">${esc(f.titulo)}</h3>
          <p class="small">${esc(f.desc)}</p>
          <input class="campo" style="font-size:1rem;min-height:44px" id="nota-${f.id}" placeholder="Nota para Andree (opcional)">
          <div class="row" style="margin-top:10px"><button class="btn btn-sm btn-verde" data-ok="${f.id}">Aprobar (+${PTS.papel})</button><button class="btn btn-sm" data-no="${f.id}">Pedir que la repita</button></div>
        </div>
      </div>`).join("") : `<p class="muted">No hay fotos pendientes.</p>`)
      + (otras.length ? `<details style="margin-top:14px"><summary><b>Revisadas recientemente (${otras.length})</b></summary><div class="opciones-grid" style="margin-top:12px">${otras.map((f) => `<div class="opcion-card" style="cursor:default"><img src="${f.src}" alt="" loading="lazy" style="width:100%;border-radius:8px" data-zoom="${f.id}"><span class="small"><b>${esc(f.titulo)}</b> · ${f.estado === "aprobada" ? "✓ aprobada" : "↺ repetir"}</span></div>`).join("")}</div></details>` : "");
    const porId = Object.fromEntries(fotos.map((f) => [f.id, f]));
    $$("[data-zoom]", cont).forEach((img) => (img.onclick = () => modal(`<img src="${porId[img.dataset.zoom].src}" alt=""><div class="row" style="margin-top:12px"><button class="btn" id="c">Cerrar</button></div>`, (b, c) => ($("#c", b).onclick = c), true)));
    const resolver = async (id, estado) => {
      const f = porId[id], nota = ($("#nota-" + id)?.value || "").trim();
      if (f.sinSubir) return toast("Esta foto todavía no sube a la nube. Abre el sitio en el dispositivo de Andree con internet.");
      try {
        const r = await fetch("/api/fotos", { method: "PATCH", headers: { "content-type": "application/json", "x-pin": papasPin }, body: JSON.stringify({ id, estado, nota }) });
        if (r.status === 401) { toast("El PIN cambió. Vuelve a entrar a la Zona de papás."); papasOK = false; return vistaPapas(); }
        if (!r.ok) throw 0;
        fotosNube = (await r.json()).fotos || fotosNube;
      } catch { return toast("Se necesita internet para revisar las fotos."); }
      if (estado === "aprobada") sumar(PTS.papel, `Hoja aprobada: ${f.titulo}`, `foto-${id}`); else toast("Se pidió repetir la hoja.");
      pintarFotosPapas();
    };
    $$("[data-ok]", cont).forEach((b) => (b.onclick = () => resolver(b.dataset.ok, "aprobada")));
    $$("[data-no]", cont).forEach((b) => (b.onclick = () => resolver(b.dataset.no, "rechazada")));
  }

  // ---------- Rutas ----------
  const RUTAS = { "": vistaInicio, reto: vistaReto, lectura: vistaLecturaMenu, leer: vistaLeer, escritura: vistaEscrituraMenu, escribir: vistaEscribir, fotos: vistaFotos, robux: vistaRobux, examen: vistaExamen, papas: vistaPapas };
  function ruta(suave = false) {
    limpiar.forEach((f) => f()); limpiar = [];
    if (!suave) { callar(); $("#modal").hidden = true; }
    const y = window.scrollY;
    const [r, p] = location.hash.replace(/^#\/?/, "").split("/");
    (RUTAS[r] || vistaInicio)(p && decodeURIComponent(p));
    if (suave) { window.scrollTo(0, y); return; }
    window.scrollTo(0, 0);
    app.focus({ preventScroll: true });
  }
  window.addEventListener("hashchange", () => ruta());
  pintarChips();
  pintarNube();
  ruta();
  if (NUBE) { listaFotos(); sincronizar(); }
})();
