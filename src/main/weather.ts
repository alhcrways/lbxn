type Place = { name: string; latitude: number; longitude: number; region: string; population?: number; primary?: boolean; osm?: boolean };
type Weather = { status: 'ok'; place: Place; date: string; timezone: string; forecast: string; high: number; low: number; rainChance?: number;
  current?: { time: string; condition: string; temperature: number; feelsLike?: number; humidity?: number; windKph?: number }; source: string };
type Ambiguous = { status: 'ambiguous'; candidates: { name: string; region: string }[] };

const conditions: Record<number, string> = {
  0: '晴', 1: '大部晴朗', 2: '多云', 3: '阴', 45: '有雾', 48: '雾凇',
  51: '毛毛雨', 53: '中等毛毛雨', 55: '较强毛毛雨', 56: '冻毛毛雨', 57: '较强冻毛毛雨',
  61: '小雨', 63: '中雨', 65: '大雨', 66: '冻雨', 67: '较强冻雨',
  71: '小雪', 73: '中雪', 75: '大雪', 77: '雪粒', 80: '小阵雨', 81: '中阵雨', 82: '强阵雨',
  85: '阵雪', 86: '强阵雪', 95: '雷暴', 96: '雷暴伴冰雹', 99: '强雷暴伴冰雹',
};
const condition = (code: unknown) => typeof code === 'number' ? conditions[code] ?? '天气状况未知' : '天气状况未知';
const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const normalize = (s: string) => s.normalize('NFKC').toLocaleLowerCase().replace(/[\s,，·-]/g, '').replace(/[省市区县]/g, '');
const unique = (values: string[]) => [...new Set(values.filter(Boolean))];

async function getJson(url: URL, headers?: Record<string, string>) {
  const response = await fetch(url, { signal: AbortSignal.timeout(12_000), headers, redirect: 'error' });
  if (!response.ok) { await response.body?.cancel(); throw new Error('天气服务返回 HTTP ' + response.status); }
  return await response.json() as any;
}

function matches(place: Place, query: string) {
  const q = normalize(query), name = normalize(place.name);
  const parts = place.region.split('·').map(normalize).filter(Boolean);
  return !!q && (q === name || parts.some(part => q === part + name) ||
    parts.some((_, i) => q === parts.slice(0, i + 1).reverse().join('') + name ||
      q === parts.slice(0, i + 1).join('') + name));
}

function choose(places: Place[], query: string): Place | Ambiguous | undefined {
  const seen = new Set<string>();
  const exact = places.filter(p => {
    const key = p.latitude.toFixed(2) + ',' + p.longitude.toFixed(2);
    if (!matches(p, query) || seen.has(key)) return false;
    seen.add(key); return true;
  }).sort((a, b) => (b.population ?? 0) - (a.population ?? 0));
  if (exact.length <= 1) return exact[0];
  // A clearly dominant major city can be identified by its population.
  if (exact[0].primary && (exact[0].population ?? 0) >= 1_000_000 &&
      (exact[0].population ?? 0) > 20 * (exact[1].population ?? 0)) return exact[0];
  return { status: 'ambiguous', candidates: exact.slice(0, 5).map(({ name, region }) => ({ name, region })) };
}

async function meteoPlaces(query: string): Promise<Place[]> {
  const url = new URL('https://geocoding-api.open-meteo.com/v1/search');
  url.search = new URLSearchParams({ name: query, count: '10', language: 'zh', format: 'json' }).toString();
  const data = await getJson(url);
  return (Array.isArray(data.results) ? data.results : []).flatMap((p: any) =>
    typeof p.name === 'string' && finite(p.latitude) && finite(p.longitude) && /^PPL|^ADM/.test(p.feature_code ?? '')
      ? [{ name: p.name, latitude: p.latitude, longitude: p.longitude,
        region: unique([p.admin2, p.admin1, p.country].filter((x): x is string => typeof x === 'string')).join('·'),
        population: p.population, primary: /^PPLC|^PPLA/.test(p.feature_code ?? '') }] : []);
}

// The public Photon endpoint is intended for occasional searches. Serialize and cache lookups.
let photonQueue: Promise<unknown> = Promise.resolve();
let lastPhotonStart = 0;
const placeCache = new Map<string, { at: number; result: Promise<Place | Ambiguous> }>();

async function photonPlaces(query: string): Promise<Place[]> {
  const run = photonQueue.then(async () => {
    const delay = Math.max(0, 1100 - (Date.now() - lastPhotonStart));
    if (delay) await new Promise(resolve => setTimeout(resolve, delay));
    lastPhotonStart = Date.now();
    const url = new URL(process.env.SHINCHAN_PHOTON_URL || 'https://photon.komoot.io/api/');
    if (!['https:', 'http:'].includes(url.protocol)) throw new Error('地名服务地址无效');
    url.searchParams.set('q', query);
    url.searchParams.set('limit', '8');
    const data = await getJson(url, { 'User-Agent': 'ShinchanPet/1.0 (desktop weather lookup)', 'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.5' });
    const types = new Set(['city', 'town', 'village', 'district', 'county', 'state', 'country', 'locality', 'suburb', 'borough', 'municipality']);
    return (Array.isArray(data.features) ? data.features : []).flatMap((f: any) => {
      const p = f?.properties, c = f?.geometry?.coordinates;
      if (!p || !types.has(p.type) || typeof p.name !== 'string' || !Array.isArray(c) || !finite(c[0]) || !finite(c[1])) return [];
      return [{ name: p.name, longitude: c[0], latitude: c[1], osm: true,
        region: unique([p.city, p.state, p.country].filter((x): x is string => typeof x === 'string' && x !== p.name)).join('·') }];
    }) as Place[];
  });
  photonQueue = run.catch(() => undefined);
  return run;
}

export function resolveWeatherPlace(location: string): Promise<Place | Ambiguous> {
  const query = location.trim();
  if (query.length < 2 || query.length > 60 || /[\u0000-\u001f]/.test(query)) return Promise.reject(new Error('请提供具体城市或区县名称。'));
  const key = query.toLocaleLowerCase();
  const cached = placeCache.get(key);
  if (cached && Date.now() - cached.at < 24 * 60 * 60 * 1000) return cached.result;
  const result = (async () => {
    let serviceFailed = false;
    try {
      const match = choose(await meteoPlaces(query), query);
      if (match) return match;
    } catch { serviceFailed = true; }
    try {
      const match = choose(await photonPlaces(query), query);
      if (match) return match;
    } catch { serviceFailed = true; }
    throw new Error(serviceFailed ? '地名查询服务暂时不可用或未找到该地点，请稍后重试或提供省市。' : '没有找到这个地点，请补充所在城市或省份。');
  })();
  if (placeCache.size >= 100) placeCache.delete(placeCache.keys().next().value!);
  placeCache.set(key, { at: Date.now(), result });
  void result.catch(() => { if (placeCache.get(key)?.result === result) placeCache.delete(key); });
  return result;
}

export async function getWeather(location: string, dayOffset = 0): Promise<Weather | Ambiguous> {
  if (!Number.isInteger(dayOffset) || dayOffset < 0 || dayOffset > 6) throw new Error('天气预报支持今天起七天。');
  const place = await resolveWeatherPlace(location);
  if ('status' in place) return place;
  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.search = new URLSearchParams({ latitude: String(place.latitude), longitude: String(place.longitude), timezone: 'auto',
    current: 'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
    forecast_days: String(dayOffset + 1) }).toString();
  let data: any;
  try { data = await getJson(url); } catch { throw new Error('天气服务连接失败，请检查网络后重试。'); }
  const d = data.daily, c = data.current;
  const date = d?.time?.[dayOffset], high = d?.temperature_2m_max?.[dayOffset], low = d?.temperature_2m_min?.[dayOffset];
  if (typeof date !== 'string' || !finite(high) || !finite(low)) throw new Error('天气服务没有返回完整预报。');
  const rainChance = d.precipitation_probability_max?.[dayOffset];
  return { status: 'ok', place, date, timezone: typeof data.timezone === 'string' ? data.timezone : '',
    forecast: condition(d.weather_code?.[dayOffset]), high, low, ...(finite(rainChance) && { rainChance }),
    ...(!dayOffset && c && finite(c.temperature_2m) && typeof c.time === 'string' && { current: {
      time: c.time, condition: condition(c.weather_code), temperature: c.temperature_2m,
      ...(finite(c.apparent_temperature) && { feelsLike: c.apparent_temperature }),
      ...(finite(c.relative_humidity_2m) && { humidity: c.relative_humidity_2m }),
      ...(finite(c.wind_speed_10m) && { windKph: c.wind_speed_10m }),
    } }), source: 'https://open-meteo.com/' };
}

export type WeatherDay = { date: string; high: number; low: number; code: number; rainChance?: number };
export type WeatherComparison = { place: Place; yesterday: WeatherDay; today: WeatherDay };

export function weatherCondition(code: number) { return condition(code); }

function weatherDayAt(d: any, i: number): WeatherDay {
  const date = d?.time?.[i], high = d?.temperature_2m_max?.[i], low = d?.temperature_2m_min?.[i], code = d?.weather_code?.[i];
  const rainChance = d?.precipitation_probability_max?.[i];
  if (typeof date !== 'string' || !finite(high) || !finite(low) || !finite(code)) throw new Error('天气服务没有返回完整的两日数据。');
  return { date, high, low, code, ...(finite(rainChance) && { rainChance }) };
}

/** Read the model data for each missed date and its preceding day in one request. */
export async function getWeatherComparisons(location: string, dates: string[]): Promise<WeatherComparison[]> {
  if (!dates.length || dates.some(date => !/^\d{4}-\d{2}-\d{2}$/.test(date))) throw new Error('天气日期无效。');
  const place = await resolveWeatherPlace(location);
  if ('status' in place) throw new Error('地点有歧义，请填写省市和区县。');
  const previous = new Date(dates[0] + 'T00:00:00Z');
  previous.setUTCDate(previous.getUTCDate() - 1);
  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.search = new URLSearchParams({ latitude: String(place.latitude), longitude: String(place.longitude), timezone: 'auto',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
    start_date: previous.toISOString().slice(0, 10), end_date: dates[dates.length - 1] }).toString();
  let data: any;
  try { data = await getJson(url); } catch { throw new Error('天气服务连接失败，请稍后重试。'); }
  const daily = data.daily;
  const indexes = new Map<string, number>((daily?.time ?? []).map((date: string, index: number) => [date, index]));
  return dates.map(date => {
    const index = indexes.get(date);
    if (index === undefined || index < 1) throw new Error('天气服务没有返回所需日期的数据。');
    return { place, yesterday: weatherDayAt(daily, index - 1), today: weatherDayAt(daily, index) };
  });
}

/** Fetch both days in the location's timezone for the daily change monitor. */
export async function getWeatherComparison(location: string): Promise<WeatherComparison> {
  const place = await resolveWeatherPlace(location);
  if ('status' in place) throw new Error('地点有歧义，请填写省市和区县。');
  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.search = new URLSearchParams({ latitude: String(place.latitude), longitude: String(place.longitude), timezone: 'auto',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max', past_days: '1', forecast_days: '1' }).toString();
  let data: any;
  try { data = await getJson(url); } catch { throw new Error('天气服务连接失败，请稍后重试。'); }
  const d = data.daily;
  return { place, yesterday: weatherDayAt(d, 0), today: weatherDayAt(d, 1) };
}

export function formatWeather(result: Weather | Ambiguous) {
  if (result.status === 'ambiguous') return '找到几个同名地点，请告诉小新具体是哪个。\n' +
    result.candidates.map(p => [p.name, p.region].filter(Boolean).join('，')).join('\n');
  const { place, current } = result;
  const location = place.name + (place.region ? '（' + place.region.replace(/·/g, '，') + '）' : '');
  return [
    '小新查到 ' + location + ' 的天气',
    current ? '当前估算（' + current.time.replace('T', ' ') + '）' + current.condition + '，' + current.temperature + '°C' +
      (current.feelsLike === undefined ? '' : '，体感 ' + current.feelsLike + '°C') +
      (current.humidity === undefined ? '' : '，湿度 ' + current.humidity + '%') : '',
    result.date + ' 预报 ' + result.forecast + '，' + result.low + '～' + result.high + '°C' +
      (result.rainChance === undefined ? '' : '，最高降水概率 ' + result.rainChance + '%'),
    '天气来源 Open-Meteo ' + result.source,
    place.osm ? '地名数据 © OpenStreetMap https://www.openstreetmap.org/copyright' : '地名数据 GeoNames https://www.geonames.org/',
  ].filter(Boolean).join('\n');
}

/** Handle straightforward weather questions even when no chat model is configured. */
export function parseSimpleWeatherRequest(message: string) {
  let text = message.trim().replace(/^小新[，,！!\s]*/, '').replace(/[？?。！!\s]+$/, '');
  if (text.length > 60 || /然后|同时|并且|再帮|或者|以及|不要|不用|如果|今天.*明天|明天.*后天/.test(text)) return;
  text = text.replace(/^(?:(?:请|麻烦|能不能|可以|帮我|给我|告诉我|查一下|查一查|查查|查询|查下|查|看一下|看看|看|搜索一下|搜索|搜一下|搜下|搜)\s*)+/, '');
  const date = text.match(/大后天|后天|明天|今天|今日|现在|当前/);
  const dayOffset = date ? ({ 大后天: 3, 后天: 2, 明天: 1 } as Record<string, number>)[date[0]] ?? 0 : 0;
  if (date) text = text.replace(date[0], '');
  const match = /^(.+?)(?:的)?(?:天气(?:预报|情况)?|气温|温度)(?:怎么样|如何|好不好|好吗|呢|呀|啊)?$/.exec(text.trim());
  const location = match?.[1].replace(/的$/, '').trim();
  if (!location || location.length < 2 || location.length > 40 || /[，,。？?！!；;]|这里|这边|当地|我家|哪里|哪个|什么|怎么样/.test(location)) return;
  return { location, dayOffset };
}
