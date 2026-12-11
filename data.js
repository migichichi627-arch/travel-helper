// 國家資料：幣別、辨識語言（Tesseract 代碼）、地圖 App、常用城市 [名稱, 緯度, 經度]
// 申根區 29 國（2025 年起含保加利亞、羅馬尼亞；保加利亞 2026-01-01 改用歐元）

const LANGS = {
  jpn: { name: '日文', mt: 'ja' },
  kor: { name: '韓文', mt: 'ko' },
  chi_tra: { name: '繁體中文', mt: 'zh-TW' },
  chi_sim: { name: '簡體中文', mt: 'zh-CN' },
  eng: { name: '英文', mt: 'en' },
  deu: { name: '德文', mt: 'de' },
  fra: { name: '法文', mt: 'fr' },
  ita: { name: '義大利文', mt: 'it' },
  spa: { name: '西班牙文', mt: 'es' },
  por: { name: '葡萄牙文', mt: 'pt' },
  nld: { name: '荷蘭文', mt: 'nl' },
  pol: { name: '波蘭文', mt: 'pl' },
  ces: { name: '捷克文', mt: 'cs' },
  hun: { name: '匈牙利文', mt: 'hu' },
  swe: { name: '瑞典文', mt: 'sv' },
  dan: { name: '丹麥文', mt: 'da' },
  nor: { name: '挪威文', mt: 'no' },
  fin: { name: '芬蘭文', mt: 'fi' },
  ell: { name: '希臘文', mt: 'el' },
  hrv: { name: '克羅埃西亞文', mt: 'hr' },
  slk: { name: '斯洛伐克文', mt: 'sk' },
  slv: { name: '斯洛維尼亞文', mt: 'sl' },
  est: { name: '愛沙尼亞文', mt: 'et' },
  lav: { name: '拉脫維亞文', mt: 'lv' },
  lit: { name: '立陶宛文', mt: 'lt' },
  ron: { name: '羅馬尼亞文', mt: 'ro' },
  bul: { name: '保加利亞文', mt: 'bg' },
  isl: { name: '冰島文', mt: 'is' },
  mlt: { name: '馬爾他文', mt: 'mt' },
};

const CURRENCY_NAMES = {
  TWD: '新台幣', JPY: '日圓', KRW: '韓元', USD: '美元', CNY: '人民幣', EUR: '歐元',
  CZK: '捷克克朗', DKK: '丹麥克朗', HUF: '匈牙利福林', ISK: '冰島克朗',
  CHF: '瑞士法郎', NOK: '挪威克朗', PLN: '波蘭茲羅提', RON: '羅馬尼亞列伊', SEK: '瑞典克朗',
};

// cats 附近預設勾選的類別：toilets 廁所、konbini 便利商店、rx 藥局、eat 餐廳、food 連鎖速食/咖啡、mall 百貨商場、station 車站
const COUNTRIES = [
  { id: 'TW', name: '台灣', flag: '🇹🇼', cur: 'TWD', langs: ['chi_tra', 'eng'], maps: 'google', cats: ['toilets', 'konbini', 'station'],
    cities: [['台北', 25.0478, 121.5170], ['新北', 25.0120, 121.4657], ['桃園', 24.9937, 121.3010], ['台中', 24.1477, 120.6736], ['台南', 22.9999, 120.2270], ['高雄', 22.6273, 120.3014], ['花蓮', 23.9872, 121.6015], ['台東', 22.7583, 121.1444]] },
  { id: 'JP', name: '日本', flag: '🇯🇵', cur: 'JPY', langs: ['jpn', 'eng'], maps: 'google', cats: ['toilets', 'konbini', 'station'],
    cities: [['東京', 35.6812, 139.7671], ['大阪', 34.7025, 135.4959], ['京都', 35.0116, 135.7681], ['福岡', 33.5902, 130.4207], ['札幌', 43.0618, 141.3545], ['那霸', 26.2124, 127.6809]] },
  { id: 'KR', name: '韓國', flag: '🇰🇷', cur: 'KRW', langs: ['kor', 'eng'], maps: 'kakao', cats: ['toilets', 'station'],
    cities: [['首爾', 37.5665, 126.9780], ['釜山', 35.1796, 129.0756], ['濟州', 33.4996, 126.5312]],
    note: 'Google 地圖在韓國無法步行導航，廁所導航改開 Kakao 地圖。' },
  { id: 'US', name: '美國', flag: '🇺🇸', cur: 'USD', langs: ['eng', 'spa'], maps: 'google', cats: ['toilets', 'food', 'mall'],
    cities: [['紐約', 40.7128, -74.0060], ['洛杉磯', 34.0522, -118.2437], ['舊金山', 37.7749, -122.4194], ['西雅圖', 47.6062, -122.3321], ['拉斯維加斯', 36.1699, -115.1398], ['檀香山', 21.3069, -157.8583]] },
  { id: 'CN', name: '中國', flag: '🇨🇳', cur: 'CNY', langs: ['chi_sim', 'eng'], maps: 'amap', cats: ['toilets', 'mall'],
    cities: [['北京', 39.9042, 116.4074], ['上海', 31.2304, 121.4737], ['廣州', 23.1291, 113.2644], ['成都', 30.5728, 104.0668], ['西安', 34.3416, 108.9398]],
    note: '中國當地網路連不到維基百科、Google；用台灣門號漫遊或境外 eSIM 通常可正常使用。廁所導航改開高德地圖。' },

  // ── 申根區 ──
  { id: 'AT', sch: 1, name: '奧地利', flag: '🇦🇹', cur: 'EUR', langs: ['deu', 'eng'], cities: [['維也納', 48.2082, 16.3738], ['薩爾斯堡', 47.8095, 13.0550]] },
  { id: 'BE', sch: 1, name: '比利時', flag: '🇧🇪', cur: 'EUR', langs: ['fra', 'nld', 'eng'], cities: [['布魯塞爾', 50.8503, 4.3517], ['布魯日', 51.2093, 3.2247]] },
  { id: 'BG', sch: 1, name: '保加利亞', flag: '🇧🇬', cur: 'EUR', langs: ['bul', 'eng'], cities: [['索非亞', 42.6977, 23.3219]] },
  { id: 'HR', sch: 1, name: '克羅埃西亞', flag: '🇭🇷', cur: 'EUR', langs: ['hrv', 'eng'], cities: [['札格雷布', 45.8150, 15.9819], ['杜布羅夫尼克', 42.6507, 18.0944]] },
  { id: 'CZ', sch: 1, name: '捷克', flag: '🇨🇿', cur: 'CZK', langs: ['ces', 'eng'], cities: [['布拉格', 50.0755, 14.4378], ['庫倫洛夫', 48.8127, 14.3175]] },
  { id: 'DK', sch: 1, name: '丹麥', flag: '🇩🇰', cur: 'DKK', langs: ['dan', 'eng'], cities: [['哥本哈根', 55.6761, 12.5683]] },
  { id: 'EE', sch: 1, name: '愛沙尼亞', flag: '🇪🇪', cur: 'EUR', langs: ['est', 'eng'], cities: [['塔林', 59.4370, 24.7536]] },
  { id: 'FI', sch: 1, name: '芬蘭', flag: '🇫🇮', cur: 'EUR', langs: ['fin', 'eng'], cities: [['赫爾辛基', 60.1699, 24.9384], ['羅瓦涅米', 66.5039, 25.7294]] },
  { id: 'FR', sch: 1, name: '法國', flag: '🇫🇷', cur: 'EUR', langs: ['fra', 'eng'], cities: [['巴黎', 48.8566, 2.3522], ['尼斯', 43.7102, 7.2620], ['里昂', 45.7640, 4.8357]] },
  { id: 'DE', sch: 1, name: '德國', flag: '🇩🇪', cur: 'EUR', langs: ['deu', 'eng'], cities: [['柏林', 52.5200, 13.4050], ['慕尼黑', 48.1351, 11.5820], ['法蘭克福', 50.1109, 8.6821]] },
  { id: 'GR', sch: 1, name: '希臘', flag: '🇬🇷', cur: 'EUR', langs: ['ell', 'eng'], cities: [['雅典', 37.9838, 23.7275], ['聖托里尼', 36.3932, 25.4615]] },
  { id: 'HU', sch: 1, name: '匈牙利', flag: '🇭🇺', cur: 'HUF', langs: ['hun', 'eng'], cities: [['布達佩斯', 47.4979, 19.0402]] },
  { id: 'IS', sch: 1, name: '冰島', flag: '🇮🇸', cur: 'ISK', langs: ['isl', 'eng'], cities: [['雷克雅維克', 64.1466, -21.9426]] },
  { id: 'IT', sch: 1, name: '義大利', flag: '🇮🇹', cur: 'EUR', langs: ['ita', 'eng'], cities: [['羅馬', 41.9028, 12.4964], ['佛羅倫斯', 43.7696, 11.2558], ['威尼斯', 45.4408, 12.3155], ['米蘭', 45.4642, 9.1900]] },
  { id: 'LV', sch: 1, name: '拉脫維亞', flag: '🇱🇻', cur: 'EUR', langs: ['lav', 'eng'], cities: [['里加', 56.9496, 24.1052]] },
  { id: 'LI', sch: 1, name: '列支敦斯登', flag: '🇱🇮', cur: 'CHF', langs: ['deu', 'eng'], cities: [['瓦都茲', 47.1410, 9.5209]] },
  { id: 'LT', sch: 1, name: '立陶宛', flag: '🇱🇹', cur: 'EUR', langs: ['lit', 'eng'], cities: [['維爾紐斯', 54.6872, 25.2797]] },
  { id: 'LU', sch: 1, name: '盧森堡', flag: '🇱🇺', cur: 'EUR', langs: ['fra', 'deu', 'eng'], cities: [['盧森堡市', 49.6116, 6.1319]] },
  { id: 'MT', sch: 1, name: '馬爾他', flag: '🇲🇹', cur: 'EUR', langs: ['eng', 'mlt'], cities: [['瓦勒他', 35.8989, 14.5146]] },
  { id: 'NL', sch: 1, name: '荷蘭', flag: '🇳🇱', cur: 'EUR', langs: ['nld', 'eng'], cities: [['阿姆斯特丹', 52.3676, 4.9041]] },
  { id: 'NO', sch: 1, name: '挪威', flag: '🇳🇴', cur: 'NOK', langs: ['nor', 'eng'], cities: [['奧斯陸', 59.9139, 10.7522], ['卑爾根', 60.3913, 5.3221]] },
  { id: 'PL', sch: 1, name: '波蘭', flag: '🇵🇱', cur: 'PLN', langs: ['pol', 'eng'], cities: [['華沙', 52.2297, 21.0122], ['克拉科夫', 50.0647, 19.9450]] },
  { id: 'PT', sch: 1, name: '葡萄牙', flag: '🇵🇹', cur: 'EUR', langs: ['por', 'eng'], cities: [['里斯本', 38.7223, -9.1393], ['波多', 41.1579, -8.6291]] },
  { id: 'RO', sch: 1, name: '羅馬尼亞', flag: '🇷🇴', cur: 'RON', langs: ['ron', 'eng'], cities: [['布加勒斯特', 44.4268, 26.1025]] },
  { id: 'SK', sch: 1, name: '斯洛伐克', flag: '🇸🇰', cur: 'EUR', langs: ['slk', 'eng'], cities: [['布拉提斯拉瓦', 48.1486, 17.1077]] },
  { id: 'SI', sch: 1, name: '斯洛維尼亞', flag: '🇸🇮', cur: 'EUR', langs: ['slv', 'eng'], cities: [['盧比安納', 46.0569, 14.5058]] },
  { id: 'ES', sch: 1, name: '西班牙', flag: '🇪🇸', cur: 'EUR', langs: ['spa', 'eng'], cities: [['馬德里', 40.4168, -3.7038], ['巴塞隆納', 41.3874, 2.1686], ['塞維亞', 37.3891, -5.9845]] },
  { id: 'SE', sch: 1, name: '瑞典', flag: '🇸🇪', cur: 'SEK', langs: ['swe', 'eng'], cities: [['斯德哥爾摩', 59.3293, 18.0686]] },
  { id: 'CH', sch: 1, name: '瑞士', flag: '🇨🇭', cur: 'CHF', langs: ['deu', 'fra', 'ita', 'eng'], cities: [['蘇黎世', 47.3769, 8.5417], ['日內瓦', 46.2044, 6.1432], ['琉森', 47.0502, 8.3093], ['因特拉肯', 46.6863, 7.8632]] },
];

// 申根國家沒寫的欄位給預設值
for (const c of COUNTRIES) {
  if (!c.maps) c.maps = 'google';
  if (!c.cats) c.cats = ['toilets', 'food', 'mall', 'station'];
}
