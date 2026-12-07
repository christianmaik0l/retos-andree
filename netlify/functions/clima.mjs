// Pronóstico de Tijuana (Open-Meteo, sin llave). Se pide desde el servidor y se guarda 30 minutos,
// así la página lo muestra aunque el navegador no pueda llegar a Open-Meteo.
const URL_OM = 'https://api.open-meteo.com/v1/forecast?latitude=32.5149&longitude=-117.0382&current=temperature_2m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max&timezone=America%2FTijuana&forecast_days=7';
let cache = null;
export default async () => {
  if (!cache || Date.now() - cache.at > 30 * 60e3) {
    try { const r = await fetch(URL_OM); if (r.ok) cache = { at: Date.now(), data: await r.json() }; } catch {}
  }
  if (!cache) return Response.json({ error: 'sin datos' }, { status: 502 });
  return Response.json(cache.data, { headers: { 'cache-control': 'public, max-age=900' } });
};
export const config = { path: '/api/clima' };
