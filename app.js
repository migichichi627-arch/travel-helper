'use strict';
// 旅遊小幫手：全部用免費、免金鑰的服務
//   天氣 Open-Meteo｜匯率 ExchangeRate-API (open.er-api.com)｜文字辨識 Tesseract.js（手機上跑）
//   翻譯 MyMemory｜廁所 OpenStreetMap Overpass｜導覽 維基百科 geosearch

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set: (k, v) => localStorage.setItem(k, JSON.stringify(v)),
};

const state = {
  country: null,
  loc: null,          // { lat, lon, label, gps }
  tab: 'ocr',
  loaded: {},         // 每個分頁對應的位置是否已載入
};

// ───────────── 共用 ─────────────
function distM(a, b) {
  const R = 6371000, toR = Math.PI / 180;
  const dLat = (b.lat - a.lat) * toR, dLon = (b.lon - a.lon) * toR;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * toR) * Math.cos(b.lat * toR) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
const fmtDist = (m) => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`);
const walkMin = (m) => Math.max(1, Math.round(m / 75)); // 每分鐘約 75 公尺

async function getJSON(url, opts = {}, timeout = 20000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeout);
  try {
    const r = await fetch(url, { ...opts, signal: ctrl.signal });
    if (!r.ok) throw Object.assign(new Error(r.status === 429 || r.status >= 502 ? '伺服器忙碌中' : `伺服器回應 ${r.status}`), { status: r.status });
    const txt = await r.text();
    try { return JSON.parse(txt); } catch { throw new Error('伺服器暫時故障（回應不是資料）'); }
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('連線逾時');
    throw e;
  } finally { clearTimeout(t); }
}

function mapLink(lat, lon, name) {
  const p = state.country.maps;
  const n = encodeURIComponent(name || '目的地');
  if (p === 'kakao') return `https://map.kakao.com/link/to/${n},${lat},${lon}`;
  if (p === 'amap') return `https://uri.amap.com/navigation?to=${lon},${lat},${n}&mode=walk&coordinate=wgs84&callnative=1`;
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}&travelmode=walking`;
}
const mapName = () => ({ kakao: 'Kakao 地圖', amap: '高德地圖' }[state.country.maps] || 'Google 地圖');

// ───────────── 國家／位置 ─────────────
function initCountry() {
  const sel = $('country');
  const main = COUNTRIES.filter((c) => !c.sch);
  const sch = COUNTRIES.filter((c) => c.sch);
  sel.innerHTML =
    main.map((c) => `<option value="${c.id}">${c.flag} ${c.name}</option>`).join('') +
    `<optgroup label="申根區">${sch.map((c) => `<option value="${c.id}">${c.flag} ${c.name}</option>`).join('')}</optgroup>`;
  sel.value = store.get('country', 'JP');
  sel.onchange = () => { store.set('country', sel.value); applyCountry(true); };
  $('city').onchange = () => {
    const i = +$('city').value;
    const [label, lat, lon] = state.country.cities[i];
    setLoc({ lat, lon, label });
  };
  $('gps').onclick = useGps;
  applyCountry(false);
}

function applyCountry(reset) {
  state.country = COUNTRIES.find((c) => c.id === $('country').value) || COUNTRIES[0];
  const c = state.country;
  $('city').innerHTML = c.cities.map((x, i) => `<option value="${i}">${x[0]}</option>`).join('');
  // 翻譯語言、廁所類別、匯率跟著國家換
  $('ocrLang').innerHTML = $('zhLang').innerHTML = c.langs.map((l) => `<option value="${l}">${LANGS[l].name}</option>`).join('') +
    `<option disabled>──────</option>` +
    Object.keys(LANGS).filter((l) => !c.langs.includes(l)).map((l) => `<option value="${l}">${LANGS[l].name}</option>`).join('');
  renderWcCats();
  renderFx();
  window.onCountryChange?.();
  const saved = store.get('loc', null);
  if (!reset && saved && saved.country === c.id) {
    if (!saved.gps) { const i = c.cities.findIndex((x) => x[0] === saved.label); if (i >= 0) $('city').value = i; }
    setLoc(saved);
  } else {
    const [label, lat, lon] = c.cities[0];
    setLoc({ lat, lon, label });
  }
}

function setLoc(loc) {
  state.loc = { ...loc, country: state.country.id };
  store.set('loc', state.loc);
  $('locLabel').textContent = `${state.loc.gps ? '📍 目前位置' : '🏙️ ' + state.loc.label}（${state.loc.lat.toFixed(3)}, ${state.loc.lon.toFixed(3)}）`;
  state.loaded = {};
  $('wcMap').href = wcMapSearch();
  $('wcList').innerHTML = '';
  $('gdList').innerHTML = '';
  loadWeather(); // 天氣一直顯示在頂端，換地點就重抓
  loadTab();
}

function useGps() {
  if (!navigator.geolocation) return alert('這台裝置不支援定位');
  $('locLabel').textContent = '📍 定位中…';
  navigator.geolocation.getCurrentPosition(
    (p) => {
      const loc = { lat: p.coords.latitude, lon: p.coords.longitude, label: '目前位置', gps: true };
      // 找最近的城市，國家、城市選單跟著換（離所有城市都超過 500 公里就不動）
      let best = null;
      for (const c of COUNTRIES) c.cities.forEach(([, lat, lon], i) => {
        const d = distM(loc, { lat, lon });
        if (!best || d < best.d) best = { c, i, d };
      });
      if (best && best.d < 500000) {
        if (best.c.id !== state.country.id) {
          $('country').value = best.c.id;
          store.set('country', best.c.id);
          store.set('loc', { ...loc, country: best.c.id });
          applyCountry(false); // 會讀到剛存的位置，直接用 GPS 座標
        } else setLoc(loc);
        $('city').value = best.i;
      } else setLoc(loc);
    },
    (e) => {
      $('locLabel').textContent = '定位失敗：' + (e.code === 1 ? '沒有開定位權限（請到手機設定允許）' : e.message);
    },
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
  );
}

// ───────────── 分頁 ─────────────
function initTabs() {
  document.querySelectorAll('.tabbar button').forEach((b) => {
    b.onclick = () => {
      state.tab = b.dataset.tab;
      if (!$('wxPanel').hidden) toggleWeather(); // 換分頁時收起天氣
      document.querySelectorAll('.tabbar button').forEach((x) => x.classList.toggle('on', x === b));
      document.querySelectorAll('.tab').forEach((s) => (s.hidden = s.id !== 'tab-' + state.tab));
      loadTab();
    };
  });
}
// 主選單：點卡片進入功能，🏠 回主選單
function initHome() {
  document.querySelectorAll('#home [data-go]').forEach((b) => (b.onclick = () => {
    $('home').hidden = true;
    document.querySelector(`.tabbar button[data-tab="${b.dataset.go}"]`).click();
    window.scrollTo(0, 0);
  }));
  $('goHome').onclick = () => { updateHomeLoc(); $('home').hidden = false; };
  updateHomeLoc();
}
function updateHomeLoc() {
  const c = state.country, city = $('city').selectedOptions[0]?.textContent || '';
  if (c) $('homeLoc').textContent = `目前：${c.flag} ${c.name}${state.loc?.gps ? '・目前位置' : city ? '・' + city : ''}`;
}

function loadTab() {
  if (state.tab === 'price' && !state.loaded.fx) loadFx();
  window.onTabShow?.(state.tab); // more.js 的分頁
}

// ───────────── 天氣（Open-Meteo）─────────────
const WMO = {
  0: ['☀️', '晴'], 1: ['🌤️', '大致晴朗'], 2: ['⛅', '局部多雲'], 3: ['☁️', '陰'],
  45: ['🌫️', '霧'], 48: ['🌫️', '霧凇'],
  51: ['🌦️', '毛毛雨'], 53: ['🌦️', '毛毛雨'], 55: ['🌧️', '較大毛毛雨'], 56: ['🌧️', '凍毛毛雨'], 57: ['🌧️', '凍毛毛雨'],
  61: ['🌧️', '小雨'], 63: ['🌧️', '中雨'], 65: ['🌧️', '大雨'], 66: ['🌧️', '凍雨'], 67: ['🌧️', '凍雨'],
  71: ['🌨️', '小雪'], 73: ['🌨️', '中雪'], 75: ['❄️', '大雪'], 77: ['🌨️', '雪粒'],
  80: ['🌦️', '陣雨'], 81: ['🌧️', '較強陣雨'], 82: ['⛈️', '猛烈陣雨'], 85: ['🌨️', '陣雪'], 86: ['❄️', '強陣雪'],
  95: ['⛈️', '雷雨'], 96: ['⛈️', '雷雨伴冰雹'], 99: ['⛈️', '強雷雨伴冰雹'],
};
const wmo = (c) => WMO[c] || ['🌡️', '—'];

// 頂端天氣條：點一下展開／收起 7 天預報
function toggleWeather() {
  const open = $('wxPanel').hidden;
  $('wxPanel').hidden = !open;
  $('wxPill').setAttribute('aria-expanded', open);
  $('wxPill').classList.toggle('open', open);
  if (open) window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function loadWeather() {
  const box = $('weather');
  const { lat, lon } = state.loc;
  box.innerHTML = '<span class="muted">載入天氣中…</span>';
  $('wxPill').innerHTML = '🌡️ 天氣載入中…';
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    '&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m' +
    '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max' +
    '&timezone=auto&forecast_days=7';
  try {
    const d = await getJSON(url);
    store.set('wx:' + lat.toFixed(2) + ',' + lon.toFixed(2), { d, at: Date.now() });
    renderWeather(d, false);
  } catch (e) {
    const cache = store.get('wx:' + lat.toFixed(2) + ',' + lon.toFixed(2), null);
    if (cache) renderWeather(cache.d, cache.at);
    else {
      box.innerHTML = `<div class="error">天氣載入失敗：${esc(e.message)}</div>`;
      $('wxPill').innerHTML = '🌡️ 天氣載入失敗，點這裡看原因';
    }
  }
}

function renderWeather(d, cachedAt) {
  const c = d.current, dy = d.daily;
  const [ic, desc] = wmo(c.weather_code);
  const wk = '日一二三四五六';
  const days = dy.time.map((t, i) => {
    const dt = new Date(t + 'T00:00');
    const label = i === 0 ? '今天' : `週${wk[dt.getDay()]}`;
    return `<div class="wx-day"><b>${label}</b><div style="font-size:24px">${wmo(dy.weather_code[i])[0]}</div>` +
      `${Math.round(dy.temperature_2m_max[i])}° / ${Math.round(dy.temperature_2m_min[i])}°` +
      `<div class="muted small">☔ ${dy.precipitation_probability_max[i] ?? '–'}%</div></div>`;
  }).join('');
  const tips = [];
  const rain = dy.precipitation_probability_max[0];
  if (rain >= 50) tips.push(`今天降雨機率 ${rain}%，記得帶傘。`);
  if (dy.temperature_2m_max[0] - dy.temperature_2m_min[0] >= 10) tips.push('今天溫差超過 10 度，建議洋蔥式穿法。');
  if (dy.temperature_2m_min[0] <= 5) tips.push('最低溫 5 度以下，需要厚外套、手套。');
  if (dy.uv_index_max[0] >= 7) tips.push(`紫外線指數 ${Math.round(dy.uv_index_max[0])}，注意防曬。`);
  const localTime = c.time.replace('T', ' ');
  // 頂端一行：目前天氣＋今天高低溫、降雨
  $('wxPill').innerHTML =
    `<span class="wx-pill-main">${ic} <b>${Math.round(c.temperature_2m)}°C</b> ${desc}</span>` +
    `<span class="wx-pill-sub">${Math.round(dy.temperature_2m_max[0])}°/${Math.round(dy.temperature_2m_min[0])}°・☔${rain ?? '–'}%${tips.length ? '・⚠️' : ''}${cachedAt ? '・離線' : ''}</span>` +
    '<span class="wx-pill-arrow">▾</span>';
  $('weather').innerHTML =
    `<div class="wx-now"><div class="wx-icon">${ic}</div><div><div class="wx-temp">${Math.round(c.temperature_2m)}°C</div>` +
    `<div>${desc}・體感 ${Math.round(c.apparent_temperature)}°</div></div></div>` +
    `<div class="muted small">濕度 ${c.relative_humidity_2m}%・風速 ${Math.round(c.wind_speed_10m)} km/h・當地時間 ${esc(localTime)}（${esc(d.timezone)}）</div>` +
    (tips.length ? `<div class="tip">${tips.map(esc).join('<br>')}</div>` : '') +
    `<div class="wx-days">${days}</div>` +
    `<div class="muted small">${cachedAt ? `⚠️ 目前離線，顯示 ${new Date(cachedAt).toLocaleString()} 的資料。` : ''}資料來源：Open-Meteo</div>`;
}

// ───────────── 匯率（ExchangeRate-API 免費版，每日更新）─────────────
let fxData = store.get('fx', null);

async function loadFx() {
  state.loaded.fx = true;
  const fresh = fxData && Date.now() - fxData.at < 6 * 3600 * 1000;
  if (!fresh) {
    try {
      const d = await getJSON('https://open.er-api.com/v6/latest/TWD');
      if (d.result !== 'success') throw new Error('匯率服務回應異常');
      fxData = { rates: d.rates, updated: d.time_last_update_unix * 1000, at: Date.now() };
      store.set('fx', fxData);
    } catch (e) {
      state.loaded.fx = false;
      if (!fxData) { $('fxInfo').innerHTML = `<span class="error">匯率載入失敗：${esc(e.message)}</span>`; return; }
    }
  }
  renderFx();
}

function renderFx() {
  const cur = state.country.cur;
  $('fxCurLabel').textContent = `${cur} ${CURRENCY_NAMES[cur] || ''}`;
  const step = { TWD: [100, 500, 1000, 2000], JPY: [100, 500, 1000, 5000, 10000], KRW: [1000, 5000, 10000, 50000], HUF: [1000, 5000, 10000], ISK: [1000, 5000, 10000] }[cur] || [1, 5, 10, 50, 100];
  $('fxQuick').innerHTML = step.map((v) => `<button class="chip" data-v="${v}">${v.toLocaleString()} ${cur}</button>`).join('');
  $('fxQuick').querySelectorAll('button').forEach((b) => (b.onclick = () => { $('fxForeign').value = b.dataset.v; convert('f'); }));
  if (!fxData) { $('fxInfo').textContent = '載入匯率中…'; return; }
  const r = fxData.rates[cur];
  $('fxInfo').innerHTML =
    `1 ${cur} ≈ ${(1 / r).toFixed(4)} TWD・1 TWD ≈ ${r.toFixed(4)} ${cur}<br>` +
    `匯率更新：${new Date(fxData.updated).toLocaleString()}（中間價，銀行或換匯所實際價格會差 1–3%）<br>` +
    `<a href="https://www.exchangerate-api.com" target="_blank" rel="noopener">Rates By Exchange Rate API</a>`;
  convert('f');
  window.onFxReady?.();
}

function convert(from) {
  if (!fxData) return;
  const r = fxData.rates[state.country.cur];
  const f = $('fxForeign'), t = $('fxTwd');
  if (from === 'f') t.value = f.value === '' ? '' : (+f.value / r).toFixed(0);
  else f.value = t.value === '' ? '' : (+t.value * r).toFixed(r > 10 ? 0 : 2);
}

// ───────────── 拍照翻譯（Tesseract.js + MyMemory）─────────────
let tessLoading = null;
let worker = null, workerLang = null;

function loadTesseract() {
  if (window.Tesseract) return Promise.resolve();
  if (!tessLoading) {
    tessLoading = new Promise((ok, fail) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
      s.onload = ok;
      s.onerror = () => { tessLoading = null; fail(new Error('辨識程式下載失敗，請確認網路')); };
      document.head.appendChild(s);
    });
  }
  return tessLoading;
}

// 縮圖到長邊 1600px，加快辨識
async function shrink(file) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const cv = document.createElement('canvas');
  cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
  cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
  return cv;
}

// 共用：辨識照片文字（翻譯、比價都用）。status 是顯示進度的元素
let ocrStatusEl = null;
async function ocrImage(file, lang, status) {
  ocrStatusEl = status;
  status.textContent = '準備辨識程式…';
  await loadTesseract();
  if (worker && workerLang !== lang) { await worker.terminate(); worker = null; }
  if (!worker) {
    status.textContent = `下載${LANGS[lang].name}語言檔（第一次比較久）…`;
    worker = await Tesseract.createWorker(lang, 1, {
      logger: (m) => {
        const el = ocrStatusEl;
        if (m.status === 'recognizing text') el.textContent = `辨識中… ${Math.round(m.progress * 100)}%`;
        else if (m.status && m.progress != null && m.progress < 1) el.textContent = `下載${LANGS[lang].name}語言檔… ${Math.round(m.progress * 100)}%`;
      },
    });
    workerLang = lang;
  }
  const { data } = await worker.recognize(await shrink(file));
  let text = data.text.trim();
  if (['jpn', 'kor', 'chi_sim'].includes(lang)) text = text.replace(/(?<=[^\x00-\x7F]) (?=[^\x00-\x7F])/g, ''); // 東亞文字去掉多餘空格
  return { text, confidence: data.confidence };
}

async function runOcr(file) {
  const status = $('ocrStatus');
  $('ocrPreview').src = URL.createObjectURL(file);
  $('ocrPreview').hidden = false;
  $('ocrResult').hidden = true;
  $('ocrTextWrap').hidden = true;
  $('ocrTranslate').hidden = true;
  const lang = $('ocrLang').value;
  try {
    const { text, confidence } = await ocrImage(file, lang, status);
    if (!text) { status.innerHTML = '<span class="error">沒辨識到文字。請靠近一點、對焦清楚、避免反光再拍一次。</span>'; return; }
    status.textContent = `辨識完成（可信度約 ${Math.round(confidence)}%）`;
    $('ocrText').value = text;
    $('ocrTextWrap').hidden = false;
    $('ocrTranslate').hidden = false;
    translate();
  } catch (e) {
    status.innerHTML = `<span class="error">辨識失敗：${esc(e.message || e)}</span>`;
  }
}

// MyMemory 每次最多 500 位元組，依行切段
function chunks(text) {
  const enc = new TextEncoder();
  const out = []; let cur = '';
  for (const line of text.split(/\n+/)) {
    const pieces = enc.encode(line).length > 450 ? line.match(/.{1,120}/gsu) : [line];
    for (const p of pieces) {
      const next = cur ? cur + '\n' + p : p;
      if (enc.encode(next).length > 450) { if (cur) out.push(cur); cur = p; } else cur = next;
    }
  }
  if (cur) out.push(cur);
  return out;
}

// 用 MyMemory 翻一段文字（自動切段）
async function mt(text, src, tgt) {
  const parts = [];
  for (const c of chunks(text)) {
    const d = await getJSON(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(c)}&langpair=${src}|${tgt}`);
    if (d.quotaFinished || d.responseStatus === 429) throw new Error('今天的免費翻譯額度用完了，明天會恢復');
    if (d.responseStatus !== 200) throw new Error(d.responseDetails || '翻譯服務錯誤');
    parts.push(d.responseData.translatedText);
  }
  return parts.join('\n');
}

async function translate() {
  const text = $('ocrText').value.trim();
  if (!text) return;
  const res = $('ocrResult');
  res.hidden = false;
  res.textContent = '翻譯中…';
  try {
    res.textContent = await mt(text, LANGS[$('ocrLang').value].mt, 'zh-TW');
  } catch (e) {
    res.innerHTML = `<span class="error">翻譯失敗：${esc(e.message)}</span>`;
  }
}

// 中文 → 當地語言
async function translateZh() {
  const text = $('zhText').value.trim();
  if (!text) return;
  const res = $('zhResult');
  res.hidden = false;
  $('zhActions').hidden = true;
  res.textContent = '翻譯中…';
  try {
    res.textContent = await mt(text, 'zh-TW', LANGS[$('zhLang').value].mt);
    $('zhActions').hidden = false;
  } catch (e) {
    res.innerHTML = `<span class="error">翻譯失敗：${esc(e.message)}</span>`;
  }
}

function initOcr() {
  $('ocrFile').onchange = (e) => { const f = e.target.files[0]; if (f) runOcr(f); e.target.value = ''; };
  $('ocrTranslate').onclick = translate;
  $('zhTranslate').onclick = translateZh;
  $('zhCopy').onclick = async () => {
    try { await navigator.clipboard.writeText($('zhResult').textContent); $('zhCopy').textContent = '✅ 已複製'; }
    catch { $('zhCopy').textContent = '複製失敗，請長按文字'; }
    setTimeout(() => ($('zhCopy').textContent = '📋 複製'), 1500);
  };
  $('zhSpeak').onclick = () => {
    if (!window.speechSynthesis) return alert('這個瀏覽器不支援朗讀');
    const u = new SpeechSynthesisUtterance($('zhResult').textContent);
    u.lang = LANGS[$('zhLang').value].mt;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  };
  $('zhLang').onchange = () => { $('zhResult').hidden = true; $('zhActions').hidden = true; };
}

// ───────────── 附近：廁所／藥局（OpenStreetMap Overpass）─────────────
const WC_CATS = {
  toilets: { name: '🚻 廁所', q: 'nwr["amenity"="toilets"]' },
  konbini: { name: '🏪 便利商店', q: 'nwr["shop"="convenience"]' },
  rx: { name: '💊 藥局', q: ['nwr["amenity"="pharmacy"]', 'nwr["shop"="chemist"]'] },
  eat: { name: '🍽️ 餐廳', q: 'nwr["amenity"="restaurant"]' },
  station: { name: '🚉 車站', q: 'nwr["railway"="station"]' },
  food: { name: '🍔 連鎖速食/咖啡', q: 'nwr["amenity"~"^(fast_food|cafe)$"]["brand"]' },
  mall: { name: '🛍️ 百貨商場', q: 'nwr["shop"~"^(mall|department_store)$"]' },
};
let wcOn = new Set();
const CUISINE = {
  chinese: '中式', japanese: '日式', korean: '韓式', taiwanese: '台式', thai: '泰式', vietnamese: '越式', indian: '印度',
  italian: '義式', french: '法式', spanish: '西式', german: '德式', american: '美式', mexican: '墨西哥', greek: '希臘',
  pizza: '披薩', burger: '漢堡', sushi: '壽司', ramen: '拉麵', noodle: '麵食', udon: '烏龍麵', soba: '蕎麥麵',
  dumplings: '餃子', hot_pot: '火鍋', barbecue: '燒烤', yakiniku: '燒肉', steak_house: '牛排', seafood: '海鮮',
  chicken: '雞肉', curry: '咖哩', vegetarian: '素食', vegan: '純素', regional: '在地料理', asian: '亞洲', breakfast: '早餐',
  coffee_shop: '咖啡', tea: '茶飲', bubble_tea: '手搖飲', dessert: '甜點', ice_cream: '冰品', sandwich: '三明治', kebab: '沙威瑪',
};
// 「急！直接用地圖 App 搜」跟著選項走：搜最後點選的類別；都沒選就搜廁所
const MAP_KW = {
  toilets: { label: '廁所', kakao: '화장실', amap: '厕所', JP: 'トイレ', TW: '廁所', def: 'public toilet' },
  konbini: { label: '便利商店', kakao: '편의점', amap: '便利店', JP: 'コンビニ', TW: '便利商店', def: 'convenience store' },
  rx: { label: '藥局', kakao: '약국', amap: '药店', JP: 'ドラッグストア', TW: '藥局', def: 'pharmacy' },
  eat: { label: '餐廳', kakao: '음식점', amap: '餐厅', JP: 'レストラン', TW: '餐廳', def: 'restaurant' },
  station: { label: '車站', kakao: '지하철역', amap: '地铁站', JP: '駅', TW: '車站', def: 'train station' },
  food: { label: '速食／咖啡', kakao: '패스트푸드', amap: '快餐', JP: 'ファストフード', TW: '速食店', def: 'fast food' },
  mall: { label: '百貨商場', kakao: '백화점', amap: '商场', JP: 'デパート', TW: '百貨公司', def: 'shopping mall' },
};
// Set 會記住加入順序，最後一個就是最後點選的
const mapKind = () => [...wcOn].pop() || 'toilets';

function renderWcCats() {
  // 不預先勾選，讓使用者自己選（換國家時保留已選的）
  $('wcCats').innerHTML = Object.entries(WC_CATS).map(([k, v]) => `<button class="chip ${wcOn.has(k) ? 'on' : ''}" data-k="${k}">${v.name}</button>`).join('');
  $('wcCats').querySelectorAll('button').forEach((b) => (b.onclick = () => {
    const k = b.dataset.k;
    wcOn.has(k) ? wcOn.delete(k) : wcOn.add(k);
    b.classList.toggle('on', wcOn.has(k));
    updateWcNote();
  }));
  updateWcNote();
}

function updateWcNote() {
  const notes = {
    JP: '日本便利商店多數可借廁所（先打聲招呼），車站廁所免費。',
    KR: '韓國地鐵站幾乎都有免費廁所，是最穩的選擇。',
    US: '美國公廁少，連鎖速食、咖啡店、百貨最常見；部分要消費或跟店員拿密碼。',
    CN: '景區、地鐵站多有公廁；記得自備衛生紙。',
    TW: '便利商店多數可借廁所，捷運站、火車站、公園廁所免費。',
  };
  const rxNotes = {
    JP: '藥妝店（ドラッグストア）可買成藥；要拿處方藥找「調剤薬局」。',
    KR: '藥局（약국）認綠色招牌，成藥要跟藥師買；便利商店也有少量常備藥。',
    US: 'CVS、Walgreens 等可買成藥；處方藥需要美國醫師處方。',
    CN: '藥店（药店／药房）很多，招牌常見綠色十字。',
    TW: '社區藥局可買成藥；藥妝店（屈臣氏、康是美）有常備藥，處方藥要到健保特約藥局。',
  };
  const parts = [];
  if (!wcOn.size || [...wcOn].some((k) => k !== 'rx' && k !== 'eat')) parts.push(notes[state.country.id] || '歐洲公廁常要收費（約 0.5–1 歐元），備零錢；車站、百貨、速食店是常見選擇。');
  if (wcOn.has('rx')) parts.push(rxNotes[state.country.id] || '歐洲藥局認綠色十字招牌，成藥多半也要跟藥師買；週日常只剩值班藥局營業。');
  if (state.country.note) parts.push(state.country.note);
  $('wcNote').textContent = parts.join(' ');
  $('wcMap').textContent = `🗺️ 急！直接用地圖 App 搜${MAP_KW[mapKind()].label}`;
  if (state.loc) $('wcMap').href = wcMapSearch();
}

// 免費公益伺服器：主站滿載時等幾秒重試，再不行換鏡像站
const OVERPASS = [
  'https://overpass-api.de/api/interpreter', 'https://overpass-api.de/api/interpreter', 'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter',
];
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

// 保底：直接開地圖 App 搜「廁所／藥局」（不靠 OpenStreetMap）
function wcMapSearch() {
  const { lat, lon } = state.loc;
  const p = state.country.maps;
  const k = MAP_KW[mapKind()];
  if (p === 'kakao') return 'https://map.kakao.com/link/search/' + encodeURIComponent(k.kakao);
  if (p === 'amap') return `https://uri.amap.com/search?keyword=${encodeURIComponent(k.amap)}&center=${lon},${lat}&coordinate=wgs84&callnative=1`;
  const kw = k[state.country.id] || k.def;
  return `https://www.google.com/maps/search/${encodeURIComponent(kw)}/@${lat},${lon},16z`;
}

async function searchWc() {
  const cats = [...wcOn].map((k) => WC_CATS[k]);
  if (!cats.length) return alert('至少選一個類別');
  const list = $('wcList');
  if (!state.loc.gps) list.innerHTML = '<div class="item muted">提醒：目前是用城市中心找。要找身邊的，請先按上方 📍 用目前位置。</div>';
  else list.innerHTML = '';
  list.insertAdjacentHTML('beforeend', '<div class="item muted" id="wcLoading">搜尋中…</div>');
  const r = +$('wcRadius').value;
  const { lat, lon } = state.loc;
  const q = `[out:json][timeout:25];(${cats.flatMap((c) => [].concat(c.q)).map((s) => `${s}(around:${r},${lat},${lon});`).join('')});out center 300;`;
  let data = null, err = null;
  for (const [i, ep] of OVERPASS.entries()) {
    if (i) {
      $('wcLoading').textContent = `資料伺服器忙碌，自動重試（${i + 1}/${OVERPASS.length}）…`;
      if (ep === OVERPASS[i - 1]) await sleep(2500 * i);
    }
    try {
      data = await getJSON(ep, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }, 20000);
      if (!Array.isArray(data.elements)) throw new Error(data.remark || '回應格式不對');
      break;
    } catch (e) { err = e; data = null; }
  }
  $('wcLoading')?.remove();
  if (!data) {
    list.insertAdjacentHTML('beforeend', `<div class="item"><div class="error">搜尋失敗：${esc(err?.message)}。免費資料伺服器偶爾滿載，可以過一下再按一次。</div>` +
      `<div class="actions"><a class="btn sm primary" href="${wcMapSearch()}" target="_blank" rel="noopener">🗺️ 改用${mapName()}直接搜${MAP_KW[mapKind()].label}</a></div></div>`);
    return;
  }

  const items = data.elements.map((el) => {
    const t = el.tags || {};
    const p = { lat: el.lat ?? el.center?.lat, lon: el.lon ?? el.center?.lon };
    let kind = 'toilets';
    if (t.amenity === 'pharmacy' || t.shop === 'chemist') kind = 'rx';
    else if (t.amenity === 'restaurant') kind = 'eat';
    else if (t.amenity === 'toilets') kind = 'toilets';
    else if (t.shop === 'convenience') kind = 'konbini';
    else if (t.railway === 'station') kind = 'station';
    else if (t.shop === 'mall' || t.shop === 'department_store') kind = 'mall';
    else kind = 'food';
    return { ...p, t, kind, d: distM(state.loc, p) };
  }).filter((x) => x.lat != null).sort((a, b) => a.d - b.d).slice(0, 40);

  if (!items.length) { list.insertAdjacentHTML('beforeend', `<div class="item muted">範圍內找不到。試試加大範圍或多勾幾個類別。</div>`); return; }

  list.insertAdjacentHTML('beforeend', items.map((x) => {
    const t = x.t;
    const cat = WC_CATS[x.kind];
    const name = t['name:zh'] || t.name || t.brand || (x.kind === 'toilets' ? '公共廁所' : cat.name.replace(/^\S+\s/, ''));
    const tags = [];
    tags.push(`<span class="tag">${x.kind === 'rx' && t.shop === 'chemist' ? '🧴 藥妝店' : cat.name}</span>`);
    if (x.kind === 'rx') {
      if (t.dispensing === 'yes') tags.push('<span class="tag good">可調劑處方</span>');
    } else if (x.kind === 'eat') {
      if (t.cuisine) tags.push(`<span class="tag">${esc(t.cuisine.split(';').map((c) => CUISINE[c.trim()] || c.trim()).join('、'))}</span>`);
    } else if (x.kind === 'toilets') {
      if (t.fee === 'no') tags.push('<span class="tag good">免費</span>');
      if (t.fee === 'yes') tags.push(`<span class="tag warn">收費${t.charge ? ' ' + esc(t.charge) : ''}</span>`);
      if (t.access === 'customers') tags.push('<span class="tag warn">限顧客</span>');
    } else if (t.toilets === 'yes') tags.push('<span class="tag good">有廁所</span>');
    else if (t.toilets === 'no') tags.push('<span class="tag warn">標示無廁所</span>');
    else tags.push('<span class="tag">可能可借用</span>');
    if (t.wheelchair === 'yes' || t['toilets:wheelchair'] === 'yes') tags.push('<span class="tag">♿ 無障礙</span>');
    if (t.changing_table === 'yes') tags.push('<span class="tag">👶 尿布台</span>');
    if (t.opening_hours) tags.push(`<span class="tag">🕒 ${esc(t.opening_hours)}</span>`);
    return `<div class="item"><div class="item-head"><span class="item-title">${esc(name)}</span>` +
      `<span class="dist">${fmtDist(x.d)}・走 ${walkMin(x.d)} 分</span></div>` +
      `<div class="tags">${tags.join('')}</div>` +
      `<div class="actions"><a class="btn sm" href="${mapLink(x.lat, x.lon, name)}" target="_blank" rel="noopener">🧭 用${mapName()}導航</a></div></div>`;
  }).join('') + '<div class="muted small" style="text-align:center">資料來源：© OpenStreetMap 貢獻者（志工維護，可能有缺漏）</div>');
}

// ───────────── 歷史導覽（維基百科 geosearch）─────────────
async function searchGuide() {
  const list = $('gdList');
  const lang = $('gdLang').value;
  list.innerHTML = '<div class="item muted">搜尋附近景點…</div>';
  const { lat, lon } = state.loc;
  const url = `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&origin=*` +
    `&generator=geosearch&ggscoord=${lat}|${lon}&ggsradius=${$('gdRadius').value}&ggslimit=20` +
    '&prop=extracts|coordinates|pageimages|description&exintro=1&explaintext=1&exlimit=20' +
    '&piprop=thumbnail&pithumbsize=160' + (lang === 'zh' ? '&variant=zh-tw' : '');
  try {
    const d = await getJSON(url);
    const pages = Object.values(d.query?.pages || {})
      .filter((p) => p.coordinates && p.extract)
      .map((p) => ({ ...p, d: distM(state.loc, { lat: p.coordinates[0].lat, lon: p.coordinates[0].lon }) }))
      .sort((a, b) => a.d - b.d);
    if (!pages.length) {
      list.innerHTML = `<div class="item muted">範圍內沒有找到有介紹的景點。${lang === 'zh' ? '試試切到「英文維基」或加大範圍。' : '試試加大範圍。'}</div>`;
      return;
    }
    list.innerHTML = pages.map((p, i) => {
      const full = p.extract.trim();
      const summary = firstSentences(full, lang);
      const pLat = p.coordinates[0].lat, pLon = p.coordinates[0].lon;
      return `<div class="item"><div class="gd">` +
        (p.thumbnail ? `<img src="${esc(p.thumbnail.source)}" alt="" loading="lazy">` : '') +
        `<div class="body"><div class="item-head"><span class="item-title">${esc(p.title)}</span><span class="dist">${fmtDist(p.d)}</span></div>` +
        (p.description && lang === 'en' ? `<div class="muted small">${esc(p.description)}</div>` : '') +
        `<div class="summary">${esc(summary)}</div></div></div>` +
        `<div class="full" id="gdFull${i}" hidden>${esc(full)}</div>` +
        `<div class="actions">` +
        `<button class="btn sm" data-more="${i}">📖 繼續閱讀</button>` +
        `<button class="btn sm" data-say="${i}">🔊 朗讀</button>` +
        `<a class="btn sm" href="https://${lang}.wikipedia.org/wiki/${encodeURIComponent(p.title)}" target="_blank" rel="noopener">維基全文 ↗</a>` +
        `<a class="btn sm" href="${mapLink(pLat, pLon, p.title)}" target="_blank" rel="noopener">🧭 怎麼去</a>` +
        `</div></div>`;
    }).join('') + `<div class="muted small" style="text-align:center">資料來源：維基百科（CC BY-SA）</div>`;

    list.querySelectorAll('[data-more]').forEach((b) => (b.onclick = () => {
      const el = $('gdFull' + b.dataset.more);
      el.hidden = !el.hidden;
      el.previousElementSibling.querySelector('.summary').hidden = !el.hidden;
      b.textContent = el.hidden ? '📖 繼續閱讀' : '收起';
    }));
    list.querySelectorAll('[data-say]').forEach((b) => (b.onclick = () => {
      const i = +b.dataset.say;
      const el = $('gdFull' + i);
      speak(el.hidden ? firstSentences(pages[i].extract, lang) : pages[i].extract, lang);
    }));
  } catch (e) {
    list.innerHTML = `<div class="item error">導覽載入失敗：${esc(e.message)}${state.country.id === 'CN' ? '（中國當地網路連不到維基百科）' : ''}</div>`;
  }
}

// 概述：取前 1–2 句，約 90 字內
function firstSentences(text, lang) {
  const re = lang === 'zh' ? /[^。！？]+[。！？]?/g : /[^.!?]+[.!?]?(\s|$)/g;
  // 概述拿掉括號裡的外文、拼音、發音，比較好讀（全文保留）
  const clean = text.replace(/\s*\n+\s*/g, ' ').replace(/（[^（）]*）|\s?\([^()]*\)/g, '').replace(/\s{2,}/g, ' ');
  const s = clean.match(re) || [clean];
  let out = s[0];
  if (out.length < 40 && s[1]) out += s[1];
  if (out.length > 140) out = out.slice(0, 130) + '…';
  return out.trim();
}

function speak(text, lang) {
  if (!('speechSynthesis' in window)) return alert('這台裝置不支援朗讀');
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang === 'zh' ? 'zh-TW' : 'en-US';
  speechSynthesis.speak(u);
}

// ───────────── 啟動 ─────────────
function init() {
  initTabs();
  initOcr();
  $('wxPill').onclick = toggleWeather;
  $('fxForeign').oninput = () => convert('f');
  $('fxTwd').oninput = () => convert('t');
  $('wcSearch').onclick = searchWc;
  $('gdSearch').onclick = searchGuide;
  initCountry();
  initHome();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
init();
