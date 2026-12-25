/* WorkLedger 桌面版：本地服务 + 存储 API
 * 仅监听 127.0.0.1，供 Electron 窗口加载页面使用。
 */
'use strict';

const http = require('http');
const https = require('https');
const net = require('net');
const fs = require('fs');
const path = require('path');
const os = require('os');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2'
};

function ensureDir(dir) {
  try { fs.mkdirSync(dir, { recursive: true }); } catch (e) { }
  return dir;
}

function isWritable(dir) {
  try {
    ensureDir(dir);
    const probe = path.join(dir, '.write-test');
    fs.writeFileSync(probe, 'ok');
    fs.unlinkSync(probe);
    return true;
  } catch (e) { return false; }
}

/** 数据目录：环境变量 > 程序目录/data > %APPDATA%/WorkLedger/data */
function resolveDataDir(exeDir) {
  const env = process.env.PM_DATA_DIR;
  if (env && isWritable(env)) return path.resolve(env);
  const portable = path.join(exeDir, 'data');
  if (isWritable(portable)) return portable;
  const roaming = path.join(os.homedir(), 'AppData', 'Roaming');
  const fallback = path.join(roaming, 'WorkLedger', 'data');
  ensureDir(fallback);
  return fallback;
}

function readJson(file) {
  try {
    const txt = fs.readFileSync(file, 'utf8');
    if (!txt.trim()) return null;
    return JSON.parse(txt);
  } catch (e) { return null; }
}

function writeJsonAtomic(file, obj) {
  ensureDir(path.dirname(file));
  const tmp = file + '.tmp-' + Date.now();
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

function send(res, code, body, type) {
  res.writeHead(code, { 'Content-Type': type || 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

/* 发布包路径安全：只允许发布根目录下的相对路径 */
function safeRel(rel) {
  const raw = String(rel || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  const segs = raw.split('/').filter(Boolean);
  if (segs.some(s => s === '.' || s === '..' || /[\0]/.test(s))) throw new Error('路径不合法');
  return segs;
}
function safeRelText(rel) { return safeRel(rel).join('/'); }
function joinUnder(root, relSegs) {
  const full = path.join(root, ...relSegs);
  const normRoot = path.resolve(root);
  const normFull = path.resolve(full);
  if (normFull !== normRoot && !normFull.startsWith(normRoot + path.sep)) throw new Error('路径超出发布目录范围');
  return normFull;
}
function uniqueName(dir, name) {
  let target = path.join(dir, name);
  if (!fs.existsSync(target)) return name;
  const ext = path.extname(name);
  const base = path.basename(name, ext);
  for (let i = 2; i < 1000; i++) {
    const candidate = base + '_' + i + ext;
    if (!fs.existsSync(path.join(dir, candidate))) return candidate;
  }
  throw new Error('同名文件过多：' + name);
}
function copyDirRecursive(src, dst) {
  const st = fs.statSync(src);
  if (st.isDirectory()) {
    ensureDir(dst);
    for (const ent of fs.readdirSync(src)) copyDirRecursive(path.join(src, ent), path.join(dst, ent));
  } else if (st.isFile()) {
    ensureDir(path.dirname(dst));
    fs.copyFileSync(src, dst);
  }
}
function walkFiles(dir, prefix, out) {
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix ? prefix + '/' + ent.name : ent.name;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walkFiles(full, rel, out);
    else if (ent.isFile()) {
      const st = fs.statSync(full);
      out.push({ name: ent.name, rel: rel, size: st.size, mtime: st.mtimeMs });
    }
  }
  return out;
}
function listReleasePackage(versionDir) {
  return walkFiles(path.join(versionDir, 'package'), '', []);
}
function fileStat(file) {
  try {
    const st = fs.statSync(file);
    return st.isFile() ? { size: st.size, mtime: st.mtimeMs } : null;
  } catch (e) { return null; }
}
function decodeUpload(data) {
  const s = String(data || '');
  const idx = s.indexOf(',');
  return Buffer.from(idx >= 0 ? s.slice(idx + 1) : s, 'base64');
}

/* ---------- 常用工具：TCP 直连探测 ---------- */
function tcpProbe(host, port, payload, timeout, idle) {
  return new Promise(resolve => {
    const started = Date.now();
    const chunks = [];
    let done = false, closed = false, idleTimer = null;
    const socket = new net.Socket();
    const finish = err => {
      if (done) return;
      done = true;
      clearTimeout(connTimer);
      if (idleTimer) clearTimeout(idleTimer);
      try { socket.destroy(); } catch (e) { }
      const data = Buffer.concat(chunks);
      resolve({
        elapsed: Date.now() - started,
        sentBytes: payload.length,
        recvBytes: data.length,
        hex: data.toString('hex'),
        text: data.toString('utf8'),
        closed: closed,
        error: err ? String(err.message || err) : ''
      });
    };
    const connTimer = setTimeout(() => finish(new Error('超时（' + timeout + ' ms）')), timeout);
    socket.setNoDelay(true);
    socket.on('connect', () => {
      if (payload.length) socket.write(payload);
      idleTimer = setTimeout(() => finish(null), idle);
    });
    socket.on('data', d => {
      chunks.push(d);
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => finish(null), idle);
    });
    socket.on('end', () => { closed = true; finish(null); });
    socket.on('close', () => { closed = true; finish(null); });
    socket.on('error', e => finish(e));
    socket.connect(port, host);
  });
}

/* ---------- 常用工具：HTTP / HTTPS 代理探测 ---------- */
function httpProbe(opts) {
  const started = Date.now();
  const timeout = Math.min(Math.max(Number(opts.timeout) || 10000, 500), 60000);
  const follow = opts.follow !== false && opts.follow !== '0';
  const verify = opts.verify === true || opts.verify === '1' || opts.verify === 1;
  const caPem = typeof opts.ca === 'string' ? opts.ca.trim() : '';
  const baseHeaders = {};
  Object.keys(opts.headers || {}).forEach(k => { baseHeaders[k] = String(opts.headers[k]); });

  function once(rawUrl, method, headers, body, depth, done) {
    let url;
    try { url = new URL(rawUrl); } catch (e) { return done({ error: 'URL 格式不正确：' + rawUrl }); }
    if (!/^https?:$/.test(url.protocol)) return done({ error: '仅支持 http / https 协议' });
    const lib = url.protocol === 'https:' ? https : http;
    const reqHeaders = Object.assign({}, headers);
    if (body && !Object.keys(reqHeaders).some(k => k.toLowerCase() === 'content-length')) {
      reqHeaders['Content-Length'] = Buffer.byteLength(body);
    }
    const reqOpts = { method: method, headers: reqHeaders, timeout: timeout };
    if (url.protocol === 'https:') {
      reqOpts.rejectUnauthorized = !!verify;
      if (caPem) reqOpts.ca = caPem;
      if (!verify) reqOpts.rejectUnauthorized = false;
    }
    let tlsInfo = null;
    const req = lib.request(url, reqOpts, resp => {
      if (url.protocol === 'https:') {
        try {
          const sock = resp.socket || {};
          const info = tlsInfo || {};
          if (!info.protocol && sock.getProtocol) info.protocol = sock.getProtocol();
          if (!info.cipher && sock.getCipher) info.cipher = (sock.getCipher() || {}).name || '';
          tlsInfo = info;
        } catch (e) { }
      }
      const chunks = [];
      resp.on('data', c => chunks.push(c));
      resp.on('end', () => {
        const status = resp.statusCode || 0;
        const loc = resp.headers.location;
        if (follow && loc && status >= 300 && status < 400 && depth < 5) {
          const nextUrl = new URL(loc, url).toString();
          const keepMethod = !(status === 303 || ((status === 301 || status === 302) && method === 'POST'));
          return once(nextUrl, keepMethod ? method : 'GET', keepMethod ? headers : {}, keepMethod ? body : '', depth + 1, done);
        }
        const buf = Buffer.concat(chunks);
        const out = {
          status: status,
          statusText: resp.statusMessage || '',
          headers: resp.headers,
          body: buf.toString('utf8').slice(0, 300000),
          size: buf.length,
          elapsed: Date.now() - started,
          finalUrl: url.toString()
        };
        if (url.protocol === 'https:') {
          out.tls = tlsInfo || { protocol: '', cipher: '' };
        }
        done(out);
      });
    });
    req.on('timeout', () => { req.destroy(new Error('请求超时（' + timeout + ' ms）')); });
    req.on('error', e => {
      const code = (e && (e.code || '')) || '';
      const certErr = /CERT|UNABLE_TO_VERIFY|SELF_SIGNED|ERR_TLS/i.test(code + ' ' + ((e && e.message) || ''));
      const msg = certErr
        ? 'SSL 证书校验未通过：' + ((e && e.message) || code) + '（如需自签/私有 CA，请选择「忽略证书错误」或在下方粘贴 CA 证书）'
        : ((e && e.message) || '请求失败');
      done({ error: msg });
    });
    if (url.protocol === 'https:') {
      req.on('socket', sock => {
        sock.on('secureConnect', () => {
          try {
            const info = tlsInfo || {};
            if (sock.getProtocol) info.protocol = sock.getProtocol();
            if (sock.getCipher) info.cipher = (sock.getCipher() || {}).name || '';
            const cert = sock.getPeerCertificate ? sock.getPeerCertificate(true) : null;
            if (cert && cert.subject) {
              const cn = o => (o ? (o.CN || o.O || '') : '');
              info.cert = {
                subject: cn(cert.subject),
                issuer: cn(cert.issuer),
                validFrom: cert.valid_from || '',
                validTo: cert.valid_to || '',
                serial: cert.serialNumber || '',
                fingerprint: cert.fingerprint256 || cert.fingerprint || ''
              };
              const chain = [];
              let node = cert;
              for (let i = 0; node && node.subject && i < 8; i++) {
                chain.push(node.subject.CN || node.subject.O || '(unknown)');
                if (!node.issuerCertificate || node.issuerCertificate === node) break;
                node = node.issuerCertificate;
              }
              info.chain = chain;
            }
            tlsInfo = info;
          } catch (e) { }
        });
      });
    }
    if (body) req.write(body);
    req.end();
  }

  return new Promise(resolve => {
    const method = String(opts.method || 'GET').toUpperCase();
    once(String(opts.url || '').trim(), method, baseHeaders, String(opts.body || ''), 0, resolve);
  });
}

function readBody(req, limitBytes) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', c => {
      size += c.length;
      if (size > (limitBytes || 60 * 1024 * 1024)) { reject(new Error('请求体过大')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

/* OAuth 回调结果页 */
function callbackPage(ok, title, detail) {
  const color = ok ? '#0f9d58' : '#b42318';
  const mark = ok ? '✓' : '!';
  return '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><title>' + title + '</title>' +
    '<style>body{margin:0;font-family:-apple-system,"Segoe UI","Microsoft YaHei",sans-serif;background:#f4f6fb;color:#101828;display:flex;align-items:center;justify-content:center;min-height:100vh}' +
    '.box{background:#fff;border-radius:16px;box-shadow:0 12px 40px rgba(16,24,40,.12);padding:36px 40px;max-width:520px;text-align:center}' +
    '.mark{width:56px;height:56px;border-radius:50%;background:' + color + ';color:#fff;font-size:30px;line-height:56px;margin:0 auto 18px}' +
    'h1{font-size:20px;margin:0 0 10px}p{color:#475467;line-height:1.8;margin:0 0 18px;font-size:14px}' +
    'a{display:inline-block;background:#2f6bff;color:#fff;text-decoration:none;padding:10px 18px;border-radius:10px;font-size:14px}</style></head>' +
    '<body><div class="box"><div class="mark">' + mark + '</div><h1>' + title + '</h1><p>' + detail + '</p>' +
    '<a href="#" onclick="window.close();return false;">已了解，关闭页面</a></div>' +
    '<script>setTimeout(function(){try{window.close()}catch(e){}},1500)</script></body></html>';
}

function startServer(opts) {
  const appDir = path.resolve(opts.appDir);
  const appRoot = path.resolve(opts.appRoot || path.dirname(appDir));
  const dataDir = path.resolve(opts.dataDir);
  const onOpenFolder = opts.onOpenFolder || (() => { });
  const onPickFolder = opts.onPickFolder || (async () => '');
  const onPickSources = opts.onPickSources || (async () => []);
  const onSaveFile = opts.onSaveFile || (async () => '');
  const onPickRoot = opts.onPickRoot || (async () => '');
  const onOpenPath = opts.onOpenPath || (() => { });
  const onOpenUrl = opts.onOpenUrl || (() => '');
  const version = opts.version || '1.0.0';
  const backup = opts.backup || null;
  const dataFile = path.join(dataDir, 'data.json');
  /* 工作周报独立存储：单独文件 weekly.json，与 data.json 一起随网盘备份同步 */
  const weeklyFile = path.join(dataDir, 'weekly.json');
  const pictureDir = path.join(dataDir, 'picture');
  ensureDir(pictureDir);

  /* 发布包根目录：环境变量 > config/release.json > 程序目录/发布版本 */
  const releaseConfigFile = path.join(appRoot, 'config', 'release.json');
  const defaultReleaseRoot = path.join(appRoot, '发布版本');
  function configuredReleaseRoot() {
    if (process.env.PM_RELEASE_ROOT) return path.resolve(process.env.PM_RELEASE_ROOT);
    const cfg = readJson(releaseConfigFile);
    if (cfg && cfg.root) return path.resolve(appRoot, String(cfg.root));
    return defaultReleaseRoot;
  }
  let releaseRoot = configuredReleaseRoot();
  function releaseInfo() {
    const exists = fs.existsSync(releaseRoot);
    const writable = isWritable(releaseRoot);
    const cfg = readJson(releaseConfigFile);
    return {
      native: true,
      supported: true,
      configured: !!(cfg && cfg.root) || !!process.env.PM_RELEASE_ROOT,
      root: releaseRoot,
      name: path.basename(releaseRoot),
      defaultRoot: defaultReleaseRoot,
      exists: exists,
      writable: writable,
      error: writable ? '' : '发布目录不可写，请重新设置'
    };
  }
  function setReleaseRoot(next) {
    const val = String(next || '').trim();
    const target = val ? path.resolve(val) : defaultReleaseRoot;
    ensureDir(target);
    if (!isWritable(target)) throw new Error('该目录不可写：' + target);
    ensureDir(path.dirname(releaseConfigFile));
    const cfg = readJson(releaseConfigFile) || {};
    cfg.root = target;
    writeJsonAtomic(releaseConfigFile, cfg);
    releaseRoot = target;
    return releaseInfo();
  }
  function versionDir(relPath) {
    const segs = safeRel(relPath);
    if (!segs.length) throw new Error('缺少版本目录');
    const full = joinUnder(releaseRoot, segs);
    if (!fs.existsSync(full) || !fs.statSync(full).isDirectory()) throw new Error('版本目录不存在：' + segs.join('/'));
    return full;
  }
  function packageDir(relPath) {
    const d = path.join(versionDir(relPath), 'package');
    return d;
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const pathname = decodeURIComponent(url.pathname);

    try {
      /* ---------- API ---------- */
      if (pathname === '/api/meta') {
        return send(res, 200, JSON.stringify({
          native: true,
          version: version,
          dataPath: dataFile,
          dataDir: dataDir,
          folderName: path.basename(dataDir)
        }));
      }
      if (pathname === '/api/data' && req.method === 'GET') {
        if (!fs.existsSync(dataFile)) return send(res, 200, 'null');
        const data = readJson(dataFile);
        return send(res, 200, JSON.stringify(data));
      }
      if (pathname === '/api/data' && (req.method === 'PUT' || req.method === 'POST')) {
        const buf = await readBody(req);
        const obj = JSON.parse(buf.toString('utf8'));
        if (!obj || !Array.isArray(obj.projects)) return send(res, 400, JSON.stringify({ error: '数据格式不正确' }));
        writeJsonAtomic(dataFile, obj);
        return send(res, 200, JSON.stringify({ ok: true, savedAt: new Date().toISOString() }));
      }
      /* 工作周报：独立文件 weekly.json，随 data 目录一起进入网盘备份 */
      if (pathname === '/api/weekly' && req.method === 'GET') {
        if (!fs.existsSync(weeklyFile)) return send(res, 200, 'null');
        try {
          return send(res, 200, JSON.stringify(readJson(weeklyFile)));
        } catch (e) {
          return send(res, 200, 'null');
        }
      }
      if (pathname === '/api/weekly' && (req.method === 'PUT' || req.method === 'POST')) {
        const buf = await readBody(req);
        let obj = null;
        try { obj = JSON.parse(buf.toString('utf8')); } catch (e) { obj = null; }
        if (!obj || !Array.isArray(obj.reports)) return send(res, 400, JSON.stringify({ error: '周报数据格式不正确' }));
        writeJsonAtomic(weeklyFile, obj);
        return send(res, 200, JSON.stringify({ ok: true, savedAt: new Date().toISOString() }));
      }
      /* 导出文件另存：弹出系统保存对话框，用户自选目录 */
      if (pathname === '/api/weekly/export' && req.method === 'POST') {
        const buf = await readBody(req);
        let body = {};
        try { body = JSON.parse(buf.toString('utf8') || '{}'); } catch (e) { body = {}; }
        const m = /^data:[^;]+;base64,(.*)$/i.exec(body.dataUrl || '');
        if (!m) return send(res, 400, JSON.stringify({ error: '文件内容不正确' }));
        let savedPath = '';
        try {
          savedPath = await onSaveFile(String(body.name || '导出文件.xlsx'), m[1]);
        } catch (e) {
          return send(res, 500, JSON.stringify({ error: (e && e.message) || '保存失败' }));
        }
        return send(res, 200, JSON.stringify({ ok: !!savedPath, canceled: !savedPath, path: savedPath }));
      }
      if (pathname === '/api/image' && req.method === 'POST') {
        const buf = await readBody(req);
        const body = JSON.parse(buf.toString('utf8'));
        const m = /^data:(image\/[a-z0-9.+-]+);base64,(.*)$/i.exec(body.dataUrl || '');
        if (!m) return send(res, 400, JSON.stringify({ error: '图片格式不正确' }));
        const extMap = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };
        const ext = extMap[m[1].toLowerCase()] || 'png';
        const base = String(body.name || 'img').replace(/\.[^.]+$/, '').replace(/[^\w\u4e00-\u9fa5-]/g, '').slice(0, 24) || 'img';
        const seg = (s) => String(s || '').replace(/[\\/:*?"<>|\s]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || '未命名';
        const subDirs = [seg(body.project || '未归属项目'), seg(body.requirement || '未命名需求')];
        const category = seg(body.category || '附件');
        const name = category + '_' + base + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5) + '.' + ext;
        const dir = path.join(dataDir, 'files', ...subDirs);
        ensureDir(dir);
        fs.writeFileSync(path.join(dir, name), Buffer.from(m[2], 'base64'));
        const relSegs = ['data', 'files'].concat(subDirs, [name]);
        return send(res, 200, JSON.stringify({ name: body.name || name, url: relSegs.map(encodeURIComponent).join('/') }));
      }
      if (pathname === '/api/open-folder' && req.method === 'POST') {
        onOpenFolder(dataDir);
        return send(res, 200, JSON.stringify({ ok: true, dir: dataDir }));
      }
      /* 选择本机文件夹（桌面版原生对话框） */
      if (pathname === '/api/pick-folder' && req.method === 'POST') {
        let picked = '';
        try { picked = await onPickFolder(); } catch (e) { picked = ''; }
        return send(res, 200, JSON.stringify({ ok: !!picked, path: picked || '' }));
      }
      /* 打开任意本机文件夹（仅允许存在的目录） */
      if (pathname === '/api/open-path' && req.method === 'POST') {
        const buf = await readBody(req);
        let body = {};
        try { body = JSON.parse(buf.toString('utf8') || '{}'); } catch (e) { body = {}; }
        const target = String(body.path || '').trim();
        if (!target) return send(res, 400, JSON.stringify({ error: '缺少路径' }));
        if (!fs.existsSync(target) || !fs.statSync(target).isDirectory()) {
          return send(res, 404, JSON.stringify({ error: '文件夹不存在或无法访问' }));
        }
        const err = await onOpenPath(target);
        if (err) return send(res, 500, JSON.stringify({ error: String(err) }));
        return send(res, 200, JSON.stringify({ ok: true, path: target }));
      }
      /* 用系统默认浏览器打开链接（仅 http / https） */
      if (pathname === '/api/open-url' && req.method === 'POST') {
        const buf = await readBody(req, 64 * 1024);
        let body = {};
        try { body = JSON.parse(buf.toString('utf8') || '{}'); } catch (e) { body = {}; }
        const url = String(body.url || '').trim();
        if (!/^https?:\/\/[^\s]+$/i.test(url)) return send(res, 400, JSON.stringify({ error: '只支持 http / https 链接' }));
        const err = await onOpenUrl(url);
        if (err) return send(res, 500, JSON.stringify({ error: String(err) }));
        return send(res, 200, JSON.stringify({ ok: true, url: url }));
      }
      /* ---------- 版本发布：本地发布包 ---------- */
      if (pathname === '/api/release/config' && req.method === 'GET') {
        return send(res, 200, JSON.stringify(releaseInfo()));
      }
      if (pathname === '/api/release/config' && req.method === 'POST') {
        const buf = await readBody(req, 1024 * 1024);
        let body = {};
        try { body = JSON.parse(buf.toString('utf8') || '{}'); } catch (e) { return send(res, 400, JSON.stringify({ error: '请求格式不正确' })); }
        try { return send(res, 200, JSON.stringify(setReleaseRoot(body.root))); }
        catch (e) { return send(res, 400, JSON.stringify({ error: (e && e.message) || '保存失败' })); }
      }
      if (pathname === '/api/release/pick-root' && req.method === 'POST') {
        let picked = '';
        try { picked = await onPickRoot(); } catch (e) { picked = ''; }
        if (!picked) return send(res, 200, JSON.stringify({ ok: false, canceled: true, info: releaseInfo() }));
        try { return send(res, 200, JSON.stringify(Object.assign({ ok: true }, setReleaseRoot(picked)))); }
        catch (e) { return send(res, 400, JSON.stringify({ error: (e && e.message) || '目录不可用' })); }
      }
      if (pathname === '/api/release/pick-source' && req.method === 'POST') {
        const buf = await readBody(req, 1024 * 1024);
        let body = {};
        try { body = JSON.parse(buf.toString('utf8') || '{}'); } catch (e) { body = {}; }
        const mode = body.mode === 'folder' ? 'folder' : 'files';
        let picked = null;
        try { picked = await onPickSources(mode); } catch (e) { picked = null; }
        if (!picked) return send(res, 200, JSON.stringify({ ok: false, canceled: true, paths: [], path: '' }));
        if (mode === 'folder') {
          const p = String(picked.path || picked || '');
          if (!p) return send(res, 200, JSON.stringify({ ok: false, canceled: true, paths: [], path: '' }));
          let st = null;
          try { st = fs.statSync(p); } catch (e) { st = null; }
          if (!st || !st.isDirectory()) return send(res, 400, JSON.stringify({ error: '选择的文件夹不可用' }));
          return send(res, 200, JSON.stringify({ ok: true, mode: 'folder', path: p, name: path.basename(p) }));
        }
        const arr = Array.isArray(picked.paths) ? picked.paths : (Array.isArray(picked) ? picked : []);
        const files = [];
        for (const p of arr) {
          const s = fileStat(p);
          if (s) files.push({ name: path.basename(p), path: p, size: s.size });
        }
        return send(res, 200, JSON.stringify({ ok: files.length > 0, mode: 'files', paths: files }));
      }
      if (pathname === '/api/release/create' && req.method === 'POST') {
        const buf = await readBody(req, 300 * 1024 * 1024);
        let body = {};
        try { body = JSON.parse(buf.toString('utf8') || '{}'); } catch (e) { return send(res, 400, JSON.stringify({ error: '请求格式不正确' })); }
        const relPath = safeRelText(body.relPath);
        if (!relPath) return send(res, 400, JSON.stringify({ error: '缺少版本目录' }));
        if (!releaseInfo().writable) return send(res, 400, JSON.stringify({ error: '发布目录不可写，请先在设置页设置' }));
        const segs = safeRel(relPath);
        const targetDir = joinUnder(releaseRoot, segs);
        if (fs.existsSync(targetDir)) return send(res, 409, JSON.stringify({ error: '版本目录已存在：' + relPath }));
        ensureDir(targetDir);
        const pkg = path.join(targetDir, 'package');
        ensureDir(pkg);
        const done = [];
        try {
          for (const it of (body.items || [])) {
            const kind = it && it.kind;
            if (kind === 'file' || kind === 'path-file') {
              const src = String(it.path || '');
              const st = fileStat(src);
              if (!st) throw new Error('源文件不存在：' + src);
              const name = uniqueName(pkg, path.basename(src));
              fs.copyFileSync(src, path.join(pkg, name));
              done.push({ name: name, rel: name, size: st.size });
            } else if (kind === 'folder' || kind === 'path-folder') {
              const src = String(it.path || '');
              if (!fs.existsSync(src) || !fs.statSync(src).isDirectory()) throw new Error('源文件夹不存在：' + src);
              const name = uniqueName(pkg, it.name || path.basename(src));
              copyDirRecursive(src, path.join(pkg, name));
              done.push({ name: name, rel: name, size: 0 });
            } else if (kind === 'upload') {
              const targetRel = safeRelText(it.targetRel || it.name || '文件');
              if (!targetRel) throw new Error('上传文件缺少名称');
              const target = joinUnder(pkg, safeRel(targetRel));
              ensureDir(path.dirname(target));
              fs.writeFileSync(target, decodeUpload(it.data));
              const st = fileStat(target);
              done.push({ name: path.basename(target), rel: targetRel, size: st ? st.size : 0 });
            }
          }
        } catch (e) {
          try { fs.rmSync(targetDir, { recursive: true, force: true }); } catch (e2) { }
          return send(res, 400, JSON.stringify({ error: (e && e.message) || '创建发布包失败' }));
        }
        const files = listReleasePackage(targetDir);
        return send(res, 200, JSON.stringify({
          ok: true, relPath: relPath, path: targetDir,
          files: files, totalSize: files.reduce((s, f) => s + f.size, 0)
        }));
      }
      if (pathname === '/api/release/tree' && req.method === 'POST') {
        const buf = await readBody(req, 1024 * 1024);
        let body = {};
        try { body = JSON.parse(buf.toString('utf8') || '{}'); } catch (e) { body = {}; }
        try {
          const vdir = versionDir(body.relPath);
          const files = listReleasePackage(vdir);
          return send(res, 200, JSON.stringify({ ok: true, files: files, totalSize: files.reduce((s, f) => s + f.size, 0), path: vdir }));
        } catch (e) { return send(res, 404, JSON.stringify({ error: (e && e.message) || '版本目录不存在' })); }
      }
      if (pathname === '/api/release/matches' && req.method === 'POST') {
        const buf = await readBody(req, 1024 * 1024);
        let body = {};
        try { body = JSON.parse(buf.toString('utf8') || '{}'); } catch (e) { body = {}; }
        try {
          const files = listReleasePackage(versionDir(body.relPath));
          const names = Array.isArray(body.names) ? body.names : [];
          const out = {};
          names.forEach(n => {
            const low = String(n || '').toLowerCase();
            out[n] = files.filter(f => String(f.name || '').toLowerCase() === low)
              .map(f => ({ rel: f.rel, size: f.size, mtime: f.mtime }));
          });
          return send(res, 200, JSON.stringify({ ok: true, matches: out }));
        } catch (e) { return send(res, 404, JSON.stringify({ error: (e && e.message) || '版本目录不存在' })); }
      }
      if (pathname === '/api/release/replace' && req.method === 'POST') {
        const buf = await readBody(req, 300 * 1024 * 1024);
        let body = {};
        try { body = JSON.parse(buf.toString('utf8') || '{}'); } catch (e) { return send(res, 400, JSON.stringify({ error: '请求格式不正确' })); }
        let vdir = null, pkg = null;
        try { vdir = versionDir(body.relPath); pkg = packageDir(body.relPath); } catch (e) { return send(res, 404, JSON.stringify({ error: e.message })); }
        const stamp = String(body.stamp || '').replace(/[^\w-]/g, '').slice(0, 40) || String(Date.now());
        const mode = body.mode === 'append' ? 'append' : 'replace';
        const replaced = [];
        try {
          for (const it of (body.items || [])) {
            const targetRel = safeRelText(it.targetRel || it.name || '');
            if (!targetRel) throw new Error('目标文件路径为空');
            const target = joinUnder(pkg, safeRel(targetRel));
            const existedStat = fileStat(target);
            const exists = !!existedStat;
            const append = mode === 'append' || !!it.append;
            if (!append && !exists) throw new Error('目标文件不存在：' + targetRel);
            if (append && exists && !it.overwrite) throw new Error('目标文件已存在：' + targetRel);
            if (exists) {
              const backup = joinUnder(vdir, ['_history', stamp].concat(safeRel(targetRel)));
              ensureDir(path.dirname(backup));
              fs.copyFileSync(target, backup);
            }
            ensureDir(path.dirname(target));
            const src = it.path ? String(it.path) : '';
            if (src) {
              if (path.resolve(src) === path.resolve(target)) throw new Error('源文件与发布包内目标文件相同：' + targetRel);
              const st = fileStat(src);
              if (!st) throw new Error('源文件不存在：' + src);
              const tmp = target + '.new-' + Date.now();
              fs.copyFileSync(src, tmp);
              fs.copyFileSync(tmp, target);
              try { fs.unlinkSync(tmp); } catch (e) { }
            } else {
              const tmp = target + '.new-' + Date.now();
              fs.writeFileSync(tmp, decodeUpload(it.data));
              fs.copyFileSync(tmp, target);
              try { fs.unlinkSync(tmp); } catch (e) { }
            }
            const st = fileStat(target) || { size: 0, mtime: 0 };
            replaced.push({
              name: path.basename(target), targetRel: targetRel,
              size: st.size, beforeSize: exists ? existedStat.size : 0,
              action: exists ? 'replace' : 'add'
            });
          }
        } catch (e) {
          return send(res, 400, JSON.stringify({ error: (e && e.message) || '替换文件失败' }));
        }
        const files = listReleasePackage(vdir);
        return send(res, 200, JSON.stringify({
          ok: true, files: files, replaced: replaced,
          totalSize: files.reduce((s, f) => s + f.size, 0)
        }));
      }
      if (pathname === '/api/release/write' && req.method === 'POST') {
        const buf = await readBody(req, 20 * 1024 * 1024);
        let body = {};
        try { body = JSON.parse(buf.toString('utf8') || '{}'); } catch (e) { return send(res, 400, JSON.stringify({ error: '请求格式不正确' })); }
        if (['README.txt', 'release.json'].indexOf(body.name) < 0) return send(res, 400, JSON.stringify({ error: '不允许写入该文件' }));
        try {
          const vdir = versionDir(body.relPath);
          const text = (body.bom ? '\ufeff' : '') + String(body.content || '');
          fs.writeFileSync(path.join(vdir, body.name), text, 'utf8');
          return send(res, 200, JSON.stringify({ ok: true, path: path.join(vdir, body.name) }));
        } catch (e) { return send(res, 400, JSON.stringify({ error: (e && e.message) || '写入失败' })); }
      }
      if (pathname === '/api/release/remove' && req.method === 'POST') {
        const buf = await readBody(req, 1024 * 1024);
        let body = {};
        try { body = JSON.parse(buf.toString('utf8') || '{}'); } catch (e) { body = {}; }
        try {
          const vdir = versionDir(body.relPath);
          if (body.deleteFiles) fs.rmSync(vdir, { recursive: true, force: true });
          return send(res, 200, JSON.stringify({ ok: true, deleted: !!body.deleteFiles }));
        } catch (e) { return send(res, 400, JSON.stringify({ error: (e && e.message) || '删除失败' })); }
      }
      if (pathname === '/api/release/open' && req.method === 'POST') {
        const buf = await readBody(req, 1024 * 1024);
        let body = {};
        try { body = JSON.parse(buf.toString('utf8') || '{}'); } catch (e) { body = {}; }
        try {
          const vdir = versionDir(body.relPath);
          const err = await onOpenPath(vdir);
          if (err) return send(res, 500, JSON.stringify({ error: String(err) }));
          return send(res, 200, JSON.stringify({ ok: true, path: vdir }));
        } catch (e) { return send(res, 404, JSON.stringify({ error: (e && e.message) || '版本目录不存在' })); }
      }

      if (pathname === '/api/health') return send(res, 200, JSON.stringify({ ok: true }));

      /* ---------- 常用工具：TCP 直连 ---------- */
      if (pathname === '/api/tool/tcp' && req.method === 'POST') {
        const buf = await readBody(req, 1024 * 1024);
        let body = {};
        try { body = JSON.parse(buf.toString('utf8') || '{}'); } catch (e) { return send(res, 400, JSON.stringify({ error: '请求格式不正确' })); }
        const host = String(body.host || '').trim();
        const port = Number(body.port) || 0;
        if (!host) return send(res, 400, JSON.stringify({ error: '请填写主机或 IP' }));
        if (!port) return send(res, 400, JSON.stringify({ error: '请填写端口' }));
        let payload = Buffer.alloc(0);
        try { payload = Buffer.from(String(body.dataHex || ''), 'hex'); } catch (e) { payload = Buffer.alloc(0); }
        const result = await tcpProbe(host, port, payload,
          Math.min(Math.max(Number(body.timeout) || 3000, 200), 30000),
          Math.min(Math.max(Number(body.idle) || 600, 100), 10000));
        return send(res, 200, JSON.stringify(result));
      }

      /* ---------- 常用工具：HTTP / HTTPS 代理 ---------- */
      if (pathname === '/api/tool/http' && req.method === 'POST') {
        const buf = await readBody(req, 4 * 1024 * 1024);
        let body = {};
        try { body = JSON.parse(buf.toString('utf8') || '{}'); } catch (e) { return send(res, 400, JSON.stringify({ error: '请求格式不正确' })); }
        const result = await httpProbe(body);
        return send(res, 200, JSON.stringify(result));
      }

      /* ---------- 百度网盘备份 ---------- */
      if (pathname === '/api/backup/status') {
        if (!backup) return send(res, 200, JSON.stringify({ supported: false }));
        return send(res, 200, JSON.stringify(backup.getInfo()));
      }
      if (pathname === '/api/backup/config' && req.method === 'POST') {
        if (!backup) return send(res, 400, JSON.stringify({ error: '当前版本不支持云端备份' }));
        const buf = await readBody(req, 1024 * 1024);
        let body = {};
        try { body = JSON.parse(buf.toString('utf8') || '{}'); } catch (e) { return send(res, 400, JSON.stringify({ error: '请求格式不正确' })); }
        try {
          const info = backup.updateConfig(body);
          return send(res, 200, JSON.stringify({ ok: true, info: info }));
        } catch (e) {
          return send(res, 400, JSON.stringify({ error: (e && e.message) || '保存失败' }));
        }
      }
      if (pathname === '/api/backup/auth' && req.method === 'POST') {
        if (!backup) return send(res, 400, JSON.stringify({ error: '当前版本不支持云端备份' }));
        try {
          return send(res, 200, JSON.stringify(backup.startAuth()));
        } catch (e) {
          return send(res, 400, JSON.stringify({ error: (e && e.message) || '无法开始授权' }));
        }
      }
      if (pathname === '/api/baidu/callback' && req.method === 'GET') {
        let page = '';
        try {
          if (!backup) throw new Error('当前版本不支持云端备份');
          await backup.handleCallback({
            code: url.searchParams.get('code') || '',
            error: url.searchParams.get('error') || '',
            error_description: url.searchParams.get('error_description') || ''
          });
          page = callbackPage(true, '授权成功', '已把百度网盘授权信息加密保存到本机，可以关闭此页面并返回 WorkLedger。');
        } catch (e) {
          page = callbackPage(false, '授权失败', (e && e.message) || '未知错误');
        }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        return res.end(page);
      }
      if (pathname === '/api/backup/test' && req.method === 'POST') {
        if (!backup) return send(res, 400, JSON.stringify({ error: '当前版本不支持云端备份' }));
        try {
          const r = await backup.testConnection();
          return send(res, 200, JSON.stringify(r));
        } catch (e) {
          return send(res, 400, JSON.stringify({ error: (e && e.message) || '连接测试失败' }));
        }
      }
      if (pathname === '/api/backup/run' && req.method === 'POST') {
        if (!backup) return send(res, 400, JSON.stringify({ error: '当前版本不支持云端备份' }));
        try {
          const r = await backup.runBackup({ reason: 'manual', force: true });
          return send(res, 200, JSON.stringify(r));
        } catch (e) {
          return send(res, 400, JSON.stringify({ error: (e && e.message) || '备份失败' }));
        }
      }
      if (pathname === '/api/backup/open-config' && req.method === 'POST') {
        if (!backup) return send(res, 400, JSON.stringify({ error: '当前版本不支持云端备份' }));
        if (onOpenFolder) onOpenFolder(backup.paths.configDir);
        return send(res, 200, JSON.stringify({ ok: true, dir: backup.paths.configDir }));
      }

      /* ---------- 凭证图片回读 ---------- */
      let filePath = null;
      if (pathname.startsWith('/data/picture/')) {
        const name = path.basename(pathname);
        filePath = path.join(pictureDir, name);
      } else if (pathname.startsWith('/data/files/')) {
        const filesRoot = path.join(dataDir, 'files');
        const rel = pathname.slice('/data/files/'.length);
        filePath = path.join(filesRoot, rel);
        if (!filePath.startsWith(filesRoot)) return send(res, 403, 'Forbidden', 'text/plain');
      } else {
        /* ---------- 静态资源 ---------- */
        const rel = pathname === '/' ? '/index.html' : pathname;
        const safe = path.normalize(rel).replace(/^([/\\])+/, '');
        filePath = path.join(appDir, safe);
        if (!filePath.startsWith(appDir)) return send(res, 403, 'Forbidden', 'text/plain');
      }

      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        return send(res, 404, 'Not Found', 'text/plain; charset=utf-8');
      }
      const ext = path.extname(filePath).toLowerCase();
      const mime = MIME[ext] || 'application/octet-stream';
      const noCache = ['.html', '.js', '.css', '.json'].includes(ext);
      res.writeHead(200, {
        'Content-Type': mime,
        'Cache-Control': noCache ? 'no-store' : 'public, max-age=86400'
      });
      fs.createReadStream(filePath).pipe(res);
    } catch (e) {
      console.warn('[server]', e && e.message);
      try { send(res, 500, JSON.stringify({ error: (e && e.message) || '服务器错误' })); } catch (e2) { }
    }
  });

  return new Promise((resolve, reject) => {
    let attempt = 0;
    const basePort = Number(opts.port) || 17897;
    const tryListen = () => {
      const port = basePort + attempt;
      server.once('error', err => {
        if (err && err.code === 'EADDRINUSE' && attempt < 5) { attempt++; setTimeout(tryListen, 120); }
        else reject(err);
      });
      server.listen(port, '127.0.0.1', () => {
        resolve({
          port: port,
          baseUrl: 'http://127.0.0.1:' + port,
          dataDir: dataDir,
          close: () => new Promise(r => server.close(() => r()))
        });
      });
    };
    tryListen();
  });
}

module.exports = { startServer, resolveDataDir };
