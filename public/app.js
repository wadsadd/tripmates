/* ============================================================
   同行 TripMates — 启动、路由、实时同步与交互
   ============================================================ */
import {
  S, DESTINATIONS, esc, ic, addDays, diffDays, todayStr, fmtDate, money, toast, openModal, closeModal,
  closeAllModals, showConfirm, copyText, api, clearSession, setSession, memberOf, isOwner,
  settlementOf, expenseStats, expenseShares, getDestination, LUGGAGE_TEMPLATES, TYPE_META, toMin, openModal as _om
} from './core.js';
import {
  loadRooms, loadRoom, sendOps, createRoom, joinByCode, joinDemo, duplicateRoom, archiveRoom,
  leaveRoom, removeMember, transferOwner, deleteRoom, updateProfile, startSession, applyRoomSnapshot,
  weatherFor
} from './actions.js';
import {
  renderGuest, renderHome, renderTripShell, renderView, refreshChrome, currentDay, mountView
} from './views.js';
import * as M from './modals.js';
import { exportPDF, exportCSV } from './export.js';
import { amapSearchPOI } from './map.js';

let viewRefreshTimer = null;

/* ================================================================== */
/* 启动                                                                */
/* ================================================================== */

async function boot() {
  bindEvents();
  if (S.token) {
    try {
      const me = await api('/api/me');
      S.user = me.user;
      localStorage.setItem('tm_user', JSON.stringify(S.user));
      await loadRooms();
    } catch (err) {
      clearSession(false);
      S.user = null;
    }
  }
  if (!S.user) {
    renderGuest();
    if (S.pendingJoin) setTimeout(() => M.openOnboarding({ joinCode: S.pendingJoin }), 400);
    return;
  }
  const route = parseHash();
  if (route.roomId) {
    await openRoom(route.roomId, route.tab, { updateHash: false });
  } else {
    S.view = 'home';
    renderHome();
    if (S.pendingJoin) setTimeout(() => M.openJoinTrip(S.pendingJoin), 350);
  }
}

function bindEvents() {
  document.addEventListener('click', onClick);
  document.addEventListener('submit', onSubmit);
  document.addEventListener('change', onChange);
  document.addEventListener('keydown', onKey);
  window.addEventListener('hashchange', onHashChange);
  window.addEventListener('tm:room-updated', onRoomUpdated);
  window.addEventListener('tm:sync-changed', () => { if (S.view === 'trip') refreshChrome(); });
  window.addEventListener('tm:need-render', () => { if (S.user) renderHome(); else renderGuest(); });
  window.addEventListener('tm:session-ready', onSessionReady);
  window.addEventListener('tm:weather-updated', () => {
    if (S.view === 'trip' && S.tab === 'prep') renderView(false);
  });
  window.addEventListener('tm:open-activity', (e) => {
    if (e.detail) M.openActivity(e.detail);
  });
  window.addEventListener('tm:reorder-activities', async (e) => {
    if (!e.detail) return;
    try {
      await sendOps([{ type: 'activity.reorder', payload: { dayId: e.detail.dayId, ids: e.detail.ids } }], { silent: true });
      toast('顺序已调整，路线和费用已重新计算');
    } catch (err) { toast(err.message, 'error'); }
  });
}

/* ================================================================== */
/* 路由                                                                */
/* ================================================================== */

function parseHash() {
  const m = /^#\/room\/([a-zA-Z0-9_-]+)(?:\/([a-z]+))?/.exec(location.hash || '');
  if (m) return { roomId: m[1], tab: m[2] || 'overview' };
  return { roomId: '', tab: '' };
}

async function onHashChange() {
  const route = parseHash();
  if (route.roomId) {
    if (!S.room || S.room.id !== route.roomId) await openRoom(route.roomId, route.tab, { updateHash: false });
    else if (route.tab && route.tab !== S.tab) switchTab(route.tab, { updateHash: false });
  } else if (S.view === 'trip') {
    goHome();
  }
}

async function openRoom(id, tab = 'overview', { updateHash = true } = {}) {
  if (S.stream) { S.stream.close(); S.stream = null; }
  if (!S.rooms.length) { try { await loadRooms(); } catch (_) {} }
  const app = document.getElementById('app');
  if (app && S.view !== 'trip') app.innerHTML = `<div class="boot-screen" style="min-height:100vh"><div class="boot-logo">${ic('logo')}</div><p class="boot-title">同行</p><p class="boot-sub">正在打开旅程…</p><div class="boot-bar"><span></span></div></div>`;
  try {
    await loadRoom(id);
    S.view = 'trip';
    S.tab = ['overview', 'itinerary', 'luggage', 'expenses', 'media', 'prep'].includes(tab) ? tab : 'overview';
    S.dayId = S.room.days[0]?.id || null;
    renderTripShell();
    connectSSE();
    if (updateHash) history.replaceState(null, '', `#/room/${id}/${S.tab}`);
    window.scrollTo(0, 0);
  } catch (err) {
    toast(err.message, 'error');
    S.view = 'home';
    S.room = null;
    renderHome();
  }
}

function switchTab(tab, { updateHash = true } = {}) {
  if (!S.room) return;
  if (!['overview', 'itinerary', 'luggage', 'expenses', 'media', 'prep'].includes(tab)) tab = 'overview';
  S.tab = tab;
  if (!S.dayId) S.dayId = S.room.days[0]?.id || null;
  renderTripShell();
  if (updateHash) history.replaceState(null, '', `#/room/${S.room.id}/${tab}`);
  window.scrollTo(0, 0);
}

async function goHome() {
  if (S.stream) { S.stream.close(); S.stream = null; }
  S.view = 'home';
  S.room = null;
  S.role = null;
  S.dayId = null;
  if (location.hash) history.replaceState(null, '', location.pathname);
  try { await loadRooms(); } catch (_) {}
  renderHome();
  window.scrollTo(0, 0);
}

/* ================================================================== */
/* 实时同步                                                            */
/* ================================================================== */

function connectSSE() {
  if (!S.room || !S.token) return;
  if (S.stream) S.stream.close();
  const es = new EventSource(`/api/rooms/${S.room.id}/stream?token=${encodeURIComponent(S.token)}`);
  S.stream = es;
  es.addEventListener('hello', (e) => {
    try {
      const d = JSON.parse(e.data);
      S.sync = 'saved';
      if (Array.isArray(d.online)) S.online = d.online;
      refreshChrome();
      renderView(true);
    } catch (_) {}
  });
  es.addEventListener('room', (e) => {
    try {
      const d = JSON.parse(e.data);
      if (!S.room || d.room?.id !== S.room.id) return;
      const actorIsMe = d.actor?.id === S.user?.id;
      const oldVersion = S.room.version;
      if (typeof d.room.version === 'number' && d.room.version < oldVersion) return;
      applyRoomSnapshot(d.room, { source: 'sse', actor: d.actor, reason: d.reason, silent: actorIsMe });
      if (!actorIsMe && d.actor && d.reason) toast(`${d.actor.name} ${d.reason}`);
    } catch (_) {}
  });
  es.addEventListener('presence', (e) => {
    try {
      const d = JSON.parse(e.data);
      if (Array.isArray(d.online)) {
        S.online = d.online;
        if (S.view === 'trip') refreshChrome();
      }
    } catch (_) {}
  });
  es.onopen = () => { S.sync = 'saved'; if (S.view === 'trip') refreshChrome(); };
  es.onerror = () => { S.sync = 'offline'; if (S.view === 'trip') refreshChrome(); };
}

function onRoomUpdated(e) {
  if (S.view !== 'trip' || !S.room) return;
  const detail = e.detail || {};
  const actor = detail.actor;
  if (detail.source === 'sse' && actor && actor.id !== S.user?.id && detail.reason) {
    // toast 已在 SSE 处理器里发过
  }
  if (viewRefreshTimer) clearTimeout(viewRefreshTimer);
  viewRefreshTimer = setTimeout(() => {
    viewRefreshTimer = null;
    if (S.view !== 'trip') return;
    renderView(true);
  }, 30);
}

async function onSessionReady(e) {
  const detail = e.detail || {};
  try {
    if (detail.demo) {
      const id = await joinDemo();
      await loadRooms();
      M.closeAll();
      await openRoom(id, 'overview');
      return;
    }
    if (detail.joinCode) {
      try {
        const room = await joinByCode(detail.joinCode);
        await loadRooms();
        M.closeAll();
        S.pendingJoin = '';
        if (location.search) history.replaceState(null, '', location.pathname);
        await openRoom(room.id, 'overview');
        toast('已加入旅程，和大家一起规划吧');
        return;
      } catch (err) {
        toast(err.message, 'error');
        M.closeAll();
        renderHome();
        M.openJoinTrip(detail.joinCode);
        return;
      }
    }
    await loadRooms();
    M.closeAll();
    if (S.pendingCreateDest) {
      const d = S.pendingCreateDest;
      S.pendingCreateDest = '';
      renderHome();
      M.openCreateTrip(d);
    } else {
      renderHome();
    }
  } catch (err) {
    toast(err.message, 'error');
  }
}

/* ================================================================== */
/* 点击事件                                                            */
/* ================================================================== */

const WRITE_ACTIONS = new Set([
  'add-activity', 'add-day', 'day-settings', 'delete-day', 'delete-activity', 'move-activity',
  'set-mode', 'lug-toggle', 'lug-template', 'lug-templates', 'lug-add', 'lug-delete', 'lug-clear',
  'add-expense', 'edit-expense', 'delete-expense', 'doc-toggle', 'doc-delete', 'reminder-toggle',
  'reminder-delete', 'trip-settings', 'add-checkin', 'checkin-edit', 'checkin-toggle', 'checkin-delete',
  'photo-upload', 'photo-like', 'photo-delete', 'calibrate-points'
]);

async function onClick(e) {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  if (el.tagName === 'INPUT') return; // checkbox 用 change 处理
  const action = el.dataset.action;
  if (S.room?.archived && WRITE_ACTIONS.has(action)) {
    e.preventDefault();
    toast('旅程已归档，恢复后才能编辑', 'warn');
    return;
  }
  const needsPrevent = !['view-receipt'].includes(action);
  if (needsPrevent) e.preventDefault();
  try {
    switch (action) {
      case 'guest-home': renderGuest(); break;
      case 'guest-start':
        M.openOnboarding();
        break;
      case 'guest-demo':
        M.openOnboarding({ demo: true });
        break;
      case 'guest-dest': {
        const dest = el.dataset.dest;
        S.pendingCreateDest = dest;
        M.openOnboarding();
        break;
      }
      case 'new-trip':
        if (S.user) M.openCreateTrip();
        else M.openOnboarding();
        break;
      case 'join-trip':
        if (S.user) M.openJoinTrip();
        else M.openOnboarding();
        break;
      case 'go-home':
        M.closeAll();
        await goHome();
        break;
      case 'account-menu':
        if (S.user) M.openAccountMenu();
        break;
      case 'account-home':
        M.closeAll(); await goHome(); break;
      case 'account-archived':
        M.closeAll(); S.homeFilter = 'archived'; await goHome(); break;
      case 'edit-profile':
        M.closeAll(); M.openProfile(); break;
      case 'logout':
        M.closeAll();
        clearSession(false);
        S.user = null;
        S.rooms = [];
        renderGuest();
        toast('已退出当前身份');
        break;
      case 'home-filter':
        S.homeFilter = el.dataset.filter || 'active';
        renderHome();
        break;
      case 'home-archived':
        S.homeFilter = S.homeFilter === 'archived' ? 'active' : 'archived';
        renderHome();
        break;
      case 'home-inspire':
        document.getElementById('inspiration')?.scrollIntoView({ behavior: 'smooth' });
        break;
      case 'open-trip':
        await openRoom(el.dataset.id);
        break;
      case 'join-demo':
        await joinDemoAndOpen();
        break;
      case 'trip-more':
        await openTripMenuFor(el.dataset.id);
        break;
      case 'inspire-dest':
        if (S.user) M.openCreateTrip(el.dataset.dest);
        else { S.pendingCreateDest = el.dataset.dest; M.openOnboarding(); }
        break;
      case 'tab':
        if (el.dataset.tab) switchTab(el.dataset.tab);
        break;
      case 'media-tab':
        S.mediaTab = ['checkins', 'inspiration', 'results'].includes(el.dataset.tab) ? el.dataset.tab : 'checkins';
        renderView(false);
        break;
      case 'photo-filter':
        S.photoFilter = el.dataset.filter === 'hot' ? 'hot' : 'all';
        renderView(false);
        break;
      case 'add-checkin':
        M.openCheckin();
        break;
      case 'checkin-edit':
        M.openCheckin(el.dataset.id);
        break;
      case 'checkin-toggle': {
        const item = (S.room.checkins || []).find((c) => c.id === el.dataset.id);
        if (item) await sendOps([{ type: 'checkin.update', payload: { checkinId: item.id, fields: { done: !item.done } } }], { silent: true });
        break;
      }
      case 'checkin-delete': {
        closeAllModals();
        const item = (S.room.checkins || []).find((c) => c.id === el.dataset.id);
        if (!item) return;
        const ok = await showConfirm({ title: '删除这个打卡点？', text: '「' + item.title + '」会从旅拍中删除。', confirm: '删除', danger: true, icon: 'trash' });
        if (!ok) return;
        await sendOps([{ type: 'checkin.delete', payload: { checkinId: item.id } }], { silent: true });
        toast('打卡点已删除');
        break;
      }
      case 'photo-upload':
        M.openPhotoUpload(el.dataset.library || 'results');
        break;
      case 'photo-open':
        M.openPhotoDetail(el.dataset.library, el.dataset.id);
        break;
      case 'photo-like': {
        await sendOps([{ type: 'photo.like', payload: { library: el.dataset.library, photoId: el.dataset.id } }], { silent: true });
        if (S.modals.length) M.openPhotoDetail(el.dataset.library, el.dataset.id);
        break;
      }
      case 'photo-delete': {
        const lib = el.dataset.library === 'inspiration' ? 'inspiration' : 'results';
        const post = (S.room.photos?.[lib] || []).find((p) => p.id === el.dataset.id);
        closeAllModals();
        if (!post) return;
        const ok = await showConfirm({ title: '删除这张照片？', text: '图片会从旅拍和存储中删除，此操作不可恢复。', confirm: '删除', danger: true, icon: 'trash' });
        if (!ok) return;
        await sendOps([{ type: 'photo.delete', payload: { library: lib, photoId: post.id } }], { silent: true });
        try { await api('/api/rooms/' + S.room.id + '/images?path=' + encodeURIComponent(post.path), { method: 'DELETE' }); } catch (_) {}
        toast('照片已删除');
        break;
      }
      case 'calibrate-points':
        await calibratePoints();
        break;
      case 'refresh-route':
        S.routeCache = {};
        renderView(false);
        break;
      case 'open-day':
        if (!el.dataset.day) return;
        S.dayId = el.dataset.day;
        switchTab('itinerary');
        break;
      case 'select-day':
        S.dayId = el.dataset.day;
        renderView(false);
        break;
      case 'add-day':
        await addDay();
        break;
      case 'day-settings':
        M.openDaySettings(S.dayId);
        break;
      case 'delete-day':
        await deleteDay();
        break;
      case 'add-activity':
        M.openActivity({ dayId: S.dayId });
        break;
      case 'edit-activity':
        M.openActivity({ dayId: el.dataset.day, activityId: el.dataset.id });
        break;
      case 'delete-activity':
        await deleteActivity(el.dataset.day, el.dataset.id);
        break;
      case 'move-activity':
        await moveActivity(el.dataset.day, el.dataset.id, Number(el.dataset.dir));
        break;
      case 'set-mode':
        await sendOps([{ type: 'day.update', payload: { dayId: S.dayId, transportMode: el.dataset.mode } }], { silent: true });
        break;
      case 'todo-toggle':
        break;
      case 'lug-scope':
        S.lugScope = el.dataset.scope === 'personal' ? 'personal' : 'shared';
        if (S.lugScope === 'personal') S.lugMember = S.user?.id || null;
        renderView(false);
        break;
      case 'lug-toggle': {
        const scope = el.dataset.scope === 'personal' ? 'personal' : 'shared';
        const list = scope === 'shared' ? S.room.luggage.shared : (S.room.luggage.personal[S.user?.id] || []);
        const item = list.find((i) => i.id === el.dataset.id);
        if (item) await sendOps([{ type: 'luggage.update', payload: { scope, itemId: el.dataset.id, done: !item.done } }], { silent: true });
        break;
      }
      case 'lug-member':
        S.lugScope = 'personal';
        S.lugMember = el.dataset.id;
        renderView(false);
        break;
      case 'lug-template':
        await applyLuggageTemplate(el.dataset.template);
        break;
      case 'lug-templates':
        M.openLuggageTemplates(S.lugScope);
        break;
      case 'lug-add':
        M.openLuggage(el.dataset.cat || '', S.lugScope);
        break;
      case 'lug-delete':
        await deleteLuggage(el.dataset.scope, el.dataset.id);
        break;
      case 'lug-clear':
        await clearLuggage();
        break;
      case 'add-expense':
        M.openExpense('', el.dataset.date || '');
        break;
      case 'edit-expense':
        M.openExpense(el.dataset.id);
        break;
      case 'delete-expense':
        await deleteExpense(el.dataset.id);
        break;
      case 'view-receipt': {
        const exp = S.room.expenses.find((x) => x.id === el.dataset.id);
        if (exp?.receipt) M.openReceipt(exp.receipt, exp.title);
        break;
      }
      case 'exp-filter':
        S.expFilter = el.dataset.filter || 'all';
        renderView(false);
        break;
      case 'copy-settlement':
        copySettlement();
        break;
      case 'doc-toggle':
        await sendOps([{ type: 'prep.doc.update', payload: { docId: el.dataset.id, done: !(S.room.prep.documents.find((d) => d.id === el.dataset.id)?.done) } }], { silent: true });
        break;
      case 'doc-delete':
        await sendOps([{ type: 'prep.doc.delete', payload: { docId: el.dataset.id } }], { silent: true });
        break;
      case 'reminder-toggle':
        await sendOps([{ type: 'prep.reminder.update', payload: { reminderId: el.dataset.id, done: !(S.room.prep.reminders.find((r) => r.id === el.dataset.id)?.done) } }], { silent: true });
        break;
      case 'reminder-delete':
        await sendOps([{ type: 'prep.reminder.delete', payload: { reminderId: el.dataset.id } }], { silent: true });
        break;
      case 'palette':
        S.paletteStyle = el.dataset.palette;
        renderView(false);
        break;
      case 'invite':
        M.openInvite();
        break;
      case 'copy-code':
        copyText(S.room.code, '邀请码已复制');
        break;
      case 'copy-link':
        copyText(`${location.origin}/?join=${S.room.code}`, '邀请链接已复制');
        break;
      case 'trip-settings':
        M.openTripSettings();
        break;
      case 'trip-menu':
        M.openTripMenu();
        break;
      case 'duplicate-trip':
        M.openDuplicateTrip();
        break;
      case 'archive-trip':
        await toggleArchive();
        break;
      case 'leave-trip':
        await doLeave();
        break;
      case 'delete-trip':
        await doDeleteTrip();
        break;
      case 'remove-member':
        await doRemoveMember(el.dataset.id);
        break;
      case 'transfer-owner':
        await doTransfer(el.dataset.id);
        break;
      case 'export-pdf':
        exportPDF();
        break;
      case 'export-csv':
        exportCSV();
        break;
      default:
        break;
    }
  } catch (err) {
    toast(err.message || '操作没有成功，请重试', 'error');
  }
}

/* ================================================================== */
/* Change 事件                                                        */
/* ================================================================== */

async function onChange(e) {
  const el = e.target.closest('[data-action="todo-toggle"]');
  if (!el) return;
  try {
    await sendOps([{ type: 'todo.toggle', payload: { dayId: el.dataset.day, todoId: el.dataset.id, done: el.checked } }], { silent: true });
  } catch (err) {
    toast(err.message, 'error');
    renderView(false);
  }
}

/* ================================================================== */
/* 键盘                                                                */
/* ================================================================== */

function onKey(e) {
  if (e.key === 'Escape' && S.modals.length) {
    e.preventDefault();
    closeModal();
  }
}

/* ================================================================== */
/* 表单                                                                */
/* ================================================================== */

async function onSubmit(e) {
  const form = e.target.closest('form[data-form]');
  if (!form) return;
  e.preventDefault();
  const type = form.dataset.form;
  try {
    switch (type) {
      case 'onboard': {
        const fd = new FormData(form);
        const name = String(fd.get('name') || '').trim();
        if (!name) { toast('先给自己起个昵称吧', 'warn'); return; }
        const color = String(fd.get('color') || '#5B8DEF');
        const intentDemo = e.submitter?.value === 'demo' || form.dataset.demo === '1';
        const joinCode = form.dataset.join || S.pendingJoin || '';
        setBusy(form, true, '正在进入…');
        try {
          await startSession(name, color);
          await loadRooms();
          closeAllModals();
          window.dispatchEvent(new CustomEvent('tm:session-ready', { detail: { demo: intentDemo, joinCode } }));
        } catch (err) {
          toast(err.message, 'error');
          setBusy(form, false);
        }
        break;
      }
      case 'profile': {
        const fd = new FormData(form);
        const name = String(fd.get('name') || '').trim();
        if (!name) { toast('昵称不能为空', 'warn'); return; }
        setBusy(form, true, '保存中…');
        await updateProfile(name, String(fd.get('color') || '#5B8DEF'));
        closeAllModals();
        toast('资料已更新');
        if (S.room) { await loadRoom(S.room.id); renderView(true); }
        else renderHome();
        break;
      }
      case 'create-trip': {
        const fd = new FormData(form);
        const destinationId = String(fd.get('destinationId') || '');
        const startDate = String(fd.get('startDate') || '');
        const days = Number(fd.get('days')) || 3;
        const customName = String(fd.get('customName') || '').trim();
        const routePreset = String(fd.get('routePreset') || '');
        if (!destinationId) { toast('选一个目的地吧', 'warn'); return; }
        if (destinationId === 'custom' && !customName) { toast('给自定义路线起个名字吧', 'warn'); return; }
        if (routePreset === 'yunnan' && days !== 7) { toast('云南环线初稿固定为 7 天，请把天数改成 7 天', 'warn'); return; }
        if (!startDate) { toast('选一下出发日期', 'warn'); return; }
        const latRaw = String(fd.get('customLat') || '').trim();
        const lngRaw = String(fd.get('customLng') || '').trim();
        const customDestination = destinationId === 'custom' ? {
          name: customName,
          region: String(fd.get('customRegion') || '自定义路线'),
          scene: String(fd.get('customScene') || 'mountain'),
          center: latRaw && lngRaw ? { lat: Number(latRaw), lng: Number(lngRaw) } : null
        } : null;
        setBusy(form, true, routePreset === 'yunnan' ? '正在生成云南环线…' : '正在生成攻略…');
        try {
          const res = await createRoom({
            destinationId, startDate, days,
            title: String(fd.get('title') || ''),
            travelers: Number(fd.get('travelers')) || 1,
            budget: Number(fd.get('budget')) || 0,
            vibe: String(fd.get('vibe') || '轻松漫游'),
            customDestination,
            routePreset,
            autoPlan: destinationId !== 'custom' && fd.get('autoPlan') === 'on'
          });
          closeAllModals();
          await loadRooms();
          await openRoom(res.roomId, 'overview');
          const hasPlan = (res.room?.days || []).some((d) => (d.activities || []).length > 0);
          toast(routePreset === 'yunnan' && hasPlan ? '云南环线初稿已生成，可以开始改了' : destinationId === 'custom' ? '旅程已创建，去每日行程添加第一站吧' : '旅程已创建，攻略初稿也准备好啦');
        } catch (err) {
          toast(err.message, 'error');
          setBusy(form, false);
        }
        break;
      }
      case 'join-trip': {
        const fd = new FormData(form);
        const code = String(fd.get('code') || '').trim().toUpperCase();
        if (code.length < 4) { toast('邀请码好像不完整', 'warn'); return; }
        setBusy(form, true, '正在加入…');
        try {
          const room = await joinByCode(code);
          await loadRooms();
          closeAllModals();
          S.pendingJoin = '';
          if (location.search) history.replaceState(null, '', location.pathname);
          await openRoom(room.id, 'overview');
          toast('已加入旅程，一起规划吧');
        } catch (err) {
          toast(err.message, 'error');
          setBusy(form, false);
        }
        break;
      }
      case 'trip-settings': {
        const fd = new FormData(form);
        setBusy(form, true, '保存中…');
        await sendOps([{
          type: 'meta.update',
          payload: {
            title: fd.get('title'), destination: fd.get('destination'),
            startDate: fd.get('startDate'), endDate: fd.get('endDate'),
            budget: fd.get('budget'), travelers: fd.get('travelers'),
            vibe: fd.get('vibe'), meetPoint: fd.get('meetPoint'),
            emergency: fd.get('emergency'), notes: fd.get('notes')
          }
        }], { silent: true });
        closeAllModals();
        toast('旅程信息已保存');
        break;
      }
      case 'duplicate-trip': {
        const fd = new FormData(form);
        setBusy(form, true, '正在复刻…');
        const res = await duplicateRoom(S.room.id, { title: fd.get('title'), startDate: fd.get('startDate') });
        await loadRooms();
        closeAllModals();
        await openRoom(res.roomId, 'overview');
        toast('已经复制成一趟新旅程');
        break;
      }
      case 'day-settings': {
        const fd = new FormData(form);
        const dayId = String(fd.get('dayId'));
        const warnings = String(fd.get('warnings') || '').split('\n').map((s) => s.trim()).filter(Boolean);
        setBusy(form, true, '保存中…');
        await sendOps([{
          type: 'day.update',
          payload: {
            dayId, date: fd.get('date'), title: fd.get('title'),
            theme: fd.get('theme'), notes: fd.get('notes'),
            transportMode: fd.get('transportMode'), warnings
          }
        }], { silent: true });
        closeAllModals();
        toast('当天安排已保存');
        break;
      }
      case 'activity': {
        const fd = new FormData(form);
        const dayId = String(fd.get('dayId'));
        const activityId = String(fd.get('activityId') || '');
        const title = String(fd.get('title') || '').trim();
        if (!title) { toast('给这个点位起个名字', 'warn'); return; }
        const latRaw = String(fd.get('lat') || '').trim();
        const lngRaw = String(fd.get('lng') || '').trim();
        if (!latRaw || !lngRaw) { toast('请先搜索高德 POI 或在地图上选点，点位必须绑定高德坐标', 'warn'); return; }
        const payload = {
          title,
          type: String(fd.get('type') || '景点'),
          time: String(fd.get('time') || '09:00'),
          duration: Number(fd.get('duration')) || 90,
          cost: Number(fd.get('cost')) || 0,
          ticket: Number(fd.get('ticket')) || 0,
          address: String(fd.get('address') || ''),
          reservation: String(fd.get('reservation') || ''),
          closed: String(fd.get('closed') || ''),
          note: String(fd.get('note') || ''),
          warn: String(fd.get('warn') || ''),
          lat: Number(latRaw),
          lng: Number(lngRaw),
          coordinateSystem: 'GCJ-02',
          amapPoiId: String(fd.get('amapPoiId') || ''),
          city: String(fd.get('city') || ''),
          adcode: String(fd.get('adcode') || ''),
          poiType: String(fd.get('poiType') || ''),
          photo: String(fd.get('photo') || ''),
          photoPalette: String(fd.get('photoPalette') || '').split(',').filter(Boolean)
        };
        setBusy(form, true, '保存中…');
        if (activityId) await sendOps([{ type: 'activity.update', payload: { dayId, activityId, fields: payload } }], { silent: true });
        else await sendOps([{ type: 'activity.add', payload: { dayId, activity: payload } }], { silent: true });
        S.dayId = dayId;
        closeAllModals();
        if (S.tab !== 'itinerary') switchTab('itinerary');
        else renderView(true);
        toast(activityId ? '点位已更新，高德路线已重新计算' : '已加入当天行程');
        break;
      }
      case 'checkin': {
        const fd = new FormData(form);
        const checkinId = String(fd.get('checkinId') || '');
        const title = String(fd.get('title') || '').trim();
        if (!title) { toast('填写打卡点名称', 'warn'); return; }
        const latRaw = String(fd.get('lat') || '').trim();
        const lngRaw = String(fd.get('lng') || '').trim();
        const payload = {
          title,
          lat: latRaw ? Number(latRaw) : null,
          lng: lngRaw ? Number(lngRaw) : null,
          amapPoiId: String(fd.get('amapPoiId') || ''),
          city: String(fd.get('city') || ''),
          adcode: String(fd.get('adcode') || ''),
          address: String(fd.get('address') || ''),
          note: String(fd.get('note') || ''),
          photo: String(fd.get('photo') || ''),
          done: fd.get('done') === 'on'
        };
        setBusy(form, true, '保存中…');
        if (checkinId) await sendOps([{ type: 'checkin.update', payload: { checkinId, fields: payload } }], { silent: true });
        else await sendOps([{ type: 'checkin.add', payload }], { silent: true });
        S.mediaTab = 'checkins';
        closeAllModals();
        if (S.tab !== 'media') switchTab('media');
        else renderView(true);
        toast(checkinId ? '打卡点已更新' : '打卡点已创建');
        break;
      }
      case 'photo-comment': {
        const fd = new FormData(form);
        const content = String(fd.get('content') || '').trim();
        if (!content) return;
        const library = String(fd.get('library') || 'results');
        const photoId = String(fd.get('photoId') || '');
        await sendOps([{ type: 'photo.comment.add', payload: { library, photoId, content } }], { silent: true });
        M.openPhotoDetail(library, photoId);
        break;
      }
      case 'expense': {
        const fd = new FormData(form);
        const expenseId = String(fd.get('expenseId') || '');
        const splitType = String(fd.get('splitType') || 'equal');
        let participants = fd.getAll('participants').map(String).filter(Boolean);
        const payerId = String(fd.get('payerId') || S.user?.id);
        if (splitType === 'personal') participants = [payerId];
        if (!participants.length && splitType !== 'personal') participants = S.room.members.map((m) => m.id);
        const amount = Number(fd.get('amount'));
        if (!amount || amount <= 0) { toast('金额要大于 0', 'warn'); return; }
        const shares = {};
        if (splitType === 'custom') {
          for (const id of participants) {
            const v = Number(fd.get('share-' + id));
            if (v > 0) shares[id] = Math.round(v * 100) / 100;
          }
        }
        const payload = {
          title: String(fd.get('title') || '一笔旅费'),
          amount, category: String(fd.get('category') || 'other'),
          payerId, participantIds: participants, splitType,
          date: String(fd.get('date') || S.room.startDate),
          note: String(fd.get('note') || ''),
          receipt: String(fd.get('receipt') || ''),
          shares
        };
        setBusy(form, true, '保存中…');
        if (expenseId) await sendOps([{ type: 'expense.update', payload: { expenseId, fields: payload } }], { silent: true });
        else await sendOps([{ type: 'expense.add', payload: { expense: payload } }], { silent: true });
        closeAllModals();
        toast(expenseId ? '账单已更新，结算已重算' : '已记入账单，AA 结算已更新');
        break;
      }
      case 'lug-add': {
        const fd = new FormData(form);
        const name = String(fd.get('name') || '').trim();
        if (!name) { toast('先写物品名字', 'warn'); return; }
        setBusy(form, true, '添加中…');
        await sendOps([{
          type: 'luggage.add',
          payload: {
            scope: String(fd.get('scope') || 'shared') === 'personal' ? 'personal' : 'shared',
            name, category: String(fd.get('category') || '其他'),
            qty: Number(fd.get('qty')) || 1, note: String(fd.get('note') || '')
          }
        }], { silent: true });
        closeAllModals();
        toast('已加入行李清单');
        break;
      }
      case 'lug-inline': {
        const fd = new FormData(form);
        const name = String(fd.get('name') || '').trim();
        if (!name) return;
        await sendOps([{
          type: 'luggage.add',
          payload: { scope: fd.get('scope'), name, category: fd.get('category'), qty: 1 }
        }], { silent: true });
        break;
      }
      case 'todo-add': {
        const fd = new FormData(form);
        const text = String(fd.get('text') || '').trim();
        if (!text) return;
        await sendOps([{ type: 'todo.add', payload: { dayId: fd.get('dayId'), text } }], { silent: true });
        break;
      }
      case 'doc-add': {
        const fd = new FormData(form);
        const name = String(fd.get('name') || '').trim();
        if (!name) return;
        await sendOps([{ type: 'prep.doc.add', payload: { name } }], { silent: true });
        break;
      }
      case 'reminder-add': {
        const fd = new FormData(form);
        const title = String(fd.get('title') || '').trim();
        if (!title) return;
        await sendOps([{ type: 'prep.reminder.add', payload: { title, date: fd.get('date') } }], { silent: true });
        break;
      }
      default:
        break;
    }
  } catch (err) {
    toast(err.message || '保存失败，请重试', 'error');
    setBusy(form, false);
  }
}

function setBusy(form, busy, label = '保存中…') {
  const btn = form.querySelector('button[type="submit"]');
  if (!btn) return;
  if (busy) {
    btn.dataset.oldHtml = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = `<span class="spin"></span>${label}`;
  } else {
    btn.disabled = false;
    if (btn.dataset.oldHtml) btn.innerHTML = btn.dataset.oldHtml;
  }
}

/* ================================================================== */
/* 旅程操作                                                            */
/* ================================================================== */

async function joinDemoAndOpen() {
  try {
    const id = await joinDemo();
    await loadRooms();
    await openRoom(id, 'overview');
    toast('已进入示例旅程，所有内容都可以直接改');
  } catch (err) { toast(err.message, 'error'); }
}

async function openTripMenuFor(id) {
  try {
    if (!S.room || S.room.id !== id) await loadRoom(id);
    M.openTripMenu();
  } catch (err) { toast(err.message, 'error'); }
}

async function addDay() {
  if (!S.room) return;
  const last = S.room.days[S.room.days.length - 1];
  const date = last ? addDays(last.date, 1) : S.room.startDate;
  await sendOps([{ type: 'day.add', payload: { date } }], { silent: true });
  S.dayId = S.room.days[S.room.days.length - 1]?.id || S.dayId;
  if (S.tab !== 'itinerary') switchTab('itinerary');
  else renderView(false);
  toast('已加一天，继续安排吧');
}

async function deleteDay() {
  if (!S.room) return;
  if (S.room.days.length <= 1) { toast('至少保留一天行程', 'warn'); return; }
  const day = currentDay();
  if (!day) return;
  closeAllModals();
  const ok = await showConfirm({ title: '删除这一天？', text: `「${day.title || fmtDate(day.date)}」里的点位和待办都会一起删除，无法恢复。`, confirm: '删除这一天', danger: true, icon: 'trash' });
  if (!ok) return;
  const idx = S.room.days.findIndex((d) => d.id === day.id);
  await sendOps([{ type: 'day.delete', payload: { dayId: day.id } }], { silent: true });
  S.dayId = S.room.days[Math.max(0, idx - 1)]?.id || S.room.days[0]?.id || null;
  renderView(false);
  toast('已删除这一天');
}

async function deleteActivity(dayId, activityId) {
  const day = S.room.days.find((d) => d.id === dayId);
  const act = day?.activities.find((a) => a.id === activityId);
  if (!act) return;
  closeAllModals();
  const ok = await showConfirm({ title: '删除这个点位？', text: `「${act.title}」会从当天行程和路线中移除。`, confirm: '删除', danger: true, icon: 'trash' });
  if (!ok) return;
  await sendOps([{ type: 'activity.delete', payload: { dayId, activityId } }], { silent: true });
  toast('点位已删除，路线已重新计算');
}

async function moveActivity(dayId, activityId, dir) {
  const day = S.room.days.find((d) => d.id === dayId);
  if (!day) return;
  const idx = day.activities.findIndex((a) => a.id === activityId);
  const to = idx + dir;
  if (idx < 0 || to < 0 || to >= day.activities.length) { toast('已经到最前/最后了', 'warn'); return; }
  const ids = day.activities.map((a) => a.id);
  ids.splice(to, 0, ids.splice(idx, 1)[0]);
  closeAllModals();
  await sendOps([{ type: 'activity.reorder', payload: { dayId, ids } }], { silent: true });
  S.dayId = dayId;
  toast('顺序已调整');
}

async function calibratePoints() {
  if (!S.room) return;
  const items = [];
  for (const day of S.room.days) {
    for (const act of day.activities || []) {
      if (act.lat != null && act.coordinateSystem !== 'GCJ-02') items.push({ day, act });
    }
  }
  if (!items.length) { toast('所有点位都已绑定高德坐标'); return; }
  const ok = await showConfirm({
    title: '用高德 POI 校准点位？',
    text: '将逐个用点位名称搜索高德真实 POI，并更新坐标、地址和 POI 信息。找不到同名 POI 的点位会保留原坐标。',
    confirm: '开始校准', icon: 'navigation'
  });
  if (!ok) return;
  toast('正在逐个搜索高德 POI，请稍候…', 'info');
  const ops = [];
  for (const item of items.slice(0, 20)) {
    try {
      const results = await amapSearchPOI(item.act.title, item.act.city || S.room.destination);
      if (!results.length) continue;
      const r = results[0];
      ops.push({
        type: 'activity.update',
        payload: {
          dayId: item.day.id,
          activityId: item.act.id,
          fields: {
            lat: r.lat, lng: r.lng, coordinateSystem: 'GCJ-02', amapPoiId: r.id,
            city: r.city, adcode: r.adcode, poiType: r.type,
            address: item.act.address || r.address
          }
        }
      });
    } catch (_) { break; }
  }
  if (!ops.length) { toast('高德没有匹配到这些旧点位，请手动搜索校准', 'warn'); return; }
  await sendOps(ops, { silent: true });
  toast('已用高德校准 ' + ops.length + ' 个点位');
}

async function applyLuggageTemplate(key) {
  const tpl = LUGGAGE_TEMPLATES[key];
  if (!tpl) return;
  const scope = S.lugScope;
  const items = scope === 'shared' ? tpl.shared : tpl.personal;
  const catOverrides = items;
  await sendOps([{ type: 'luggage.addMany', payload: { scope, items: catOverrides } }], { silent: true });
  closeAllModals();
  toast(`已用「${tpl.name}」模板补充清单`);
}

async function deleteLuggage(scope, itemId) {
  await sendOps([{ type: 'luggage.delete', payload: { scope, itemId } }], { silent: true });
}

async function clearLuggage() {
  const scope = S.lugScope;
  const label = scope === 'shared' ? '全队公共物资' : '我的个人行李';
  closeAllModals();
  const ok = await showConfirm({ title: `清空${label}？`, text: '清单里的所有物品都会删除，此操作无法恢复。', confirm: '清空清单', danger: true, icon: 'trash' });
  if (!ok) return;
  await sendOps([{ type: 'luggage.clear', payload: { scope } }], { silent: true });
  toast('清单已清空');
}

async function deleteExpense(id) {
  closeAllModals();
  const exp = S.room.expenses.find((e) => e.id === id);
  if (!exp) return;
  const ok = await showConfirm({ title: '删除这笔账？', text: `「${exp.title}」${money(exp.amount)} 会从账单和结算中移除。`, confirm: '删除', danger: true, icon: 'trash' });
  if (!ok) return;
  try {
    await sendOps([{ type: 'expense.delete', payload: { expenseId: id } }], { silent: true });
    toast('账单已删除，结算已更新');
  } catch (err) { toast(err.message, 'error'); }
}

function copySettlement() {
  const settle = settlementOf(S.room);
  const lines = [`【${S.room.title} · AA 结算】`, `公共花费 ${money(expenseStats(S.room).shared)}，人均 ${money(expenseStats(S.room).perCapita)}`, ''];
  if (!settle.transfers.length) lines.push('账目已两清，无需转账。');
  else {
    lines.push('最终转账：');
    for (const t of settle.transfers) {
      lines.push(`${memberOf(S.room, t.from).name} → ${memberOf(S.room, t.to).name}：${money(t.amount)}`);
    }
  }
  lines.push('', '—— 由同行 TripMates 自动计算');
  copyText(lines.join('\n'), '结算文案已复制');
}

async function toggleArchive() {
  closeAllModals();
  const room = S.room;
  if (!room) return;
  if (!isOwner(room)) { toast('只有房主可以归档', 'warn'); return; }
  if (room.isDemo) { toast('示例旅程不能归档', 'warn'); return; }
  const next = !room.archived;
  const ok = await showConfirm({
    title: next ? '归档这趟旅程？' : '恢复这趟旅程？',
    text: next ? '归档后内容会保留，可以随时从归档列表恢复。' : '恢复后，这趟旅程会重新出现在我的旅程里。',
    confirm: next ? '归档' : '恢复', icon: 'archive'
  });
  if (!ok) return;
  await archiveRoom(room.id, next);
  await loadRoom(room.id);
  if (next) { await goHome(); toast('旅程已归档，可在归档列表随时找回'); }
  else { renderTripShell(); toast('旅程已恢复'); }
}

async function doLeave() {
  closeAllModals();
  if (!S.room) return;
  const ok = await showConfirm({ title: '退出这个旅程？', text: '退出后你会从成员列表移除，个人行李清单也会删除。需要重新拿到邀请码才能再加入。', confirm: '退出旅程', danger: true, icon: 'log-out' });
  if (!ok) return;
  await leaveRoom(S.room.id);
  toast('已退出旅程');
  await goHome();
}

async function doDeleteTrip() {
  closeAllModals();
  if (!S.room) return;
  const ok = await showConfirm({ title: '永久删除这趟旅程？', text: `「${S.room.title}」的行程、账单和行李都会被删除，所有人都将无法访问，此操作不可恢复。`, confirm: '永久删除', danger: true, icon: 'trash' });
  if (!ok) return;
  await deleteRoom(S.room.id);
  toast('旅程已删除');
  await goHome();
}

async function doRemoveMember(memberId) {
  closeAllModals();
  const m = S.room.members.find((x) => x.id === memberId);
  if (!m) return;
  const ok = await showConfirm({ title: `移除 ${m.name}？`, text: '该成员将无法继续访问这趟旅程，其个人行李清单也会一并删除。', confirm: '移除成员', danger: true, icon: 'user-plus' });
  if (!ok) return;
  await removeMember(S.room.id, memberId);
  await loadRoom(S.room.id);
  renderTripShell();
  toast('成员已移除');
}

async function doTransfer(memberId) {
  closeAllModals();
  const m = S.room.members.find((x) => x.id === memberId);
  if (!m) return;
  const ok = await showConfirm({ title: `把房主转让给 ${m.name}？`, text: '转让后你将变为普通成员，对方可以管理成员、归档和删除旅程。', confirm: '确认转让', icon: 'crown' });
  if (!ok) return;
  await transferOwner(S.room.id, memberId);
  await loadRoom(S.room.id);
  renderTripShell();
  toast('房主已转让');
}

/* ================================================================== */
/* 启动                                                                */
/* ================================================================== */

boot().catch((err) => {
  console.error(err);
  document.getElementById('app').innerHTML = `<div class="boot-screen"><p class="boot-title">同行</p><p class="boot-sub">页面加载遇到问题，请刷新试试。</p><button class="btn btn-primary" onclick="location.reload()">刷新</button></div>`;
});
