# Retos de Andree

Retos diarios de lectura y escritura para Andree, con niveles, fotos de hojas escritas a mano y puntos que se canjean por Robux. El progreso se guarda en la nube (Netlify Blobs), así que es el mismo en cualquier dispositivo.

- `src/` — la página: `index.html`, `app.js`, `data.js` (todo el contenido), `sync.js` (fusión del progreso entre dispositivos) y `audio/` (lecturas grabadas).
- `netlify/functions/` — `/api/estado` (progreso) y `/api/fotos` (fotos de las hojas).
- `scripts/build.mjs` — revisa el contenido y genera `dist/`.

## Publicar
1. Sube esta carpeta a un repositorio de GitHub (por ejemplo `retos-andree`).
2. En Netlify: proyecto **retos-andree** → Project configuration → Build & deploy → Link repository → elige el repositorio. Netlify lee `netlify.toml`: comando `npm run build`, carpeta `dist`.
3. Cada vez que cambie algo en GitHub, Netlify publica solo.

Importante: arrastrar el .zip a Netlify publica la página, pero **no** las funciones, y sin ellas el progreso no se comparte entre dispositivos.

## PIN de papás
El PIN inicial es `1234`. Se cambia desde la Zona de papás → Ajustes y aplica en todos los dispositivos.

## Probar en la computadora
```
npm install
npm run build
node scripts/servidor-local.mjs   # http://localhost:8888, con almacenamiento en memoria
```
