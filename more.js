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
  OTHER: { name: '其他機場（回程等）' },
};
let trip = store.get('trip', { flight: '', takeoff: '', airport: 'TPE1', other: '', origin: '', oLat: null, oLon: null, mode: 'car', travel: 60, early: 180, peak: false });
// 「記住航班和起飛時間」：預設打勾；沒勾的話下次打開會清空這兩格
let tripRemember = store.get('tripRemember', true);
if (!tripRemember) { trip.flight = ''; trip.takeoff = ''; }
const saveTripStore = () => store.set('trip', tripRemember ? trip : { ...trip, flight: '', takeoff: '' });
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

function airportOf() {
  if (trip.airport !== 'OTHER') return AIRPORTS[trip.airport];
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
  trip.airport = $('tpAirport').value;
  trip.other = $('tpOther').value.trim();
  trip.mode = $('tpMode').value;
  trip.travel = Math.round((+$('tpTravelH').value || 0) * 60 + (+$('tpTravelM').value || 0));
  trip.early = +$('tpEarly').value;
  trip.peak = $('tpPeak').checked;
  if (trip.origin !== $('tpOrigin').value.trim()) { trip.origin = $('tpOrigin').value.trim(); if (trip.origin !== '目前位置') { trip.oLat = trip.oLon = null; } }
  saveTripStore();
  $('tpOther').hidden = trip.airport !== 'OTHER';
  renderTrip();
  renderBanner();
}

function loadTripForm() {
  $('tpAirport').innerHTML = Object.entries(AIRPORTS).map(([k, v]) => `<option value="${k}">${v.name}</option>`).join('');
  $('tpFlight').value = trip.flight;
  $('tpTime').value = trip.takeoff;
  $('tpAirport').value = trip.airport;
  $('tpOther').value = trip.other;
  $('tpOther').hidden = trip.airport !== 'OTHER';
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
  if (trip.mode !== 'car') {
    msg.innerHTML = '大眾運輸的時間請按「🚦 看路況／路線」用 Google 地圖查，再填進車程。';
    return;
  }
  try {
    msg.textContent = '估算中…';
    const ap = airportOf();
    let from = trip.origin === '目前位置' ? '目前位置' : '';
    // 除了 📍 目前位置，每次都重新查地址（避免沿用之前查錯的座標）
    if (trip.origin !== '目前位置' || trip.oLat == null) {
      if (!trip.origin) throw new Error('請先填出發地點或按 📍');
      const g = await geocode(trip.origin, ap.tw ? 'tw' : '');
      trip.oLat = g.lat; trip.oLon = g.lon;
      from = g.name.split(',').slice(0, 3).join(',');
      if (g.approx) msg.textContent = '門牌找不到，改用路名位置估算…';
    }
    if (ap.lat == null) {
      const g = await geocode(trip.other);
      trip.aLat = ap.lat = g.lat; trip.aLon = ap.lon = g.lon;
    }
    // 台灣機場：出發地直線超過 450 公里，八成是地點找錯
    const straight = distM({ lat: trip.oLat, lon: trip.oLon }, ap) / 1000;
    if (ap.tw && straight > 450) {
      trip.oLat = trip.oLon = null; saveTripStore();
      throw new Error(`出發地點好像找錯位置了${from ? `（找到：${from}）` : ''}，請寫完整一點，例如「台中市 台中車站」`);
    }
    const r = await getJSON(`https://router.project-osrm.org/route/v1/driving/${trip.oLon},${trip.oLat};${ap.lon},${ap.lat}?overview=false`)
      .catch((e) => { throw e.status === 400 ? new Error(`找不到開車到機場的路線${from ? `（出發地找到：${from}）` : ''}，請把地點寫完整一點，例如「台中市 台中車站」`) : e; });
    if (r.code !== 'Ok') throw new Error('路線規劃失敗，請直接填路程時間');
    const km = r.routes[0].distance / 1000;
    // 路線繞太遠（例如走渡輪到對岸）就不採用
    if (km > straight * 3 + 30) throw new Error(`規劃出的路線繞太遠（${km.toFixed(0)} 公里），可能地點不準，請直接填路程時間`);
    const base = r.routes[0].duration / 60;
    trip.travel = Math.round(base * 1.15 + 5); // 估算不含即時路況，加 15%＋5 分緩衝
    setTravelInputs(trip.travel);
    saveTripStore();
    msg.textContent = `${from ? `從「${from}」出發，` : ''}距離 ${km.toFixed(0)} 公里，順暢約 ${hm(base)}；已加緩衝填入 ${hm(trip.travel)}。出門前再用 Google 地圖看即時路況。`;
    renderTrip(); renderBanner();
    checkTripWeather();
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
    `<tr><td>${trip.mode === 'car' ? '🚗' : '🚇'} 路程</td><td>${hm(c.travel)}</td></tr>` +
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
calcPrice();
