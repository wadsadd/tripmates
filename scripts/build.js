#!/usr/bin/env node
/**
 * 本项目前端是原生 ES Modules，没有打包步骤。
 * 保留 build 命令，方便服务器部署脚本统一执行 `npm run build`。
 */
const fs = require('fs');
const path = require('path');
const publicDir = path.join(__dirname, '..', 'public');
for (const file of ['index.html', 'app.js', 'core.js', 'map.js', 'views.js', 'modals.js', 'styles.css']) {
  if (!fs.existsSync(path.join(publicDir, file))) {
    console.error('缺少前端文件：' + file);
    process.exit(1);
  }
}
console.log('前端资源检查通过：无需打包，直接由 Node 服务提供。');
