/* ============================================================
   同行 TripMates — 页面渲染
   ============================================================ */
import {
  S, DESTINATIONS, esc, ic, money, pct, fmtDate, weekday, weekdayShort, dateRange, tripDays,
  countdownText, timeAgo, durationText, toMin, toTime, avatar, avatarStack, memberOf, currentMember,
  isOwner, getDestination, sceneSvg, sceneForDestination, toast, TYPE_META, CATEGORIES, CATEGORY_ICON,
  EXPENSE_CATS, LUGGAGE_TEMPLATES, SCENE_PALETTES, expenseStats, categoryTotals, dayExpenses,
  settlementOf, expenseShares, diffDays, todayStr, fmtClock, clamp, safeColor, digit, scenePalette, imageUrl, api
} from './core.js';
import { TRANSPORT_MODES, MODE_ORDER, resolveMode, formatKm, formatMinutes, TripMap, planDayRoute, amapSearchPOI } from './map.js';
import { fetchWeather, weatherFor } from './actions.js';

let activeMap = null;

export function currentDay() {
  if (!S.room) return null;
  return S.room.days.find((d) => d.id === S.dayId) || S.room.days[0] || null;
}

function destOf(room) {
  return getDestination(room?.destinationId) || null;
}

function roomScene(room) {
  return sceneSvg(room?.scene || 'city', room?.destinationId ? room.destinationId.length : 2);
}

function sceneBlock(room, className = '') {
  return sceneSvg(room?.scene || 'city', room?.destinationId ? room.destinationId.split('').reduce((a, c) => a + c.charCodeAt(0), 0) : 2, className || 'scene-svg')
    .replace('viewBox="0 0 900 520"', 'viewBox="0 80 900 280"');
}

function onlineSet() {
  return new Set((S.online || []).map((m) => m.id));
}

/* ================================================================== */
/* Guest                                                              */
/* ================================================================== */

export function renderGuest() {
  const app = document.getElementById('app');
  const dali = getDestination('dali') || DESTINATIONS[0] || {};
  const d = DESTINATIONS.filter((x) => (x.bestMonths || []).includes(new Date().getMonth() + 1)).slice(0, 4);
  const inspirations = (d.length >= 4 ? d : DESTINATIONS.slice(0, 4));
  app.innerHTML = `
  <div class="guest-page">
    <div class="guest-bg-orb orb-1"></div><div class="guest-bg-orb orb-2"></div>
    <header class="site-header">
      <a class="brand" href="#" data-action="guest-home">
        <span class="brand-mark">${ic('logo')}</span>
        <span class="brand-name">同行<span>TRIPMATES</span></span>
      </a>
      <nav class="nav-links">
        <a href="#features">为什么是同行</a>
        <a href="#inspiration">灵感目的地</a>
        <a href="#" data-action="guest-demo">示例旅程</a>
      </nav>
      <div class="header-actions">
        <button class="btn btn-ghost btn-sm" data-action="guest-demo">先逛逛示例</button>
        <button class="btn btn-primary btn-sm" data-action="guest-start">免费开始</button>
      </div>
    </header>

    <section class="guest-hero">
      <div class="guest-copy">
        <div class="guest-kicker"><span class="k-dot">${ic('sparkles')}</span>多人实时协作 · 一个链接就够了</div>
        <h1>一起去旅行，<br>从<em>一起做攻略</em>开始。</h1>
        <p class="lead">和旅伴一起排路线、分行李、记 AA 账。智能规划路线与费用，所有改动实时同步——不用再传文档，也不会算错账。</p>
        <div class="guest-actions">
          <button class="btn btn-primary btn-lg" data-action="guest-start">${ic('plus')}创建一趟旅程</button>
          <button class="btn btn-ghost btn-lg" data-action="guest-demo">${ic('compass')}体验示例旅程</button>
        </div>
        <div class="guest-trust">
          <span>${ic('check-circle')}无需注册，昵称即身份</span>
          <span>${ic('users')}多人同时在线编辑</span>
          <span>${ic('shield')}自动云端保存</span>
        </div>
      </div>
      <div class="guest-preview">
        <div class="preview-frame">
          <div class="preview-screen">
            <div class="preview-cover">
              ${sceneSvg('lake', 2)}
              <div class="preview-cover-copy">
                <span class="eyebrow">正在发生</span>
                <h3>${esc(dali.name || '大理')}，吹吹洱海的风</h3>
              </div>
            </div>
            <div class="preview-body">
              <div class="preview-row">${ic('calendar')} 4 天 3 晚 · 4 位旅伴 · 实时同步中</div>
              <div class="preview-day">
                <span class="d-num">D1</span>
                <div class="d-lines"><div class="d-line1"></div><div class="d-line2"></div></div>
                <span class="d-time">3 个点位</span>
              </div>
              <div class="preview-day">
                <span class="d-num">D2</span>
                <div class="d-lines"><div class="d-line1" style="width:68%"></div><div class="d-line2" style="width:52%"></div></div>
                <span class="d-time">5 个点位</span>
              </div>
              <div class="preview-day">
                <span class="d-num">D3</span>
                <div class="d-lines"><div class="d-line1" style="width:48%"></div><div class="d-line2" style="width:70%"></div></div>
                <span class="d-time">4 个点位</span>
              </div>
            </div>
          </div>
        </div>
        <div class="preview-badge b1"><span class="b-ic">${ic('wallet')}</span><div><b>AA 已算清</b><span>3 笔转账 · 0 误差</span></div></div>
        <div class="preview-badge b2"><span class="b-ic gold">${ic('luggage')}</span><div><b>行李分好了</b><span>公共 12 件 · 个人 4 份</span></div></div>
      </div>
    </section>

    <section class="guest-features" id="features">
      <div class="section-head"><div><span class="eyebrow">One link, one trip</span><h2 style="margin-top:8px">不用再拼文档和表格</h2><p>把出发前所有琐碎的事，放进同一个地方。</p></div></div>
      <div class="feature-grid">
        <div class="feature-card"><div class="feature-ic">${ic('users')}</div><h4>多人实时协作</h4><p>邀请码或链接一键加入，行程、账单、行李改动实时同步，谁改了什么一目了然。</p></div>
        <div class="feature-card"><div class="feature-ic gold">${ic('map')}</div><h4>智能路线规划</h4><p>拖拽点位自动重算路线，步行、地铁、打车等六种方式的时间与费用一次看全。</p></div>
        <div class="feature-card"><div class="feature-ic coral">${ic('luggage')}</div><h4>分栏行李清单</h4><p>公共物资与个人行李彻底分开，模板一键填充，谁带没带清清楚楚。</p></div>
        <div class="feature-card"><div class="feature-ic blue">${ic('wallet')}</div><h4>自动 AA 结算</h4><p>谁付的、为谁付、是否平摊都能记，自动算清每个人该收该付，一键导出。</p></div>
      </div>
    </section>

    <section class="guest-features" id="inspiration" style="padding-top:0">
      <div class="section-head"><div><span class="eyebrow">Make it real</span><h2 style="margin-top:8px">从这里，开始下一站</h2><p>点一个目的地，初稿、行李和预算一起生成。</p></div>
        <button class="btn btn-ghost btn-sm" data-action="guest-start">全部目的地 ${ic('arrow-right')}</button></div>
      <div class="inspire-row">
        ${inspirations.map((d) => `<div class="inspire-card" data-action="guest-dest" data-dest="${esc(d.id)}">
          ${sceneSvg(d.scene, d.id.length)}
          <div class="inspire-copy"><b>${esc(d.name)}</b><span>${esc(d.region)} · ${esc(d.sceneName)}</span></div>
        </div>`).join('')}
      </div>
    </section>
    <footer class="guest-features" style="padding-top:0"><div class="home-footer"><span>同行 TripMates · 和喜欢的人，去想去的地方</span><span>实时协作 · 智能路线 · AA 记账</span></div></footer>
  </div>`;
}

/* ================================================================== */
/* Home                                                               */
/* ================================================================== */

function tripCard(room) {
  const countdown = countdownText(room);
  const isDemoUnjoined = room.isDemo && !room.joined;
  const role = room.role;
  const members = room.members || [];
  const budgetUse = pct(room.spent, room.budget);
  return `<article class="trip-card ${room.isDemo ? 'demo-card' : ''}" data-action="${isDemoUnjoined ? 'join-demo' : 'open-trip'}" data-id="${esc(room.id)}">
    <div class="trip-cover">
      ${sceneSvg(room.cover || room.scene || 'city', room.destinationId ? room.destinationId.length + 1 : 2)}
      <span class="cover-badge">${room.isDemo ? ic('sparkles') + '示例旅程' : room.archived ? ic('archive') + '已归档' : ic('calendar') + countdownText(room).big + ' ' + countdown.small}</span>
      <button class="cover-more" data-action="trip-more" data-id="${esc(room.id)}" aria-label="更多操作">${ic('more')}</button>
      <div class="trip-cover-copy">
        <h3>${esc(room.title)}</h3>
        <span class="loc">${ic('pin')}${esc(room.destination)} · ${esc(room.region || room.sceneName || '')}</span>
      </div>
    </div>
    <div class="trip-body">
      <div class="trip-meta">
        <span>${ic('calendar')}${dateRange(room.startDate, room.endDate)}</span><span class="dot-sep"></span>
        <span>${room.days} 天</span><span class="dot-sep"></span>
        <span>${members.length} 人</span>
      </div>
      <div class="trip-stats">
        <div class="mini-stat">
          <div class="mini-top"><span>预算使用</span><b>${budgetUse}%</b></div>
          <div class="progress ${budgetUse > 90 ? 'coral' : ''}"><span style="width:${budgetUse}%"></span></div>
        </div>
      </div>
      <div class="trip-foot">
        <div class="trip-owner">${avatarStack(members, 4)}</div>
        <span class="trip-enter">${isDemoUnjoined ? '进入体验' : room.archived ? '查看' : '继续规划'} ${ic('arrow-right')}</span>
      </div>
    </div>
  </article>`;
}

export function renderHome() {
  const app = document.getElementById('app');
  const all = S.rooms || [];
  const active = all.filter((r) => !r.archived);
  const archived = all.filter((r) => r.archived);
  const list = S.homeFilter === 'archived' ? archived : active;
  const myTrips = active.filter((r) => r.joined && !r.isDemo);
  const nextTrip = active.filter((r) => r.joined && diffDays(todayStr(), r.startDate) >= 0).sort((a, b) => a.startDate.localeCompare(b.startDate))[0] || active.filter((r) => r.joined && !r.isDemo)[0];
  const days = nextTrip ? diffDays(todayStr(), nextTrip.startDate) : null;
  const memberCount = new Set(active.filter((r) => r.joined).flatMap((r) => (r.members || []).map((m) => m.id))).size;
  const month = new Date().getMonth() + 1;
  const seasonDests = DESTINATIONS.filter((d) => (d.bestMonths || []).includes(month));
  const inspire = (seasonDests.length >= 4 ? seasonDests : DESTINATIONS).slice(0, 4);
  const coverDest = nextTrip ? null : (DESTINATIONS[0] || { scene: 'lake', name: '大理', region: '云南' });

  app.innerHTML = `
  <div class="app-page">
    <header class="site-header">
      <a class="brand" href="#" data-action="go-home"><span class="brand-mark">${ic('logo')}</span><span class="brand-name">同行<span>TRIPMATES</span></span></a>
      <nav class="nav-links">
        <a href="#" data-action="go-home">我的旅程</a>
        <a href="#" data-action="home-inspire">灵感目的地</a>
        <a href="#" data-action="new-trip">新建旅程</a>
      </nav>
      <div class="header-actions">
        <button class="ic-btn" data-action="home-archived" title="归档旅程">${ic('archive')}</button>
        <button class="user-pill" data-action="account-menu">${avatar(S.user, 'sm')}<span>${esc(S.user?.name || '旅伴')}</span>${ic('chevron-down')}</button>
      </div>
    </header>
    <main class="home-wrap">
      <section class="home-hero">
        <div class="hero-copy">
          <span class="eyebrow">把旅行计划，变成一起期待的事</span>
          <h1>${nextTrip ? `下一站，${esc(nextTrip.destination)}。` : '下一站，一起去哪里？'}</h1>
          <p>${nextTrip ? `${days > 0 ? `距离出发还有 ${days} 天，` : '旅程正在进行，'} ${esc(nextTrip.title)}。和 ${nextTrip.members.length} 位旅伴一起，把剩下的准备慢慢做好。` : '创建一趟旅程，邀请朋友加入。路线、行李、账单，一个链接全部搞定。'}</p>
          <div class="hero-actions">
            <button class="btn btn-primary" data-action="new-trip">${ic('plus')}新建旅程</button>
            <button class="btn btn-ghost" data-action="join-trip">${ic('user-plus')}用邀请码加入</button>
          </div>
          <div class="hero-stats">
            <div class="hero-stat"><b>${myTrips.length}</b><span>我的旅程</span></div>
            <div class="hero-stat"><b>${active.filter((r) => r.joined).reduce((s, r) => s + Number(r.days || 0), 0)}</b><span>计划中的天数</span></div>
            <div class="hero-stat"><b>${memberCount}</b><span>一起出发的人</span></div>
          </div>
        </div>
        <div class="hero-destinations">
          <div class="hero-postcard back"><div class="pc-inner">${sceneSvg((inspire[1] || DESTINATIONS[1] || {}).scene || 'mountain', 3)}<div class="pc-copy"><b>${esc((inspire[1] || DESTINATIONS[1] || {}).name || '丽江')}</b><span>${esc((inspire[1] || DESTINATIONS[1] || {}).sceneName || '下一站')}</span></div></div></div>
          <div class="hero-postcard"><div class="pc-inner">${sceneSvg((inspire[0] || coverDest || {}).scene || 'lake', 1)}<div class="pc-copy"><b>${esc((inspire[0] || coverDest || {}).name || '大理')}</b><span>${esc((inspire[0] || coverDest || {}).sceneName || '正在等你')}</span></div></div></div>
        </div>
      </section>

      <div class="home-toolbar" id="my-trips">
        <h2>我的旅程<span class="count">${list.length} 个${S.homeFilter === 'archived' ? '归档' : ''}</span></h2>
        <div class="home-filter">
          <div class="seg"><button class="${S.homeFilter === 'active' ? 'active' : ''}" data-action="home-filter" data-filter="active">进行中</button><button class="${S.homeFilter === 'archived' ? 'active' : ''}" data-action="home-filter" data-filter="archived">已归档</button></div>
        </div>
      </div>
      <div class="trip-grid">
        ${list.map(tripCard).join('')}
        ${S.homeFilter === 'active' ? `<button class="new-trip-card" data-action="new-trip"><span class="nt-ic">${ic('plus')}</span><b>新建一趟旅程</b><span>从空白开始，或让同行生成初稿</span></button>` : ''}
      </div>
      ${list.length === 0 && S.homeFilter === 'archived' ? `<div class="empty-state" style="grid-column:1/-1"><div class="empty-ic">${ic('archive')}</div><h4>还没有归档的旅程</h4><p>结束的旅行可以收进这里，随时回来翻看。</p></div>` : ''}

      <section class="home-section" id="inspiration">
        <div class="section-head"><div><span class="eyebrow">Inspiration</span><h2 style="margin-top:8px">这个季节，适合去这些地方</h2><p>点一下，带着完整初稿出发。</p></div><button class="btn btn-ghost btn-sm" data-action="new-trip">挑一个出发 ${ic('arrow-right')}</button></div>
        <div class="inspire-row">
          ${inspire.map((d) => `<div class="inspire-card" data-action="inspire-dest" data-dest="${esc(d.id)}">${sceneSvg(d.scene, d.id.length)}<div class="inspire-copy"><b>${esc(d.name)}</b><span>${esc(d.region)} · 人均 ${money(d.budgetPerDay)}/天</span></div></div>`).join('')}
        </div>
      </section>

      <footer class="home-footer"><span>同行 TripMates · 让一起出发这件事，简单一点</span><span>所有内容自动保存 · 支持导出 PDF</span></footer>
    </main>
  </div>`;
}

/* ================================================================== */
/* Trip shell                                                         */
/* ================================================================== */

const TABS = [
  { key: 'overview', label: '旅程概览', icon: 'home' },
  { key: 'itinerary', label: '每日行程', icon: 'map' },
  { key: 'luggage', label: '行李清单', icon: 'luggage' },
  { key: 'expenses', label: 'AA 账单', icon: 'wallet' },
  { key: 'media', label: '旅拍', icon: 'camera' },
  { key: 'prep', label: '行前准备', icon: 'clipboard' }
];

function syncLabel() {
  if (S.sync === 'syncing') return ['syncing', '保存中…'];
  if (S.sync === 'offline') return ['offline', '重新连接'];
  return ['', '实时同步'];
}

function topAvatarStack() {
  const online = onlineSet();
  return (S.room?.members || []).slice(0, 5).map((m) => `<span class="avatar-wrap">${avatar(m)}${online.has(m.id) ? '<span class="online-dot"></span>' : ''}</span>`).join('');
}

export function renderTripShell() {
  const app = document.getElementById('app');
  const room = S.room;
  if (!room) { renderHome(); return; }
  const count = countdownText(room);
  const [syncCls, syncText] = syncLabel();
  const tab = TABS.find((t) => t.key === S.tab) || TABS[0];
  const online = onlineSet();
  app.innerHTML = `
  <div class="trip-shell">
    <aside class="trip-sidebar">
      <div class="side-brand"><span class="brand-mark">${ic('logo')}</span><span class="brand-name">同行<span>TRIPMATES</span></span></div>
      <div class="trip-mini">
        <div class="tm-cover">${sceneBlock(room)}</div>
        <h3>${esc(room.title)}</h3>
        <div class="tm-meta">${ic('pin')}${esc(room.destination)} · ${tripDays(room.startDate, room.endDate)} 天</div>
      </div>
      <div class="side-label">旅程工作台</div>
      <nav class="side-nav">
        ${TABS.map((t) => `<a class="side-link ${S.tab === t.key ? 'active' : ''}" href="#/room/${room.id}/${t.key}" data-action="tab" data-tab="${t.key}">${ic(t.icon)}${t.label}${t.key === 'expenses' && settlementOf(room).transfers.length ? `<span class="nav-badge">${settlementOf(room).transfers.length}</span>` : ''}</a>`).join('')}
      </nav>
      <div class="side-label">一起出发</div>
      <div class="side-nav">
        <a class="side-link" href="#" data-action="invite">${ic('user-plus')}邀请旅伴</a>
        <a class="side-link" href="#" data-action="export-pdf">${ic('download')}导出 PDF 攻略</a>
      </div>
      <div class="side-bottom">
        <div class="side-tip">${ic('sparkles')}<b>${count.tone === 'now' ? '正在旅行中' : count.tone === 'up' ? `还有 ${count.big} 天出发` : '旅程已结束'}</b>${online.size > 1 ? `${online.size} 人在线协作中` : '邀请旅伴一起改，效率翻倍'}</div>
        <button class="side-user" data-action="account-menu">${avatar(S.user, 'sm')}<span class="su-name">${esc(S.user?.name || '')}</span><span class="su-role" style="margin-left:auto">${isOwner(room) ? '房主' : '成员'}</span></button>
      </div>
    </aside>
    <main class="trip-main">
      <header class="trip-topbar">
        <div class="topbar-title">
          <button class="ic-btn back-btn" data-action="go-home" aria-label="返回首页">${ic('arrow-left')}</button>
          <div style="min-width:0">
            <h1>${esc(tab.label)}</h1>
            <div class="sub">${ic('pin')}${esc(room.destination)} · ${dateRange(room.startDate, room.endDate)}</div>
          </div>
        </div>
        <div class="topbar-actions">
          <div class="sync-pill ${syncCls}"><span class="dot"></span><span>${syncText}</span></div>
          <div class="topbar-divider"></div>
          <div class="avatar-stack js-online-avatars" data-action="invite" style="cursor:pointer" title="在线旅伴">${topAvatarStack()}</div>
          <button class="btn btn-ghost btn-sm" data-action="invite" style="margin-left:3px">${ic('user-plus')}<span>邀请</span></button>
          <button class="btn btn-primary btn-sm" data-action="export-pdf">${ic('download')}<span>导出</span></button>
          <button class="ic-btn" data-action="trip-menu" aria-label="更多">${ic('more')}</button>
        </div>
      </header>
      ${room.archived ? `<div class="archived-banner">${ic('archive')}这趟旅程已归档，内容保持只读状态。房主可以在旅程操作中恢复。</div>` : ''}
      <div class="view-wrap" id="view"></div>
      <nav class="mobile-nav">
        ${TABS.map((t) => `<a href="#/room/${room.id}/${t.key}" class="${S.tab === t.key ? 'active' : ''}" data-action="tab" data-tab="${t.key}">${ic(t.icon)}<span>${t.label.replace('旅程', '').replace('每日', '')}</span></a>`).join('')}
      </nav>
    </main>
  </div>`;
  renderView();
}

export function refreshChrome() {
  if (!S.room) return;
  document.querySelectorAll('.side-link[data-tab]').forEach((a) => a.classList.toggle('active', a.dataset.tab === S.tab));
  document.querySelectorAll('.mobile-nav a[data-tab]').forEach((a) => a.classList.toggle('active', a.dataset.tab === S.tab));
  const pill = document.querySelector('.sync-pill');
  if (pill) {
    const [cls, label] = syncLabel();
    pill.className = 'sync-pill ' + cls;
    const span = pill.querySelector('span:last-child');
    if (span) span.textContent = label;
  }
  const av = document.querySelector('.js-online-avatars');
  if (av) av.innerHTML = topAvatarStack();
  const h1 = document.querySelector('.topbar-title h1');
  if (h1) h1.textContent = (TABS.find((t) => t.key === S.tab) || TABS[0]).label;
}

/* ================================================================== */
/* View router                                                        */
/* ================================================================== */

export function renderView(preserve = true) {
  const holder = document.getElementById('view');
  if (!holder || !S.room) return;
  const y = window.scrollY;
  const html = S.tab === 'overview' ? overviewHTML()
    : S.tab === 'itinerary' ? itineraryHTML()
      : S.tab === 'luggage' ? luggageHTML()
        : S.tab === 'expenses' ? expensesHTML()
          : S.tab === 'media' ? mediaHTML()
            : prepHTML();
  holder.innerHTML = html;
  mountView();
  if (preserve) requestAnimationFrame(() => window.scrollTo(0, y));
  refreshChrome();
}

export function mountView() {
  if (!S.room) return;
  if (S.tab === 'itinerary') mountItinerary();
  if (S.tab === 'prep') {
    const room = S.room;
    if (!weatherFor(room) && !S.weatherLoading[`${room.id}:${room.startDate}:${room.endDate}:${room.center?.lat},${room.center?.lng}`]) {
      fetchWeather(room);
    }
  }
}

/* ================================================================== */
/* Overview                                                           */
/* ================================================================== */

function findNextActivity(room) {
  const now = new Date();
  const today = todayStr();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const days = [...room.days].sort((a, b) => a.date.localeCompare(b.date));
  for (const day of days) {
    if (day.date < today) continue;
    const acts = [...day.activities].sort((a, b) => toMin(a.time) - toMin(b.time));
    for (const act of acts) {
      if (day.date > today || toMin(act.time) >= nowMin - 15) return { day, act };
    }
  }
  const first = days[0];
  if (first?.activities?.length) return { day: first, act: [...first.activities].sort((a, b) => toMin(a.time) - toMin(b.time))[0] };
  return null;
}

function routeMini(activities) {
  const acts = (activities || []).slice(0, 4);
  if (!acts.length) return '<span class="more">还没有安排点位</span>';
  return acts.map((a, i) => `<span class="dotline"><i></i><span>${esc(a.title)}</span>${i < acts.length - 1 ? '<em></em>' : ''}</span>`).join('') + (activities.length > 4 ? `<span class="more">+${activities.length - 4}</span>` : '');
}

function budgetRing(percent, color = '#2f715e', size = '') {
  const p = clamp(percent, 0, 100);
  return `<div class="budget-ring ${size}" style="background:conic-gradient(${percent > 100 ? '#e47864' : color} 0 ${p}%, #edf2ee ${p}% 100%)"><div class="br-in"><b>${Math.round(percent)}%</b><span>预算使用</span></div></div>`;
}

function overviewHTML() {
  const room = S.room;
  const count = countdownText(room);
  const stats = expenseStats(room);
  const settle = settlementOf(room);
  const cstats = categoryTotals(room);
  const next = findNextActivity(room);
  const totalActs = room.days.reduce((s, d) => s + d.activities.length, 0);
  const lugTotal = room.luggage.shared.length;
  const lugDone = room.luggage.shared.filter((i) => i.done).length;
  const lugPct = pct(lugDone, lugTotal);
  const budget = Number(room.meta.budget) || 0;
  const remaining = budget - stats.total;
  const budgetPct = pct(stats.total, budget);
  const cats = Object.entries(cstats).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const maxCat = cats[0]?.[1] || 1;

  return `
  <section class="overview-cover">
    ${sceneBlock(room)}
    <div class="ov-countdown"><b style="${String(count.big).length > 3 ? 'font-size:14px' : ''}">${esc(String(count.big))}</b><span>${esc(count.small)}</span></div>
    <div class="overview-copy">
      <span class="eyebrow">${esc(room.vibe || '一起去旅行')}</span>
      <h1>${esc(room.title)}</h1>
      <div class="ov-meta">
        <span>${ic('pin')}${esc(room.destination)}${room.region ? ' · ' + esc(room.region) : ''}</span>
        <span>${ic('calendar')}${dateRange(room.startDate, room.endDate)} · ${tripDays(room.startDate, room.endDate)} 天</span>
        <span>${ic('users')}${room.members.length} 位旅伴</span>
      </div>
      <div class="ov-members">
        <div class="avatar-stack">${room.members.map((m) => `<span class="avatar-wrap">${avatar(m)}${onlineSet().has(m.id) ? '<span class="online-dot"></span>' : ''}</span>`).join('')}</div>
        <span style="font-size:10.5px;opacity:.72">${onlineSet().size > 1 ? `${onlineSet().size} 人正在一起规划` : '邀请旅伴一起加入'}</span>
      </div>
    </div>
    <div class="ov-cover-actions">
      <button class="btn btn-sm" data-action="invite">${ic('user-plus')}<span>邀请</span></button>
      <button class="btn btn-sm" data-action="trip-settings">${ic('settings')}<span>设置</span></button>
    </div>
  </section>

  <div class="stat-grid" style="margin-bottom:18px">
    <div class="stat-card"><div class="st-top">${ic('wallet')}总花费</div><div class="st-value">${money(stats.total)}</div><div class="st-sub">公共 ${money(stats.shared)} · 个人 ${money(stats.personal)}</div></div>
    <div class="stat-card gold"><div class="st-top">${ic('calendar')}行程点</div><div class="st-value">${totalActs}<small>个</small></div><div class="st-sub">${room.days.length} 天 · ${room.days.filter((d) => d.activities.length).length} 天有安排</div></div>
    <div class="stat-card blue"><div class="st-top">${ic('luggage')}公共行李</div><div class="st-value">${lugPct}<small>%</small></div><div class="st-sub">已打包 ${lugDone} / ${lugTotal} 件</div></div>
    <div class="stat-card coral"><div class="st-top">${ic('receipt')}待结算</div><div class="st-value">${settle.transfers.length}<small>笔</small></div><div class="st-sub">${settle.transfers.length ? '去账单页一键算清' : '账目已两清'}</div></div>
  </div>

  <div class="overview-grid">
    <div class="overview-col">
      ${next ? `<div class="card nextup-card">
        <div class="nextup-top">
          <div>
            <div class="nextup-date">${count.tone === 'now' ? '接下来' : `第 ${room.days.indexOf(next.day) + 1} 天 · ${fmtDate(next.day.date)} ${weekday(next.day.date)}`}</div>
            <h3>${esc(next.act.title)}</h3>
            <div class="nextup-loc">${ic('pin')}${esc(next.act.address || next.day.title)} · ${durationText(next.act.duration)}</div>
          </div>
          <span class="nextup-time">${esc(next.act.time)}</span>
        </div>
        <div class="nextup-strip">${ic('navigation')}<span>${esc(next.day.theme || next.day.title)}</span><span class="spacer"></span><span>${next.day.activities.length} 个点位</span></div>
      </div>` : `<div class="card card-pad empty-state" style="padding:26px"><div class="empty-ic">${ic('map')}</div><h4>行程还是空的</h4><p>去「每日行程」添加第一个想去的地方。</p><button class="btn btn-primary btn-sm" data-action="tab" data-tab="itinerary">开始排行程</button></div>`}

      <div class="card card-pad">
        <div class="panel-head"><h3 class="panel-title">${ic('calendar')}行程一览</h3><button class="btn btn-ghost btn-sm" data-action="tab" data-tab="itinerary">完整行程 ${ic('arrow-right')}</button></div>
        <div class="day-preview">
          ${room.days.map((d, i) => `<div class="day-row" data-action="open-day" data-day="${esc(d.id)}">
            <div class="dr-badge"><b>D${i + 1}</b><span>${fmtDate(d.date)}</span></div>
            <div class="dr-content"><div class="dr-title">${esc(d.title || d.theme || '自由探索')}</div><div class="dr-dots">${routeMini(d.activities)}</div></div>
            <div class="dr-side"><b>${d.activities.length} 个点</b>${esc(d.transportMode ? TRANSPORT_MODES[resolveMode(d.transportMode)]?.label || '' : '')}</div>
          </div>`).join('')}
        </div>
        <button class="add-activity-btn" style="margin-top:8px" data-action="add-day">${ic('plus')}加一天</button>
      </div>

      <div class="card card-pad">
        <div class="panel-head"><h3 class="panel-title">${ic('clock')}最近动态</h3><span class="tiny muted">实时协作</span></div>
        <div class="activity-feed">
          ${(room.logs || []).slice(0, 5).map((log) => `<div class="feed-item"><span class="avatar sm" style="background:${safeColor(log.color)}">${esc((log.name || '旅伴').slice(0, 1))}</span><div class="feed-body"><p><b>${esc(log.name)}</b> ${esc(log.text)}</p><span class="feed-time">${timeAgo(log.at)}</span></div></div>`).join('') || `<div class="settle-none">${ic('message')}<div>还没有动态，邀请旅伴一起开个头吧。</div></div>`}
        </div>
      </div>
    </div>

    <div class="overview-col side">
      <div class="card card-pad">
        <div class="panel-head"><h3 class="panel-title">${ic('wallet')}预算与花费</h3><button class="btn btn-ghost btn-sm" data-action="tab" data-tab="expenses">看账单</button></div>
        <div class="budget-ring-wrap">
          ${budgetRing(budgetPct)}
          <div class="budget-figures">
            <div class="bf-row"><span>总预算</span><b>${money(budget)}</b></div>
            <div class="bf-row"><span>已花费</span><b>${money(stats.total)}</b></div>
            <div class="bf-row"><span>剩余</span><b style="color:${remaining < 0 ? 'var(--coral)' : 'var(--primary)'}">${money(remaining)}</b></div>
          </div>
        </div>
        ${remaining < 0 ? `<div class="budget-alert">${ic('alert')}已超出预算 ${money(Math.abs(remaining))}，看看哪些消费可以调整。</div>` : `<div class="budget-alert">${ic('info')}人均已花费 ${money(stats.perCapita)}，${budgetPct < 80 ? '预算还很从容。' : '注意控制接下来的开销。'}</div>`}
        <div class="category-bars">
          ${cats.map(([key, val]) => `<div class="cat-bar-row"><span>${EXPENSE_CATS[key].label}</span><div class="cb-track"><span style="width:${Math.max(4, val / maxCat * 100)}%;background:${EXPENSE_CATS[key].color}"></span></div><b>${money(val)}</b></div>`).join('') || '<div class="tiny muted">还没有公共花费</div>'}
        </div>
      </div>

      <div class="card card-pad">
        <div class="panel-head"><h3 class="panel-title">${ic('receipt')}AA 结算</h3><button class="btn btn-ghost btn-sm" data-action="tab" data-tab="expenses">去结算</button></div>
        <div class="settlement-mini">
          ${settle.transfers.slice(0, 3).map((t) => `<div class="settle-row">${avatar(memberOf(room, t.from), 'xs')}<b>${esc(memberOf(room, t.from).name)}</b>${ic('arrow-right', 'arrow-ic')}${avatar(memberOf(room, t.to), 'xs')}<b>${esc(memberOf(room, t.to).name)}</b><span class="amt">${money(t.amount)}</span></div>`).join('') || `<div class="settle-none">${ic('check-circle')}<div>账目已两清，不用互相转账。</div></div>`}
        </div>
        <div style="margin-top:12px;padding-top:10px;border-top:1px dashed var(--line);font-size:10px;color:var(--muted);display:flex;justify-content:space-between"><span>你已垫付 <b style="color:var(--ink-2)">${money(stats.myPaid)}</b></span><span>应分摊 <b style="color:var(--ink-2)">${money(stats.myOwed)}</b></span></div>
      </div>

      <div class="card card-pad">
        <h3 class="panel-title">${ic('sparkles')}快速开始</h3>
        <div class="quick-links">
          <button class="quick-link" data-action="tab" data-tab="luggage"><span>${ic('luggage')}</span><span>整理行李<small>${lugPct}% 已打包</small></span></button>
          <button class="quick-link" data-action="tab" data-tab="prep"><span>${ic('clipboard')}</span><span>行前准备<small>天气 · 穿搭 · 打卡</small></span></button>
          <button class="quick-link" data-action="invite"><span>${ic('user-plus')}</span><span>邀请旅伴<small>${room.members.length} 人已加入</small></span></button>
          <button class="quick-link" data-action="export-pdf"><span>${ic('download')}</span><span>导出攻略<small>完整 PDF</small></span></button>
        </div>
      </div>
    </div>
  </div>`;
}

/* ================================================================== */
/* Itinerary                                                          */
/* ================================================================== */


function pointWeatherKey(act, day) {
  return [act.lat, act.lng, day.date].join(',');
}

export function pointWeatherFor(act, day) {
  if (!act || !day) return null;
  S.pointWeather = S.pointWeather || {};
  return S.pointWeather[pointWeatherKey(act, day)] || null;
}

async function ensurePointWeather(day) {
  if (!day) return;
  S.pointWeather = S.pointWeather || {};
  S.pointWeatherLoading = S.pointWeatherLoading || {};
  const targets = (day.activities || []).filter((a) => Number.isFinite(Number(a.lat)) && Number.isFinite(Number(a.lng)));
  let changed = false;
  await Promise.all(targets.map(async (act) => {
    const key = pointWeatherKey(act, day);
    if (S.pointWeather[key] || S.pointWeatherLoading[key]) return;
    S.pointWeatherLoading[key] = true;
    try {
      const data = await api('/api/point-weather?lat=' + encodeURIComponent(act.lat) + '&lng=' + encodeURIComponent(act.lng) + '&date=' + encodeURIComponent(day.date));
      S.pointWeather[key] = data;
    } catch (_) {
      S.pointWeather[key] = { available: false, reason: '天气查询失败' };
    } finally {
      S.pointWeatherLoading[key] = false;
      changed = true;
    }
  }));
  if (changed && S.tab === 'itinerary' && currentDay()?.id === day.id) renderView(false);
}

const GROUPS = [
  { label: '上午', min: 0, max: 11 * 60 + 59 },
  { label: '下午', min: 12 * 60, max: 17 * 60 + 59 },
  { label: '晚上', min: 18 * 60, max: 24 * 60 }
];

function activityCard(act, day, index) {
  const meta = TYPE_META[act.type] || TYPE_META['其他'];
  const reservation = act.reservation ? `<span class="act-tag reserved">${ic('calendar')}${esc(act.reservation)}</span>` : '';
  const ticket = act.ticket ? `<span class="act-tag">${ic('ticket')}门票 ${money(act.ticket)}</span>` : '';
  const closed = act.closed ? `<span class="act-tag">${ic('clock')}${esc(act.closed)}</span>` : '';
  const warn = act.warn ? `<span class="act-tag warn">${ic('alert')}${esc(act.warn)}</span>` : '';
  return `<div class="activity-item">
    <div class="activity-card" data-action="edit-activity" data-day="${esc(day.id)}" data-id="${esc(act.id)}" draggable="true" data-drag-id="${esc(act.id)}">
      <div class="act-time"><b>${esc(act.time)}</b><span>${durationText(act.duration)}</span></div>
      <div class="act-icon ${meta.cls}">${ic(meta.icon)}</div>
      <div class="act-main">
        <div class="act-top"><div class="act-title">${esc(act.title)}</div>${act.lat != null ? (act.coordinateSystem === 'GCJ-02' ? '' : '<span class="act-tag warn">旧坐标待校准</span>') : '<span class="act-tag warn">未绑定高德位置</span>'}</div>
        ${act.address ? `<div class="act-tags"><span class="act-tag">${ic('pin')}${esc(act.address)}</span>${reservation}${ticket}${closed}</div>` : `<div class="act-tags">${reservation}${ticket}${closed}</div>`}
        ${act.photo ? `<div class="act-photo"><img src="${esc(imageUrl(act.photo))}" alt="${esc(act.title)}" loading="lazy"></div>` : ''}
        ${act.note ? `<div class="act-note">${esc(act.note)}</div>` : ''}
        ${pointWeatherFor(act, day)?.available ? `<div class="act-tags" style="margin-top:5px"><span class="act-tag weather">${pointWeatherFor(act, day).icon || '⛅'} ${pointWeatherFor(act, day).tempMax}° / ${pointWeatherFor(act, day).tempMin}° · 点位预报</span></div>` : ''}
        ${warn ? `<div class="act-tags" style="margin-top:5px">${warn}</div>` : ''}
      </div>
      <div class="act-cost">${act.cost ? `<b>${money(act.cost)}</b><span>预计</span>` : `<span class="muted">—</span>`}</div>
      <div class="act-grip">${ic('grip')}</div>
      <button class="act-del" data-action="delete-activity" data-day="${esc(day.id)}" data-id="${esc(act.id)}" title="删除点位">${ic('x')}</button>
    </div>
  </div>`;
}

function routeKey(day) {
  const coords = (day.activities || []).map((a) => `${a.id}:${a.lng || ''},${a.lat || ''}`).join('|');
  return `${day.id}:${resolveMode(day.transportMode)}:${coords}`;
}

export function routeFor(day) {
  if (!day) return null;
  S.routeCache = S.routeCache || {};
  return S.routeCache[routeKey(day)] || null;
}

export async function ensureDayRoute(day) {
  if (!day) return;
  S.routeCache = S.routeCache || {};
  S.routeLoading = S.routeLoading || {};
  const key = routeKey(day);
  if (S.routeCache[key] || S.routeLoading[key]) return;
  const points = (day.activities || []).filter((a) => Number.isFinite(Number(a.lat)) && Number.isFinite(Number(a.lng)));
  if (points.length < 2) {
    S.routeCache[key] = { ok: true, provider: 'amap', mode: resolveMode(day.transportMode), legs: [], distance: 0, minutes: 0, tolls: 0, updatedAt: new Date().toISOString() };
    if (S.tab === 'itinerary' && currentDay()?.id === day.id) renderView(false);
    return;
  }
  S.routeLoading[key] = true;
  try {
    const city = points.find((a) => a.city)?.city || S.room?.destination || '';
    const route = await planDayRoute(points, day.transportMode, city);
    S.routeCache[key] = route;
  } catch (err) {
    S.routeCache[key] = { ok: false, provider: 'amap', mode: resolveMode(day.transportMode), legs: [], distance: 0, minutes: 0, tolls: 0, error: err.message || '高德路线获取失败' };
  } finally {
    S.routeLoading[key] = false;
  }
  if (S.tab === 'itinerary' && currentDay()?.id === day.id) renderView(false);
}

function travelLeg(prev, next, day, index) {
  const mode = resolveMode(day.transportMode);
  const conf = TRANSPORT_MODES[mode];
  const route = routeFor(day);
  const leg = route?.legs?.[index - 1];
  if (!route) {
    return `<div class="travel-leg"><span class="leg-chip">${ic(conf.icon)}${esc(conf.label)}</span><span>高德路线计算中…</span></div>`;
  }
  if (!leg) {
    return `<div class="travel-leg"><span class="leg-chip">${ic(conf.icon)}${esc(conf.label)}</span><span>高德未返回该段路线</span></div>`;
  }
  if (!leg.ok) {
    return `<div class="travel-leg"><span class="leg-line"><span class="leg-dash"></span></span><span class="leg-chip">${ic(conf.icon)}${esc(conf.label)}</span><span class="leg-warn">${esc(leg.error || '路线获取失败')}</span></div>`;
  }
  return `<div class="travel-leg">
    <span class="leg-line"><span class="leg-dash"></span></span>
    <span class="leg-chip">${ic(conf.icon)}${esc(conf.label)} ${formatMinutes(leg.minutes)}</span>
    <span>${formatKm(leg.distance)}${leg.tolls ? ' · 过路费约 ' + money(leg.tolls) : ''}</span>
    <a class="leg-nav" href="${esc(leg.navigationUrl)}" target="_blank" rel="noopener">高德导航 ${ic('navigation')}</a>
  </div>`;
}

function mapPanel(day) {
  const points = day.activities.filter((a) => a.lat != null && a.lng != null);
  const mode = resolveMode(day.transportMode);
  const route = routeFor(day);
  const loading = !route && points.length > 1;
  return `<div class="card map-card">
    <div class="map-toolbar">
      <div class="mode-seg">
        ${MODE_ORDER.map((m) => `<button class="mode-btn ${mode === m ? 'active' : ''}" data-action="set-mode" data-mode="${m}" title="${esc(TRANSPORT_MODES[m].label)}"><span>${ic(TRANSPORT_MODES[m].icon)}</span><span>${esc(TRANSPORT_MODES[m].label)}</span></button>`).join('')}
      </div>
      <span class="spacer"></span>
      <span class="chip line" title="路线、距离、耗时来自高德地图">${ic('navigation')}高德真实路线</span>
    </div>
    <div class="map-wrap">
      <div class="trip-map" id="day-map"></div>
      ${!points.length ? `<div class="map-empty">${ic('map')}<b>还没有绑定高德坐标的点位</b><span>添加景点时搜索高德 POI，或在地图上点选位置</span><button class="btn btn-primary btn-sm" data-action="add-activity" style="margin-top:5px">${ic('plus')}添加第一个点位</button></div>` : ''}
    </div>
    <div class="route-summary">
      <div class="rs-item"><b>${points.length}</b><span>个点位</span></div>
      <div class="rs-item"><b>${route?.ok ? formatKm(route.distance) : (loading ? '…' : '—')}</b><span>真实路线距离</span></div>
      <div class="rs-item"><b>${route?.ok ? formatMinutes(route.minutes) : (loading ? '…' : '—')}</b><span>真实耗时</span></div>
      <div class="rs-item"><b>${route?.tolls ? money(route.tolls) : '—'}</b><span>高德过路费</span></div>
    </div>
    <div class="route-actions">
      <button class="btn btn-soft btn-sm" data-action="refresh-route">${ic('refresh')}重新获取路线</button>
      <button class="btn btn-ghost btn-sm" data-action="add-activity">${ic('plus')}添加点位</button>
      <span class="route-provider">路线 / 耗时 / 导航由高德地图提供</span>
    </div>
    ${route && !route.ok ? `<div class="route-error">${ic('alert')}部分路段未返回：${esc(route.error || route.legs.find((l) => !l.ok)?.error || '请检查点位是否在高德路网范围内')}</div>` : ''}
  </div>`;
}

function itineraryHTML() {
  const room = S.room;
  const day = currentDay();
  if (!day) return '';
  const route = routeFor(day);
  const mode = resolveMode(day.transportMode);
  const legacyCount = room.days.reduce((n, d) => n + (d.activities || []).filter((a) => a.lat != null && a.coordinateSystem !== 'GCJ-02').length, 0);
  const acts = [...day.activities];
  let lastGroup = '';
  let timeline = '';
  if (!acts.length) {
    timeline = `<div class="tl-empty">${ic('map')}<b>今天还没有安排</b>添加点位时搜索高德 POI，或在地图上直接点选，坐标和导航都来自高德。<div style="display:flex;gap:8px;justify-content:center;margin-top:12px;flex-wrap:wrap"><button class="btn btn-primary btn-sm" data-action="add-activity">${ic('plus')}添加点位</button></div></div>`;
  } else {
    acts.forEach((act, i) => {
      const group = GROUPS.find((g) => toMin(act.time) >= g.min && toMin(act.time) <= g.max)?.label || '晚上';
      if (group !== lastGroup) {
        timeline += `<div class="tl-group-label">${group}</div>`;
        lastGroup = group;
      }
      if (i > 0) timeline += travelLeg(acts[i - 1], act, day, i);
      timeline += activityCard(act, day, i);
    });
  }

  const dExpense = dayExpenses(room, day.date);
  const dayCost = dExpense.reduce((s, e) => s + (Number(e.amount) || 0), 0);
  const publicCost = dExpense.filter((e) => e.splitType !== 'personal').reduce((s, e) => s + (Number(e.amount) || 0), 0);
  const todosDone = (day.todos || []).filter((t) => t.done).length;
  return `
  <div class="view-head">
    <div><h2>每日行程</h2><p>${esc(room.destination)} · ${tripDays(room.startDate, room.endDate)} 天 · 点位绑定高德坐标，路线与耗时实时获取。</p></div>
    <div class="vh-actions">
      <button class="btn btn-ghost btn-sm" data-action="add-day">${ic('plus')}加一天</button>
      <button class="btn btn-ghost btn-sm" data-action="day-settings">${ic('settings')}当天设置</button>
      <button class="btn btn-primary btn-sm" data-action="add-activity">${ic('plus')}添加点位</button>
    </div>
  </div>
  ${legacyCount ? `<div class="coord-banner">${ic('alert')}发现 ${legacyCount} 个旧点位未绑定高德 POI/GCJ-02 坐标。<button data-action="calibrate-points">用高德搜索校准</button></div>` : ''}
  <div class="day-tabs">
    ${room.days.map((d, i) => `<button class="day-tab ${d.id === day.id ? 'active' : ''}" data-action="select-day" data-day="${esc(d.id)}">
      <div class="dt-day">DAY ${i + 1} · ${esc(weekdayShort(d.date))}</div>
      <div class="dt-date">${fmtDate(d.date)}</div>
      <div class="dt-count">${d.activities.length} 个点位</div>
    </button>`).join('')}
    <button class="day-tab add-day" data-action="add-day" title="加一天">${ic('plus')}</button>
  </div>
  <div class="day-head">
    <div class="day-head-left">
      <div class="dh-kicker">DAY ${room.days.indexOf(day) + 1} · ${esc(weekday(day.date))} · ${esc(day.theme || room.vibe || '自由探索')}</div>
      <h3>${esc(day.title || `第 ${room.days.indexOf(day) + 1} 天`)}</h3>
      <div class="dh-meta">
        <span>${ic('calendar')}${fmtDate(day.date, { year: true })}</span>
        <span>${ic('navigation')}${TRANSPORT_MODES[mode].label}</span>
        <span>${ic('clock')}${route?.ok ? formatMinutes(route.minutes + day.activities.reduce((s, a) => s + (a.duration || 0), 0)) + ' 在途与游玩' : '高德路线计算中…'}</span>
        <span>${ic('map')}${route?.ok ? formatKm(route.distance) : '—'}</span>
        <span>${ic('wallet')}${money(publicCost)} 当日公共花费</span>
      </div>
    </div>
  </div>
  <div class="day-layout">
    <div class="day-col">
      ${mapPanel(day)}
      <div class="card timeline-card">
        <div class="panel-head"><h3 class="panel-title">${ic('clock')}当天时间轴</h3><span class="tiny muted">${acts.length} 个点位 · 高德实时路线</span></div>
        <div class="timeline" id="timeline">${timeline}</div>
        ${acts.length ? `<div class="timeline-foot"><button class="add-activity-btn" data-action="add-activity">${ic('plus')}继续添加点位</button></div>` : ''}
      </div>
    </div>
    <div class="day-col day-side">
      <div class="card day-side-card">
        <div class="panel-head"><h3 class="panel-title">${ic('check-circle')}当日待办</h3><span class="tiny muted">${todosDone}/${(day.todos || []).length}</span></div>
        <div class="todo-list">
          ${(day.todos || []).map((t) => `<label class="todo-row ${t.done ? 'done' : ''}"><input type="checkbox" ${t.done ? 'checked' : ''} data-action="todo-toggle" data-day="${esc(day.id)}" data-id="${esc(t.id)}"><span>${esc(t.text)}</span></label>`).join('')}
        </div>
        <form class="todo-add" data-form="todo-add"><input type="hidden" name="dayId" value="${esc(day.id)}"><input name="text" placeholder="加一条待办…" maxlength="120" autocomplete="off"><button type="submit" aria-label="添加">${ic('plus')}</button></form>
      </div>

      <div class="card day-side-card">
        <div class="panel-head"><h3 class="panel-title">${ic('message')}备注与避坑</h3><button class="ic-btn" data-action="day-settings" title="编辑">${ic('edit')}</button></div>
        <div class="note-block ${day.notes ? '' : 'empty'}">${day.notes ? esc(day.notes) : '还没有当天备注，点右上角补充预约、闭馆时间或注意事项。'}</div>
        ${(day.warnings || []).length ? `<div class="warn-list" style="margin-top:10px">${day.warnings.map((w) => `<div class="warn-item">${ic('alert')}<span>${esc(w)}</span></div>`).join('')}</div>` : ''}
      </div>

      <div class="card day-side-card">
        <div class="panel-head"><h3 class="panel-title">${ic('wallet')}当日花费</h3><button class="btn btn-ghost btn-sm" data-action="add-expense" data-date="${esc(day.date)}">记一笔</button></div>
        ${dExpense.length ? `<div class="day-expense-mini">
          ${dExpense.slice(0, 4).map((e) => `<div class="de-row"><span class="cat-dot" style="background:${EXPENSE_CATS[e.category]?.color || '#879a8f'}"></span><span>${esc(e.title)}</span><b>${money(e.amount)}</b></div>`).join('')}
          <div class="de-total"><span>当日合计</span><b>${money(dayCost)}</b></div>
        </div>` : `<div class="tiny muted" style="padding:6px 0 2px">今天还没有记账。</div>`}
        <div style="margin-top:10px;font-size:9.5px;color:var(--muted-2);display:flex;justify-content:space-between"><span>交通费用</span><span>以实际支付为准</span></div>
      </div>

      <div class="card day-side-card">
        <h3 class="panel-title">${ic('navigation')}当天路线</h3>
        <div class="route-list">
          ${acts.length ? acts.map((a, i) => `<div class="route-list-row"><span class="rl-num">${i + 1}</span><span class="rl-name">${esc(a.title)}</span><span class="rl-time">${esc(a.time || '')}</span>${a.lng != null ? `<a class="rl-nav" href="https://uri.amap.com/marker?position=${a.lng},${a.lat}&name=${encodeURIComponent(a.title)}&src=tripmates&coordinate=gaode&callnative=1" target="_blank" rel="noopener" title="高德打开">${ic('navigation')}</a>` : ''}</div>`).join('') : '还没有点位。'}
        </div>
        <div class="day-actions" style="margin-top:12px">
          <button data-action="day-settings">${ic('edit')}编辑当天</button>
          <button data-action="delete-day">${ic('trash')}删除这天</button>
        </div>
      </div>
    </div>
  </div>`;
}

function mountItinerary() {
  const day = currentDay();
  const el = document.getElementById('day-map');
  if (!day || !el) return;
  if (activeMap) { try { activeMap.destroy(); } catch (_) {} activeMap = null; }
  activeMap = new TripMap(el, {
    center: day.activities.find((a) => a.lat != null) || S.room.center,
    points: day.activities,
    route: routeFor(day),
    mode: day.transportMode,
    onMarker: (act) => window.dispatchEvent(new CustomEvent('tm:open-activity', { detail: { dayId: day.id, activityId: act.id } }))
  });
  ensureDayRoute(day);
  ensurePointWeather(day);
  const timeline = document.getElementById('timeline');
  if (!timeline) return;
  let dragId = null;
  timeline.querySelectorAll('[data-drag-id]').forEach((card) => {
    card.addEventListener('dragstart', (e) => {
      dragId = card.dataset.dragId;
      card.classList.add('dragging');
      try { e.dataTransfer.setData('text/plain', dragId); } catch (_) {}
      e.dataTransfer.effectAllowed = 'move';
    });
    card.addEventListener('dragend', () => { card.classList.remove('dragging'); timeline.querySelectorAll('.drag-over').forEach((c) => c.classList.remove('drag-over')); });
    card.addEventListener('dragover', (e) => { e.preventDefault(); if (card.dataset.dragId !== dragId) card.classList.add('drag-over'); });
    card.addEventListener('dragleave', () => card.classList.remove('drag-over'));
    card.addEventListener('drop', (e) => {
      e.preventDefault();
      card.classList.remove('drag-over');
      if (!dragId || dragId === card.dataset.dragId) return;
      const ids = [...timeline.querySelectorAll('[data-drag-id]')].map((c) => c.dataset.dragId);
      const from = ids.indexOf(dragId), to = ids.indexOf(card.dataset.dragId);
      if (from < 0 || to < 0) return;
      ids.splice(to, 0, ids.splice(from, 1)[0]);
      window.dispatchEvent(new CustomEvent('tm:reorder-activities', { detail: { dayId: day.id, ids } }));
    });
  });
}

/* ================================================================== */
/* Luggage                                                            */
/* ================================================================== */

function itemsByCategory(items) {
  const groups = {};
  CATEGORIES.forEach((c) => { groups[c.key] = []; });
  for (const item of items) {
    const cat = groups[item.category] ? item.category : '其他';
    groups[cat].push(item);
  }
  return groups;
}

function lugItemRow(item, scope, readonly) {
  return `<div class="lug-item ${item.done ? 'done' : ''}">
    <button class="lug-check ${item.done ? 'checked' : ''}" data-action="lug-toggle" data-scope="${scope}" data-id="${esc(item.id)}" aria-label="${item.done ? '取消' : '勾选'}">${ic('check')}</button>
    <div class="li-body"><div class="li-name">${esc(item.name)}</div>${item.note ? `<div class="li-sub">${esc(item.note)}</div>` : ''}</div>
    ${item.qty > 1 ? `<span class="li-qty">×${item.qty}</span>` : ''}
    ${!readonly ? `<button class="li-del" data-action="lug-delete" data-scope="${scope}" data-id="${esc(item.id)}" title="删除">${ic('x')}</button>` : ''}
  </div>`;
}

function categoriesHTML(items, scope, readonly) {
  const groups = itemsByCategory(items);
  return CATEGORIES.map((cat) => {
    const list = groups[cat.key] || [];
    const done = list.filter((i) => i.done).length;
    if (!list.length) return '';
    return `<div class="lug-category">
      <div class="lug-cat-head">
        <span class="lug-cat-icon">${ic(CATEGORY_ICON[cat.key] || 'box')}</span><h4>${esc(cat.key)}</h4><span class="cat-count">${done}/${list.length}</span>
        <div class="cat-progress"><i><span style="width:${pct(done, list.length)}%"></span></i>${pct(done, list.length)}%</div>
        ${!readonly ? `<button class="ic-btn" style="width:25px;height:25px" data-action="lug-add" data-cat="${esc(cat.key)}" title="添加">${ic('plus')}</button>` : ''}
      </div>
      <div class="lug-items">${list.map((i) => lugItemRow(i, scope, readonly)).join('')}</div>
      ${!readonly ? `<form class="lug-add-inline" data-form="lug-inline"><input type="hidden" name="category" value="${esc(cat.key)}"><input type="hidden" name="scope" value="${scope}"><input name="name" placeholder="添加一件${esc(cat.key)}物品…" maxlength="80" autocomplete="off"><button type="submit" title="添加">${ic('plus')}</button></form>` : ''}
    </div>`;
  }).join('');
}

function memberProgress(room, member) {
  const list = room.luggage.personal[member.id] || [];
  const done = list.filter((i) => i.done).length;
  return { done, total: list.length, pct: pct(done, list.length) };
}

function luggageHTML() {
  const room = S.room;
  const scope = S.lugScope;
  const me = S.user?.id;
  const selectedId = S.lugMember || me;
  const selected = memberOf(room, selectedId);
  const readonly = scope === 'personal' && selectedId !== me;
  const list = scope === 'shared' ? room.luggage.shared : (room.luggage.personal[selectedId] || []);
  const done = list.filter((i) => i.done).length;
  const progress = pct(done, list.length);
  const templates = Object.entries(LUGGAGE_TEMPLATES);
  const sharedTotal = room.luggage.shared.length;
  const sharedDone = room.luggage.shared.filter((i) => i.done).length;
  const myList = room.luggage.personal[me] || [];
  const myDone = myList.filter((i) => i.done).length;
  const categories = itemsByCategory(list);

  return `
  <div class="view-head">
    <div><h2>行李清单</h2><p>公共物资一起分担，个人行李各自勾选。${room.members.length} 位旅伴的进度都能看到。</p></div>
    <div class="vh-actions">
      <button class="btn btn-ghost btn-sm" data-action="lug-clear">${ic('trash')}清空当前清单</button>
      <button class="btn btn-primary btn-sm" data-action="lug-add">${ic('plus')}添加物品</button>
    </div>
  </div>

  <div class="luggage-top">
    <div class="card luggage-hero">
      <div class="luggage-hero-top">
        <div class="lug-ring" style="background:conic-gradient(var(--primary) 0 ${progress}%, #eaf1ec ${progress}% 100%)"><div class="lr-in"><b>${progress}%</b><span>已打包</span></div></div>
        <div class="lug-hero-copy">
          <h3>${scope === 'shared' ? '全队公共物资' : readonly ? `${esc(selected.name)}的行李` : '我的个人行李'}</h3>
          <p>${scope === 'shared' ? '大家一起用的东西，带一份就够。谁勾选谁负责，不重复也不遗漏。' : readonly ? '只能查看，个人清单由本人勾选和修改。' : '只属于你的物品，其他旅伴可以看进度，但不会改动你的清单。'}</p>
          <div class="lug-metrics">
            <div class="lug-metric"><b>${done}/${list.length}</b><span>已携带</span></div>
            <div class="lug-metric"><b>${list.length - done}</b><span>还差</span></div>
            <div class="lug-metric"><b>${Object.values(categories).filter((x) => x.length).length}</b><span>分类</span></div>
          </div>
        </div>
      </div>
      <div class="lug-actions-row">
        <button class="btn btn-soft btn-sm" data-action="lug-template" data-template="short">${ic('sparkles')}短途模板</button>
        <button class="btn btn-soft btn-sm" data-action="lug-template" data-template="long">长途模板</button>
        <button class="btn btn-ghost btn-sm" data-action="lug-template" data-template="${scope === 'shared' ? 'outdoor' : 'plane'}">${scope === 'shared' ? '户外模板' : '飞机模板'}</button>
        ${!readonly ? `<button class="btn btn-ghost btn-sm" data-action="lug-add">${ic('plus')}自定义物品</button>` : ''}
      </div>
    </div>
    <div class="card member-pack-card">
      <div class="panel-head"><h3 class="panel-title">${ic('users')}大家的进度</h3><span class="tiny muted">${room.members.length} 人</span></div>
      <div class="member-pack-list">
        ${room.members.map((m) => { const p = memberProgress(room, m); return `<div class="member-pack" data-action="lug-member" data-id="${esc(m.id)}" style="cursor:pointer">${avatar(m, 'sm')}<div class="mp-name"><div class="mpn-top"><b>${esc(m.name)}${m.id === me ? '（我）' : ''}</b><span>${p.done}/${p.total}</span></div><div class="progress"><span style="width:${p.pct}%"></span></div></div></div>`; }).join('')}
      </div>
    </div>
  </div>

  <div class="luggage-nav">
    <div class="lug-tabs">
      <button class="lug-tab ${scope === 'shared' ? 'active' : ''}" data-action="lug-scope" data-scope="shared">${ic('users')}全队公共<span class="count-pill">${sharedDone}/${sharedTotal}</span></button>
      <button class="lug-tab ${scope === 'personal' ? 'active' : ''}" data-action="lug-scope" data-scope="personal">${ic('luggage')}个人行李<span class="count-pill">${myDone}/${myList.length}</span></button>
    </div>
    ${scope === 'personal' ? `<div class="lug-member-tabs">${room.members.map((m) => `<button class="lug-member-tab ${m.id === selectedId ? 'active' : ''}" data-action="lug-member" data-id="${esc(m.id)}">${avatar(m)}${esc(m.name)}${m.id === me ? ' · 我' : ''}</button>`).join('')}</div>` : ''}
    <div class="lug-toolbar">
      <button class="btn btn-ghost btn-sm" data-action="lug-templates">${ic('sparkles')}全部模板</button>
      <button class="btn btn-primary btn-sm" data-action="lug-add">${ic('plus')}添加</button>
    </div>
  </div>

  <div class="luggage-layout">
    <div class="lug-list">
      ${readonly ? `<div class="readonly-note">${ic('info')}这是 ${esc(selected.name)} 的个人清单，你可以查看进度，但不能修改。</div>` : ''}
      ${list.length ? categoriesHTML(list, scope, readonly) : `<div class="card empty-state"><div class="empty-ic">${ic('luggage')}</div><h4>${scope === 'shared' ? '公共物资清单还是空的' : '还没有添加个人行李'}</h4><p>用模板一键填充，或从一件小物开始。</p><div style="display:flex;gap:8px;justify-content:center"><button class="btn btn-primary btn-sm" data-action="lug-template" data-template="${scope === 'shared' ? 'short' : 'short'}">${ic('sparkles')}短途模板</button><button class="btn btn-ghost btn-sm" data-action="lug-add">${ic('plus')}手动添加</button></div></div>`}
    </div>
    <aside class="lug-side">
      <div class="card card-pad">
        <h4>${ic('info')}分栏说明</h4>
        <div class="lug-note">公共物资放在「全队公共」，由带的人勾选；个人衣物、证件等放进「个人行李」。这样不会出现“都以为对方带了”的情况。</div>
      </div>
      <div class="card card-pad">
        <h4>${ic('alert')}还没带上的公共物资</h4>
        <div class="lug-note">${room.luggage.shared.filter((i) => !i.done).slice(0, 6).map((i) => `· ${esc(i.name)}`).join('<br>') || '公共物资都齐了，可以放心出发。'}</div>
      </div>
    </aside>
  </div>`;
}

/* ================================================================== */
/* Expenses                                                           */
/* ================================================================== */

function donutStyle(totals) {
  const total = Object.values(totals).reduce((a, b) => a + b, 0) || 1;
  let acc = 0;
  const parts = Object.entries(totals).filter(([, v]) => v > 0).map(([key, v]) => {
    const start = acc / total * 100;
    acc += v;
    const end = acc / total * 100;
    return `${EXPENSE_CATS[key].color} ${start}% ${end}%`;
  });
  return parts.length ? `conic-gradient(${parts.join(',')})` : 'conic-gradient(#edf2ee 0 100%)';
}

function expenseItemHTML(exp, room) {
  const cat = EXPENSE_CATS[exp.category] || EXPENSE_CATS.other;
  const payer = memberOf(room, exp.payerId);
  const participants = (exp.participantIds || []).map((id) => memberOf(room, id));
  const splitLabel = exp.splitType === 'personal' ? '个人消费' : exp.splitType === 'custom' ? '自定义分摊' : participants.length === room.members.length ? '全员 AA' : `${participants.length} 人分摊`;
  const canDelete = isOwner(room) || exp.createdBy === S.user?.id;
  return `<div class="expense-item">
    <span class="exp-cat ${exp.category}">${ic(cat.icon)}</span>
    <div class="exp-main">
      <div class="exp-main-top"><span class="exp-title">${esc(exp.title)}</span></div>
      <div class="exp-sub"><span>${fmtDate(exp.date)}</span><span class="dot-sep"></span><span>${esc(cat.label)}</span><span class="dot-sep"></span><span>${esc(payer.name)} 付款</span><span class="dot-sep"></span><span>${splitLabel}</span></div>
      <div class="exp-participants">${participants.slice(0, 5).map((p) => avatar(p, 'xs')).join('')}${participants.length > 5 ? `<span class="more-p">+${participants.length - 5}</span>` : ''}${exp.note ? `<span style="font-size:8.5px;color:var(--muted-2);margin-left:4px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(exp.note)}</span>` : ''}</div>
    </div>
    <div class="exp-amount"><b>${money(exp.amount)}</b><span>${exp.splitType === 'personal' ? '不计入 AA' : `${participants.length ? money(exp.amount / participants.length) : '—'}/人`}</span>${exp.receipt ? `<img class="exp-receipt" src="${esc(imageUrl(exp.receipt))}" alt="凭证" data-action="view-receipt" data-id="${esc(exp.id)}">` : ''}</div>
    <div class="exp-actions"><button data-action="edit-expense" data-id="${esc(exp.id)}" title="编辑">${ic('edit')}</button>${canDelete ? `<button class="danger" data-action="delete-expense" data-id="${esc(exp.id)}" title="删除">${ic('trash')}</button>` : ''}</div>
  </div>`;
}

function expensesHTML() {
  const room = S.room;
  const stats = expenseStats(room);
  const settle = settlementOf(room);
  const cats = categoryTotals(room);
  const budget = Number(room.meta.budget) || 0;
  const budgetPct = pct(stats.total, budget);
  const remaining = budget - stats.total;
  const filter = S.expFilter || 'all';
  let list = [...room.expenses].sort((a, b) => (b.date || '').localeCompare(a.date || '') || String(b.createdAt).localeCompare(String(a.createdAt)));
  if (filter !== 'all') list = list.filter((e) => e.category === filter);
  const maxCat = Math.max(...Object.values(cats), 1);

  return `
  <div class="view-head">
    <div><h2>AA 账单</h2><p>谁付的、为谁付、怎么分摊，同行都会算清楚。${settle.transfers.length ? `目前还有 ${settle.transfers.length} 笔互相转账。` : '目前账目已两清。'}</p></div>
    <div class="vh-actions">
      <button class="btn btn-ghost btn-sm" data-action="export-csv">${ic('download')}导出对账 CSV</button>
      <button class="btn btn-primary btn-sm" data-action="add-expense">${ic('plus')}记一笔</button>
    </div>
  </div>

  <div class="expense-hero">
    <div class="card exp-summary">
      <div class="exp-summary-top">
        <div><div class="exp-total-label">${ic('receipt')}旅程总花费</div><div class="exp-total"><small>¥</small>${digit(stats.total)}</div><div class="exp-total-sub">公共 ${money(stats.shared)} · 个人 ${money(stats.personal)} · ${room.expenses.length} 笔记录</div></div>
        <button class="btn btn-soft btn-sm" data-action="add-expense">${ic('plus')}记一笔</button>
      </div>
      <div class="exp-split">
        <div class="exp-split-item"><span>人均公共花费</span><b>${money(stats.perCapita)}</b></div>
        <div class="exp-split-item"><span>我已垫付</span><b>${money(stats.myPaid)}</b></div>
        <div class="exp-split-item"><span>我的结算</span><b class="${stats.myBalance >= 0 ? 'pos' : 'neg'}">${stats.myBalance >= 0 ? '应收 ' : '应付 '}${money(Math.abs(stats.myBalance))}</b></div>
      </div>
    </div>
    <div class="card exp-budget">
      <div class="eb-top"><h4>${ic('wallet')}预算进度</h4><span>${money(stats.total)} / ${money(budget)}</span></div>
      ${budgetRing(budgetPct)}
      <div style="font-size:10px;color:var(--muted);display:flex;justify-content:space-between"><span>剩余预算</span><b style="color:${remaining < 0 ? 'var(--coral)' : 'var(--primary)'}">${money(remaining)}</b></div>
      <div class="tiny" style="color:var(--muted-2);margin-top:6px">${budgetPct > 100 ? '已超支，建议调整后续安排。' : budgetPct > 80 ? '预算接近上限，注意大额消费。' : '预算健康，继续享受旅程。'}</div>
    </div>
  </div>

  <div class="expense-layout">
    <div class="card exp-list-card">
      <div class="panel-head"><h3 class="panel-title">${ic('list')}消费明细</h3><span class="tiny muted">${list.length} 笔</span></div>
      <div class="exp-filters">
        <button class="filter-chip ${filter === 'all' ? 'active' : ''}" data-action="exp-filter" data-filter="all">全部</button>
        ${Object.entries(EXPENSE_CATS).map(([key, c]) => `<button class="filter-chip ${filter === key ? 'active' : ''}" data-action="exp-filter" data-filter="${key}">${esc(c.label)}</button>`).join('')}
      </div>
      <div>
        ${list.length ? list.map((e) => expenseItemHTML(e, room)).join('') : `<div class="empty-state exp-empty"><div class="empty-ic">${ic('receipt')}</div><h4>${filter === 'all' ? '还没有记账' : '这个分类还没有消费'}</h4><p>把第一笔旅费记下来，AA 会自动算清。</p><button class="btn btn-primary btn-sm" data-action="add-expense">${ic('plus')}记一笔</button></div>`}
      </div>
    </div>

    <div class="expense-side">
      <div class="card settle-card">
        <div class="settle-title">${ic('navigation')}<h4>最终结算清单</h4><span class="spacer"></span><span class="chip green">${settle.transfers.length} 笔转账</span></div>
        ${settle.transfers.length ? settle.transfers.map((t) => `<div class="settle-transfer">
          <div class="st-people">${avatar(memberOf(room, t.from), 'sm')}<b>${esc(memberOf(room, t.from).name)}</b><span class="st-arrow">${ic('arrow-right')}</span>${avatar(memberOf(room, t.to), 'sm')}<b>${esc(memberOf(room, t.to).name)}</b></div>
          <span class="st-amt">${money(t.amount)}</span>
        </div>`).join('') : `<div class="settle-none">${ic('check-circle')}<div>账目已两清，不用互相转账。</div></div>`}
        <div class="settle-balance">
          ${room.members.map((m) => { const b = settle.balances[m.id] || 0; return `<div class="balance-row">${avatar(m, 'xs')}<span>${esc(m.name)}${m.id === S.user?.id ? '（我）' : ''}</span><b class="${b >= 0 ? 'pos' : 'neg'}">${b >= 0 ? '+' : '-'}${money(Math.abs(b))}</b></div>`; }).join('')}
        </div>
        <button class="btn btn-ghost btn-sm btn-block" style="margin-top:13px" data-action="copy-settlement">${ic('copy')}复制结算文案</button>
      </div>

      <div class="card settle-card">
        <div class="settle-title">${ic('target')}<h4>分类占比</h4></div>
        <div class="donut-wrap">
          <div class="donut" style="background:${donutStyle(cats)}"><div class="donut-c"><b>${money(stats.shared, { sign: false })}</b><span>公共花费</span></div></div>
          <div class="donut-legend">
            ${Object.entries(EXPENSE_CATS).map(([key, c]) => `<div class="dl-row"><i style="background:${c.color}"></i><span>${esc(c.label)}</span><b>${cats[key] ? money(cats[key]) : '—'}</b></div>`).join('')}
          </div>
        </div>
        <div class="category-bars" style="margin-top:15px">
          ${Object.entries(EXPENSE_CATS).filter(([key]) => cats[key] > 0).sort((a, b) => cats[b[0]] - cats[a[0]]).slice(0, 4).map(([key, c]) => `<div class="cat-bar-row"><span>${esc(c.label)}</span><div class="cb-track"><span style="width:${cats[key] / maxCat * 100}%;background:${c.color}"></span></div><b>${money(cats[key])}</b></div>`).join('') || '<div class="tiny muted">暂无数据</div>'}
        </div>
      </div>

      <div class="card settle-card">
        <div class="settle-title">${ic('info')}<h4>记账规则</h4></div>
        <div class="lug-note" style="font-size:10px">公共消费默认全员平摊；也可以只选择部分旅伴，或标记为个人消费不计入 AA。最终结算按每个人的「已付 − 应付」自动计算最少转账次数。</div>
      </div>
    </div>
  </div>`;
}

/* ================================================================== */
/* Prep                                                               */
/* ================================================================== */

function weatherIcon(code) {
  if ([0, 1].includes(code)) return '☀️';
  if ([2, 3].includes(code)) return '⛅';
  if ([45, 48].includes(code)) return '🌫️';
  if ([51, 53, 55, 61, 63, 65, 80, 81, 82].includes(code)) return '🌧️';
  if ([71, 73, 75, 77, 85, 86].includes(code)) return '🌨️';
  if ([95, 96, 99].includes(code)) return '⛈️';
  return '🌤️';
}

function estimatedWeather(room) {
  const month = parseMonth(room.startDate);
  const lat = Number(room.center?.lat) || 30;
  const base = 24 - Math.abs(lat - 23) * 0.4 + Math.cos((month - 7) / 12 * Math.PI * 2) * 10;
  return {
    source: 'seasonal',
    days: room.days.slice(0, 5).map((d, i) => ({
      date: d.date, code: [0, 1, 2, 61][i % 4], tempMax: Math.round(base + 4), tempMin: Math.round(base - 4), precip: i % 4 === 3 ? 50 : 10, icon: ['☀️', '🌤️', '⛅', '🌧️'][i % 4], source: 'seasonal'
    }))
  };
}

function parseMonth(s) {
  const d = new Date((s || todayStr()) + 'T00:00:00');
  return Number.isNaN(d.getTime()) ? new Date().getMonth() + 1 : d.getMonth() + 1;
}

function outfitAdvice(room, weather) {
  const days = weather?.days || [];
  const maxAvg = days.length ? days.reduce((s, d) => s + Number(d.tempMax || 0), 0) / days.length : 23;
  const minAvg = days.length ? days.reduce((s, d) => s + Number(d.tempMin || 0), 0) / days.length : 14;
  const rain = days.some((d) => Number(d.precip) > 45);
  const layers = [];
  if (maxAvg >= 28) layers.push({ title: '透气内层', text: '速干短袖 / 亚麻衬衫，浅色更防晒，备一件替换。' });
  else if (maxAvg >= 20) layers.push({ title: '舒适内层', text: '纯棉 T 恤或薄衬衫，白天单穿刚刚好。' });
  else if (maxAvg >= 12) layers.push({ title: '保暖内层', text: '长袖打底 + 薄针织，叠穿方便随时增减。' });
  else layers.push({ title: '保暖内层', text: '保暖内衣 + 羊毛衫，别只带一件厚外套。' });
  if (minAvg < 6) layers.push({ title: '抗寒外层', text: '羽绒服 / 厚冲锋衣，早晚和山上一定用得上。' });
  else if (minAvg < 14) layers.push({ title: '防风外层', text: '薄羽绒、抓绒或风衣，日落之后温差很明显。' });
  else layers.push({ title: '轻便外层', text: '防晒衣或薄开衫，室内空调和早晚温差都能应付。' });
  layers.push({ title: '鞋履', text: rain ? '防滑防泼水运动鞋，另带一双替换袜子。' : '一双走很久也不累的运动鞋，别穿新鞋出门。' });
  return {
    maxAvg, minAvg, rain, layers,
    alert: rain ? '行程中有降雨概率，带伞或轻便雨衣，电子设备做好防水。' : maxAvg - minAvg > 10 ? '昼夜温差超过 10℃，洋葱式叠穿最稳妥。' : '天气整体舒适，轻装出行即可。',
    accessories: ['高倍防晒霜', '墨镜', '遮阳帽', '润唇膏', '便携水杯']
  };
}

function outfitPalettes(scene) {
  const p = scenePalette(scene);
  return {
    harmony: { name: '同色系', colors: ['#f7f3ea', p.skyA, p.mid, p.near], desc: '把风景的颜色穿在身上，画面干净又高级。' },
    contrast: { name: '对比色', colors: ['#f8f6f1', p.accent, '#d96f57', '#2e4038'], desc: '用一点暖色跳出来，在湖山背景里更醒目。' },
    film: { name: '胶片感', colors: ['#efe3cf', '#c9a882', '#7b8b72', '#4e5b50'], desc: '低饱和大地色，适合古镇、森林和阴天。' }
  };
}

function weatherSection(room, weather) {
  const days = (weather?.days?.length ? weather.days : estimatedWeather(room).days).slice(0, 5);
  const outfit = outfitAdvice(room, weather);
  const palettes = outfitPalettes(room.scene);
  const paletteKey = S.paletteStyle || 'harmony';
  const pal = palettes[paletteKey] || palettes.harmony;
  const sourceLabel = weather?.source === 'forecast' ? '实时预报' : weather?.source === 'seasonal' ? '季节估算' : '天气参考';
  return `<div class="card card-pad" style="margin-bottom:18px">
    <div class="panel-head"><h3 class="panel-title">${ic('sun')}天气与穿搭</h3><span class="chip ${weather?.source === 'forecast' ? 'green' : 'line'}">${sourceLabel}</span></div>
    <div class="weather-grid">
      ${days.map((d, i) => `<div class="weather-day"><div class="wd-date">${i === 0 ? '今天' : fmtDate(d.date)} ${weekdayShort(d.date)}</div><div class="wd-icon">${weatherIcon(d.code)}</div><div class="wd-temp">${d.tempMax}° <span>/ ${d.tempMin}°</span></div><div class="wd-desc">${d.precip != null ? `降水 ${d.precip}%` : ''}</div></div>`).join('')}
    </div>
    <div class="weather-source">${ic('info')}${esc(weather?.note || '根据目的地季节气候估算，临近出发会自动获取准确预报。')}</div>
    <div class="outfit-panel" style="margin-top:16px">
      <div>
        <div class="panel-head" style="margin-bottom:10px"><h3 class="panel-title" style="font-size:13px">${ic('thermometer')}怎么穿</h3><span class="tiny muted">${Math.round(outfit.minAvg)}°–${Math.round(outfit.maxAvg)}°</span></div>
        <div class="outfit-layers">
          ${outfit.layers.map((l, i) => `<div class="outfit-layer"><span class="ol-num">${i + 1}</span><div><b>${esc(l.title)}</b><span>${esc(l.text)}</span></div></div>`).join('')}
        </div>
        <div class="outfit-alert">${ic('alert')}${esc(outfit.alert)}</div>
        <div class="food-chips" style="margin-top:10px">${outfit.accessories.map((a) => `<span class="food-chip" style="background:var(--bg);color:var(--muted)">${esc(a)}</span>`).join('')}</div>
      </div>
      <div>
        <div class="palette-head"><h4>${ic('palette')}跟着风景穿颜色</h4><div class="palette-switch">${Object.entries(palettes).map(([key, p]) => `<button class="${key === paletteKey ? 'active' : ''}" data-action="palette" data-palette="${key}">${esc(p.name)}</button>`).join('')}</div></div>
        <div class="palette-cards">
          <div class="palette-card" style="grid-column:1/-1">
            <div class="palette-swatches">${pal.colors.map((c) => `<i style="background:${c}"></i>`).join('')}</div>
            <b>${esc(pal.name)} · ${esc(room.sceneName || '目的地')}</b>
            <span>${esc(pal.desc)}</span>
          </div>
          <div class="palette-card"><div class="palette-swatches"><i style="background:#fbf7ef"></i><i style="background:#d9c6a8"></i><i style="background:#8fa08b"></i></div><b>拍照小物</b><span>草帽、帆布包、丝巾，比大 logo 更耐看。</span></div>
          <div class="palette-card"><div class="palette-swatches"><i style="background:#2f3b36"></i><i style="background:#6b7e70"></i><i style="background:#e8d9c3"></i></div><b>避雷颜色</b><span>大面积荧光色容易和自然风景打架。</span></div>
          <div class="palette-card"><div class="palette-swatches"><i style="background:#f4e7d5"></i><i style="background:#c98e6b"></i><i style="background:#7b8b86"></i></div><b>傍晚加一层</b><span>日落时把外套披在肩上，层次和颜色都更丰富。</span></div>
        </div>
        <div class="scene-tip">${ic('camera')} 同行的颜色灵感来自「${esc(room.sceneName || '城市')}」这一站的天空、山体和水面，建议以 2 个主色 + 1 个点缀色搭配，拍照更统一。</div>
      </div>
    </div>
  </div>`;
}

function mediaHTML() {
  const room = S.room;
  const tab = S.mediaTab || 'checkins';
  const checkins = room.checkins || [];
  const photos = room.photos || { inspiration: [], results: [] };
  const inspiration = photos.inspiration || [];
  const results = [...(photos.results || [])];
  if (tab === 'results' && S.photoFilter === 'hot') results.sort((a, b) => (b.likes || []).length - (a.likes || []).length);
  const list = tab === 'inspiration' ? inspiration : results;
  const doneCount = checkins.filter((c) => c.done).length;
  const me = S.user?.id;
  const canDelete = (item) => item.userId === me || item.createdBy === me || isOwner(room);

  return `
  <div class="view-head">
    <div><h2>旅拍</h2><p>打卡点全部手动创建；灵感库和成片库由旅伴一起上传。照片存入 Supabase Storage。</p></div>
    <div class="vh-actions">
      ${tab === 'checkins'
        ? `<button class="btn btn-primary btn-sm" data-action="add-checkin">${ic('plus')}新增打卡点</button>`
        : `<button class="btn btn-primary btn-sm" data-action="photo-upload" data-library="${tab}">${ic('upload')}上传${tab === 'inspiration' ? '灵感' : '成片'}</button>`}
    </div>
  </div>

  <div class="media-tabs">
    <button class="media-tab ${tab === 'checkins' ? 'active' : ''}" data-action="media-tab" data-tab="checkins">${ic('flag')}打卡点<span class="count-pill">${doneCount}/${checkins.length}</span></button>
    <button class="media-tab ${tab === 'inspiration' ? 'active' : ''}" data-action="media-tab" data-tab="inspiration">${ic('image')}灵感库<span class="count-pill">${inspiration.length}</span></button>
    <button class="media-tab ${tab === 'results' ? 'active' : ''}" data-action="media-tab" data-tab="results">${ic('camera')}成片库<span class="count-pill">${results.length}</span></button>
    ${tab === 'results' ? `<div class="photo-filter"><button class="${S.photoFilter === 'all' ? 'active' : ''}" data-action="photo-filter" data-filter="all">全部</button><button class="${S.photoFilter === 'hot' ? 'active' : ''}" data-action="photo-filter" data-filter="hot">${ic('heart')}优质大片</button></div>` : ''}
  </div>

  ${tab === 'checkins' ? `
    ${checkins.length ? `<div class="checkin-grid">
      ${checkins.map((c) => `<article class="checkin-card ${c.done ? 'done' : ''}">
        ${c.photo ? `<button class="checkin-photo" data-action="checkin-edit" data-id="${esc(c.id)}"><img src="${esc(imageUrl(c.photo))}" alt="${esc(c.title)}" loading="lazy"></button>` : `<button class="checkin-photo placeholder" data-action="checkin-edit" data-id="${esc(c.id)}">${ic('flag')}<span>手动打卡点</span></button>`}
        <div class="checkin-body">
          <div class="checkin-top"><h4>${esc(c.title)}</h4><span class="chip ${c.done ? 'green' : 'line'}">${c.done ? '已打卡' : '待打卡'}</span></div>
          ${c.address ? `<div class="checkin-addr">${ic('pin')}${esc(c.address)}</div>` : ''}
          ${c.note ? `<p>${esc(c.note)}</p>` : ''}
          <div class="checkin-foot">
            ${avatar(memberOf(room, c.createdBy), 'xs')}<span>${esc(c.createdByName || memberOf(room, c.createdBy).name)} · ${timeAgo(c.createdAt)}</span>
            <span class="spacer"></span>
            <button class="btn ${c.done ? 'btn-soft' : 'btn-ghost'} btn-sm" data-action="checkin-toggle" data-id="${esc(c.id)}">${c.done ? ic('check') + '已完成' : '标记完成'}</button>
            ${c.createdBy === me || isOwner(room) ? `<button class="ic-btn danger" data-action="checkin-delete" data-id="${esc(c.id)}" title="删除">${ic('trash')}</button>` : ''}
          </div>
          ${c.lat != null ? `<a class="checkin-nav" href="https://uri.amap.com/marker?position=${c.lng},${c.lat}&name=${encodeURIComponent(c.title)}&src=tripmates&coordinate=gaode&callnative=1" target="_blank" rel="noopener">${ic('navigation')}高德打开</a>` : ''}
        </div>
      </article>`).join('')}
    </div>` : `<div class="card empty-state"><div class="empty-ic">${ic('flag')}</div><h4>还没有打卡点</h4><p>打卡点需要你手动新增：搜索高德 POI、地图选点，上传照片并记录备注。</p><button class="btn btn-primary btn-sm" data-action="add-checkin">${ic('plus')}新增第一个打卡点</button></div>`}
  ` : `
    ${list.length ? `<div class="photo-grid ${tab === 'results' ? 'results' : ''}">
      ${list.map((p) => `<article class="photo-tile">
        <button class="photo-image" data-action="photo-open" data-library="${tab}" data-id="${esc(p.id)}"><img src="${esc(imageUrl(p.path))}" alt="${esc(p.caption || '旅拍图片')}" loading="lazy"></button>
        <div class="photo-info">
          <div class="photo-caption">${esc(p.caption || '旅行记录')}</div>
          <div class="photo-by">${avatar({ name: p.userName, color: p.userColor }, 'xs')}<span>${esc(p.userName)}</span><span class="dot-sep"></span><span>${timeAgo(p.createdAt)}</span></div>
          <div class="photo-actions">
            <button class="${(p.likes || []).includes(me) ? 'liked' : ''}" data-action="photo-like" data-library="${tab}" data-id="${esc(p.id)}">${ic('heart')}${(p.likes || []).length}</button>
            <button data-action="photo-open" data-library="${tab}" data-id="${esc(p.id)}">${ic('message')}${(p.comments || []).length}</button>
            ${canDelete(p) ? `<button class="del" data-action="photo-delete" data-library="${tab}" data-id="${esc(p.id)}">${ic('trash')}</button>` : ''}
          </div>
        </div>
      </article>`).join('')}
    </div>` : `<div class="card empty-state"><div class="empty-ic">${ic(tab === 'inspiration' ? 'image' : 'camera')}</div><h4>${tab === 'inspiration' ? '灵感库还是空的' : '成片库还是空的'}</h4><p>${tab === 'inspiration' ? '上传喜欢的拍照姿势、动作参考，让旅伴一起找感觉。' : '把旅途中的真实照片传上来，收获旅伴的点赞和评论。'}</p><button class="btn btn-primary btn-sm" data-action="photo-upload" data-library="${tab}">${ic('upload')}上传第一张</button></div>`}
  `}
  <div class="media-note">${ic('shield')}图片仅旅程成员可见；自己可删除自己上传的图片，房主拥有最高管理权限。</div>`;
}


function prepHTML() {
  const room = S.room;
  const weather = weatherFor(room);
  const docs = room.prep?.documents || [];
  const reminders = [...(room.prep?.reminders || [])].sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const docsDone = docs.filter((d) => d.done).length;
  const remDone = reminders.filter((r) => r.done).length;
  const stats = expenseStats(room);
  const budget = Number(room.meta.budget) || 0;
  const remaining = budget - stats.total;
  const cats = categoryTotals(room);
  const dest = destOf(room);
  const taboos = room.prep?.taboos || [];
  const tips = room.prep?.tips || [];
  const foods = room.prep?.foods || [];

  return `
  <div class="view-head">
    <div><h2>行前准备</h2><p>${esc(room.destination)} · 出发前把证件、天气、穿搭和预约都确认一遍。</p></div>
    <div class="vh-actions"><button class="btn btn-ghost btn-sm" data-action="tab" data-tab="luggage">${ic('luggage')}去打包</button><button class="btn btn-ghost btn-sm" data-action="export-pdf">${ic('download')}导出攻略</button></div>
  </div>

  <div class="prep-progress">
    <div class="pp-item"><b>${docsDone}/${docs.length}</b><span>证件就绪</span></div>
    <div class="pp-item"><b>${remDone}/${reminders.length}</b><span>提醒完成</span></div>
    <div class="pp-item"><b>${Math.round(pct(stats.total, budget))}%</b><span>预算使用</span></div>
    <div class="pp-item"><b>${tripDays(room.startDate, room.endDate)}</b><span>出行天数</span></div>
  </div>

  ${weather ? weatherSection(room, weather) : `<div class="card card-pad" style="margin-bottom:18px"><div class="panel-head"><h3 class="panel-title">${ic('sun')}天气与穿搭</h3><span class="tiny muted">正在获取天气…</span></div><div class="weather-grid">${[1, 2, 3, 4, 5].map(() => '<div class="weather-day"><div class="skeleton" style="height:9px;width:50%;margin:0 auto 8px"></div><div class="skeleton" style="height:24px;width:36%;margin:0 auto 6px"></div><div class="skeleton" style="height:9px;width:64%;margin:0 auto"></div></div>').join('')}</div></div>`}

  <div class="prep-grid">
    <div class="card card-pad">
      <div class="panel-head"><h3 class="panel-title">${ic('id')}出行证件清单</h3><span class="chip ${docsDone === docs.length ? 'green' : 'line'}">${docsDone}/${docs.length}</span></div>
      <div class="checklist">
        ${docs.map((d) => `<div class="check-row ${d.done ? 'done' : ''}"><button class="cbox ${d.done ? 'checked' : ''}" data-action="doc-toggle" data-id="${esc(d.id)}">${ic('check')}</button><div class="cbody"><b>${esc(d.name)}</b>${d.note ? `<span>${esc(d.note)}</span>` : ''}</div><button class="cdel" data-action="doc-delete" data-id="${esc(d.id)}">${ic('x')}</button></div>`).join('')}
      </div>
      <form class="check-add" data-form="doc-add"><input name="name" placeholder="添加证件或材料…" maxlength="80" autocomplete="off"><button type="submit">${ic('plus')}</button></form>
    </div>

    <div class="card card-pad">
      <div class="panel-head"><h3 class="panel-title">${ic('calendar')}预约与行前提醒</h3><span class="chip ${remDone === reminders.length ? 'green' : 'line'}">${remDone}/${reminders.length}</span></div>
      <div class="checklist">
        ${reminders.map((r) => `<div class="check-row ${r.done ? 'done' : ''}"><button class="cbox ${r.done ? 'checked' : ''}" data-action="reminder-toggle" data-id="${esc(r.id)}">${ic('check')}</button><div class="cbody"><b>${esc(r.title)}</b>${r.note ? `<span>${esc(r.note)}</span>` : ''}</div><span class="cdate">${r.date ? fmtDate(r.date) : ''}</span><button class="cdel" data-action="reminder-delete" data-id="${esc(r.id)}">${ic('x')}</button></div>`).join('')}
      </div>
      <form class="check-add" data-form="reminder-add"><input name="title" placeholder="添加预约 / 提醒…" maxlength="80" autocomplete="off"><input type="date" name="date" value="${esc(room.startDate)}" style="max-width:120px;border:1px dashed #d8e4dc;border-radius:8px;padding:5px 7px;font-size:10px;background:transparent"><button type="submit">${ic('plus')}</button></form>
    </div>

    <div class="card card-pad">
      <div class="panel-head"><h3 class="panel-title">${ic('info')}当地禁忌</h3><span class="tiny muted">${esc(room.region || room.destination)}</span></div>
      <div class="tip-list">${taboos.map((t, i) => `<div class="tip-item gold"><span class="ti-dot">${i + 1}</span><span>${esc(t)}</span></div>`).join('') || '<div class="tiny muted">暂无，出发前可补充。</div>'}</div>
    </div>

    <div class="card card-pad">
      <div class="panel-head"><h3 class="panel-title">${ic('compass')}避雷与实用贴士</h3><span class="tiny muted">来自当地经验</span></div>
      <div class="tip-list">${tips.map((t, i) => `<div class="tip-item"><span class="ti-dot">${i + 1}</span><span>${esc(t)}</span></div>`).join('') || '<div class="tiny muted">暂无，出发前可补充。</div>'}</div>
    </div>

    <div class="card card-pad">
      <div class="panel-head"><h3 class="panel-title">${ic('utensils')}到了吃什么</h3><span class="tiny muted">${esc(dest?.name || room.destination)}味道</span></div>
      <div class="food-chips">${foods.map((f) => `<span class="food-chip">${esc(f)}</span>`).join('') || '<span class="tiny muted">还没有收集美食。</span>'}</div>
      ${dest?.outfitNote ? `<div class="scene-tip" style="margin-top:12px">${ic('thermometer')}${esc(dest.outfitNote)}</div>` : ''}
      ${dest?.weatherNote ? `<div class="scene-tip" style="margin-top:8px">${ic('sun')}${esc(dest.weatherNote)}</div>` : ''}
    </div>

    <div class="card card-pad emergency-card">
      <div class="panel-head"><h3 class="panel-title">${ic('shield')}紧急联系与集合</h3></div>
      <div style="font-size:10px;color:var(--muted);margin-bottom:6px">集合地点</div>
      <div class="note-block ${room.meta.meetPoint ? '' : 'empty'}">${room.meta.meetPoint ? esc(room.meta.meetPoint) : '还没有填写集合地点，点旅程设置补充。'}</div>
      <div style="font-size:10px;color:var(--muted);margin:10px 0 6px">紧急联系人</div>
      <div class="note-block ${room.meta.emergency ? '' : 'empty'}">${room.meta.emergency ? esc(room.meta.emergency) : '建议填写领队电话、住宿前台和当地急救电话。'}</div>
      <button class="btn btn-ghost btn-sm btn-block" style="margin-top:12px" data-action="trip-settings">${ic('edit')}编辑信息</button>
    </div>

    <div class="card card-pad">
      <div class="panel-head"><h3 class="panel-title">${ic('wallet')}预算总表</h3><span class="chip ${remaining < 0 ? 'coral' : 'green'}">${remaining < 0 ? '超支' : '可控'}</span></div>
      <div class="budget-breakdown">
        ${Object.entries(EXPENSE_CATS).map(([key, c]) => `<div class="bb-row"><i style="background:${c.color}"></i><span>${esc(c.label)}</span><b>${money(cats[key] || 0)}</b></div>`).join('')}
        <div class="bb-total"><span>已花费 / 总预算</span><b>${money(stats.total)} <span style="font-size:10px;color:var(--muted);font-weight:400">/ ${money(budget)}</span></b></div>
      </div>
      <div class="progress ${remaining < 0 ? 'coral' : ''}" style="margin-top:12px"><span style="width:${pct(stats.total, budget)}%"></span></div>
      <div class="tiny muted" style="margin-top:7px;display:flex;justify-content:space-between"><span>剩余 ${money(remaining)}</span><span>人均 ${money(stats.perCapita)}</span></div>
      <button class="btn btn-soft btn-sm btn-block" style="margin-top:12px" data-action="tab" data-tab="expenses">${ic('receipt')}查看完整账单</button>
    </div>
  </div>`;
}

/* 供 modals 使用 */
