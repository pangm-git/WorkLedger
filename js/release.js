/* ============================================================
 * WorkLedger · 发布包文件层
 * - 桌面版：走本地服务 /api/release/*，可直接打开资源管理器
 * - 浏览器版：使用 File System Access 授权一个发布包根目录
 * - 数据层只存发布记录，发布包文件不写入 data.json
 * ============================================================ */
window.ReleaseFS = (function () {
  'use strict';

  var DB_NAME = 'projectmanage_fs';
  var IDB_STORE = 'kv';
  var ROOT_KEY = 'releaseRootDir';
  var S = {
    native: false,
    loaded: false,
    supported: true,
    configured: false,
    root: '',
    name: '',
    defaultRoot: '',
    writable: false,
    permission: '',
    error: '',
    handle: null
  };

  function storeReady() { return !!(window.Store && window.Store.S); }
  function isNative() { return !!(storeReady() && Store.S.native); }
  function nowStamp() {
    var d = new Date(), p = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '_' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
  }
  function seg(s, max) {
    return String(s || '未命名').replace(/[\\/:*?"<>|]+/g, '_').replace(/\s+/g, '_').replace(/^_+|_+$/g, '').slice(0, max || 40) || '未命名';
  }
  function normalizeRel(rel) {
    return String(rel || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').split('/').filter(function (x) { return x && x !== '.' && x !== '..'; }).join('/');
  }
  function cleanInfo(j) {
    S.native = !!j.native;
    S.loaded = true;
    S.supported = j.supported !== false;
    S.configured = !!j.configured;
    S.root = j.root || '';
    S.name = j.name || (S.root ? S.root.split(/[\\/]/).pop() : '');
    S.defaultRoot = j.defaultRoot || '';
    S.writable = !!j.writable;
    S.permission = j.permission || '';
    S.error = j.error || '';
    return info();
  }
  function info() {
    return {
      native: S.native, loaded: S.loaded, supported: S.supported, configured: S.configured,
      root: S.root, name: S.name, defaultRoot: S.defaultRoot, writable: S.writable,
      permission: S.permission, error: S.error
    };
  }
  function absPath(rel) {
    rel = normalizeRel(rel);
    if (!S.root) return rel;
    var root = S.root.replace(/[\\/]+$/, '');
    return root + (S.native ? '\\' : '/') + rel.replace(/\//g, S.native ? '\\' : '/');
  }
  function displayPath(rel) {
    rel = normalizeRel(rel);
    if (S.native && S.root) return absPath(rel);
    return (S.name ? S.name + '/' : '') + rel;
  }

  async function fetchJson(url, opts) {
    var r = await fetch(url, opts || {});
    var j = null;
    try { j = await r.json(); } catch (e) { j = null; }
    if (!r.ok) throw new Error((j && j.error) || ('HTTP ' + r.status));
    return j || {};
  }

  /* ---------------- IndexedDB ---------------- */
  function openDB() {
    return new Promise(function (resolve, reject) {
      var req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = function () {
        if (!req.result.objectStoreNames.contains(IDB_STORE)) req.result.createObjectStore(IDB_STORE);
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('无法打开本地数据库')); };
    });
  }
  async function idbGet(key) {
    var db = await openDB();
    return new Promise(function (resolve) {
      var tx = db.transaction(IDB_STORE, 'readonly');
      var req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = function () { resolve(req.result || null); };
      req.onerror = function () { resolve(null); };
      tx.oncomplete = function () { try { db.close(); } catch (e) { } };
    });
  }
  async function idbSet(key, val) {
    var db = await openDB();
    return new Promise(function (resolve, reject) {
      var tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(val, key);
      tx.oncomplete = function () { try { db.close(); } catch (e) { } resolve(true); };
      tx.onerror = function () { try { db.close(); } catch (e) { } reject(tx.error || new Error('本地存储失败')); };
    });
  }
  async function idbDel(key) {
    var db = await openDB();
    return new Promise(function (resolve) {
      var tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(key);
      tx.oncomplete = function () { try { db.close(); } catch (e) { } resolve(true); };
      tx.onerror = function () { try { db.close(); } catch (e) { } resolve(false); };
    });
  }

  /* ---------------- 浏览器目录句柄 ---------------- */
  async function browserPermission(handle) {
    if (!handle) return '';
    try {
      if (handle.queryPermission) return await handle.queryPermission({ mode: 'readwrite' });
      return 'granted';
    } catch (e) { return ''; }
  }
  async function getBrowserRoot() {
    if (S.handle) return S.handle;
    var h = await idbGet(ROOT_KEY);
    if (h) S.handle = h;
    return S.handle;
  }
  async function browserRefresh() {
    if (!window.showDirectoryPicker) {
      S.loaded = true; S.supported = false; S.configured = false; S.error = '当前浏览器不支持文件系统访问';
      return info();
    }
    var h = await getBrowserRoot();
    if (!h) {
      S.loaded = true; S.supported = true; S.configured = false; S.root = ''; S.name = ''; S.writable = false; S.permission = '';
      return info();
    }
    var p = await browserPermission(h);
    S.loaded = true; S.supported = true; S.configured = true; S.root = ''; S.name = h.name || '发布包目录'; S.permission = p; S.writable = p === 'granted';
    return info();
  }
  async function pickBrowserRoot() {
    if (!window.showDirectoryPicker) throw new Error('当前浏览器不支持选择本地文件夹，请使用桌面版');
    var h = await window.showDirectoryPicker({ id: 'projectmanage-release', mode: 'readwrite' });
    var p = await h.requestPermission({ mode: 'readwrite' });
    if (p !== 'granted') throw new Error('未获得发布包目录读写权限');
    S.handle = h;
    await idbSet(ROOT_KEY, h);
    S.configured = true; S.root = ''; S.name = h.name; S.writable = true; S.permission = p; S.error = '';
    return info();
  }
  async function ensureBrowserPermission() {
    var h = await getBrowserRoot();
    if (!h) throw new Error('还没有设置发布包目录，请先在设置页选择');
    var p = await browserPermission(h);
    if (p !== 'granted' && h.requestPermission) p = await h.requestPermission({ mode: 'readwrite' });
    if (p !== 'granted') throw new Error('发布包目录没有读写权限，请重新授权');
    S.handle = h; S.writable = true; S.permission = 'granted';
    return h;
  }
  async function dirAt(root, segs, create) {
    var cur = root, guard = 0;
    for (var i = 0; i < segs.length; i++) {
      if (!segs[i]) continue;
      if (guard++ > 20) throw new Error('目录层级过深');
      cur = await cur.getDirectoryHandle(segs[i], { create: !!create });
    }
    return cur;
  }
  async function writeBrowserFile(dir, name, file) {
    var fh = await dir.getFileHandle(name, { create: true });
    var w = await fh.createWritable();
    await w.write(file);
    await w.close();
  }
  async function readBrowserFile(dir, name) {
    var fh = await dir.getFileHandle(name);
    return await fh.getFile();
  }
  async function listBrowser(dir, prefix, out) {
    for await (var ent of dir.values()) {
      var rel = prefix ? prefix + '/' + ent.name : ent.name;
      if (ent.kind === 'file') {
        var f = await ent.getFile();
        out.push({ name: ent.name, rel: rel, size: f.size, mtime: f.lastModified || 0 });
      } else {
        await listBrowser(ent, rel, out);
      }
    }
    return out;
  }
  async function browserTree(relPath) {
    var root = await ensureBrowserPermission();
    var vdir = await dirAt(root, normalizeRel(relPath).split('/'), false);
    var pdir = await vdir.getDirectoryHandle('package', { create: false });
    var files = await listBrowser(pdir, '', []);
    var total = files.reduce(function (s, f) { return s + f.size; }, 0);
    return { files: files, totalSize: total };
  }
  async function browserRemove(relPath, deleteFiles) {
    relPath = normalizeRel(relPath);
    if (!deleteFiles) return { ok: true };
    var root = await ensureBrowserPermission();
    var segs = relPath.split('/');
    var parent = await dirAt(root, segs.slice(0, -1), false);
    await parent.removeEntry(segs[segs.length - 1], { recursive: true });
    return { ok: true };
  }
  async function browserWriteText(relPath, name, content, bom) {
    var root = await ensureBrowserPermission();
    var vdir = await dirAt(root, normalizeRel(relPath).split('/'), true);
    var text = bom ? '\ufeff' : '';
    await writeBrowserFile(vdir, name, new Blob([text + String(content || '')], { type: 'text/plain;charset=utf-8' }));
    return { ok: true };
  }

  /* 浏览器创建 / 追加 / 替换文件 */
  async function browserCreate(relPath, items, stamp, mode) {
    var root = await ensureBrowserPermission();
    relPath = normalizeRel(relPath);
    var segs = relPath.split('/');
    mode = mode || 'create';
    if (mode === 'create') {
      try { await dirAt(root, segs, false); throw new Error('版本目录已存在'); } catch (e) { if (String(e.message || e).indexOf('已存在') >= 0) throw new Error('版本目录已存在'); }
    } else {
      try { await dirAt(root, segs, false); } catch (e) { throw new Error('版本目录不存在：' + relPath); }
    }
    var vdir = await dirAt(root, segs, mode === 'create');
    var pdir = await vdir.getDirectoryHandle('package', { create: mode === 'create' });
    if (mode !== 'create') {
      try { pdir = await vdir.getDirectoryHandle('package', { create: false }); } catch (e) { throw new Error('发布包 package 目录不存在'); }
    }
    var out = [];
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      var target = normalizeRel(it.targetRel || it.name || '文件');
      if (target.indexOf('..') >= 0) throw new Error('文件路径不合法');
      var parts = target.split('/');
      var name = parts.pop();
      var dir = await dirAt(pdir, parts, true);
      var beforeSize = 0, action = 'add';
      if (mode === 'create') {
        try { await dir.getFileHandle(name); name = name.replace(/(\.[^.]+)?$/, '_' + (i + 1) + '$1'); } catch (e) { }
      }
      if (mode === 'replace' && !it.append) {
        var oldFile = null;
        try { oldFile = await readBrowserFile(dir, name); } catch (e) { oldFile = null; }
        if (!oldFile) throw new Error('目标文件不存在：' + target);
        beforeSize = oldFile.size || 0;
        action = 'replace';
        var bdir = await dirAt(vdir, ['_history', stamp].concat(parts), true);
        await writeBrowserFile(bdir, name, oldFile);
      }
      if ((mode === 'replace' || mode === 'append') && it.append) {
        try { await dir.getFileHandle(name); throw new Error('目标文件已存在：' + target); } catch (e) { if (String(e.message || e).indexOf('已存在') >= 0) throw e; }
        action = 'add';
      }
      await writeBrowserFile(dir, name, it.file);
      out.push({ name: name, targetRel: target, rel: (parts.length ? parts.join('/') + '/' : '') + name, size: (it.file && it.file.size) || 0, beforeSize: beforeSize, action: action });
    }
    if (mode !== 'create') {
      var full = await browserTree(relPath);
      return { ok: true, files: full.files, totalSize: full.totalSize, path: full.path, replaced: out };
    }
    return { ok: true, files: out };
  }

  /* ---------------- 对外 API ---------------- */
  async function refreshInfo() {
    if (isNative()) {
      try {
        var j = await fetchJson('/api/release/config', { cache: 'no-store' });
        return cleanInfo(j);
      } catch (e) {
        S.loaded = true; S.error = (e && e.message) || '读取发布目录失败';
        return info();
      }
    }
    return await browserRefresh();
  }
  async function pickRoot() {
    if (isNative()) {
      var j = await fetchJson('/api/release/pick-root', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      if (j && j.ok === false && j.canceled) return info();
      if (j && j.info && j.ok === false) return cleanInfo(j.info);
      return cleanInfo(j);
    }
    return await pickBrowserRoot();
  }
  async function setRoot(path) {
    if (isNative()) {
      var j = await fetchJson('/api/release/config', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ root: path || '' }) });
      return cleanInfo(j);
    }
    throw new Error('浏览器版请通过「选择目录」设置发布包根目录');
  }
  async function pickSources(mode) {
    if (!isNative()) throw new Error('请使用文件选择或拖拽文件');
    return await fetchJson('/api/release/pick-source', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: mode || 'files' })
    });
  }
  async function create(relPath, items) {
    if (isNative()) {
      return await fetchJson('/api/release/create', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ relPath: relPath, items: items })
      });
    }
    return await browserCreate(relPath, items, '', 'create');
  }
  async function tree(relPath) {
    if (isNative()) {
      return await fetchJson('/api/release/tree', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ relPath: relPath })
      });
    }
    return await browserTree(relPath);
  }
  async function match(relPath, names) {
    if (isNative()) {
      return await fetchJson('/api/release/matches', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ relPath: relPath, names: names })
      });
    }
    var t = await browserTree(relPath), out = {};
    (names || []).forEach(function (n) {
      var low = String(n || '').toLowerCase();
      out[n] = t.files.filter(function (f) { return String(f.name || '').toLowerCase() === low; })
        .map(function (f) { return { rel: f.rel, size: f.size, mtime: f.mtime }; });
    });
    return { matches: out };
  }
  async function replace(relPath, items, stamp, mode) {
    if (isNative()) {
      return await fetchJson('/api/release/replace', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ relPath: relPath, items: items, stamp: stamp, mode: mode || 'replace' })
      });
    }
    return await browserCreate(relPath, items, stamp, mode || 'replace');
  }
  async function writeText(relPath, name, content, bom) {
    if (isNative()) {
      return await fetchJson('/api/release/write', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ relPath: relPath, name: name, content: content, bom: !!bom })
      });
    }
    return await browserWriteText(relPath, name, content, bom);
  }
  async function remove(relPath, deleteFiles) {
    if (isNative()) {
      return await fetchJson('/api/release/remove', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ relPath: relPath, deleteFiles: !!deleteFiles })
      });
    }
    return await browserRemove(relPath, deleteFiles);
  }
  async function open(relPath) {
    if (!isNative()) return { ok: false, error: '浏览器版无法打开资源管理器，只能复制路径' };
    return await fetchJson('/api/release/open', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ relPath: relPath })
    });
  }
  async function openRoot() {
    if (!isNative() || !S.root) return { ok: false, error: '浏览器版无法打开资源管理器，只能复制路径' };
    return await fetchJson('/api/open-path', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: S.root })
    });
  }
  function fileToBase64(file) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () {
        var s = String(fr.result || '');
        resolve(s.indexOf(',') >= 0 ? s.slice(s.indexOf(',') + 1) : s);
      };
      fr.onerror = reject;
      fr.readAsDataURL(file);
    });
  }

  return {
    info: info,
    refreshInfo: refreshInfo,
    get infoCache() { return info(); },
    absPath: absPath,
    displayPath: displayPath,
    seg: seg,
    normalizeRel: normalizeRel,
    nowStamp: nowStamp,
    pickRoot: pickRoot,
    setRoot: setRoot,
    pickSources: pickSources,
    create: create,
    tree: tree,
    match: match,
    replace: replace,
    writeText: writeText,
    remove: remove,
    open: open,
    openRoot: openRoot,
    fileToBase64: fileToBase64,
    isNative: isNative
  };
})();
