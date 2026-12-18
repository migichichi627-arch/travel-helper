'use strict';
// 比價、建議出發時間、行前檢核清單（接在 app.js 後面載入，共用 $、esc、store、state、fxData 等）

// ═════════════ 比價 ═════════════
let priceOcrText = '';
let pricePhoto = null; // 最後拍的商品照片，用來以圖搜尋

// 從照片文字找出可能的價格；有貨幣符號、「税込」等字樣的優先
function priceCandidates(text) {
  const re = /(US\$|NT\$|[¥￥$€£₩])?\s?(\d[\d.,]*\d|\d)\s?(円|元|원|€|kr|zł|zl|Kč|Ft|lei|CHF|ドル)?/g;
  const out = new Map();
  for (const m of text.matchAll(re)) {
    const raw = m[2];
    const v = parseNum(raw);
    if (!(v > 0) || raw.replace(/\D/g, '').length > 7) continue;
    if (/^(19|20)\d\d$/.test(raw)) continue; // 像年份
    let score = (m[1] || m[3]) ? 2 : 0;
    const around = text.slice(Math.max(0, m.index - 10), m.index + m[0].length + 12);
    if (/税込|稅込|含税|含稅|tax\s*incl|inkl|TTC|IVA incl/i.test(around)) score += 3;
    if (/税抜|税別|本体/.test(around)) score -= 1;
    if (!out.has(v) || out.get(v) < score) out.set(v, score);
  }
  return [...out].sort((a, b) => b[1] - a[1] || b[0] - a[0]).slice(0, 6).map((x) => x[0]);
}

// 「1,280」「12,99」「1.299,00」都能讀
function parseNum(raw) {
  const lastC = raw.lastIndexOf(','), lastD = raw.lastIndexOf('.');
  const last = Math.max(lastC, lastD);
  if (last < 0) return parseFloat(raw);
  const tail = raw.length - last - 1;
  // 最後一個分隔符號後面不是 3 位數，或逗號點號都有 → 它是小數點
  if (tail !== 3 || (lastC >= 0 && lastD >= 0)) return parseFloat(raw.slice(0, last).replace(/[.,]/g, '') + '.' + raw.slice(last + 1));
  return parseFloat(raw.replace(/[.,]/g, ''));
}

async function priceOcr(file) {
  const status = $('prStatus');
  $('prPreview').src = URL.createObjectURL(file);
  $('prPreview').hidden = false;
  try {
    const lang = state.country.langs[0];
    const { text } = await ocrImage(file, lang, status);
    priceOcrText = text;
    $('prOcrText').textContent = text || '（沒有辨識到文字）';
    $('prOcrWrap').hidden = !text;
    const cands = priceCandidates(text);
    $('prCands').innerHTML = cands.map((v) => `<button class="chip" data-v="${v}">${v.toLocaleString()} ${state.country.cur}</button>`).join('');
    $('prCands').querySelectorAll('button').forEach((b) => (b.onclick = () => {
      $('prLocal').value = b.dataset.v;
      $('prCands').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
      calcPrice();
    }));
    if (cands.length) {
      $('prLocal').value = cands[0];
      $('prCands').firstElementChild.classList.add('on');
      status.textContent = '抓到的價格在下面，不對就點其他數字或自己改。品名請自己確認或改成中文，方便查台灣價。';
    } else status.textContent = '沒抓到價格，請手動輸入。';
    if (!$('prName').value && text) $('prName').value = text.split('\n').map((s) => s.trim()).find((s) => s.length >= 2 && !/^[\d\s.,¥￥$€円]+$/.test(s)) || '';
    calcPrice();
  } catch (e) {
    status.innerHTML = `<span class="error">辨識失敗：${esc(e.message || e)}</span>`;
  }
}

function renderShopLinks() {
  const q = encodeURIComponent($('prName').value.trim());
  const tw = [
    ['PChome', `https://24h.pchome.com.tw/search/?q=${q}`],
    ['momo', `https://www.momoshop.com.tw/search/searchShop.jsp?keyword=${q}`],
    ['蝦皮', `https://shopee.tw/search?keyword=${q}`],
    ['Google 購物', `https://www.google.com/search?tbm=shop&gl=tw&hl=zh-TW&q=${q}`],
  ];
  const local = LOCAL_SHOP[state.country.id] || [['Google 購物', `https://www.google.com/search?tbm=shop&q=`]];
  const a = ([n, u], full) => `<a class="btn sm" href="${full ? u : u + q}" target="_blank" rel="noopener">${esc(n)} ↗</a>`;
  $('prTwLinks').innerHTML = q ? tw.map((x) => a(x, true)).join('') : '<span class="muted small">先填品名才能查</span>';
  $('prLocalLinks').innerHTML = q ? local.map((x) => a(x, false)).join('') : '';
}

function calcPrice() {
  renderShopLinks();
  const cur = state.country.cur;
  $('prCur').textContent = cur;
  const local = parseFloat($('prLocal').value);
  const tw = parseFloat($('prTw').value);
  const box = $('prVerdict');
  let html = '';
  if (local > 0 && fxData) {
    const twd = local / fxData.rates[cur];
    html += `<div class="big-num">≈ NT$ ${Math.round(twd).toLocaleString()}</div>`;
    const ban = matchRules(`${$('prName').value}\n${priceOcrText}`).find((r) => r.level === 'ban');
    if (ban) html += `<div class="verdict bad">⛔ ${esc(ban.title)}——這個不能帶回台灣（詳見下方）</div>`;
    if (tw > 0) {
      // 百分比以「比較貴的那邊」為基準：省下的錢佔原本要付的比例
      const save = Math.abs(Math.round(tw - twd)).toLocaleString();
      if (twd <= tw * 0.85) html += `<div class="verdict good">✅ 划算：比台灣便宜 ${Math.round((1 - twd / tw) * 100)}%（約省 NT$${save}）${ban ? '，但只能在當地吃／用' : '，可以買'}</div>`;
      else if (twd < tw) html += `<div class="verdict mid">🟡 適中：只比台灣便宜 ${Math.round((1 - twd / tw) * 100)}%（約 NT$${save}），差不多，看要不要扛回去</div>`;
      else if (tw >= twd * 0.85) html += `<div class="verdict mid">🟡 適中：跟台灣差不多，台灣便宜 ${Math.round((1 - tw / twd) * 100)}%（約 NT$${save}），可以等回台再買</div>`;
      else html += `<div class="verdict bad">🔴 偏貴：台灣買便宜 ${Math.round((1 - tw / twd) * 100)}%（約省 NT$${save}），建議回台灣再買</div>`;
      html += '<div class="muted small">符合當地退稅條件的話，實際會再便宜一些；台灣價格以你查到的為準。</div>';
    } else {
      html += '<div class="muted small">要判斷貴不貴，請按下方「查台灣價」，把台灣售價填進來。</div>';
    }
    if (twd > DUTY_FREE_TWD) html += `<div class="verdict mid">💼 單價超過 NT$${DUTY_FREE_TWD.toLocaleString()}（自用行李免稅額），入境時要走紅線申報。</div>`;
  } else if (local > 0) html = '<span class="muted">匯率載入中…</span>';
  box.innerHTML = html;
  box.hidden = !html;
  renderCustoms();
}

function matchRules(text) {
  const t = text.toLowerCase();
  return CUSTOMS_RULES.filter((r) => r.kw.some((k) => {
    const kk = k.toLowerCase();
    if (/^[a-z\s\-.éèàâ]+$/.test(kk)) return new RegExp(`(^|[^a-z])${kk.replace(/[.\-]/g, '\\$&')}($|[^a-z])`).test(t);
    return t.includes(kk);
  }));
}

function renderCustoms() {
  const text = `${$('prName').value}\n${priceOcrText}`.trim();
  const box = $('prCustoms');
  if (!text) { box.innerHTML = '<span class="muted small">填品名或拍照後，會自動比對能不能帶回台灣。</span>'; return; }
  const hits = matchRules(text);
  const icon = { ban: '⛔', limit: '⚠️', note: 'ℹ️' };
  box.innerHTML = (hits.length
    ? hits.sort((a, b) => ['ban', 'limit', 'note'].indexOf(a.level) - ['ban', 'limit', 'note'].indexOf(b.level)).map((r) =>
      `<div class="rule ${r.level}"><b>${icon[r.level]} ${esc(r.title)}</b><div>${esc(r.detail)}</div>` +
      `<a class="small" href="${r.src.url}" target="_blank" rel="noopener">依據：${esc(r.src.name)} ↗</a></div>`).join('')
    : '<div class="rule ok"><b>✅ 沒有比對到限制品項</b><div>只比對品名與照片文字的關鍵字，不代表一定可以帶；食品要看成分有沒有肉。</div></div>') +
    '<div class="muted small">規定以官方最新公告為準（資料查證於 2026-12）。</div>';
}

function initPrice() {
  $('prFile').onchange = (e) => {
    const f = e.target.files[0];
    if (f) {
      pricePhoto = f;
      $('prPreview').src = URL.createObjectURL(f);
      $('prPreview').hidden = false;
      $('prImgWrap').hidden = false;
    }
    e.target.value = '';
  };
  // 以圖搜尋：用系統分享選單把照片交給 Google App（智慧鏡頭）
  $('prShare').onclick = async () => {
    if (!pricePhoto) return alert('請先選一張圖片。');
    const file = new File([pricePhoto], pricePhoto.name || 'photo.jpg', { type: pricePhoto.type || 'image/jpeg' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file] }); } catch (e) { /* 使用者取消 */ }
    } else {
      alert('這個瀏覽器不能直接分享圖片，請按下面的「Google 智慧鏡頭」再選這張圖。');
    }
  };
  ['prName', 'prLocal', 'prTw'].forEach((id) => ($(id).oninput = calcPrice));
  $('prOcrBtn').onclick = () => (pricePhoto ? priceOcr(pricePhoto) : alert('請先選一張圖片。'));
  $('prClear').onclick = () => {
    ['prName', 'prLocal', 'prTw'].forEach((id) => ($(id).value = ''));
    priceOcrText = '';
    $('prCands').innerHTML = ''; $('prStatus').textContent = '';
    $('prPreview').hidden = true; $('prOcrWrap').hidden = true;
    pricePhoto = null; $('prImgWrap').hidden = true;
    calcPrice();
  };
}

// ═════════════ 建議出發時間 ═════════════
const AIRPORTS = {
  TPE1: { name: '桃園機場 第一航廈', lat: 25.0797, lon: 121.2342, tw: true },
  TPE2: { name: '桃園機場 第二航廈', lat: 25.0773, lon: 121.2325, tw: true },
  TSA: { name: '台北松山機場', lat: 25.0694, lon: 121.5525, tw: true },
  RMQ: { name: '台中國際機場', lat: 24.2647, lon: 120.6206, tw: true },
  KHH: { name: '高雄國際機場', lat: 22.5771, lon: 120.3500, tw: true },
  OTHER: { name: '其他機場（自己輸入）' },
};

// 回程用：國外機場（rail：往機場的軌道交通提示）
const FOREIGN_AIRPORTS = {
  JP: { NRT: ['成田機場', 35.7720, 140.3929, '京成 Skyliner：上野→約 45 分；JR N\'EX：東京→約 60 分'],
    HND: ['羽田機場', 35.5494, 139.7798, '京急：品川→約 15 分；東京單軌電車：濱松町→約 15 分'],
    KIX: ['關西機場', 34.4320, 135.2304, '南海 Rapi:t：難波→約 40 分；JR Haruka：京都→約 80 分'],
    NGO: ['中部機場', 34.8584, 136.8054, '名鐵 μSKY：名古屋→約 30 分'],
    CTS: ['新千歲機場', 42.7752, 141.6923, 'JR 快速 Airport：札幌→約 40 分'],
    FUK: ['福岡機場', 33.5859, 130.4510, '地鐵空港線：博多→約 5 分'],
    OKA: ['那霸機場', 26.2060, 127.6466, '單軌電車 Yui Rail：縣廳前→約 15 分'] },
  KR: { ICN: ['仁川機場', 37.4602, 126.4407, 'AREX 直達車：首爾站→約 45 分'],
    GMP: ['金浦機場', 37.5583, 126.7906, 'AREX／地鐵 5、9 號線：首爾站→約 20 分'],
    PUS: ['金海機場', 35.1795, 128.9382, '釜山金海輕軌，或機場巴士'] },
  US: { LAX: ['洛杉磯機場', 33.9416, -118.4085, 'FlyAway 巴士：Union Station→約 50 分'],
    SFO: ['舊金山機場', 37.6213, -122.3790, 'BART：市區→約 30 分'],
    JFK: ['紐約 JFK 機場', 40.6413, -73.7781, 'AirTrain＋地鐵或 LIRR'],
    SEA: ['西雅圖機場', 47.4502, -122.3088, 'Link 輕軌：市區→約 40 分'] },
  CN: { PVG: ['上海浦東機場', 31.1443, 121.8083, '磁浮或地鐵 2 號線'],
    PEK: ['北京首都機場', 40.0799, 116.6031, '首都機場線：東直門→約 20 分'],
    CAN: ['廣州白雲機場', 23.3924, 113.2988, '地鐵 3 號線北延段'] },
  EU: { CDG: ['巴黎戴高樂機場', 49.0097, 2.5479, 'RER B：巴黎北站→約 35 分'],
    LHR: ['倫敦希斯洛機場', 51.4700, -0.4543, 'Heathrow Express：帕丁頓→約 15 分'],
    FRA: ['法蘭克福機場', 50.0379, 8.5622, 'S-Bahn S8/S9：中央車站→約 12 分'],
    AMS: ['阿姆斯特丹機場', 52.3105, 4.7683, '火車：中央車站→約 15 分'] },
};
const foreignAp = (code) => { for (const g of Object.values(FOREIGN_AIRPORTS)) if (g[code]) { const [name, lat, lon, rail] = g[code]; return { name, lat, lon, rail }; } };

const MODES = {
  go: [['car', '🚗 開車／計程車'], ['hsr', '🚄 台灣高鐵'], ['tra', '🚆 台鐵火車'], ['transit', '🚇 捷運／客運']],
  back: [['car', '🚕 計程車／開車'], ['transit', '🚆 電車／機場巴士']],
};
const MODE_ICON = { car: '🚗', hsr: '🚄', tra: '🚆', transit: '🚇' };

// 高鐵站（從南港起算的大約行車分鐘）
const HSR = [['南港', 25.0531, 121.6070, 0], ['台北', 25.0478, 121.5170, 8], ['板橋', 25.0138, 121.4637, 17], ['桃園', 25.0130, 121.2150, 33],
  ['新竹', 24.8080, 121.0403, 48], ['苗栗', 24.6056, 120.8254, 60], ['台中', 24.1121, 120.6157, 72], ['彰化', 23.8740, 120.5745, 84],
  ['雲林', 23.7365, 120.4163, 95], ['嘉義', 23.4594, 120.3233, 107], ['台南', 22.9248, 120.2857, 125], ['左營', 22.6873, 120.3077, 140]];
// 高鐵下車站 → 機場（含等車）
const HSR_EXIT = { TPE1: ['桃園', 25, '機場捷運'], TPE2: ['桃園', 25, '機場捷運'], TSA: ['台北', 20, '捷運／計程車'], RMQ: ['台中', 30, '計程車'], KHH: ['左營', 35, '高雄捷運紅線'] };
// 台鐵下車站 → 機場
const TRA_EXIT = {
  TPE1: [['台北', 25.0478, 121.5170, 45, '機場捷運直達車'], ['桃園', 24.9893, 121.3134, 45, '公車']],
  TPE2: [['台北', 25.0478, 121.5170, 45, '機場捷運直達車'], ['桃園', 24.9893, 121.3134, 45, '公車']],
  TSA: [['松山', 25.0492, 121.5781, 15, '計程車']],
  RMQ: [['沙鹿', 24.2338, 120.5660, 15, '計程車'], ['台中', 24.1372, 120.6869, 35, '計程車']],
  KHH: [['高雄', 22.6394, 120.3025, 30, '高雄捷運紅線']],
};
const km = (a, b) => distM(a, b) / 1000;
const accessMin = (d) => Math.max(8, Math.round(d * 1.4 / 30 * 60) + 5); // 到車站：約時速 30 公里＋5 分
let trip = store.get('trip', { flight: '', takeoff: '', airport: 'TPE1', other: '', origin: '', oLat: null, oLon: null, mode: 'car', travel: 60, early: 180, peak: false });
trip.dir = trip.dir || 'go';
trip.airportBack = trip.airportBack || 'NRT';
// 「記住航班和起飛時間」：預設打勾；沒勾的話下次打開會清空這兩格
let tripRemember = store.get('tripRemember', true);
if (!tripRemember) { trip.flight = ''; trip.takeoff = ''; trip.f_go = trip.f_back = null; }
const saveTripStore = () => store.set('trip', tripRemember ? trip : { ...trip, flight: '', takeoff: '', f_go: null, f_back: null });
let tripWx = null; // { rain, gust, at }

const hhmm = (d) => d.toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false });
const mdhm = (d) => `${d.getMonth() + 1}/${d.getDate()}（${'日一二三四五六'[d.getDay()]}）${hhmm(d)}`;
// 路程內部用分鐘存；顯示成「幾小時幾分」，不到一小時只顯示「幾分鐘」
function hm(min) {
  min = Math.round(min);
  const h = Math.floor(min / 60), mm = min % 60;
  return h ? (mm ? `${h} 小時 ${mm} 分` : `${h} 小時`) : `${mm} 分鐘`;
}
function setTravelInputs(min) {
  $('tpTravelH').value = Math.floor(min / 60) || '';
  $('tpTravelM').value = min % 60 || (min ? 0 : '');
}
function durText(ms) {
  const m = Math.round(Math.abs(ms) / 60000);
  const h = Math.floor(m / 60);
  return h ? `${h} 小時 ${m % 60} 分` : `${m} 分`;
}

const curAirport = () => (trip.dir === 'back' ? trip.airportBack : trip.airport);
function airportOf() {
  const code = curAirport();
  if (code !== 'OTHER') return AIRPORTS[code] || foreignAp(code) || AIRPORTS.TPE1;
  return { name: trip.other || '機場', lat: trip.aLat, lon: trip.aLon };
}

// 回傳建議出門時間與明細
function computeLeave() {
  if (!trip.takeoff) return null;
  const takeoff = new Date(trip.takeoff);
  if (isNaN(takeoff)) return null;
  const parts = [];
  const travel = +trip.travel || 0;
  let extra = 0;
  if (trip.peak) { extra += 30; parts.push('連假／旺季 +30 分'); }
  if (tripWx && tripWx.rain >= 50) { extra += 15; parts.push(`出門時段降雨機率 ${tripWx.rain}% +15 分`); }
  let leave = new Date(takeoff - (trip.early + travel + extra) * 60000);
  // 開車遇上下班尖峰（平日 7:00–9:30、17:00–19:30）再加 20 分
  const inPeak = (d) => { const day = d.getDay(), t = d.getHours() * 60 + d.getMinutes(); return day > 0 && day < 6 && ((t >= 420 && t <= 570) || (t >= 1020 && t <= 1170)); };
  if (trip.mode === 'car' && inPeak(leave)) { extra += 20; parts.push('上下班尖峰 +20 分'); leave = new Date(leave - 20 * 60000); }
  const arrive = new Date(takeoff - trip.early * 60000);
  return { takeoff, leave, arrive, travel, extra, parts };
}

function saveTrip() {
  trip.flight = $('tpFlight').value.trim().toUpperCase().replace(/\s+/g, '');
  $('tpFlight').value = trip.flight;
  trip.takeoff = $('tpTime').value;
  if (trip.dir === 'back') trip.airportBack = $('tpAirport').value; else trip.airport = $('tpAirport').value;
  if (trip.other !== $('tpOther').value.trim()) { trip.other = $('tpOther').value.trim(); trip.aLat = trip.aLon = null; }
  trip.mode = $('tpMode').value;
  trip.travel = Math.round((+$('tpTravelH').value || 0) * 60 + (+$('tpTravelM').value || 0));
  trip.early = +$('tpEarly').value;
  trip.peak = $('tpPeak').checked;
  if (trip.origin !== $('tpOrigin').value.trim()) { trip.origin = $('tpOrigin').value.trim(); if (trip.origin !== '目前位置') { trip.oLat = trip.oLon = null; } }
  saveTripStore();
  $('tpOther').hidden = curAirport() !== 'OTHER';
  renderTrip();
  renderBanner();
}

function loadTripForm() {
  const back = trip.dir === 'back';
  document.querySelectorAll('#tpDir button').forEach((x) => x.classList.toggle('on', x.dataset.dir === trip.dir));
  $('tpAirportLbl').textContent = back ? '回程起飛機場' : '出發機場';
  if (back) {
    // 目前國家的機場排前面
    const cid = state.country.sch ? 'EU' : state.country.id;
    const groups = [cid, ...Object.keys(FOREIGN_AIRPORTS).filter((g) => g !== cid)].filter((g) => FOREIGN_AIRPORTS[g]);
    $('tpAirport').innerHTML = groups.map((g) => Object.entries(FOREIGN_AIRPORTS[g]).map(([k, v]) => `<option value="${k}">${v[0]}</option>`).join('')).join('<option disabled>──────</option>') +
      `<option disabled>──────</option><option value="OTHER">${AIRPORTS.OTHER.name}</option>`;
  } else {
    $('tpAirport').innerHTML = Object.entries(AIRPORTS).map(([k, v]) => `<option value="${k}">${v.name}</option>`).join('');
  }
  $('tpMode').innerHTML = MODES[trip.dir].map(([k, n]) => `<option value="${k}">${n}</option>`).join('');
  if (!MODES[trip.dir].some(([k]) => k === trip.mode)) trip.mode = back ? 'transit' : 'car';
  $('tpFlight').value = trip.flight;
  $('tpTime').value = trip.takeoff;
  $('tpAirport').value = curAirport();
  $('tpOther').value = trip.other;
  $('tpOther').hidden = curAirport() !== 'OTHER';
  $('tpOrigin').value = trip.origin;
  $('tpMode').value = trip.mode;
  setTravelInputs(trip.travel);
  $('tpEarly').value = trip.early;
  $('tpPeak').checked = trip.peak;
  $('tpRemember').checked = tripRemember;
}

// 地址轉座標（OpenStreetMap Nominatim）；完整門牌查不到就退回查路名
// cc：限定國家（例如 'tw'），避免同名地點被找到國外去
async function geocode(q, cc = '') {
  const tries = [q, q.replace(/\d+號.*$/, ''), q.replace(/[一二三四五六七八九十\d]+段.*$/, '')].filter((x, i, a) => x && a.indexOf(x) === i);
  for (const t of tries) {
    const d = await getJSON(`https://nominatim.openstreetmap.org/search?format=json&limit=1&accept-language=zh-TW${cc ? '&countrycodes=' + cc : ''}&q=${encodeURIComponent(t)}`);
    if (d[0]) return { lat: +d[0].lat, lon: +d[0].lon, approx: t !== q, name: d[0].display_name };
  }
  throw new Error(`找不到「${q}」，請改寫成路名或地標`);
}

async function estimateTravel() {
  saveTrip();
  const msg = $('tpEstMsg');
  $('tpOpts').innerHTML = '';
  try {
    msg.textContent = '估算中…';
    const ap = airportOf();
    const back = trip.dir === 'back';
    let from = trip.origin === '目前位置' ? '目前位置' : '';
    // 除了 📍 目前位置，每次都重新查地址（避免沿用之前查錯的座標）
    if (trip.origin !== '目前位置' || trip.oLat == null) {
      if (!trip.origin) throw new Error(back ? '請按 📍 用目前位置，或輸入飯店地址' : '請先填出發地點或按 📍');
      const g = await geocode(trip.origin, ap.tw ? 'tw' : '');
      trip.oLat = g.lat; trip.oLon = g.lon;
      from = g.name.split(',').slice(0, 3).join(',');
    }
    if (ap.lat == null) {
      if (!trip.other) throw new Error('請輸入機場名稱');
      const g = await geocode(trip.other);
      trip.aLat = ap.lat = g.lat; trip.aLon = ap.lon = g.lon;
    }
    const o = { lat: trip.oLat, lon: trip.oLon };
    const straight = km(o, ap);
    if (straight > (ap.tw ? 450 : 300)) {
      if (trip.origin !== '目前位置') { trip.oLat = trip.oLon = null; }
      saveTripStore();
      throw new Error(`出發地點離機場 ${straight.toFixed(0)} 公里，好像找錯位置了${from ? `（找到：${from}）` : ''}，請寫完整一點或按 📍`);
    }
    const opts = [];
    // 開車／計程車（OSRM）
    try {
      const r = await getJSON(`https://router.project-osrm.org/route/v1/driving/${o.lon},${o.lat};${ap.lon},${ap.lat}?overview=false`);
      const d = r.routes[0].distance / 1000;
      if (r.code === 'Ok' && d <= straight * 3 + 30) {
        const t = Math.round(r.routes[0].duration / 60 * 1.15 + 5);
        opts.push({ mode: 'car', name: back ? '🚕 計程車／開車' : '🚗 開車／計程車', min: t, note: `約 ${d.toFixed(0)} 公里，已加塞車緩衝` });
      }
    } catch (e) { /* 開車路線查不到就略過 */ }
    const code = curAirport();
    if (!back && ap.tw) {
      // 高鐵：最近的高鐵站 → 機場附近的高鐵站 → 機場
      const ex = HSR_EXIT[code];
      if (ex) {
        const near = HSR.map((s) => ({ s, d: km(o, { lat: s[1], lon: s[2] }) })).sort((a, b) => a.d - b.d)[0];
        const out = HSR.find((s) => s[0] === ex[0]);
        const ride = Math.abs(near.s[3] - out[3]);
        if (near.d < 40 && ride >= 15) {
          const t = accessMin(near.d) + 12 + ride + ex[1];
          opts.push({ mode: 'hsr', name: '🚄 台灣高鐵', min: t, note: `${near.s[0]}站上車→${ex[0]}站下車，轉${ex[2]}（含到車站、等車）` });
        }
      }
      // 台鐵：選總時間最短的下車站
      const best = (TRA_EXIT[code] || []).map(([n, lat, lon, eg, how]) => {
        const d = km(o, { lat, lon });
        const ride = d < 3 ? 0 : Math.round(d * 1.15 / 65 * 60) + 15; // 自強號約時速 65 公里＋等車
        return { n, how, t: (d < 3 ? accessMin(d) : 15) + ride + eg };
      }).sort((a, b) => a.t - b.t)[0];
      if (best && straight > 15) opts.push({ mode: 'tra', name: '🚆 台鐵火車', min: best.t, note: `坐到${best.n}站，轉${best.how}（含到車站、等車，班次少的地方會更久）` });
      // 捷運／客運
      if (straight <= 80) {
        const t = Math.round(15 + straight * 1.35 / (straight > 30 ? 45 : 25) * 60);
        opts.push({ mode: 'transit', name: '🚇 捷運／客運', min: t, note: '粗估，實際看轉乘次數' });
      }
    } else {
      // 國外：電車／機場巴士（粗估）
      // 有機場快線的用較快的速度估
      const v = ap.rail ? (straight > 25 ? 70 : 40) : (straight > 25 ? 50 : 30);
      const t = Math.round(15 + straight * 1.2 / v * 60 + 10);
      opts.push({ mode: 'transit', name: '🚆 電車／機場巴士', min: t, note: (ap.rail ? ap.rail + '。' : '') + '粗估，含走路和等車' });
    }
    if (!opts.length) throw new Error('估算不到路線，請直接填路程時間');
    // 推薦：比最快的多不到 20 分鐘的大眾運輸優先（比較省錢），否則選最快
    const fastest = Math.min(...opts.map((x) => x.min));
    const rec = opts.filter((x) => x.mode !== 'car' && x.min <= fastest + 20).sort((a, b) => a.min - b.min)[0] || opts.find((x) => x.min === fastest);
    const pick = (x) => {
      trip.mode = x.mode; trip.travel = x.min;
      $('tpMode').value = x.mode; setTravelInputs(x.min);
      saveTripStore(); renderTrip(); renderBanner(); checkTripWeather();
      $('tpOpts').querySelectorAll('.opt').forEach((b) => b.classList.toggle('on', b.dataset.m === x.mode));
    };
    $('tpOpts').innerHTML = `<div class="small muted">${from ? `從「${esc(from)}」出發，` : ''}點一個選項就會用它算出門時間：</div>` +
      opts.sort((a, b) => a.min - b.min).map((x) => `<button class="opt" data-m="${x.mode}"><span class="opt-head"><b>${x.name}</b><b>${hm(x.min)}</b></span>` +
        `<span class="small muted">${esc(x.note)}</span>${x === rec ? '<span class="tag good">👍 建議</span>' : ''}${x.min === fastest && x !== rec ? '<span class="tag">⚡ 最快</span>' : ''}</button>`).join('');
    $('tpOpts').querySelectorAll('.opt').forEach((b) => (b.onclick = () => pick(opts.find((x) => x.mode === b.dataset.m))));
    pick(rec);
    msg.textContent = '時間是估算，出門前請按「🚦 看路況／路線」用 Google 地圖確認班次和路況。';
  } catch (e) {
    msg.innerHTML = `<span class="error">${esc(e.message)}</span>`;
  }
}

// 出門時段的天氣（下雨加時間、強風提醒查航班）
async function checkTripWeather() {
  const c = computeLeave();
  if (!c) return;
  const hoursAhead = (c.leave - Date.now()) / 3600000;
  if (hoursAhead < -2 || hoursAhead > 15 * 24) { tripWx = null; return; }
  const lat = trip.oLat ?? airportOf().lat, lon = trip.oLon ?? airportOf().lon;
  if (lat == null) return;
  try {
    const d = await getJSON(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=precipitation_probability,wind_gusts_10m&timezone=auto&forecast_days=16`);
    const target = c.leave.getTime();
    let best = 0, bestDiff = Infinity;
    d.hourly.time.forEach((t, i) => { const diff = Math.abs(new Date(t) - target); if (diff < bestDiff) { bestDiff = diff; best = i; } });
    // 用出門前後 2 小時內最大值
    const win = (arr) => Math.max(...arr.slice(Math.max(0, best - 1), best + 3).map((x) => x ?? 0));
    const old = JSON.stringify(tripWx);
    tripWx = { rain: win(d.hourly.precipitation_probability), gust: win(d.hourly.wind_gusts_10m) };
    if (JSON.stringify(tripWx) !== old) { renderTrip(); renderBanner(); }
  } catch { /* 天氣抓不到不影響計算 */ }
}

function renderTrip() {
  const box = $('tpResult');
  const c = computeLeave();
  if (!c) { box.innerHTML = '<span class="muted">填好起飛時間就會算出建議出門時間。</span>'; return; }
  const now = Date.now();
  const ap = airportOf();
  let status;
  if (now > c.takeoff) status = '<div class="verdict mid">這班已經起飛了，記得改成下一趟的航班。</div>';
  else if (now > c.leave) status = `<div class="verdict bad">⚠️ 已經超過建議出門時間 ${durText(now - c.leave)}，請立刻出發！</div>`;
  else if (c.leave - now < 3600000) status = `<div class="verdict mid">⏰ 還有 ${durText(c.leave - now)} 就要出門，開始準備！</div>`;
  else status = `<div class="muted">距離出門還有 ${durText(c.leave - now)}</div>`;

  const warns = [];
  if (tripWx && tripWx.gust >= 62) warns.push(`出門時段陣風可達 ${Math.round(tripWx.gust)} km/h（約 8 級以上），可能有颱風或強風，先查航班是否異動。`);
  if (tripWx && tripWx.rain >= 50) warns.push(`出門時段降雨機率 ${tripWx.rain}%，路上可能較塞，已多留 15 分。`);
  if (trip.mode === 'car' && c.parts.some((p) => p.includes('尖峰'))) warns.push('出門時間碰到上下班尖峰，已多留 20 分。');

  const o = trip.oLat != null ? `${trip.oLat},${trip.oLon}` : trip.origin;
  const dest = ap.lat != null ? `${ap.lat},${ap.lon}` : ap.name;
  const dir = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(o)}&destination=${encodeURIComponent(dest)}&travelmode=${trip.mode === 'car' ? 'driving' : 'transit'}`;
  const f = encodeURIComponent(trip.flight);

  box.innerHTML =
    `<div class="leave-time">建議 <b>${hhmm(c.leave)}</b> 出門</div>` +
    `<div class="muted small">${mdhm(c.leave)}</div>` + status +
    '<table class="breakdown">' +
    `<tr><td>✈️ 起飛</td><td>${mdhm(c.takeoff)}${trip.flight ? `（${esc(trip.flight)}）` : ''}</td></tr>` +
    `<tr><td>🛄 抵達機場</td><td>${hhmm(c.arrive)}（提早 ${trip.early / 60} 小時）</td></tr>` +
    `<tr><td>${MODE_ICON[trip.mode] || '🚇'} 路程</td><td>${hm(c.travel)}</td></tr>` +
    (c.parts.length ? `<tr><td>➕ 緩衝</td><td>${c.parts.map(esc).join('<br>')}</td></tr>` : '') +
    '</table>' +
    (warns.length ? `<div class="tip">${warns.map(esc).join('<br>')}</div>` : '') +
    '<div class="actions">' +
    `<a class="btn sm" href="${dir}" target="_blank" rel="noopener">🚦 看路況／路線</a>` +
    (trip.flight ? `<a class="btn sm" href="https://www.flightaware.com/live/flight/${f}" target="_blank" rel="noopener">✈️ 查航班狀態</a>` +
      `<a class="btn sm" href="https://www.google.com/search?q=${f}+flight+status" target="_blank" rel="noopener">🔎 Google 查航班</a>` : '') +
    (ap.tw ? '<a class="btn sm" href="https://1968.freeway.gov.tw/" target="_blank" rel="noopener">🛣️ 高速公路 1968</a>' : '') +
    '<button class="btn sm primary" id="tpIcs">📅 加到行事曆（會提醒）</button>' +
    '</div>' +
    '<div class="muted small">航班延誤時把起飛時間改成新時間即可重算；不過航空公司常建議仍依原時間報到，以免航班提前恢復。這個 APP 不會在背景推播，行事曆提醒是唯一會主動響的。</div>';
  $('tpIcs').onclick = () => downloadIcs(c, ap);
}

function downloadIcs(c, ap) {
  const fmt = (d) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}T${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}00`;
  const title = `出門去機場${trip.flight ? '（' + trip.flight + '）' : ''}`;
  const ics = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//travel-helper//zh-TW', 'BEGIN:VEVENT',
    `UID:${Date.now()}@travel-helper`, `DTSTAMP:${fmt(new Date())}`,
    `DTSTART:${fmt(c.leave)}`, `DTEND:${fmt(c.arrive)}`,
    `SUMMARY:${title}`, `LOCATION:${ap.name}`,
    `DESCRIPTION:起飛 ${hhmm(c.takeoff)}，${hhmm(c.arrive)} 前到機場。出門前看一下航班狀態與路況。`,
    'BEGIN:VALARM', 'TRIGGER:-PT60M', 'ACTION:DISPLAY', 'DESCRIPTION:1 小時後出門', 'END:VALARM',
    'BEGIN:VALARM', 'TRIGGER:-PT15M', 'ACTION:DISPLAY', 'DESCRIPTION:15 分鐘後出門', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
  a.download = '出門去機場.ics';
  a.click();
}

// 每個分頁上方的提醒條（起飛前 36 小時內出現）
function renderBanner() {
  const b = $('tripBanner');
  const c = computeLeave();
  const now = Date.now();
  if (!c || now > c.takeoff || c.takeoff - now > 36 * 3600000) { b.hidden = true; return; }
  b.hidden = false;
  b.className = 'banner' + (now > c.leave ? ' late' : c.leave - now < 3600000 ? ' soon' : '');
  b.textContent = now > c.leave
    ? `⚠️ ${trip.flight || '航班'}：已超過建議出門時間 ${durText(now - c.leave)}，快出發！`
    : `✈️ ${trip.flight || '航班'}：建議 ${hhmm(c.leave)} 出門・還有 ${durText(c.leave - now)}`;
}

function initTrip() {
  loadTripForm();
  ['tpFlight', 'tpTime', 'tpAirport', 'tpOther', 'tpOrigin', 'tpMode', 'tpTravelH', 'tpTravelM', 'tpEarly', 'tpPeak'].forEach((id) => ($(id).onchange = saveTrip));
  // 邊打邊存，不用等離開欄位（iPhone 直接關 App 也不會遺失）
  $('tpFlight').oninput = saveTrip;
  $('tpTime').oninput = saveTrip;
  $('tpRemember').onchange = () => { tripRemember = $('tpRemember').checked; store.set('tripRemember', tripRemember); saveTripStore(); };
  $('tpClearFlight').onclick = () => { $('tpFlight').value = ''; $('tpTime').value = ''; saveTrip(); };
  $('tpEst').onclick = estimateTravel;
  document.querySelectorAll('#tpDir button').forEach((x) => (x.onclick = () => {
    if (trip.dir === x.dataset.dir) return;
    // 去程、回程的航班和起飛時間分開記
    trip['f_' + trip.dir] = { flight: trip.flight, takeoff: trip.takeoff };
    trip.dir = x.dataset.dir;
    ({ flight: trip.flight = '', takeoff: trip.takeoff = '' } = trip['f_' + trip.dir] || {});
    trip.aLat = trip.aLon = null;
    $('tpOpts').innerHTML = ''; $('tpEstMsg').textContent = '';
    loadTripForm(); saveTrip();
  }));
  $('tpGps').onclick = () => {
    $('tpEstMsg').textContent = '定位中…';
    navigator.geolocation.getCurrentPosition((p) => {
      trip.oLat = p.coords.latitude; trip.oLon = p.coords.longitude; trip.origin = '目前位置';
      $('tpOrigin').value = '目前位置';
      saveTripStore();
      estimateTravel();
    }, (e) => ($('tpEstMsg').textContent = '定位失敗：' + (e.code === 1 ? '沒有開定位權限' : e.message)), { enableHighAccuracy: true, timeout: 15000 });
  };
  $('tripBanner').onclick = () => document.querySelector('[data-tab="trip"]').click();
  renderTrip();
  renderBanner();
  checkTripWeather();
  setInterval(() => { renderBanner(); if (state.tab === 'trip') renderTrip(); }, 60000);
}

// ═════════════ 行前檢核清單 ═════════════
let checks = store.get('checks', {});          // { id: true }
let customChecks = store.get('checksCustom', []); // [{ id, text }]

function checkItems() {
  const key = state.country.sch ? 'SCH' : state.country.id;
  return [...CHECK_BASE, ...(CHECK_COUNTRY[key] || []), ...customChecks.map((c) => [c.id, '我加的', c.text])];
}

function renderChecklist() {
  const items = checkItems();
  const done = items.filter(([id]) => checks[id]).length;
  const groups = {};
  for (const it of items) (groups[it[1]] ||= []).push(it);
  $('ckProgress').innerHTML = `<div class="progress"><div style="width:${items.length ? (done / items.length) * 100 : 0}%"></div></div>` +
    `<div class="small muted">${state.country.flag} ${esc(state.country.name)}：完成 ${done} / ${items.length}${done === items.length ? '　🎉 都準備好了！' : ''}</div>`;
  $('ckList').innerHTML = Object.entries(groups).map(([g, list]) =>
    `<div class="ck-group">${esc(g)}</div>` + list.map(([id, , text]) =>
      `<label class="ck ${checks[id] ? 'done' : ''}"><input type="checkbox" data-id="${esc(id)}" ${checks[id] ? 'checked' : ''}><span>${esc(text)}</span>` +
      (id.startsWith('c-') ? `<button class="ck-del" data-del="${esc(id)}" title="刪除">✕</button>` : '') + '</label>').join('')).join('');
  $('ckList').querySelectorAll('input').forEach((cb) => (cb.onchange = () => {
    checks[cb.dataset.id] = cb.checked;
    if (!cb.checked) delete checks[cb.dataset.id];
    store.set('checks', checks);
    renderChecklist();
  }));
  $('ckList').querySelectorAll('[data-del]').forEach((b) => (b.onclick = (e) => {
    e.preventDefault();
    customChecks = customChecks.filter((c) => c.id !== b.dataset.del);
    delete checks[b.dataset.del];
    store.set('checksCustom', customChecks); store.set('checks', checks);
    renderChecklist();
  }));
}

function initChecklist() {
  const add = () => {
    const text = $('ckNew').value.trim();
    if (!text) return;
    customChecks.push({ id: 'c-' + Date.now(), text });
    store.set('checksCustom', customChecks);
    $('ckNew').value = '';
    renderChecklist();
  };
  $('ckAdd').onclick = add;
  $('ckNew').onkeydown = (e) => { if (e.key === 'Enter') add(); };
  $('ckReset').onclick = () => {
    if (!confirm('清除所有勾選（自己加的項目會保留）？')) return;
    checks = {}; store.set('checks', checks); renderChecklist();
  };
  renderChecklist();
}


// ═════════════ 筆記（文字＋照片，存在手機的 IndexedDB）═════════════
const NOTE_CAT = { buy: '🛍️ 想買', tip: '⚠️ 注意事項', other: '📌 其他' };
let notes = [];
let ntDraft = { cat: 'buy', photos: [] }; // photos: Blob[]
let ntEditId = null;
let ntFilter = 'all';

function ntDb() {
  return new Promise((ok, bad) => {
    const r = indexedDB.open('travel-notes', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('notes', { keyPath: 'id' });
    r.onsuccess = () => ok(r.result);
    r.onerror = () => bad(r.error);
  });
}
async function ntTx(mode, fn) {
  const db = await ntDb();
  return new Promise((ok, bad) => {
    const t = db.transaction('notes', mode);
    const req = fn(t.objectStore('notes'));
    t.oncomplete = () => ok(req && req.result);
    t.onerror = () => bad(t.error);
  });
}
const ntAll = () => ntTx('readonly', (s) => s.getAll());
const ntPut = (n) => ntTx('readwrite', (s) => s.put(n));
const ntDel = (id) => ntTx('readwrite', (s) => s.delete(id));

// 照片縮到長邊 1280、JPEG，省空間
function shrinkImage(file) {
  return new Promise((ok) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, 1280 / Math.max(img.width, img.height));
      const cv = document.createElement('canvas');
      cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      URL.revokeObjectURL(url);
      cv.toBlob((b) => ok(b || file), 'image/jpeg', 0.8);
    };
    img.onerror = () => { URL.revokeObjectURL(url); ok(file); };
    img.src = url;
  });
}

function ntRenderDraft() {
  document.querySelectorAll('#ntCatPick .chip').forEach((b) => b.classList.toggle('on', b.dataset.c === ntDraft.cat));
  $('ntThumbs').innerHTML = ntDraft.photos.map((p, i) => `<div class="th"><img src="${URL.createObjectURL(p)}" alt=""><button class="x" data-i="${i}">✕</button></div>`).join('');
  $('ntThumbs').querySelectorAll('.x').forEach((b) => (b.onclick = () => { ntDraft.photos.splice(+b.dataset.i, 1); ntRenderDraft(); }));
  $('ntCancel').hidden = !ntEditId;
  $('ntSave').textContent = ntEditId ? '💾 更新' : '💾 儲存';
}

function ntResetDraft() {
  ntEditId = null;
  ntDraft = { cat: ntDraft.cat, photos: [] };
  $('ntText').value = '';
  ntRenderDraft();
}

function ntRenderList() {
  const list = notes.filter((n) => ntFilter === 'all' || n.cat === ntFilter).sort((a, b) => (a.done - b.done) || b.time - a.time);
  document.querySelectorAll('#ntFilter .chip').forEach((b) => b.classList.toggle('on', b.dataset.c === ntFilter));
  if (!list.length) { $('ntList').innerHTML = `<div class="card muted">${notes.length ? '這個分類還沒有筆記。' : '還沒有筆記，寫下想買的東西或注意事項吧！'}</div>`; return; }
  $('ntList').innerHTML = list.map((n) => `<div class="card note ${n.done ? 'done' : ''}" data-id="${n.id}">
    <div class="note-head"><span class="tag">${NOTE_CAT[n.cat]}</span><span class="muted small">${mdhm(new Date(n.time))}</span></div>
    ${n.text ? `<div class="note-text">${esc(n.text)}</div>` : ''}
    ${n.photos.length ? `<div class="note-photos">${n.photos.map((p, i) => `<img src="${URL.createObjectURL(p)}" data-i="${i}" alt="">`).join('')}</div>` : ''}
    <div class="actions">
      ${n.cat === 'buy' ? `<button class="btn sm" data-act="done">${n.done ? '↩️ 還沒買' : '✅ 買到了'}</button>` : `<button class="btn sm" data-act="done">${n.done ? '↩️ 取消完成' : '✅ 完成'}</button>`}
      <button class="btn sm" data-act="edit">✏️ 編輯</button>
      <button class="btn sm" data-act="del">🗑️ 刪除</button>
    </div></div>`).join('');
  $('ntList').querySelectorAll('.note').forEach((el) => {
    const n = notes.find((x) => x.id === el.dataset.id);
    el.querySelectorAll('.note-photos img').forEach((img) => (img.onclick = () => { $('ntViewer').querySelector('img').src = img.src; $('ntViewer').hidden = false; }));
    el.querySelector('[data-act="done"]').onclick = async () => { n.done = !n.done; await ntPut(n); ntRenderList(); };
    el.querySelector('[data-act="del"]').onclick = async () => {
      if (!confirm('確定刪除這則筆記？刪除後無法復原。')) return;
      await ntDel(n.id); notes = notes.filter((x) => x.id !== n.id); ntRenderList();
    };
    el.querySelector('[data-act="edit"]').onclick = () => {
      ntEditId = n.id;
      ntDraft = { cat: n.cat, photos: [...n.photos] };
      $('ntText').value = n.text;
      ntRenderDraft();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
  });
}

async function ntSave() {
  const text = $('ntText').value.trim();
  if (!text && !ntDraft.photos.length) return alert('寫點文字或附一張照片再儲存。');
  const old = notes.find((x) => x.id === ntEditId);
  const n = { id: ntEditId || String(Date.now()), cat: ntDraft.cat, text, photos: ntDraft.photos, done: old ? old.done : false, time: old ? old.time : Date.now() };
  try {
    await ntPut(n);
  } catch (e) {
    return alert('儲存失敗，可能是手機空間不夠：' + e.message);
  }
  notes = notes.filter((x) => x.id !== n.id).concat(n);
  ntResetDraft();
  ntRenderList();
}

async function initNotes() {
  document.querySelectorAll('#ntCatPick .chip').forEach((b) => (b.onclick = () => { ntDraft.cat = b.dataset.c; ntRenderDraft(); }));
  document.querySelectorAll('#ntFilter .chip').forEach((b) => (b.onclick = () => { ntFilter = b.dataset.c; ntRenderList(); }));
  $('ntFile').onchange = async (e) => {
    const files = [...e.target.files];
    e.target.value = '';
    for (const f of files) ntDraft.photos.push(await shrinkImage(f));
    ntRenderDraft();
  };
  $('ntSave').onclick = ntSave;
  $('ntCancel').onclick = ntResetDraft;
  $('ntViewer').onclick = () => ($('ntViewer').hidden = true);
  try { notes = (await ntAll()) || []; } catch (e) { notes = []; $('ntList').innerHTML = '<div class="card error">這個瀏覽器不能存筆記（可能開了無痕模式）。</div>'; return; }
  ntRenderDraft();
  ntRenderList();
}

// ═════════════ 接上 app.js ═════════════
window.onTabShow = (tab) => {
  if (tab === 'price') calcPrice();
  if (tab === 'trip') { renderTrip(); checkTripWeather(); }
};
window.onCountryChange = () => {
  if (!$('prVerdict')) return;
  calcPrice();
  renderChecklist();
};
window.onFxReady = () => calcPrice();

initPrice();
initTrip();
initChecklist();
initNotes();
calcPrice();
