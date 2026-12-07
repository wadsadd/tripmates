'use strict';

/**
 * 同行 TripMates — 多人实时协作旅行规划
 * 纯 Node.js 服务：REST + SSE 实时同步 + JSON 持久化 + 天气/地点代理
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { URL } = require('url');

function loadDotEnv() {
  try {
    const file = path.join(__dirname, '.env');
    if (!fs.existsSync(file)) return;
    for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      const idx = line.indexOf('=');
      if (idx < 1) continue;
      const key = line.slice(0, idx).trim();
      let value = line.slice(idx + 1).trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      if (!process.env[key]) process.env[key] = value;
    }
  } catch (err) {
    console.warn('[env] load failed:', err.message);
  }
}
loadDotEnv();

let DESTINATIONS = [];
try {
  DESTINATIONS = require('./shared/destinations.js');
  if (!Array.isArray(DESTINATIONS)) DESTINATIONS = [];
} catch (err) {
  console.warn('[data] destinations.js not ready:', err.message);
}

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const SHARED_DIR = path.join(ROOT, 'shared');
// 生产环境把 DATA_DIR 指向持久卷（例如 /data），数据会跨部署/重启保留。
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, 'data');
const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const DB_BAK = DB_FILE + '.bak';
const MAX_BACKUPS = 30;
const PORT = Number(process.env.PORT || 3123);
const HOST = process.env.HOST || '0.0.0.0';

// 免费长期方案：Supabase REST 存储（无需 npm 依赖）。
// 配置后数据保存在 Supabase，Render/Koyeb 等免费 Web 服务即使重启也不会丢。
const SUPABASE_URL = String(process.env.SUPABASE_URL || '').replace(/\/$/, '');
const SUPABASE_KEY = String(process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || '');
const SUPABASE_TABLE = process.env.SUPABASE_TABLE || 'tripmates_state';
const SUPABASE_STATE_ID = process.env.SUPABASE_STATE_ID || 'main';
const AMAP_JS_KEY = process.env.AMAP_JS_KEY || '';
const AMAP_SECURITY_CODE = process.env.AMAP_SECURITY_CODE || '';
const SUPABASE_STORAGE_BUCKET = process.env.SUPABASE_STORAGE_BUCKET || 'trip-images';
const REMOTE_DB = !!(SUPABASE_URL && SUPABASE_KEY);
if (SUPABASE_URL && !SUPABASE_KEY) console.warn('[db] SUPABASE_URL 已配置但缺少 SUPABASE_SERVICE_ROLE_KEY，继续使用本地文件');
if (!SUPABASE_URL && SUPABASE_KEY) console.warn('[db] SUPABASE_SERVICE_ROLE_KEY 已配置但缺少 SUPABASE_URL，继续使用本地文件');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(BACKUP_DIR, { recursive: true });

/* ------------------------------------------------------------------ */
/* 基础工具                                                            */
/* ------------------------------------------------------------------ */

const uid = (n = 8) => crypto.randomBytes(n).toString('hex');
const nowISO = () => new Date().toISOString();
const AVATAR_COLORS = ['#5B8DEF', '#F2994A', '#27AE88', '#EB6F92', '#8B7CF6', '#E0A93B', '#3AA6B9', '#D97757'];
const CATEGORY_LABELS = {
  transport: '交通', stay: '住宿', food: '餐饮', ticket: '门票', shopping: '购物', other: '其他'
};

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function text(value, max = 300, fallback = '') {
  if (value === null || value === undefined) return fallback;
  const out = String(value).replace(/\u0000/g, '').trim();
  return out.slice(0, max) || fallback;
}

function safeDate(value, fallback = '') {
  const s = text(value, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z')) ? s : fallback;
}

function number(value, min, max, fallback = 0) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n * 100) / 100));
}

function isoAddDays(dateStr, delta) {
  const d = new Date(dateStr + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

function dateDiffInclusive(start, end) {
  const a = Date.parse(start + 'T00:00:00Z');
  const b = Date.parse(end + 'T00:00:00Z');
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return 1;
  return Math.min(30, Math.floor((b - a) / 86400000) + 1);
}

function code6() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) out += alphabet[crypto.randomInt(alphabet.length)];
  return out;
}

function pickColor(seed) {
  let n = 0;
  for (const ch of String(seed)) n = (n + ch.charCodeAt(0)) % 997;
  return AVATAR_COLORS[n % AVATAR_COLORS.length];
}

function validId(id) {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(id);
}

function escapeCsv(v) {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

/* ------------------------------------------------------------------ */
/* 数据库                                                              */
/* ------------------------------------------------------------------ */

let db = { users: {}, sessions: {}, rooms: {}, meta: { createdAt: nowISO() } };

function normalizeDb(parsed) {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('数据库格式不正确');
  return {
    users: parsed.users && typeof parsed.users === 'object' ? parsed.users : {},
    sessions: parsed.sessions && typeof parsed.sessions === 'object' ? parsed.sessions : {},
    rooms: parsed.rooms && typeof parsed.rooms === 'object' ? parsed.rooms : {},
    meta: parsed.meta && typeof parsed.meta === 'object' ? parsed.meta : { createdAt: nowISO() }
  };
}

function backupFiles() {
  try {
    return fs.readdirSync(BACKUP_DIR)
      .filter((f) => /^db-\d{4}-\d{2}-\d{2}\.json$/.test(f))
      .sort()
      .reverse();
  } catch (_) { return []; }
}

function loadDb() {
  const candidates = [DB_FILE, DB_BAK, ...backupFiles().map((f) => path.join(BACKUP_DIR, f))];
  for (const file of candidates) {
    if (!fs.existsSync(file)) continue;
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      db = normalizeDb(parsed);
      if (file !== DB_FILE) {
        console.warn('[db] main file unavailable, recovered from:', file);
        try { fs.copyFileSync(file, DB_FILE); } catch (_) {}
      }
      Object.values(db.rooms).forEach(ensureRoomFeatures);
      console.log('[db] loaded:', file, 'rooms=' + Object.keys(db.rooms).length);
      return;
    } catch (err) {
      console.error('[db] invalid file:', file, err.message);
      if (file === DB_FILE) {
        try { fs.renameSync(DB_FILE, DB_FILE + '.broken-' + Date.now()); } catch (_) {}
      }
    }
  }
  console.warn('[db] no valid database found, starting fresh');
}

function pruneBackups() {
  try {
    const files = backupFiles();
    for (const name of files.slice(MAX_BACKUPS)) {
      try { fs.unlinkSync(path.join(BACKUP_DIR, name)); } catch (_) {}
    }
  } catch (_) {}
}

function dailySnapshot() {
  try {
    const name = 'db-' + nowISO().slice(0, 10) + '.json';
    const dest = path.join(BACKUP_DIR, name);
    if (!fs.existsSync(dest)) {
      fs.copyFileSync(DB_FILE, dest);
      pruneBackups();
    }
  } catch (err) {
    console.error('[db] daily backup failed:', err.message);
  }
}

let saveTimer = null;
let lastSaveError = '';
function saveDb(immediate = true) {
  const write = () => {
    try {
      db.meta = db.meta || {};
      db.meta.lastSavedAt = nowISO();
      if (fs.existsSync(DB_FILE)) {
        try { fs.copyFileSync(DB_FILE, DB_BAK); } catch (_) {}
      }
      const tmp = DB_FILE + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(db), { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(tmp, DB_FILE);
      try { fs.chmodSync(DB_FILE, 0o600); } catch (_) {}
      dailySnapshot();
      lastSaveError = '';
    } catch (err) {
      lastSaveError = err.message;
      console.error('[db] save failed:', err.message);
    }
    if (REMOTE_DB) return queueRemoteSave(JSON.stringify(db));
    return Promise.resolve(true);
  };
  if (immediate) {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = null;
    return write();
  }
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    write();
  }, 120);
  return Promise.resolve(false);
}

function remoteHeaders(extra = {}) {
  return {
    apikey: SUPABASE_KEY,
    Authorization: 'Bearer ' + SUPABASE_KEY,
    ...extra
  };
}

async function remoteRequest(path, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(SUPABASE_URL + '/rest/v1/' + SUPABASE_TABLE + path, {
      ...options,
      signal: controller.signal,
      headers: remoteHeaders(options.headers || {})
    });
    const body = await res.text();
    if (!res.ok) {
      if (res.status === 404 || /PGRST205|relation .* does not exist/i.test(body)) {
        throw new Error('Supabase 表 ' + SUPABASE_TABLE + ' 不存在，请先执行 DEPLOY.md 中的建表 SQL');
      }
      throw new Error('Supabase ' + res.status + ': ' + body.slice(0, 160));
    }
    return body ? JSON.parse(body) : null;
  } finally {
    clearTimeout(timer);
  }
}

async function remoteLoadDb() {
  const rows = await remoteRequest('?select=data&id=eq.' + encodeURIComponent(SUPABASE_STATE_ID) + '&limit=1');
  if (Array.isArray(rows) && rows[0]?.data) return rows[0].data;
  // 主记录缺失时尝试最近的每日快照
  const backups = await remoteRequest('?select=data&id=like.' + encodeURIComponent(SUPABASE_STATE_ID + ':backup:%') + '&order=id.desc&limit=1');
  if (Array.isArray(backups) && backups[0]?.data) {
    console.warn('[db] Supabase main state missing, restored from latest snapshot');
    return backups[0].data;
  }
  return null;
}

let remoteSaveChain = Promise.resolve();
let remoteBackupDate = '';

async function remoteSaveSnapshot(snapshot) {
  const data = JSON.parse(snapshot);
  const now = nowISO();
  await remoteRequest('?on_conflict=id', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify([{ id: SUPABASE_STATE_ID, data, updated_at: now }])
  });
  const today = now.slice(0, 10);
  if (remoteBackupDate !== today) {
    remoteBackupDate = today;
    await remoteRequest('?on_conflict=id', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Prefer: 'resolution=ignore-duplicates,return=minimal' },
      body: JSON.stringify([{ id: SUPABASE_STATE_ID + ':backup:' + today, data, updated_at: now }])
    });
  }
}

function queueRemoteSave(snapshot) {
  remoteSaveChain = remoteSaveChain
    .then(() => remoteSaveSnapshot(snapshot))
    .catch((err) => {
      lastSaveError = 'Supabase: ' + err.message;
      console.error('[db] Supabase save failed:', err.message);
    });
  return remoteSaveChain;
}

function ensureRoomFeatures(room) {
  if (!room) return room;
  if (!Array.isArray(room.checkins)) room.checkins = [];
  if (!room.photos || typeof room.photos !== 'object') room.photos = { inspiration: [], results: [] };
  if (!Array.isArray(room.photos.inspiration)) room.photos.inspiration = [];
  if (!Array.isArray(room.photos.results)) room.photos.results = [];
  return room;
}

function publicUser(user) {
  if (!user) return { id: 'unknown', name: '旅伴', color: '#5B8DEF' };
  return { id: user.id, name: user.name, color: user.color };
}

function makeMember(user, role = 'member') {
  return { ...publicUser(user), role, joinedAt: nowISO() };
}

function syncMemberProfiles(room) {
  for (const member of room.members) {
    const user = db.users[member.id];
    if (user) {
      member.name = user.name;
      member.color = user.color;
    }
  }
}

/* ------------------------------------------------------------------ */
/* 行程默认结构 & 演示数据                                             */
/* ------------------------------------------------------------------ */

const SHARED_LUGGAGE = [
  ['急救包', '药品', 1], ['创可贴 / 碘伏棉签', '药品', 1], ['纸巾 & 湿巾', '应急物品', 2],
  ['充电宝', '电子设备', 1], ['多口充电器 / 插线板', '电子设备', 1], ['垃圾袋', '应急物品', 1],
  ['雨伞 / 一次性雨衣', '应急物品', 1], ['小零食补给', '当地必备', 1], ['蓝牙小音箱', '电子设备', 1],
  ['扑克牌 / 桌游', '当地必备', 1]
];

const DEFAULT_DOCS = [
  { name: '身份证', note: '出发前检查有效期' },
  { name: '学生证 / 优惠证件', note: '景区门票可能半价' },
  { name: '酒店 / 民宿预订确认单', note: '截图保存到相册' },
  { name: '交通票据 / 电子客票', note: '提前值机或取票' },
  { name: '旅行保险单', note: '记录保单号与救援电话' }
];

const DEFAULT_REMINDERS = [
  { title: '确认住宿与交通预订', offset: 7 },
  { title: '查看目的地天气，调整穿搭', offset: 3 },
  { title: '下载离线地图与电子票据', offset: 1 },
  { title: '给设备充满电，设置闹钟', offset: 0 }
];

function newLuggageItem(name, category, qty, createdBy = 'system') {
  return {
    id: uid(6), name, category, qty: number(qty, 1, 99, 1), done: false,
    note: '', createdBy, createdAt: nowISO()
  };
}

function newActivity(input = {}, createdBy = 'system') {
  return {
    id: uid(8),
    title: text(input.title, 80, '未命名地点'),
    type: ['景点', '餐厅', '住宿', '交通', '购物', '其他'].includes(input.type) ? input.type : '景点',
    time: /^\d{2}:\d{2}$/.test(input.time || '') ? input.time : '09:00',
    duration: number(input.duration, 10, 720, 90),
    lat: number(input.lat, -90, 90, 0) || null,
    lng: number(input.lng, -180, 180, 0) || null,
    coordinateSystem: 'GCJ-02',
    amapPoiId: text(input.amapPoiId, 80, ''),
    city: text(input.city, 40, ''),
    adcode: text(input.adcode, 12, ''),
    poiType: text(input.poiType, 80, ''),
    address: text(input.address, 160, ''),
    photo: text(input.photo, 240, ''),
    photoPalette: Array.isArray(input.photoPalette) ? input.photoPalette.slice(0, 6).map((c) => /^#[0-9a-fA-F]{6}$/.test(c) ? c : '').filter(Boolean) : [],
    cost: number(input.cost, 0, 1000000, 0),
    ticket: number(input.ticket, 0, 1000000, 0),
    reservation: text(input.reservation, 120, ''),
    closed: text(input.closed, 80, ''),
    note: text(input.note, 500, ''),
    warn: text(input.warn, 300, ''),
    createdBy,
    createdAt: nowISO()
  };
}

function newDay(date, index = 0, title = '') {
  return {
    id: uid(7), date, title: title || `第 ${index + 1} 天`, theme: '',
    notes: '', warnings: [], transportMode: 'walk',
    todos: [
      { id: uid(5), text: '出门前检查随身物品', done: false },
      { id: uid(5), text: '给手机和充电宝充电', done: false }
    ],
    activities: []
  };
}

function defaultPrep(destination) {
  const start = '';
  const docs = DEFAULT_DOCS.map((d) => ({
    id: uid(6), name: d.name, note: d.note, done: false, createdAt: nowISO()
  }));
  return {
    documents: docs,
    reminders: DEFAULT_REMINDERS.map((r) => ({
      id: uid(6), title: r.title, date: start, done: false, note: `出发前 ${r.offset} 天`, offset: r.offset
    })),
    taboos: destination?.taboos ? [...destination.taboos] : [
      '尊重当地少数民族风俗，进入寺庙不穿短裙短裤。',
      '高原地区避免剧烈运动，第一天不要洗澡。',
      '景区周边谨慎购买“特产”，先问清价格再下单。'
    ],
    tips: destination?.tips ? [...destination.tips] : [
      '热门餐厅提前在小程序取号，避开 12:00 与 18:30 高峰。',
      '把身份证、预订截图集中放在一个相册里，随用随取。',
      '每天留 20% 的机动时间，别把行程排太满。'
    ],
    foods: destination?.foods ? [...destination.foods] : ['当地早餐', '特色小吃', '时令水果']
  };
}

function makeRoom({ owner, title, destination, destinationId, startDate, endDate, budget, travelers, vibe, autoPlan, isDemo = false }) {
  const start = safeDate(startDate, isoAddDays(new Date().toISOString().slice(0, 10), 21));
  const count = Math.max(1, dateDiffInclusive(start, safeDate(endDate, isoAddDays(start, 3))));
  const end = safeDate(endDate, isoAddDays(start, count - 1));
  const id = isDemo ? 'demo-room' : uid(10);
  const members = [makeMember(owner, 'owner')];
  const room = {
    id,
    code: isDemo ? 'DALI66' : code6(),
    title: text(title, 80, destination ? `去${destination.name}，吹吹风` : '我们的新旅程'),
    destination: text(destination?.name || '待定目的地', 40),
    destinationId: destination?.id || text(destinationId, 40, ''),
    region: text(destination?.region || '', 30),
    center: destination?.center || { lat: 30.5, lng: 104.0 },
    scene: destination?.scene || 'city',
    sceneName: destination?.sceneName || '城市漫步',
    intro: destination?.intro || '一起出发，把想去的地方慢慢走完。',
    cover: destination?.gradient || 'city',
    vibe: text(vibe, 20, '轻松漫游'),
    startDate: start,
    endDate: end,
    currency: 'CNY',
    ownerId: owner.id,
    members,
    createdAt: nowISO(),
    updatedAt: nowISO(),
    version: 1,
    archived: false,
    isDemo,
    meta: {
      budget: number(budget, 0, 100000000, (destination?.budgetPerDay || 450) * count * Math.max(1, travelers || members.length)),
      travelers: number(travelers, 1, 30, Math.max(1, members.length)),
      meetPoint: '',
      emergency: '',
      notes: destination?.weatherNote || '',
      travelStyle: vibe || '轻松漫游'
    },
    days: [],
    luggage: { shared: [], personal: {} },
    expenses: [],
    prep: defaultPrep(destination),
    checkins: [],
    photos: { inspiration: [], results: [] },
    logs: []
  };
  for (let i = 0; i < count; i++) room.days.push(newDay(isoAddDays(start, i), i));
  room.luggage.shared = SHARED_LUGGAGE.map(([name, cat, qty]) => newLuggageItem(name, cat, qty, owner.id));
  for (const m of members) room.luggage.personal[m.id] = [];
  const offsetDays = Math.max(1, Math.round((Date.parse(start) - Date.now()) / 86400000));
  room.prep.reminders = room.prep.reminders.map((r, i) => {
    const off = DEFAULT_REMINDERS[i]?.offset ?? 1;
    return { ...r, date: isoAddDays(start, -off), title: `${r.title}（提前 ${off} 天）` };
  });
  if (autoPlan && destination) fillPlan(room, destination);
  return room;
}

function isNightSpot(spot) {
  const h = Number(String(spot.time || '').slice(0, 2));
  return h >= 18 || /夜景|日落|夜市|灯光/.test(String(spot.title || spot.name || ''));
}

function fillPlan(room, destination) {
  const pool = Array.isArray(destination.attractions) ? destination.attractions : [];
  if (!pool.length) return room;
  const hotels = pool.filter((p) => p.type === '住宿');
  const restaurants = pool.filter((p) => p.type === '餐厅');
  const sights = pool.filter((p) => p.type !== '住宿' && p.type !== '餐厅');
  const dayCount = room.days.length;
  const base = Math.floor(sights.length / dayCount);
  let rem = sights.length % dayCount;
  const perDay = Array.from({ length: dayCount }, () => {
    const add = rem > 0 ? 1 : 0;
    if (rem > 0) rem--;
    return Math.min(3, base + add);
  });
  let si = 0, ri = 0;
  room.days.forEach((day, di) => {
    const acts = [];
    if (di === 0 && hotels.length) {
      const hotel = hotels[0];
      acts.push(newActivity({ ...hotel, title: hotel.title || hotel.name, type: '住宿', time: '15:00', duration: 60, note: hotel.note || '先放行李，轻装出门。' }, room.ownerId));
    }
    for (let k = 0; k < perDay[di] && si < sights.length; k++) {
      const spot = sights[si++];
      acts.push(newActivity({
        ...spot,
        title: spot.title || spot.name,
        time: isNightSpot(spot) ? spot.time : (k === 0 ? '09:30' : k === 1 ? '14:00' : '20:00'),
        duration: spot.duration || 100
      }, room.ownerId));
    }
    if (restaurants.length) {
      if (ri < restaurants.length) {
        const r = restaurants[ri++];
        acts.push(newActivity({ ...r, title: r.title || r.name, type: '餐厅', time: '18:30', duration: r.duration || 75 }, room.ownerId));
      } else {
        acts.push(newActivity({
          title: '本地小馆 · 自由觅食', type: '餐厅', time: '18:30', duration: 75,
          lat: destination.center?.lat, lng: destination.center?.lng,
          address: destination.name, cost: 80,
          note: '留一顿不赶时间的晚饭，问问民宿老板或司机，往往比攻略店更好吃。'
        }, room.ownerId));
      }
    }
    if (di === dayCount - 1 && dayCount > 1) {
      acts.push(newActivity({
        title: '返程 / 自由活动', type: '交通', time: '16:30', duration: 60,
        lat: destination.center?.lat, lng: destination.center?.lng,
        address: destination.name + ' · 返程', cost: 0,
        note: '根据返程时间提前收拾行李，给去机场 / 车站留出机动时间。'
      }, room.ownerId));
    }
    if (!acts.length) {
      acts.push(newActivity({
        title: '自由探索', type: '景点', time: '10:00', duration: 180,
        lat: destination.center?.lat, lng: destination.center?.lng,
        address: destination.name,
        note: '这一天留白，睡到自然醒，在住处附近随便走走。'
      }, room.ownerId));
    }
    day.activities = acts.sort((a, b) => a.time.localeCompare(b.time));
    day.theme = acts.filter((a) => a.type === '景点').map((a) => a.title).slice(0, 2).join(' · ') || '自由探索';
    day.title = 'Day ' + (di + 1) + ' · ' + day.theme;
  });
  return room;
}

function buildCustomDestination(input) {
  const name = text(input?.name, 40, '');
  if (!name) return null;
  const region = text(input?.region, 40, '自定义路线');
  const allowedScenes = ['lake', 'mountain', 'ancient', 'city', 'sea', 'desert', 'forest', 'snow', 'grassland', 'plateau'];
  const scene = allowedScenes.includes(input?.scene) ? input.scene : 'mountain';
  const sceneNames = {
    lake: '湖光水色', mountain: '山野远行', ancient: '古城慢游', city: '城市漫步', sea: '海岸吹风',
    desert: '大漠公路', forest: '森林秘境', snow: '雪山高原', grassland: '草原牧场', plateau: '高原雪山'
  };
  const fallback = /云南|昆明|大理|丽江|香格里拉/.test(name + region) ? { lat: 25.35, lng: 100.5 } : { lat: 30.5, lng: 104.0 };
  const lat = Number.isFinite(Number(input?.center?.lat)) ? number(input.center.lat, -90, 90, fallback.lat) : fallback.lat;
  const lng = Number.isFinite(Number(input?.center?.lng)) ? number(input.center.lng, -180, 180, fallback.lng) : fallback.lng;
  return {
    id: 'custom', name, region, center: { lat, lng }, emoji: '🧭', scene,
    sceneName: text(input?.sceneName, 40, sceneNames[scene] || '自定义路线'),
    gradient: scene, intro: text(input?.intro, 500, '按自己的节奏，把想去的城市和地点一个个串起来。'),
    bestMonths: [], budgetPerDay: number(input?.budgetPerDay, 0, 100000, 520),
    attractions: [], photoSpots: []
  };
}

function applyYunnanRoute(room, user) {
  if (room.days.length !== 7) return room;
  const plan = [
    {
      title: 'Day 1 · 昆明集合 · 翠湖老街', theme: '昆明集合 · 翠湖老街', transportMode: 'walk',
      notes: '抵达昆明后先放行李，不赶景点。晚上去老街吃过桥米线，早点休息。',
      warnings: ['昆明早晚温差大，备一件薄外套', '长水机场到市区地铁约 50 分钟'],
      acts: [
        { title: '昆明老街', type: '景点', time: '15:00', duration: 120, lat: 25.038, lng: 102.712, address: '昆明市五华区昆明老街', cost: 0, ticket: 0, note: '酒杯楼、光华街和老字号混在一起，适合第一天慢慢逛。', warn: '老街小吃价格偏高，正餐去附近居民区吃。' },
        { title: '翠湖公园', type: '景点', time: '17:30', duration: 70, lat: 25.047, lng: 102.705, address: '昆明市五华区翠湖公园', cost: 0, ticket: 0, note: '冬天有红嘴鸥，傍晚沿湖走一圈很舒服。' },
        { title: '建新园过桥米线', type: '餐厅', time: '18:40', duration: 60, lat: 25.037, lng: 102.715, address: '昆明市五华区宝善街', cost: 95, ticket: 0, note: '先放鹌鹑蛋和肉片，再放米线，汤底很烫。' }
      ]
    },
    {
      title: 'Day 2 · 昆明 → 大理 · 古城落脚', theme: '高铁转场 · 大理古城', transportMode: 'train',
      notes: '昆明站坐高铁到大理约 2 小时，中午到站后直接去古城入住。',
      warnings: ['高铁票提前买，节假日很紧张', '大理站到古城打车约 40 分钟'],
      acts: [
        { title: '昆明站 · 高铁去大理', type: '交通', time: '08:30', duration: 150, lat: 25.015, lng: 102.728, address: '昆明站', cost: 145, ticket: 0, note: '建议买 09:00 左右的车次，约 2 小时到大理。', reservation: '提前 30 分钟到站' },
        { title: '大理古城一号院', type: '住宿', time: '12:30', duration: 40, lat: 25.6903, lng: 100.1655, address: '大理古城博爱路', cost: 520, ticket: 0, note: '先放行李，院子和露台都很出片。', reservation: '已预订 · 2 间大床房' },
        { title: '大理古城', type: '景点', time: '15:00', duration: 150, lat: 25.6929, lng: 100.1614, address: '大理市古城区', cost: 0, ticket: 0, note: '从南门走到五华楼，避开主街人潮，拐进小巷看白族院子。', warn: '银器店溢价高，不懂行别冲动。' },
        { title: '段公子·大理菜', type: '餐厅', time: '18:30', duration: 80, lat: 25.6937, lng: 100.1638, address: '大理古城人民路', cost: 100, ticket: 0, note: '酸辣鱼和乳扇是招牌，两个人点小份就够。' }
      ]
    },
    {
      title: 'Day 3 · 大理环海 · 喜洲日落', theme: '龙龛日出 · 喜洲稻田', transportMode: 'drive',
      notes: '包车环洱海一天，日出、廊道、喜洲一路向东，傍晚回古城。',
      warnings: ['日出前湖边风很大，带厚外套', '喜洲粑粑认准现烤的，凉了不好吃'],
      acts: [
        { title: '龙龛码头日出', type: '景点', time: '07:10', duration: 70, lat: 25.6708, lng: 100.2036, address: '大理市龙龛村', cost: 0, ticket: 0, note: '以苍山为背景，太阳从洱海东侧升起，提前 20 分钟到。' },
        { title: '洱海生态廊道骑行', type: '景点', time: '09:10', duration: 100, lat: 25.6843, lng: 100.1937, address: '才村码头段', cost: 30, ticket: 0, note: '租共享单车即可，S 弯人少景好。', warn: '生态廊道禁止机动车，别租无牌电动车。' },
        { title: '喜洲古镇 & 麦田', type: '景点', time: '13:30', duration: 150, lat: 25.8516, lng: 100.1322, address: '大理市喜洲镇', cost: 0, ticket: 0, note: '严家大院旁的小巷比主街好逛，麦田边拍照不要踩田。' },
        { title: '喜洲破酥粑粑', type: '餐厅', time: '17:20', duration: 45, lat: 25.8495, lng: 100.1308, address: '喜洲古镇四方街', cost: 30, ticket: 0, note: '甜咸各来一个，趁热吃。' }
      ]
    },
    {
      title: 'Day 4 · 大理 → 丽江 · 古城慢逛', theme: '高铁转场 · 丽江古城', transportMode: 'train',
      notes: '上午高铁去丽江，下午在古城里慢慢走，晚上听一场纳西古乐。',
      warnings: ['丽江古城石板路拖箱子很费劲，让客栈来接行李', '古城维护费票据别丢'],
      acts: [
        { title: '大理站 · 高铁去丽江', type: '交通', time: '09:00', duration: 130, lat: 25.606, lng: 100.267, address: '大理站', cost: 80, ticket: 0, note: '约 1.5-2 小时到丽江，出站打车去古城。', reservation: '提前买好车票' },
        { title: '丽江古城花间堂', type: '住宿', time: '12:30', duration: 40, lat: 26.8728, lng: 100.2338, address: '丽江市古城区五一街', cost: 560, ticket: 0, note: '纳西老院改建，天井里种满花，出门就是五一街。', reservation: '已预订 · 纳西庭院房' },
        { title: '丽江古城', type: '景点', time: '14:30', duration: 180, lat: 26.872, lng: 100.234, address: '丽江市古城区大研古城', cost: 0, ticket: 0, note: '从大水车沿四方街慢慢走，拐进小巷才能避开人流。', warn: '酒吧街消费高，先看菜单再进。' },
        { title: '阿婆腊排骨', type: '餐厅', time: '18:30', duration: 80, lat: 26.8765, lng: 100.236, address: '丽江市古城区象山路', cost: 90, ticket: 0, note: '腊排骨火锅配水性杨花，汤底偏咸，让老板少放盐。' }
      ]
    },
    {
      title: 'Day 5 · 丽江 · 玉龙雪山', theme: '雪山 · 蓝月谷', transportMode: 'drive',
      notes: '雪山一日，早出发避开人流。海拔高，动作放慢，氧气瓶提前买。',
      warnings: ['玉龙雪山大索道票要提前抢', '海拔 4500+，不要跑跳，带氧气瓶'],
      acts: [
        { title: '玉龙雪山', type: '景点', time: '08:30', duration: 240, lat: 27.1, lng: 100.232, address: '玉龙纳西族自治县玉龙雪山', cost: 220, ticket: 100, note: '大索道上冰川公园，天气好能看到主峰。', reservation: '索道票 + 进山票提前买', warn: '山上很冷，租羽绒服或自带厚外套。' },
        { title: '蓝月谷', type: '景点', time: '13:30', duration: 90, lat: 27.0995, lng: 100.2315, address: '玉龙雪山景区内', cost: 0, ticket: 0, note: '奶蓝色湖水配雪山，晴天颜色最饱和，沿栈道走到白水台段人少。' },
        { title: '云雪丽餐厅', type: '餐厅', time: '18:30', duration: 80, lat: 26.873, lng: 100.2342, address: '丽江市古城区七一街', cost: 100, ticket: 0, note: '汽锅鸡和包浆豆腐做得清爽，露台能看到古城屋檐。' }
      ]
    },
    {
      title: 'Day 6 · 丽江 → 香格里拉', theme: '高铁转场 · 独克宗古城', transportMode: 'train',
      notes: '动车去香格里拉约 1.5 小时，下午逛独克宗，适应海拔。',
      warnings: ['香格里拉海拔 3300m，第一天不要洗澡和剧烈运动', '昼夜温差大，羽绒服随身带'],
      acts: [
        { title: '丽江站 · 动车去香格里拉', type: '交通', time: '08:30', duration: 120, lat: 26.833, lng: 100.23, address: '丽江站', cost: 75, ticket: 0, note: '丽香铁路约 1.5 小时，沿途峡谷风景很好。', reservation: '提前买好车票' },
        { title: '香格里拉藏式民宿', type: '住宿', time: '12:30', duration: 40, lat: 27.829, lng: 99.71, address: '香格里拉市独克宗古城', cost: 460, ticket: 0, note: '选有地暖的院子，晚上会很冷。', reservation: '已预订 · 藏式家庭房' },
        { title: '独克宗古城', type: '景点', time: '15:00', duration: 120, lat: 27.828, lng: 99.706, address: '香格里拉市独克宗古城', cost: 0, ticket: 0, note: '龟山公园转经筒和古城石板路，慢慢走，别急着爬坡。', warn: '高原第一天少喝酒，多喝水。' },
        { title: '藏式牦牛肉火锅', type: '餐厅', time: '18:30', duration: 90, lat: 27.827, lng: 99.708, address: '香格里拉市古城内', cost: 120, ticket: 0, note: '牦牛肉配青稞饼，汤底暖身，点微辣就好。' }
      ]
    },
    {
      title: 'Day 7 · 香格里拉 · 松赞林寺返程', theme: '松赞林寺 · 纳帕海', transportMode: 'taxi',
      notes: '上午松赞林寺，下午纳帕海环湖，傍晚去机场或回丽江。',
      warnings: ['松赞林寺殿内禁止拍照', '返程留足 2 小时，香格里拉天气多变'],
      acts: [
        { title: '松赞林寺', type: '景点', time: '09:00', duration: 150, lat: 27.868, lng: 99.708, address: '香格里拉市松赞林寺', cost: 90, ticket: 90, note: '云南最大的藏传佛教寺院，晨光里的金顶最好看。', warn: '殿内不要拍照，顺时针参观。' },
        { title: '纳帕海依拉草原', type: '景点', time: '13:30', duration: 90, lat: 27.85, lng: 99.65, address: '香格里拉市纳帕海', cost: 0, ticket: 0, note: '雨季是湖、旱季是草原，环湖自驾或包车最方便。' },
        { title: '香格里拉返程', type: '交通', time: '16:30', duration: 90, lat: 27.83, lng: 99.62, address: '迪庆香格里拉机场', cost: 60, ticket: 0, note: '去机场约 20 分钟；如果回丽江，预留 2.5 小时车程。' }
      ]
    }
  ];
  plan.forEach((item, i) => {
    const day = room.days[i];
    day.title = item.title;
    day.theme = item.theme;
    day.transportMode = item.transportMode;
    day.notes = item.notes;
    day.warnings = item.warnings;
    day.todos = [
      { id: uid(5), text: '出门前检查证件和充电宝', done: false },
      { id: uid(5), text: '确认当天交通与住宿', done: false }
    ];
    day.activities = item.acts.map((a) => newActivity(a, user.id)).sort((a, b) => a.time.localeCompare(b.time));
  });
  room.version++;
  room.updatedAt = nowISO();
  logAction(room, user, '生成了云南多城环线初稿');
  return room;
}

function logAction(room, user, summary) {
  room.logs.unshift({ id: uid(5), userId: user.id, name: user.name, color: user.color, text: summary, at: nowISO() });
  room.logs = room.logs.slice(0, 40);
}

function seedDemo() {
  const existing = db.rooms['demo-room'];
  if (existing) return;
  const users = [
    { id: 'demo-owner', name: '阿岚', color: '#5B8DEF' },
    { id: 'demo-xiaobei', name: '小北', color: '#27AE88' },
    { id: 'demo-momo', name: 'Momo', color: '#F2994A' },
    { id: 'demo-azhe', name: '阿哲', color: '#8B7CF6' }
  ];
  for (const u of users) {
    if (!db.users[u.id]) db.users[u.id] = { ...u, createdAt: nowISO() };
  }
  const start = isoAddDays(new Date().toISOString().slice(0, 10), 18);
  const dali = DESTINATIONS.find((d) => d.id === 'dali') || {
    id: 'dali', name: '大理', region: '云南', center: { lat: 25.6065, lng: 100.2676 },
    scene: 'lake', sceneName: '洱海与苍山', gradient: 'lake',
    intro: '下关风、上关花、苍山雪、洱海月。把日子过慢一点，才叫大理。',
    budgetPerDay: 480, weatherNote: '昼夜温差大，白天日晒强，早晚要加外套。',
    taboos: ['进入白族村落不要随意拍摄当地居民，先征得同意。'],
    tips: ['环洱海建议包车或租车，电动车续航有限。', '紫外线很强，防晒霜要随时补。'],
    foods: ['酸辣鱼', '烤乳扇', '喜洲粑粑', '菌子火锅']
  };
  const owner = db.users['demo-owner'];
  const room = makeRoom({
    owner, title: '去大理，吹吹洱海的风', destination: dali, destinationId: 'dali',
    startDate: start, endDate: isoAddDays(start, 3), budget: 8600, travelers: 4,
    vibe: '慢生活', autoPlan: false, isDemo: true
  });
  room.members = users.map((u, i) => ({ ...u, role: i === 0 ? 'owner' : 'member', joinedAt: nowISO() }));
  room.ownerId = 'demo-owner';
  room.meta.meetPoint = '大理凤仪机场 · 行李转盘出口';
  room.meta.emergency = '阿岚 138****6621｜民宿前台 0872-266****';
  room.meta.notes = '不赶景点，每天留一个下午发呆。环海那天早起看日出。';
  room.days = [
    newDay(isoAddDays(start, 0), 0, 'Day 1 · 初见大理'),
    newDay(isoAddDays(start, 1), 1, 'Day 2 · 环海向东'),
    newDay(isoAddDays(start, 2), 2, 'Day 3 · 双廊慢时光'),
    newDay(isoAddDays(start, 3), 3, 'Day 4 · 苍山与返程')
  ];
  room.days[0].theme = '古城落脚 · 人民路夜逛';
  room.days[0].transportMode = 'walk';
  room.days[0].notes = '落地先别急着环海，古城慢慢逛，晚上去人民路听歌。';
  room.days[0].warnings = ['古城银饰店溢价高，理性消费', '晚上酒吧街拉客较多，跟着导航走'];
  room.days[0].activities = [
    newActivity({ title: '大理古城一号院', type: '住宿', time: '15:00', duration: 50, lat: 25.6903, lng: 100.1655, address: '大理古城博爱路', cost: 0, note: '先办理入住放行李，院子很出片。', reservation: '已预订 · 2 间大床房' }, 'demo-owner'),
    newActivity({ title: '大理古城', type: '景点', time: '16:20', duration: 110, lat: 25.6929, lng: 100.1614, address: '大理市古城区', cost: 0, ticket: 0, note: '从南门走到五华楼，避开主街人潮。', warn: '古城内电瓶车喊价混乱，步行即可。' }, 'demo-owner'),
    newActivity({ title: '段公子餐厅', type: '餐厅', time: '18:30', duration: 80, lat: 25.6937, lng: 100.1638, address: '人民路中段', cost: 320, note: '招牌酸辣鱼，微辣就够。', reservation: '17:30 前到店排号' }, 'demo-owner'),
    newActivity({ title: '人民路小酒馆', type: '其他', time: '20:30', duration: 90, lat: 25.6931, lng: 100.1647, address: '人民路下段', cost: 180, note: '听现场民谣，22:00 前回民宿。' }, 'demo-owner')
  ];
  room.days[1].theme = '龙龛日出 · 喜洲麦田';
  room.days[1].transportMode = 'drive';
  room.days[1].notes = '包车一天 480 元，司机 7:00 到民宿门口。日出前 20 分钟到龙龛码头。';
  room.days[1].warnings = ['日出前湖边风大，带件厚外套', '喜洲粑粑认准现烤的，别买凉的'];
  room.days[1].activities = [
    newActivity({ title: '龙龛码头日出', type: '景点', time: '07:10', duration: 70, lat: 25.6708, lng: 100.2036, address: '大理市龙龛村', cost: 0, note: '以苍山为背景，太阳从洱海东侧升起。', warn: '停车位少，包车提前 10 分钟到。' }, 'demo-xiaobei'),
    newActivity({ title: '洱海生态廊道骑行', type: '景点', time: '09:10', duration: 100, lat: 25.6843, lng: 100.1937, address: '才村码头段', cost: 60, note: '租共享单车即可，S 弯人少景好。' }, 'demo-xiaobei'),
    newActivity({ title: '喜洲古镇 & 麦田', type: '景点', time: '11:30', duration: 130, lat: 25.8516, lng: 100.1322, address: '大理市喜洲镇', cost: 0, ticket: 0, note: '严家大院旁的小巷比主街好逛，麦田 4 月最绿。' }, 'demo-momo'),
    newActivity({ title: '喜洲破酥粑粑', type: '餐厅', time: '13:10', duration: 60, lat: 25.8495, lng: 100.1308, address: '喜洲古镇四方街', cost: 80, note: '甜咸各来一个，趁热吃。' }, 'demo-momo'),
    newActivity({ title: '双廊海景民宿', type: '住宿', time: '17:30', duration: 60, lat: 25.9076, lng: 100.1932, address: '双廊镇大建旁村', cost: 0, note: '露台正对洱海，日落时分最漂亮。', reservation: '已预订 · 海景家庭房' }, 'demo-owner')
  ];
  room.days[2].theme = '双廊发呆 · 文笔村日落';
  room.days[2].transportMode = 'drive';
  room.days[2].notes = '今天不赶路。下午去文笔村看日落，晚上吃一顿菌子火锅。';
  room.days[2].activities = [
    newActivity({ title: '双廊古镇', type: '景点', time: '09:30', duration: 120, lat: 25.9094, lng: 100.1969, address: '双廊镇', cost: 0, note: '玉几岛早上人少，沿着海边慢慢走。' }, 'demo-owner'),
    newActivity({ title: '小普陀', type: '景点', time: '13:30', duration: 70, lat: 25.8067, lng: 100.2341, address: '洱海小普陀', cost: 0, ticket: 0, note: '喂海鸥要买官方鸥粮，别喂面包。' }, 'demo-owner'),
    newActivity({ title: '文笔村日落', type: '景点', time: '17:00', duration: 90, lat: 25.9028, lng: 100.2443, address: '海东镇文笔村', cost: 0, note: '半山咖啡馆视角最好，提前占位。', warn: '山路弯多，包车司机更稳妥。' }, 'demo-momo'),
    newActivity({ title: '菌子火锅', type: '餐厅', time: '19:10', duration: 100, lat: 25.7005, lng: 100.1658, address: '大理古城玉洱路', cost: 468, note: '见手青一定要煮透，听店员的时间提醒。' }, 'demo-azhe')
  ];
  room.days[3].theme = '苍山索道 · 寂照庵';
  room.days[3].transportMode = 'taxi';
  room.days[3].notes = '返程航班 19:30，索道下来直接回民宿取行李去机场。';
  room.days[3].warnings = ['索道 16:00 停止上行，别卡点', '山上温度比古城低 6-8℃'];
  room.days[3].activities = [
    newActivity({ title: '苍山感通索道', type: '景点', time: '09:00', duration: 180, lat: 25.6536, lng: 100.1421, address: '苍山感通索道', cost: 320, ticket: 320, note: '买往返票，走清碧溪一段就够。', reservation: '提前在公众号购票' }, 'demo-owner'),
    newActivity({ title: '寂照庵', type: '景点', time: '12:30', duration: 80, lat: 25.6478, lng: 100.1467, address: '苍山感通山', cost: 40, note: '20 元一位的素斋，11:30 开饭，去晚了可能没有。' }, 'demo-xiaobei'),
    newActivity({ title: '大理凤仪机场', type: '交通', time: '16:30', duration: 60, lat: 25.6496, lng: 100.3191, address: '大理机场', cost: 120, note: '打车约 45 分钟，预留值机时间。' }, 'demo-owner')
  ];
  room.luggage.shared = [
    newLuggageItem('急救包（肠胃药 / 晕车药 / 创可贴）', '药品', 1, 'demo-owner'),
    newLuggageItem('抽纸 & 湿巾', '应急物品', 2, 'demo-momo'),
    newLuggageItem('20000mAh 充电宝', '电子设备', 1, 'demo-azhe'),
    newLuggageItem('多口充电器 / 插线板', '电子设备', 1, 'demo-owner'),
    newLuggageItem('一次性雨衣', '应急物品', 4, 'demo-xiaobei'),
    newLuggageItem('防晒霜 SPF50+', '洗护', 1, 'demo-momo'),
    newLuggageItem('垃圾袋', '应急物品', 1, 'demo-xiaobei'),
    newLuggageItem('蓝牙小音箱', '电子设备', 1, 'demo-azhe'),
    newLuggageItem('零食补给', '当地必备', 1, 'demo-owner'),
    newLuggageItem('相机 & 备用电池', '电子设备', 1, 'demo-momo')
  ];
  room.luggage.shared.forEach((item, index) => { item.done = index < 5; });
  room.luggage.personal = {
    'demo-owner': [
      newLuggageItem('薄羽绒 / 冲锋衣', '衣物', 1, 'demo-owner'),
      newLuggageItem('白色长裙（拍照）', '衣物', 2, 'demo-owner'),
      newLuggageItem('舒适运动鞋', '衣物', 1, 'demo-owner'),
      newLuggageItem('身份证 / 学生证', '证件', 2, 'demo-owner'),
      newLuggageItem('墨镜 & 草帽', '当地必备', 1, 'demo-owner'),
      newLuggageItem('面膜 & 保湿霜', '洗护', 1, 'demo-owner')
    ],
    'demo-xiaobei': [
      newLuggageItem('速干衣', '衣物', 2, 'demo-xiaobei'),
      newLuggageItem('登山鞋', '衣物', 1, 'demo-xiaobei'),
      newLuggageItem('相机', '电子设备', 1, 'demo-xiaobei'),
      newLuggageItem('身份证', '证件', 1, 'demo-xiaobei')
    ],
    'demo-momo': [
      newLuggageItem('连衣裙', '衣物', 3, 'demo-momo'),
      newLuggageItem('防晒衣', '衣物', 1, 'demo-momo'),
      newLuggageItem('化妆包', '洗护', 1, 'demo-momo'),
      newLuggageItem('身份证', '证件', 1, 'demo-momo')
    ],
    'demo-azhe': [
      newLuggageItem('换洗衣物', '衣物', 4, 'demo-azhe'),
      newLuggageItem('剃须刀', '洗护', 1, 'demo-azhe'),
      newLuggageItem('身份证', '证件', 1, 'demo-azhe'),
      newLuggageItem('常用药', '药品', 1, 'demo-azhe')
    ]
  };
  room.luggage.personal['demo-owner'].forEach((item, i) => { item.done = i < 3; });
  room.luggage.personal['demo-xiaobei'].forEach((item, i) => { item.done = i < 2; });
  room.expenses = [
    { id: uid(7), title: '大理古城一号院 · 2 晚', amount: 1260, payerId: 'demo-xiaobei', participantIds: users.map((u) => u.id), splitType: 'equal', category: 'stay', date: isoAddDays(start, 0), note: '两间大床房，含早餐', receipt: '', createdBy: 'demo-xiaobei', createdAt: nowISO() },
    { id: uid(7), title: '环洱海包车一日', amount: 480, payerId: 'demo-owner', participantIds: users.map((u) => u.id), splitType: 'equal', category: 'transport', date: isoAddDays(start, 1), note: '7:00-18:00，含停车费', receipt: '', createdBy: 'demo-owner', createdAt: nowISO() },
    { id: uid(7), title: '段公子餐厅晚餐', amount: 320, payerId: 'demo-owner', participantIds: users.map((u) => u.id), splitType: 'equal', category: 'food', date: isoAddDays(start, 0), note: '酸辣鱼 + 菌子 + 米酒', receipt: '', createdBy: 'demo-owner', createdAt: nowISO() },
    { id: uid(7), title: '喜洲粑粑 & 咖啡', amount: 86, payerId: 'demo-momo', participantIds: users.map((u) => u.id), splitType: 'equal', category: 'food', date: isoAddDays(start, 1), note: '路边小店，现金支付', receipt: '', createdBy: 'demo-momo', createdAt: nowISO() },
    { id: uid(7), title: '苍山感通索道往返', amount: 320, payerId: 'demo-xiaobei', participantIds: users.map((u) => u.id), splitType: 'equal', category: 'ticket', date: isoAddDays(start, 3), note: '4 人往返票', receipt: '', createdBy: 'demo-xiaobei', createdAt: nowISO() },
    { id: uid(7), title: '文笔村山顶咖啡', amount: 156, payerId: 'demo-azhe', participantIds: ['demo-azhe', 'demo-owner', 'demo-momo'], splitType: 'partial', category: 'food', date: isoAddDays(start, 2), note: '小北高反没上去，三人分摊', receipt: '', createdBy: 'demo-azhe', createdAt: nowISO() },
    { id: uid(7), title: '给妈妈买的扎染围巾', amount: 168, payerId: 'demo-momo', participantIds: ['demo-momo'], splitType: 'personal', category: 'shopping', date: isoAddDays(start, 2), note: '个人消费，不参与 AA', receipt: '', createdBy: 'demo-momo', createdAt: nowISO() },
    { id: uid(7), title: '机场打车', amount: 120, payerId: 'demo-owner', participantIds: users.map((u) => u.id), splitType: 'equal', category: 'transport', date: isoAddDays(start, 3), note: '两辆车拼坐', receipt: '', createdBy: 'demo-owner', createdAt: nowISO() }
  ];
  room.prep.documents.forEach((doc, i) => { doc.done = i < 3; });
  room.prep.reminders.forEach((r, i) => { r.done = i < 1; });
  room.logs = [
    { id: uid(5), userId: 'demo-momo', name: 'Momo', color: '#F2994A', text: '补充了「文笔村日落」并订好了包车', at: new Date(Date.now() - 26 * 60000).toISOString() },
    { id: uid(5), userId: 'demo-xiaobei', name: '小北', color: '#27AE88', text: '把苍山索道加入第 4 天', at: new Date(Date.now() - 2 * 3600000).toISOString() },
    { id: uid(5), userId: 'demo-owner', name: '阿岚', color: '#5B8DEF', text: '更新了预算和住宿', at: new Date(Date.now() - 19 * 3600000).toISOString() }
  ];
  room.version = 7;
  db.rooms[room.id] = room;
  db.meta.demoRoomId = room.id;
  saveDb(true);
  console.log('[seed] demo room created');
}

async function initDatabase() {
  if (REMOTE_DB) {
    console.log('[db] Supabase storage enabled:', SUPABASE_URL.replace(/\/\/.*@/, '//***@'));
    const remote = await remoteLoadDb();
    if (remote) {
      db = normalizeDb(remote);
      Object.values(db.rooms).forEach(ensureRoomFeatures);
      console.log('[db] loaded from Supabase, rooms=' + Object.keys(db.rooms).length);
      try { fs.writeFileSync(DB_FILE, JSON.stringify(db), { encoding: 'utf8', mode: 0o600 }); } catch (_) {}
    } else {
      console.log('[db] Supabase empty, seeding demo data');
      seedDemo();
      await saveDb(true);
    }
  } else {
    loadDb();
    seedDemo();
    await saveDb(true);
  }
}

/* ------------------------------------------------------------------ */
/* 认证                                                                */
/* ------------------------------------------------------------------ */

function getToken(req) {
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) return auth.slice(7).trim();
  const url = new URL(req.url, 'http://localhost');
  return url.searchParams.get('token') || '';
}

function authUser(req) {
  const token = getToken(req);
  if (!token) return null;
  const userId = db.sessions[token];
  return userId ? db.users[userId] || null : null;
}

function getRoomAccess(user, room, autoJoinDemo = true) {
  if (!user || !room) return null;
  let member = room.members.find((m) => m.id === user.id);
  if (!member && room.isDemo && autoJoinDemo) {
    member = makeMember(user, 'member');
    room.members.push(member);
    room.luggage.personal[user.id] = room.luggage.personal[user.id] || [];
    room.version++;
    room.updatedAt = nowISO();
    saveDb();
    broadcast(room.id, 'room', { room: publicRoom(room), reason: 'member-joined' });
  }
  return member || null;
}

/* ------------------------------------------------------------------ */
/* 房间公开结构与统计                                                  */
/* ------------------------------------------------------------------ */

function expenseShares(expense) {
  const participants = Array.isArray(expense.participantIds) ? expense.participantIds.filter((id) => id) : [];
  if (expense.splitType === 'personal') return { [expense.payerId]: Number(expense.amount) || 0 };
  if (!participants.length) return {};
  const result = {};
  if (expense.splitType === 'custom' && expense.shares && typeof expense.shares === 'object') {
    let total = 0;
    for (const id of participants) {
      const v = Math.max(0, Number(expense.shares[id]) || 0);
      result[id] = v;
      total += v;
    }
    if (total > 0 && Math.abs(total - Number(expense.amount)) > 0.01) {
      const ratio = Number(expense.amount) / total;
      for (const id of participants) result[id] = Math.round(result[id] * ratio * 100) / 100;
    }
    return result;
  }
  const each = Math.round((Number(expense.amount) || 0) / participants.length * 100) / 100;
  for (const id of participants) result[id] = each;
  const ids = Object.keys(result);
  if (ids.length) {
    const diff = Math.round(((Number(expense.amount) || 0) - Object.values(result).reduce((a, b) => a + b, 0)) * 100) / 100;
    result[ids[ids.length - 1]] = Math.round((result[ids[ids.length - 1]] + diff) * 100) / 100;
  }
  return result;
}

function computeSettlement(room) {
  const balances = {};
  for (const m of room.members) balances[m.id] = 0;
  for (const exp of room.expenses) {
    const amount = Number(exp.amount) || 0;
    if (balances[exp.payerId] !== undefined) balances[exp.payerId] += amount;
    const shares = expenseShares(exp);
    for (const [id, v] of Object.entries(shares)) {
      if (balances[id] !== undefined) balances[id] -= v;
    }
  }
  for (const id of Object.keys(balances)) balances[id] = Math.round(balances[id] * 100) / 100;
  const creditors = Object.entries(balances).filter(([, v]) => v > 0.01).map(([id, v]) => ({ id, amount: v }));
  const debtors = Object.entries(balances).filter(([, v]) => v < -0.01).map(([id, v]) => ({ id, amount: -v }));
  creditors.sort((a, b) => b.amount - a.amount);
  debtors.sort((a, b) => b.amount - a.amount);
  const transfers = [];
  let ci = 0, di = 0;
  while (ci < creditors.length && di < debtors.length) {
    const c = creditors[ci], d = debtors[di];
    const amount = Math.round(Math.min(c.amount, d.amount) * 100) / 100;
    if (amount > 0.01) transfers.push({ from: d.id, to: c.id, amount });
    c.amount = Math.round((c.amount - amount) * 100) / 100;
    d.amount = Math.round((d.amount - amount) * 100) / 100;
    if (c.amount <= 0.01) ci++;
    if (d.amount <= 0.01) di++;
  }
  return { balances, transfers };
}

function publicRoom(room, viewerId) {
  const copy = clone(room);
  const settlement = computeSettlement(room);
  copy.settlement = settlement;
  copy.stats = {
    days: room.days.length,
    sharedTotal: room.luggage.shared.length,
    sharedDone: room.luggage.shared.filter((i) => i.done).length,
    spent: Math.round(room.expenses.filter((e) => e.splitType !== 'personal').reduce((s, e) => s + (Number(e.amount) || 0), 0) * 100) / 100,
    totalSpent: Math.round(room.expenses.reduce((s, e) => s + (Number(e.amount) || 0), 0) * 100) / 100,
    online: onlineUsers(room.id).map((u) => u.id),
    personalDone: viewerId && room.luggage.personal[viewerId] ? room.luggage.personal[viewerId].filter((i) => i.done).length : 0,
    personalTotal: viewerId && room.luggage.personal[viewerId] ? room.luggage.personal[viewerId].length : 0
  };
  return copy;
}

function roomSummary(room, user) {
  const member = room.members.find((m) => m.id === user.id);
  return {
    id: room.id, code: room.code, title: room.title, destination: room.destination,
    region: room.region, cover: room.cover, scene: room.scene, sceneName: room.sceneName,
    startDate: room.startDate, endDate: room.endDate, days: room.days.length,
    members: room.members, ownerId: room.ownerId, isDemo: !!room.isDemo,
    archived: !!room.archived, version: room.version, updatedAt: room.updatedAt,
    joined: !!member, role: member?.role || null,
    spent: Math.round(room.expenses.filter((e) => e.splitType !== 'personal').reduce((s, e) => s + (Number(e.amount) || 0), 0) * 100) / 100,
    budget: room.meta.budget || 0
  };
}

/* ------------------------------------------------------------------ */
/* 操作应用                                                            */
/* ------------------------------------------------------------------ */

class OpError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

function findDay(room, dayId) {
  const day = room.days.find((d) => d.id === dayId);
  if (!day) throw new OpError('找不到这一天，可能已被同伴删除', 404);
  return day;
}

function findActivity(day, id) {
  const act = day.activities.find((a) => a.id === id);
  if (!act) throw new OpError('找不到这个行程点，可能已被同伴删除', 404);
  return act;
}

function validateReceipt(receipt) {
  if (!receipt) return '';
  const s = String(receipt);
  if (/^rooms\/[a-zA-Z0-9_-]+\/receipt\/[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/i.test(s)) return s;
  if (!/^data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+/=]+$/.test(s)) throw new OpError('凭证格式不支持');
  if (s.length > 2_400_000) throw new OpError('凭证图片过大，请压缩后重试');
  return s;
}

function validRoomImagePath(roomId, value) {
  const p = text(value, 240, '');
  if (!p) return '';
  if (!p.startsWith('rooms/' + roomId + '/')) return '';
  return /^[a-zA-Z0-9_\/-]+\.(jpg|jpeg|png|webp)$/i.test(p) ? p : '';
}

function applyOps(room, user, ops) {
  if (!Array.isArray(ops) || !ops.length) throw new OpError('没有需要保存的修改');
  if (ops.length > 120) throw new OpError('一次修改太多了，请分批保存');
  const notes = [];
  for (const op of ops) {
    if (!op || typeof op !== 'object' || typeof op.type !== 'string') throw new OpError('无效操作');
    const p = op.payload || {};
    switch (op.type) {
      case 'meta.update': {
        const fields = ['title', 'destination', 'vibe', 'travelStyle', 'meetPoint', 'emergency', 'notes'];
        for (const key of fields) {
          if (p[key] !== undefined) {
            const max = key === 'title' ? 80 : key === 'notes' || key === 'emergency' ? 500 : 80;
            room[key] = text(p[key], max);
          }
        }
        if (p.destination !== undefined) {
          const matched = DESTINATIONS.find((d) => d.name === room.destination || d.id === room.destination);
          if (matched) {
            room.destinationId = matched.id;
            room.destination = matched.name;
            room.region = matched.region || room.region;
            room.center = matched.center || room.center;
            room.scene = matched.scene || room.scene;
            room.sceneName = matched.sceneName || room.sceneName;
            room.cover = matched.gradient || room.cover;
            room.intro = matched.intro || room.intro;
          }
        }
        if (p.budget !== undefined) room.meta.budget = number(p.budget, 0, 100000000, room.meta.budget);
        if (p.travelers !== undefined) room.meta.travelers = number(p.travelers, 1, 30, room.meta.travelers);
        if (p.startDate !== undefined || p.endDate !== undefined) {
          const s = safeDate(p.startDate, room.startDate);
          const e = safeDate(p.endDate, room.endDate);
          if (Date.parse(e) < Date.parse(s)) throw new OpError('结束日期不能早于开始日期');
          room.startDate = s;
          room.endDate = e;
          syncDaysToRange(room);
        }
        notes.push('更新了旅程信息');
        break;
      }
      case 'day.add': {
        if (room.days.length >= 30) throw new OpError('最多规划 30 天');
        const last = room.days[room.days.length - 1];
        const date = safeDate(p.date, last ? isoAddDays(last.date, 1) : room.startDate);
        const day = newDay(date, room.days.length, text(p.title, 80));
        room.days.push(day);
        room.endDate = date > room.endDate ? date : room.endDate;
        notes.push(`新增了 ${day.title}`);
        break;
      }
      case 'day.update': {
        const day = findDay(room, p.dayId);
        for (const key of ['title', 'theme', 'notes']) if (p[key] !== undefined) day[key] = text(p[key], key === 'notes' ? 1000 : 100);
        if (p.transportMode !== undefined) day.transportMode = ['walk', 'transit', 'bus', 'taxi', 'drive', 'train', 'ride'].includes(p.transportMode) ? p.transportMode : day.transportMode;
        if (Array.isArray(p.warnings)) day.warnings = p.warnings.slice(0, 10).map((w) => text(w, 180)).filter(Boolean);
        if (p.date !== undefined) day.date = safeDate(p.date, day.date);
        notes.push('更新了每日安排');
        break;
      }
      case 'day.delete': {
        if (room.days.length <= 1) throw new OpError('至少保留一天行程');
        const idx = room.days.findIndex((d) => d.id === p.dayId);
        if (idx < 0) throw new OpError('找不到这一天');
        room.days.splice(idx, 1);
        room.endDate = room.days[room.days.length - 1].date;
        notes.push('删除了一天行程');
        break;
      }
      case 'activity.add': {
        const day = findDay(room, p.dayId);
        if (day.activities.length >= 30) throw new OpError('单日点位最多 30 个');
        const act = newActivity(p.activity || {}, user.id);
        day.activities.push(act);
        day.activities.sort((a, b) => a.time.localeCompare(b.time));
        notes.push(`加入了「${act.title}」`);
        break;
      }
      case 'activity.update': {
        const day = findDay(room, p.dayId);
        const act = findActivity(day, p.activityId);
        const f = p.fields || {};
        if (f.title !== undefined) act.title = text(f.title, 80, act.title);
        if (f.type !== undefined && ['景点', '餐厅', '住宿', '交通', '购物', '其他'].includes(f.type)) act.type = f.type;
        if (f.time !== undefined && /^\d{2}:\d{2}$/.test(f.time)) act.time = f.time;
        if (f.duration !== undefined) act.duration = number(f.duration, 10, 720, act.duration);
        if (f.lat !== undefined) act.lat = number(f.lat, -90, 90, act.lat);
        if (f.lng !== undefined) act.lng = number(f.lng, -180, 180, act.lng);
        if (f.address !== undefined) act.address = text(f.address, 160);
        if (f.amapPoiId !== undefined) act.amapPoiId = text(f.amapPoiId, 80);
        if (f.city !== undefined) act.city = text(f.city, 40);
        if (f.adcode !== undefined) act.adcode = text(f.adcode, 12);
        if (f.poiType !== undefined) act.poiType = text(f.poiType, 80);
        if (f.coordinateSystem !== undefined) act.coordinateSystem = 'GCJ-02';
        if (f.photo !== undefined) act.photo = validRoomImagePath(room.id, f.photo);
        if (Array.isArray(f.photoPalette)) act.photoPalette = f.photoPalette.slice(0, 6).map((c) => /^#[0-9a-fA-F]{6}$/.test(c) ? c : '').filter(Boolean);
        if (f.cost !== undefined) act.cost = number(f.cost, 0, 1000000, act.cost);
        if (f.ticket !== undefined) act.ticket = number(f.ticket, 0, 1000000, act.ticket);
        if (f.reservation !== undefined) act.reservation = text(f.reservation, 120);
        if (f.closed !== undefined) act.closed = text(f.closed, 80);
        if (f.note !== undefined) act.note = text(f.note, 500);
        if (f.warn !== undefined) act.warn = text(f.warn, 300);
        day.activities.sort((a, b) => a.time.localeCompare(b.time));
        notes.push(`调整了「${act.title}」`);
        break;
      }
      case 'activity.delete': {
        const day = findDay(room, p.dayId);
        const idx = day.activities.findIndex((a) => a.id === p.activityId);
        if (idx < 0) throw new OpError('找不到这个行程点');
        const [removed] = day.activities.splice(idx, 1);
        notes.push(`删除了「${removed.title}」`);
        break;
      }
      case 'activity.reorder': {
        const day = findDay(room, p.dayId);
        const ids = Array.isArray(p.ids) ? p.ids : [];
        if (ids.length !== day.activities.length) throw new OpError('排序数据不同步，请刷新后重试');
        const map = new Map(day.activities.map((a) => [a.id, a]));
        const next = ids.map((id) => map.get(id));
        if (next.some((a) => !a) || new Set(ids).size !== ids.length) throw new OpError('排序数据无效');
        day.activities = next;
        notes.push('调整了当日游览顺序');
        break;
      }
      case 'activity.plan': {
        const day = findDay(room, p.dayId);
        const items = Array.isArray(p.items) ? p.items : [];
        const map = new Map(day.activities.map((a) => [a.id, a]));
        const ordered = [];
        for (const item of items) {
          const act = map.get(item.id);
          if (!act) continue;
          if (/^\d{2}:\d{2}$/.test(item.time || '')) act.time = item.time;
          ordered.push(act);
        }
        if (ordered.length !== day.activities.length) throw new OpError('路线数据不同步，请刷新后重试');
        day.activities = ordered;
        notes.push('重新规划了当日路线');
        break;
      }
      case 'todo.add': {
        const day = findDay(room, p.dayId);
        day.todos.push({ id: uid(5), text: text(p.text, 120, '待办事项'), done: false });
        notes.push('添加了当日待办');
        break;
      }
      case 'todo.toggle': {
        const day = findDay(room, p.dayId);
        const todo = day.todos.find((t) => t.id === p.todoId);
        if (!todo) throw new OpError('待办已不存在');
        todo.done = !!p.done;
        notes.push(todo.done ? '完成了一项待办' : '取消了一项待办');
        break;
      }
      case 'todo.delete': {
        const day = findDay(room, p.dayId);
        day.todos = day.todos.filter((t) => t.id !== p.todoId);
        notes.push('删除了当日待办');
        break;
      }
      case 'luggage.add': {
        const scope = p.scope === 'personal' ? 'personal' : 'shared';
        const targetId = scope === 'personal' ? user.id : null;
        const item = newLuggageItem(
          text(p.name, 80, '新物品'),
          text(p.category, 20, '其他'),
          p.qty || 1,
          user.id
        );
        item.note = text(p.note, 200, '');
        if (scope === 'shared') room.luggage.shared.push(item);
        else {
          room.luggage.personal[targetId] = room.luggage.personal[targetId] || [];
          room.luggage.personal[targetId].push(item);
        }
        notes.push(`往${scope === 'shared' ? '公共' : '个人'}清单加了「${item.name}」`);
        break;
      }
      case 'luggage.addMany': {
        const scope = p.scope === 'personal' ? 'personal' : 'shared';
        const list = scope === 'shared' ? room.luggage.shared : (room.luggage.personal[user.id] = room.luggage.personal[user.id] || []);
        const incoming = Array.isArray(p.items) ? p.items.slice(0, 80) : [];
        const existing = new Set(list.map((i) => i.name.replace(/\s/g, '')));
        let added = 0;
        for (const it of incoming) {
          const name = text(it.name, 80, '');
          if (!name || existing.has(name.replace(/\s/g, ''))) continue;
          const item = newLuggageItem(name, text(it.category, 20, '其他'), it.qty || 1, user.id);
          list.push(item);
          existing.add(name.replace(/\s/g, ''));
          added++;
        }
        notes.push(`用模板添加了 ${added} 件物品`);
        break;
      }
      case 'luggage.update': {
        const scope = p.scope === 'personal' ? 'personal' : 'shared';
        const list = scope === 'shared' ? room.luggage.shared : (room.luggage.personal[user.id] || []);
        const item = list.find((i) => i.id === p.itemId);
        if (!item) throw new OpError('找不到该物品');
        if (p.done !== undefined) item.done = !!p.done;
        if (p.name !== undefined) item.name = text(p.name, 80, item.name);
        if (p.category !== undefined) item.category = text(p.category, 20, item.category);
        if (p.qty !== undefined) item.qty = number(p.qty, 1, 99, item.qty);
        if (p.note !== undefined) item.note = text(p.note, 200);
        notes.push(`${item.done ? '勾选' : '更新'}了「${item.name}」`);
        break;
      }
      case 'luggage.delete': {
        const scope = p.scope === 'personal' ? 'personal' : 'shared';
        if (scope === 'shared') room.luggage.shared = room.luggage.shared.filter((i) => i.id !== p.itemId);
        else if (room.luggage.personal[user.id]) room.luggage.personal[user.id] = room.luggage.personal[user.id].filter((i) => i.id !== p.itemId);
        notes.push('删除了一件行李');
        break;
      }
      case 'luggage.clear': {
        const scope = p.scope === 'personal' ? 'personal' : 'shared';
        if (scope === 'shared') room.luggage.shared = [];
        else room.luggage.personal[user.id] = [];
        notes.push(`清空了${scope === 'shared' ? '公共' : '个人'}行李清单`);
        break;
      }
      case 'expense.add': {
        const e = p.expense || {};
        const amount = number(e.amount, 0.01, 10000000, 0);
        if (!amount) throw new OpError('请输入有效金额');
        const payerId = room.members.some((m) => m.id === e.payerId) ? e.payerId : user.id;
        let participantIds = Array.isArray(e.participantIds) ? e.participantIds.filter((id) => room.members.some((m) => m.id === id)) : [];
        if (e.splitType === 'personal') participantIds = [payerId];
        if (!participantIds.length) participantIds = room.members.map((m) => m.id);
        const expense = {
          id: uid(8), title: text(e.title, 80, '一笔旅费'), amount,
          payerId, participantIds, splitType: ['equal', 'personal', 'partial', 'custom'].includes(e.splitType) ? e.splitType : 'equal',
          category: Object.keys(CATEGORY_LABELS).includes(e.category) ? e.category : 'other',
          date: safeDate(e.date, room.startDate), note: text(e.note, 300, ''),
          receipt: validateReceipt(e.receipt),
          shares: {}, createdBy: user.id, createdAt: nowISO()
        };
        if (expense.splitType === 'custom' && e.shares && typeof e.shares === 'object') {
          for (const id of participantIds) {
            const v = Number(e.shares[id]) || 0;
            if (v > 0) expense.shares[id] = Math.round(v * 100) / 100;
          }
        }
        room.expenses.unshift(expense);
        notes.push(`记了一笔「${expense.title}」¥${amount}`);
        break;
      }
      case 'expense.update': {
        const exp = room.expenses.find((e) => e.id === p.expenseId);
        if (!exp) throw new OpError('找不到这笔账');
        const f = p.fields || {};
        if (f.title !== undefined) exp.title = text(f.title, 80, exp.title);
        if (f.amount !== undefined) exp.amount = number(f.amount, 0.01, 10000000, exp.amount);
        if (f.payerId !== undefined && room.members.some((m) => m.id === f.payerId)) exp.payerId = f.payerId;
        if (Array.isArray(f.participantIds)) exp.participantIds = f.participantIds.filter((id) => room.members.some((m) => m.id === id));
        if (f.splitType !== undefined && ['equal', 'personal', 'partial', 'custom'].includes(f.splitType)) exp.splitType = f.splitType;
        if (f.category !== undefined && Object.keys(CATEGORY_LABELS).includes(f.category)) exp.category = f.category;
        if (f.date !== undefined) exp.date = safeDate(f.date, exp.date);
        if (f.note !== undefined) exp.note = text(f.note, 300);
        if (f.receipt !== undefined) exp.receipt = validateReceipt(f.receipt);
        if (f.shares && typeof f.shares === 'object') {
          exp.shares = {};
          for (const id of exp.participantIds) {
            const v = Number(f.shares[id]) || 0;
            if (v > 0) exp.shares[id] = Math.round(v * 100) / 100;
          }
        }
        if (exp.splitType === 'personal') exp.participantIds = [exp.payerId];
        if (!exp.participantIds.length) exp.participantIds = room.members.map((m) => m.id);
        notes.push(`修改了「${exp.title}」`);
        break;
      }
      case 'expense.delete': {
        const exp = room.expenses.find((e) => e.id === p.expenseId);
        if (!exp) throw new OpError('找不到这笔账');
        if (user.id !== room.ownerId && exp.createdBy !== user.id) throw new OpError('只有记账人或房主可以删除这笔账', 403);
        room.expenses = room.expenses.filter((e) => e.id !== p.expenseId);
        notes.push(`删除了「${exp.title}」`);
        break;
      }
      case 'prep.doc.add': {
        room.prep.documents.push({ id: uid(6), name: text(p.name, 80, '新证件'), note: text(p.note, 200, ''), done: false, createdAt: nowISO() });
        notes.push('添加了证件清单');
        break;
      }
      case 'prep.doc.update': {
        const doc = room.prep.documents.find((d) => d.id === p.docId);
        if (!doc) throw new OpError('找不到该证件');
        if (p.done !== undefined) doc.done = !!p.done;
        if (p.name !== undefined) doc.name = text(p.name, 80, doc.name);
        if (p.note !== undefined) doc.note = text(p.note, 200);
        notes.push('更新了证件清单');
        break;
      }
      case 'prep.doc.delete': {
        room.prep.documents = room.prep.documents.filter((d) => d.id !== p.docId);
        notes.push('删除了一项证件');
        break;
      }
      case 'prep.reminder.add': {
        room.prep.reminders.push({ id: uid(6), title: text(p.title, 100, '新的提醒'), date: safeDate(p.date, room.startDate), done: false, note: text(p.note, 200, ''), offset: 0 });
        notes.push('添加了行前提醒');
        break;
      }
      case 'prep.reminder.update': {
        const r = room.prep.reminders.find((x) => x.id === p.reminderId);
        if (!r) throw new OpError('找不到该提醒');
        if (p.done !== undefined) r.done = !!p.done;
        if (p.title !== undefined) r.title = text(p.title, 100, r.title);
        if (p.date !== undefined) r.date = safeDate(p.date, r.date);
        if (p.note !== undefined) r.note = text(p.note, 200);
        notes.push('更新了行前提醒');
        break;
      }
      case 'prep.reminder.delete': {
        room.prep.reminders = room.prep.reminders.filter((x) => x.id !== p.reminderId);
        notes.push('删除了一项行前提醒');
        break;
      }
      case 'prep.info.update': {
        if (Array.isArray(p.taboos)) room.prep.taboos = p.taboos.slice(0, 12).map((x) => text(x, 200)).filter(Boolean);
        if (Array.isArray(p.tips)) room.prep.tips = p.tips.slice(0, 15).map((x) => text(x, 220)).filter(Boolean);
        if (Array.isArray(p.foods)) room.prep.foods = p.foods.slice(0, 12).map((x) => text(x, 40)).filter(Boolean);
        notes.push('更新了目的地贴士');
        break;
      }
      case 'checkin.add': {
        const title = text(p.title || p.name, 80, '');
        if (!title) throw new OpError('请填写打卡点名称');
        const item = {
          id: uid(8), title,
          lat: number(p.lat, -90, 90, 0) || null,
          lng: number(p.lng, -180, 180, 0) || null,
          coordinateSystem: 'GCJ-02',
          amapPoiId: text(p.amapPoiId, 80, ''),
          city: text(p.city, 40, ''),
          adcode: text(p.adcode, 12, ''),
          address: text(p.address, 160, ''),
          note: text(p.note, 500, ''),
          photo: validRoomImagePath(room.id, p.photo),
          done: !!p.done,
          createdBy: user.id,
          createdByName: user.name,
          createdAt: nowISO(),
          completedAt: p.done ? nowISO() : null
        };
        room.checkins.unshift(item);
        notes.push('新增了打卡点「' + title + '」');
        break;
      }
      case 'checkin.update': {
        const item = room.checkins.find((c) => c.id === p.checkinId);
        if (!item) throw new OpError('找不到这个打卡点');
        const f = p.fields || {};
        if (f.done !== undefined) {
          item.done = !!f.done;
          item.completedAt = item.done ? nowISO() : null;
        }
        if (f.title !== undefined) item.title = text(f.title, 80, item.title);
        if (f.note !== undefined) item.note = text(f.note, 500);
        if (f.photo !== undefined) item.photo = validRoomImagePath(room.id, f.photo);
        if (f.lat !== undefined) item.lat = number(f.lat, -90, 90, item.lat);
        if (f.lng !== undefined) item.lng = number(f.lng, -180, 180, item.lng);
        if (f.address !== undefined) item.address = text(f.address, 160);
        if (f.amapPoiId !== undefined) item.amapPoiId = text(f.amapPoiId, 80);
        if (f.city !== undefined) item.city = text(f.city, 40);
        if (f.adcode !== undefined) item.adcode = text(f.adcode, 12);
        notes.push(item.done ? '完成打卡「' + item.title + '」' : '更新了打卡点「' + item.title + '」');
        break;
      }
      case 'checkin.delete': {
        const item = room.checkins.find((c) => c.id === p.checkinId);
        if (!item) throw new OpError('找不到这个打卡点');
        if (item.createdBy !== user.id && room.ownerId !== user.id) throw new OpError('只有创建者或房主可以删除', 403);
        room.checkins = room.checkins.filter((c) => c.id !== p.checkinId);
        notes.push('删除了打卡点「' + item.title + '」');
        break;
      }
      case 'photo.add': {
        const library = p.library === 'inspiration' ? 'inspiration' : p.library === 'results' ? 'results' : '';
        if (!library) throw new OpError('请选择灵感库或成片库');
        const path = validRoomImagePath(room.id, p.path);
        if (!path) throw new OpError('图片存储路径无效');
        const post = {
          id: uid(8), library, path,
          caption: text(p.caption, 300, ''),
          palette: Array.isArray(p.palette) ? p.palette.slice(0, 6).map((c) => /^#[0-9a-fA-F]{6}$/.test(c) ? c : '').filter(Boolean) : [],
          userId: user.id, userName: user.name, userColor: user.color,
          likes: [], comments: [], createdAt: nowISO()
        };
        room.photos[library].unshift(post);
        notes.push(library === 'inspiration' ? '上传了一张拍照灵感' : '上传了一张旅行成片');
        break;
      }
      case 'photo.delete': {
        const library = p.library === 'inspiration' ? 'inspiration' : p.library === 'results' ? 'results' : '';
        const list = room.photos[library] || [];
        const post = list.find((x) => x.id === p.photoId);
        if (!post) throw new OpError('找不到这张图片');
        if (post.userId !== user.id && room.ownerId !== user.id) throw new OpError('只有上传者或房主可以删除', 403);
        room.photos[library] = list.filter((x) => x.id !== p.photoId);
        notes.push('删除了一张旅拍图片');
        break;
      }
      case 'photo.like': {
        const library = p.library === 'inspiration' ? 'inspiration' : p.library === 'results' ? 'results' : '';
        const post = (room.photos[library] || []).find((x) => x.id === p.photoId);
        if (!post) throw new OpError('找不到这张图片');
        post.likes = Array.isArray(post.likes) ? post.likes : [];
        const idx = post.likes.indexOf(user.id);
        if (idx >= 0) post.likes.splice(idx, 1);
        else post.likes.push(user.id);
        notes.push(idx >= 0 ? '取消点赞了一张图片' : '点赞了一张图片');
        break;
      }
      case 'photo.comment.add': {
        const library = p.library === 'inspiration' ? 'inspiration' : p.library === 'results' ? 'results' : '';
        const post = (room.photos[library] || []).find((x) => x.id === p.photoId);
        if (!post) throw new OpError('找不到这张图片');
        const content = text(p.content, 300, '');
        if (!content) throw new OpError('评论不能为空');
        post.comments = Array.isArray(post.comments) ? post.comments : [];
        post.comments.push({ id: uid(6), userId: user.id, userName: user.name, content, createdAt: nowISO() });
        notes.push('评论了一张旅拍图片');
        break;
      }
      case 'photo.comment.delete': {
        const library = p.library === 'inspiration' ? 'inspiration' : p.library === 'results' ? 'results' : '';
        const post = (room.photos[library] || []).find((x) => x.id === p.photoId);
        if (!post) throw new OpError('找不到这张图片');
        const comment = (post.comments || []).find((c) => c.id === p.commentId);
        if (!comment) throw new OpError('找不到这条评论');
        if (comment.userId !== user.id && room.ownerId !== user.id) throw new OpError('只有评论人或房主可以删除', 403);
        post.comments = post.comments.filter((c) => c.id !== p.commentId);
        notes.push('删除了一条评论');
        break;
      }
      default:
        throw new OpError('未知操作：' + op.type);
    }
  }
  if (notes.length) {
    room.version++;
    room.updatedAt = nowISO();
    logAction(room, user, notes[0]);
  }
  return notes[0] || '已保存';
}

function syncDaysToRange(room) {
  const count = dateDiffInclusive(room.startDate, room.endDate);
  while (room.days.length < count) room.days.push(newDay(isoAddDays(room.startDate, room.days.length), room.days.length));
  if (room.days.length > count) room.days = room.days.slice(0, count);
  room.days.forEach((day, i) => { day.date = isoAddDays(room.startDate, i); });
}

/* ------------------------------------------------------------------ */
/* SSE 实时同步                                                        */
/* ------------------------------------------------------------------ */

const streams = new Map(); // roomId -> Set<{res,user}>

function onlineUsers(roomId) {
  const set = streams.get(roomId);
  if (!set) return [];
  const map = new Map();
  for (const conn of set) map.set(conn.user.id, publicUser(conn.user));
  return [...map.values()];
}

function sseWrite(res, event, data) {
  try {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  } catch (_) {}
}

function broadcast(roomId, event, data, exceptRes = null) {
  const set = streams.get(roomId);
  if (!set) return;
  for (const conn of set) {
    if (conn.res === exceptRes) continue;
    sseWrite(conn.res, event, data);
  }
}

function broadcastPresence(roomId) {
  broadcast(roomId, 'presence', { online: onlineUsers(roomId), at: nowISO() });
}

/* ------------------------------------------------------------------ */
/* HTTP 辅助                                                           */
/* ------------------------------------------------------------------ */

function sendJson(res, status, body) {
  const data = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(data),
    'Cache-Control': 'no-store'
  });
  res.end(data);
}

function sendError(res, status, message) {
  sendJson(res, status, { error: message });
}

function readBody(req, limit = 4 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const len = Number(req.headers['content-length'] || 0);
    if (len > limit) return reject(Object.assign(new Error('请求内容过大'), { status: 413 }));
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error('请求内容过大'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch (_) {
        reject(Object.assign(new Error('请求内容不是有效 JSON'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function requireUser(req, res) {
  const user = authUser(req);
  if (!user) {
    sendError(res, 401, '请先输入昵称加入旅程');
    return null;
  }
  return user;
}

function roomFor(req, res, roomId) {
  const user = requireUser(req, res);
  if (!user) return null;
  const room = db.rooms[roomId];
  if (!room) {
    sendError(res, 404, '旅程不存在或已被删除');
    return null;
  }
  const member = getRoomAccess(user, room);
  if (!member) {
    sendError(res, 403, '你还没有加入这个旅程');
    return null;
  }
  return { user, room, member };
}

/* ------------------------------------------------------------------ */
/* 静态文件                                                            */
/* ------------------------------------------------------------------ */

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8'
};

function serveStatic(req, res, pathname) {
  if (pathname === '/shared/destinations.js') {
    return serveFile(res, path.join(SHARED_DIR, 'destinations.js'));
  }
  if (pathname.startsWith('/shared/')) {
    const rel = pathname.slice(8);
    const safe = path.normalize(rel).replace(/^(\.\.[/\\])+/, '');
    return serveFile(res, path.join(SHARED_DIR, safe));
  }
  if (pathname.startsWith('/api/')) return false;
  let rel = pathname === '/' ? 'index.html' : pathname.slice(1);
  try { rel = decodeURIComponent(rel); } catch (_) { return sendError(res, 400, '无效路径'); }
  if (rel.includes('..') || rel.includes('\0')) return sendError(res, 403, '禁止访问');
  const file = path.join(PUBLIC_DIR, rel);
  if (!file.startsWith(PUBLIC_DIR)) return sendError(res, 403, '禁止访问');
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
    if (!path.extname(rel)) return serveFile(res, path.join(PUBLIC_DIR, 'index.html'));
    return sendError(res, 404, '文件不存在');
  }
  return serveFile(res, file);
}

function serveFile(res, file) {
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return sendError(res, 404, '文件不存在');
  const ext = path.extname(file).toLowerCase();
  const headers = {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': ['.html', '.js', '.css'].includes(ext) ? 'no-cache' : 'public, max-age=300',
    'X-Content-Type-Options': 'nosniff'
  };
  if (ext === '.html') {
    headers['Content-Security-Policy'] = [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://webapi.amap.com https://*.amap.com",
      "style-src 'self' 'unsafe-inline' https://*.amap.com",
      "img-src 'self' data: blob: https://*.amap.com https://*.autonavi.com https://tile.openstreetmap.org https://*.tile.openstreetmap.org https://*.basemaps.cartocdn.com",
      "connect-src 'self' https://*.amap.com https://*.autonavi.com https://api.open-meteo.com",
      "worker-src 'self' blob:",
      "frame-src https://*.amap.com",
      "font-src 'self' data:",
      "object-src 'none'",
      "base-uri 'self'"
    ].join('; ');
    headers['Referrer-Policy'] = 'strict-origin-when-cross-origin';
  }
  res.writeHead(200, headers);
  fs.createReadStream(file).pipe(res);
}

/* ------------------------------------------------------------------ */
/* 天气与地理代理                                                      */
/* ------------------------------------------------------------------ */

const rateBuckets = new Map();
function rateLimit(req, key, max = 30, windowMs = 60000) {
  const ip = req.socket.remoteAddress || 'local';
  const id = key + ':' + ip;
  const now = Date.now();
  const bucket = rateBuckets.get(id) || { count: 0, reset: now + windowMs };
  if (now > bucket.reset) { bucket.count = 0; bucket.reset = now + windowMs; }
  bucket.count++;
  rateBuckets.set(id, bucket);
  return bucket.count <= max;
}

const WMO = {
  0: ['晴', '☀️'], 1: ['晴间多云', '🌤️'], 2: ['多云', '⛅'], 3: ['阴', '☁️'],
  45: ['雾', '🌫️'], 48: ['雾凇', '🌫️'], 51: ['小毛毛雨', '🌦️'], 53: ['毛毛雨', '🌦️'],
  55: ['大毛毛雨', '🌧️'], 56: ['冻毛毛雨', '🌧️'], 57: ['冻毛毛雨', '🌧️'],
  61: ['小雨', '🌦️'], 63: ['中雨', '🌧️'], 65: ['大雨', '🌧️'], 66: ['冻雨', '🌧️'], 67: ['冻雨', '🌧️'],
  71: ['小雪', '🌨️'], 73: ['中雪', '🌨️'], 75: ['大雪', '❄️'], 77: ['米雪', '🌨️'],
  80: ['阵雨', '🌦️'], 81: ['强阵雨', '🌧️'], 82: ['暴雨', '⛈️'], 85: ['阵雪', '🌨️'], 86: ['强阵雪', '❄️'],
  95: ['雷阵雨', '⛈️'], 96: ['雷阵雨伴冰雹', '⛈️'], 99: ['强雷雨伴冰雹', '⛈️']
};

function seasonalWeather(lat, startDate, endDate) {
  const latNum = Number(lat) || 30;
  const days = [];
  const start = Date.parse(startDate + 'T00:00:00Z');
  const end = Date.parse(endDate + 'T00:00:00Z');
  const n = Math.min(14, Math.max(1, Math.floor((end - start) / 86400000) + 1));
  for (let i = 0; i < n; i++) {
    const d = new Date(start + i * 86400000);
    const month = d.getUTCMonth() + 1;
    const seasonal = Math.cos((month - 7) / 12 * Math.PI * 2);
    const base = 25 - Math.abs(latNum - 23) * 0.42 + seasonal * 11;
    const jitter = Math.sin((i + latNum) * 2.3) * 2.2;
    const max = Math.round(base + 4 + jitter);
    const min = Math.round(base - 4 + jitter * 0.5);
    const code = [0, 1, 2, 3, 61][Math.abs(Math.round(Math.sin(i * 1.7 + latNum))) % 5];
    days.push({
      date: d.toISOString().slice(0, 10),
      code, text: WMO[code][0], icon: WMO[code][1],
      tempMax: max, tempMin: min, precip: code >= 51 ? 55 : 10,
      wind: Math.round(8 + Math.abs(Math.sin(i * 2 + latNum)) * 14),
      source: 'seasonal'
    });
  }
  return { source: 'seasonal', days, note: '未来日期较远，暂用季节气候估算，临近出发会自动获取准确预报。' };
}

async function fetchWeather(lat, lng, startDate, endDate) {
  const today = new Date().toISOString().slice(0, 10);
  const maxDate = isoAddDays(today, 15);
  if (startDate > maxDate) return seasonalWeather(lat, startDate, endDate);
  const end = endDate > maxDate ? maxDate : endDate;
  const api = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lng)}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max&timezone=auto&start_date=${startDate}&end_date=${end}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6500);
  try {
    const r = await fetch(api, { signal: controller.signal, headers: { 'User-Agent': 'TripMates/1.0' } });
    if (!r.ok) throw new Error('weather http ' + r.status);
    const j = await r.json();
    const daily = j.daily || {};
    const days = (daily.time || []).map((date, i) => {
      const code = daily.weather_code?.[i] ?? 0;
      return {
        date, code, text: WMO[code]?.[0] || '多云', icon: WMO[code]?.[1] || '⛅',
        tempMax: Math.round(daily.temperature_2m_max?.[i] ?? 22),
        tempMin: Math.round(daily.temperature_2m_min?.[i] ?? 12),
        precip: Math.round(daily.precipitation_probability_max?.[i] ?? 0),
        wind: Math.round(daily.wind_speed_10m_max?.[i] ?? 12),
        source: 'forecast'
      };
    });
    if (!days.length) throw new Error('weather empty');
    return { source: 'forecast', days, note: '来自 Open-Meteo 的逐日预报，出发前 3 天请再确认一次。' };
  } catch (err) {
    const fallback = seasonalWeather(lat, startDate, endDate);
    fallback.note = '实时天气暂时取不到，先展示季节气候参考；稍后可刷新重试。';
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}

async function geocodeSearch(q) {
  const api = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&accept-language=zh-CN&q=${encodeURIComponent(q)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const r = await fetch(api, {
      signal: controller.signal,
      headers: { 'User-Agent': 'TripMates/1.0 (travel planning demo)', 'Accept-Language': 'zh-CN,zh;q=0.9' }
    });
    if (!r.ok) throw new Error('geocode http ' + r.status);
    const arr = await r.json();
    return (Array.isArray(arr) ? arr : []).slice(0, 6).map((x) => ({
      name: String(x.name || x.display_name || '').slice(0, 100),
      address: String(x.display_name || '').slice(0, 200),
      lat: Number(x.lat), lng: Number(x.lon)
    })).filter((x) => Number.isFinite(x.lat) && Number.isFinite(x.lng));
  } finally {
    clearTimeout(timer);
  }
}

async function reverseGeocode(lat, lng) {
  const api = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&accept-language=zh-CN&lat=${lat}&lon=${lng}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const r = await fetch(api, {
      signal: controller.signal,
      headers: { 'User-Agent': 'TripMates/1.0 (travel planning demo)', 'Accept-Language': 'zh-CN,zh;q=0.9' }
    });
    if (!r.ok) throw new Error('reverse http ' + r.status);
    const j = await r.json();
    return { name: String(j.name || j.display_name || '').slice(0, 80), address: String(j.display_name || '').slice(0, 200) };
  } finally {
    clearTimeout(timer);
  }
}


async function recordMedia(roomId, pathname, kind, user) {
  if (!REMOTE_DB) return;
  try {
    const res = await fetch(SUPABASE_URL + '/rest/v1/trip_media', {
      method: 'POST',
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: 'Bearer ' + SUPABASE_KEY,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=minimal'
      },
      body: JSON.stringify([{ path: pathname, room_id: roomId, kind, uploaded_by: user.id }])
    });
    if (!res.ok) console.error('[storage] trip_media insert failed:', res.status, (await res.text()).slice(0, 120));
  } catch (err) {
    console.error('[storage] trip_media insert failed:', err.message);
  }
}

async function forgetMedia(pathname) {
  if (!REMOTE_DB) return;
  try {
    await fetch(SUPABASE_URL + '/rest/v1/trip_media?path=eq.' + encodeURIComponent(pathname), {
      method: 'DELETE',
      headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + SUPABASE_KEY }
    });
  } catch (_) {}
}

function decodeImageDataUrl(dataUrl) {
  const raw = String(dataUrl || '');
  const m = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(raw);
  if (!m) throw new OpError('图片格式仅支持 JPG / PNG / WebP');
  const buffer = Buffer.from(m[2], 'base64');
  if (buffer.length > 3.5 * 1024 * 1024) throw new OpError('图片超过 3.5MB，请压缩后重试');
  return { buffer, ext: m[1] === 'jpeg' ? 'jpg' : m[1], mime: 'image/' + m[1] };
}

async function supabaseStorageUpload(pathname, buffer, mime) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const res = await fetch(SUPABASE_URL + '/storage/v1/object/' + SUPABASE_STORAGE_BUCKET + '/' + pathname, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: 'Bearer ' + SUPABASE_KEY,
        'Content-Type': mime,
        'x-upsert': 'false'
      },
      body: buffer
    });
    if (!res.ok) throw new Error('Storage ' + res.status + ': ' + (await res.text()).slice(0, 160));
  } finally {
    clearTimeout(timer);
  }
}

async function supabaseStorageGet(pathname) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const res = await fetch(SUPABASE_URL + '/storage/v1/object/' + SUPABASE_STORAGE_BUCKET + '/' + pathname, {
      signal: controller.signal,
      headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + SUPABASE_KEY }
    });
    if (!res.ok) throw new Error('Storage ' + res.status);
    return { buffer: Buffer.from(await res.arrayBuffer()), mime: res.headers.get('content-type') || 'image/jpeg' };
  } finally {
    clearTimeout(timer);
  }
}

async function supabaseStorageDelete(pathname) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(SUPABASE_URL + '/storage/v1/object/' + SUPABASE_STORAGE_BUCKET + '/' + pathname, {
      method: 'DELETE',
      signal: controller.signal,
      headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + SUPABASE_KEY }
    });
    if (!res.ok && res.status !== 404) throw new Error('Storage ' + res.status);
  } finally {
    clearTimeout(timer);
  }
}

function localUploadFile(pathname) {
  return path.join(DATA_DIR, 'uploads', pathname);
}

async function uploadRoomImage(room, kind, dataUrl, user) {
  if (!REMOTE_DB && process.env.REQUIRE_SUPABASE_STORAGE === '1') throw new OpError('生产环境要求配置 Supabase Storage');
  const allowed = ['activity', 'checkin', 'inspiration', 'results', 'receipt'];
  if (!allowed.includes(kind)) throw new OpError('未知图片类型');
  const { buffer, ext, mime } = decodeImageDataUrl(dataUrl);
  const pathname = 'rooms/' + room.id + '/' + kind + '/' + uid(10) + '.' + ext;
  if (REMOTE_DB) {
    await supabaseStorageUpload(pathname, buffer, mime);
  } else {
    // 本地开发后备；生产环境配置 Supabase 后自动使用 Storage。
    const target = localUploadFile(pathname);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, buffer);
  }
  await recordMedia(room.id, pathname, kind, user || { id: 'unknown' });
  return { path: pathname, size: buffer.length, storage: REMOTE_DB ? 'supabase' : 'local' };
}

async function fetchPointWeather(lat, lng, date) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date());
  const maxDate = isoAddDays(today, 15);
  if (!safeDate(date, '') || date < today || date > maxDate) {
    return { available: false, reason: '该日期暂不在未来 15 天精确预报范围内' };
  }
  const api = 'https://api.open-meteo.com/v1/forecast?latitude=' + encodeURIComponent(lat) + '&longitude=' + encodeURIComponent(lng) +
    '&daily=weather_code,temperature_2m_max,temperature_2m_min,apparent_temperature_max,apparent_temperature_min,precipitation_probability_max,wind_speed_10m_max,uv_index_max&timezone=auto&start_date=' + date + '&end_date=' + date;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(api, { signal: controller.signal, headers: { 'User-Agent': 'TripMates/1.0' } });
    if (!res.ok) throw new Error('weather ' + res.status);
    const j = await res.json();
    const d = j.daily || {};
    const code = d.weather_code?.[0] ?? 0;
    return {
      available: true, date, source: 'open-meteo', provider: 'Open-Meteo',
      code, text: WMO[code]?.[0] || '多云', icon: WMO[code]?.[1] || '⛅',
      tempMax: Math.round(d.temperature_2m_max?.[0] ?? 0),
      tempMin: Math.round(d.temperature_2m_min?.[0] ?? 0),
      apparentMax: Math.round(d.apparent_temperature_max?.[0] ?? 0),
      apparentMin: Math.round(d.apparent_temperature_min?.[0] ?? 0),
      precip: Math.round(d.precipitation_probability_max?.[0] ?? 0),
      wind: Math.round(d.wind_speed_10m_max?.[0] ?? 0),
      uv: Math.round((d.uv_index_max?.[0] ?? 0) * 10) / 10,
      lat: Number(lat), lng: Number(lng)
    };
  } catch (err) {
    return { available: false, reason: '精确天气服务暂不可用，请稍后重试' };
  } finally {
    clearTimeout(timer);
  }
}

/* ------------------------------------------------------------------ */
/* 路由                                                                */
/* ------------------------------------------------------------------ */

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const pathname = url.pathname;
  try {
    if (pathname === '/api/health') {
      return sendJson(res, 200, {
        ok: true, rooms: Object.keys(db.rooms).length, time: nowISO(), version: '1.0.0',
        storage: {
          backend: REMOTE_DB ? 'supabase' : 'file', persistent: REMOTE_DB || (!/^[\\/]tmp([\\/]|$)/i.test(DATA_DIR)),
          backups: backupFiles().length, lastSavedAt: db.meta?.lastSavedAt || null, lastError: lastSaveError || null
        }
      });
    }

    if (pathname === '/api/session' && req.method === 'POST') {
      if (!rateLimit(req, 'session', 30, 60000)) return sendError(res, 429, '操作太频繁，请稍后再试');
      const body = await readBody(req, 20 * 1024);
      const name = text(body.name, 20, '');
      if (!name) return sendError(res, 400, '请输入一个昵称');
      let color = /^#[0-9a-fA-F]{6}$/.test(body.color || '') ? body.color : pickColor(name + Date.now());
      let user = null;
      user = { id: uid(9), name, color, createdAt: nowISO() };
      db.users[user.id] = user;
      const token = crypto.randomBytes(24).toString('hex');
      db.sessions[token] = user.id;
      for (const room of Object.values(db.rooms)) syncMemberProfiles(room);
      await saveDb();
      res.setHeader('Set-Cookie', `tm_token=${token}; Path=/; Max-Age=31536000; SameSite=Lax`);
      return sendJson(res, 200, { token, user: publicUser(user) });
    }

    if (pathname === '/api/me' && req.method === 'GET') {
      const user = requireUser(req, res);
      if (!user) return;
      return sendJson(res, 200, { user: publicUser(user) });
    }

    if (pathname === '/api/me' && req.method === 'PATCH') {
      const user = requireUser(req, res);
      if (!user) return;
      const body = await readBody(req, 20 * 1024);
      user.name = text(body.name, 20, user.name);
      if (/^#[0-9a-fA-F]{6}$/.test(body.color || '')) user.color = body.color;
      for (const room of Object.values(db.rooms)) {
        syncMemberProfiles(room);
        if (room.members.some((m) => m.id === user.id)) {
          room.version++;
          broadcast(room.id, 'room', { room: publicRoom(room, user.id), reason: 'profile' });
        }
      }
      await saveDb();
      return sendJson(res, 200, { user: publicUser(user) });
    }


    if (pathname === '/api/config') {
      return sendJson(res, 200, {
        amapKey: AMAP_JS_KEY,
        amapSecurityCode: AMAP_SECURITY_CODE,
        storage: REMOTE_DB ? 'supabase' : 'local'
      });
    }

    if (pathname === '/api/destinations') {
      return sendJson(res, 200, {
        destinations: DESTINATIONS.map((d) => ({
          id: d.id, name: d.name, region: d.region, center: d.center, emoji: d.emoji,
          scene: d.scene, sceneName: d.sceneName, gradient: d.gradient, intro: d.intro,
          bestMonths: d.bestMonths, budgetPerDay: d.budgetPerDay, photoSpots: d.photoSpots
        }))
      });
    }

    if (pathname === '/api/demo' && req.method === 'POST') {
      const user = requireUser(req, res);
      if (!user) return;
      const room = db.rooms['demo-room'];
      if (!room) return sendError(res, 404, '示例旅程暂不可用');
      getRoomAccess(user, room);
      await saveDb();
      return sendJson(res, 200, { roomId: room.id });
    }

    if (pathname === '/api/rooms' && req.method === 'GET') {
      const user = requireUser(req, res);
      if (!user) return;
      const includeArchived = url.searchParams.get('archived') === '1';
      const rooms = Object.values(db.rooms)
        .filter((r) => (r.isDemo || r.members.some((m) => m.id === user.id)))
        .filter((r) => includeArchived || !r.archived)
        .map((r) => roomSummary(r, user))
        .sort((a, b) => (a.isDemo === b.isDemo ? String(b.updatedAt).localeCompare(String(a.updatedAt)) : a.isDemo ? -1 : 1));
      return sendJson(res, 200, { rooms, demoRoomId: db.meta.demoRoomId || 'demo-room' });
    }

    if (pathname === '/api/rooms' && req.method === 'POST') {
      const user = requireUser(req, res);
      if (!user) return;
      const body = await readBody(req);
      const preset = DESTINATIONS.find((d) => d.id === body.destinationId) || null;
      const custom = preset ? null : buildCustomDestination(body.customDestination);
      if (!preset && body.destinationId === 'custom' && !custom) return sendError(res, 400, '请填写自定义路线名称');
      const destination = preset || custom;
      const startDate = safeDate(body.startDate, isoAddDays(new Date().toISOString().slice(0, 10), 14));
      const rawDays = number(body.days, 1, 30, 3);
      const endDate = isoAddDays(startDate, rawDays - 1);
      const room = makeRoom({
        owner: user, title: body.title, destination,
        destinationId: preset ? preset.id : 'custom', startDate, endDate,
        budget: body.budget, travelers: body.travelers, vibe: body.vibe,
        autoPlan: !!destination && body.autoPlan !== false && !custom
      });
      if (custom && body.routePreset === 'yunnan') applyYunnanRoute(room, user);
      db.rooms[room.id] = room;
      await saveDb(true);
      return sendJson(res, 200, { room: publicRoom(room, user.id), roomId: room.id });
    }

    if (pathname === '/api/rooms/join' && req.method === 'POST') {
      if (!rateLimit(req, 'join', 20, 600000)) return sendError(res, 429, '尝试次数太多，请 10 分钟后再试');
      const user = requireUser(req, res);
      if (!user) return;
      const body = await readBody(req, 20 * 1024);
      const code = text(body.code, 10, '').toUpperCase();
      const room = Object.values(db.rooms).find((r) => r.code === code);
      if (!room) return sendError(res, 404, '邀请码不正确，再检查一下？');
      if (room.archived) return sendError(res, 400, '这个旅程已归档');
      let member = room.members.find((m) => m.id === user.id);
      if (!member) {
        member = makeMember(user, 'member');
        room.members.push(member);
        room.luggage.personal[user.id] = room.luggage.personal[user.id] || [];
        room.version++;
        room.updatedAt = nowISO();
        logAction(room, user, '加入了旅程');
        await saveDb(true);
        broadcast(room.id, 'room', { room: publicRoom(room, user.id), reason: 'member-joined' });
        broadcastPresence(room.id);
      }
      return sendJson(res, 200, { room: publicRoom(room, user.id), roomId: room.id });
    }

    const streamMatch = pathname.match(/^\/api\/rooms\/([a-zA-Z0-9_-]+)\/stream$/);
    if (streamMatch && req.method === 'GET') {
      const room = db.rooms[streamMatch[1]];
      if (!room) return sendError(res, 404, '旅程不存在');
      const user = authUser(req);
      if (!user) return sendError(res, 401, '请先登录');
      const member = getRoomAccess(user, room);
      if (!member) return sendError(res, 403, '尚未加入旅程');
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no'
      });
      res.write('retry: 2500\n\n');
      const conn = { res, user, at: Date.now() };
      if (!streams.has(room.id)) streams.set(room.id, new Set());
      streams.get(room.id).add(conn);
      sseWrite(res, 'hello', { room: publicRoom(room, user.id), online: onlineUsers(room.id) });
      broadcastPresence(room.id);
      const heartbeat = setInterval(() => {
        try { res.write(': ping\n\n'); } catch (_) {}
      }, 24000);
      req.on('close', () => {
        clearInterval(heartbeat);
        const set = streams.get(room.id);
        if (set) set.delete(conn);
        if (set && !set.size) streams.delete(room.id);
        broadcastPresence(room.id);
      });
      return;
    }

    const opsMatch = pathname.match(/^\/api\/rooms\/([a-zA-Z0-9_-]+)\/ops$/);
    if (opsMatch && req.method === 'POST') {
      const ctx = roomFor(req, res, opsMatch[1]);
      if (!ctx) return;
      if (ctx.room.archived) return sendError(res, 403, '旅程已归档，恢复后才能编辑');
      const body = await readBody(req);
      const summary = applyOps(ctx.room, ctx.user, body.ops);
      await saveDb();
      const packed = publicRoom(ctx.room, ctx.user.id);
      broadcast(ctx.room.id, 'room', { room: packed, reason: summary, actor: publicUser(ctx.user), at: nowISO() });
      return sendJson(res, 200, { room: packed, summary });
    }

    const roomMatch = pathname.match(/^\/api\/rooms\/([a-zA-Z0-9_-]+)$/);
    if (roomMatch && req.method === 'GET') {
      const ctx = roomFor(req, res, roomMatch[1]);
      if (!ctx) return;
      return sendJson(res, 200, { room: publicRoom(ctx.room, ctx.user.id), role: ctx.member.role });
    }

    if (roomMatch && req.method === 'DELETE') {
      const ctx = roomFor(req, res, roomMatch[1]);
      if (!ctx) return;
      if (ctx.room.ownerId !== ctx.user.id) return sendError(res, 403, '只有房主可以删除旅程');
      if (ctx.room.isDemo) return sendError(res, 400, '示例旅程不能被删除');
      delete db.rooms[ctx.room.id];
      await saveDb(true);
      return sendJson(res, 200, { ok: true });
    }

    const archiveMatch = pathname.match(/^\/api\/rooms\/([a-zA-Z0-9_-]+)\/archive$/);
    if (archiveMatch && req.method === 'POST') {
      const ctx = roomFor(req, res, archiveMatch[1]);
      if (!ctx) return;
      if (ctx.room.ownerId !== ctx.user.id) return sendError(res, 403, '只有房主可以归档旅程');
      if (ctx.room.isDemo) return sendError(res, 400, '示例旅程不能归档');
      const body = await readBody(req, 20 * 1024);
      ctx.room.archived = !!body.archived;
      ctx.room.version++;
      ctx.room.updatedAt = nowISO();
      logAction(ctx.room, ctx.user, ctx.room.archived ? '归档了旅程' : '恢复了旅程');
      await saveDb(true);
      broadcast(ctx.room.id, 'room', { room: publicRoom(ctx.room, ctx.user.id), reason: 'archive' });
      return sendJson(res, 200, { ok: true, archived: ctx.room.archived });
    }

    const duplicateMatch = pathname.match(/^\/api\/rooms\/([a-zA-Z0-9_-]+)\/duplicate$/);
    if (duplicateMatch && req.method === 'POST') {
      const ctx = roomFor(req, res, duplicateMatch[1]);
      if (!ctx) return;
      const body = await readBody(req, 20 * 1024);
      const old = ctx.room;
      const destination = DESTINATIONS.find((d) => d.id === old.destinationId) || null;
      const duration = Math.max(1, dateDiffInclusive(old.startDate, old.endDate));
      const startDate = safeDate(body.startDate, isoAddDays(new Date().toISOString().slice(0, 10), 30));
      const room = makeRoom({
        owner: ctx.user, title: text(body.title, 80, old.title + ' · 复刻'),
        destination, destinationId: old.destinationId, startDate,
        endDate: isoAddDays(startDate, duration - 1), budget: old.meta.budget,
        travelers: old.meta.travelers, vibe: old.vibe, autoPlan: false
      });
      room.meta = { ...clone(old.meta), ...room.meta, notes: old.meta.notes || '' };
      room.days = clone(old.days).map((day, i) => ({
        ...day, id: uid(7), date: isoAddDays(startDate, i),
        todos: (day.todos || []).map((t) => ({ ...t, id: uid(5), done: false })),
        activities: (day.activities || []).map((a) => ({ ...a, id: uid(8), createdBy: ctx.user.id, createdAt: nowISO() }))
      }));
      room.luggage.shared = old.luggage.shared.map((item) => ({ ...item, id: uid(6), done: false, createdBy: ctx.user.id }));
      room.luggage.personal = { [ctx.user.id]: (old.luggage.personal[ctx.user.id] || []).map((item) => ({ ...item, id: uid(6), done: false })) };
      room.prep = clone(old.prep);
      room.prep.documents = room.prep.documents.map((d) => ({ ...d, id: uid(6), done: false }));
      room.prep.reminders = room.prep.reminders.map((r) => ({ ...r, id: uid(6), done: false }));
      room.expenses = [];
      room.logs = [];
      room.isDemo = false;
      db.rooms[room.id] = room;
      await saveDb(true);
      return sendJson(res, 200, { room: publicRoom(room, ctx.user.id), roomId: room.id });
    }

    const leaveMatch = pathname.match(/^\/api\/rooms\/([a-zA-Z0-9_-]+)\/leave$/);
    if (leaveMatch && req.method === 'POST') {
      const ctx = roomFor(req, res, leaveMatch[1]);
      if (!ctx) return;
      if (ctx.room.ownerId === ctx.user.id) return sendError(res, 400, '房主不能直接退出，请先转让或删除旅程');
      ctx.room.members = ctx.room.members.filter((m) => m.id !== ctx.user.id);
      delete ctx.room.luggage.personal[ctx.user.id];
      ctx.room.version++;
      logAction(ctx.room, ctx.user, '退出了旅程');
      await saveDb(true);
      broadcast(ctx.room.id, 'room', { room: publicRoom(ctx.room, ctx.room.ownerId), reason: 'member-left' });
      return sendJson(res, 200, { ok: true });
    }

    const memberMatch = pathname.match(/^\/api\/rooms\/([a-zA-Z0-9_-]+)\/members\/([a-zA-Z0-9_-]+)$/);
    if (memberMatch && req.method === 'DELETE') {
      const ctx = roomFor(req, res, memberMatch[1]);
      if (!ctx) return;
      if (ctx.room.ownerId !== ctx.user.id) return sendError(res, 403, '只有房主可以移除成员');
      const target = memberMatch[2];
      if (target === ctx.room.ownerId) return sendError(res, 400, '不能移除房主');
      const member = ctx.room.members.find((m) => m.id === target);
      if (!member) return sendError(res, 404, '成员不存在');
      ctx.room.members = ctx.room.members.filter((m) => m.id !== target);
      delete ctx.room.luggage.personal[target];
      ctx.room.version++;
      logAction(ctx.room, ctx.user, `移除了成员 ${member.name}`);
      await saveDb(true);
      broadcast(ctx.room.id, 'room', { room: publicRoom(ctx.room, ctx.room.ownerId), reason: 'member-removed' });
      return sendJson(res, 200, { ok: true });
    }

    const transferMatch = pathname.match(/^\/api\/rooms\/([a-zA-Z0-9_-]+)\/transfer$/);
    if (transferMatch && req.method === 'POST') {
      const ctx = roomFor(req, res, transferMatch[1]);
      if (!ctx) return;
      if (ctx.room.ownerId !== ctx.user.id) return sendError(res, 403, '只有房主可以转让');
      const body = await readBody(req, 20 * 1024);
      const target = ctx.room.members.find((m) => m.id === body.memberId);
      if (!target) return sendError(res, 400, '请选择一位成员');
      const old = ctx.room.members.find((m) => m.id === ctx.room.ownerId);
      if (old) old.role = 'member';
      target.role = 'owner';
      ctx.room.ownerId = target.id;
      ctx.room.version++;
      logAction(ctx.room, ctx.user, `把房主转让给了 ${target.name}`);
      await saveDb(true);
      broadcast(ctx.room.id, 'room', { room: publicRoom(ctx.room, ctx.user.id), reason: 'transfer' });
      return sendJson(res, 200, { ok: true });
    }


    const imageMatch = pathname.match(/^\/api\/rooms\/([a-zA-Z0-9_-]+)\/images$/);
    if (imageMatch) {
      const ctx = roomFor(req, res, imageMatch[1]);
      if (!ctx) return;
      if (req.method === 'POST') {
        if (ctx.room.archived) return sendError(res, 403, '旅程已归档，恢复后才能上传图片');
        const body = await readBody(req, 5 * 1024 * 1024);
        const kind = String(body.kind || 'activity');
        const uploaded = await uploadRoomImage(ctx.room, kind, body.dataUrl, ctx.user);
        const token = getToken(req);
        return sendJson(res, 200, {
          ...uploaded,
          url: '/api/rooms/' + ctx.room.id + '/images?path=' + encodeURIComponent(uploaded.path) + '&token=' + encodeURIComponent(token)
        });
      }
      if (req.method === 'GET') {
        const pathnameValue = validRoomImagePath(ctx.room.id, url.searchParams.get('path'));
        if (!pathnameValue) return sendError(res, 400, '图片路径无效');
        try {
          if (REMOTE_DB) {
            const obj = await supabaseStorageGet(pathnameValue);
            res.writeHead(200, { 'Content-Type': obj.mime, 'Cache-Control': 'private, max-age=3600' });
            return res.end(obj.buffer);
          }
          const file = localUploadFile(pathnameValue);
          if (!fs.existsSync(file)) return sendError(res, 404, '图片不存在');
          res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=3600' });
          return fs.createReadStream(file).pipe(res);
        } catch (err) {
          return sendError(res, 404, '图片读取失败');
        }
      }
      if (req.method === 'DELETE') {
        if (ctx.room.archived) return sendError(res, 403, '旅程已归档，恢复后才能删除图片');
        const pathnameValue = validRoomImagePath(ctx.room.id, url.searchParams.get('path'));
        if (!pathnameValue) return sendError(res, 400, '图片路径无效');
        try {
          if (REMOTE_DB) await supabaseStorageDelete(pathnameValue);
          else { const f = localUploadFile(pathnameValue); if (fs.existsSync(f)) fs.unlinkSync(f); }
          await forgetMedia(pathnameValue);
        } catch (err) {
          console.error('[storage] delete failed:', err.message);
        }
        return sendJson(res, 200, { ok: true });
      }
      return sendError(res, 405, '不支持的请求方式');
    }

    if (pathname === '/api/point-weather') {
      if (!rateLimit(req, 'point-weather', 60)) return sendError(res, 429, '查询太频繁，请稍后再试');
      const lat = Number(url.searchParams.get('lat'));
      const lng = Number(url.searchParams.get('lng'));
      const date = safeDate(url.searchParams.get('date'), '');
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || !date) return sendError(res, 400, '缺少点位坐标或日期');
      return sendJson(res, 200, await fetchPointWeather(lat, lng, date));
    }

    if (pathname === '/api/weather') {
      if (!rateLimit(req, 'weather', 40)) return sendError(res, 429, '查询太频繁，请稍后再试');
      const lat = Number(url.searchParams.get('lat'));
      const lng = Number(url.searchParams.get('lng'));
      const start = safeDate(url.searchParams.get('start'), new Date().toISOString().slice(0, 10));
      const end = safeDate(url.searchParams.get('end'), start);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return sendError(res, 400, '缺少有效坐标');
      const data = await fetchWeather(lat, lng, start, end);
      return sendJson(res, 200, data);
    }

    if (pathname === '/api/geo/search') {
      if (!rateLimit(req, 'geo', 25)) return sendError(res, 429, '搜索太频繁，请稍后再试');
      const q = text(url.searchParams.get('q'), 80, '');
      if (q.length < 2) return sendError(res, 400, '至少输入两个字');
      try {
        return sendJson(res, 200, { results: await geocodeSearch(q) });
      } catch (err) {
        return sendJson(res, 200, { results: [], offline: true });
      }
    }

    if (pathname === '/api/geo/reverse') {
      if (!rateLimit(req, 'geo', 25)) return sendError(res, 429, '请求太频繁');
      const lat = Number(url.searchParams.get('lat'));
      const lng = Number(url.searchParams.get('lng'));
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return sendError(res, 400, '坐标无效');
      try {
        return sendJson(res, 200, await reverseGeocode(lat, lng));
      } catch (err) {
        return sendJson(res, 200, { name: '', address: '', offline: true });
      }
    }

    if (pathname.startsWith('/api/')) return sendError(res, 404, '接口不存在');
    if (req.method === 'GET' || req.method === 'HEAD') {
      const served = serveStatic(req, res, pathname);
      if (served !== false) return;
    }
    return sendError(res, 405, '不支持的请求方式');
  } catch (err) {
    if (err && err.status) return sendError(res, err.status, err.message);
    console.error('[server]', req.method, pathname, err);
    if (!res.headersSent) return sendError(res, 500, '服务器开小差了，请稍后再试');
    try { res.end(); } catch (_) {}
  }
});

initDatabase().then(() => {
  server.listen(PORT, HOST, () => {
    console.log(`\n  同行 TripMates running at http://localhost:${PORT}\n  data: ${REMOTE_DB ? 'Supabase (' + SUPABASE_TABLE + ')' : DB_FILE}\n  backups: ${BACKUP_DIR}\n`);
  });
}).catch((err) => {
  console.error('[db] startup failed:', err.message);
  process.exit(1);
});

async function shutdown() {
  try { await saveDb(true); } catch (_) {}
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 4000).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
