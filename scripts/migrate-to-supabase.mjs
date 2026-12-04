#!/usr/bin/env node
/**
 * 把本地 data/db.json 迁到 Supabase（免费数据库）。
 * 运行前设置：
 *   SUPABASE_URL
 *   SUPABASE_SERVICE_ROLE_KEY
 * 可选：
 *   DATA_DIR 本地数据目录
 *   SUPABASE_TABLE 默认 tripmates_state
 *   SUPABASE_STATE_ID 默认 main
 */
const fs = require('fs');
const path = require('path');

const url = String(process.env.SUPABASE_URL || '').replace(/\/$/, '');
const key = String(process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || '');
const table = process.env.SUPABASE_TABLE || 'tripmates_state';
const id = process.env.SUPABASE_STATE_ID || 'main';
const dataDir = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(__dirname, '..', 'data');
const file = path.join(dataDir, 'db.json');

if (!url || !key) {
  console.error('缺少 SUPABASE_URL 或 SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}
if (!fs.existsSync(file)) {
  console.error('找不到本地数据库：' + file);
  process.exit(1);
}
const data = JSON.parse(fs.readFileSync(file, 'utf8'));
const res = await fetch(url + '/rest/v1/' + table + '?on_conflict=id', {
  method: 'POST',
  headers: {
    apikey: key,
    Authorization: 'Bearer ' + key,
    'Content-Type': 'application/json',
    Prefer: 'resolution=merge-duplicates,return=minimal'
  },
  body: JSON.stringify([{ id, data, updated_at: new Date().toISOString() }])
});
if (!res.ok) {
  console.error('迁移失败：HTTP ' + res.status + ' ' + (await res.text()).slice(0, 300));
  process.exit(1);
}
console.log('迁移完成：' + file + ' → ' + table + '/' + id);
console.log('房间数：' + Object.keys(data.rooms || {}).length);
