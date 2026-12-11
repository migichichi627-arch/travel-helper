// 帶回台灣的規定（2026-12 查證）與行前檢核清單
// level：ban 禁止｜limit 有限量｜note 提醒
// 規定會變動，畫面上一律附官方來源連結，請以公告為準。

const SRC = {
  customs: { name: '財政部關務署：入境旅客須知', url: 'https://web.customs.gov.tw/taipei/singlehtml/148?cntId=cus2_99961_148' },
  aphia: { name: '農業部防檢署：旅客攜帶動植物檢疫物', url: 'https://www.aphia.gov.tw/' },
  fda: { name: '食藥署：入境旅客攜帶自用藥物限量', url: 'https://www.fda.gov.tw/' },
  tobacco: { name: '衛福部國健署：菸害防制法', url: 'https://www.hpa.gov.tw/' },
  caa: { name: '民航局：行動電源攜帶規定', url: 'https://www.caa.gov.tw/' },
};

const CUSTOMS_RULES = [
  {
    id: 'meat', level: 'ban', title: '肉類、肉製品不能帶',
    detail: '肉乾、香腸、火腿、培根、肉鬆、含肉的泡麵與調理包都算。從非洲豬瘟疫區帶豬肉製品：第 1 次罰 NT$20 萬、第 2 次罰 NT$100 萬。',
    kw: ['肉', '火腿', '香腸', '培根', '肉乾', '肉鬆', '肉干', '腊肉', '臘肉', '叉燒', '牛肉', '豬肉', '雞肉', 'ジャーキー', 'ハム', 'ソーセージ', 'ベーコン', 'チャーシュー', '豚', '牛タン', '鶏', 'ポーク', 'ビーフ', 'チキン',
      '육포', '햄', '소시지', '돼지', '소고기', '닭', '고기', 'jerky', 'ham', 'sausage', 'bacon', 'pork', 'beef', 'chicken', 'salami', 'prosciutto', 'chorizo', 'jamón', 'jamon', 'wurst', 'speck', 'pâté', 'pate'],
    src: SRC.aphia,
  },
  {
    id: 'noodle', level: 'note', title: '泡麵、調理包：看成分有沒有肉',
    detail: '湯包或配料含肉（含肉萃取、肉塊）就屬禁止攜帶的肉製品；純素或海鮮口味再帶。',
    kw: ['泡麵', '泡面', '方便麵', 'カップ麺', 'カップヌードル', 'ラーメン', 'インスタント', '라면', '컵라면', 'instant noodle', 'ramen', 'cup noodle', '調理包', 'レトルト', 'カレー'],
    src: SRC.aphia,
  },
  {
    id: 'fruit', level: 'ban', title: '新鮮水果、蔬菜、植物、種子不能帶',
    detail: '未經檢疫的鮮果實、蔬菜、活植物、種子、土壤都禁止攜帶。果乾、果醬等加工品不在此限。',
    kw: ['水果', '蘋果', '草莓', '哈密瓜', '芒果', '葡萄', '橘子', '水蜜桃', '櫻桃', '蔬菜', '種子', '植物', '球根', '盆栽',
      'りんご', 'リンゴ', 'いちご', 'イチゴ', 'メロン', 'みかん', 'もも', 'ぶどう', 'さくらんぼ', '野菜', '種子', '苗',
      '사과', '딸기', '귤', '과일', '채소', '씨앗', 'fruit', 'fruits', 'apple', 'apples', 'strawberry', 'strawberries', 'mango', 'cherry', 'cherries', 'grape', 'grapes', 'seed', 'seeds', 'plant', 'plants', 'bulbs'],
    src: SRC.aphia,
  },
  {
    id: 'egg', level: 'ban', title: '生鮮蛋品不能帶',
    detail: '生蛋屬於動物檢疫物，禁止攜帶入境。',
    kw: ['蛋', '雞蛋', '卵', 'たまご', 'タマゴ', '계란', '달걀', 'egg', 'eggs'],
    src: SRC.aphia,
  },
  {
    id: 'vape', level: 'ban', title: '電子煙、未核定的加熱菸不能帶',
    detail: '電子煙（含煙彈、煙油）全面禁止，不論自用或數量多寡。加熱菸只有衛福部核定的指定菸品可以帶。違者罰 NT$5 萬～500 萬（菸害防制法第 15 條）。',
    kw: ['電子煙', '电子烟', '煙彈', '煙油', 'vape', 'e-cigarette', '電子タバコ', '전자담배', '加熱菸', '加熱式', 'iqos', 'ploom', '아이코스'],
    src: SRC.tobacco,
  },
  {
    id: 'cig', level: 'limit', title: '香菸有免稅限量',
    detail: '免稅：捲菸 200 支（1 條），或雪茄 25 支，或菸絲 1 磅，三選一，限年滿 20 歲。超過要走紅線申報。免稅店、機上買的也一起算。',
    kw: ['香菸', '香煙', '菸', '雪茄', 'たばこ', 'タバコ', '煙草', '담배', 'cigarette', 'cigar', 'tobacco', 'marlboro', 'mevius'],
    src: SRC.customs,
  },
  {
    id: 'alcohol', level: 'limit', title: '酒有免稅限量',
    detail: '免稅 1.5 公升（年滿 18 歲，2025-01-25 起）。超過要走紅線申報繳稅，上限 5 公升；大陸地區未開放進口的酒限 1 公升。',
    kw: ['酒', '清酒', '梅酒', '燒酎', '烧酒', '白酒', '茅台', '啤酒', '紅酒', '葡萄酒', '威士忌', '日本酒', '焼酎', 'ウイスキー', 'ワイン', 'ビール', 'ブランデー', '純米', '吟醸',
      '소주', '막걸리', '와인', '맥주', 'sake', 'whisky', 'whiskey', 'wine', 'beer', 'vodka', 'gin', 'rum', 'cognac', 'brandy', 'liqueur', 'champagne', 'tequila', 'prosecco', 'bourbon'],
    src: SRC.customs,
  },
  {
    id: 'drug', level: 'limit', title: '藥品有自用限量',
    detail: '非處方藥每種最多 12 瓶（盒），合計 36 瓶。處方藥沒帶處方箋限 2 個月用量。中藥材每種 1 公斤、最多 12 種。含管制藥品成分的藥要有醫師處方。',
    kw: ['藥', '药', '薬', '医薬品', '第1類', '第2類', '第3類', '風邪', '感冒', '頭痛', '胃腸', '目薬', '眼藥', '鎮痛', '止痛', '軟膏', '藥膏', '漢方', '中藥', '中药', '錠', '顆粒',
      '약', '감기', 'medicine', 'tablet', 'capsule', 'ibuprofen', 'paracetamol', 'aspirin'],
    src: SRC.fda,
  },
  {
    id: 'wildlife', level: 'ban', title: '保育類動植物製品不能帶',
    detail: '象牙、犀牛角、穿山甲、虎骨、熊膽等保育類製品，未經許可禁止輸入。',
    kw: ['象牙', 'ivory', '犀牛角', '穿山甲', '虎骨', '熊膽', '玳瑁', 'tortoiseshell'],
    src: SRC.customs,
  },
  {
    id: 'fake', level: 'ban', title: '仿冒品不能帶',
    detail: '仿冒名牌（A 貨）會被沒入，數量多可能被移送。',
    kw: ['仿冒', 'a貨', '高仿', 'replica', 'fake', 'コピー品', '짝퉁'],
    src: SRC.customs,
  },
  {
    id: 'battery', level: 'note', title: '行動電源：只能隨身，不能託運',
    detail: '行動電源、備用鋰電池要放手提行李；多數航空公司機上禁止使用或充電，容量上限依航空公司規定。',
    kw: ['行動電源', '充電寶', '移动电源', 'モバイルバッテリー', '보조배터리', 'power bank', 'powerbank', '鋰電池', 'battery'],
    src: SRC.caa,
  },
];

const DUTY_FREE_TWD = 35000; // 自用行李免稅額（菸酒、管制品除外）

// ───────── 行前檢核清單 ─────────
// 通用項目：[id, 分組, 文字]
const CHECK_BASE = [
  ['passport', '證件', '護照效期還有 6 個月以上'],
  ['ticket', '證件', '機票確認：姓名拼音和護照一致、日期正確'],
  ['checkin', '證件', '線上報到、選位（通常起飛前 24–48 小時開放）'],
  ['hotel', '住宿', '住宿確認：日期、地址（存離線）、入住時間'],
  ['esim', '網路', 'eSIM／漫遊：出發前安裝好，落地再開啟'],
  ['insurance', '保險', '旅遊平安險＋旅遊不便險（刷卡附贈的要確認條件）'],
  ['cash', '金錢', '換外幣：準備少量現金'],
  ['card', '金錢', '信用卡開通海外刷卡，確認海外回饋'],
  ['dog', '家裡', '小狗住宿：預約寵物旅館／保母，帶疫苗卡、飼料'],
  ['home', '家裡', '關瓦斯、拔電源、倒垃圾、植物澆水'],
  ['powerbank', '行李', '行動電源放隨身行李，不能託運'],
  ['plug', '行李', '轉接頭、充電線'],
  ['meds', '行李', '常備藥（感冒、腸胃、止痛）'],
  ['offline', '手機', '下載離線地圖；在本 APP 先開一次匯率和天氣（離線可看）'],
];

// 依國家加的項目：key 為國家 id 或 'SCH'（申根區共用）
const CHECK_COUNTRY = {
  JP: [
    ['jp-vjw', '入境', '填好 Visit Japan Web（入境審查＋海關申報），QR code 截圖'],
    ['jp-plug', '行李', '插座 A 型 100V，台灣電器多半可直接用'],
  ],
  KR: [
    ['kr-keta', '入境', 'K-ETA：台灣護照免申請（韓國公告延長至 2027-12-31），出發前再確認一次'],
    ['kr-arrival', '入境', '入境卡：紙本或線上 e-Arrival 填寫（自願申請 K-ETA 者可免填）'],
    ['kr-map', '手機', '下載 Naver Map 或 Kakao Map（Google 地圖在韓國不能導航）'],
    ['kr-plug', '行李', '插座 C/F 型 220V，要帶轉接頭'],
  ],
  US: [
    ['us-esta', '入境', 'ESTA 已核准（效期 2 年；換新護照要重新申請）'],
    ['us-plug', '行李', '插座 A/B 型 110V，台灣電器可直接用'],
    ['us-tip', '金錢', '小費預算：餐廳約 18–20%'],
  ],
  CN: [
    ['cn-mtp', '入境', '台胞證在效期內'],
    ['cn-net', '網路', '用台灣門號漫遊或境外 eSIM（當地網路連不到 Google、LINE）'],
    ['cn-pay', '金錢', '支付寶／微信支付綁好信用卡'],
    ['cn-plug', '行李', '插座 A/C/I 型 220V，要帶轉接頭'],
  ],
  SCH: [
    ['eu-90', '入境', '申根免簽：任 180 天內最多停留 90 天'],
    ['eu-etias', '入境', 'ETIAS 目前尚未實施、不用申請（歐盟未公布啟用日，出發前再確認）'],
    ['eu-ees', '入境', '入出境系統 EES：第一次入境要按指紋、拍照，預留排隊時間'],
    ['eu-plug', '行李', '插座多為 C/F 型 230V；瑞士 J 型、義大利 L 型，要帶轉接頭'],
    ['eu-ins', '保險', '保險要含海外醫療（申根免簽不強制，但醫療費很貴）'],
  ],
};

// 當地行情查詢（比價用）
const LOCAL_SHOP = {
  TW: [['momo 購物網', 'https://www.momoshop.com.tw/search/searchShop.jsp?keyword='], ['PChome 24h', 'https://24h.pchome.com.tw/search/?q=']],
  JP: [['Amazon Japan', 'https://www.amazon.co.jp/s?k='], ['價格.com', 'https://kakaku.com/search_results/?query=']],
  KR: [['Coupang', 'https://www.coupang.com/np/search?q='], ['Naver 購物', 'https://search.shopping.naver.com/search/all?query=']],
  US: [['Amazon', 'https://www.amazon.com/s?k='], ['Walmart', 'https://www.walmart.com/search?q=']],
  CN: [['京東', 'https://search.jd.com/Search?keyword='], ['淘寶', 'https://s.taobao.com/search?q=']],
  DE: [['Amazon.de', 'https://www.amazon.de/s?k='], ['idealo', 'https://www.idealo.de/preisvergleich/MainSearchProductCategory.html?q=']],
  AT: [['Amazon.de', 'https://www.amazon.de/s?k='], ['geizhals', 'https://geizhals.at/?fs=']],
  FR: [['Amazon.fr', 'https://www.amazon.fr/s?k=']],
  IT: [['Amazon.it', 'https://www.amazon.it/s?k=']],
  ES: [['Amazon.es', 'https://www.amazon.es/s?k=']],
  NL: [['Amazon.nl', 'https://www.amazon.nl/s?k=']],
  BE: [['Amazon.com.be', 'https://www.amazon.com.be/s?k=']],
  PL: [['Amazon.pl', 'https://www.amazon.pl/s?k=']],
  SE: [['Amazon.se', 'https://www.amazon.se/s?k=']],
  CH: [['toppreise', 'https://www.toppreise.ch/produktsuche?q=']],
};
