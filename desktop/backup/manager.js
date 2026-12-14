/* 百度网盘自动备份：配置、授权、快照、调度与保留策略
 *  - 凭据与 token 使用 Electron safeStorage（Windows DPAPI）加密保存，不进入 data.json
 *  - 快照为 zip：data.json + files/ + picture/ + manifest.json
 *  - 只有 data 目录指纹变化时才上传，避免高频轮询重复占用网盘
 */
'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { zipDirectory } = require('./zip');
const baidu = require('./baidu');

const FREQ_OPTIONS = [10, 15, 30, 120, 240, 480, 1440];
const CONFIG_DIR = 'config';
const DEFAULT_REDIRECT = 'http://127.0.0.1:17897/api/baidu/callback';
const DEFAULT_CONFIG = {
  appKey: '',
  appSecret: '',
  signKey: '',
  redirectUri: DEFAULT_REDIRECT,
  remoteRoot: '/apps/WorkLedgerBackup/',
  frequencyMinutes: 30,
  enabled: false,
  keepVersions: 30,
  keepLocal: 5,
  skipUnchanged: true
};
/* 只认当前品牌的快照包名 */
  const SNAPSHOT_RE = new RegExp('^WorkLedger-data-\\d{8}-\\d{6}\\.zip$');

function pad(n) { return String(n).padStart(2, '0'); }

function stampName(d) {
  const x = d instanceof Date ? d : new Date(d);
  return 'WorkLedger-data-' + x.getFullYear() + pad(x.getMonth() + 1) + pad(x.getDate()) +
    '-' + pad(x.getHours()) + pad(x.getMinutes()) + pad(x.getSeconds()) + '.zip';
}

function mask(v) {
  const s = String(v || '');
  if (!s) return '';
  if (s.length <= 8) return '****';
  return s.slice(0, 4) + '****' + s.slice(-4);
}

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function safeReadJson(file) {
  try {
    const txt = fs.readFileSync(file, 'utf8');
    return txt.trim() ? JSON.parse(txt) : null;
  } catch (e) { return null; }
}

function writeJsonAtomic(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp-' + Date.now();
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

/* ---------- 加密（Electron safeStorage，失败时退化为 base64） ---------- */
function secureStorage() {
  try {
    const electron = require('electron');
    if (electron && electron.safeStorage && electron.safeStorage.isEncryptionAvailable()) {
      return electron.safeStorage;
    }
  } catch (e) { }
  return null;
}

function encryptText(text) {
  if (!text) return '';
  const ss = secureStorage();
  if (ss) {
    try { return 'ss:' + ss.encryptString(String(text)).toString('base64'); } catch (e) { }
  }
  return 'b64:' + Buffer.from(String(text), 'utf8').toString('base64');
}

function decryptText(value) {
  const v = String(value || '');
  if (!v) return '';
  if (v.startsWith('ss:')) {
    const ss = secureStorage();
    if (!ss) return '';
    try { return ss.decryptString(Buffer.from(v.slice(3), 'base64')); } catch (e) { return ''; }
  }
  if (v.startsWith('b64:')) return Buffer.from(v.slice(4), 'base64').toString('utf8');
  return v;
}

function createBackupManager(opts) {
  const appRoot = path.resolve(opts.appRoot);
  const dataDir = path.resolve(opts.dataDir);
  const version = opts.version || '1.0.0';
  const configDir = path.join(appRoot, CONFIG_DIR);
  const configFile = path.join(configDir, 'backup.json');
  const tokenFile = path.join(configDir, 'backup-token.json');
  const stateFile = path.join(configDir, 'backup-state.json');
  const logFile = path.join(appRoot, 'logs', 'baidu-backup.log');
  const cacheDir = path.join(appRoot, 'backup-cache');

  let cfg = null;
  let token = null;
  let state = {};
  let running = false;
  let timer = null;
  let localPort = 0;
  let firstTickAt = 0;

  /* ---------- 日志 ---------- */
  function log(level, msg) {
    const line = '[' + new Date().toISOString() + '] [' + level + '] ' + String(msg || '').replace(/\s+/g, ' ').slice(0, 800);
    try {
      fs.mkdirSync(path.dirname(logFile), { recursive: true });
      try {
        const st = fs.statSync(logFile);
        if (st.size > 1024 * 1024) fs.renameSync(logFile, logFile + '.1');
      } catch (e) { }
      fs.appendFileSync(logFile, line + os.EOL, 'utf8');
    } catch (e) { }
    if (opts.verbose) console.log('[backup]', line);
  }

  /* ---------- 配置读写 ---------- */
  function loadConfig() {
    const raw = safeReadJson(configFile) || {};
    const c = Object.assign({}, DEFAULT_CONFIG);
    c.appKey = String(raw.appKey || '').trim();
    c.appSecret = decryptText(raw.appSecretEnc || raw.appSecret || '');
    c.signKey = decryptText(raw.signKeyEnc || raw.signKey || '');
    c.redirectUri = String(raw.redirectUri || DEFAULT_REDIRECT).trim();
    c.remoteRoot = normalizeRemote(raw.remoteRoot || DEFAULT_CONFIG.remoteRoot);
    c.frequencyMinutes = FREQ_OPTIONS.includes(+raw.frequencyMinutes) ? +raw.frequencyMinutes : 30;
    c.enabled = !!raw.enabled;
    c.keepVersions = clampInt(raw.keepVersions, 1, 500, 30);
    c.keepLocal = clampInt(raw.keepLocal, 0, 50, 5);
    c.skipUnchanged = raw.skipUnchanged === undefined ? true : !!raw.skipUnchanged;
    return c;
  }

  function clampInt(v, min, max, def) {
    const n = parseInt(v, 10);
    if (!isFinite(n)) return def;
    return Math.max(min, Math.min(max, n));
  }

  function normalizeRemote(p) {
    let s = String(p || '').trim();
    if (!s) s = DEFAULT_CONFIG.remoteRoot;
    if (!s.startsWith('/')) s = '/' + s;
    if (!s.startsWith('/apps/')) s = '/apps/' + s.replace(/^\/+/,'');
    if (!/\/$/.test(s)) s += '/';
    return s;
  }

  function saveConfig(next) {
    const out = {
      appKey: next.appKey,
      appSecretEnc: encryptText(next.appSecret),
      signKeyEnc: encryptText(next.signKey),
      redirectUri: next.redirectUri,
      remoteRoot: next.remoteRoot,
      frequencyMinutes: next.frequencyMinutes,
      enabled: next.enabled,
      keepVersions: next.keepVersions,
      keepLocal: next.keepLocal,
      skipUnchanged: next.skipUnchanged,
      savedAt: new Date().toISOString(),
      version: version
    };
    writeJsonAtomic(configFile, out);
  }

  function loadToken() {
    const raw = safeReadJson(tokenFile);
    if (!raw || !raw.data) return null;
    const json = decryptText(raw.data);
    if (!json) return null;
    try {
      const t = JSON.parse(json);
      if (!t.access_token) return null;
      return t;
    } catch (e) { return null; }
  }

  function saveToken(t) {
    const payload = Object.assign({}, t, { savedAt: new Date().toISOString() });
    writeJsonAtomic(tokenFile, { enc: secureStorage() ? 'safeStorage' : 'base64', data: encryptText(JSON.stringify(payload)) });
    token = payload;
  }

  function clearToken() {
    token = null;
    try { fs.unlinkSync(tokenFile); } catch (e) { }
  }

  function loadState() {
    const raw = safeReadJson(stateFile) || {};
    return {
      lastCheckAt: raw.lastCheckAt || '',
      lastSuccessAt: raw.lastSuccessAt || '',
      lastSyncAt: raw.lastSyncAt || raw.lastSuccessAt || raw.lastCheckAt || '',
      lastAttemptAt: raw.lastAttemptAt || '',
      lastError: raw.lastError || '',
      lastErrorAt: raw.lastErrorAt || '',
      lastFingerprint: raw.lastFingerprint || '',
      lastRemotePath: raw.lastRemotePath || '',
      lastSize: +raw.lastSize || 0,
      nextRunAt: +raw.nextRunAt || 0,
      lastResult: raw.lastResult || '',
      lastDurationMs: +raw.lastDurationMs || 0
    };
  }

  function saveState() {
    writeJsonAtomic(stateFile, state);
  }

  /* ---------- 指纹 ---------- */
  function fingerprint() {
    const items = [];
    function walk(dir, rel) {
      let list = [];
      try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
      list.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
      for (const it of list) {
        if (it.name === '.DS_Store') continue;
        const full = path.join(dir, it.name);
        const r = rel ? rel + '/' + it.name : it.name;
        if (it.isDirectory()) { walk(full, r); continue; }
        if (!it.isFile()) continue;
        let st;
        try { st = fs.statSync(full); } catch (e) { continue; }
        items.push(r + '|' + st.size + '|' + Math.round(st.mtimeMs));
      }
    }
    walk(dataDir, '');
    return crypto.createHash('sha1').update(items.join('\n')).digest('hex');
  }

  /* ---------- token ---------- */
  async function accessToken(force) {
    if (!token || force) token = loadToken();
    if (!token) {
      const err = new Error('尚未授权百度网盘，请先点击「授权百度网盘」');
      err.needAuth = true;
      throw err;
    }
    const now = Date.now();
    if (!force && token.expires_at && now < token.expires_at - 120000) return token.access_token;
    if (!token.refresh_token) {
      const err = new Error('授权已过期，请重新授权');
      err.needAuth = true;
      throw err;
    }
    try {
      const j = await baidu.refreshToken({
        appKey: cfg.appKey,
        appSecret: cfg.appSecret,
        refreshToken: token.refresh_token
      });
      const next = {
        access_token: j.access_token,
        refresh_token: j.refresh_token || token.refresh_token,
        expires_at: now + (Number(j.expires_in) || 2592000) * 1000,
        scope: j.scope || token.scope || '',
        refreshed_at: new Date().toISOString()
      };
      saveToken(next);
      log('info', 'access_token 已刷新');
      return next.access_token;
    } catch (e) {
      log('error', '刷新 access_token 失败：' + e.message);
      const err = new Error('授权已失效，请重新授权（' + e.message + '）');
      err.needAuth = true;
      throw err;
    }
  }

  /* ---------- 对外信息 ---------- */
  function getInfo() {
    if (!cfg) cfg = loadConfig();
    if (!state.lastCheckAt) state = loadState();
    const authorized = !!(token && token.access_token);
    const portMismatch = (function () {
      try {
        const p = +new URL(cfg.redirectUri).port;
        if (!localPort || !p) return '';
        if (p === localPort) return '';
        return '当前服务端口为 ' + localPort + '，与回调地址端口 ' + p + ' 不一致，授权会失败；请关闭占用 ' + p + ' 端口的程序后重启。';
      } catch (e) { return ''; }
    })();

    return {
      supported: true,
      version: version,
      secureStorage: !!secureStorage(),
      configDir: configDir,
      dataDir: dataDir,
      config: {
        appKey: cfg.appKey,
        appSecretMasked: mask(cfg.appSecret),
        hasAppSecret: !!cfg.appSecret,
        signKeyMasked: mask(cfg.signKey),
        hasSignKey: !!cfg.signKey,
        redirectUri: cfg.redirectUri,
        remoteRoot: cfg.remoteRoot,
        frequencyMinutes: cfg.frequencyMinutes,
        frequencyOptions: FREQ_OPTIONS,
        enabled: cfg.enabled,
        keepVersions: cfg.keepVersions,
        keepLocal: cfg.keepLocal,
        skipUnchanged: cfg.skipUnchanged,
        configured: !!(cfg.appKey && cfg.appSecret)
      },
      token: {
        authorized: authorized,
        expiresAt: token && token.expires_at ? new Date(token.expires_at).toISOString() : '',
        refreshedAt: token && token.refreshed_at ? token.refreshed_at : '',
        scope: token && token.scope ? token.scope : ''
      },
      state: Object.assign({}, state, { running: running, nextRunAt: state.nextRunAt || 0 }),
      warnings: portMismatch ? [portMismatch] : []
    };
  }

  /* ---------- 配置更新 ---------- */
  function updateConfig(patch) {
    if (!cfg) cfg = loadConfig();
    const p = patch || {};
    const next = Object.assign({}, cfg);

    if (p.appKey !== undefined) next.appKey = String(p.appKey || '').trim();
    if (p.appSecret !== undefined) {
      const v = String(p.appSecret || '').trim();
      if (v) next.appSecret = v;
    }
    if (p.clearAppSecret) next.appSecret = '';
    if (p.signKey !== undefined) {
      const v = String(p.signKey || '').trim();
      if (v) next.signKey = v;
    }
    if (p.redirectUri !== undefined) {
      const v = String(p.redirectUri || '').trim();
      if (v && !/^https?:\/\//i.test(v)) throw new Error('回调地址需要以 http:// 或 https:// 开头');
      if (v) next.redirectUri = v;
    }
    if (p.remoteRoot !== undefined) next.remoteRoot = normalizeRemote(p.remoteRoot);
    if (p.frequencyMinutes !== undefined) {
      const f = +p.frequencyMinutes;
      if (!FREQ_OPTIONS.includes(f)) throw new Error('不支持的上传频率');
      next.frequencyMinutes = f;
    }
    if (p.enabled !== undefined) next.enabled = !!p.enabled;
    if (p.keepVersions !== undefined) next.keepVersions = clampInt(p.keepVersions, 1, 500, 30);
    if (p.keepLocal !== undefined) next.keepLocal = clampInt(p.keepLocal, 0, 50, 5);
    if (p.skipUnchanged !== undefined) next.skipUnchanged = !!p.skipUnchanged;

    if (p.appKey !== undefined && next.appKey !== cfg.appKey) clearToken();
    if (p.clearAppSecret) clearToken();

    cfg = next;
    saveConfig(cfg);

    if (cfg.enabled && !running) {
      const base = Date.now();
      if (!state.nextRunAt || state.nextRunAt < base) {
        state.nextRunAt = base + 60000;
        saveState();
      }
    }
    log('info', '备份配置已更新（频率 ' + cfg.frequencyMinutes + ' 分钟，自动备份 ' + (cfg.enabled ? '开启' : '关闭') + '）');
    return getInfo();
  }

  /* ---------- 授权 ---------- */
  function startAuth() {
    if (!cfg) cfg = loadConfig();
    if (!cfg.appKey) throw new Error('请先填写 AppKey');
    if (!cfg.appSecret) throw new Error('请先填写 SecretKey');
    const url = baidu.buildAuthUrl({
      appKey: cfg.appKey,
      redirectUri: cfg.redirectUri,
      scope: 'basic,netdisk'
    });
    log('info', '开始 OAuth 授权');
    return { url: url, redirectUri: cfg.redirectUri };
  }

  async function handleCallback(query) {
    if (!cfg) cfg = loadConfig();
    const q = query || {};
    if (q.error) throw new Error(q.error_description || q.error);
    if (!q.code) throw new Error('回调缺少授权码');
    const j = await baidu.exchangeToken({
      appKey: cfg.appKey,
      appSecret: cfg.appSecret,
      code: q.code,
      redirectUri: cfg.redirectUri
    });
    saveToken({
      access_token: j.access_token,
      refresh_token: j.refresh_token || '',
      expires_at: Date.now() + (Number(j.expires_in) || 2592000) * 1000,
      scope: j.scope || '',
      obtained_at: new Date().toISOString()
    });
    state.lastError = '';
    state.nextRunAt = Date.now() + cfg.frequencyMinutes * 60000;
    saveState();
    log('info', '授权成功，access_token 已保存');
    return getInfo();
  }

  /* ---------- 测试连接 ---------- */
  async function testConnection() {
    if (!cfg) cfg = loadConfig();
    const tk = await accessToken();
    const u = await baidu.userInfo(tk);
    const q = await baidu.quota(tk);
    await baidu.ensureDir(tk, cfg.remoteRoot);
    const list = await baidu.listDir(tk, cfg.remoteRoot);
    const snaps = list.filter(x => !x.isdir && SNAPSHOT_RE.test(x.server_filename || ''));
    return {
      ok: true,
      user: u.net_name || u.baidu_name || '',
      vipType: u.vip_type,
      total: q.total,
      used: q.used,
      free: q.free,
      remoteRoot: cfg.remoteRoot,
      remoteFiles: snaps.length,
      checkedAt: new Date().toISOString()
    };
  }

  /* ---------- 备份 ---------- */
  async function runBackup(runOpts) {
    const o = runOpts || {};
    if (!cfg) cfg = loadConfig();
    if (!state.lastCheckAt) state = loadState();

    if (running) return { ok: false, busy: true, message: '备份正在进行中' };
    running = true;
    state.lastAttemptAt = new Date().toISOString();
    saveState();

    const startedAt = Date.now();
    const reason = o.reason || 'auto';
    let result = { ok: false };
    let zipPath = '';
    try {
      if (!cfg.appKey || !cfg.appSecret) throw new Error('请先填写 AppKey 与 SecretKey 并保存');
      const tk = await accessToken();

      const fp = fingerprint();
      state.lastCheckAt = new Date().toISOString();
      if (!o.force && cfg.skipUnchanged && state.lastFingerprint && state.lastFingerprint === fp && state.lastRemotePath) {
        let remoteExists = false;
        try {
          const remoteList = await baidu.listDir(tk, cfg.remoteRoot);
          remoteExists = remoteList.some(x => !x.isdir && x.path === state.lastRemotePath);
        } catch (e) {
          log('warn', '检查远端最新快照失败：' + e.message);
        }
        if (remoteExists) {
          state.lastResult = 'unchanged';
          state.lastSyncAt = new Date().toISOString();
          state.lastDurationMs = Date.now() - startedAt;
          state.nextRunAt = Date.now() + cfg.frequencyMinutes * 60000;
          saveState();
          log('info', '数据未变化，跳过本次上传');
          result = { ok: true, skipped: true, message: '数据没有变化，跳过上传' };
          return result;
        }
        log('info', '远端最新快照不存在，重新上传');
      }

      const dataFile = path.join(dataDir, 'data.json');
      if (!fs.existsSync(dataFile)) throw new Error('data 目录下还没有 data.json');

      const now = new Date();
      fs.mkdirSync(cacheDir, { recursive: true });
      let zipName = stampName(now);
      let zipAt = new Date(now.getTime());
      while (fs.existsSync(path.join(cacheDir, zipName))) {
        zipAt = new Date(zipAt.getTime() + 1000);
        zipName = stampName(zipAt);
      }
      zipPath = path.join(cacheDir, zipName);
      const dataBuf = fs.readFileSync(dataFile);
      const dataHash = sha256(dataBuf);

      const manifest = {
        app: 'WorkLedger',
        version: version,
        createdAt: zipAt.toISOString(),
        host: os.hostname(),
        dataJsonSha256: dataHash,
        dataJsonSize: dataBuf.length,
        dataDir: path.basename(dataDir)
      };

      const stat = zipDirectory(dataDir, zipPath, {
        prefix: '',
        replace: { 'data.json': dataBuf },
        extra: [{ name: 'manifest.json', data: JSON.stringify(manifest, null, 2), mtime: now }]
      });
      log('info', '已生成快照 ' + zipName + '（' + stat.files + ' 个文件，' + stat.size + ' 字节）');

      const zipBuf = fs.readFileSync(zipPath);
      const remotePath = cfg.remoteRoot + zipName;

      await baidu.ensureDir(tk, cfg.remoteRoot);
      const up = await baidu.uploadFile(tk, remotePath, zipBuf);

      /* 远端校验大小 */
      try {
        const list = await baidu.listDir(tk, cfg.remoteRoot);
        const hit = list.filter(x => !x.isdir && x.server_filename === zipName)[0];
        if (hit && +hit.size !== zipBuf.length) throw new Error('远端文件大小与本地不一致');
      } catch (e) {
        log('warn', '远端校验未完成：' + e.message);
      }

      state.lastFingerprint = fp;
      state.lastSuccessAt = new Date().toISOString();
      state.lastSyncAt = state.lastSuccessAt;
      state.lastRemotePath = remotePath;
      state.lastSize = zipBuf.length;
      state.lastError = '';
      state.lastResult = 'success';
      state.lastDurationMs = Date.now() - startedAt;
      state.nextRunAt = Date.now() + cfg.frequencyMinutes * 60000;
      saveState();

      try { await cleanupRemote(tk); } catch (e) { log('warn', '清理远端旧版本失败：' + e.message); }
      cleanupLocal();

      log('info', '备份成功：' + remotePath);
      result = { ok: true, path: remotePath, size: zipBuf.length, files: stat.files, fsId: up.fsId };
    } catch (e) {
      const msg = (e && e.message) || String(e);
      state.lastError = msg;
      state.lastErrorAt = new Date().toISOString();
      state.lastResult = 'error';
      state.lastDurationMs = Date.now() - startedAt;
      const retryMs = Math.min(cfg.frequencyMinutes, 5) * 60000;
      state.nextRunAt = Date.now() + Math.max(60000, retryMs);
      saveState();
      log('error', '备份失败：' + msg);
      result = { ok: false, error: msg, needAuth: !!e.needAuth };
    } finally {
      running = false;
      state.lastDurationMs = state.lastDurationMs || (Date.now() - startedAt);
    }
    return result;
  }

  async function cleanupRemote(tk) {
    if (!cfg.keepVersions || cfg.keepVersions <= 0) return;
    const list = await baidu.listDir(tk, cfg.remoteRoot);
    const snaps = list.filter(x => !x.isdir && SNAPSHOT_RE.test(x.server_filename || ''))
      .sort((a, b) => (a.server_filename < b.server_filename ? 1 : -1));
    const extra = snaps.slice(cfg.keepVersions);
    if (!extra.length) return;
    const paths = extra.map(x => x.path);
    await baidu.deleteFiles(tk, paths);
    log('info', '已清理远端旧快照 ' + paths.length + ' 个');
  }

  function cleanupLocal() {
    try {
      const files = fs.readdirSync(cacheDir).filter(n => SNAPSHOT_RE.test(n))
        .sort((a, b) => (a < b ? 1 : -1));
      const extra = files.slice(Math.max(0, cfg.keepLocal));
      extra.forEach(n => { try { fs.unlinkSync(path.join(cacheDir, n)); } catch (e) { } });
    } catch (e) { }
  }

  /* ---------- 关闭前检查 ---------- */
  function hasPendingChanges() {
    if (!cfg) cfg = loadConfig();
    if (!state.lastCheckAt && !state.lastSyncAt) state = loadState();
    const dataFile = path.join(dataDir, 'data.json');
    if (!fs.existsSync(dataFile)) return false;
    const fp = fingerprint();
    if (!state.lastFingerprint) return true;
    if (state.lastResult === 'error') return true;
    return fp !== state.lastFingerprint;
  }

  /* ---------- 调度 ---------- */
  function tick() {
    if (!cfg) cfg = loadConfig();
    if (!state.lastCheckAt) state = loadState();
    if (!cfg.enabled || running) return;
    if (!token || !token.access_token) token = loadToken();
    if (!token) return;
    const now = Date.now();
    if (!state.nextRunAt) { state.nextRunAt = now + 60000; saveState(); return; }
    if (now < state.nextRunAt) return;
    runBackup({ reason: 'auto' }).catch(() => { });
  }

  function start() {
    cfg = loadConfig();
    token = loadToken();
    state = loadState();
    const now = Date.now();
    if (cfg.enabled) {
      const lastSync = Date.parse(state.lastSyncAt || state.lastSuccessAt || state.lastCheckAt || '') || 0;
      const intervalMs = cfg.frequencyMinutes * 60000;
      const overdue = !lastSync || (now - lastSync >= intervalMs);
      const hasData = fs.existsSync(path.join(dataDir, 'data.json'));
      if (overdue && hasData && token && token.access_token) {
        state.nextRunAt = now;
        saveState();
        log('info', '启动时距上次同步超过 ' + cfg.frequencyMinutes + ' 分钟，立即同步一次');
        setTimeout(function () {
          runBackup({ reason: 'startup', force: true }).catch(function (e) {
            log('error', '启动同步失败：' + ((e && e.message) || e));
          });
        }, 0);
      } else if (!state.nextRunAt || state.nextRunAt < now) {
        state.nextRunAt = now + 60000;
        saveState();
      }
    }
    timer = setInterval(tick, 30000);
    log('info', '备份服务已启动（' + (cfg.enabled ? '自动备份开，每 ' + cfg.frequencyMinutes + ' 分钟检查' : '自动备份关') + '）');
  }

  function stop() {
    if (timer) clearInterval(timer);
    timer = null;
  }

  return {
    start, stop, tick, getInfo, updateConfig, startAuth, handleCallback,
    testConnection, runBackup, hasPendingChanges,
    setLocalPort: p => { localPort = +p || 0; },
    isRunning: () => running,
    paths: { configDir, configFile, tokenFile, stateFile, logFile, cacheDir }
  };
}

module.exports = { createBackupManager, FREQ_OPTIONS, DEFAULT_CONFIG, stampName, mask };
