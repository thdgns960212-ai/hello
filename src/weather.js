// 삿포로 날씨 배너
// 1순위: 기상청(JMA) 공식 주간예보 — 일본 날씨 앱(Yahoo!天気 등)의 기본 출처
// 2순위: 주간예보 범위 밖 날짜는 Open-Meteo 장기예보로 채움(참고용)
const JMA_URL = 'https://www.jma.go.jp/bosai/forecast/data/forecast/016000.json'; // 石狩・空知・後志地方 / 札幌
const OM_URL = 'https://api.open-meteo.com/v1/forecast?latitude=43.0618&longitude=141.3545&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Asia%2FTokyo&forecast_days=16';
export const YAHOO_URL = 'https://weather.yahoo.co.jp/weather/jp/1b/1400.html';
const CACHE_KEY = 'sp-wx-v1';
const TTL = 30 * 60e3;

// 기상청 날씨 코드 → 일본어 표기
const TELOP = {
  100: '晴', 101: '晴時々曇', 102: '晴一時雨', 103: '晴時々雨', 104: '晴一時雪', 105: '晴時々雪', 106: '晴一時雨か雪', 107: '晴時々雨か雪', 108: '晴一時雨か雷雨',
  110: '晴後時々曇', 111: '晴後曇', 112: '晴後一時雨', 113: '晴後時々雨', 114: '晴後雨', 115: '晴後一時雪', 116: '晴後時々雪', 117: '晴後雪', 118: '晴後雨か雪', 119: '晴後雨か雷雨',
  120: '晴朝夕一時雨', 121: '晴朝の内一時雨', 122: '晴夕方一時雨', 123: '晴山沿い雷雨', 124: '晴山沿い雪', 125: '晴午後は雷雨', 126: '晴昼頃から雨', 127: '晴夕方から雨', 128: '晴夜は雨',
  130: '朝の内霧後晴', 131: '晴明け方霧', 132: '晴朝夕曇', 140: '晴時々雨で雷を伴う', 160: '晴一時雪か雨', 170: '晴時々雪か雨', 181: '晴後雪か雨',
  200: '曇', 201: '曇時々晴', 202: '曇一時雨', 203: '曇時々雨', 204: '曇一時雪', 205: '曇時々雪', 206: '曇一時雨か雪', 207: '曇時々雨か雪', 208: '曇一時雨か雷雨', 209: '霧',
  210: '曇後時々晴', 211: '曇後晴', 212: '曇後一時雨', 213: '曇後時々雨', 214: '曇後雨', 215: '曇後一時雪', 216: '曇後時々雪', 217: '曇後雪', 218: '曇後雨か雪', 219: '曇後雨か雷雨',
  220: '曇朝夕一時雨', 221: '曇朝の内一時雨', 222: '曇夕方一時雨', 223: '曇日中時々晴', 224: '曇昼頃から雨', 225: '曇夕方から雨', 226: '曇夜は雨', 228: '曇昼頃から雪', 229: '曇夕方から雪', 230: '曇夜は雪',
  231: '曇海上海岸は霧か霧雨', 240: '曇時々雨で雷を伴う', 250: '曇時々雪で雷を伴う', 260: '曇一時雪か雨', 270: '曇時々雪か雨', 281: '曇後雪か雨',
  300: '雨', 301: '雨時々晴', 302: '雨時々止む', 303: '雨時々雪', 304: '雨か雪', 306: '大雨', 308: '雨で暴風を伴う', 309: '雨一時雪', 311: '雨後晴', 313: '雨後曇', 314: '雨後時々雪', 315: '雨後雪',
  316: '雨か雪後晴', 317: '雨か雪後曇', 320: '朝の内雨後晴', 321: '朝の内雨後曇', 322: '雨朝晩一時雪', 323: '雨昼頃から晴', 324: '雨夕方から晴', 325: '雨夜は晴', 326: '雨夕方から雪', 327: '雨夜は雪',
  328: '雨一時強く降る', 329: '雨一時みぞれ', 340: '雪か雨', 350: '雨で雷を伴う', 361: '雪か雨後晴', 371: '雪か雨後曇',
  400: '雪', 401: '雪時々晴', 402: '雪時々止む', 403: '雪時々雨', 405: '大雪', 406: '風雪強い', 407: '暴風雪', 409: '雪一時雨', 411: '雪後晴', 413: '雪後曇', 414: '雪後雨',
  420: '朝の内雪後晴', 421: '朝の内雪後曇', 422: '雪昼頃から雨', 423: '雪夕方から雨', 425: '雪一時強く降る', 426: '雪後みぞれ', 427: '雪一時みぞれ', 450: '雪で雷を伴う'
};
const KO = [['で雷を伴う', '(천둥)'], ['で暴風を伴う', '(강풍)'], ['海上海岸は', '해안 '], ['強く降る', '강하게'], ['風雪強い', '강한 눈보라'], ['暴風雪', '폭풍설'], ['朝の内', '오전 '], ['明け方', '새벽 '],
  ['昼頃から', ' 낮부터 '], ['夕方から', ' 저녁부터 '], ['夜は', ' 밤에 '], ['午後は', ' 오후 '], ['朝夕', ' 아침저녁 '], ['朝晩', ' 아침저녁 '], ['夕方', ' 저녁 '], ['日中', ' 낮 '], ['山沿い', ' 산간 '],
  ['時々', ' 가끔 '], ['一時', ' 한때 '], ['止む', '그침'], ['後', ' 후 '], ['大雨', '폭우'], ['大雪', '폭설'], ['雷雨', '뇌우'], ['みぞれ', '진눈깨비'], ['霧雨', '이슬비'], ['霧', '안개'],
  ['か', '·'], ['晴', '맑음'], ['曇', '흐림'], ['雨', '비'], ['雪', '눈']];
const ICON = { 晴: '☀️', 曇: '☁️', 雨: '🌧️', 雪: '❄️', 霧: '🌫️' };
function jmaLabel(code) {
  const jp = TELOP[+code] || ({ 1: '晴', 2: '曇', 3: '雨', 4: '雪' })[String(code)[0]] || '';
  let ko = jp; for (const [a, b] of KO) ko = ko.split(a).join(b);
  const kinds = [...new Set([...jp].filter(c => ICON[c]))].slice(0, 2);
  return { label: ko.replace(/\s+/g, ' ').trim(), icon: kinds.map(c => ICON[c]).join('') || '·' };
}
function wmoLabel(c) {
  if (c === 0) return { label: '맑음', icon: '☀️' };
  if (c <= 2) return { label: '구름 조금', icon: '🌤️' };
  if (c === 3) return { label: '흐림', icon: '☁️' };
  if (c <= 48) return { label: '안개', icon: '🌫️' };
  if (c <= 67) return { label: '비', icon: '🌧️' };
  if (c <= 77) return { label: '눈', icon: '❄️' };
  if (c <= 82) return { label: '소나기', icon: '🌦️' };
  if (c <= 86) return { label: '소낙눈', icon: '🌨️' };
  return { label: '뇌우', icon: '⛈️' };
}
const num = v => (v === '' || v == null || isNaN(+v)) ? null : Math.round(+v);

async function fetchAll() {
  const out = { days: {}, rep: null, at: Date.now() };
  const [jma, om] = await Promise.allSettled([fetch(JMA_URL).then(r => r.ok ? r.json() : Promise.reject(r.status)), fetch(OM_URL).then(r => r.ok ? r.json() : Promise.reject(r.status))]);
  if (om.status === 'fulfilled' && om.value.daily) {
    const d = om.value.daily;
    d.time.forEach((t, i) => { out.days[t] = { ...wmoLabel(d.weather_code[i]), max: num(d.temperature_2m_max[i]), min: num(d.temperature_2m_min[i]), pop: num(d.precipitation_probability_max[i]), src: 'om' } });
  }
  if (jma.status === 'fulfilled') {
    const w = jma.value[1]; out.rep = w.reportDatetime;
    const ts0 = w.timeSeries[0], area = ts0.areas[0], temps = (w.timeSeries[1].areas.find(a => a.area.name === '札幌') || w.timeSeries[1].areas[0]);
    ts0.timeDefines.forEach((t, i) => {
      const day = t.slice(0, 10), prev = out.days[day] || {};
      out.days[day] = { ...jmaLabel(area.weatherCodes[i]), max: num(temps.tempsMax[i]) ?? prev.max ?? null, min: num(temps.tempsMin[i]) ?? prev.min ?? null, pop: num(area.pops[i]) ?? prev.pop ?? null, rel: area.reliabilities[i] || '', src: 'jma' };
    });
    // 오늘~모레는 단기예보(지방별 상세 문장)가 더 정확해서 덮어씀
    const s = jma.value[0].timeSeries[0], ish = s.areas.find(a => a.area.name === '石狩地方') || s.areas[0];
    s.timeDefines.forEach((t, i) => { const day = t.slice(0, 10); if (out.days[day]) out.days[day] = { ...out.days[day], ...jmaLabel(ish.weatherCodes[i]), src: 'jma' } });
  }
  if (!Object.keys(out.days).length) throw new Error('no data');
  return out;
}

export async function loadWeather(force) {
  try { const c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); if (!force && c && Date.now() - c.at < TTL) return c } catch (e) { }
  const d = await fetchAll();
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(d)) } catch (e) { }
  return d;
}
