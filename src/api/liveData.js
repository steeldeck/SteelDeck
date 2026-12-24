import { locale, t as tr, isEn } from '../i18n';
import { dailyItems } from './dailySummary';
import { getLoc } from '../location';
import { computeCyberRisk } from '../lib/cyberRisk';
import { isValidStrikeNotice as ptStrikeValid, strikeSector as ptStrikeSector } from '../lib/strikeFilter';
import { isValidStrikeNotice as enStrikeValid, strikeSector as enStrikeSector } from '../lib/strikeFilterEn';
import { getCountry, onCountryChange } from '../geo/country';
// Dados reais de fontes públicas, usados quando a app corre fora do claude.ai.
// - Meteorologia e avisos: IPMA (api.ipma.pt). Previsão a 15 dias: Open-Meteo, com o IPMA (5 dias) como reserva.
// - Catástrofes: GDACS (alertas laranja/vermelho) e USGS (sismos).
// - Notícias: data/news.json, gerado pelo GitHub Actions a partir de feeds de jornais (scripts/fetch-news.mjs).
// Cada função devolve os dados no formato que o separador respetivo já esperava.

const IPMA = 'https://api.ipma.pt/open-data/';

async function getJson(url, ms = 15000) {
  const res = await fetch(url, { signal: AbortSignal.timeout(ms) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}
const num = (v) => { const n = Number(v); return Number.isFinite(n) && n > -90 ? n : null; };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const round1 = (v) => Math.round(v * 10) / 10;

// ---------------- Meteorologia (IPMA) ----------------
const CITIES = [
  { name: 'Lisboa', id: 1110600, station: '1200535' },
  { name: 'Porto', id: 1131200, station: '1200545' },
  { name: 'Braga', id: 1030300, station: '1210622' },
  { name: 'Coimbra', id: 1060300, station: '1200548' },
  { name: 'Faro', id: 1080500, station: '1200554' },
  { name: 'Évora', id: 1070500, station: '1200558' },
];
const WIND_DIR_ID = { 1: 'N', 2: 'NE', 3: 'E', 4: 'SE', 5: 'S', 6: 'SW', 7: 'W', 8: 'NW', 9: 'N' };
const WIND_CLASS_KMH = { 1: 10, 2: 25, 3: 45, 4: 65 }; // fraco, moderado, forte, muito forte
const AREAS = {
  AVR: 'Aveiro', BJA: 'Beja', BRG: 'Braga', BGC: 'Bragança', CBO: 'Castelo Branco', CBR: 'Coimbra', EVR: 'Évora', FAR: 'Faro',
  GDA: 'Guarda', LRA: 'Leiria', LSB: 'Lisboa', PTG: 'Portalegre', PTO: 'Porto', STM: 'Santarém', STB: 'Setúbal',
  VCT: 'Viana do Castelo', VRL: 'Vila Real', VIS: 'Viseu', MCN: 'Madeira (costa norte)', MCS: 'Madeira (costa sul)',
  MRM: 'Madeira (montanha)', MPS: 'Porto Santo', AOR: 'Açores (oriental)', ACE: 'Açores (central)', AOC: 'Açores (ocidental)',
};
const LEVEL_PT = { yellow: tr('amarelo'), orange: tr('laranja'), red: tr('vermelho') };
// tipos de aviso do IPMA (nomes que vêm em português)
const ALERT_TYPE = (x) => tr(x || '');
const SEA_SPOTS = [
  { id: 1160926, name: 'Viana do Castelo (costa do Minho)' },
  { id: 1130826, name: 'Porto (costa norte)' },
  { id: 1060526, name: 'Figueira da Foz' },
  { id: 1111026, name: 'Lisboa' },
  { id: 1151326, name: 'Sines' },
  { id: 1081526, name: 'Sagres' },
  { id: 1080526, name: 'Faro' },
];
const WMO_PT = (c) => {
  if (c === 0) return tr('Céu limpo');
  if (c <= 2) return tr('Céu pouco nublado');
  if (c === 3) return tr('Céu muito nublado');
  if (c <= 48) return tr('Nevoeiro');
  if (c <= 57) return tr('Chuvisco');
  if (c <= 67) return tr('Chuva');
  if (c <= 77) return tr('Neve');
  if (c <= 82) return tr('Aguaceiros de chuva');
  if (c <= 86) return tr('Aguaceiros de neve');
  return tr('Trovoada com chuva');
};
const DEG_DIR = (d) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(((d % 360) / 45)) % 8];
const dayName = (iso) => {
  const s = new Date(`${iso}T12:00:00`).toLocaleDateString(locale(), { weekday: 'long' });
  return s.charAt(0).toUpperCase() + s.slice(1);
};
const shortDate = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString(locale(), { day: '2-digit', month: '2-digit' });

// loc: local do utilizador (src/location.js), sempre derivado do país detetado.
// Portugal: IPMA (avisos por distrito, cidades, mar) + Open-Meteo nas coordenadas exatas.
// Outros países: Open-Meteo nas coordenadas exatas (GPS ou cidade do IP) + avisos oficiais onde há API aberta (EUA: NWS).
export async function fetchWeather(loc = getLoc()) {
  if (!loc?.ready) throw new Error(tr('A detetar a tua localização…'));
  if (loc.lat == null || loc.lon == null) throw new Error(tr('Sem coordenadas: ativa o GPS ou liga-te à internet para saber onde estás.'));
  if (loc.country === 'PT' && loc.id) return fetchWeatherPT(loc);
  return fetchWeatherWorld(loc);
}

// 15 dias do Open-Meteo no formato dos cartões da previsão
async function openMeteo15(lat, lon) {
  const om = await getJson(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&timezone=auto&forecast_days=15&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max,wind_direction_10m_dominant,uv_index_max,relative_humidity_2m_mean`, 10000);
  const d = om.daily;
  if (!d?.time?.length) return [];
  return d.time.map((t, i) => ({
    date: shortDate(t),
    day_name: dayName(t),
    condition: WMO_PT(d.weather_code[i]),
    min_temp: Math.round(d.temperature_2m_min[i]),
    max_temp: Math.round(d.temperature_2m_max[i]),
    humidity: d.relative_humidity_2m_mean?.[i] != null ? Math.round(d.relative_humidity_2m_mean[i]) : '—',
    wind_kmh: Math.round(d.wind_speed_10m_max[i]),
    wind_direction: DEG_DIR(d.wind_direction_10m_dominant[i]),
    uv_index: d.uv_index_max?.[i] != null ? Math.round(d.uv_index_max[i]) : 0,
    precipitation_prob: d.precipitation_probability_max?.[i] ?? 0,
  }));
}

// Avisos oficiais dos EUA (National Weather Service, api.weather.gov, com CORS) para o ponto exato
async function nwsAlerts(lat, lon, place) {
  const j = await getJson(`https://api.weather.gov/alerts/active?point=${lat.toFixed(4)},${lon.toFixed(4)}`, 12000);
  const sev = { Extreme: tr('vermelho'), Severe: tr('laranja'), Moderate: tr('amarelo'), Minor: tr('amarelo') };
  const fmt = (t) => (t ? new Date(t).toLocaleString(locale(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '');
  return (j.features || []).slice(0, 10).map(({ properties: p }) => ({
    city: p.areaDesc || place,
    alert_type: p.event,
    severity: sev[p.severity] || p.severity || '',
    description: `${p.headline || p.description || ''}${p.ends || p.expires ? ` (${tr('{a} a {b}', { a: fmt(p.onset || p.effective), b: fmt(p.ends || p.expires) })})` : ''}`.trim(),
    start: new Date(p.onset || p.effective || Date.now()).getTime(), end: new Date(p.ends || p.expires || Date.now()).getTime(),
    level: { Extreme: 'red', Severe: 'orange' }[p.severity] || 'yellow', // resumo diário
  }));
}

async function fetchWeatherWorld(loc) {
  const safe = (p) => p.catch(() => null);
  const [omNow, days, alerts] = await Promise.all([
    safe(getJson(`https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}&timezone=auto&current=temperature_2m,relative_humidity_2m,wind_speed_10m,wind_direction_10m,weather_code,uv_index&daily=temperature_2m_max,temperature_2m_min&forecast_days=1`, 10000)),
    safe(openMeteo15(loc.lat, loc.lon)),
    loc.country === 'US' ? safe(nwsAlerts(loc.lat, loc.lon, loc.name)) : Promise.resolve([]),
  ]);
  const cur = omNow?.current;
  if (!cur && !days?.length) throw new Error(tr('Open-Meteo indisponível'));
  const here = {
    name: loc.name,
    temp: cur?.temperature_2m != null ? Math.round(cur.temperature_2m) : null,
    condition: cur ? WMO_PT(cur.weather_code) : (days?.[0]?.condition || '—'),
    humidity: cur?.relative_humidity_2m != null ? Math.round(cur.relative_humidity_2m) : '—',
    wind_kmh: cur?.wind_speed_10m != null ? Math.round(cur.wind_speed_10m) : '—',
    wind_direction: cur?.wind_direction_10m != null ? DEG_DIR(cur.wind_direction_10m) : '—',
    uv_index: cur?.uv_index != null ? Math.round(cur.uv_index) : 0,
    min_temp: omNow?.daily?.temperature_2m_min?.[0] != null ? Math.round(omNow.daily.temperature_2m_min[0]) : (days?.[0]?.min_temp ?? null),
    max_temp: omNow?.daily?.temperature_2m_max?.[0] != null ? Math.round(omNow.daily.temperature_2m_max[0]) : (days?.[0]?.max_temp ?? null),
  };
  const list = alerts || [];
  return {
    place: loc.name,
    country: loc.country,
    source: loc.country === 'US' ? 'Open-Meteo · NWS' : 'Open-Meteo',
    alertsSource: loc.country === 'US' ? 'NWS' : null, // null = sem API aberta de avisos oficiais para este país
    here: here.temp !== null ? here : null,
    here_alerts: list,
    alerts: list,
    cities: here.temp !== null ? [here] : [],
    forecast_days: (days || []).slice(0, 5).map((d) => ({ day: `${d.day_name.slice(0, 3)} ${d.date}`, condition: d.condition, min_temp: d.min_temp, max_temp: d.max_temp })),
    braga_15day_forecast: days || [],
    sea_storms: [],
  };
}

async function fetchWeatherPT(loc) {
  const safe = (p) => p.catch(() => null);
  const locIdx = CITIES.findIndex((c) => c.id === loc.id);
  const [types, obs, uv, warnings, sea, locDaily, omNow, ...daily] = await Promise.all([
    safe(getJson(`${IPMA}weather-type-classe.json`)),
    safe(getJson(`${IPMA}observation/meteorology/stations/observations.json`, 25000)),
    safe(getJson(`${IPMA}forecast/meteorology/uv/uv.json`)),
    safe(getJson(`${IPMA}forecast/warnings/warnings_www.json`)),
    safe(getJson(`${IPMA}forecast/oceanography/daily/hp-daily-sea-forecast-day0.json`)),
    locIdx >= 0 ? Promise.resolve(null) : safe(getJson(`${IPMA}forecast/meteorology/cities/daily/${loc.id}.json`)),
    // tempo atual no sítio exato da cidade (Open-Meteo): temperatura, humidade, vento, UV
    safe(getJson(`https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}&timezone=auto&current=temperature_2m,relative_humidity_2m,wind_speed_10m,wind_direction_10m,weather_code,uv_index`, 10000)),
    ...CITIES.map((c) => safe(getJson(`${IPMA}forecast/meteorology/cities/daily/${c.id}.json`))),
  ]);
  if (daily.every((d) => !d)) throw new Error(tr('IPMA indisponível'));

  const typeName = (id) => {
    const t = types?.data?.find((x) => x.idWeatherType === id);
    return (isEn() && t?.descWeatherTypeEN) || t?.descWeatherTypePT || t?.descIdWeatherTypePT || '—';
  };
  const today = new Date().toISOString().slice(0, 10);
  const obsKeys = obs ? Object.keys(obs).sort() : [];
  // última observação disponível de cada estação (a mais recente pode ainda não ter todas)
  const lastObs = (station) => {
    for (let i = obsKeys.length - 1; i >= 0; i--) {
      const o = obs[obsKeys[i]]?.[station];
      if (o && num(o.temperatura) !== null) return o;
    }
    return null;
  };

  const cities = CITIES.map((c, i) => {
    const d = daily[i]?.data?.[0];
    const o = lastObs(c.station);
    const uvRow = (uv || []).filter((x) => x.globalIdLocal === c.id).sort((a, b) => a.data.localeCompare(b.data)).find((x) => x.data >= today);
    return {
      name: c.name,
      temp: o ? Math.round(num(o.temperatura)) : (d ? Math.round((Number(d.tMin) + Number(d.tMax)) / 2) : null),
      condition: d ? typeName(d.idWeatherType) : '—',
      humidity: o && num(o.humidade) !== null ? Math.round(num(o.humidade)) : '—',
      wind_kmh: o && num(o.intensidadeVentoKM) !== null ? Math.round(num(o.intensidadeVentoKM)) : (d ? WIND_CLASS_KMH[d.classWindSpeed] : '—'),
      wind_direction: (o && WIND_DIR_ID[o.idDireccVento]) || d?.predWindDir || '—',
      uv_index: uvRow ? Math.round(Number(uvRow.iUv)) : 0,
      min_temp: d ? Math.round(Number(d.tMin)) : null,
      max_temp: d ? Math.round(Number(d.tMax)) : null,
    };
  }).filter((c) => c.temp !== null);

  const now = Date.now();
  const active = (warnings || []).filter((w) => w.awarenessLevelID !== 'green' && new Date(w.endTime).getTime() > now);
  const rank = { red: 0, orange: 1, yellow: 2 };
  active.sort((a, b) => (rank[a.awarenessLevelID] - rank[b.awarenessLevelID]) || a.startTime.localeCompare(b.startTime));
  const fmt = (t) => new Date(t).toLocaleString(locale(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  // o mesmo aviso costuma repetir-se por vários distritos: junta-os numa só linha
  const groups = new Map();
  for (const w of active) {
    const key = `${w.awarenessLevelID}|${w.awarenessTypeName}|${w.text}|${w.startTime}|${w.endTime}`;
    if (!groups.has(key)) groups.set(key, { w, areas: [] });
    groups.get(key).areas.push(AREAS[w.idAreaAviso] || w.idAreaAviso);
  }
  const alerts = [...groups.values()].slice(0, 10).map(({ w, areas }) => ({
    city: areas.join(', '),
    alert_type: ALERT_TYPE(w.awarenessTypeName),
    severity: LEVEL_PT[w.awarenessLevelID] || w.awarenessLevelID,
    description: `${w.text || ''} (${tr('{a} a {b}', { a: fmt(w.startTime), b: fmt(w.endTime) })})`.trim(),
    start: new Date(w.startTime).getTime(), end: new Date(w.endTime).getTime(), level: w.awarenessLevelID, // resumo diário
  }));

  const locData = locIdx >= 0 ? daily[locIdx] : locDaily;
  const bragaIpma = (locData?.data || []).map((d) => ({
    date: shortDate(d.forecastDate),
    day_name: dayName(d.forecastDate),
    condition: typeName(d.idWeatherType),
    min_temp: Math.round(Number(d.tMin)),
    max_temp: Math.round(Number(d.tMax)),
    humidity: '—',
    wind_kmh: WIND_CLASS_KMH[d.classWindSpeed] ?? '—',
    wind_direction: d.predWindDir,
    uv_index: 0,
    precipitation_prob: Math.round(Number(d.precipitaProb)),
  }));
  let braga15 = bragaIpma;
  try {
    const om = await getJson(`https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}&timezone=auto&forecast_days=15&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max,wind_direction_10m_dominant,uv_index_max,relative_humidity_2m_mean`, 10000);
    const d = om.daily;
    if (d?.time?.length) {
      braga15 = d.time.map((t, i) => ({
        date: shortDate(t),
        day_name: dayName(t),
        condition: WMO_PT(d.weather_code[i]),
        min_temp: Math.round(d.temperature_2m_min[i]),
        max_temp: Math.round(d.temperature_2m_max[i]),
        humidity: d.relative_humidity_2m_mean?.[i] != null ? Math.round(d.relative_humidity_2m_mean[i]) : '—',
        wind_kmh: Math.round(d.wind_speed_10m_max[i]),
        wind_direction: DEG_DIR(d.wind_direction_10m_dominant[i]),
        uv_index: d.uv_index_max?.[i] != null ? Math.round(d.uv_index_max[i]) : 0,
        precipitation_prob: d.precipitation_probability_max?.[i] ?? 0,
      }));
    }
  } catch (e) { /* fica a previsão de 5 dias do IPMA */ }

  const seaWarn = (area) => active.find((w) => w.idAreaAviso === area && /mar[ií]tima/i.test(w.awarenessTypeName));
  const SEA_AREA = { 1160926: 'VCT', 1130826: 'PTO', 1060526: 'CBR', 1111026: 'LSB', 1151326: 'STB', 1081526: 'FAR', 1080526: 'FAR' };
  const sea_storms = SEA_SPOTS.map((s) => {
    const f = sea?.data?.find((x) => x.globalIdLocal === s.id);
    if (!f) return null;
    const h = Number(f.totalSeaMax);
    const w = seaWarn(SEA_AREA[s.id]);
    const sev = h >= 6 ? tr('Muito forte') : h >= 4 ? tr('Forte') : h >= 2.5 ? tr('Moderada') : tr('Fraca');
    return {
      region: s.name,
      wave_height_m: round1(h),
      wind_direction: f.predWaveDir,
      wind_intensity: tr('Período das ondas até {n} s', { n: f.wavePeriodMax }),
      severity: w ? tr('Aviso {n}', { n: LEVEL_PT[w.awarenessLevelID] }) : sev,
      description: w ? w.text : tr('Ondulação de {d} com {a} a {b} m. Água a {c} °C.', { d: f.predWaveDir, a: f.waveHighMin, b: f.waveHighMax, c: f.sstMax }),
      is_active: !!w || h >= 4,
    };
  }).filter(Boolean);

  // a cidade do utilizador: condição do dia do IPMA, valores atuais do Open-Meteo (ou da estação, se for uma das 6 cidades)
  const d0 = locData?.data?.[0];
  const cur = omNow?.current;
  const fromList = cities.find((c) => c.name === loc.name);
  const here = {
    name: loc.name,
    temp: cur?.temperature_2m != null ? Math.round(cur.temperature_2m) : (fromList?.temp ?? (d0 ? Math.round((Number(d0.tMin) + Number(d0.tMax)) / 2) : null)),
    condition: d0 ? typeName(d0.idWeatherType) : (cur ? WMO_PT(cur.weather_code) : '—'),
    humidity: cur?.relative_humidity_2m != null ? Math.round(cur.relative_humidity_2m) : (fromList?.humidity ?? '—'),
    wind_kmh: cur?.wind_speed_10m != null ? Math.round(cur.wind_speed_10m) : (fromList?.wind_kmh ?? '—'),
    wind_direction: cur?.wind_direction_10m != null ? DEG_DIR(cur.wind_direction_10m) : (fromList?.wind_direction ?? '—'),
    uv_index: cur?.uv_index != null ? Math.round(cur.uv_index) : (fromList?.uv_index ?? 0),
    min_temp: d0 ? Math.round(Number(d0.tMin)) : null,
    max_temp: d0 ? Math.round(Number(d0.tMax)) : null,
  };
  const fmtA = (x) => new Date(x).toLocaleString(locale(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  // Painel principal: só o essencial (ex.: "Ondas 5 a 7 m (máx. 11 m)"), sem a lista de impactos do IPMA
  const shortText = (txt) => {
    const t0 = String(txt || '').split(/Impactos?\s*:/i)[0].replace(/\s+/g, ' ').trim().replace(/\.$/, '');
    const wv = t0.match(/(\d+(?:[.,]\d+)?)\s*a\s*(\d+(?:[.,]\d+)?)\s*metros/i);
    if (wv) {
      const mx = t0.match(/at[ée]\s*(\d+(?:[.,]\d+)?)\s*metros/i);
      return tr('Ondas {a} a {b} m', { a: wv[1], b: wv[2] }) + (mx ? ` (${tr('máx. {n} m', { n: mx[1] })})` : '');
    }
    const first = t0.split(/\.\s/)[0];
    return first.length > 70 ? `${first.slice(0, 68).trim()}…` : first;
  };
  const dayMon = (x) => new Date(x).toLocaleDateString(locale(), { day: '2-digit', month: '2-digit' });
  const here_alerts = active.filter((w) => w.idAreaAviso === loc.area).map((w) => ({
    city: loc.name, alert_type: ALERT_TYPE(w.awarenessTypeName), severity: LEVEL_PT[w.awarenessLevelID] || w.awarenessLevelID,
    description: `${w.text || ''} (${tr('{a} a {b}', { a: fmtA(w.startTime), b: fmtA(w.endTime) })})`.trim(),
    short: shortText(w.text),
    level: w.awarenessLevelID,
    dates: dayMon(w.startTime) === dayMon(w.endTime) ? dayMon(w.startTime) : `${dayMon(w.startTime)}–${dayMon(w.endTime)}`,
  }));

  return {
    place: loc.name,
    country: 'PT',
    source: 'IPMA',
    alertsSource: 'IPMA',
    here: here.temp !== null ? here : null,
    here_alerts,
    alerts,
    cities,
    forecast_days: bragaIpma.slice(0, 5).map((d) => ({ day: `${d.day_name.slice(0, 3)} ${d.date}`, condition: d.condition, min_temp: d.min_temp, max_temp: d.max_temp })),
    braga_15day_forecast: braga15,
    sea_storms,
  };
}

// ---------------- Catástrofes (GDACS + USGS) ----------------
const GDACS_TYPE = { EQ: tr('Sismo'), TC: tr('Ciclone tropical'), FL: tr('Cheias'), VO: tr('Erupção vulcânica'), DR: tr('Seca'), WF: tr('Incêndio florestal'), TS: tr('Tsunami') };

export async function fetchCatastrophes() {
  const [g, q] = await Promise.all([
    getJson('https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH?alertlevel=orange;red', 20000).catch(() => null),
    getJson('https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson', 20000).catch(() => null),
  ]);
  if (!g && !q) throw new Error(tr('Fontes de catástrofes indisponíveis'));
  const articles = [];
  const monthAgo = Date.now() - 10 * 86400000; // só eventos em curso ou dos últimos 10 dias
  const fmt = (t) => new Date(t).toLocaleDateString(locale(), { day: '2-digit', month: 'short' });

  const events = (g?.features || []).map((f) => f.properties)
    .filter((p) => p.iscurrent === 'true' || new Date(p.todate).getTime() > monthAgo)
    .sort((a, b) => new Date(b.todate) - new Date(a.todate));
  for (const p of events.slice(0, 8)) {
    const red = /red/i.test(p.alertlevel);
    const kind = GDACS_TYPE[p.eventtype] || p.eventtype;
    articles.push({
      title: `${kind}: ${p.country || p.name}`,
      summary: `${red ? tr('Alerta vermelho do GDACS.') : tr('Alerta laranja do GDACS.')} ${p.name}. ${p.severitydata?.severitytext || ''} ${tr('De {a} a {b}.', { a: fmt(p.fromdate), b: fmt(p.todate) })}`.replace(/\s+/g, ' ').trim(),
      severity: red ? 9 : 7,
      region: p.country || 'Global',
      source: 'GDACS',
      url: p.url?.report,
      when: new Date(p.todate).getTime(),
    });
  }
  const quakes = (q?.features || []).map((f) => f.properties).filter((p) => p.mag >= 5.5).sort((a, b) => b.mag - a.mag).slice(0, 6);
  for (const p of quakes) {
    articles.push({
      title: tr('Sismo de magnitude {m}', { m: p.mag.toFixed(1) }),
      summary: `${p.place}. ${tr('Registado em')} ${new Date(p.time).toLocaleString(locale(), { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}.${p.tsunami ? tr(' Possível tsunami.') : ''}`,
      severity: clamp(Math.round((p.mag - 5.5) * 2.4 + 5), 1, 10),
      region: (p.place || '').split(', ').pop() || 'Global',
      source: 'USGS',
      url: p.url,
      when: p.time,
    });
  }
  articles.sort((a, b) => b.severity - a.severity || b.when - a.when);
  return { articles: articles.slice(0, 12) };
}

// ---------------- Notícias (ficheiro gerado no GitHub Actions) ----------------
let newsCache = null;
// "Atualizar agora" dos separadores: a próxima leitura ignora a cópia em memória
export const invalidateNews = () => { newsCache = null; };
// Países com notícias locais (data/news-index.json). Países sem ficheiro próprio recebem o mais próximo pela língua:
// lusófonos -> PT; Américas -> US; resto -> GB (inglês internacional) ou PT se a app estiver em português.
const LUSO = ['PT', 'BR', 'AO', 'MZ', 'CV', 'GW', 'ST', 'TL', 'MO'];
const AMERICAS = ['US', 'CA', 'MX', 'GT', 'BZ', 'SV', 'HN', 'NI', 'CR', 'PA', 'CU', 'DO', 'HT', 'JM', 'PR', 'TT', 'BS', 'BB', 'CO', 'VE', 'EC', 'PE', 'BO', 'CL', 'AR', 'UY', 'PY', 'GY', 'SR'];
let newsIndex = null;
async function newsTarget() {
  const cc = getCountry().code;
  if (!newsIndex || Date.now() - newsIndex.at > 30 * 60000) {
    try { newsIndex = { at: Date.now(), data: await getJson(`./data/news-index.json?t=${Math.floor(Date.now() / 300000)}`) }; } catch { newsIndex = { at: Date.now(), data: { countries: { PT: { lang: 'pt', file: 'news.json' } } } }; }
  }
  const list = newsIndex.data.countries || {};
  if (cc && list[cc]) return { country: cc, file: list[cc].file, local: true, requested: cc };
  const pick = (c) => (list[c] ? c : null);
  const fallback = (LUSO.includes(cc) && pick('PT')) || (AMERICAS.includes(cc) && pick('US')) || (isEn() ? pick('GB') || pick('US') : pick('PT')) || Object.keys(list)[0] || 'PT';
  return { country: fallback, file: list[fallback]?.file || 'news.json', local: false, requested: cc };
}
async function fetchNewsFile(fresh = false) {
  const target = await newsTarget();
  if (!fresh && newsCache && newsCache.file === target.file && Date.now() - newsCache.at < 5 * 60000) return newsCache.data;
  const raw = await getJson(`./data/${target.file}?t=${fresh ? Date.now() : Math.floor(Date.now() / 300000)}`);
  // newsFor: de que país são as notícias; local=false quando o país do utilizador ainda não tem fonte própria
  const data = { ...raw, lang: raw.lang || 'pt', newsFor: { country: target.country, local: target.local, requested: target.requested } };
  newsCache = { at: Date.now(), file: target.file, data };
  return data;
}
// muda de país (viagem): esquece as notícias do país anterior
onCountryChange(() => { newsCache = null; });
export async function newsSource() { const n = await fetchNewsFile().catch(() => null); return n?.newsFor || null; }

export async function fetchWarNews() {
  const n = await fetchNewsFile().catch(() => null);
  if (!n) throw new Error(tr('Notícias ainda não disponíveis. São recolhidas de hora a hora.'));
  return { articles: (n.war || []).slice(0, 12) };
}

// ---------------- Painel e Índice Pizza (calculados a partir dos dados acima) ----------------
const scoreFromCount = (count, per10) => clamp(round1(1 + (count / per10) * 9), 1, 10);

export async function fetchDashboard() {
  const [n, cat, wx] = await Promise.all([fetchNewsFile().catch(() => null), fetchCatastrophes().catch(() => null),
    Promise.race([fetchWeather(), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 15000))]).catch(() => null)]);
  const noticias = await import('./noticias').then((m) => m.summaryNoticias(getLoc())).catch(() => []);
  if (!n && !cat) throw new Error(tr('Sem fontes de dados disponíveis'));
  const war = n?.war || [];
  const c = n?.counts || { total: 0, war: 0, prep: 0, econ: 0, cyber: 0 };
  const avgSev = war.length ? war.slice(0, 10).reduce((s, a) => s + a.severity, 0) / Math.min(10, war.length) : 1;
  const share = c.total ? c.war / c.total : 0; // parte das notícias que fala de conflitos
  const war_risk = n ? clamp(round1(avgSev * 0.6 + share * 20), 1, 10) : 0;
  const geopolitical_tension = n ? clamp(round1(1 + ((c.war + c.prep) / Math.max(1, c.total)) * 22), 1, 10) : 0;
  const cats = cat?.articles || [];
  const natural_disaster_risk = cat ? clamp(round1(cats.slice(0, 5).reduce((s, a) => s + a.severity, 0) / Math.max(1, Math.min(5, cats.length))), 1, 10) : 0;
  // usa o índice do separador Instabilidade Económica quando existe (notícias de economia); senão, o cálculo antigo
  const economic_instability = n ? (n.economy?.level ?? scoreFromCount(c.econ, Math.max(10, c.total * 0.12))) : 0;
  // Risco cibernético: pontuação 0–100 da aba Ciberataques (gravidade + volume), no painel em 0–10
  const cyberRisk = n?.cyber?.items ? computeCyberRisk(n.cyber.items) : null;
  const cyber_risk = cyberRisk ? clamp(round1(cyberRisk.score / 10), 1, 10) : (n ? scoreFromCount(c.cyber, Math.max(6, c.total * 0.05)) : 0);
  // índice de greves (só para mostrar no Painel; não entra na ameaça global)
  const strike_index = n?.strikes ? cleanStrikes(n.strikes, n.lang).level : 0;
  const global_threat_level = round1(war_risk * 0.35 + geopolitical_tension * 0.2 + natural_disaster_risk * 0.2 + economic_instability * 0.15 + cyber_risk * 0.1);
  const critical_events = [
    ...war.map((a) => ({ title: a.title, severity: a.severity, type: 'guerra', region: a.region })),
    ...cats.map((a) => ({ title: a.title, severity: a.severity, type: 'catástrofe', region: a.region })),
  ].sort((a, b) => b.severity - a.severity).slice(0, 5);
  const when = n?.generated ? new Date(n.generated).toLocaleString(locale(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : null;
  return {
    generated: n?.generated || null, // hora a que as notícias foram recolhidas (null: notícias indisponíveis)
    war_risk, geopolitical_tension, natural_disaster_risk, economic_instability, cyber_risk, strike_index, global_threat_level, critical_events,
    daily: dailyItems({ n, cat, wx, noticias, strikes: n?.strikes ? cleanStrikes(n.strikes, n.lang) : null }), // resumo diário por aba (filtrado por hoje no ecrã)
    summary: `${tr('Índices calculados automaticamente, não são uma avaliação oficial.')} ${n ? tr('Baseados em {t} notícias de jornais portugueses ({w} sobre conflitos, {e} sobre economia, {c} sobre ciberataques), recolhidas em {when}', { t: c.total, w: c.war, e: c.econ, c: cyberRisk ? cyberRisk.n7 : c.cyber, when }) : tr('Notícias indisponíveis')}${cat ? tr(', e em {n} alertas do GDACS e do USGS.', { n: cats.length }) : '.'}`,
  };
}

// ---------------- Instabilidade económica e Greves (gerados em scripts/fetch-news.mjs) ----------------
// economy = { level 1-10, total, negative, history: [{ d: 'AAAA-MM-DD', v }], articles: [{ title, summary, url, source, date, negative }] }
// ---------------- Ciberataques (13 fontes de cibersegurança, recolhidas de hora a hora) ----------------
// cyber = { items: [{ title, summary, url, source, domain, date, types[], severity, sector, official }], sources: [{ name, domain, group, ok, n }], risk }
export async function fetchCyber({ fresh = false } = {}) {
  const n = await fetchNewsFile(fresh).catch(() => null);
  if (!n?.cyber) throw new Error(tr('Dados de ciberataques ainda não disponíveis. São recolhidos de hora a hora.'));
  return { ...n.cyber, risk: computeCyberRisk(n.cyber.items), generated: n.generated }; // risco recalculado com a hora atual
}

export async function fetchEconomy({ fresh = false } = {}) {
  const n = await fetchNewsFile(fresh).catch(() => null);
  if (!n?.economy) throw new Error(tr('Dados de economia ainda não disponíveis. São recolhidos de hora a hora.'));
  return { ...n.economy, generated: n.generated };
}
// strikes = { year, since, reference, count, last30, level 1-10, bySector: { setor: n }, items: [{ title, summary, url, source, date, sector }] }
// Volta a validar na app (protege contra dados antigos publicados antes do filtro) e recalcula contagens e índice
export function cleanStrikes(st, lang = 'pt') {
  if (!st) return st;
  // filtro na língua das notícias (português ou inglês); os setores saem sempre com os nomes em português
  const isValidStrikeNotice = lang === 'en' ? enStrikeValid : ptStrikeValid;
  const strikeSector = lang === 'en' ? enStrikeSector : ptStrikeSector;
  const live = (x) => x.title.replace(/^\s*\d{1,2}h\S*\s*/, '');
  const items = (st.items || []).filter(isValidStrikeNotice).map((x) => ({ ...x, sector: strikeSector(live(x), x.summary) }));
  const bySector = {}; for (const x of items) bySector[x.sector] = (bySector[x.sector] || 0) + 1;
  const monthAgo = Date.now() - 30 * 86400000;
  const ref = st.reference || 150;
  return {
    ...st, items, bySector, count: items.length, last30: items.filter((x) => x.date > monthAgo).length,
    level: Math.min(10, Math.round((1 + (items.length / ref) * 9) * 10) / 10),
    upcoming: (st.upcoming || []).filter(isValidStrikeNotice).map((u) => ({ ...u, sector: strikeSector(live(u), u.summary) })),
  };
}
export async function fetchStrikes({ fresh = false } = {}) {
  const n = await fetchNewsFile(fresh).catch(() => null);
  if (!n?.strikes) throw new Error(tr('Dados de greves ainda não disponíveis. São recolhidos de hora a hora.'));
  return { ...cleanStrikes(n.strikes, n.lang), generated: n.generated, newsFor: n.newsFor };
}

export async function fetchPizza() {
  const n = await fetchNewsFile().catch(() => null);
  if (!n) throw new Error(tr('Notícias ainda não disponíveis. São recolhidas de hora a hora.'));
  const c = n.counts;
  const share = c.total ? (c.war + c.prep) / c.total : 0;
  const level = clamp(round1(1 + share * 24), 1, 10);
  const prev = (() => { try { return JSON.parse(localStorage.getItem('pizza_prev_level')); } catch { return null; } })();
  try { localStorage.setItem('pizza_prev_level', JSON.stringify(level)); } catch { /* sem armazenamento */ }
  const trend = prev == null || Math.abs(level - prev) < 0.3 ? 'estavel' : level > prev ? 'subindo' : 'descendo';
  return {
    current_level: level,
    trend,
    explanation: tr('O "Índice Pizza" é um indicador informal: a ideia é que muitas entregas de pizza à noite junto ao Pentágono sugerem que há gente a trabalhar até tarde numa crise. Não existem dados públicos fiáveis dessas entregas. Aqui o nível é uma estimativa calculada a partir da proporção de notícias sobre conflitos e atividade militar nos jornais portugueses.'),
    current_indicators: [
      tr('{a} de {b} notícias recentes falam de guerra ou ataques', { a: c.war, b: c.total }),
      tr('{a} notícias falam de preparação militar, armamento ou sanções', { a: c.prep }),
      ...(n.war || []).slice(0, 3).map((a) => `${a.source}: ${a.title}`),
    ],
    historical_events: [
      { event: tr('Crise dos mísseis de Cuba'), year: '1962', pizza_level: 9 },
      { event: tr('Guerra do Golfo (Tempestade no Deserto)'), year: '1991', pizza_level: 9 },
      { event: tr('Ataques de 11 de setembro'), year: '2001', pizza_level: 10 },
      { event: tr('Invasão do Iraque'), year: '2003', pizza_level: 9 },
      { event: tr('Invasão da Ucrânia'), year: '2022', pizza_level: 8 },
    ],
    citizen_meaning: level >= 7
      ? tr('O volume de notícias sobre conflitos está muito alto. Vale a pena acompanhar fontes oficiais e ter o kit de emergência em dia.')
      : level >= 4
        ? tr('Há várias notícias sobre conflitos, dentro do habitual dos últimos tempos. Mantém-te informado por fontes oficiais.')
        : tr('Poucas notícias sobre conflitos neste momento.'),
    recent_activity: tr('Os níveis históricos da tabela são ilustrativos, não são medições. Notícias recolhidas em {d}.', { d: new Date(n.generated).toLocaleString(locale()) }),
  };
}
