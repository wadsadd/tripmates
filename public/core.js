/* ============================================================
   同行 TripMates — 核心状态、工具、场景插画、通用 UI
   ============================================================ */

export const DESTINATIONS = (typeof window !== 'undefined' && Array.isArray(window.TRIP_DESTINATIONS))
  ? window.TRIP_DESTINATIONS : [];

export const AVATAR_COLORS = ['#5B8DEF', '#F2994A', '#27AE88', '#EB6F92', '#8B7CF6', '#E0A93B', '#3AA6B9', '#D97757'];

export const S = {
  token: localStorage.getItem('tm_token') || '',
  user: null,
  rooms: [],
  room: null,
  role: null,
  view: 'home',
  tab: 'overview',
  dayId: null,
  online: [],
  sync: 'idle',
  stream: null,
  archivedFilter: false,
  homeFilter: 'active',
  homeLoaded: false,
  modals: [],
  weatherCache: {},
  weatherLoading: {},
  expFilter: 'all',
  compareOpen: false,
  lugScope: 'shared',
  lugMember: null,
  pendingJoin: new URLSearchParams(location.search).get('join') || '',
  accountMenu: false,
  lastRoute: null,
  mediaTab: 'checkins',
  photoFilter: 'all',
  routeCache: {},
  routeLoading: {},
  pointWeather: {},
  pointWeatherLoading: {}
};

export const CATEGORIES = [
  { key: '衣物', icon: 'shirt', tone: 'green' },
  { key: '洗护', icon: 'droplet', tone: 'blue' },
  { key: '证件', icon: 'id', tone: 'gold' },
  { key: '电子设备', icon: 'device', tone: 'violet' },
  { key: '药品', icon: 'pill', tone: 'coral' },
  { key: '应急物品', icon: 'shield', tone: 'gold' },
  { key: '当地必备', icon: 'pin', tone: 'green' },
  { key: '其他', icon: 'box', tone: 'gray' }
];

export const CATEGORY_ICON = {
  '衣物': 'luggage', '洗护': 'droplet', '证件': 'id', '电子设备': 'device',
  '药品': 'pill', '应急物品': 'shield', '当地必备': 'pin', '其他': 'box'
};

export const TYPE_META = {
  '景点': { icon: 'camera', cls: '', label: '景点' },
  '餐厅': { icon: 'utensils', cls: 'food', label: '吃饭' },
  '住宿': { icon: 'bed', cls: 'stay', label: '住宿' },
  '交通': { icon: 'train', cls: 'transport', label: '交通' },
  '购物': { icon: 'shopping-bag', cls: 'shopping', label: '购物' },
  '其他': { icon: 'pin', cls: 'other', label: '其他' }
};

export const EXPENSE_CATS = {
  transport: { label: '交通', icon: 'train', color: '#5b8def' },
  stay: { label: '住宿', icon: 'bed', color: '#8b7cf6' },
  food: { label: '餐饮', icon: 'utensils', color: '#e6a64b' },
  ticket: { label: '门票', icon: 'ticket', color: '#3aa6b9' },
  shopping: { label: '购物', icon: 'shopping-bag', color: '#e47864' },
  other: { label: '其他', icon: 'receipt', color: '#879a8f' }
};

export const LUGGAGE_TEMPLATES = {
  short: {
    name: '短途 2-3 天', emoji: '🎒',
    shared: [
      { name: '急救包（肠胃药 / 创可贴）', category: '药品', qty: 1 },
      { name: '抽纸 & 湿巾', category: '应急物品', qty: 2 },
      { name: '充电宝', category: '电子设备', qty: 1 },
      { name: '多口充电器', category: '电子设备', qty: 1 },
      { name: '雨伞', category: '应急物品', qty: 1 }
    ],
    personal: [
      { name: '换洗衣物', category: '衣物', qty: 2 }, { name: '睡衣', category: '衣物', qty: 1 },
      { name: '牙刷牙膏', category: '洗护', qty: 1 }, { name: '洗面奶 / 护肤品', category: '洗护', qty: 1 },
      { name: '身份证', category: '证件', qty: 1 }, { name: '手机充电器', category: '电子设备', qty: 1 },
      { name: '常用药', category: '药品', qty: 1 }
    ]
  },
  long: {
    name: '长途 7 天+', emoji: '🧳',
    shared: [
      { name: '急救包（退烧 / 肠胃 / 过敏药）', category: '药品', qty: 1 },
      { name: '针线包 & 小剪刀', category: '应急物品', qty: 1 },
      { name: '插线板 / 多口充电器', category: '电子设备', qty: 1 },
      { name: '洗衣袋 & 便携晾衣绳', category: '洗护', qty: 1 },
      { name: '雨伞 / 雨衣', category: '应急物品', qty: 1 },
      { name: '垃圾袋', category: '应急物品', qty: 1 }
    ],
    personal: [
      { name: '换洗衣物（5-7 套）', category: '衣物', qty: 7 }, { name: '外套 / 薄羽绒', category: '衣物', qty: 1 },
      { name: '舒适走路鞋', category: '衣物', qty: 1 }, { name: '拖鞋', category: '衣物', qty: 1 },
      { name: '旅行装洗护', category: '洗护', qty: 1 }, { name: '面膜 / 润唇膏', category: '洗护', qty: 1 },
      { name: '身份证 / 学生证', category: '证件', qty: 1 }, { name: '银行卡 & 少量现金', category: '证件', qty: 1 },
      { name: '充电宝 / 数据线', category: '电子设备', qty: 1 }, { name: '常用药', category: '药品', qty: 1 }
    ]
  },
  outdoor: {
    name: '户外露营', emoji: '🏕️',
    shared: [
      { name: '急救包 & 创可贴', category: '药品', qty: 1 }, { name: '驱蚊液', category: '药品', qty: 1 },
      { name: '头灯 / 手电', category: '电子设备', qty: 2 }, { name: '充电宝', category: '电子设备', qty: 2 },
      { name: '垃圾袋', category: '应急物品', qty: 3 }, { name: '便携桌椅 / 天幕', category: '当地必备', qty: 1 },
      { name: '保温壶', category: '当地必备', qty: 1 }
    ],
    personal: [
      { name: '速干衣裤', category: '衣物', qty: 2 }, { name: '冲锋衣 / 抓绒', category: '衣物', qty: 1 },
      { name: '登山鞋', category: '衣物', qty: 1 }, { name: '防晒帽 & 墨镜', category: '当地必备', qty: 1 },
      { name: '防晒霜', category: '洗护', qty: 1 }, { name: '雨衣', category: '应急物品', qty: 1 },
      { name: '头灯', category: '电子设备', qty: 1 }, { name: '身份证 / 保险单', category: '证件', qty: 1 },
      { name: '葡萄糖 / 能量棒', category: '药品', qty: 2 }
    ]
  },
  train: {
    name: '高铁出行', emoji: '🚄',
    shared: [
      { name: '零食 & 水果', category: '当地必备', qty: 1 }, { name: '扑克牌 / 桌游', category: '当地必备', qty: 1 },
      { name: '充电宝', category: '电子设备', qty: 1 }, { name: '纸巾 & 湿巾', category: '应急物品', qty: 2 },
      { name: '垃圾袋', category: '应急物品', qty: 1 }
    ],
    personal: [
      { name: '身份证', category: '证件', qty: 1 }, { name: '车票 / 订单截图', category: '证件', qty: 1 },
      { name: 'U 型枕 & 眼罩', category: '当地必备', qty: 1 }, { name: '耳机', category: '电子设备', qty: 1 },
      { name: '保温杯', category: '当地必备', qty: 1 }, { name: '薄外套', category: '衣物', qty: 1 }
    ]
  },
  plane: {
    name: '飞机出行', emoji: '✈️',
    shared: [
      { name: '行李秤', category: '当地必备', qty: 1 }, { name: '充电宝（随身携带）', category: '电子设备', qty: 1 },
      { name: '颈枕', category: '当地必备', qty: 1 }, { name: '湿巾 & 口罩', category: '应急物品', qty: 1 }
    ],
    personal: [
      { name: '身份证 / 护照', category: '证件', qty: 1 }, { name: '电子登机牌', category: '证件', qty: 1 },
      { name: '随身小包', category: '当地必备', qty: 1 }, { name: '薄外套 / 披肩', category: '衣物', qty: 1 },
      { name: '护肤品（≤100ml）', category: '洗护', qty: 1 }, { name: '耳塞 & 眼罩', category: '当地必备', qty: 1 },
      { name: '常用药', category: '药品', qty: 1 }
    ]
  },
  family: {
    name: '亲子家庭', emoji: '🧸',
    shared: [
      { name: '儿童退烧药 / 体温计', category: '药品', qty: 1 }, { name: '创可贴 & 碘伏', category: '药品', qty: 1 },
      { name: '湿巾 & 棉柔巾', category: '应急物品', qty: 3 }, { name: '儿童防晒霜', category: '洗护', qty: 1 },
      { name: '小零食 & 水', category: '当地必备', qty: 2 }, { name: '折叠推车', category: '当地必备', qty: 1 },
      { name: '防走失手环', category: '应急物品', qty: 1 }
    ],
    personal: [
      { name: '孩子换洗衣物', category: '衣物', qty: 4 }, { name: '成人换洗衣物', category: '衣物', qty: 3 },
      { name: '儿童牙刷 / 浴巾', category: '洗护', qty: 1 }, { name: '常用药', category: '药品', qty: 1 },
      { name: '户口本 / 出生证明', category: '证件', qty: 1 }, { name: '充电宝', category: '电子设备', qty: 1 }
    ]
  },
  photo: {
    name: '拍照出片', emoji: '📷',
    shared: [
      { name: '反光板', category: '电子设备', qty: 1 }, { name: '备用电池 & 存储卡', category: '电子设备', qty: 2 },
      { name: '小型补光灯', category: '电子设备', qty: 1 }, { name: '镜头布', category: '电子设备', qty: 1 }
    ],
    personal: [
      { name: '出片服装 2-3 套', category: '衣物', qty: 3 }, { name: '墨镜 / 帽子 / 配饰', category: '当地必备', qty: 2 },
      { name: '相机 & 镜头', category: '电子设备', qty: 1 }, { name: '充电宝', category: '电子设备', qty: 1 },
      { name: '补妆包', category: '洗护', qty: 1 }, { name: '舒适备用鞋', category: '衣物', qty: 1 }
    ]
  }
};

export const SCENE_PALETTES = {
  lake: { skyA: '#d5e7f1', skyB: '#f8e3cd', sun: '#ffd28a', far: '#a3bec1', mid: '#7da3a0', near: '#4c776e', water: '#97c7c9', shore: '#5d8a77', accent: '#f4bf7b', label: '湖光' },
  mountain: { skyA: '#dce7f3', skyB: '#fae7da', sun: '#ffd6a2', far: '#b0bec8', mid: '#7c8f9a', near: '#4c625e', water: '#a9c8cf', shore: '#5c7b66', accent: '#e8b07a', label: '山野' },
  ancient: { skyA: '#f2e3d1', skyB: '#f9ddc9', sun: '#f6bd78', far: '#c4afa2', mid: '#9c7c6e', near: '#6d544b', water: '#b2c6c1', shore: '#8a6b54', accent: '#c96f4a', label: '古城' },
  city: { skyA: '#dfe3f3', skyB: '#f7d9d0', sun: '#ffc890', far: '#adb4c6', mid: '#7a879d', near: '#45535e', water: '#a0b9c3', shore: '#5e6f6c', accent: '#e7a06d', label: '城市' },
  sea: { skyA: '#d0ebf3', skyB: '#fbe7cf', sun: '#ffd38f', far: '#8fbec8', mid: '#5ca3ad', near: '#2e7380', water: '#8fd0d5', shore: '#e6d0a9', accent: '#ffc46b', label: '海岸' },
  desert: { skyA: '#f4e1ca', skyB: '#f6c79d', sun: '#ffc06b', far: '#d8a97c', mid: '#c08a5b', near: '#94623e', water: '#d8b17c', shore: '#c69662', accent: '#f2a35d', label: '大漠' },
  forest: { skyA: '#dae8de', skyB: '#f4e7cd', sun: '#f8d188', far: '#9bb4a0', mid: '#6e9278', near: '#3d6250', water: '#a7c9bc', shore: '#58795f', accent: '#d9a45d', label: '森林' },
  snow: { skyA: '#dfeaf5', skyB: '#f5e9dc', sun: '#f9d3a2', far: '#b7c6d3', mid: '#8ca2b2', near: '#586e7c', water: '#bad5e0', shore: '#dbe7ec', accent: '#f1c98e', label: '雪山' },
  grassland: { skyA: '#d5e8e5', skyB: '#f8e9d0', sun: '#ffd086', far: '#a6bd9d', mid: '#7c9e76', near: '#527853', water: '#a3c8c1', shore: '#84a36e', accent: '#e9b26c', label: '草原' },
  plateau: { skyA: '#cedeea', skyB: '#f6ddc2', sun: '#ffcf86', far: '#9fb0bb', mid: '#6f8792', near: '#405c61', water: '#7fb1b8', shore: '#899c77', accent: '#e1a86b', label: '高原' }
};

/* ------------------------------------------------------------------ */
/* 基础工具                                                            */
/* ------------------------------------------------------------------ */

export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const ic = (name, cls = '') => `<svg class="ic ${cls}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
export const uid = (n = 6) => Math.random().toString(36).slice(2, 2 + n);
export const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
export const digit = (n) => new Intl.NumberFormat('zh-CN', { maximumFractionDigits: Number.isInteger(Number(n)) ? 0 : 1 }).format(Number(n) || 0);

export function money(n, opts = {}) {
  const val = Number(n) || 0;
  const decimals = Number.isInteger(val) ? 0 : 2;
  const body = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(val);
  return `${opts.sign === false ? '' : '¥'}${body}`;
}

export function pct(n, total) {
  if (!total) return 0;
  return clamp(Math.round((Number(n) / Number(total)) * 100), 0, 100);
}

export function parseDate(s) {
  if (!s) return new Date(NaN);
  return new Date(String(s) + 'T00:00:00');
}

export function todayStr() {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

export function addDays(s, n) {
  const d = parseDate(s);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function diffDays(a, b) {
  const x = parseDate(a), y = parseDate(b);
  return Math.round((y - x) / 86400000);
}

export function fmtDate(s, opts = {}) {
  const d = parseDate(s);
  if (Number.isNaN(d.getTime())) return '';
  const m = d.getMonth() + 1, day = d.getDate();
  if (opts.year) return `${d.getFullYear()}年${m}月${day}日`;
  return `${m}月${day}日`;
}

export const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
export function weekday(s) {
  const d = parseDate(s);
  return Number.isNaN(d.getTime()) ? '' : WEEKDAYS[d.getDay()];
}
export function weekdayShort(s) {
  const d = parseDate(s);
  return Number.isNaN(d.getTime()) ? '' : '周' + '日一二三四五六'[d.getDay()];
}
export function dateRange(start, end) {
  if (!start) return '';
  const y = parseDate(start).getFullYear() !== parseDate(end).getFullYear();
  return `${fmtDate(start, { year: y })} – ${fmtDate(end, { year: parseDate(start).getFullYear() !== parseDate(end).getFullYear() })}`;
}
export function tripDays(start, end) {
  return Math.max(1, diffDays(start, end) + 1);
}
export function countdownText(room) {
  const d = diffDays(todayStr(), room.startDate);
  if (d > 0) return { big: d, small: '天后出发', tone: 'up' };
  const end = diffDays(todayStr(), room.endDate);
  if (end >= 0) return { big: '旅行中', small: `第 ${Math.max(1, tripDays(room.startDate, todayStr()))} 天`, tone: 'now' };
  return { big: Math.abs(end), small: '天前结束', tone: 'past' };
}

export function timeAgo(iso) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const diff = Date.now() - t;
  if (diff < 60e3) return '刚刚';
  if (diff < 3600e3) return Math.floor(diff / 60e3) + ' 分钟前';
  if (diff < 86400e3) return Math.floor(diff / 3600e3) + ' 小时前';
  if (diff < 7 * 86400e3) return Math.floor(diff / 86400e3) + ' 天前';
  return fmtDate(new Date(t).toISOString().slice(0, 10));
}

export function toMin(t) {
  const m = /^(\d{2}):(\d{2})$/.exec(t || '');
  return m ? Number(m[1]) * 60 + Number(m[2]) : 0;
}
export function toTime(min) {
  const n = clamp(Math.round(min), 0, 23 * 60 + 59);
  return `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
}
export function durationText(min) {
  if (!min) return '';
  if (min < 60) return `${min} 分钟`;
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  return `${h} 小时${m ? ' ' + m + ' 分' : ''}`;
}

export function initial(name) {
  const s = String(name || '旅').trim();
  return s ? s.slice(0, 1).toUpperCase() : '旅';
}
export function safeColor(c) {
  return /^#[0-9a-fA-F]{6}$/.test(c || '') ? c : '#5B8DEF';
}
export function avatar(user, size = '') {
  if (!user) return '';
  return `<span class="avatar ${size}" style="background:${safeColor(user.color)}" title="${esc(user.name)}">${esc(initial(user.name))}</span>`;
}
export function avatarStack(members, max = 4, extraClass = '') {
  const list = members || [];
  const shown = list.slice(0, max);
  const rest = list.length - shown.length;
  return `<span class="avatar-stack ${extraClass}">${shown.map((m) => avatar(m)).join('')}${rest > 0 ? `<span class="avatar" style="background:#dfe7e2;color:#64766c" title="还有 ${rest} 位旅伴">+${rest}</span>` : ''}</span>`;
}
export function memberOf(room, id) {
  return (room?.members || []).find((m) => m.id === id) || { id, name: '旅伴', color: '#879a8f' };
}
export function currentMember(room) {
  return S.user ? memberOf(room, S.user.id) : null;
}
export function isOwner(room) {
  return !!(room && S.user && room.ownerId === S.user.id);
}
export function escAttr(s) { return esc(s).replace(/`/g, '&#96;'); }

export function getDestination(id) {
  return DESTINATIONS.find((d) => d.id === id) || null;
}

export function scenePalette(scene) {
  return SCENE_PALETTES[scene] || SCENE_PALETTES.city;
}

/* ------------------------------------------------------------------ */
/* 场景插画                                                            */
/* ------------------------------------------------------------------ */

let sceneSeq = 0;
function hashStr(s) {
  let h = 0;
  for (const ch of String(s || '')) h = (h * 31 + ch.charCodeAt(0)) % 9973;
  return h;
}

export function sceneSvg(scene = 'lake', variant = 0, className = 'scene-svg') {
  const p = scenePalette(scene);
  const id = 'sc' + (++sceneSeq);
  const v = (Number(variant) || 0) % 5;
  const sunX = 680 + (v - 2) * 38;
  const sunY = 112 + (v % 2) * 22;
  const mist = `<ellipse cx="${300 + v * 28}" cy="265" rx="260" ry="26" fill="#ffffff" opacity=".12"/>`;
  const birds = `<g stroke="${p.near}" stroke-width="2" fill="none" opacity=".45" stroke-linecap="round">
    <path d="M180 130q8-8 16 0M202 120q7-7 14 0M235 143q6-6 12 0"/></g>`;

  let terrain = '';
  if (scene === 'lake' || scene === 'sea') {
    terrain = `
      <path d="M0 312 Q120 246 232 292 T470 270 T700 300 T900 262 V430 H0Z" fill="${p.far}" opacity=".58"/>
      <path d="M0 330 Q150 278 290 318 T560 300 T900 292 V440 H0Z" fill="${p.mid}" opacity=".8"/>
      <rect y="322" width="900" height="198" fill="url(#water${id})"/>
      <g stroke="#ffffff" stroke-width="1.6" opacity=".3" fill="none">
        <path d="M40 362q42-9 84 0t84 0 84 0 84 0 84 0 84 0"/>
        <path d="M120 398q42-8 84 0t84 0 84 0 84 0 84 0"/>
        <path d="M0 438q42-7 84 0t84 0 84 0 84 0 84 0 84 0 84 0"/>
      </g>
      <path d="M0 488 Q120 452 260 474 T560 466 T900 490 V520 H0Z" fill="${p.shore}" opacity=".92"/>
      ${scene === 'sea' ? `<g transform="translate(690 340)" fill="#ffffff" opacity=".78"><path d="M0 30 L60 0 L60 52 Z"/><path d="M62 10 L104 32 L62 42 Z" opacity=".7"/><rect x="58" y="0" width="3" height="42" fill="#6d7f78"/></g>` : `<g stroke="${p.near}" stroke-width="2.4" opacity=".6" fill="none"><path d="M700 478v-58M700 424q-26-8-38-30M700 424q28-9 40-32"/></g>`}`;
  } else if (scene === 'mountain' || scene === 'snow' || scene === 'plateau') {
    const snow = scene === 'snow' || scene === 'plateau';
    terrain = `
      <path d="M-20 380 L150 168 L250 268 L380 120 L540 340 L650 200 L820 380 L920 300 V520 H-20Z" fill="${p.far}" opacity=".65"/>
      <path d="M-20 400 L130 260 L230 330 L360 190 L500 380 L640 250 L780 400 L920 330 V520 H-20Z" fill="${p.mid}" opacity=".9"/>
      <path d="M-20 470 L120 338 L260 420 L410 300 L560 448 L700 350 L900 480 V520 H-20Z" fill="${p.near}"/>
      ${snow ? `<g fill="#ffffff" opacity=".9"><path d="M360 190 L400 250 L376 242 L360 264 L344 240 L322 250Z"/><path d="M130 260 L162 300 L144 294 L132 310 L118 294 L102 300Z"/><path d="M640 250 L672 292 L652 286 L640 304 L626 286 L610 292Z"/></g>` : `<g stroke="${p.near}" stroke-width="1.4" opacity=".4" fill="none"><path d="M430 318q22-18 44 0M510 360q18-14 36 0"/></g>`}
      <path d="M0 490 Q180 452 360 478 T720 470 T900 492 V520 H0Z" fill="${p.shore}" opacity=".65"/>
      ${scene === 'plateau' ? `<path d="M0 470 Q220 430 450 462 T900 452 V520 H0Z" fill="${p.water}" opacity=".65"/>` : ''}`;
  } else if (scene === 'ancient') {
    terrain = `
      <path d="M0 330 Q150 250 300 300 T600 282 T900 318 V520 H0Z" fill="${p.far}" opacity=".45"/>
      <path d="M0 388 Q160 330 320 370 T660 352 T900 382 V520 H0Z" fill="${p.mid}" opacity=".35"/>
      <g fill="${p.near}" opacity=".92">
        <path d="M60 400h250v120H60z"/><path d="M48 400q70-38 150 0 60-32 126 0v16H48z"/>
        <path d="M390 430h180v90H390z"/><path d="M380 430q44-30 90 0 40-28 92 0v12H380z"/>
        <path d="M640 410h200v110H640z"/><path d="M628 410q56-32 112 0 42-28 104 0v14H628z"/>
        <path d="M400 340h18v-64h-18zM396 276l21-28 21 28z"/>
      </g>
      <g fill="${p.accent}" opacity=".9"><circle cx="460" cy="454" r="4"/><circle cx="480" cy="454" r="4"/><circle cx="712" cy="438" r="4"/><circle cx="734" cy="438" r="4"/></g>
      <g stroke="#2f2520" stroke-width="2" opacity=".28" fill="none"><path d="M120 460v30M180 460v30M240 460v30M700 452v28M760 452v28"/></g>`;
  } else if (scene === 'city') {
    terrain = `
      <path d="M0 372 Q180 320 360 362 T720 346 T900 372 V520 H0Z" fill="${p.far}" opacity=".35"/>
      <g fill="${p.near}" opacity=".88">
        <rect x="30" y="292" width="58" height="170"/><rect x="98" y="250" width="44" height="212"/>
        <rect x="152" y="318" width="70" height="144"/><rect x="234" y="220" width="50" height="242"/>
        <rect x="296" y="286" width="78" height="176"/><rect x="386" y="260" width="48" height="202"/>
        <rect x="446" y="312" width="66" height="150"/><rect x="526" y="196" width="54" height="266"/>
        <rect x="592" y="276" width="80" height="186"/><rect x="684" y="238" width="46" height="224"/>
        <rect x="742" y="304" width="92" height="158"/>
      </g>
      <g fill="${p.accent}" opacity=".55"><rect x="110" y="272" width="6" height="8"/><rect x="126" y="292" width="6" height="8"/><rect x="246" y="242" width="6" height="8"/><rect x="262" y="268" width="6" height="8"/><rect x="540" y="218" width="6" height="8"/><rect x="556" y="246" width="6" height="8"/><rect x="700" y="260" width="6" height="8"/></g>
      <rect y="450" width="900" height="70" fill="${p.water}" opacity=".7"/>
      <g stroke="#fff" stroke-width="1.5" opacity=".25"><path d="M80 478h120M300 492h160M620 482h180"/></g>`;
  } else if (scene === 'desert') {
    terrain = `
      <path d="M0 350 Q190 290 370 346 T740 320 T900 350 V520 H0Z" fill="${p.far}" opacity=".85"/>
      <path d="M0 400 Q220 320 440 398 T900 372 V520 H0Z" fill="${p.mid}" opacity=".92"/>
      <path d="M0 474 Q240 390 480 462 T900 438 V520 H0Z" fill="${p.near}"/>
      <path d="M0 474 Q240 390 480 462" fill="none" stroke="${p.accent}" stroke-width="2" opacity=".5"/>
      <g fill="${p.near}" opacity=".55"><path d="M688 450v-72h5v72z"/><path d="M690 380q-22-8-30-28M690 390q24-6 32-24"/></g>`;
  } else if (scene === 'forest') {
    terrain = `
      <path d="M0 330 Q160 280 330 316 T650 300 T900 330 V520 H0Z" fill="${p.far}" opacity=".7"/>
      <path d="M0 392 Q180 338 360 380 T740 366 T900 396 V520 H0Z" fill="${p.mid}" opacity=".8"/>
      <g fill="${p.near}" opacity=".9">
        <path d="M80 438l40-120 40 120zM70 416h100l-18-50H88z"/>
        <path d="M196 454l45-142 45 142zM184 426h114l-22-54h-70z"/>
        <path d="M662 444l38-116 38 116zM652 420h96l-18-48h-60z"/>
        <path d="M776 462l44-136 44 136zM764 434h112l-22-52h-68z"/>
      </g>
      <path d="M0 486 Q220 450 440 478 T900 470 V520 H0Z" fill="${p.shore}" opacity=".85"/>`;
  } else {
    // grassland
    terrain = `
      <path d="M0 330 Q190 274 380 316 T740 296 T900 330 V520 H0Z" fill="${p.far}" opacity=".6"/>
      <path d="M0 392 Q220 330 440 380 T900 356 V520 H0Z" fill="${p.mid}" opacity=".75"/>
      <path d="M0 448 Q260 400 520 440 T900 424 V520 H0Z" fill="${p.shore}" opacity=".9"/>
      <g transform="translate(640 400)" fill="#f7f2e7" stroke="${p.near}" stroke-width="2"><path d="M0 34q8-30 40-30t40 30z"/><rect x="12" y="34" width="56" height="3"/></g>
      <g stroke="${p.near}" stroke-width="1.5" opacity=".35"><path d="M80 488q6-22 22-26M102 488q-4-18 8-28M760 486q6-20 20-24"/></g>`;
  }

  return `<svg class="${className}" viewBox="0 0 900 520" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <linearGradient id="sky${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.skyA}"/><stop offset=".72" stop-color="${p.skyB}"/><stop offset="1" stop-color="${p.skyB}"/></linearGradient>
      <linearGradient id="water${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.water}" stop-opacity=".85"/><stop offset="1" stop-color="${p.near}" stop-opacity=".7"/></linearGradient>
      <linearGradient id="fade${id}" x1="0" y1="0" x2="0" y2="1"><stop offset=".45" stop-color="#14251c" stop-opacity="0"/><stop offset="1" stop-color="#14251c" stop-opacity=".52"/></linearGradient>
      <radialGradient id="glow${id}"><stop offset="0" stop-color="${p.sun}" stop-opacity=".85"/><stop offset="1" stop-color="${p.sun}" stop-opacity="0"/></radialGradient>
    </defs>
    <rect width="900" height="520" fill="url(#sky${id})"/>
    <circle cx="${sunX}" cy="${sunY}" r="92" fill="url(#glow${id})"/>
    <circle cx="${sunX}" cy="${sunY}" r="38" fill="${p.sun}" opacity=".92"/>
    <g opacity=".22" fill="#ffffff"><ellipse cx="240" cy="124" rx="92" ry="20"/><ellipse cx="300" cy="112" rx="58" ry="16"/><ellipse cx="710" cy="196" rx="70" ry="14"/></g>
    ${terrain}
    ${mist}
    ${birds}
    <rect width="900" height="520" fill="url(#fade${id})"/>
  </svg>`;
}

export function sceneForDestination(destOrId) {
  if (typeof destOrId === 'string') {
    const d = getDestination(destOrId);
    return d ? { scene: d.scene, variant: hashStr(d.id) } : { scene: 'city', variant: hashStr(destOrId) };
  }
  return destOrId ? { scene: destOrId.scene || destOrId.gradient, variant: hashStr(destOrId.id || destOrId.name) } : { scene: 'city', variant: 1 };
}

/* ------------------------------------------------------------------ */
/* Toast / Modal                                                       */
/* ------------------------------------------------------------------ */

export function toast(message, type = 'success', action) {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = 'toast ' + type;
  const icon = type === 'error' ? 'alert' : type === 'warn' ? 'info' : 'check-circle';
  el.innerHTML = `${ic(icon)}<span>${esc(message)}</span>${action ? `<button class="toast-action" data-toast-action>${esc(action.label)}</button>` : ''}`;
  root.appendChild(el);
  if (action) el.querySelector('[data-toast-action]').addEventListener('click', () => { action.onClick?.(); el.remove(); });
  setTimeout(() => { el.style.opacity = '0'; el.style.transform = 'translateY(8px)'; el.style.transition = '.25s'; setTimeout(() => el.remove(), 260); }, 3300);
}

export function modalShell({ title, subtitle = '', body = '', footer = '', size = '', icon = '' }) {
  return `<div class="modal-backdrop">
    <div class="modal ${size}" role="dialog" aria-modal="true" aria-label="${escAttr(title)}">
      <div class="modal-head">
        ${icon ? `<span class="feature-ic" style="margin:0;width:38px;height:38px;border-radius:11px">${ic(icon)}</span>` : ''}
        <div><h3>${esc(title)}</h3>${subtitle ? `<p>${esc(subtitle)}</p>` : ''}</div>
        <button type="button" class="ic-btn" data-close aria-label="关闭">${ic('x')}</button>
      </div>
      <div class="modal-body">${body}</div>
      ${footer ? `<div class="modal-foot">${footer}</div>` : ''}
    </div>
  </div>`;
}

export function openModal(html, { onClose = null, stack = false } = {}) {
  const root = document.getElementById('modal-root');
  if (!root) return null;
  if (!stack && S.modals.length) {
    while (S.modals.length) {
      const m = S.modals.pop();
      m.el.remove();
      m.onClose?.();
    }
  }
  const wrap = document.createElement('div');
  wrap.innerHTML = html.trim();
  const el = wrap.firstElementChild;
  if (!el) return null;
  // 多层弹窗 z-index
  el.style.zIndex = String(100 + S.modals.length);
  root.appendChild(el);
  document.body.style.overflow = 'hidden';
  const close = () => closeModal(el);
  el.addEventListener('click', (e) => {
    if (e.target === el || e.target.closest('[data-close]')) {
      e.preventDefault();
      close();
    }
  });
  S.modals.push({ el, onClose });
  return el;
}

export function closeModal(el = null) {
  const stack = S.modals;
  if (!stack.length) return;
  let idx = stack.length - 1;
  if (el) {
    const found = stack.findIndex((m) => m.el === el);
    if (found >= 0) idx = found;
  }
  const [m] = stack.splice(idx, 1);
  m.el.remove();
  m.onClose?.();
  if (!stack.length) document.body.style.overflow = '';
}

export function closeAllModals() {
  while (S.modals.length) closeModal();
}

export function showConfirm({ title, text, confirm = '确认', cancel = '再想想', danger = false, icon = 'alert' }) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    const footer = `<button class="btn btn-ghost" data-cancel>${esc(cancel)}</button><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-confirm>${esc(confirm)}</button>`;
    const el = openModal(modalShell({
      title, subtitle: '', icon,
      body: `<p style="margin:0;font-size:13.5px;line-height:1.75;color:var(--ink-2)">${esc(text)}</p>`,
      footer, size: 'narrow'
    }), { onClose: () => finish(false) });
    el.querySelector('[data-cancel]').addEventListener('click', () => { finish(false); closeModal(el); });
    el.querySelector('[data-confirm]').addEventListener('click', () => { finish(true); closeModal(el); });
  });
}

export function copyText(text, success = '已复制') {
  const fallback = () => {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); toast(success); } catch (_) { toast('复制失败，请手动选择', 'error'); }
    ta.remove();
  };
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(text).then(() => toast(success)).catch(fallback);
  } else fallback();
}

/* ------------------------------------------------------------------ */
/* API                                                                 */
/* ------------------------------------------------------------------ */

export async function api(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (S.token) headers.Authorization = 'Bearer ' + S.token;
  let body = options.body;
  if (body && !(body instanceof FormData) && typeof body !== 'string') {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(body);
  }
  const res = await fetch(path, { ...options, headers, body });
  let data = null;
  try { data = await res.json(); } catch (_) {}
  if (res.status === 401) {
    clearSession(false);
    throw new Error('登录状态已过期，请重新输入昵称');
  }
  if (!res.ok) throw new Error(data?.error || '网络开小差了，请稍后再试');
  return data;
}

export function setSession(token, user) {
  S.token = token;
  S.user = user;
  if (token) localStorage.setItem('tm_token', token);
  localStorage.setItem('tm_user', JSON.stringify(user || {}));
}

export function clearSession(render = true) {
  if (S.stream) { S.stream.close(); S.stream = null; }
  S.token = '';
  S.user = null;
  S.rooms = [];
  S.room = null;
  S.role = null;
  S.view = 'home';
  S.tab = 'overview';
  S.dayId = null;
  S.online = [];
  localStorage.removeItem('tm_token');
  localStorage.removeItem('tm_user');
  history.replaceState(null, '', location.pathname);
  if (render) window.dispatchEvent(new CustomEvent('tm:need-render'));
}

export function imageUrl(path) {
  if (!path) return '';
  if (/^data:image\//.test(path) || /^https?:\/\//.test(path)) return path;
  if (!S.room) return '';
  return '/api/rooms/' + encodeURIComponent(S.room.id) + '/images?path=' + encodeURIComponent(path) + '&token=' + encodeURIComponent(S.token);
}

export function compressImageFile(file, max = 1400, quality = 0.78) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('image/')) return reject(new Error('请选择图片文件'));
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('图片读取失败'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('图片格式不支持'));
      img.onload = () => {
        const ratio = Math.min(1, max / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * ratio));
        canvas.height = Math.max(1, Math.round(img.height * ratio));
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export function extractPalette(dataUrl, count = 5) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onerror = () => resolve([]);
    img.onload = () => {
      try {
        const size = 64;
        const canvas = document.createElement('canvas');
        canvas.width = size; canvas.height = size;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, size, size);
        const data = ctx.getImageData(0, 0, size, size).data;
        const buckets = new Map();
        for (let i = 0; i < data.length; i += 16) {
          const r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3];
          if (a < 180 || r > 245 && g > 245 && b > 245) continue;
          const key = [Math.round(r / 32), Math.round(g / 32), Math.round(b / 32)].join(',');
          const cur = buckets.get(key) || { r: 0, g: 0, b: 0, n: 0 };
          cur.r += r; cur.g += g; cur.b += b; cur.n++;
          buckets.set(key, cur);
        }
        const list = [...buckets.values()].filter((v) => v.n >= 3).sort((a, b) => b.n - a.n).slice(0, count);
        const hex = (v) => '#' + [v.r, v.g, v.b].map((n) => Math.round(n / v.n).toString(16).padStart(2, '0')).join('');
        resolve(list.map(hex));
      } catch (_) { resolve([]); }
    };
    img.src = dataUrl;
  });
}

export async function uploadRoomImage(dataUrl, kind) {
  if (!S.room) throw new Error('旅程未加载');
  const data = await api('/api/rooms/' + encodeURIComponent(S.room.id) + '/images', {
    method: 'POST',
    body: { dataUrl, kind }
  });
  return data;
}

/* ------------------------------------------------------------------ */
/* 费用计算                                                            */
/* ------------------------------------------------------------------ */

export function expenseShares(expense) {
  const amount = Number(expense.amount) || 0;
  const participants = (expense.participantIds || []).filter(Boolean);
  if (expense.splitType === 'personal') return { [expense.payerId]: amount };
  if (!participants.length) return {};
  if (expense.splitType === 'custom' && expense.shares && typeof expense.shares === 'object') {
    const result = {};
    let total = 0;
    participants.forEach((id) => { const v = Math.max(0, Number(expense.shares[id]) || 0); result[id] = v; total += v; });
    if (total > 0 && Math.abs(total - amount) > 0.01) {
      participants.forEach((id) => { result[id] = Math.round(result[id] * amount / total * 100) / 100; });
    }
    return result;
  }
  const each = Math.round(amount / participants.length * 100) / 100;
  const result = {};
  participants.forEach((id) => { result[id] = each; });
  const diff = Math.round((amount - Object.values(result).reduce((a, b) => a + b, 0)) * 100) / 100;
  if (participants.length) result[participants[participants.length - 1]] = Math.round((result[participants[participants.length - 1]] + diff) * 100) / 100;
  return result;
}

export function expenseStats(room) {
  const total = room.expenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);
  const shared = room.expenses.filter((e) => e.splitType !== 'personal').reduce((s, e) => s + (Number(e.amount) || 0), 0);
  const personal = total - shared;
  const paid = {}, owed = {};
  room.members.forEach((m) => { paid[m.id] = 0; owed[m.id] = 0; });
  for (const exp of room.expenses) {
    if (paid[exp.payerId] !== undefined) paid[exp.payerId] += Number(exp.amount) || 0;
    const shares = expenseShares(exp);
    for (const [id, v] of Object.entries(shares)) if (owed[id] !== undefined) owed[id] += v;
  }
  const me = S.user?.id;
  return {
    total, shared, personal,
    perCapita: room.members.length ? shared / room.members.length : 0,
    myPaid: me ? paid[me] || 0 : 0,
    myOwed: me ? owed[me] || 0 : 0,
    myBalance: me ? (paid[me] || 0) - (owed[me] || 0) : 0,
    paid, owed
  };
}

export function categoryTotals(room) {
  const totals = {};
  for (const key of Object.keys(EXPENSE_CATS)) totals[key] = 0;
  for (const exp of room.expenses) {
    if (exp.splitType === 'personal') continue;
    totals[exp.category] = (totals[exp.category] || 0) + (Number(exp.amount) || 0);
  }
  return totals;
}

export function dayExpenses(room, date) {
  return room.expenses.filter((e) => e.date === date);
}

export function settlementOf(room) {
  const balances = {};
  room.members.forEach((m) => { balances[m.id] = 0; });
  for (const exp of room.expenses) {
    const amount = Number(exp.amount) || 0;
    if (balances[exp.payerId] !== undefined) balances[exp.payerId] += amount;
    const shares = expenseShares(exp);
    for (const [id, v] of Object.entries(shares)) if (balances[id] !== undefined) balances[id] -= v;
  }
  Object.keys(balances).forEach((id) => { balances[id] = Math.round(balances[id] * 100) / 100; });
  const creditors = Object.entries(balances).filter(([, v]) => v > 0.01).map(([id, amount]) => ({ id, amount })).sort((a, b) => b.amount - a.amount);
  const debtors = Object.entries(balances).filter(([, v]) => v < -0.01).map(([id, amount]) => ({ id, amount: -amount })).sort((a, b) => b.amount - a.amount);
  const transfers = [];
  let i = 0, j = 0;
  while (i < creditors.length && j < debtors.length) {
    const c = creditors[i], d = debtors[j];
    const amount = Math.round(Math.min(c.amount, d.amount) * 100) / 100;
    if (amount > 0.01) transfers.push({ from: d.id, to: c.id, amount });
    c.amount = Math.round((c.amount - amount) * 100) / 100;
    d.amount = Math.round((d.amount - amount) * 100) / 100;
    if (c.amount <= 0.01) i++;
    if (d.amount <= 0.01) j++;
  }
  return { balances, transfers };
}

export function fmtClock(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
