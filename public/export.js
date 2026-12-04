/* ============================================================
   同行 TripMates — PDF / CSV 导出
   ============================================================ */
import {
  S, esc, money, fmtDate, weekday, dateRange, tripDays, memberOf, sceneSvg,
  EXPENSE_CATS, CATEGORIES, expenseStats, settlementOf, expenseShares, categoryTotals, toast
} from './core.js';
import { TRANSPORT_MODES, routeStats, legEstimate, formatKm, formatMinutes } from './map.js';
import { weatherFor, fetchWeather } from './actions.js';

function escHtml(s) { return esc(s); }

function buildPrintHTML(room) {
  const stats = expenseStats(room);
  const settle = settlementOf(room);
  const weather = weatherFor(room);
  const dest = (window.TRIP_DESTINATIONS || []).find((d) => d.id === room.destinationId);
  const publicLug = room.luggage.shared || [];
  const personalLug = room.luggage.personal || {};
  const docs = room.prep?.documents || [];
  const reminders = room.prep?.reminders || [];
  const doneLug = publicLug.filter((i) => i.done).length;
  const cstats = categoryTotals(room);
  const routeTotal = room.days.reduce((sum, d) => {
    const s = routeStats(d.activities, d.transportMode);
    return { distance: sum.distance + s.distance, minutes: sum.minutes + s.minutes, cost: sum.cost + s.cost };
  }, { distance: 0, minutes: 0, cost: 0 });

  const daySections = room.days.map((day, di) => {
    const acts = [...day.activities].sort((a, b) => (a.time || '').localeCompare(b.time || ''));
    const s = routeStats(acts, day.transportMode);
    const dayExp = room.expenses.filter((e) => e.date === day.date);
    return `<section class="day-block">
      <div class="day-head"><span class="day-num">D${di + 1}</span><div><h2>${esc(day.title || `第 ${di + 1} 天`)}</h2><p>${fmtDate(day.date, { year: true })} ${weekday(day.date)}${day.theme ? ' · ' + esc(day.theme) : ''}</p></div><span class="day-route">路线 · ${formatKm(s.distance)} · ${formatMinutes(s.minutes)} · ${money(s.cost)}</span></div>
      ${day.notes ? `<div class="note">${esc(day.notes)}</div>` : ''}
      ${(day.warnings || []).length ? `<div class="warn">${day.warnings.map((w) => '⚠ ' + esc(w)).join('<br>')}</div>` : ''}
      <table class="tl">
        <thead><tr><th style="width:12%">时间</th><th style="width:10%">类型</th><th>安排</th><th style="width:14%">预算</th></tr></thead>
        <tbody>
        ${acts.map((a, i) => {
          const leg = i > 0 ? legEstimate(acts[i - 1], a, day.transportMode) : null;
          return `${leg && leg.distance ? `<tr class="leg"><td colspan="4">${esc(leg.label)} ${formatMinutes(leg.minutes)} · ${formatKm(leg.distance)}${leg.cost ? ' · ' + money(leg.cost) : ''}</td></tr>` : ''}
          <tr><td class="time">${esc(a.time)}<br><span>${a.duration ? a.duration + ' 分钟' : ''}</span></td><td>${esc(a.type)}</td><td><b>${esc(a.title)}</b>${a.address ? `<br><span class="addr">${esc(a.address)}</span>` : ''}${a.note ? `<br><span class="addr">${esc(a.note)}</span>` : ''}${a.reservation ? `<br><span class="tag">预约：${esc(a.reservation)}</span>` : ''}${a.warn ? `<br><span class="warn-inline">避坑：${esc(a.warn)}</span>` : ''}</td><td>${a.cost || a.ticket ? money((Number(a.cost) || 0) + (Number(a.ticket) || 0)) : '—'}</td></tr>`;
        }).join('')}
        ${acts.length === 0 ? '<tr><td colspan="4" class="muted">这天暂时没有安排。</td></tr>' : ''}
        </tbody>
      </table>
      <div class="day-meta"><span>当日交通估算：${money(s.cost)}</span><span>当日记账：${money(dayExp.reduce((x, e) => x + Number(e.amount || 0), 0))}（${dayExp.length} 笔）</span><span>当日点位：${acts.length} 个</span></div>
      ${(day.todos || []).length ? `<div class="todos"><b>当日待办：</b>${day.todos.map((t) => `${t.done ? '☑' : '☐'} ${esc(t.text)}`).join('　')}</div>` : ''}
    </section>`;
  }).join('');

  return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><title>${esc(room.title)} · 旅行攻略</title>
  <style>
    @page { size: A4; margin: 13mm 14mm; }
    * { box-sizing: border-box; }
    body { font-family: "PingFang SC","Microsoft YaHei",sans-serif; color:#26352e; margin:0; font-size:10.5pt; line-height:1.55; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .page { page-break-after: always; }
    .cover { height: 265mm; display:flex; flex-direction:column; justify-content:space-between; page-break-after:always; }
    .cover-art { position:relative; height: 150mm; border-radius: 4mm; overflow:hidden; background:#dfe9e2; }
    .cover-art svg { position:absolute; inset:0; width:100%; height:100%; }
    .cover-copy { position:absolute; left:12mm; bottom:12mm; color:white; z-index:2; max-width: 130mm; text-shadow:0 2px 14px rgba(0,0,0,.3); }
    .cover-copy .kicker { font-size:9pt; letter-spacing:.18em; text-transform:uppercase; opacity:.8; }
    .cover-copy h1 { font-size:30pt; line-height:1.15; margin:3mm 0 2mm; letter-spacing:-.03em; }
    .cover-copy p { font-size:10pt; opacity:.85; margin:0; }
    .cover-bottom { padding-top:8mm; display:flex; justify-content:space-between; align-items:flex-end; border-top:1px solid #dfe7e1; }
    .cover-stats { display:flex; gap:12mm; }
    .cover-stat b { display:block; font-size:15pt; }
    .cover-stat span { font-size:8pt; color:#7d8d84; }
    .brand { font-size:12pt; font-weight:700; letter-spacing:.06em; }
    .brand small { display:block; font-size:7pt; color:#829188; letter-spacing:.15em; font-weight:400; margin-top:1mm; }
    .section { margin-bottom: 8mm; }
    h2 { font-size:15pt; margin:0 0 1mm; letter-spacing:-.02em; }
    h3 { font-size:12pt; margin:0 0 3mm; }
    .page-head { display:flex; justify-content:space-between; align-items:flex-end; border-bottom:2px solid #2f715e; padding-bottom:2mm; margin-bottom:5mm; }
    .page-head .ph-sub { font-size:8pt; color:#7d8d84; }
    .page-head .ph-brand { font-size:8pt; color:#2f715e; letter-spacing:.1em; }
    .overview-grid { display:grid; grid-template-columns:1fr 1fr; gap:5mm; }
    .box { border:1px solid #e2eae4; border-radius:3mm; padding:5mm; }
    .box h3 { font-size:10.5pt; margin:0 0 2.5mm; color:#2f715e; }
    .kv { display:flex; justify-content:space-between; padding:1.2mm 0; border-bottom:1px dashed #e8eee9; font-size:9.5pt; }
    .kv:last-child { border:0; }
    .kv b { font-weight:600; }
    .muted { color:#8b9a91; }
    .big { font-size:19pt; font-weight:750; letter-spacing:-.03em; }
    .day-block { page-break-inside: avoid; margin-bottom:7mm; border-bottom:1px solid #e6ede8; padding-bottom:5mm; }
    .day-head { display:flex; align-items:center; gap:4mm; margin-bottom:3mm; }
    .day-num { background:#2f715e; color:#fff; font-size:10pt; font-weight:700; border-radius:2mm; padding:1.5mm 3mm; }
    .day-head h2 { font-size:14pt; margin:0; }
    .day-head p { margin:0; font-size:8.5pt; color:#7d8d84; }
    .day-route { margin-left:auto; font-size:8.5pt; color:#2f715e; white-space:nowrap; }
    .note { background:#f5f9f5; border-left:2px solid #7fae94; padding:2.5mm 3.5mm; font-size:9pt; color:#465a50; border-radius:1mm; margin-bottom:2.5mm; white-space:pre-wrap; }
    .warn { background:#fdf6e8; color:#7d5c24; padding:2.5mm 3.5mm; border-radius:1mm; font-size:8.5pt; margin-bottom:2.5mm; line-height:1.6; }
    table { width:100%; border-collapse:collapse; font-size:9pt; }
    .tl th { text-align:left; background:#f4f8f4; color:#5e7167; font-weight:600; font-size:8pt; padding:1.8mm 2mm; border-bottom:1px solid #dbe7df; }
    .tl td { padding:2.2mm 2mm; vertical-align:top; border-bottom:1px solid #eef3ef; }
    .tl .time { font-weight:600; white-space:nowrap; }
    .tl .time span { font-size:7.5pt; color:#93a198; font-weight:400; }
    .tl .leg td { padding:1.2mm 2mm; background:#fafcf9; color:#7e9184; font-size:7.5pt; border-bottom:1px dashed #e8efe9; }
    .addr { color:#7d8d84; font-size:8pt; }
    .tag { color:#2f715e; font-size:8pt; }
    .warn-inline { color:#a0712f; font-size:8pt; }
    .day-meta { display:flex; gap:8mm; font-size:8pt; color:#819188; margin-top:2mm; }
    .todos { margin-top:2mm; font-size:8pt; color:#5c6e63; }
    .two-col { display:grid; grid-template-columns:1fr 1fr; gap:5mm; }
    .check { font-size:9pt; padding:.8mm 0; color:#46584f; }
    .check .box-mark { display:inline-block; width:3mm; height:3mm; border:1px solid #aebfb4; margin-right:2mm; vertical-align:-.3mm; }
    .tag { display:inline-block; }
    .table-summary td, .table-summary th { padding:1.6mm 2mm; border-bottom:1px solid #e8eee9; text-align:left; font-size:8.5pt; }
    .table-summary th { background:#f4f8f4; color:#5e7167; }
    .transfers { display:flex; gap:6mm; align-items:center; border-bottom:1px dashed #e6ede8; padding:2mm 0; font-size:9.5pt; }
    .transfers .amt { margin-left:auto; font-weight:650; color:#c46352; }
    .budget-bar { height:2.5mm; background:#edf3ef; border-radius:9mm; overflow:hidden; margin:2mm 0 1mm; }
    .budget-bar span { display:block; height:100%; background:#2f715e; }
    .foot { font-size:7.5pt; color:#9ba9a0; border-top:1px solid #e6ede8; padding-top:3mm; margin-top:6mm; display:flex; justify-content:space-between; }
    .avoid-break { page-break-inside: avoid; }
    .print-tip { position:fixed; top:0; left:0; right:0; background:#fffbea; color:#755a1f; font-size:9pt; padding:3mm; text-align:center; border-bottom:1px solid #ecdaa8; z-index:10; }
    @media print { .print-tip { display:none; } }
  </style></head><body>
  <div class="print-tip">正在准备 PDF — 在打印窗口中选择「另存为 PDF」即可保存完整攻略。</div>
  <div class="cover">
    <div class="cover-art">${sceneSvg(room.scene || 'city', (room.destinationId || '').length || 2)}<div class="cover-copy"><div class="kicker">${esc(room.vibe || 'TRIP GUIDE')} · ${esc(room.region || '')}</div><h1>${esc(room.title)}</h1><p>${esc(room.destination)} · ${dateRange(room.startDate, room.endDate)} · ${tripDays(room.startDate, room.endDate)} 天</p></div></div>
    <div class="cover-bottom">
      <div><div class="brand">同行 TripMates<small>TOGETHER, SOMEWHERE</small></div><p class="muted" style="font-size:8pt;margin:3mm 0 0;max-width:95mm">${esc(room.intro || '')}</p></div>
      <div class="cover-stats">
        <div class="cover-stat"><b>${room.members.length}</b><span>位旅伴</span></div>
        <div class="cover-stat"><b>${room.days.length}</b><span>天行程</span></div>
        <div class="cover-stat"><b>${money(stats.total)}</b><span>总花费</span></div>
        <div class="cover-stat"><b>${room.days.reduce((s, d) => s + d.activities.length, 0)}</b><span>个点位</span></div>
      </div>
    </div>
  </div>

  <div class="page">
    <div class="page-head"><div><h2>旅程总览</h2><div class="ph-sub">${esc(room.destination)} · ${dateRange(room.startDate, room.endDate)}</div></div><div class="ph-brand">同行 TRIPMATES</div></div>
    <div class="overview-grid">
      <div class="box"><h3>基本信息</h3>
        <div class="kv"><span>目的地</span><b>${esc(room.destination)}${room.region ? ' · ' + esc(room.region) : ''}</b></div>
        <div class="kv"><span>日期</span><b>${dateRange(room.startDate, room.endDate)}</b></div>
        <div class="kv"><span>天数</span><b>${room.days.length} 天</b></div>
        <div class="kv"><span>旅伴</span><b>${room.members.map((m) => esc(m.name)).join('、')}</b></div>
        <div class="kv"><span>集合地点</span><b>${esc(room.meta.meetPoint || '待定')}</b></div>
        <div class="kv"><span>紧急联系</span><b>${esc(room.meta.emergency || '待补充')}</b></div>
      </div>
      <div class="box"><h3>预算与路线</h3>
        <div class="kv"><span>总预算</span><b>${money(room.meta.budget)}</b></div>
        <div class="kv"><span>公共花费</span><b>${money(stats.shared)}</b></div>
        <div class="kv"><span>个人消费</span><b>${money(stats.personal)}</b></div>
        <div class="kv"><span>预算剩余</span><b>${money((Number(room.meta.budget) || 0) - stats.total)}</b></div>
        <div class="kv"><span>全程路线</span><b>${formatKm(routeTotal.distance)} · ${formatMinutes(routeTotal.minutes)}</b></div>
        <div class="kv"><span>交通预算</span><b>${money(routeTotal.cost)}</b></div>
      </div>
    </div>
    <div class="box" style="margin-top:5mm"><h3>全程路线一览</h3>
      ${room.days.map((d, i) => `<div class="kv"><span>DAY ${i + 1} · ${fmtDate(d.date)}</span><b>${d.activities.map((a) => esc(a.title)).join(' → ') || '自由活动'}</b></div>`).join('')}
    </div>
    <div class="two-col" style="margin-top:5mm">
      <div class="box"><h3>公共行李 · ${doneLug}/${publicLug.length}</h3>
        ${publicLug.map((i) => `<div class="check"><span class="box-mark">${i.done ? '✓' : ''}</span>${esc(i.name)}${i.qty > 1 ? ' ×' + i.qty : ''}</div>`).join('') || '<div class="muted">暂无公共物资</div>'}
      </div>
      <div class="box"><h3>个人行李</h3>
        ${room.members.map((m) => {
          const list = personalLug[m.id] || [];
          return `<div style="margin-bottom:2mm"><b style="font-size:9pt">${esc(m.name)}</b><div class="muted" style="font-size:8pt">${list.filter((i) => i.done).length}/${list.length} 已打包 · ${list.slice(0, 8).map((i) => esc(i.name)).join('、') || '暂无'}</div></div>`;
        }).join('')}
      </div>
    </div>
    ${room.meta.notes ? `<div class="note" style="margin-top:5mm">${esc(room.meta.notes)}</div>` : ''}
    <div class="foot"><span>同行 TripMates · 多人实时协作旅行规划</span><span>生成时间 ${new Date().toLocaleString('zh-CN')}</span></div>
  </div>

  <div class="page">
    <div class="page-head"><div><h2>每日行程</h2><div class="ph-sub">${room.days.length} 天 · ${room.days.reduce((s, d) => s + d.activities.length, 0)} 个点位</div></div><div class="ph-brand">同行 TRIPMATES</div></div>
    ${daySections}
  </div>

  <div class="page">
    <div class="page-head"><div><h2>账单与 AA 结算</h2><div class="ph-sub">共 ${room.expenses.length} 笔记录 · 公共花费 ${money(stats.shared)}</div></div><div class="ph-brand">同行 TRIPMATES</div></div>
    <div class="overview-grid">
      <div class="box"><h3>花费概览</h3>
        <div class="big">${money(stats.total)}</div>
        <div class="muted" style="font-size:8.5pt;margin-bottom:3mm">${room.members.length} 人 · 公共 ${money(stats.shared)} · 个人 ${money(stats.personal)}</div>
        ${Object.entries(EXPENSE_CATS).map(([k, c]) => `<div class="kv"><span>${c.label}</span><b>${money(cstats[k] || 0)}</b></div>`).join('')}
      </div>
      <div class="box"><h3>最终结算</h3>
        ${settle.transfers.length ? settle.transfers.map((t) => `<div class="transfers"><span>${esc(memberOf(room, t.from).name)} → ${esc(memberOf(room, t.to).name)}</span><span class="amt">${money(t.amount)}</span></div>`).join('') : '<div class="muted">账目已两清，无需转账。</div>'}
        <div style="margin-top:4mm">${room.members.map((m) => `<div class="kv"><span>${esc(m.name)}</span><b style="color:${(settle.balances[m.id] || 0) >= 0 ? '#2f715e' : '#c46352'}">${(settle.balances[m.id] || 0) >= 0 ? '应收 ' : '应付 '}${money(Math.abs(settle.balances[m.id] || 0))}</b></div>`).join('')}</div>
      </div>
    </div>
    <div class="box" style="margin-top:5mm"><h3>消费明细</h3>
      <table class="table-summary"><thead><tr><th>日期</th><th>分类</th><th>项目</th><th>付款人</th><th>分摊</th><th style="text-align:right">金额</th></tr></thead><tbody>
      ${room.expenses.map((e) => `<tr><td>${fmtDate(e.date)}</td><td>${EXPENSE_CATS[e.category]?.label || '其他'}</td><td>${esc(e.title)}${e.note ? `<br><span class="muted" style="font-size:7.5pt">${esc(e.note)}</span>` : ''}</td><td>${esc(memberOf(room, e.payerId).name)}</td><td>${e.splitType === 'personal' ? '个人' : (e.participantIds || []).length + ' 人'}</td><td style="text-align:right">${money(e.amount)}</td></tr>`).join('')}
      </tbody></table>
    </div>
    <div class="foot"><span>同行 TripMates · AA 账单由系统自动计算</span><span>${money(stats.total)} / 预算 ${money(room.meta.budget)}</span></div>
  </div>

  <div class="page">
    <div class="page-head"><div><h2>行前准备</h2><div class="ph-sub">证件 · 预约 · 天气 · 目的地贴士</div></div><div class="ph-brand">同行 TRIPMATES</div></div>
    ${weather?.days?.length ? `<div class="box avoid-break"><h3>天气参考</h3><div style="display:flex;gap:4mm">${weather.days.slice(0, 6).map((d) => `<div style="flex:1;text-align:center;border-right:1px solid #eef3ef"><div class="muted" style="font-size:7.5pt">${fmtDate(d.date)} ${weekday(d.date)}</div><div style="font-size:16pt">${d.icon || '⛅'}</div><div style="font-weight:600;font-size:9pt">${d.tempMax}° / ${d.tempMin}°</div></div>`).join('')}</div><div class="muted" style="font-size:7.5pt;margin-top:2mm">${esc(weather.note || '')}</div></div>` : ''}
    <div class="two-col" style="margin-top:5mm">
      <div class="box"><h3>证件清单</h3>${docs.map((d) => `<div class="check"><span class="box-mark">${d.done ? '✓' : ''}</span>${esc(d.name)}${d.note ? ` <span class="muted">· ${esc(d.note)}</span>` : ''}</div>`).join('') || '<div class="muted">暂无</div>'}</div>
      <div class="box"><h3>预约与提醒</h3>${reminders.map((r) => `<div class="check"><span class="box-mark">${r.done ? '✓' : ''}</span>${esc(r.title)}${r.date ? ` <span class="muted">· ${fmtDate(r.date)}</span>` : ''}</div>`).join('') || '<div class="muted">暂无</div>'}</div>
    </div>
    <div class="two-col" style="margin-top:5mm">
      <div class="box"><h3>当地禁忌</h3>${(room.prep?.taboos || []).map((t) => `<div class="check">· ${esc(t)}</div>`).join('') || '<div class="muted">暂无</div>'}</div>
      <div class="box"><h3>避雷与贴士</h3>${(room.prep?.tips || []).map((t) => `<div class="check">· ${esc(t)}</div>`).join('') || '<div class="muted">暂无</div>'}</div>
    </div>
    ${dest?.photoSpots?.length ? `<div class="box" style="margin-top:5mm"><h3>网红打卡点</h3>${dest.photoSpots.map((s) => `<div class="kv"><span><b>${esc(s.name)}</b><br><span class="muted" style="font-size:8pt">${esc(s.reason || '')}</span></span><b style="font-size:8pt;color:#2f715e">${esc(s.bestTime || '')}</b></div>`).join('')}</div>` : ''}
    <div class="foot"><span>同行 TripMates · 一起去旅行，从一起做攻略开始</span><span>${esc(room.destination)} · ${tripDays(room.startDate, room.endDate)} 天</span></div>
  </div>
  </body></html>`;
}

function icInline(name) {
  return `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" style="vertical-align:-2px"><use href="#i-${name}"></use></svg>`;
}

export async function exportPDF() {
  const room = S.room;
  if (!room) return;
  const win = window.open('', '_blank');
  if (!win) { toast('浏览器拦截了新窗口，请允许弹窗后重试', 'warn'); return; }
  win.document.open();
  win.document.write('<div style="font-family:sans-serif;padding:40px;color:#2f715e">正在准备完整攻略，请稍候…</div>');
  try {
    if (!weatherFor(room)) await fetchWeather(room);
  } catch (_) {}
  win.document.open();
  win.document.write(buildPrintHTML(room));
  win.document.close();
  win.document.title = room.title + ' · 同行旅行攻略';
  setTimeout(() => { try { win.focus(); win.print(); } catch (_) {} }, 800);
}

export function exportCSV() {
  const room = S.room;
  if (!room) return;
  const rows = [];
  rows.push(['同行 TripMates · AA 对账单']);
  rows.push([room.title, room.destination, dateRange(room.startDate, room.endDate)]);
  rows.push([]);
  rows.push(['日期', '分类', '项目', '金额', '付款人', '分摊方式', '参与人', '备注']);
  for (const e of room.expenses) {
    rows.push([
      e.date, EXPENSE_CATS[e.category]?.label || '其他', e.title, Number(e.amount) || 0,
      memberOf(room, e.payerId).name,
      e.splitType === 'personal' ? '个人消费' : e.splitType === 'custom' ? '自定义分摊' : (e.participantIds || []).length === room.members.length ? '全员 AA' : '部分人分摊',
      (e.participantIds || []).map((id) => memberOf(room, id).name).join(' / '),
      e.note || ''
    ]);
  }
  rows.push([]);
  const stats = expenseStats(room);
  rows.push(['汇总', '总花费', stats.total, '公共花费', stats.shared, '个人消费', stats.personal]);
  rows.push([]);
  rows.push(['成员', '已垫付', '应分摊', '结余（正为应收）']);
  const settle = settlementOf(room);
  for (const m of room.members) {
    rows.push([m.name, stats.paid[m.id] || 0, stats.owed[m.id] || 0, settle.balances[m.id] || 0]);
  }
  rows.push([]);
  rows.push(['最终转账']);
  rows.push(['付款人', '收款人', '金额']);
  for (const t of settle.transfers) {
    rows.push([memberOf(room, t.from).name, memberOf(room, t.to).name, t.amount]);
  }
  const csv = '\uFEFF' + rows.map((r) => r.map((v) => {
    let s = String(v ?? '');
    if (/^[=+\-@]/.test(s)) s = "'" + s;
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${room.title.replace(/[\\/:*?"<>|]/g, '')}-AA对账单.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('对账单已导出');
}
