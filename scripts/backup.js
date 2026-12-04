#!/usr/bin/env node
/**
 * 手动备份当前数据库到 DATA_DIR/backups/manual-时间戳.json
 * 用法：node scripts/backup.js
 * 生产环境请先设置 DATA_DIR（例如 /data）。
 */
const fs = require('fs');
const path = require('path');

const dataDir = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(__dirname, '..', 'data');
const dbFile = path.join(dataDir, 'db.json');
const backupDir = path.join(dataDir, 'backups');
if (!fs.existsSync(dbFile)) {
  console.error('没有找到数据库文件：' + dbFile);
  process.exit(1);
}
fs.mkdirSync(backupDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const target = path.join(backupDir, `manual-${stamp}.json`);
fs.copyFileSync(dbFile, target);
console.log('备份完成：' + target);
