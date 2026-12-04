/* ============================================================
   同行 TripMates — 数据操作与服务端同步
   ============================================================ */
import { S, api, setSession, memberOf } from './core.js';

function roleIn(room) {
  return room?.members?.find((m) => m.id === S.user?.id)?.role || null;
}

export function applyRoomSnapshot(room, meta = {}) {
  if (!room) return;
  S.room = room;
  S.role = roleIn(room);
  S.online = room.stats?.online ? room.members.filter((m) => room.stats.online.includes(m.id)) : S.online;
  if (S.dayId && !room.days.some((d) => d.id === S.dayId)) S.dayId = room.days[0]?.id || null;
  if (!S.dayId && room.days?.length) S.dayId = room.days[0].id;
  S.sync = 'saved';
  window.dispatchEvent(new CustomEvent('tm:room-updated', { detail: meta }));
}

export function markSync(state) {
  S.sync = state;
  window.dispatchEvent(new CustomEvent('tm:sync-changed'));
}

export async function loadRooms() {
  const data = await api('/api/rooms?archived=1');
  S.rooms = data.rooms || [];
  S.homeLoaded = true;
  return S.rooms;
}

export async function loadRoom(id) {
  const data = await api('/api/rooms/' + encodeURIComponent(id));
  applyRoomSnapshot(data.room, { source: 'fetch' });
  return data.room;
}

export async function sendOps(ops, opts = {}) {
  if (!S.room) throw new Error('旅程未加载');
  markSync('syncing');
  try {
    const data = await api(`/api/rooms/${S.room.id}/ops`, { method: 'POST', body: { ops } });
    applyRoomSnapshot(data.room, { source: 'local', summary: data.summary, silent: !!opts.silent });
    markSync('saved');
    return data;
  } catch (err) {
    markSync('offline');
    throw err;
  }
}

export async function startSession(name, color) {
  const data = await api('/api/session', { method: 'POST', body: { name, color } });
  setSession(data.token, data.user);
  return data.user;
}

export async function updateProfile(name, color) {
  const data = await api('/api/me', { method: 'PATCH', body: { name, color } });
  S.user = data.user;
  localStorage.setItem('tm_user', JSON.stringify(data.user));
  return data.user;
}

export async function createRoom(payload) {
  const data = await api('/api/rooms', { method: 'POST', body: payload });
  return data;
}

export async function joinByCode(code) {
  const data = await api('/api/rooms/join', { method: 'POST', body: { code } });
  applyRoomSnapshot(data.room, { source: 'join' });
  return data.room;
}

export async function joinDemo() {
  const data = await api('/api/demo', { method: 'POST', body: {} });
  return data.roomId;
}

export async function duplicateRoom(id, payload) {
  const data = await api(`/api/rooms/${id}/duplicate`, { method: 'POST', body: payload });
  return data;
}

export async function archiveRoom(id, archived) {
  return api(`/api/rooms/${id}/archive`, { method: 'POST', body: { archived } });
}

export async function leaveRoom(id) {
  return api(`/api/rooms/${id}/leave`, { method: 'POST', body: {} });
}

export async function removeMember(id, memberId) {
  return api(`/api/rooms/${id}/members/${memberId}`, { method: 'DELETE' });
}

export async function transferOwner(id, memberId) {
  return api(`/api/rooms/${id}/transfer`, { method: 'POST', body: { memberId } });
}

export async function deleteRoom(id) {
  return api(`/api/rooms/${id}`, { method: 'DELETE' });
}

export async function fetchWeather(room) {
  const center = room.center || { lat: 30.5, lng: 104 };
  const key = `${room.id}:${room.startDate}:${room.endDate}:${center.lat},${center.lng}`;
  if (S.weatherCache[key]) return S.weatherCache[key];
  if (S.weatherLoading[key]) return null;
  S.weatherLoading[key] = true;
  try {
    const data = await api(`/api/weather?lat=${center.lat}&lng=${center.lng}&start=${room.startDate}&end=${room.endDate}`);
    S.weatherCache[key] = data;
    return data;
  } catch (err) {
    S.weatherCache[key] = { error: err.message, days: [] };
    return S.weatherCache[key];
  } finally {
    S.weatherLoading[key] = false;
    window.dispatchEvent(new CustomEvent('tm:weather-updated'));
  }
}

export function weatherFor(room) {
  if (!room) return null;
  const center = room.center || {};
  const key = `${room.id}:${room.startDate}:${room.endDate}:${center.lat},${center.lng}`;
  return S.weatherCache[key] || null;
}

export function memberName(id) {
  return memberOf(S.room, id).name;
}
