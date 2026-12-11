/* 构建前把上级目录的 Web 资源复制到 desktop/app/ */
'use strict';
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const appDir = path.join(__dirname, 'app');

function rm(p) {
  if (fs.existsSync(p)) fs.rmSync(p, { recursive: true, force: true });
}
function copy(src, dst) {
  const st = fs.statSync(src);
  if (st.isDirectory()) {
    fs.mkdirSync(dst, { recursive: true });
    for (const item of fs.readdirSync(src)) {
      if (item === '.DS_Store') continue;
      copy(path.join(src, item), path.join(dst, item));
    }
  } else {
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
  }
}

rm(appDir);
fs.mkdirSync(appDir, { recursive: true });
copy(path.join(root, 'index.html'), path.join(appDir, 'index.html'));
copy(path.join(root, 'css'), path.join(appDir, 'css'));
copy(path.join(root, 'js'), path.join(appDir, 'js'));
if (fs.existsSync(path.join(root, 'vendor'))) copy(path.join(root, 'vendor'), path.join(appDir, 'vendor'));
fs.mkdirSync(path.join(appDir, 'data', 'files'), { recursive: true });
fs.mkdirSync(path.join(appDir, 'data', 'picture'), { recursive: true });
const picNote = path.join(root, 'data', 'picture', '说明.txt');
if (fs.existsSync(picNote)) copy(picNote, path.join(appDir, 'data', 'picture', '说明.txt'));

console.log('已同步 Web 资源到 desktop/app');
