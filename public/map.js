/* ============================================================
   同行 TripMates — 高德地图 / 真实路线 / POI 搜索
   所有路线、耗时、距离均来自 AMap JS API，不再估算。
   ============================================================ */

export const TRANSPORT_MODES = {
  walk: { key: 'walk', label: '步行', icon: 'walk', amap: 'walk', nav: 'walk' },
  transit: { key: 'transit', label: '公交/地铁', icon: 'train', amap: 'transfer', nav: 'bus' },
  drive: { key: 'drive', label: '打车/驾车', icon: 'taxi', amap: 'driving', nav: 'car' },
  ride: { key: 'ride', label: '骑行', icon: 'bicycle', amap: 'riding', nav: 'ride' }
};

export const MODE_ORDER = ['walk', 'transit', 'drive', 'ride'];

export function resolveMode(mode) {
  if (mode === 'ride' || mode === 'cycling') return 'ride';
  if (mode === 'drive' || mode === 'taxi' || mode === 'car') return 'drive';
  if (mode === 'transit' || mode === 'bus' || mode === 'train' || mode === 'metro') return 'transit';
  return 'walk';
}

export function formatKm(km) {
  const n = Number(km) || 0;
  return n < 1 ? Math.round(n * 1000) + ' m' : n.toFixed(1) + ' km';
}

export function formatMinutes(min) {
  const n = Math.round(Number(min) || 0);
  if (!n) return '0 分钟';
  if (n < 60) return n + ' 分钟';
  const h = Math.floor(n / 60);
  const m = n % 60;
  return h + ' 小时' + (m ? ' ' + m + ' 分' : '');
}

/* ------------------------------------------------------------------ */
/* AMap loader                                                        */
/* ------------------------------------------------------------------ */

let amapPromise = null;
let amapConfigPromise = null;

export async function getAmapConfig() {
  if (amapConfigPromise) return amapConfigPromise;
  amapConfigPromise = fetch('/api/config').then((r) => r.json()).then((cfg) => {
    if (!cfg.amapKey) throw new Error('未配置高德地图 Key，请在 .env 设置 AMAP_JS_KEY');
    return cfg;
  }).catch((err) => {
    amapConfigPromise = null;
    throw err;
  });
  return amapConfigPromise;
}

export function loadAmap() {
  if (window.AMap && window.AMap.Map) return Promise.resolve(window.AMap);
  if (amapPromise) return amapPromise;
  amapPromise = (async () => {
    const cfg = await getAmapConfig();
    window._AMapSecurityConfig = { securityJsCode: cfg.amapSecurityCode || '' };
    await new Promise((resolve, reject) => {
      let timer = setTimeout(() => {
        document.querySelector('script[data-amap-loader]')?.remove();
        reject(new Error('高德地图加载超时，请检查网络、Key 与域名白名单'));
      }, 12000);
      const existing = document.querySelector('script[data-amap-loader]');
      if (existing) {
        existing.addEventListener('load', () => { clearTimeout(timer); resolve(); });
        existing.addEventListener('error', () => { clearTimeout(timer); reject(new Error('高德地图脚本加载失败')); });
        return;
      }
      const script = document.createElement('script');
      script.dataset.amapLoader = '1';
      script.async = true;
      script.src = `https://webapi.amap.com/maps?v=2.0&key=${encodeURIComponent(cfg.amapKey)}`;
      script.onload = () => {
        clearTimeout(timer);
        if (!window.AMap) reject(new Error('高德地图返回异常（常见原因：域名白名单 INVALID_USER_DOMAIN / Key 类型 / 安全密钥）'));
        else resolve();
      };
      script.onerror = () => { clearTimeout(timer); script.remove(); reject(new Error('高德地图脚本加载失败，请检查 Key、安全密钥与域名白名单')); };
      document.head.appendChild(script);
    });
    return window.AMap;
  })().catch((err) => {
    amapPromise = null;
    throw err;
  });
  return amapPromise;
}

export const MAP_UI_PLUGINS = ['AMap.Scale', 'AMap.ToolBar'];

function amapClassExists(AMap, name) {
  const key = String(name || '').replace(/^AMap\./, '');
  return !!AMap && typeof AMap[key] === 'function';
}

export async function ensureAmapPlugins(names = []) {
  const AMap = await loadAmap();
  const missing = names.filter((name) => !amapClassExists(AMap, name));
  if (!missing.length) return AMap;
  if (typeof AMap.plugin !== 'function') {
    throw new Error('高德插件加载器不可用，请检查 JS API 版本');
  }
  await new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error('高德插件加载超时：' + missing.join(', ')));
    }, 10000);
    try {
      AMap.plugin(missing, () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve();
      });
    } catch (err) {
      settled = true;
      clearTimeout(timer);
      reject(err);
    }
  });
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    const stillMissing = names.filter((name) => !amapClassExists(AMap, name));
    if (!stillMissing.length) return AMap;
    await new Promise((resolve) => setTimeout(resolve, 120));
  }
  const stillMissing = names.filter((name) => !amapClassExists(AMap, name));
  console.warn('[amap] 插件未就绪：', stillMissing.join(', '));
  throw new Error('高德插件未就绪：' + stillMissing.join(', ') + '（请检查 CSP 是否允许 unsafe-eval、Key 域名白名单与网络）');
}

/* ------------------------------------------------------------------ */
/* Real POI search                                                    */
/* ------------------------------------------------------------------ */

export async function amapSearchPOI(keyword, city = '') {
  const AMap = await ensureAmapPlugins(['AMap.PlaceSearch']);
  return new Promise((resolve, reject) => {
    const service = new AMap.PlaceSearch({ city: city || '全国', pageSize: 10, extensions: 'all' });
    service.search(keyword, (status, result) => {
      if (status !== 'complete') {
        reject(new Error(result?.info || '高德地点搜索没有返回结果'));
        return;
      }
      const pois = result?.poiList?.pois || [];
      resolve(pois.map((p) => ({
        id: p.id || '',
        name: p.name || '',
        address: p.address || '',
        city: p.cityname || '',
        adcode: p.adcode || '',
        type: p.type || '',
        lat: Number(p.location?.lat),
        lng: Number(p.location?.lng),
        photos: Array.isArray(p.photos) ? p.photos.slice(0, 3).map((x) => x.url) : []
      })).filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng)));
    });
  });
}

/* ------------------------------------------------------------------ */
/* Real route planning                                                */
/* ------------------------------------------------------------------ */

function lnglat(point) {
  return [Number(point.lng), Number(point.lat)];
}

function routePathFromSteps(steps) {
  const path = [];
  for (const step of steps || []) {
    for (const p of step.path || []) path.push([p.lng, p.lat]);
  }
  return path;
}

function navUrl(from, to, mode) {
  const conf = TRANSPORT_MODES[mode] || TRANSPORT_MODES.drive;
  const fromStr = from ? `${from.lng},${from.lat},${encodeURIComponent(from.title || '起点')}` : '';
  const toStr = `${to.lng},${to.lat},${encodeURIComponent(to.title || '终点')}`;
  return `https://uri.amap.com/navigation?from=${fromStr}&to=${toStr}&mode=${conf.nav}&policy=1&src=tripmates&coordinate=gaode&callnative=1`;
}

export async function planRouteLeg(from, to, mode, city) {
  if (!from || !to || !Number.isFinite(Number(from.lat)) || !Number.isFinite(Number(to.lat))) {
    return { ok: false, error: '点位缺少高德坐标' };
  }
  const resolved = resolveMode(mode);
  const AMap = await ensureAmapPlugins([`AMap.${resolved === 'transit' ? 'Transfer' : resolved === 'drive' ? 'Driving' : resolved === 'ride' ? 'Riding' : 'Walking'}`]);
  const start = lnglat(from);
  const end = lnglat(to);
  return new Promise((resolve) => {
    const done = (data) => resolve({ ok: true, ...data, mode: resolved, navigationUrl: navUrl(from, to, resolved), provider: 'amap' });
    const fail = (err) => resolve({ ok: false, mode: resolved, error: err || '高德未返回可用路线' });
    try {
      if (resolved === 'walk') {
        const svc = new AMap.Walking({});
        svc.search(start, end, (status, result) => {
          if (status !== 'complete' || !result.routes?.[0]) return fail(result?.info);
          const r = result.routes[0];
          done({ distance: (Number(r.distance) || 0) / 1000, minutes: Math.round((Number(r.time) || 0) / 60), path: routePathFromSteps(r.steps), tolls: 0 });
        });
      } else if (resolved === 'ride') {
        const svc = new AMap.Riding({});
        svc.search(start, end, (status, result) => {
          if (status !== 'complete' || !result.routes?.[0]) return fail(result?.info);
          const r = result.routes[0];
          done({ distance: (Number(r.distance) || 0) / 1000, minutes: Math.round((Number(r.time) || 0) / 60), path: routePathFromSteps(r.steps), tolls: 0 });
        });
      } else if (resolved === 'drive') {
        const svc = new AMap.Driving({ policy: AMap.DrivingPolicy?.LEAST_TIME || 0 });
        svc.search(start, end, (status, result) => {
          if (status !== 'complete' || !result.routes?.[0]) return fail(result?.info);
          const r = result.routes[0];
          done({ distance: (Number(r.distance) || 0) / 1000, minutes: Math.round((Number(r.time) || 0) / 60), path: routePathFromSteps(r.steps), tolls: Number(r.tolls) || 0 });
        });
      } else {
        const svc = new AMap.Transfer({ city: city || '', policy: AMap.TransferPolicy?.LEAST_TIME || 0 });
        svc.search(start, end, (status, result) => {
          if (status !== 'complete' || !result.plans?.[0]) return fail(result?.info);
          const r = result.plans[0];
          const paths = [];
          for (const seg of r.segments || []) {
            for (const step of seg.walking?.steps || []) for (const p of step.path || []) paths.push([p.lng, p.lat]);
            for (const p of seg.transit?.path || []) paths.push([p.lng, p.lat]);
          }
          done({ distance: (Number(r.distance) || 0) / 1000, minutes: Math.round((Number(r.time) || 0) / 60), path: paths, tolls: 0 });
        });
      }
    } catch (err) {
      fail(err.message);
    }
  });
}

export async function planDayRoute(activities, mode, city) {
  const points = (activities || []).filter((a) => Number.isFinite(Number(a.lat)) && Number.isFinite(Number(a.lng)));
  const legs = [];
  for (let i = 1; i < points.length; i++) {
    legs.push(await planRouteLeg(points[i - 1], points[i], mode, city));
  }
  const success = legs.filter((l) => l.ok);
  return {
    ok: success.length === legs.length,
    provider: 'amap',
    mode: resolveMode(mode),
    legs,
    distance: success.reduce((s, l) => s + (l.distance || 0), 0),
    minutes: success.reduce((s, l) => s + (l.minutes || 0), 0),
    tolls: success.reduce((s, l) => s + (l.tolls || 0), 0),
    updatedAt: new Date().toISOString()
  };
}

/* ------------------------------------------------------------------ */
/* AMap map renderer                                                  */
/* ------------------------------------------------------------------ */

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export class TripMap {
  constructor(el, options = {}) {
    this.el = el;
    this.options = options;
    this.ready = false;
    this.destroyed = false;
    this.points = (options.points || []).filter((p) => Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lng)));
    this.route = options.route || null;
    this.markers = [];
    this.polylines = [];
    this.map = null;
    this.onMarker = options.onMarker || null;
    this.onPick = options.onPick || null;
    this.pickMode = !!options.pickMode;
    this.el.classList.add('amap-shell');
    this.el.innerHTML = `<div class="amap-loading"><span class="loader"></span><b>正在加载高德地图</b><span>真实地图 · 真实路线</span></div>`;
    this.init();
  }

  async init() {
    try {
      const AMap = await loadAmap();
      if (this.destroyed) return;
      const opts = {
        zoom: this.options.zoom || 12,
        center: this.options.center && Number.isFinite(Number(this.options.center.lng))
          ? [Number(this.options.center.lng), Number(this.options.center.lat)] : [100.2676, 25.6065],
        viewMode: '2D',
        mapStyle: 'amap://styles/whitesmoke',
        resizeEnable: true
      };
      this.el.innerHTML = '';
      this.map = new AMap.Map(this.el, opts);
      if (!this.map) throw new Error('高德地图实例创建失败');
      if (this.pickMode) {
        this.el.classList.add('amap-pick-mode');
        this.map.on('click', (e) => {
          if (this.onPick) this.onPick(e.lnglat.getLat(), e.lnglat.getLng());
        });
      }
      this.ready = true;
      this.draw();
      this.fit();
      this.mountControls(AMap);
    } catch (err) {
      this.showError(err.message);
    }
  }

  async mountControls(AMap) {
    try {
      await ensureAmapPlugins(MAP_UI_PLUGINS);
    } catch (pluginErr) {
      console.warn('[amap] UI 控件插件加载失败，将跳过控件：', pluginErr.message);
      return;
    }
    if (this.destroyed || !this.map) return;
    if (typeof AMap.Scale === 'function') {
      try { this.map.addControl(new AMap.Scale({ position: 'LB' })); }
      catch (err) { console.warn('[amap] Scale 控件创建失败：', err.message); }
    }
    if (typeof AMap.ToolBar === 'function') {
      try { this.map.addControl(new AMap.ToolBar({ position: 'RT', offset: [50, 10] })); }
      catch (err) { console.warn('[amap] ToolBar 控件创建失败：', err.message); }
    }
  }

  showError(message) {
    if (!this.el.isConnected) return;
    this.el.innerHTML = `<div class="amap-error"><div class="amap-error-ic">!</div><b>高德地图未能加载</b><p>${esc(message)}</p><button type="button" class="btn btn-primary btn-sm" data-amap-retry>重新加载</button><p class="tiny">请确认高德 Web Key、安全密钥与域名白名单配置正确。</p></div>`;
    const btn = this.el.querySelector('[data-amap-retry]');
    if (btn) btn.addEventListener('click', () => { this.el.innerHTML = '<div class="amap-loading"><span class="loader"></span><b>正在重试</b></div>'; this.init(); });
  }

  setPoints(points) {
    this.points = (points || []).filter((p) => Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lng)));
    if (this.ready) { this.draw(); this.fit(); }
  }

  setRoute(route) {
    this.route = route || null;
    if (this.ready) this.drawRoute();
  }

  setCenter(lat, lng, zoom) {
    if (!this.ready || !this.map) return;
    this.map.setZoomAndCenter(zoom || this.map.getZoom(), [Number(lng), Number(lat)]);
  }

  setZoom(zoom) {
    if (!this.ready || !this.map) return;
    this.map.setZoom(zoom);
  }

  render() {}

  fit() {
    if (!this.ready || !this.map) return;
    if (this.markers.length) {
      this.map.setFitView(this.markers, false, [55, 55, 55, 55], 16);
    } else if (this.options.center) {
      this.map.setCenter([Number(this.options.center.lng), Number(this.options.center.lat)]);
      this.map.setZoom(this.options.zoom || 12);
    }
  }

  draw() {
    if (!this.ready || !this.map) return;
    this.markers.forEach((m) => m.setMap(null));
    this.markers = [];
    this.points.forEach((p, i) => {
      const type = p.type === '餐厅' ? 'food' : p.type === '住宿' ? 'stay' : p.type === '交通' ? 'transport' : '';
      const content = `<div class="tm-pin-wrap ${type}"><div class="amap-pin"><span>${i + 1}</span></div><div class="amap-marker-label">${esc(p.title || '地点')}</div></div>`;
      const marker = new window.AMap.Marker({
        position: [Number(p.lng), Number(p.lat)],
        content,
        offset: new window.AMap.Pixel(-18, -44),
        zIndex: 100 + i,
        title: p.title || ''
      });
      marker.on('click', () => this.onMarker?.(p, i));
      marker.setMap(this.map);
      this.markers.push(marker);
    });
    this.drawRoute();
  }

  drawRoute() {
    if (!this.ready || !this.map) return;
    this.polylines.forEach((line) => line.setMap(null));
    this.polylines = [];
    for (const leg of this.route?.legs || []) {
      if (!leg.ok || !Array.isArray(leg.path) || leg.path.length < 2) continue;
      const line = new window.AMap.Polyline({
        path: leg.path,
        strokeColor: leg.mode === 'walk' ? '#2f715e' : leg.mode === 'transit' ? '#507fbf' : '#e6a64b',
        strokeWeight: 5,
        strokeOpacity: 0.82,
        lineJoin: 'round',
        showDir: true,
        zIndex: 50
      });
      line.setMap(this.map);
      this.polylines.push(line);
    }
  }

  destroy() {
    this.destroyed = true;
    this.ready = false;
    try { this.map?.destroy(); } catch (_) {}
    this.map = null;
  }
}
