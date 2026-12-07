/* ============================================================
   同行 TripMates — 弹窗
   ============================================================ */
import {
  S, DESTINATIONS, esc, ic, money, pct, fmtDate, weekday, dateRange, tripDays, addDays, todayStr,
  avatar, memberOf, isOwner, getDestination, sceneSvg, sceneForDestination, toast, openModal, closeModal, timeAgo,
  modalShell, showConfirm, copyText, TYPE_META, EXPENSE_CATS, LUGGAGE_TEMPLATES, CATEGORIES,
  expenseShares, expenseStats, settlementOf, diffDays, safeColor, AVATAR_COLORS, api, imageUrl, compressImageFile, extractPalette, uploadRoomImage
} from './core.js';
import {
  sendOps, createRoom, joinByCode, joinDemo, duplicateRoom, archiveRoom, leaveRoom,
  removeMember, transferOwner, deleteRoom, updateProfile, startSession, loadRooms
} from './actions.js';
import { TripMap, amapSearchPOI, resolveMode } from './map.js';

const field = (label, html, hint = '') => `<div class="field"><label>${label}</label>${html}${hint ? `<span class="hint">${hint}</span>` : ''}</div>`;

/* ================================================================== */
/* 首次进入 / 个人资料                                                 */
/* ================================================================== */

export function openOnboarding({ demo = false, joinCode = '' } = {}) {
  const guestName = '旅行者' + String(Math.floor(10 + Math.random() * 89));
  const colors = AVATAR_COLORS.map((c) => `<button type="button" class="color-swatch" data-color-option="${c}" style="background:${c}" aria-label="选择颜色">${ic('check')}</button>`).join('');
  const body = `
    <form data-form="onboard" data-demo="${demo ? '1' : '0'}" data-join="${esc(joinCode)}">
      <div class="modal-hero">${sceneSvg('lake', 2)}<div class="modal-hero-label">下一站，和喜欢的人一起</div></div>
      <div class="field"><label>你的昵称 <span class="req">*</span></label><input class="input" name="name" maxlength="20" value="${esc(guestName)}" placeholder="旅伴会看到这个名字" autocomplete="nickname" required></div>
      <div class="field"><label>选一个旅行头像色</label><div class="avatar-picker" data-color-picker>${colors}</div><input type="hidden" name="color" value="${AVATAR_COLORS[0]}"></div>
      <p class="modal-note" style="margin:6px 0 0">无需注册和密码。昵称只作为旅伴显示名；换设备时用邀请码重新加入即可。</p>
      ${joinCode ? `<div class="chip green" style="margin-top:12px">${ic('link')}已有邀请码 ${esc(joinCode)}，登录后自动加入</div>` : ''}
      <div style="display:flex;gap:9px;margin-top:20px">
        <button type="submit" class="btn btn-primary btn-block">${ic('arrow-right')}开始我的旅程</button>
        <button type="submit" name="intent" value="demo" class="btn btn-ghost">${ic('compass')}先看示例</button>
      </div>
    </form>`;
  const el = openModal(modalShell({ title: '欢迎来到同行', subtitle: '多人协作旅行规划，从一个昵称开始。', body, size: 'narrow' }));
  attachColorPicker(el);
}

function attachColorPicker(el) {
  const hidden = el.querySelector('input[name="color"]');
  el.querySelectorAll('[data-color-option]').forEach((btn) => {
    btn.addEventListener('click', () => {
      el.querySelectorAll('[data-color-option]').forEach((b) => b.classList.remove('selected'));
      btn.classList.add('selected');
      if (hidden) hidden.value = btn.dataset.colorOption;
    });
  });
}

export function openProfile() {
  const colors = AVATAR_COLORS.map((c) => `<button type="button" class="color-swatch ${S.user?.color === c ? 'selected' : ''}" data-color-option="${c}" style="background:${c}">${ic('check')}</button>`).join('');
  const body = `<form data-form="profile">
    <div class="field"><label>昵称</label><input class="input" name="name" value="${esc(S.user?.name || '')}" maxlength="20" required></div>
    <div class="field"><label>头像颜色</label><div class="avatar-picker">${colors}</div><input type="hidden" name="color" value="${esc(S.user?.color || AVATAR_COLORS[0])}"></div>
    <p class="modal-note">修改后，所有旅程里的旅伴都会看到你的新昵称和颜色。</p>
    <div style="display:flex;justify-content:flex-end;gap:9px;margin-top:20px"><button type="button" class="btn btn-ghost" data-close>取消</button><button type="submit" class="btn btn-primary">保存资料</button></div>
  </form>`;
  const el = openModal(modalShell({ title: '个人资料', subtitle: '旅途中的你，叫什么名字？', body, size: 'narrow' }));
  attachColorPicker(el);
}

export function openAccountMenu() {
  const body = `<div style="display:flex;align-items:center;gap:12px;padding:4px 0 16px;border-bottom:1px solid var(--line);margin-bottom:10px">
    ${avatar(S.user, 'lg')}<div><b style="font-size:15px">${esc(S.user?.name || '旅伴')}</b><div class="tiny muted">${S.rooms.filter((r) => r.joined).length} 趟旅程 · 点击昵称可修改</div></div>
  </div>
  <button class="menu-item" data-action="edit-profile">${ic('edit')}修改昵称与头像色</button>
  <button class="menu-item" data-action="account-archived">${ic('archive')}查看归档旅程</button>
  <button class="menu-item" data-action="account-home">${ic('home')}回到我的旅程</button>
  <div class="menu-sep"></div>
  <button class="menu-item danger" data-action="logout">${ic('log-out')}退出当前身份</button>`;
  openModal(modalShell({ title: '我的账户', subtitle: '这是只属于你的旅伴身份。', body, size: 'narrow' }));
}

/* ================================================================== */
/* 创建旅程                                                            */
/* ================================================================== */

let createDestId = 'dali';

export function openCreateTrip(prefillDest = '') {
  createDestId = prefillDest && getDestination(prefillDest) ? prefillDest : (DESTINATIONS[0]?.id || 'dali');
  const dest = getDestination(createDestId) || DESTINATIONS[0] || { name: '大理', scene: 'lake', budgetPerDay: 450, sceneName: '湖光山色' };
  const defaultDays = 4;
  const defaultTravelers = 4;
  const defaultBudget = Math.round((dest.budgetPerDay || 450) * defaultDays * defaultTravelers / 100) * 100;
  const start = addDays(todayStr(), 14);
  const sceneOptions = {
    plateau: '高原雪山', mountain: '山野远行', lake: '湖光水色', ancient: '古城慢游',
    city: '城市漫步', sea: '海岸吹风', desert: '大漠公路', forest: '森林秘境',
    snow: '雪山冰川', grassland: '草原牧场'
  };
  const body = `
  <form data-form="create-trip">
    <div class="modal-hero" id="create-hero">${sceneSvg(dest.scene, dest.id?.length || 1)}<div class="modal-hero-label" id="create-hero-label">${esc(dest.name)} · ${esc(dest.sceneName || '一起去旅行')}</div></div>
    <div class="field"><label>选一个目的地 <span class="req">*</span></label>
      <div class="dest-grid" id="dest-grid">
        <button type="button" class="dest-option custom-dest-option" data-custom-dest><span class="do-dot" style="background:#8b9a92"></span><b>自定义路线</b><span>多城 / 小众目的地</span></button>
        ${DESTINATIONS.map((d) => `<button type="button" class="dest-option ${d.id === createDestId ? 'selected' : ''}" data-dest-option="${esc(d.id)}"><span class="do-dot" style="background:${safeColor(sceneColor(d.scene))}"></span><b>${esc(d.name)}</b><span>${esc(d.region)}</span></button>`).join('')}
      </div>
      <input type="hidden" name="destinationId" value="${esc(createDestId)}">
      <input type="hidden" name="routePreset" value="">
      <div class="route-quick"><button type="button" class="route-quick-btn" data-yunnan-preset><span class="rq-emoji">🏔️</span><span class="rq-copy"><b>去云南玩好几个地方？</b><small>一键填入昆明 · 大理 · 丽江 · 香格里拉 7 天环线</small></span>${ic('arrow-right')}</button></div>
    </div>
    <div class="custom-dest-panel hidden" id="custom-dest-panel">
      <div class="form-row">
        <div class="field"><label>路线名称 <span class="req">*</span></label><input class="input" name="customName" id="custom-name" maxlength="40" placeholder="例如：云南多城环线"></div>
        <div class="field"><label>途经区域</label><input class="input" name="customRegion" id="custom-region" maxlength="40" placeholder="例如：昆明 · 大理 · 丽江"></div>
      </div>
      <div class="form-row">
        <div class="field"><label>主要风景</label><select class="select" name="customScene" id="custom-scene">${Object.entries(sceneOptions).map(([k, v]) => `<option value="${k}" ${k === 'plateau' ? 'selected' : ''}>${v}</option>`).join('')}</select><span class="hint">会影响封面插画、穿搭色板与氛围。</span></div>
        <div class="field"><label>地图中心（可选）</label><button type="button" class="btn btn-ghost btn-block" id="custom-center-pick">${ic('pin')}在地图上选中心</button><input type="hidden" name="customLat" id="custom-lat"><input type="hidden" name="customLng" id="custom-lng"><span class="hint" id="custom-center-text">未选：默认按路线名称自动定位</span></div>
      </div>
      <div class="custom-dest-note">${ic('info')}自定义路线不限制城市。创建后到「每日行程」搜索地点，或在地图上直接点选，就能把昆明、丽江、香格里拉任意串起来。</div>
    </div>
    <div class="field"><label>旅程名字</label><input class="input" name="title" id="create-title" maxlength="80" placeholder="${esc(`去${dest.name}，吹吹风`)}"><span class="hint">不填的话，同行会帮你起一个。</span></div>
    <div class="form-row-3">
      <div class="field"><label>出发日期</label><input class="input" type="date" name="startDate" value="${start}" min="${todayStr()}" required></div>
      <div class="field"><label>玩几天</label><input class="input" type="number" name="days" id="create-days" value="${defaultDays}" min="1" max="30" required></div>
      <div class="field"><label>几个人</label><input class="input" type="number" name="travelers" id="create-travelers" value="${defaultTravelers}" min="1" max="30" required></div>
    </div>
    <div class="form-row">
      <div class="field"><label>总预算（元）</label><input class="input" type="number" name="budget" id="create-budget" value="${defaultBudget}" min="0" step="100"></div>
      <div class="field"><label>旅行风格</label><select class="select" name="vibe"><option>轻松漫游</option><option>特种兵打卡</option><option>美食优先</option><option>亲子家庭</option><option>拍照出片</option><option>户外徒步</option></select></div>
    </div>
    <label class="checkline" id="auto-plan-label" style="margin:4px 0 2px"><input type="checkbox" name="autoPlan" id="auto-plan" checked> 让同行生成完整攻略初稿（推荐）</label>
    <p class="modal-note" style="margin:7px 0 0" id="auto-plan-note">会同时生成每日点位、路线初稿、公共行李清单、证件清单和预算。创建后可以随意改。</p>
    <div class="modal-foot" style="margin:20px -22px -20px;padding-left:22px;padding-right:22px">
      <button type="button" class="btn btn-ghost" data-close>取消</button>
      <button type="submit" class="btn btn-primary">${ic('sparkles')}一键生成旅程</button>
    </div>
  </form>`;
  const el = openModal(modalShell({ title: '新建一趟旅程', subtitle: '零基础也能一键生成完整方案。', body, size: 'wide' }));
  const hidden = el.querySelector('input[name="destinationId"]');
  const routePreset = el.querySelector('input[name="routePreset"]');
  const panel = el.querySelector('#custom-dest-panel');
  const customName = el.querySelector('#custom-name');
  const customRegion = el.querySelector('#custom-region');
  const customScene = el.querySelector('#custom-scene');
  const autoPlan = el.querySelector('#auto-plan');
  const autoPlanLabel = el.querySelector('#auto-plan-label');
  const autoPlanNote = el.querySelector('#auto-plan-note');
  const titleInput = el.querySelector('#create-title');
  const centerText = el.querySelector('#custom-center-text');
  const dayInput = el.querySelector('#create-days');
  let customMode = false;
  let customCenter = null;

  const heroFor = (name, scene) => {
    el.querySelector('#create-hero').innerHTML = sceneSvg(scene || 'mountain', String(name || '').length + 2) +
      '<div class="modal-hero-label">' + esc(name || '自定义路线') + ' · ' + esc(sceneOptions[scene] || '自定义路线') + '</div>';
  };
  const updateAutoNote = () => {
    if (!customMode) {
      autoPlanNote.textContent = '会同时生成每日点位、路线初稿、公共行李清单、证件清单和预算。创建后可以随意改。';
      return;
    }
    if (routePreset.value === 'yunnan' && Number(dayInput.value) !== 7) {
      autoPlanNote.textContent = '云南环线初稿需要 7 天；当前天数不会自动生成多城点位，但创建后仍可手动添加。';
    } else if (routePreset.value === 'yunnan') {
      autoPlanNote.textContent = '已准备 7 天昆明—大理—丽江—香格里拉初稿，创建后仍可自由增删点位。';
    } else {
      autoPlanNote.textContent = '自定义路线会创建空白天数，不限制城市。创建后到「每日行程」搜索或地图点选任意地点即可。';
    }
  };
  const updateCustomHero = () => {
    heroFor(customName.value.trim() || '自定义路线', customScene.value);
    titleInput.placeholder = `去${customName.value.trim() || '这里'}，慢慢走`;
  };
  const setCustomMode = (on, { keepRoute = false } = {}) => {
    customMode = on;
    hidden.value = on ? 'custom' : createDestId;
    panel.classList.toggle('hidden', !on);
    customName.required = on;
    autoPlan.disabled = on;
    autoPlanLabel.classList.toggle('disabled', on);
    if (on) autoPlan.checked = false;
    else autoPlan.checked = true;
    if (!keepRoute && !on) routePreset.value = '';
    el.querySelectorAll('[data-dest-option]').forEach((b) => b.classList.toggle('selected', !on && b.dataset.destOption === createDestId));
    el.querySelector('[data-custom-dest]').classList.toggle('selected', on);
    if (on) {
      updateCustomHero();
      panel.scrollIntoView({ block: 'nearest' });
    }
    updateAutoNote();
    recalcCreateBudget(el);
  };
  const selectPreset = (d) => {
    createDestId = d.id;
    hidden.value = d.id;
    customMode = false;
    routePreset.value = '';
    panel.classList.add('hidden');
    customName.required = false;
    autoPlan.disabled = false;
    autoPlan.checked = true;
    autoPlanLabel.classList.remove('disabled');
    el.querySelectorAll('[data-dest-option]').forEach((b) => b.classList.toggle('selected', b.dataset.destOption === d.id));
    el.querySelector('[data-custom-dest]').classList.remove('selected');
    el.querySelector('#create-hero').innerHTML = sceneSvg(d.scene, d.id.length) + '<div class="modal-hero-label">' + esc(d.name) + ' · ' + esc(d.sceneName || '') + '</div>';
    titleInput.placeholder = `去${d.name}，吹吹风`;
    updateAutoNote();
    recalcCreateBudget(el);
  };

  el.querySelectorAll('[data-dest-option]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const d = getDestination(btn.dataset.destOption);
      if (d) selectPreset(d);
    });
  });
  el.querySelector('[data-custom-dest]').addEventListener('click', () => {
    routePreset.value = '';
    setCustomMode(true);
  });
  el.querySelector('[data-yunnan-preset]').addEventListener('click', () => {
    setCustomMode(true, { keepRoute: true });
    routePreset.value = 'yunnan';
    customName.value = '云南环线';
    customRegion.value = '昆明 · 大理 · 丽江 · 香格里拉';
    customScene.value = 'plateau';
    customCenter = { lat: 25.35, lng: 100.5 };
    el.querySelector('#custom-lat').value = '25.35';
    el.querySelector('#custom-lng').value = '100.5';
    centerText.textContent = '已定位：云南中部（25.3500, 100.5000）';
    dayInput.value = '7';
    titleInput.value = '云南环线 · 昆明大理丽江香格里拉';
    updateCustomHero();
    updateAutoNote();
    recalcCreateBudget(el);
  });
  el.querySelector('#custom-center-pick').addEventListener('click', () => {
    openMapPicker(customCenter || { lat: 25.35, lng: 100.5 }, (lat, lng) => {
      customCenter = { lat, lng };
      el.querySelector('#custom-lat').value = lat.toFixed(6);
      el.querySelector('#custom-lng').value = lng.toFixed(6);
      centerText.textContent = `已定位：${lat.toFixed(4)}, ${lng.toFixed(4)}`;
    });
  });
  customName.addEventListener('input', updateCustomHero);
  customScene.addEventListener('change', updateCustomHero);
  dayInput.addEventListener('input', () => {
    recalcCreateBudget(el);
    updateAutoNote();
  });
  el.querySelector('#create-travelers').addEventListener('input', () => recalcCreateBudget(el));
}
function sceneColor(scene) {
  const map = { lake: '#7da3a0', mountain: '#7c8f9a', ancient: '#9c7c6e', city: '#7a879d', sea: '#5ca3ad', desert: '#c08a5b', forest: '#6e9278', snow: '#8ca2b2', grassland: '#7c9e76', plateau: '#6f8792' };
  return map[scene] || '#7da3a0';
}

function recalcCreateBudget(el) {
  const days = Number(el.querySelector('#create-days')?.value) || 1;
  const travelers = Number(el.querySelector('#create-travelers')?.value) || 1;
  const custom = el.querySelector('input[name="destinationId"]')?.value === 'custom';
  const d = custom ? { budgetPerDay: 520 } : getDestination(createDestId);
  if (!d) return;
  const input = el.querySelector('#create-budget');
  if (input) input.value = Math.round((d.budgetPerDay || 450) * days * travelers / 100) * 100;
}

/* ================================================================== */
/* 加入旅程                                                            */
/* ================================================================== */

export function openJoinTrip(code = '') {
  const body = `<form data-form="join-trip">
    <div class="field"><label>6 位邀请码</label><input class="input" name="code" maxlength="6" value="${esc(code)}" placeholder="例如 DALI66" style="font-size:24px;letter-spacing:.22em;text-align:center;font-family:monospace;font-weight:700;text-transform:uppercase" autocomplete="off" required></div>
    <p class="modal-note">向房主索要邀请码，或者直接打开邀请链接。加入后你和旅伴会实时同步所有修改。</p>
    <div style="display:flex;justify-content:flex-end;gap:9px;margin-top:20px"><button type="button" class="btn btn-ghost" data-close>取消</button><button type="submit" class="btn btn-primary">${ic('user-plus')}加入旅程</button></div>
  </form>`;
  openModal(modalShell({ title: '加入旅伴的旅程', subtitle: '输入邀请码，一起做攻略。', body, size: 'narrow' }));
}

/* ================================================================== */
/* 邀请与成员                                                          */
/* ================================================================== */

export function openInvite() {
  const room = S.room;
  if (!room) return;
  const link = `${location.origin}/?join=${room.code}`;
  const owner = isOwner(room);
  const body = `
    <div class="invite-box">
      <div class="invite-code-box"><div><div class="tiny muted" style="margin-bottom:3px">邀请码</div><div class="invite-code">${esc(room.code)}</div></div><button class="ic-btn" data-action="copy-code" title="复制邀请码">${ic('copy')}</button></div>
      <div class="invite-link"><input class="input" readonly value="${esc(link)}"><button class="btn btn-ghost btn-sm" data-action="copy-link">${ic('link')}复制</button></div>
      <p class="modal-note">把链接发给朋友，他们输入昵称就能加入。所有行程、行李和账单实时同步。</p>
      <div class="share-card"><span class="sc-icon">${ic('shield')}</span><div><b>协作权限说明</b><span>房主可管理成员和归档；所有成员都能编辑行程、行李与账单。</span></div></div>
      <div class="panel-head" style="margin:18px 0 8px"><h3 class="panel-title" style="font-size:13px">${ic('users')}旅伴 · ${room.members.length} 人</h3><span class="tiny muted">${(S.online || []).length} 人在线</span></div>
      <div class="member-list">
        ${room.members.map((m) => {
          const online = (S.online || []).some((o) => o.id === m.id);
          return `<div class="member-row">${avatar(m)}<div class="mr-main"><b>${esc(m.name)}${m.id === S.user?.id ? '（我）' : ''}${m.role === 'owner' ? '<span class="owner-tag">房主</span>' : ''}${online ? '<span class="badge-dot" title="在线"></span>' : ''}</b><span>${online ? '在线协作中' : '已加入 · 离线'}</span></div>
            ${owner && m.id !== room.ownerId ? `<div class="mr-actions"><button data-action="transfer-owner" data-id="${esc(m.id)}" title="转让房主">${ic('crown')}</button><button data-action="remove-member" data-id="${esc(m.id)}" title="移除成员">${ic('x')}</button></div>` : ''}
          </div>`;
        }).join('')}
      </div>
      ${!owner ? `<button class="btn btn-danger btn-sm btn-block" style="margin-top:15px" data-action="leave-trip">${ic('log-out')}退出这个旅程</button>` : ''}
    </div>`;
  openModal(modalShell({ title: '邀请旅伴', subtitle: '一起做攻略，才算真的出发。', body, size: 'narrow' }));
}

/* ================================================================== */
/* 旅程设置 / 操作                                                     */
/* ================================================================== */

export function openTripSettings() {
  const room = S.room;
  if (!room) return;
  const body = `<form data-form="trip-settings">
    <div class="form-row"><div class="field"><label>旅程名字</label><input class="input" name="title" value="${esc(room.title)}" maxlength="80" required></div>
    <div class="field"><label>目的地</label><input class="input" name="destination" value="${esc(room.destination)}" maxlength="40" required></div></div>
    <div class="form-row"><div class="field"><label>出发日期</label><input class="input" type="date" name="startDate" value="${esc(room.startDate)}" required></div>
    <div class="field"><label>返程日期</label><input class="input" type="date" name="endDate" value="${esc(room.endDate)}" required></div></div>
    <div class="form-row-3">
      <div class="field"><label>总预算（元）</label><input class="input" type="number" name="budget" value="${Number(room.meta.budget) || 0}" min="0" step="100"></div>
      <div class="field"><label>出行人数</label><input class="input" type="number" name="travelers" value="${Number(room.meta.travelers) || room.members.length}" min="1" max="30"></div>
      <div class="field"><label>旅行风格</label><input class="input" name="vibe" value="${esc(room.vibe || '')}" maxlength="20"></div>
    </div>
    <div class="field"><label>集合地点</label><input class="input" name="meetPoint" value="${esc(room.meta.meetPoint || '')}" maxlength="120" placeholder="例如：机场到达层 3 号门"></div>
    <div class="field"><label>紧急联系</label><input class="input" name="emergency" value="${esc(room.meta.emergency || '')}" maxlength="200" placeholder="领队电话、住宿前台、当地急救"></div>
    <div class="field"><label>旅程备注</label><textarea class="textarea" name="notes" maxlength="500" placeholder="写下这趟旅行的约定或特别提醒…">${esc(room.meta.notes || '')}</textarea></div>
    <p class="modal-note">修改日期后，每日行程的天数会同步调整；删掉的那天内容不会自动恢复。</p>
    <div class="modal-foot" style="margin:20px -22px -20px;padding-left:22px;padding-right:22px"><button type="button" class="btn btn-ghost" data-close>取消</button><button type="submit" class="btn btn-primary">保存旅程信息</button></div>
  </form>`;
  openModal(modalShell({ title: '旅程设置', subtitle: '把基本信息补充完整，攻略导出会更好看。', body, size: 'wide' }));
}

export function openTripMenu() {
  const room = S.room;
  if (!room) return;
  const owner = isOwner(room);
  const body = `
    <button class="menu-item" data-action="trip-settings">${ic('settings')}编辑旅程信息</button>
    <button class="menu-item" data-action="invite">${ic('user-plus')}邀请旅伴 / 管理成员</button>
    <button class="menu-item" data-action="duplicate-trip">${ic('copy')}复刻一趟新旅程</button>
    <button class="menu-item" data-action="export-pdf">${ic('download')}导出完整 PDF 攻略</button>
    <button class="menu-item" data-action="export-csv">${ic('receipt')}导出 AA 对账 CSV</button>
    <div class="menu-sep"></div>
    ${owner ? `<button class="menu-item" data-action="archive-trip">${ic('archive')}${room.archived ? '恢复这趟旅程' : '归档这趟旅程'}</button>` : `<button class="menu-item" data-action="leave-trip">${ic('log-out')}退出这个旅程</button>`}
    ${owner && !room.isDemo ? `<button class="menu-item danger" data-action="delete-trip">${ic('trash')}删除旅程</button>` : ''}
    <p class="modal-note" style="padding:8px 10px 0">归档后内容会保留，可以随时恢复；删除不可恢复。</p>`;
  openModal(modalShell({ title: '旅程操作', subtitle: esc(room.title), body, size: 'narrow' }));
}

export function openDuplicateTrip() {
  const room = S.room;
  if (!room) return;
  const start = addDays(todayStr(), 30);
  const body = `<form data-form="duplicate-trip">
    <div class="field"><label>新旅程名字</label><input class="input" name="title" value="${esc(room.title + ' · 复刻')}" maxlength="80" required></div>
    <div class="field"><label>新的出发日期</label><input class="input" type="date" name="startDate" value="${start}" min="${todayStr()}" required><span class="hint">会保留每日点位和行李清单，账单与打卡状态会清空。</span></div>
    <div class="modal-foot" style="margin:20px -22px -20px;padding-left:22px;padding-right:22px"><button type="button" class="btn btn-ghost" data-close>取消</button><button type="submit" class="btn btn-primary">${ic('copy')}复制成新旅程</button></div>
  </form>`;
  openModal(modalShell({ title: '复刻旅程', subtitle: '保留路线和清单，重新出发。', body, size: 'narrow' }));
}

/* ================================================================== */
/* 每日设置                                                            */
/* ================================================================== */

export function openDaySettings(dayId = S.dayId) {
  const room = S.room;
  const day = room?.days.find((d) => d.id === dayId);
  if (!day) return;
  const idx = room.days.indexOf(day);
  const body = `<form data-form="day-settings">
    <input type="hidden" name="dayId" value="${esc(day.id)}">
    <div class="form-row"><div class="field"><label>日期</label><input class="input" type="date" name="date" value="${esc(day.date)}"></div>
    <div class="field"><label>当天主题</label><input class="input" name="theme" value="${esc(day.theme || '')}" maxlength="100" placeholder="例如：环海骑行 · 看日落"></div></div>
    <div class="field"><label>当天标题</label><input class="input" name="title" value="${esc(day.title || '')}" maxlength="100" placeholder="第 ${idx + 1} 天"></div>
    <div class="field"><label>主要交通方式</label><select class="select" name="transportMode">
      ${Object.entries({ walk: '步行', transit: '公交 / 地铁', drive: '打车 / 驾车', ride: '骑行' }).map(([k, v]) => `<option value="${k}" ${resolveMode(day.transportMode) === k ? 'selected' : ''}>${v}</option>`).join('')}
    </select><span class="hint">会影响地图路线的时间与费用估算，之后也可以在地图上随时切换。</span></div>
    <div class="field"><label>当天备注</label><textarea class="textarea" name="notes" maxlength="1000" placeholder="预约时间、门票、闭馆时间、集合点…">${esc(day.notes || '')}</textarea></div>
    <div class="field"><label>避坑提醒（每行一条）</label><textarea class="textarea" name="warnings" maxlength="2000" style="min-height:70px" placeholder="例如：索道下午可能停运&#10;不要买路边黄牛票">${esc((day.warnings || []).join('\n'))}</textarea></div>
    <div class="modal-foot split" style="margin:20px -22px -20px;padding-left:22px;padding-right:22px">
      <button type="button" class="btn btn-danger" data-action="delete-day">${ic('trash')}删除这天</button>
      <span class="spacer"></span>
      <button type="button" class="btn btn-ghost" data-close>取消</button><button type="submit" class="btn btn-primary">保存</button>
    </div>
  </form>`;
  openModal(modalShell({ title: `第 ${idx + 1} 天设置`, subtitle: `${fmtDate(day.date)} ${weekday(day.date)}`, body, size: 'wide' }));
}

/* ================================================================== */
/* 行程点位                                                            */
/* ================================================================== */

function nextTime(day) {
  if (!day.activities.length) return '09:00';
  const last = [...day.activities].sort((a, b) => (a.time || '').localeCompare(b.time || '')).slice(-1)[0];
  const m = /^(\d{2}):(\d{2})$/.exec(last.time || '');
  if (!m) return '09:00';
  const min = Math.min(23 * 60 + 30, Number(m[1]) * 60 + Number(m[2]) + (Number(last.duration) || 60) + 20);
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
}

function weatherOutfit(w) {
  if (!w?.available) return null;
  const max = Number(w.tempMax) || 0;
  const min = Number(w.tempMin) || 0;
  const layers = [];
  if (max >= 28) layers.push('轻薄透气短袖 / 速干衣', '防晒外套', '遮阳帽 + 墨镜');
  else if (max >= 20) layers.push('纯棉 T 恤 / 薄衬衫', '早晚薄外套', '舒适运动鞋');
  else if (max >= 15) layers.push('长袖打底 / 薄针织', min < 8 ? '早晚加抓绒或薄羽绒' : '薄外套备用', '长裤 + 运动鞋');
  else if (max >= 10) layers.push('保暖内衣 + 毛衣', '轻薄羽绒 / 冲锋衣', '围巾 + 厚袜');
  else layers.push('厚羽绒服', '保暖内衣 + 羊毛衫', '手套 + 帽子 + 保暖鞋');
  if (Number(w.wind) >= 30) layers.push('防风外层');
  if (Number(w.precip) >= 50) layers.push('雨具 / 防水鞋');
  if (Number(w.uv) >= 6) layers.push('高倍防晒');
  return { feels, layers };
}

function activityWeatherHTML(w, palette = []) {
  if (!w) return `<div class="point-weather-empty">${ic('cloud')}选择高德点位后，自动获取该坐标的精确天气</div>`;
  if (!w.available) return `<div class="point-weather-empty">${ic('info')}${esc(w.reason || '该日期暂无精确预报')}</div>`;
  const outfit = weatherOutfit(w);
  const colorPalette = Array.isArray(palette) && palette.length ? palette : [];
  const matchColors = colorPalette.length ? colorPalette.slice(0, 3) : [];
  return `<div class="point-weather">
    <div class="pw-main">
      <span class="pw-icon">${w.icon || '⛅'}</span>
      <div><b>${w.tempMax}° / ${w.tempMin}°</b><span>${esc(w.text)} · 体感 ${w.apparentMax}° / ${w.apparentMin}°</span></div>
      <div class="pw-meta"><span>降水 ${w.precip}%</span><span>风速 ${w.wind} km/h</span><span>UV ${w.uv}</span></div>
    </div>
    <div class="pw-ai"><b>${ic('sparkles')}AI 穿搭建议</b><span>${outfit.layers.map((x) => esc(x)).join(' · ')}</span></div>
    <div class="pw-colors">
      <span>景色主色</span>
      <div class="color-dots">${colorPalette.length ? colorPalette.map((c) => `<i style="background:${esc(c)}" title="${esc(c)}"></i>`).join('') : '<em>上传景点照片后自动提取</em>'}</div>
      ${matchColors.length ? `<span class="pw-match">推荐身上出现：${matchColors.map((c) => `<i style="background:${esc(c)}"></i>`).join('')} 的近似色</span>` : ''}
    </div>
    <div class="pw-source">${ic('pin')}该点位坐标的 Open-Meteo 精确预报 · ${esc(w.date)}</div>
  </div>`;
}

export function openActivity({ dayId = S.dayId, activityId = '', prefill = null } = {}) {
  const room = S.room;
  const day = room?.days.find((d) => d.id === dayId);
  if (!day) return;
  const existing = activityId ? day.activities.find((a) => a.id === activityId) : null;
  const src = existing || prefill || {};
  const isNew = !existing;
  const lat = src.lat ?? '';
  const lng = src.lng ?? '';
  const body = `<form data-form="activity">
    <input type="hidden" name="dayId" value="${esc(day.id)}">
    <input type="hidden" name="activityId" value="${esc(existing?.id || '')}">
    <input type="hidden" name="lat" value="${lat}" id="act-lat">
    <input type="hidden" name="lng" value="${lng}" id="act-lng">
    <input type="hidden" name="amapPoiId" value="${esc(src.amapPoiId || '')}" id="act-poi-id">
    <input type="hidden" name="city" value="${esc(src.city || '')}" id="act-city">
    <input type="hidden" name="adcode" value="${esc(src.adcode || '')}" id="act-adcode">
    <input type="hidden" name="poiType" value="${esc(src.poiType || '')}" id="act-poi-type">
    <input type="hidden" name="photo" value="${esc(src.photo || '')}" id="act-photo">
    <input type="hidden" name="photoPalette" value="${esc((src.photoPalette || []).join(','))}" id="act-palette">
    <div class="form-row"><div class="field"><label>点位名称 <span class="req">*</span></label><input class="input" name="title" id="act-title" value="${esc(src.title || '')}" maxlength="80" placeholder="搜索高德 POI 或输入地点" required></div>
    <div class="field"><label>类型</label><select class="select" name="type">${Object.keys(TYPE_META).map((t) => `<option ${src.type === t ? 'selected' : ''}>${t}</option>`).join('')}</select></div></div>
    <div class="form-row-3"><div class="field"><label>到达时间</label><input class="input" type="time" name="time" value="${esc(src.time || nextTime(day))}" required></div>
    <div class="field"><label>停留（分钟）</label><input class="input" type="number" name="duration" value="${Number(src.duration) || 90}" min="10" max="720" step="1"></div>
    <div class="field"><label>预计消费（元）</label><input class="input" type="number" name="cost" value="${Number(src.cost) || 0}" min="0" step="1"></div></div>
    <div class="field"><label>高德地址 / POI</label><div style="display:flex;gap:7px"><input class="input" name="address" id="act-address" value="${esc(src.address || '')}" maxlength="160" placeholder="搜索后自动填入高德 POI 地址"><button type="button" class="btn btn-ghost btn-sm" id="act-map-pick">${ic('pin')}地图选点</button></div><span class="hint" id="act-coord">${lat && lng ? `高德坐标 GCJ-02：${Number(lat).toFixed(6)}, ${Number(lng).toFixed(6)}` : '必须绑定高德坐标，才会出现在地图和路线中。'}</span></div>
    <div class="field"><label>搜索高德真实地点</label><div style="display:flex;gap:7px"><input class="input" id="act-search-input" placeholder="例如：大理古城南门、洱海生态廊道" autocomplete="off"><button type="button" class="btn btn-soft btn-sm" id="act-search-btn">${ic('search')}高德搜索</button></div><div id="act-search-results" style="margin-top:7px"></div><div id="act-address-hint" class="hint"></div></div>
    <div class="form-row"><div class="field"><label>预约信息</label><input class="input" name="reservation" value="${esc(src.reservation || '')}" maxlength="120" placeholder="例如：已订 19:00 两人位"></div>
    <div class="field"><label>门票（元）</label><input class="input" type="number" name="ticket" value="${Number(src.ticket) || 0}" min="0" step="1"></div></div>
    <div class="form-row"><div class="field"><label>闭馆 / 开放时间</label><input class="input" name="closed" value="${esc(src.closed || '')}" maxlength="80" placeholder="例如：周一闭馆，17:00 停止入场"></div>
    <div class="field"><label>避坑提醒</label><input class="input" name="warn" value="${esc(src.warn || '')}" maxlength="300" placeholder="一句就够"></div></div>
    <div class="field"><label>游玩备注</label><textarea class="textarea" name="note" maxlength="500" placeholder="怎么玩、吃什么、拍照机位…">${esc(src.note || '')}</textarea></div>
    <div class="field"><label>景点图片</label>
      <div class="point-photo-row"><div class="point-photo-preview" id="act-photo-preview">${src.photo ? `<img src="${esc(imageUrl(src.photo))}" alt="点位图片">` : `<span>${ic('image')}未上传</span>`}</div>
      <label class="btn btn-ghost btn-sm" style="cursor:pointer">${ic('upload')}上传 / 替换<input type="file" id="act-photo-file" accept="image/*" class="sr-only"></label>
      <button type="button" class="btn btn-ghost btn-sm" id="act-photo-delete">${ic('trash')}删除图片</button><span class="tiny muted" id="act-photo-status">自动压缩后存入 Supabase Storage</span></div>
    </div>
    <div class="field"><label>${ic('cloud')}点位真实天气 & AI 穿搭</label><div id="act-weather">${activityWeatherHTML(null)}</div></div>
    <div class="modal-foot split" style="margin:20px -22px -20px;padding-left:22px;padding-right:22px">
      ${existing ? `<button type="button" class="btn btn-danger" data-action="delete-activity" data-day="${esc(day.id)}" data-id="${esc(existing.id)}">${ic('trash')}删除</button><button type="button" class="btn btn-ghost btn-sm" data-action="move-activity" data-dir="-1" data-day="${esc(day.id)}" data-id="${esc(existing.id)}">${ic('arrow-up')}上移</button><button type="button" class="btn btn-ghost btn-sm" data-action="move-activity" data-dir="1" data-day="${esc(day.id)}" data-id="${esc(existing.id)}">${ic('arrow-down')}下移</button>` : ''}
      <span class="spacer"></span><button type="button" class="btn btn-ghost" data-close>取消</button><button type="submit" class="btn btn-primary">${isNew ? '添加到当天' : '保存点位'}</button>
    </div>
  </form>`;
  const el = openModal(modalShell({ title: isNew ? '添加一个点位' : '编辑点位', subtitle: `${fmtDate(day.date)} · ${esc(day.title || '第 ' + (room.days.indexOf(day) + 1) + ' 天')}`, body, size: 'wide', icon: 'pin' }));
  const searchInput = el.querySelector('#act-search-input');
  const results = el.querySelector('#act-search-results');
  const hint = el.querySelector('#act-address-hint');
  const coord = el.querySelector('#act-coord');
  const weatherBox = el.querySelector('#act-weather');
  let palette = Array.isArray(src.photoPalette) ? [...src.photoPalette] : [];

  const refreshWeather = async () => {
    const la = Number(el.querySelector('#act-lat').value);
    const ln = Number(el.querySelector('#act-lng').value);
    if (!Number.isFinite(la) || !Number.isFinite(ln)) {
      weatherBox.innerHTML = activityWeatherHTML(null);
      return;
    }
    weatherBox.innerHTML = `<div class="point-weather-loading"><span class="loader"></span>正在获取该点位的精确天气…</div>`;
    try {
      const w = await api('/api/point-weather?lat=' + la + '&lng=' + ln + '&date=' + encodeURIComponent(day.date));
      weatherBox.innerHTML = activityWeatherHTML(w, palette);
    } catch (err) {
      weatherBox.innerHTML = activityWeatherHTML({ available: false, reason: '天气查询失败' }, palette);
    }
  };
  const setPoint = (p, name, poi = null) => {
    el.querySelector('#act-lat').value = Number(p.lat).toFixed(6);
    el.querySelector('#act-lng').value = Number(p.lng).toFixed(6);
    el.querySelector('#act-poi-id').value = poi?.id || '';
    el.querySelector('#act-city').value = poi?.city || '';
    el.querySelector('#act-adcode').value = poi?.adcode || '';
    el.querySelector('#act-poi-type').value = poi?.type || '';
    if (name) {
      const titleInput = el.querySelector('#act-title');
      if (!titleInput.value) titleInput.value = name;
    }
    if (p.address) el.querySelector('#act-address').value = p.address;
    if (p.name && !p.address) el.querySelector('#act-address').value = p.name;
    coord.textContent = `高德坐标 GCJ-02：${Number(p.lat).toFixed(4)}, ${Number(p.lng).toFixed(4)}`;
    hint.textContent = '';
    results.innerHTML = '';
    refreshWeather();
  };
  const doSearch = async () => {
    const q = searchInput.value.trim();
    if (q.length < 2) { hint.textContent = '至少输入两个字再搜索'; return; }
    results.innerHTML = `<div class="tiny muted" style="padding:6px">正在搜索高德 POI…</div>`;
    hint.textContent = '';
    try {
      const list = await amapSearchPOI(q, room.destination);
      if (!list.length) {
        results.innerHTML = `<div class="tiny muted" style="padding:6px">高德没有搜到，试试更具体的地名，或直接在地图上点选。</div>`;
        return;
      }
      results.innerHTML = list.map((r, i) => `<button type="button" class="geo-result" data-geo="${i}"><b>${esc(r.name)}</b><span>${esc(r.address || r.city || '')} · 高德 POI</span></button>`).join('');
      results.querySelectorAll('[data-geo]').forEach((btn) => btn.addEventListener('click', () => {
        const r = list[Number(btn.dataset.geo)];
        setPoint(r, r.name, r);
        toast('已填入高德 POI 坐标');
      }));
    } catch (err) {
      hint.textContent = '高德 POI 搜索失败：' + err.message;
    }
  };
  el.querySelector('#act-search-btn').addEventListener('click', doSearch);
  searchInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); doSearch(); } });
  el.querySelector('#act-map-pick').addEventListener('click', () => {
    const latNow = Number(el.querySelector('#act-lat').value) || room.center?.lat || 30.5;
    const lngNow = Number(el.querySelector('#act-lng').value) || room.center?.lng || 104;
    openMapPicker({ lat: latNow, lng: lngNow }, (la, ln) => {
      el.querySelector('#act-lat').value = la.toFixed(6);
      el.querySelector('#act-lng').value = ln.toFixed(6);
      el.querySelector('#act-address').value = el.querySelector('#act-address').value || `高德地图选点 ${la.toFixed(4)}, ${ln.toFixed(4)}`;
      coord.textContent = `高德坐标 GCJ-02：${la.toFixed(4)}, ${ln.toFixed(4)}`;
      el.querySelector('#act-poi-id').value = '';
      toast('地图位置已选好');
      refreshWeather();
    });
  });
  el.querySelector('#act-photo-file').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const status = el.querySelector('#act-photo-status');
    status.textContent = '正在压缩并上传…';
    try {
      const dataUrl = await compressImageFile(file, 1400, 0.78);
      palette = await extractPalette(dataUrl, 5);
      const uploaded = await uploadRoomImage(dataUrl, 'activity');
      el.querySelector('#act-photo').value = uploaded.path;
      el.querySelector('#act-palette').value = palette.join(',');
      el.querySelector('#act-photo-preview').innerHTML = `<img src="${esc(uploaded.url)}" alt="点位图片">`;
      status.textContent = '已上传到 Supabase Storage';
      refreshWeather();
    } catch (err) {
      status.textContent = '';
      toast(err.message, 'error');
    }
  });
  el.querySelector('#act-photo-delete').addEventListener('click', () => {
    el.querySelector('#act-photo').value = '';
    el.querySelector('#act-palette').value = '';
    palette = [];
    el.querySelector('#act-photo-preview').innerHTML = `<span>${ic('image')}未上传</span>`;
    el.querySelector('#act-photo-status').textContent = '已移除；保存点位后生效';
    refreshWeather();
  });
  refreshWeather();
}

/* ================================================================== */
/* 地图选点                                                            */
/* ================================================================== */

export function openMapPicker(initial, onConfirm) {
  const lat = Number(initial?.lat) || 30.5;
  const lng = Number(initial?.lng) || 104;
  const body = `<div class="map-picker-wrap">
    <div style="display:flex;gap:7px;margin-bottom:10px"><input class="input" id="picker-search" placeholder="搜索高德地点，例如：大理古城" autocomplete="off"><button type="button" class="btn btn-soft btn-sm" id="picker-search-btn">${ic('search')}高德搜索</button></div>
    <div id="picker-results"></div>
    <div class="map-picker-map" id="picker-map"></div>
    <div class="map-pick-hint">${ic('info')}点击地图选择位置；坐标为高德 GCJ-02。</div>
    <div class="map-pick-coord" id="pick-coord">${lat.toFixed(5)}, ${lng.toFixed(5)}</div>
  </div>
  <div class="modal-foot" style="margin:16px -22px -20px;padding-left:22px;padding-right:22px"><button type="button" class="btn btn-ghost" data-close>取消</button><button type="button" class="btn btn-primary" id="pick-confirm">${ic('check')}使用这个位置</button></div>`;
  const el = openModal(modalShell({ title: '在高德地图上选点', subtitle: '搜索高德 POI，或直接点地图上的位置。', body, size: 'map-modal', icon: 'map' }), { stack: true });
  let selected = { lat, lng, name: '' };
  const coord = el.querySelector('#pick-coord');
  const map = new TripMap(el.querySelector('#picker-map'), {
    center: { lat, lng }, zoom: 14, points: [{ lat, lng, title: '所选位置' }], pickMode: true,
    onPick: (la, ln) => {
      selected = { lat: la, lng: ln, name: '' };
      map.setPoints([{ lat: la, lng: ln, title: '所选位置' }]);
      coord.textContent = la.toFixed(5) + ', ' + ln.toFixed(5);
    }
  });
  const doSearch = async () => {
    const q = el.querySelector('#picker-search').value.trim();
    if (q.length < 2) return;
    el.querySelector('#picker-results').innerHTML = `<div class="tiny muted" style="padding:4px 0">正在搜索高德 POI…</div>`;
    try {
      const list = await amapSearchPOI(q, S.room?.destination || '');
      el.querySelector('#picker-results').innerHTML = list.length ? list.map((r, i) => `<button type="button" class="geo-result" data-geo="${i}"><b>${esc(r.name)}</b><span>${esc(r.address || r.city || '')} · 高德 POI</span></button>`).join('') : '<div class="tiny muted" style="padding:4px 0">没有结果，直接在地图上点选吧。</div>';
      el.querySelectorAll('#picker-results [data-geo]').forEach((btn) => btn.addEventListener('click', () => {
        const r = list[Number(btn.dataset.geo)];
        selected = { lat: r.lat, lng: r.lng, name: r.name, address: r.address, poi: r };
        map.setCenter(r.lat, r.lng, 15);
        map.setPoints([{ lat: r.lat, lng: r.lng, title: r.name }]);
        coord.textContent = r.lat.toFixed(5) + ', ' + r.lng.toFixed(5);
        el.querySelector('#picker-results').innerHTML = '';
      }));
    } catch (err) {
      el.querySelector('#picker-results').innerHTML = `<div class="tiny muted" style="padding:4px 0">高德搜索失败：${esc(err.message)}</div>`;
    }
  };
  el.querySelector('#picker-search-btn').addEventListener('click', doSearch);
  el.querySelector('#picker-search').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); doSearch(); } });
  el.querySelector('#pick-confirm').addEventListener('click', () => {
    closeModal(el);
    onConfirm?.(selected.lat, selected.lng, selected);
  });
}

/* ================================================================== */
/* 账单                                                                */
/* ================================================================== */

export function openExpense(expenseId = '', prefillDate = '') {
  const room = S.room;
  if (!room) return;
  const exp = expenseId ? room.expenses.find((e) => e.id === expenseId) : null;
  const split = exp ? (exp.splitType === 'personal' ? 'personal' : exp.splitType === 'custom' ? 'custom' : 'equal') : 'equal';
  const payerId = exp?.payerId || S.user?.id || room.members[0]?.id;
  const participantIds = exp?.participantIds?.length ? exp.participantIds : room.members.map((m) => m.id);
  const date = exp?.date || prefillDate || (todayStr() >= room.startDate && todayStr() <= room.endDate ? todayStr() : room.startDate);
  const body = `<form data-form="expense">
    <input type="hidden" name="expenseId" value="${esc(exp?.id || '')}">
    <div class="form-row"><div class="field"><label>花在什么上 <span class="req">*</span></label><input class="input" name="title" value="${esc(exp?.title || '')}" maxlength="80" placeholder="例如：环洱海包车 / 晚餐" required></div>
    <div class="field"><label>金额（元） <span class="req">*</span></label><input class="input" name="amount" id="exp-amount" type="number" min="0.01" step="0.01" value="${exp ? Number(exp.amount) : ''}" placeholder="0.00" required></div></div>
    <div class="form-row-3"><div class="field"><label>分类</label><select class="select" name="category">${Object.entries(EXPENSE_CATS).map(([k, c]) => `<option value="${k}" ${ (exp?.category || 'food') === k ? 'selected' : ''}>${c.label}</option>`).join('')}</select></div>
    <div class="field"><label>谁付的钱</label><select class="select" name="payerId">${room.members.map((m) => `<option value="${esc(m.id)}" ${m.id === payerId ? 'selected' : ''}>${esc(m.name)}${m.id === S.user?.id ? '（我）' : ''}</option>`).join('')}</select></div>
    <div class="field"><label>消费日期</label><input class="input" type="date" name="date" value="${esc(date)}" min="${esc(room.startDate)}" max="${esc(room.endDate)}"></div></div>
    <div class="field"><label>怎么分摊</label><div class="split-options">
      <label class="split-option"><input type="radio" name="splitType" value="equal" ${split === 'equal' ? 'checked' : ''}><span><b>大家 AA</b><small>选中的旅伴平摊</small></span></label>
      <label class="split-option"><input type="radio" name="splitType" value="personal" ${split === 'personal' ? 'checked' : ''}><span><b>个人消费</b><small>只记账，不参与 AA</small></span></label>
      <label class="split-option"><input type="radio" name="splitType" value="custom" ${split === 'custom' ? 'checked' : ''}><span><b>自定义金额</b><small>按实际份额分摊</small></span></label>
    </div></div>
    <div class="field" id="participants-field"><label>为谁付的 <span class="tiny muted" style="font-weight:400">（可多选）</span></label>
      <div style="display:flex;gap:8px;margin-bottom:8px"><button type="button" class="btn btn-ghost btn-sm" data-select-all>全选</button><button type="button" class="btn btn-ghost btn-sm" data-select-none>全不选</button><span class="spacer"></span><span class="tiny muted" id="per-person-hint"></span></div>
      <div class="participant-grid">${room.members.map((m) => `<label class="participant"><input type="checkbox" name="participants" value="${esc(m.id)}" ${participantIds.includes(m.id) ? 'checked' : ''} data-participant>${avatar(m, 'xs')}<span>${esc(m.name)}</span></label>`).join('')}</div>
    </div>
    <div class="field hidden" id="shares-field"><label>每个人的分摊金额</label><div id="shares-inputs" class="shares-grid"></div><span class="hint">填完后会自动按总额校准比例。</span></div>
    <div class="field"><label>备注</label><textarea class="textarea" name="note" maxlength="300" style="min-height:64px" placeholder="补充说明，例如：含停车费、三人分摊…">${esc(exp?.note || '')}</textarea></div>
    <div class="field"><label>消费凭证（可选）</label>
      <div style="display:flex;align-items:center;gap:10px"><label class="btn btn-ghost btn-sm" style="cursor:pointer">${ic('image')}上传图片<input type="file" id="exp-receipt-file" accept="image/*" class="sr-only"></label><span class="tiny muted">自动压缩并存入 Supabase Storage</span></div>
      <input type="hidden" name="receipt" id="exp-receipt-data" value="${exp?.receipt || ''}">
      <div id="exp-receipt-preview">${exp?.receipt ? `<img class="receipt-preview" src="${esc(imageUrl(exp.receipt))}" alt="消费凭证">` : ''}</div>
    </div>
    <div class="modal-foot" style="margin:20px -22px -20px;padding-left:22px;padding-right:22px"><button type="button" class="btn btn-ghost" data-close>取消</button><button type="submit" class="btn btn-primary">${exp ? '保存修改' : '记入账单'}</button></div>
  </form>`;
  const el = openModal(modalShell({ title: exp ? '编辑这笔账' : '记一笔旅费', subtitle: exp ? '修改后 AA 结算会自动更新。' : '谁付的、为谁付，记清楚就不怕算错。', body, size: 'wide', icon: 'wallet' }));
  const amountInput = el.querySelector('#exp-amount');
  const participantsField = el.querySelector('#participants-field');
  const sharesField = el.querySelector('#shares-field');
  const sharesInputs = el.querySelector('#shares-inputs');
  const hint = el.querySelector('#per-person-hint');
  const getChecks = () => [...el.querySelectorAll('[data-participant]')];
  const getSelected = () => getChecks().filter((c) => c.checked).map((c) => c.value);
  const updatePerPerson = () => {
    const n = getSelected().length || 1;
    const amount = Number(amountInput.value) || 0;
    hint.textContent = amount ? `约 ${money(amount / n)} / 人` : '';
    renderShares();
  };
  const renderShares = () => {
    if (el.querySelector('input[name="splitType"]:checked')?.value !== 'custom') return;
    const ids = getSelected();
    sharesInputs.innerHTML = ids.map((id) => `<label class="share-row">${avatar(memberOf(room, id), 'xs')}<span>${esc(memberOf(room, id).name)}</span><input type="number" name="share-${esc(id)}" min="0" step="0.01" value="${exp?.shares?.[id] != null ? Number(exp.shares[id]) : ''}" placeholder="0"></label>`).join('');
  };
  const refreshSplit = () => {
    const val = el.querySelector('input[name="splitType"]:checked')?.value;
    participantsField.classList.toggle('hidden', val === 'personal');
    sharesField.classList.toggle('hidden', val !== 'custom');
    if (val === 'custom') renderShares();
    updatePerPerson();
  };
  el.querySelectorAll('input[name="splitType"]').forEach((r) => r.addEventListener('change', refreshSplit));
  amountInput.addEventListener('input', updatePerPerson);
  getChecks().forEach((c) => c.addEventListener('change', updatePerPerson));
  el.querySelector('[data-select-all]').addEventListener('click', () => { getChecks().forEach((c) => { c.checked = true; }); updatePerPerson(); });
  el.querySelector('[data-select-none]').addEventListener('click', () => { getChecks().forEach((c) => { c.checked = false; }); updatePerPerson(); });
  el.querySelector('#exp-receipt-file').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const data = await compressImageFile(file, 1100, 0.74);
      const uploaded = await uploadRoomImage(data, 'receipt');
      el.querySelector('#exp-receipt-data').value = uploaded.path;
      el.querySelector('#exp-receipt-preview').innerHTML = `<img class="receipt-preview" src="${esc(uploaded.url)}" alt="消费凭证">`;
    } catch (err) { toast(err.message, 'error'); }
  });
  refreshSplit();
}

/* ================================================================== */
/* 行李                                                                */
/* ================================================================== */

export function openLuggage(category = '', scope = S.lugScope) {
  const room = S.room;
  if (!room) return;
  const isShared = scope === 'shared';
  const body = `<form data-form="lug-add">
    <input type="hidden" name="scope" value="${isShared ? 'shared' : 'personal'}">
    <div class="field"><label>物品名称 <span class="req">*</span></label><input class="input" name="name" maxlength="80" placeholder="例如：晕车药 / 白裙子 / 充电宝" required autofocus></div>
    <div class="form-row"><div class="field"><label>分类</label><select class="select" name="category">${CATEGORIES.map((c) => `<option ${category === c.key ? 'selected' : ''}>${c.key}</option>`).join('')}</select></div>
    <div class="field"><label>数量</label><input class="input" type="number" name="qty" value="1" min="1" max="99"></div></div>
    <div class="field"><label>备注（可选）</label><input class="input" name="note" maxlength="200" placeholder="例如：放在双肩包侧袋"></div>
    <div class="chip ${isShared ? 'green' : 'blue'}" style="margin-top:2px">${isShared ? ic('users') + ' 全队公共物资：大家共用，谁带谁勾选' : ic('luggage') + ' 我的个人行李：只有你自己能修改'}</div>
    <div class="modal-foot" style="margin:20px -22px -20px;padding-left:22px;padding-right:22px"><button type="button" class="btn btn-ghost" data-close>取消</button><button type="submit" class="btn btn-primary">${ic('plus')}添加物品</button></div>
  </form>`;
  const el = openModal(modalShell({ title: isShared ? '添加公共物资' : '添加个人行李', subtitle: isShared ? '大家一起用的东西，写清楚谁来带。' : '只记录你自己的物品。', body, size: 'narrow', icon: 'luggage' }));
  setTimeout(() => el.querySelector('input[name="name"]')?.focus(), 80);
}

export function openLuggageTemplates(scope = 'shared') {
  const shared = scope === 'shared';
  const templates = Object.entries(LUGGAGE_TEMPLATES).map(([key, t]) => {
    const items = shared ? t.shared : t.personal;
    const names = items.slice(0, 4).map((i) => esc(i.name)).join(' · ');
    return '<button class="template-option" data-action="lug-template" data-template="' + key + '">' +
      '<span class="to-emoji">' + (t.emoji || '🧳') + '</span>' +
      '<span class="to-copy"><b>' + esc(t.name) + '</b><small>' + names + (items.length > 4 ? ' 等 ' + items.length + ' 件' : '') + '</small></span>' +
      '<span class="to-count">' + items.length + ' 件</span></button>';
  }).join('');
  const body = '<div class="template-picker">' + templates + '</div>' +
    '<p class="modal-note" style="margin-top:12px">只会补充缺失的物品，不会重复添加已有项目。当前填充到「' + (shared ? '全队公共物资' : '我的个人行李') + '」。</p>';
  openModal(modalShell({ title: '一键填充行李模板', subtitle: '按出行场景挑一个，缺什么补什么。', body, size: 'narrow', icon: 'sparkles' }));
}

/* ================================================================== */
/* 打卡点加入行程                                                       */
/* ================================================================== */

export function openCheckin(checkinId = '') {
  const room = S.room;
  if (!room) return;
  const existing = checkinId ? (room.checkins || []).find((c) => c.id === checkinId) : null;
  const isNew = !existing;
  const body = `<form data-form="checkin">
    <input type="hidden" name="checkinId" value="${esc(existing?.id || '')}">
    <input type="hidden" name="lat" value="${existing?.lat ?? ''}" id="checkin-lat">
    <input type="hidden" name="lng" value="${existing?.lng ?? ''}" id="checkin-lng">
    <input type="hidden" name="amapPoiId" value="${esc(existing?.amapPoiId || '')}" id="checkin-poi">
    <input type="hidden" name="city" value="${esc(existing?.city || '')}" id="checkin-city">
    <input type="hidden" name="adcode" value="${esc(existing?.adcode || '')}" id="checkin-adcode">
    <input type="hidden" name="photo" value="${esc(existing?.photo || '')}" id="checkin-photo">
    <div class="field"><label>打卡点名称 <span class="req">*</span></label><input class="input" name="title" value="${esc(existing?.title || '')}" maxlength="80" placeholder="例如：洱海边的日落" required></div>
    <div class="field"><label>搜索高德地点（可选）</label><div style="display:flex;gap:7px"><input class="input" id="checkin-search" placeholder="输入高德 POI，例如：双廊古镇" autocomplete="off"><button type="button" class="btn btn-soft btn-sm" id="checkin-search-btn">${ic('search')}搜索</button></div><div id="checkin-results" style="margin-top:7px"></div></div>
    <div class="field"><label>位置</label><div style="display:flex;gap:7px"><input class="input" name="address" id="checkin-address" value="${esc(existing?.address || '')}" maxlength="160" placeholder="高德 POI 地址"><button type="button" class="btn btn-ghost btn-sm" id="checkin-map-pick">${ic('pin')}地图选点</button></div><span class="hint" id="checkin-coord">${existing?.lat != null ? '高德坐标 GCJ-02：' + Number(existing.lat).toFixed(4) + ', ' + Number(existing.lng).toFixed(4) : '打卡点必须绑定高德坐标'}</span></div>
    <div class="field"><label>打卡备注</label><textarea class="textarea" name="note" maxlength="500" placeholder="当时的心情、光线、机位、和谁一起…">${esc(existing?.note || '')}</textarea></div>
    <div class="field"><label>打卡照片</label>
      <div class="point-photo-row"><div class="point-photo-preview" id="checkin-photo-preview">${existing?.photo ? `<img src="${esc(imageUrl(existing.photo))}" alt="打卡照片">` : `<span>${ic('image')}未上传</span>`}</div><label class="btn btn-ghost btn-sm" style="cursor:pointer">${ic('upload')}上传 / 替换<input type="file" id="checkin-photo-file" accept="image/*" class="sr-only"></label><button type="button" class="btn btn-ghost btn-sm" id="checkin-photo-delete">${ic('trash')}删除图片</button><span class="tiny muted" id="checkin-photo-status">自动压缩，存入 Supabase Storage</span></div>
    </div>
    <label class="checkline"><input type="checkbox" name="done" ${existing?.done ? 'checked' : ''}> 已经完成这次打卡</label>
    <div class="modal-foot split" style="margin:20px -22px -20px;padding-left:22px;padding-right:22px">
      ${existing && (existing.createdBy === S.user?.id || isOwner(room)) ? `<button type="button" class="btn btn-danger" data-action="checkin-delete" data-id="${esc(existing.id)}">${ic('trash')}删除</button>` : ''}
      <span class="spacer"></span><button type="button" class="btn btn-ghost" data-close>取消</button><button type="submit" class="btn btn-primary">${isNew ? '创建打卡点' : '保存打卡点'}</button>
    </div>
  </form>`;
  const el = openModal(modalShell({ title: isNew ? '新增自定义打卡点' : '编辑打卡点', subtitle: '手动创建，不提供系统推荐', body, size: 'wide', icon: 'flag' }));
  const setPoint = (p, poi = null) => {
    el.querySelector('#checkin-lat').value = Number(p.lat).toFixed(6);
    el.querySelector('#checkin-lng').value = Number(p.lng).toFixed(6);
    if (poi) {
      el.querySelector('#checkin-poi').value = poi.id || '';
      el.querySelector('#checkin-city').value = poi.city || '';
      el.querySelector('#checkin-adcode').value = poi.adcode || '';
    }
    if (p.name) el.querySelector('#checkin-address').value = p.address || p.name;
    el.querySelector('#checkin-coord').textContent = `高德坐标 GCJ-02：${Number(p.lat).toFixed(4)}, ${Number(p.lng).toFixed(4)}`;
  };
  const search = async () => {
    const q = el.querySelector('#checkin-search').value.trim();
    if (q.length < 2) return;
    el.querySelector('#checkin-results').innerHTML = `<div class="tiny muted" style="padding:4px 0">正在搜索高德 POI…</div>`;
    try {
      const list = await amapSearchPOI(q, room.destination);
      el.querySelector('#checkin-results').innerHTML = list.length ? list.map((r, i) => `<button type="button" class="geo-result" data-geo="${i}"><b>${esc(r.name)}</b><span>${esc(r.address || '')}</span></button>`).join('') : '<div class="tiny muted" style="padding:4px 0">没有结果，直接地图选点。</div>';
      el.querySelectorAll('#checkin-results [data-geo]').forEach((btn) => btn.addEventListener('click', () => {
        const r = list[Number(btn.dataset.geo)];
        setPoint({ lat: r.lat, lng: r.lng, name: r.name, address: r.address }, r);
        if (!el.querySelector('input[name="title"]').value) el.querySelector('input[name="title"]').value = r.name;
        el.querySelector('#checkin-results').innerHTML = '';
      }));
    } catch (err) {
      el.querySelector('#checkin-results').innerHTML = `<div class="tiny muted" style="padding:4px 0">高德搜索失败：${esc(err.message)}</div>`;
    }
  };
  el.querySelector('#checkin-search-btn').addEventListener('click', search);
  el.querySelector('#checkin-search').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); search(); } });
  el.querySelector('#checkin-map-pick').addEventListener('click', () => {
    const la = Number(el.querySelector('#checkin-lat').value) || room.center?.lat || 30.5;
    const ln = Number(el.querySelector('#checkin-lng').value) || room.center?.lng || 104;
    openMapPicker({ lat: la, lng: ln }, (lat, lng) => setPoint({ lat, lng, address: '高德地图选点' }));
  });
  el.querySelector('#checkin-photo-file').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const status = el.querySelector('#checkin-photo-status');
    status.textContent = '正在压缩并上传…';
    try {
      const dataUrl = await compressImageFile(file, 1400, 0.78);
      const uploaded = await uploadRoomImage(dataUrl, 'checkin');
      el.querySelector('#checkin-photo').value = uploaded.path;
      el.querySelector('#checkin-photo-preview').innerHTML = `<img src="${esc(uploaded.url)}" alt="打卡照片">`;
      status.textContent = '已上传到 Supabase Storage';
    } catch (err) {
      status.textContent = '';
      toast(err.message, 'error');
    }
  });
  el.querySelector('#checkin-photo-delete').addEventListener('click', () => {
    el.querySelector('#checkin-photo').value = '';
    el.querySelector('#checkin-photo-preview').innerHTML = `<span>${ic('image')}未上传</span>`;
  });
}

export function openPhotoUpload(library = 'results') {
  const lib = library === 'inspiration' ? 'inspiration' : 'results';
  const body = `<form data-form="photo-upload">
    <input type="hidden" name="library" value="${lib}">
    <div class="upload-drop" id="photo-drop">
      <div id="photo-preview" class="upload-preview"><span>${ic('upload')}点击选择照片</span></div>
      <input type="file" id="photo-file" accept="image/*" class="sr-only">
    </div>
    <div class="field" style="margin-top:14px"><label>配文 / 说明</label><textarea class="textarea" name="caption" maxlength="300" placeholder="${lib === 'inspiration' ? '这组姿势适合什么场景？想拍出什么感觉？' : '记录这一张照片背后的故事…'}"></textarea></div>
    <p class="modal-note">${lib === 'inspiration' ? '灵感库：上传拍照姿势、动作参考图。' : '成片库：上传旅行实拍。'}图片自动压缩，存入 Supabase Storage，仅旅程成员可见。</p>
    <div class="modal-foot" style="margin:20px -22px -20px;padding-left:22px;padding-right:22px"><button type="button" class="btn btn-ghost" data-close>取消</button><button type="submit" class="btn btn-primary" id="photo-submit" disabled>${ic('upload')}上传到${lib === 'inspiration' ? '灵感库' : '成片库'}</button></div>
  </form>`;
  const el = openModal(modalShell({ title: lib === 'inspiration' ? '上传拍照灵感' : '上传旅行成片', subtitle: '仅本旅程成员可见 · 自动压缩', body, size: 'narrow', icon: 'camera' }));
  let dataUrl = '';
  el.querySelector('#photo-drop').addEventListener('click', () => el.querySelector('#photo-file').click());
  el.querySelector('#photo-file').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      dataUrl = await compressImageFile(file, 1600, 0.8);
      el.querySelector('#photo-preview').innerHTML = `<img src="${dataUrl}" alt="预览">`;
      el.querySelector('#photo-submit').disabled = false;
    } catch (err) { toast(err.message, 'error'); }
  });
  el.querySelector('form[data-form="photo-upload"]').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!dataUrl) { toast('先选择一张照片', 'warn'); return; }
    const btn = el.querySelector('#photo-submit');
    btn.disabled = true; btn.innerHTML = '<span class="spin"></span>正在上传…';
    try {
      const uploaded = await uploadRoomImage(dataUrl, lib);
      await sendOps([{ type: 'photo.add', payload: { library: lib, path: uploaded.path, caption: el.querySelector('textarea[name="caption"]').value, palette: [] } }], { silent: true });
      closeModal(el);
      toast('照片已上传');
    } catch (err) {
      btn.disabled = false; btn.innerHTML = '重新上传';
      toast(err.message, 'error');
    }
  });
}

export function openPhotoDetail(library, photoId) {
  const room = S.room;
  const lib = library === 'inspiration' ? 'inspiration' : 'results';
  const post = (room.photos?.[lib] || []).find((p) => p.id === photoId);
  if (!post) return;
  const me = S.user?.id;
  const liked = (post.likes || []).includes(me);
  const canDelete = post.userId === me || isOwner(room);
  const comments = post.comments || [];
  const body = `<div class="photo-detail">
    <img class="photo-detail-img" src="${esc(imageUrl(post.path))}" alt="${esc(post.caption || '旅拍')}">
    <div class="photo-detail-caption">${esc(post.caption || '旅行记录')}</div>
    <div class="photo-detail-meta">${avatar({ name: post.userName, color: post.userColor }, 'xs')}<span>${esc(post.userName)}</span><span class="dot-sep"></span><span>${timeAgo(post.createdAt)}</span></div>
    <div class="photo-detail-actions"><button class="btn ${liked ? 'btn-soft' : 'btn-ghost'} btn-sm" data-action="photo-like" data-library="${lib}" data-id="${esc(post.id)}">${ic('heart')}${liked ? '已赞' : '点赞'} ${(post.likes || []).length}</button>${canDelete ? `<button class="btn btn-danger btn-sm" data-action="photo-delete" data-library="${lib}" data-id="${esc(post.id)}">${ic('trash')}删除</button>` : ''}</div>
    <div class="comment-list">${comments.length ? comments.map((c) => `<div class="comment-row"><span class="comment-user">${esc(c.userName)}</span><span>${esc(c.content)}</span><span class="comment-time">${timeAgo(c.createdAt)}</span></div>`).join('') : '<div class="tiny muted" style="padding:8px 0">还没有评论，来说点什么。</div>'}</div>
    <form class="comment-form" data-form="photo-comment"><input type="hidden" name="library" value="${lib}"><input type="hidden" name="photoId" value="${esc(post.id)}"><input class="input" name="content" maxlength="300" placeholder="写一条评论…" autocomplete="off"><button class="btn btn-primary btn-sm" type="submit">发送</button></form>
  </div>`;
  openModal(modalShell({ title: '旅拍详情', subtitle: '仅旅程成员可见', body, size: 'narrow', icon: 'camera' }), { stack: false });
}

/* ================================================================== */
/* 凭证预览                                                            */
/* ================================================================== */

export function openReceipt(src, title = '消费凭证') {
  openModal(modalShell({ title, subtitle: '来自旅伴的记账凭证', body: `<img class="receipt-preview" src="${esc(imageUrl(src))}" alt="消费凭证" style="max-height:65vh;object-fit:contain">`, size: 'narrow' }));
}

/* ================================================================== */
/* 会话 / 加入后的处理辅助                                              */
/* ================================================================== */

export async function doOnboard(form) {
  const fd = new FormData(form);
  const name = String(fd.get('name') || '').trim();
  if (!name) { toast('先给自己起个昵称吧', 'warn'); return; }
  const color = String(fd.get('color') || AVATAR_COLORS[0]);
  const btn = form.querySelector('button[type="submit"]');
  btn.disabled = true;
  const old = btn.innerHTML;
  btn.innerHTML = '<span class="spin"></span>正在进入…';
  try {
    await startSession(name, color);
    await loadRooms();
    const intent = form.querySelector('button[name="intent"]')?.value;
    const demoIntent = form.dataset.demo === '1' || form.dataset.intent === 'demo';
    const joinCode = form.dataset.join;
    closeAll();
    window.dispatchEvent(new CustomEvent('tm:session-ready', { detail: { demo: demoIntent, joinCode } }));
  } catch (err) {
    toast(err.message, 'error');
    btn.disabled = false;
    btn.innerHTML = old;
  }
}

export function closeAll() {
  while (S.modals.length) closeModal();
}
