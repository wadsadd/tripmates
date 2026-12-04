/* ============================================================
   同行 TripMates — 地图、路线与交通估算（无第三方依赖）
   ============================================================ */

export const TRANSPORT_MODES = {
  walk: { label: '步行', icon: 'walk', speed: 4.6, base: 0, perKm: 0, wait: 0, note: '适合 1.5km 内' },
  transit: { label: '地铁公交', icon: 'train', speed: 19, base: 3, perKm: 0.28, wait: 7, note: '含候车与换乘' },
  bus: { label: '公交', icon: 'bus', speed: 16, base: 2, perKm: 0.22, wait: 8, note: '慢一点，看城市' },
  taxi: { label: '打车', icon: 'taxi', speed: 29, base: 10, perKm: 2.4, wait: 4, note: '按网约车估算' },
  drive: { label: '自驾', icon: 'car', speed: 36, base: 0, perKm: 1.15, wait: 0, note: '含油费与损耗' },
  train: { label: '高铁', icon: 'train', speed: 175, base: 15, perKm: 0.42, wait: 18, note: '城际出行参考' }
};

export const MODE_ORDER = ['walk', 'transit', 'bus', 'taxi', 'drive', 'train'];

export function haversine(lat1, lng1, lat2, lng2) {
  if (![lat1, lng1, lat2, lng2].every((n) => Number.isFinite(Number(n)))) return 0;
  const R = 6371;
  const toRad = (d) => d * Math.PI / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function legEstimate(a, b, mode = 'walk') {
  const conf = TRANSPORT_MODES[mode] || TRANSPORT_MODES.walk;
  if (!a || !b || a.lat == null || b.lat == null) {
    return { distance: 0, minutes: 0, cost: 0, mode, label: conf.label, icon: conf.icon };
  }
  const raw = haversine(Number(a.lat), Number(a.lng), Number(b.lat), Number(b.lng));
  const distance = Math.round(raw * 1.22 * 10) / 10; // 道路弯曲系数
  let minutes = distance / conf.speed * 60 + conf.wait;
  if (distance < 0.25 && mode !== 'walk') minutes = Math.min(minutes, 8);
  minutes = Math.max(distance < 0.1 ? 0 : 3, Math.round(minutes));
  let cost = conf.base + distance * conf.perKm;
  if (mode === 'walk') cost = 0;
  return {
    distance, minutes, cost: Math.round(cost * 10) / 10,
    mode, label: conf.label, icon: conf.icon, note: conf.note
  };
}

export function routeStats(points, mode = 'walk') {
  const list = (points || []).filter((p) => p && p.lat != null && p.lng != null);
  let distance = 0, minutes = 0, cost = 0, legs = 0;
  for (let i = 1; i < list.length; i++) {
    const leg = legEstimate(list[i - 1], list[i], mode);
    distance += leg.distance;
    minutes += leg.minutes;
    cost += leg.cost;
    if (leg.distance > 0) legs++;
  }
  return {
    distance: Math.round(distance * 10) / 10,
    minutes: Math.round(minutes),
    cost: Math.round(cost * 10) / 10,
    legs
  };
}

export function compareModes(points) {
  return MODE_ORDER.map((mode) => ({ mode, ...routeStats(points, mode), ...TRANSPORT_MODES[mode] }));
}

function pathDistance(list) {
  let total = 0;
  for (let i = 1; i < list.length; i++) total += haversine(list[i - 1].lat, list[i - 1].lng, list[i].lat, list[i].lng);
  return total;
}

export function planRoute(activities) {
  const valid = (activities || []).filter((a) => a.lat != null && a.lng != null);
  if (valid.length < 2) return (activities || []).map((a) => a.id);
  const hotel = valid.find((a) => a.type === '住宿');
  const start = hotel || valid[0];
  const rest = valid.filter((a) => a.id !== start.id);
  // 最近邻
  const ordered = [start];
  const pool = [...rest];
  while (pool.length) {
    const last = ordered[ordered.length - 1];
    let best = 0;
    let bestD = Infinity;
    pool.forEach((p, i) => {
      const d = haversine(last.lat, last.lng, p.lat, p.lng);
      if (d < bestD) { bestD = d; best = i; }
    });
    ordered.push(pool.splice(best, 1)[0]);
  }
  // 2-opt（固定起点）
  let improved = true;
  let guard = 0;
  while (improved && guard++ < 40) {
    improved = false;
    for (let i = 1; i < ordered.length - 1; i++) {
      for (let k = i + 1; k < ordered.length; k++) {
        const a = ordered[i - 1], b = ordered[i], c = ordered[k], d = ordered[k + 1];
        const before = haversine(a.lat, a.lng, b.lat, b.lng) + (d ? haversine(c.lat, c.lng, d.lat, d.lng) : 0);
        const after = haversine(a.lat, a.lng, c.lat, c.lng) + (d ? haversine(b.lat, b.lng, d.lat, d.lng) : 0);
        if (after + 0.02 < before) {
          const segment = ordered.slice(i, k + 1).reverse();
          ordered.splice(i, segment.length, ...segment);
          improved = true;
        }
      }
    }
  }
  const ids = ordered.map((a) => a.id);
  // 没有坐标的点保持在后
  (activities || []).forEach((a) => { if (!ids.includes(a.id)) ids.push(a.id); });
  return ids;
}

export function formatKm(km) {
  if (!km) return '0 m';
  return km < 1 ? Math.round(km * 1000) + ' m' : km.toFixed(1) + ' km';
}

export function formatMinutes(min) {
  if (!min) return '0 分钟';
  if (min < 60) return Math.round(min) + ' 分钟';
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return h + ' 小时' + (m ? ' ' + m + ' 分' : '');
}

/* ------------------------------------------------------------------ */
/* 轻量地图                                                            */
/* ------------------------------------------------------------------ */

const TILE_SIZE = 256;
const MAX_ZOOM = 17;
const MIN_ZOOM = 3;
let mapCounter = 0;

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function clampLat(lat) { return Math.max(-85, Math.min(85, lat)); }

export class TripMap {
  constructor(el, options = {}) {
    this.el = el;
    this.id = 'map' + (++mapCounter);
    this.lat = Number(options.center?.lat) || 30.5;
    this.lng = Number(options.center?.lng) || 104;
    this.zoom = options.zoom || 12;
    this.points = (options.points || []).filter((p) => p && p.lat != null && p.lng != null);
    this.mode = options.mode || 'walk';
    this.onMarker = options.onMarker || null;
    this.onPick = options.onPick || null;
    this.pickMode = !!options.pickMode;
    this.interactive = options.interactive !== false;
    this.tileCount = 0;
    this.tileErrors = 0;
    this.loadedTiles = 0;
    this.moved = false;
    this.dragging = false;
    this._build();
    this._bind();
    if (this.points.length) this.fit(this.points);
    this.render();
    if (typeof ResizeObserver !== 'undefined') {
      this._ro = new ResizeObserver(() => this.render());
      this._ro.observe(this.el);
    }
  }

  _build() {
    this.el.innerHTML = `
      <div class="map-fallback"><div class="map-river"></div><div class="map-blocks"></div><div class="map-fallback-note">路线示意地图 · 点位按真实坐标落点</div></div>
      <div class="trip-map-tiles" data-tiles></div>
      <div class="trip-map-overlay">
        <svg class="map-overlay-svg" data-svg aria-hidden="true"></svg>
        <div class="map-markers" data-markers></div>
      </div>
      <div class="map-controls">
        <button type="button" class="map-ctrl" data-zoom="in" aria-label="放大地图"><svg class="ic"><use href="#i-plus"></use></svg></button>
        <button type="button" class="map-ctrl" data-zoom="out" aria-label="缩小地图"><svg class="ic"><use href="#i-minus"></use></svg></button>
        <button type="button" class="map-ctrl" data-zoom="fit" aria-label="回到路线"><svg class="ic"><use href="#i-target"></use></svg></button>
      </div>
      <div class="map-legend"><span><i></i>景点</span><span><i class="food"></i>吃饭</span><span><i class="stay"></i>住宿</span></div>
      <div class="map-attrib">© OpenStreetMap contributors</div>
    `;
    this.tiles = this.el.querySelector('[data-tiles]');
    this.svg = this.el.querySelector('[data-svg]');
    this.markers = this.el.querySelector('[data-markers]');
  }

  _bind() {
    if (!this.interactive) return;
    this._onPointerDown = (e) => {
      if (e.target.closest('.map-marker, .map-ctrl')) return;
      if (e.button !== undefined && e.button !== 0) return;
      this.dragging = true;
      this.moved = false;
      this.startX = e.clientX;
      this.startY = e.clientY;
      this.startLat = this.lat;
      this.startLng = this.lng;
      this.el.classList.add('dragging');
      this.el.setPointerCapture?.(e.pointerId);
    };
    this._onPointerMove = (e) => {
      if (!this.dragging) return;
      const dx = e.clientX - this.startX;
      const dy = e.clientY - this.startY;
      if (Math.abs(dx) + Math.abs(dy) > 3) this.moved = true;
      const center = this.project(this.startLat, this.startLng, this.zoom);
      const next = this.unproject(center.x - dx, center.y - dy, this.zoom);
      this.lat = next.lat;
      this.lng = next.lng;
      this.render();
    };
    this._onPointerUp = (e) => {
      if (!this.dragging) return;
      this.dragging = false;
      this.el.classList.remove('dragging');
      if (!this.moved && this.pickMode && this.onPick) {
        const rect = this.el.getBoundingClientRect();
        const pt = this.unproject(
          this.project(this.lat, this.lng, this.zoom).x + (e.clientX - rect.left) - rect.width / 2,
          this.project(this.lat, this.lng, this.zoom).y + (e.clientY - rect.top) - rect.height / 2,
          this.zoom
        );
        this.onPick(pt.lat, pt.lng);
      }
    };
    this._onWheel = (e) => {
      e.preventDefault();
      this.setZoom(this.zoom + (e.deltaY < 0 ? 1 : -1));
    };
    this.el.addEventListener('pointerdown', this._onPointerDown);
    this.el.addEventListener('pointermove', this._onPointerMove);
    this.el.addEventListener('pointerup', this._onPointerUp);
    this.el.addEventListener('pointercancel', this._onPointerUp);
    this.el.addEventListener('wheel', this._onWheel, { passive: false });
    this.el.addEventListener('dblclick', (e) => {
      if (e.target.closest('.map-marker, .map-ctrl')) return;
      this.setZoom(this.zoom + 1);
    });
    this.el.querySelectorAll('[data-zoom]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const action = btn.dataset.zoom;
        if (action === 'in') this.setZoom(this.zoom + 1);
        else if (action === 'out') this.setZoom(this.zoom - 1);
        else this.fit(this.points);
      });
    });
  }

  setPoints(points) {
    this.points = (points || []).filter((p) => p && p.lat != null && p.lng != null);
    if (this.points.length) this.fit(this.points);
    this.render();
  }

  setCenter(lat, lng, zoom) {
    this.lat = Number(lat) || this.lat;
    this.lng = Number(lng) || this.lng;
    if (zoom) this.zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom));
    this.render();
  }

  setZoom(z) {
    const next = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z));
    if (next === this.zoom) return;
    this.zoom = next;
    this.render();
  }

  project(lat, lng, z = this.zoom) {
    const scale = TILE_SIZE * Math.pow(2, z);
    const sin = Math.sin(clampLat(lat) * Math.PI / 180);
    return {
      x: (lng + 180) / 360 * scale,
      y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale
    };
  }

  unproject(x, y, z = this.zoom) {
    const scale = TILE_SIZE * Math.pow(2, z);
    const lng = x / scale * 360 - 180;
    const n = Math.PI - 2 * Math.PI * y / scale;
    const lat = 180 / Math.PI * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
    return { lat, lng };
  }

  fit(points) {
    const list = (points || []).filter((p) => p && p.lat != null && p.lng != null);
    if (!list.length) return;
    const rect = this.el.getBoundingClientRect();
    const w = Math.max(240, rect.width || 560);
    const h = Math.max(180, rect.height || 320);
    if (list.length === 1) {
      this.lat = Number(list[0].lat);
      this.lng = Number(list[0].lng);
      this.zoom = Math.max(this.zoom, 13);
      return;
    }
    let minLat = 90, maxLat = -90, minLng = 180, maxLng = -180;
    for (const p of list) {
      minLat = Math.min(minLat, p.lat); maxLat = Math.max(maxLat, p.lat);
      minLng = Math.min(minLng, p.lng); maxLng = Math.max(maxLng, p.lng);
    }
    // 加一点边距
    const latPad = Math.max((maxLat - minLat) * 0.18, 0.003);
    const lngPad = Math.max((maxLng - minLng) * 0.18, 0.003);
    minLat -= latPad; maxLat += latPad; minLng -= lngPad; maxLng += lngPad;
    let chosen = 12;
    for (let z = MAX_ZOOM; z >= MIN_ZOOM; z--) {
      const a = this.project(maxLat, minLng, z);
      const b = this.project(minLat, maxLng, z);
      if (Math.abs(b.x - a.x) <= w - 80 && Math.abs(b.y - a.y) <= h - 70) { chosen = z; break; }
    }
    this.zoom = chosen;
    this.lat = (minLat + maxLat) / 2;
    this.lng = (minLng + maxLng) / 2;
  }

  render() {
    if (!this.el.isConnected) return;
    const w = this.el.clientWidth;
    const h = this.el.clientHeight;
    if (!w || !h) return;
    const center = this.project(this.lat, this.lng, this.zoom);
    const originX = center.x - w / 2;
    const originY = center.y - h / 2;
    this._renderTiles(originX, originY, w, h);
    this._renderRoute(center, w, h);
    this._renderMarkers(center, w, h);
  }

  _renderTiles(ox, oy, w, h) {
    const z = this.zoom;
    const n = Math.pow(2, z);
    const left = this.unproject(ox, oy, z);
    const right = this.unproject(ox + w, oy + h, z);
    const x0 = Math.floor((left.lng + 180) / 360 * n);
    const x1 = Math.floor((right.lng + 180) / 360 * n);
    const y0 = Math.max(0, Math.floor((1 - Math.log(Math.tan(left.lat * Math.PI / 180) + 1 / Math.cos(left.lat * Math.PI / 180)) / Math.PI) / 2 * n));
    const y1 = Math.min(n - 1, Math.floor((1 - Math.log(Math.tan(right.lat * Math.PI / 180) + 1 / Math.cos(right.lat * Math.PI / 180)) / Math.PI) / 2 * n));
    const key = `${z}/${x0}/${x1}/${y0}/${y1}/${Math.round(ox)}/${Math.round(oy)}`;
    if (this._tileKey === key) return;
    this._tileKey = key;
    const frag = document.createDocumentFragment();
    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        if (y < 0 || y >= n) continue;
        const wx = ((x % n) + n) % n;
        const left2 = x * TILE_SIZE - ox;
        const top2 = y * TILE_SIZE - oy;
        const img = document.createElement('img');
        img.className = 'map-tile';
        img.alt = '';
        img.draggable = false;
        img.loading = 'lazy';
        img.src = `https://tile.openstreetmap.org/${z}/${wx}/${y}.png`;
        img.style.left = left2 + 'px';
        img.style.top = top2 + 'px';
        img.onload = () => { this.loadedTiles++; img.classList.add('loaded'); this.el.classList.add('tiles-ready'); };
        img.onerror = () => img.remove();
        frag.appendChild(img);
      }
    }
    this.tiles.replaceChildren(frag);
    if (!this._fallbackTimer) {
      this._fallbackTimer = setTimeout(() => {
        if (!this.loadedTiles) {
          this.el.classList.add('no-tiles');
          const attrib = this.el.querySelector('.map-attrib');
          if (attrib) attrib.textContent = '路线示意 · 点位按真实坐标投影';
        }
      }, 2600);
    }
  }

  _screen(lat, lng, center, w, h) {
    const p = this.project(lat, lng, this.zoom);
    return { x: p.x - center.x + w / 2, y: p.y - center.y + h / 2 };
  }

  _renderRoute(center, w, h) {
    if (this.points.length < 2) {
      this.svg.innerHTML = '';
      return;
    }
    const pts = this.points.map((p) => this._screen(Number(p.lat), Number(p.lng), center, w, h));
    let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const curve = Math.min(26, Math.hypot(b.x - a.x, b.y - a.y) * 0.18);
      d += ` Q ${(mx).toFixed(1)} ${(my - curve).toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
    }
    this.svg.innerHTML = `<path class="map-route-path" d="${d}"/><path class="map-route-dash" d="${d}"/>`;
  }

  _renderMarkers(center, w, h) {
    const frag = document.createDocumentFragment();
    const placed = [];
    this.points.forEach((p, i) => {
      const pos = this._screen(Number(p.lat), Number(p.lng), center, w, h);
      if (pos.x < -80 || pos.x > w + 80 || pos.y < -80 || pos.y > h + 80) return;
      // 多点重合时做轻微错位，避免完全叠在一起
      let dx = 0, dy = 0, guard = 0;
      while (placed.some((q) => Math.hypot(pos.x + dx - q.x, pos.y + dy - q.y) < 30) && guard++ < 8) {
        dx += 19;
        dy -= 15;
      }
      placed.push({ x: pos.x + dx, y: pos.y + dy });
      const typeClass = p.type === '餐厅' ? 'type-food' : p.type === '住宿' ? 'type-stay' : p.type === '交通' ? 'type-transport' : p.type === '购物' ? 'type-shopping' : '';
      const div = document.createElement('div');
      div.className = `map-marker ${typeClass}`;
      div.style.left = (pos.x + dx) + 'px';
      div.style.top = (pos.y + dy) + 'px';
      div.style.zIndex = String(4 + i);
      div.innerHTML = `<div class="marker-pin"><span>${i + 1}</span></div><div class="marker-label">${esc(p.title || '地点')}</div>`;
      div.addEventListener('click', (e) => {
        e.stopPropagation();
        this.onMarker?.(p, i);
      });
      frag.appendChild(div);
    });
    this.markers.replaceChildren(frag);
  }
}
