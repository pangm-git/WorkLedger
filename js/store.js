/* ============================================================
 * WorkLedger · 数据层
 * 存储策略：
 *   1) 浏览器 localStorage 兜底（随时可用）
 *   2) 绑定本地 data 目录后，自动写入 data/data.json，图片写入 data/picture/
 * ============================================================ */
window.Store = (function () {
  'use strict';

  var LS_KEY = 'workledger_data';
  var IDB_NAME = 'workledger_fs';
  var IDB_STORE = 'kv';
  var DIR_KEY = 'dataDir';

  var S = {
    data: null,
    dirHandle: null,
    dirName: '',
    fsStatus: 'init',   // init | none | needPermission | ready | error | unsupported
    errMsg: '',
    lastSavedAt: null,
    isNew: true,
    native: false,      // 桌面版：通过本地服务读写，无需选择目录
    dataPath: '',
    listeners: []
  };

  /* ---------------- 桌面版存储 API ---------------- */
  async function detectNative() {
    try {
      var r = await fetch('/api/meta', { cache: 'no-store' });
      if (!r.ok) return null;
      var j = await r.json();
      if (j && j.native) {
        S.native = true;
        S.dataPath = j.dataPath || '';
        S.dirName = j.folderName || 'data';
        return j;
      }
    } catch (e) { }
    return null;
  }

  /* ---------------- 基础工具 ---------------- */
  function uid(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }
  function nowISO() { return new Date().toISOString(); }
  function pad(n) { return String(n).padStart(2, '0'); }
  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function addDays(iso, n) {
    var d = new Date(iso + 'T00:00:00');
    d.setDate(d.getDate() + n);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  /* ---------------- 工作日历与工时 ---------------- */
  var WT_DEFAULT = { amStart: '08:30', amEnd: '11:30', pmStart: '13:00', pmEnd: '17:30' };
  function timeToMin(t) {
    var m = /^(\d{1,2}):(\d{2})$/.exec(String(t || ''));
    if (!m) return null;
    var v = (+m[1]) * 60 + (+m[2]);
    return (v >= 0 && v < 1440) ? v : null;
  }
  function minToTime(m) {
    m = Math.max(0, Math.min(1439, Math.round(m)));
    return pad(Math.floor(m / 60)) + ':' + pad(m % 60);
  }
  function wtCfg() {
    var w = (S.data && S.data.settings && S.data.settings.workTime) || {};
    return {
      amStart: w.amStart || WT_DEFAULT.amStart,
      amEnd: w.amEnd || WT_DEFAULT.amEnd,
      pmStart: w.pmStart || WT_DEFAULT.pmStart,
      pmEnd: w.pmEnd || WT_DEFAULT.pmEnd
    };
  }
  function workHoursWith(start, end, cfg) {
    var s = timeToMin(start), e = timeToMin(end);
    if (s == null || e == null || e <= s) return 0;
    var ls = timeToMin(cfg.amEnd), le = timeToMin(cfg.pmStart);
    var mins = e - s;
    if (le > ls) {
      var ov = Math.min(e, le) - Math.max(s, ls);
      if (ov > 0) mins -= ov;
    }
    return Math.max(0, Math.round(mins / 60 * 100) / 100);
  }
  function addWorkHoursWith(start, hours, cfg) {
    var t = timeToMin(start);
    if (t == null || !(hours > 0)) return '';
    var left = Math.round(hours * 60), ls = timeToMin(cfg.amEnd), le = timeToMin(cfg.pmStart);
    var guard = 0;
    while (left > 0 && guard++ < 500) {
      if (le > ls && t >= ls && t < le) { t = le; continue; }
      var step = (le > ls && t < ls) ? Math.min(left, ls - t) : left;
      t += step; left -= step;
    }
    return minToTime(t);
  }
  function calOf() {
    var c = (S.data && S.data.settings && S.data.settings.calendar) || {};
    return {
      holidays: Array.isArray(c.holidays) ? c.holidays : [],
      workdays: Array.isArray(c.workdays) ? c.workdays : []
    };
  }
  function findCal(list, date) {
    for (var i = 0; i < list.length; i++) if (String(list[i].date).slice(0, 10) === date) return list[i];
    return null;
  }
  function holidayOf(date) { return findCal(calOf().holidays, date); }
  function makeupOf(date) { return findCal(calOf().workdays, date); }
  function isWorkday(date) {
    if (!date) return false;
    var d = String(date).slice(0, 10);
    if (makeupOf(d)) return true;
    if (holidayOf(d)) return false;
    var day = new Date(d + 'T00:00:00').getDay();
    return day !== 0 && day !== 6;
  }
  function addWorkdays(start, n) {
    if (!start) return '';
    var need = Math.max(1, Math.ceil(n || 1));
    var d = String(start).slice(0, 10), guard = 0;
    while (guard++ < 2000) {
      if (isWorkday(d)) {
        need--;
        if (need === 0) return d;
      }
      d = addDays(d, 1);
    }
    return d;
  }
  function workdaysBetween(a, b) {
    if (!a || !b) return 0;
    var d = String(a).slice(0, 10), end = String(b).slice(0, 10);
    if (d > end) return 0;
    var n = 0, guard = 0;
    while (d <= end && guard++ < 4000) {
      if (isWorkday(d)) n++;
      d = addDays(d, 1);
    }
    return n;
  }
  function workTimeTotal() {
    var c = wtCfg();
    var a = timeToMin(c.amStart), b = timeToMin(c.amEnd), p = timeToMin(c.pmStart), q = timeToMin(c.pmEnd);
    return Math.round((Math.max(0, b - a) + Math.max(0, q - p)) / 60 * 100) / 100;
  }


  /* ---------------- IndexedDB（存目录句柄） ---------------- */
  function idbOpen() {
    return new Promise(function (res, rej) {
      if (!window.indexedDB) return rej(new Error('no indexedDB'));
      var r = indexedDB.open(IDB_NAME, 1);
      r.onupgradeneeded = function () {
        if (!r.result.objectStoreNames.contains(IDB_STORE)) r.result.createObjectStore(IDB_STORE);
      };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
  }
  function idbGet(key) {
    return idbOpen().then(function (db) {
      return new Promise(function (res, rej) {
        var tx = db.transaction(IDB_STORE, 'readonly');
        var req = tx.objectStore(IDB_STORE).get(key);
        req.onsuccess = function () { res(req.result); };
        req.onerror = function () { rej(req.error); };
      });
    }).catch(function () { return null; });
  }
  function idbSet(key, val) {
    return idbOpen().then(function (db) {
      return new Promise(function (res, rej) {
        var tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(val, key);
        tx.oncomplete = function () { res(true); };
        tx.onerror = function () { rej(tx.error); };
      });
    }).catch(function () { return false; });
  }
  function idbDel(key) {
    return idbOpen().then(function (db) {
      return new Promise(function (res) {
        var tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).delete(key);
        tx.oncomplete = function () { res(true); };
        tx.onerror = function () { res(false); };
      });
    }).catch(function () { return false; });
  }

  /* ---------------- 文件读写 ---------------- */
  async function readDataFile() {
    if (S.native) {
      try {
        var r = await fetch('/api/data', { cache: 'no-store' });
        if (!r.ok) return null;
        var txt = await r.text();
        if (!txt.trim() || txt.trim() === 'null') return null;
        return JSON.parse(txt);
      } catch (e) {
        console.warn('读取 data.json 失败', e);
        return null;
      }
    }
    if (!S.dirHandle) return null;
    try {
      var fh = await S.dirHandle.getFileHandle('data.json');
      var file = await fh.getFile();
      var txt = await file.text();
      if (!txt.trim()) return null;
      return JSON.parse(txt);
    } catch (e) {
      if (e && (e.name === 'NotFoundError' || e.code === 8)) return null;
      console.warn('读取 data.json 失败', e);
      return null;
    }
  }
  async function writeDataFile() {
    if (S.native) {
      var r = await fetch('/api/data', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(S.data)
      });
      if (!r.ok) throw new Error('保存失败（HTTP ' + r.status + '）');
      return;
    }
    if (!S.dirHandle) throw new Error('尚未绑定数据目录');
    var content = JSON.stringify(S.data, null, 2);
    var fh = await S.dirHandle.getFileHandle('data.json', { create: true });
    var w = await fh.createWritable();
    await w.write(new Blob([content], { type: 'application/json' }));
    await w.close();
    await ensureDir('picture');
  }
  async function ensureDir(name) {
    if (!S.dirHandle) return null;
    try { return await S.dirHandle.getDirectoryHandle(name, { create: true }); }
    catch (e) { console.warn('创建目录失败', name, e); return null; }
  }

  /* ---------------- 保存 ---------------- */
  var saveTimer = null;
  function persistLocal() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(S.data)); return true; }
    catch (e) { console.warn('本地存储失败', e); return false; }
  }
  function scheduleSave() {
    S.data.updatedAt = nowISO();
    persistLocal();
    notify();
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, 350);
  }
  async function flush() {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
    if (S.fsStatus !== 'ready') return;
    try {
      await writeDataFile();
      S.lastSavedAt = new Date();
      notify();
    } catch (e) {
      console.warn('写入 data.json 失败', e);
      S.fsStatus = 'error';
      S.errMsg = (e && e.message) || '写入失败';
      notify();
    }
  }
  async function flushNow() {
    S.data.updatedAt = nowISO();
    persistLocal();
    await flush();
    return true;
  }
  async function replaceData(obj) {
    S.data = normalize(clone(obj));
    S.isNew = false;
    S.data.updatedAt = nowISO();
    persistLocal();
    await flush();
    notify();
    return S.data;
  }

  /* ---------------- 监听 ---------------- */
  function onChange(fn) { S.listeners.push(fn); }
  function notify() { S.listeners.forEach(function (fn) { try { fn(S); } catch (e) { console.warn(e); } }); }

  /* ---------------- 连接目录 ---------------- */
  async function connectDir() {
    if (!window.showDirectoryPicker) {
      S.fsStatus = 'unsupported';
      throw new Error('当前浏览器不支持写入本地文件夹，请使用 Chrome / Edge（或通过 启动.bat 以本地服务方式打开）。');
    }
    var handle = await window.showDirectoryPicker({ id: 'workledger-dir', mode: 'readwrite' });
    var perm = await handle.requestPermission({ mode: 'readwrite' });
    if (perm !== 'granted') throw new Error('未获得文件夹读写权限');
    // 申请持久化存储，降低浏览器清理 IndexedDB 中目录句柄的概率
    try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch (e) { }

    // 兼容两种选择：直接选 data 文件夹，或选 WorkLedger 根目录
    var target = handle;
    try {
      await handle.getFileHandle('data.json');
    } catch (e) {
      try {
        var sub = await handle.getDirectoryHandle('data');
        target = sub;
      } catch (e2) { /* 保持原目录 */ }
    }

    S.dirHandle = target;
    S.dirName = target.name;
    await idbSet(DIR_KEY, target);

    var fileData = await readDataFile();
    if (fileData && Array.isArray(fileData.projects)) {
      S.data = normalize(fileData);
      S.isNew = false;
      persistLocal();
    }
    S.fsStatus = 'ready';
    S.errMsg = '';
    await writeDataFile();
    S.lastSavedAt = new Date();
    notify();
    return !!fileData;
  }
  async function reconnect() {
    if (!S.dirHandle) return connectDir();
    var perm = await S.dirHandle.requestPermission({ mode: 'readwrite' });
    if (perm !== 'granted') throw new Error('未获得文件夹读写权限');
    S.fsStatus = 'ready';
    var fileData = await readDataFile();
    if (fileData && Array.isArray(fileData.projects)) {
      S.data = normalize(fileData);
      S.isNew = false;
      persistLocal();
    } else {
      await writeDataFile();
    }
    S.lastSavedAt = new Date();
    S.errMsg = '';
    notify();
    return true;
  }
  async function disconnect() {
    S.dirHandle = null;
    S.dirName = '';
    S.fsStatus = 'none';
    await idbDel(DIR_KEY);
    notify();
  }

  /* ---------------- 图片 ---------------- */
  function fileToDataUrl(file) {
    return new Promise(function (res, rej) {
      var fr = new FileReader();
      fr.onload = function () { res(fr.result); };
      fr.onerror = rej;
      fr.readAsDataURL(file);
    });
  }
  function segName(s) { return String(s || '未命名').replace(/[\\/:*?"<>|]+/g, '_').replace(/\s+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || '未命名'; }
  async function saveImage(file, ctx) {
    var ext = (file.name.split('.').pop() || 'png').toLowerCase();
    var base = file.name.replace(/\.[^.]+$/, '').replace(/[^\w\u4e00-\u9fa5-]/g, '').slice(0, 20) || 'img';
    var c = ctx || {};
    var project = segName(c.project), requirement = segName(c.requirement), category = segName(c.category || '附件');
    var name = category + '_' + base + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5) + '.' + ext;
    var rel = ['files', project, requirement];
    var relUrl = 'data/' + rel.join('/') + '/' + name;
    if (S.native) {
      var dataUrlNative = await fileToDataUrl(file);
      var resp = await fetch('/api/image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: file.name, dataUrl: dataUrlNative, project: project, requirement: requirement, category: category })
      });
      if (!resp.ok) throw new Error('图片保存失败（HTTP ' + resp.status + '）');
      var saved = await resp.json();
      return { name: file.name, url: saved.url };
    }
    if (S.fsStatus === 'ready' && S.dirHandle) {
      try {
        var rootFiles = await ensureDir('files');
        if (rootFiles) {
          var pd = await rootFiles.getDirectoryHandle(project, { create: true });
          var rd = await pd.getDirectoryHandle(requirement, { create: true });
          var fh = await rd.getFileHandle(name, { create: true });
          var w = await fh.createWritable();
          await w.write(file);
          await w.close();
          return { name: file.name, url: relUrl };
        }
      } catch (e) { console.warn('图片写入失败，转为内嵌', e); }
    }
    var dataUrl = await fileToDataUrl(file);
    return { name: file.name, url: dataUrl };
  }

  /* ---------------- 数据规范化 ---------------- */
  function normalize(d) {
    d.projects = Array.isArray(d.projects) ? d.projects : [];
    d.requirements = Array.isArray(d.requirements) ? d.requirements : [];
    d.issues = Array.isArray(d.issues) ? d.issues : [];
    d.worklogs = Array.isArray(d.worklogs) ? d.worklogs : [];
    d.people = Array.isArray(d.people) ? d.people : [];
    d.settings = d.settings || { hoursPerDay: 8 };
    if (!d.settings.hoursPerDay) d.settings.hoursPerDay = 8;
    if (!d.settings.defaultReporter) d.settings.defaultReporter = '';
    if (!d.settings.defaultOwner) d.settings.defaultOwner = '';
    if (!d.settings.calendar || typeof d.settings.calendar !== 'object') d.settings.calendar = { holidays: [], workdays: [] };
    if (!Array.isArray(d.settings.calendar.holidays)) d.settings.calendar.holidays = [];
    if (!Array.isArray(d.settings.calendar.workdays)) d.settings.calendar.workdays = [];
    var managed = Array.isArray(d.settings.managedYears) ? d.settings.managedYears : [];
    managed = managed.map(Number).filter(function (y) { return y >= 2000 && y <= 2100; });
    managed = managed.filter(function (y, i) { return managed.indexOf(y) === i; }).sort(function (a, b) { return a - b; });
    if (!managed.length) { for (var my = 2025; my <= 2030; my++) managed.push(my); }
    d.settings.managedYears = managed;
    d.settings.workTime = Object.assign({}, WT_DEFAULT, d.settings.workTime || {});
    d.projects.forEach(function (p) {
      p.id = p.id || uid('p');
      p.status = p.status || 'active';
      p.memo = p.memo || '';
      p.folder = p.folder || '';
    });
    d.requirements.forEach(function (r) {
      r.id = r.id || uid('r');
      r.timeline = Array.isArray(r.timeline) ? r.timeline : [];
      r.logs = Array.isArray(r.logs) ? r.logs : [];
      r.evidence = Array.isArray(r.evidence) ? r.evidence : [];
      r.status = r.status || 'recorded';
      if (r.status === 'inprogress') r.status = 'running';
      if (r.estimate && (!r.estimate.items || !r.estimate.items.length)) {
        r.estimate.items = [{
          id: uid('e'), name: '整体实施',
          workload: r.estimate.workload, startDate: r.estimate.startDate, endDate: r.estimate.endDate,
          owner: r.estimate.owner, note: r.estimate.note
        }];
      }
    });
    d.people.forEach(function (m) {
      m.id = m.id || uid('m');
      m.name = (m.name || '').trim();
      m.dept = (m.dept || '').trim();
    });
    d.issues.forEach(function (it) {
      it.id = it.id || uid('i');
      it.no = it.no || '';
      it.type = it.type || 'bug';
      it.status = it.status || 'recorded';
      it.priority = it.priority || 'medium';
      it.desc = it.desc || '';
      it.owner = it.owner || '';
      it.handlings = Array.isArray(it.handlings) ? it.handlings : [];
      it.closes = Array.isArray(it.closes) ? it.closes : [];
      it.reopens = Array.isArray(it.reopens) ? it.reopens : [];
      it.logs = Array.isArray(it.logs) ? it.logs : [];
    });
    d.worklogs.forEach(function (w) {
      w.id = w.id || uid('w');
      w.hours = +w.hours || 0;
      w.date = w.date || todayISO();
      if (w.startTime && w.endTime) {
        var h = workHoursWith(w.startTime, w.endTime, d.settings.workTime);
        if (h > 0) w.hours = Math.round(h * 100) / 100;
      }
    });

    /* ---- 个人笔记：目录与笔记 ---- */
    d.noteFolders = Array.isArray(d.noteFolders) ? d.noteFolders : [];
    d.notes = Array.isArray(d.notes) ? d.notes : [];
    var folderIds = {}, usedFolderIds = {};
    d.noteFolders = d.noteFolders.filter(function (f) { return f && typeof f === 'object'; }).map(function (f, i) {
      if (!f.id || usedFolderIds[f.id]) f.id = uid('nf');
      usedFolderIds[f.id] = true;
      f.parentId = (f.parentId && String(f.parentId)) || null;
      f.name = String(f.name == null ? '' : f.name).trim() || '未命名目录';
      f.sort = isFinite(+f.sort) ? +f.sort : (i + 1) * 10;
      f.createdAt = f.createdAt || nowISO();
      f.updatedAt = f.updatedAt || f.createdAt;
      folderIds[f.id] = f;
      return f;
    });
    d.noteFolders.forEach(function (f) {
      if (f.parentId && (!folderIds[f.parentId] || f.parentId === f.id)) f.parentId = null;
    });
    /* 修复环状父子关系，避免树渲染死循环 */
    d.noteFolders.forEach(function (f) {
      var seen = [f.id], cur = f.parentId, guard = 0;
      while (cur && guard++ < 1000) {
        if (cur === f.id) { f.parentId = null; break; }
        if (seen.indexOf(cur) >= 0) { f.parentId = null; break; }
        seen.push(cur);
        var pf = folderIds[cur];
        if (!pf) break;
        cur = pf.parentId;
      }
    });

    var usedNoteIds = {};
    d.notes = d.notes.filter(function (n) { return n && typeof n === 'object'; }).map(function (n, i) {
      if (!n.id || usedNoteIds[n.id]) n.id = uid('n');
      usedNoteIds[n.id] = true;
      n.parentId = (n.parentId && folderIds[n.parentId]) ? String(n.parentId) : null;
      n.title = String(n.title == null ? '' : n.title).trim() || '未命名笔记';
      n.content = typeof n.content === 'string' ? n.content : '';
      n.format = 'markdown';
      n.sort = isFinite(+n.sort) ? +n.sort : (i + 1) * 10;
      n.createdAt = n.createdAt || nowISO();
      n.updatedAt = n.updatedAt || n.createdAt;
      return n;
    });

    /* ---- 版本发布：记录元数据，发布包本身存本地独立目录 ---- */
    d.releases = Array.isArray(d.releases) ? d.releases : [];
    var usedRelIds = {};
    d.releases = d.releases.filter(function (x) { return x && typeof x === 'object'; }).map(function (x) {
      if (!x.id || usedRelIds[x.id]) x.id = uid('rel');
      usedRelIds[x.id] = true;
      x.projectId = x.projectId || '';
      delete x.primaryReqId;
      delete x.reqIds;
      x.version = String(x.version || '').trim();
      x.prefix = String(x.prefix || '').trim();
      x.date = String(x.date || '').slice(0, 10);
      x.publisher = String(x.publisher || '').trim();
      x.description = typeof x.description === 'string' ? x.description : '';
      x.relPath = String(x.relPath || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
      x.fileCount = +x.fileCount || 0;
      x.totalSize = +x.totalSize || 0;
      x.replacements = Array.isArray(x.replacements) ? x.replacements : [];
      x.createdAt = x.createdAt || nowISO();
      x.updatedAt = x.updatedAt || x.createdAt;
      return x;
    }).filter(function (x) { return x.version && x.relPath; });

    /* ---- 常用工具：HTTP 请求收藏（本地保存，下次打开直接载入） ---- */
    d.httpRequests = Array.isArray(d.httpRequests) ? d.httpRequests : [];
    var usedHrIds = {};
    d.httpRequests = d.httpRequests.filter(function (x) { return x && typeof x === 'object'; }).map(function (x, i) {
      if (!x.id || usedHrIds[x.id]) x.id = uid('hr');
      usedHrIds[x.id] = true;
      x.name = String(x.name == null ? '' : x.name).trim() || '未命名请求';
      x.method = String(x.method || 'GET').toUpperCase();
      x.url = String(x.url || '');
      x.headers = String(x.headers || '');
      x.body = String(x.body || '');
      x.verify = String(x.verify == null ? '1' : x.verify) === '0' ? '0' : '1';
      x.ca = String(x.ca || '');
      x.timeout = String(x.timeout || '10000');
      x.redirect = String(x.redirect == null ? '1' : x.redirect) === '0' ? '0' : '1';
      var s = (x.sig && typeof x.sig === 'object') ? x.sig : {};
      x.sig = {
        alg: String(s.alg || 'md5'),
        name: String(s.name || 'Sign'),
        enc: String(s.enc || 'hex'),
        hash: String(s.hash || 'SHA-256'),
        key: String(s.key || ''),
        data: String(s.data || '')
      };
      x.sort = isFinite(+x.sort) ? +x.sort : (i + 1) * 10;
      x.createdAt = x.createdAt || nowISO();
      x.updatedAt = x.updatedAt || x.createdAt;
      return x;
    });

    /* ---- 常用工具：常用网站卡片（点击用默认浏览器打开） ---- */
    d.webCards = Array.isArray(d.webCards) ? d.webCards : [];
    var usedWcIds = {};
    d.webCards = d.webCards.filter(function (x) { return x && typeof x === 'object'; }).map(function (x, i) {
      if (!x.id || usedWcIds[x.id]) x.id = uid('wc');
      usedWcIds[x.id] = true;
      x.name = String(x.name == null ? '' : x.name).trim() || '未命名网站';
      x.url = String(x.url || '').trim();
      x.note = String(x.note || '').trim();
      x.sort = isFinite(+x.sort) ? +x.sort : (i + 1) * 10;
      x.createdAt = x.createdAt || nowISO();
      x.updatedAt = x.updatedAt || x.createdAt;
      return x;
    }).filter(function (x) { return !!x.url; });

    /* 数据结构版本：9 = 年度维护需求改为不做评估、整天进行中、按专项归类 */
    d.version = 9;
    return d;
  }

  /* ---------------- 示例数据 ---------------- */
  /* 演示数据（仅保留作参考，正式版不再使用） */
  function seedDemo() {
    var p1 = {
      id: 'p_demo1', code: 'PJ-2026-001', name: '零售门店结算终端升级（V3.2）',
      desc: '对全国 120 家门店收银系统做版本升级，优化聚合支付流程并补齐离线交易能力。',
      status: 'active', owner: '张伟', createdAt: '2026-10-08T09:00:00.000Z'
    };
    var p2 = {
      id: 'p_demo2', code: 'PJ-2026-002', name: '订单履约服务部署自动化',
      desc: '为一批 Java 服务编写一键部署、启停与配置下发脚本，覆盖环境准备与日志巡检。',
      status: 'active', owner: '李静', createdAt: '2026-11-02T09:00:00.000Z'
    };
    var p3 = {
      id: 'p_demo3', code: 'PJ-2026-003', name: '终端证书续期流程改造',
      desc: '重构 POS 设备证书申请、下发与到期提醒流程，形成标准化操作手册。',
      status: 'active', owner: '王强', createdAt: '2026-11-16T09:00:00.000Z'
    };
    var p4 = {
      id: 'p_demo4', code: 'PJ-2025-018', name: '结算网关灰度发布',
      desc: '结算网关双活改造与灰度发布能力建设。',
      status: 'done', owner: '张伟', createdAt: '2025-09-01T09:00:00.000Z'
    };

    var reqs = [
      {
        id: 'r_demo1', no: 'REQ-2026-001', projectId: 'p_demo1', name: '收银端支持扫码枪批量录入',
        desc: '门店高峰期需要逐件扫码，希望支持连续扫码批量加入购物车，并支持数量累加与撤销。',
        proposer: '陈晨（运营部）', proposeDate: '2026-11-03', priority: 'high',
        source: 'email', sourceNote: '11/3 运营部邮件《门店收银效率优化建议》附件第 2 条',
        status: 'delivered',
        timeline: [
          { id: 't1', date: '2026-11-03', person: '陈晨（运营部）', content: '门店高峰期逐件扫码录入效率低，希望支持扫码枪连续扫码、自动累加数量，并支持整单撤销。', source: 'email', sourceNote: '11/3 运营部邮件《门店收银效率优化建议》附件第 2 条', images: [] },
          { id: 't2', date: '2026-11-06', person: '张伟', content: '补充：批量录入时若商品参与第二件半价活动，需要实时提示优惠，避免收银员误判。', source: 'meeting', sourceNote: '11/6 需求澄清会（参会：张伟、陈晨、李静）', images: [] }
        ],
        estimate: { workload: 6, startDate: '2026-11-05', endDate: '2026-11-14', owner: '张伟', note: '含扫码枪兼容性验证 1 人天', at: '2026-11-04T10:20:00.000Z' },
        complete: { date: '2026-11-15', note: '已在 20 家试点门店上线，扫码录入成功率 99.6%。', images: [], at: '2026-11-15T18:00:00.000Z' },
        deliver: { date: '2026-11-18', note: '随 V3.2.1 版本交付，门店培训已完成，操作手册见附件。', images: [], at: '2026-11-18T17:30:00.000Z' },
        logs: [
          { at: '2026-11-03T09:12:00.000Z', text: '创建需求，状态：已记录' },
          { at: '2026-11-06T15:40:00.000Z', text: '补充需求内容（第 2 次提出）' },
          { at: '2026-11-04T10:20:00.000Z', text: '完成评估：工作量 6 人天，工期 11/05 - 11/14，实施人 张伟' },
          { at: '2026-11-15T18:00:00.000Z', text: '标记完成，完成日期 2026-11-15' },
          { at: '2026-11-18T17:30:00.000Z', text: '确认交付，交付日期 2026-11-18' }
        ],
        createdAt: '2026-11-03T09:12:00.000Z', updatedAt: '2026-11-18T17:30:00.000Z'
      },
      {
        id: 'r_demo2', no: 'REQ-2026-002', projectId: 'p_demo1', name: '离线交易小票补打',
        desc: '门店断网时产生的离线交易，恢复网络后需要支持小票补打与对账标记。',
        proposer: '刘敏（门店店长）', proposeDate: '2026-11-20', priority: 'urgent',
        source: 'meeting', sourceNote: '11/20 门店周会记录，店长反馈断网后顾客无法补打小票',
        status: 'completed',
        timeline: [
          { id: 't1', date: '2026-11-20', person: '刘敏（门店店长）', content: '断网期间的离线交易，恢复网络后顾客要求补打小票，目前只能手工登记，容易漏单。', source: 'meeting', sourceNote: '11/20 门店周会记录', images: [] }
        ],
        estimate: { workload: 4, startDate: '2026-11-24', endDate: '2026-12-02', owner: '张伟', note: '', at: '2026-11-22T09:00:00.000Z' },
        complete: { date: '2026-12-02', note: '补打入口已上线，支持按交易流水号与时间范围检索，已在 3 家门店验证。', images: [], at: '2026-12-02T19:10:00.000Z' },
        deliver: null,
        logs: [
          { at: '2026-11-20T10:05:00.000Z', text: '创建需求，状态：已记录' },
          { at: '2026-11-22T09:00:00.000Z', text: '完成评估：工作量 4 人天，工期 11/24 - 12/02，实施人 张伟' },
          { at: '2026-12-02T19:10:00.000Z', text: '标记完成，完成日期 2026-12-02' }
        ],
        createdAt: '2026-11-20T10:05:00.000Z', updatedAt: '2026-12-02T19:10:00.000Z'
      },
      {
        id: 'r_demo3', no: 'REQ-2026-003', projectId: 'p_demo2', name: '部署脚本支持一键回滚',
        desc: '版本发布失败时，需要一条命令回滚到上一版本，并自动恢复配置与软链接。',
        proposer: '李静', proposeDate: '2026-11-25', priority: 'high',
        source: 'wechat', sourceNote: '11/25 运维群聊天记录（李静 @ 我）',
        status: 'running',
        timeline: [
          { id: 't1', date: '2026-11-25', person: '李静', content: '现在发布失败只能手工逐个服务回滚，容易漏掉配置文件和软链接，希望脚本支持一键回滚到上一版本。', source: 'wechat', sourceNote: '11/25 运维群聊天记录', images: [] }
        ],
        estimate: {
          workload: 5, startDate: '2026-11-27', endDate: '2026-12-12', owner: '李静', note: '需要保留最近 3 个版本的备份包', at: '2026-11-26T14:00:00.000Z',
          items: [
            { id: 'e1', name: '备份与版本快照', workload: 2, startDate: '2026-11-27', endDate: '2026-12-03', owner: '李静' },
            { id: 'e2', name: '回滚脚本与配置恢复', workload: 2, startDate: '2026-12-04', endDate: '2026-12-09', owner: '李静' },
            { id: 'e3', name: '联调与操作手册', workload: 1, startDate: '2026-12-10', endDate: '2026-12-12', owner: '王强' }
          ]
        },
        complete: null, deliver: null,
        logs: [
          { at: '2026-11-25T11:20:00.000Z', text: '创建需求，状态：已记录' },
          { at: '2026-11-26T14:00:00.000Z', text: '完成评估：3 个拆分项，合计 5 人天，工期 11/27 - 12/12' },
          { at: '2026-11-27T09:10:00.000Z', text: '开始实施，状态更新为进行中' }
        ],
        createdAt: '2026-11-25T11:20:00.000Z', updatedAt: '2026-11-26T14:00:00.000Z'
      },
      {
        id: 'r_demo4', no: 'REQ-2026-004', projectId: 'p_demo2', name: '日志巡检增加异常关键字告警',
        desc: '每日巡检脚本增加 OutOfMemory、Connection refused 等关键字的自动告警。',
        proposer: '赵鹏（运维部）', proposeDate: '2026-12-01', priority: 'medium',
        source: 'verbal', sourceNote: '12/1 工位口头提出，稍后补邮件确认',
        status: 'recorded',
        timeline: [
          { id: 't1', date: '2026-12-01', person: '赵鹏（运维部）', content: '每日巡检只看进程存活不够，希望能扫描日志里的异常关键字并推送告警。', source: 'verbal', sourceNote: '12/1 工位口头提出', images: [] }
        ],
        estimate: null, complete: null, deliver: null,
        logs: [{ at: '2026-12-01T09:30:00.000Z', text: '创建需求，状态：已记录' }],
        createdAt: '2026-12-01T09:30:00.000Z', updatedAt: '2026-12-01T09:30:00.000Z'
      },
      {
        id: 'r_demo5', no: 'REQ-2026-005', projectId: 'p_demo3', name: '证书到期前 30 天自动提醒',
        desc: '设备证书到期前 30/15/7 天自动向责任人和运维群推送提醒，并生成续期任务单。',
        proposer: '王强', proposeDate: '2026-11-28', priority: 'urgent',
        source: 'meeting', sourceNote: '11/28 证书改造评审会，会议纪要第 3 项',
        status: 'assessed',
        timeline: [
          { id: 't1', date: '2026-11-28', person: '王强', content: '上季度有 12 台设备证书过期导致无法交易，需要在到期前自动提醒并生成续期任务。', source: 'meeting', sourceNote: '11/28 证书改造评审会，会议纪要第 3 项', images: [] }
        ],
        estimate: { workload: 8, startDate: '2026-12-01', endDate: '2026-12-18', owner: '王强', note: '含企业微信机器人推送对接', at: '2026-11-29T16:00:00.000Z' },
        complete: null, deliver: null,
        logs: [
          { at: '2026-11-28T15:00:00.000Z', text: '创建需求，状态：已记录' },
          { at: '2026-11-29T16:00:00.000Z', text: '完成评估：工作量 8 人天，工期 12/01 - 12/18，实施人 王强' }
        ],
        createdAt: '2026-11-28T15:00:00.000Z', updatedAt: '2026-11-29T16:00:00.000Z'
      },
      {
        id: 'r_demo6', no: 'REQ-2026-006', projectId: 'p_demo1', name: '会员积分跨店通用',
        desc: '会员积分在连锁门店之间通用，支持积分抵扣与明细查询。',
        proposer: '陈晨（运营部）', proposeDate: '2026-11-28', priority: 'low',
        source: 'email', sourceNote: '11/28 邮件《2027 会员运营规划（草案）》',
        status: 'recorded',
        timeline: [
          { id: 't1', date: '2026-11-28', person: '陈晨（运营部）', content: '会员积分目前只能在开卡门店使用，跨店消费无法抵扣，希望 2027 年一季度实现通用。', source: 'email', sourceNote: '11/28 邮件《2027 会员运营规划（草案）》', images: [] }
        ],
        estimate: null, complete: null, deliver: null,
        logs: [{ at: '2026-11-28T10:00:00.000Z', text: '创建需求，状态：已记录' }],
        createdAt: '2026-11-28T10:00:00.000Z', updatedAt: '2026-11-28T10:00:00.000Z'
      }
    ];

    return normalize({
      version: 8,
      createdAt: nowISO(),
      updatedAt: nowISO(),
      settings: {
        hoursPerDay: 8, defaultReporter: '张伟', defaultOwner: '张伟',
        workTime: { amStart: '08:30', amEnd: '11:30', pmStart: '13:00', pmEnd: '17:30' },
        calendar: {
          holidays: holidayRange('元旦', 2026, 1, 1, 1, 3)
            .concat(holidayRange('春节', 2026, 2, 15, 2, 23))
            .concat(holidayRange('清明节', 2026, 4, 4, 4, 6))
            .concat(holidayRange('劳动节', 2026, 5, 1, 5, 5))
            .concat(holidayRange('端午节', 2026, 6, 19, 6, 21))
            .concat(holidayRange('中秋节', 2026, 9, 25, 9, 27))
            .concat(holidayRange('国庆节', 2026, 10, 1, 10, 7)),
          workdays: [
            { date: '2026-01-04', name: '元旦调休上班' },
            { date: '2026-02-14', name: '春节调休上班' },
            { date: '2026-02-28', name: '春节调休上班' },
            { date: '2026-05-09', name: '劳动节调休上班' },
            { date: '2026-09-20', name: '中秋节调休上班' },
            { date: '2026-10-10', name: '国庆节调休上班' }
          ]
        }
      },
      people: [
        { id: 'm1', dept: '运营部', name: '陈晨' },
        { id: 'm2', dept: '门店运营部', name: '刘敏' },
        { id: 'm3', dept: '运维部', name: '赵鹏' },
        { id: 'm4', dept: '技术部', name: '张伟' },
        { id: 'm5', dept: '技术部', name: '李静' },
        { id: 'm6', dept: '技术部', name: '王强' }
      ],
      projects: [p1, p2, p3, p4],
      requirements: reqs,
      issues: [],
      releases: [],
      worklogs: [
        wl('r_demo1', '2026-11-05', '张伟', 7.5, '扫码枪兼容性验证：测试 3 款主流机型的输入速率与断连重连表现'),
        wl('r_demo1', '2026-11-06', '张伟', 8, '批量录入交互梳理，与运营确认数量累加、整单撤销的规则边界'),
        wl('r_demo1', '2026-11-07', '张伟', 6, '开发批量录入核心逻辑，完成扫码去重与数量累加'),
        wl('r_demo1', '2026-11-10', '张伟', 8, '接入促销引擎，批量录入时实时提示第二件半价等优惠'),
        wl('r_demo1', '2026-11-11', '张伟', 7, '整单撤销与异常回滚逻辑，补充单元测试 12 个用例'),
        wl('r_demo1', '2026-11-12', '李静', 4, '回归测试，准备 20 家试点门店的灰度配置'),
        wl('r_demo1', '2026-11-13', '张伟', 6, '修复扫码重复触发问题，提交灰度版本 V3.2.1'),
        wl('r_demo1', '2026-11-14', '张伟', 5, '试点门店现场验证，更新收银员操作手册'),
        wl('r_demo2', '2026-11-24', '张伟', 8, '离线交易数据模型梳理，设计补打检索方案（流水号 / 时间范围）'),
        wl('r_demo2', '2026-11-25', '张伟', 7, '补打入口开发，支持单笔与批量补打'),
        wl('r_demo2', '2026-11-26', '张伟', 6, '与对账模块联调，补打状态回写与防重打校验'),
        wl('r_demo2', '2026-11-27', '张伟', 4, '3 家门店现场调试票据打印机与补打流程'),
        wl('r_demo2', '2026-12-02', '张伟', 5, '验证补打结果，编写门店使用说明'),
        wl('r_demo3', '2026-11-27', '李静', 6, '回滚方案设计，梳理版本目录、配置文件与软链接结构'),
        wl('r_demo3', '2026-11-28', '李静', 7, '编写版本快照与备份脚本，保留最近 3 个版本'),
        wl('r_demo3', '2026-12-01', '李静', 5, '回滚主流程脚本，实现配置恢复与软链接切换'),
        wl('r_demo3', '2026-12-02', '李静', 3, '测试环境验证回滚到上一版本，记录耗时'),
        wl('r_demo5', '2026-12-01', '王强', 4, '证书到期数据结构梳理，确定 30/15/7 天提醒规则'),
        wl('r_demo5', '2026-12-02', '王强', 6, '开发每日 02:00 的证书到期扫描任务'),
        wl('r_demo5', '2026-12-03', '王强', 5, '企业微信机器人推送对接，调试提醒模板')
      ]
    });
  }

  /* 正式版初始数据：无项目 / 需求 / 日报 / 人员，保留节假日与工作时间 */
  function seed() {
    return normalize({
      version: 8,
      createdAt: nowISO(),
      updatedAt: nowISO(),
      settings: {
        hoursPerDay: 8, defaultReporter: '', defaultOwner: '',
        workTime: { amStart: '08:30', amEnd: '11:30', pmStart: '13:00', pmEnd: '17:30' },
        calendar: {
          holidays: holidayRange('元旦', 2026, 1, 1, 1, 3)
            .concat(holidayRange('春节', 2026, 2, 15, 2, 23))
            .concat(holidayRange('清明节', 2026, 4, 4, 4, 6))
            .concat(holidayRange('劳动节', 2026, 5, 1, 5, 5))
            .concat(holidayRange('端午节', 2026, 6, 19, 6, 21))
            .concat(holidayRange('中秋节', 2026, 9, 25, 9, 27))
            .concat(holidayRange('国庆节', 2026, 10, 1, 10, 7)),
          workdays: [
            { date: '2026-01-04', name: '元旦调休上班' },
            { date: '2026-02-14', name: '春节调休上班' },
            { date: '2026-02-28', name: '春节调休上班' },
            { date: '2026-05-09', name: '劳动节调休上班' },
            { date: '2026-09-20', name: '中秋节调休上班' },
            { date: '2026-10-10', name: '国庆节调休上班' }
          ]
        }
      },
      people: [],
      projects: [],
      requirements: [],
      issues: [],
      releases: [],
      worklogs: []
    });
  }

  function holidayRange(name, y, m1, d1, m2, d2) {
    var out = [], a = y + '-' + pad(m1) + '-' + pad(d1), b = y + '-' + pad(m2) + '-' + pad(d2), d = a, guard = 0;
    while (d <= b && guard++ < 60) { out.push({ date: d, name: name }); d = addDays(d, 1); }
    return out;
  }

  function wl(reqId, date, person, hours, content) {
    return {
      id: uid('w'), reqId: reqId, date: date, person: person,
      hours: hours, content: content,
      startTime: '08:30', endTime: addWorkHoursWith('08:30', hours, WT_DEFAULT),
      createdAt: date + 'T19:00:00.000Z', updatedAt: date + 'T19:00:00.000Z'
    };
  }

  /* ---------------- 初始化 ---------------- */
  function withTimeout(promise, ms) {
    return Promise.race([
      promise,
      new Promise(function (res) { setTimeout(function () { res(null); }, ms || 1200); })
    ]).catch(function () { return null; });
  }

  function loadLocal() {
    var local = null;
    try {
      var raw = localStorage.getItem(LS_KEY);
      if (raw) local = JSON.parse(raw);
    } catch (e) { console.warn(e); }

    var isDemoData = local && Array.isArray(local.projects) && local.projects.length > 0 &&
      local.projects.every(function (p) { return /^p_demo/.test(String((p || {}).id || '')); });
    if (isDemoData) {
      S.data = seed();
      S.isNew = true;
      persistLocal();
    } else if (local && Array.isArray(local.projects)) {
      S.data = normalize(local);
      S.isNew = false;
    } else {
      S.data = seed();
      S.isNew = true;
    }
    S.fsStatus = 'none';
    return S.data;
  }

  async function initFS() {
    var meta = await detectNative();
    if (meta) {
      try {
        var nativeData = await withTimeout(readDataFile(), 3000);
        if (nativeData && Array.isArray(nativeData.projects)) {
          S.data = normalize(nativeData);
          S.isNew = false;
          persistLocal();
        } else {
          S.data = seed();
          S.isNew = true;
          await writeDataFile();
          persistLocal();
        }
        S.fsStatus = 'ready';
        S.lastSavedAt = new Date();
        S.errMsg = '';
      } catch (e) {
        console.warn('桌面版存储初始化失败', e);
        S.fsStatus = 'error';
        S.errMsg = (e && e.message) || '存储初始化失败';
      }
      notify();
      return S;
    }
    try {
      var h = await withTimeout(idbGet(DIR_KEY), 1500);
      if (h && h.queryPermission) {
        S.dirHandle = h;
        S.dirName = h.name;
        var perm = await withTimeout(h.queryPermission({ mode: 'readwrite' }), 1500);
        if (perm === 'granted') {
          var fileData = await withTimeout(readDataFile(), 2500);
          if (fileData && Array.isArray(fileData.projects)) {
            S.data = normalize(fileData);
            S.isNew = false;
            persistLocal();
          } else {
            S.data = seed();
            S.isNew = true;
            await writeDataFile();
            persistLocal();
          }
          S.fsStatus = 'ready';
          S.lastSavedAt = new Date();
        } else if (perm === 'prompt') {
          S.fsStatus = 'needPermission';
        } else {
          S.fsStatus = 'needPermission';
        }
      } else {
        S.fsStatus = 'none';
      }
    } catch (e) {
      console.warn('初始化目录失败', e);
      S.fsStatus = 'none';
    }
    notify();
    return S;
  }

  async function init() {
    loadLocal();
    return await initFS();
  }


  /* ---------------- 编号 ---------------- */
  function nextProjectCode() {
    var y = new Date().getFullYear();
    var max = 0;
    S.data.projects.forEach(function (p) {
      var m = /PJ-(\d{4})-(\d+)/.exec(p.code || '');
      if (m && +m[1] === y) max = Math.max(max, +m[2]);
    });
    return 'PJ-' + y + '-' + String(max + 1).padStart(3, '0');
  }
  function nextReqNo() {
    var y = new Date().getFullYear();
    var max = 0;
    S.data.requirements.forEach(function (r) {
      var m = /REQ-(\d{4})-(\d+)/.exec(r.no || '');
      if (m && +m[1] === y) max = Math.max(max, +m[2]);
    });
    var n = String(max + 1).padStart(3, '0');
    return 'REQ-' + y + '-' + n;
  }

  return {
    S: S,
    init: init,
    loadLocal: loadLocal,
    initFS: initFS,
    seed: seed,
    uid: uid,
    nowISO: nowISO,
    todayISO: todayISO,
    addDays: addDays,
    clone: clone,
    get data() { return S.data; },
    scheduleSave: scheduleSave,
    flushNow: flushNow,
    replaceData: replaceData,
    onChange: onChange,
    connectDir: connectDir,
    reconnect: reconnect,
    disconnect: disconnect,
    saveImage: saveImage,
    isWorkday: isWorkday,
    holidayOf: holidayOf,
    makeupOf: makeupOf,
    addWorkdays: addWorkdays,
    workdaysBetween: workdaysBetween,
    workHoursBetween: function (s, e) { return workHoursWith(s, e, wtCfg()); },
    addWorkHours: function (s, h) { return addWorkHoursWith(s, h, wtCfg()); },
    workTime: wtCfg,
    workTimeTotal: workTimeTotal,
    timeToMin: timeToMin,
    minToTime: minToTime,
    nextProjectCode: nextProjectCode,
    nextReqNo: nextReqNo,
    localStorageKey: LS_KEY
  };
})();

