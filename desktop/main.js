/* WorkLedger 桌面版主进程 */
'use strict';

const { app, BrowserWindow, Menu, shell, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { startServer, resolveDataDir } = require('./server');
const { createBackupManager } = require('./backup/manager');

const PRODUCT = 'WorkLedger';
const APP_USER_MODEL_ID = 'com.workledger.desktop';
let mainWindow = null;
let serverInfo = null;
let backup = null;
let taskbarTimer = null;
let allowWindowClose = false;
let closingForSync = false;
let closeDialogOpen = false;
let syncWaitWindow = null;

function sleep(ms) {
  return new Promise(function (resolve) { setTimeout(resolve, ms); });
}

function setMainWindowClosable(value) {
  try { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.setClosable(!!value); } catch (e) { }
}

function setMainWindowEnabled(value) {
  try { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.setEnabled(!!value); } catch (e) { }
}

function showSyncWaitWindow() {
  if (syncWaitWindow && !syncWaitWindow.isDestroyed()) return;
  syncWaitWindow = new BrowserWindow({
    width: 460,
    height: 190,
    parent: mainWindow,
    modal: true,
    frame: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    closable: false,
    show: false,
    skipTaskbar: true,
    backgroundColor: '#ffffff',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  const html = '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">' +
    '<style>' +
    'html,body{height:100%;margin:0;font-family:"Microsoft YaHei","Segoe UI",sans-serif;background:#fff;color:#1f2937}' +
    'body{display:flex;align-items:center;justify-content:center;box-sizing:border-box;padding:22px}' +
    '.box{display:flex;gap:16px;align-items:center;width:100%}' +
    '.spinner{width:36px;height:36px;border:3px solid #dbeafe;border-top-color:#2563eb;border-radius:50%;animation:spin 0.9s linear infinite;flex:0 0 auto}' +
    '@keyframes spin{to{transform:rotate(360deg)}}' +
    '.title{font-size:16px;font-weight:600;margin:0 0 6px}' +
    '.sub{font-size:13px;color:#6b7280;line-height:1.7;margin:0}' +
    '</style></head><body><div class="box"><div class="spinner"></div><div>' +
    '<p class="title">正在同步到百度网盘…</p>' +
    '<p class="sub">请稍候，同步完成前暂时不能关闭应用。<br>同步结束后会自动继续退出。</p>' +
    '</div></div></body></html>';
  syncWaitWindow.loadURL('data:text/html;charset=UTF-8,' + encodeURIComponent(html));
  const showWait = function () {
    if (syncWaitWindow && !syncWaitWindow.isDestroyed() && closingForSync) {
      syncWaitWindow.show();
      try { syncWaitWindow.focus(); } catch (e) { }
    }
  };
  syncWaitWindow.once('ready-to-show', showWait);
  syncWaitWindow.webContents.once('did-finish-load', showWait);
  syncWaitWindow.on('close', function (e) {
    if (closingForSync) e.preventDefault();
  });
  syncWaitWindow.on('closed', function () { syncWaitWindow = null; });
}

function endSyncWaitWindow() {
  closingForSync = false;
  setMainWindowClosable(true);
  setMainWindowEnabled(true);
  if (syncWaitWindow && !syncWaitWindow.isDestroyed()) {
    try { syncWaitWindow.destroy(); } catch (e) { }
  }
  syncWaitWindow = null;
}

async function flushRendererData() {
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  try {
    await mainWindow.webContents.executeJavaScript(
      'new Promise(function(resolve){' +
      'try{' +
      'var p=(window.Store&&window.Store.flushNow)?window.Store.flushNow():true;' +
      'var w=(window.WeeklyStore&&window.WeeklyStore.flush)?window.WeeklyStore.flush():true;' +
      'Promise.all([Promise.resolve(p),Promise.resolve(w)]).then(function(){resolve(true);},function(){resolve(false);});' +
      '}catch(e){resolve(false);}' +
      '})',
      true
    );
    return true;
  } catch (e) {
    return false;
  }
}

async function syncBeforeClose() {
  if (!backup) return;
  closingForSync = true;
  setMainWindowClosable(false);
  setMainWindowEnabled(false);

  let result = { ok: false, error: '同步失败' };
  try {
    showSyncWaitWindow();
    result = await backup.runBackup({ reason: 'close', force: true });
    if (result && result.busy) {
      let waited = 0;
      while (backup.isRunning() && waited < 300000) {
        await sleep(500);
        waited += 500;
      }
      if (backup.hasPendingChanges()) {
        result = await backup.runBackup({ reason: 'close', force: true });
      } else {
        result = { ok: true, skipped: true };
      }
    }
  } catch (e) {
    result = { ok: false, error: (e && e.message) || String(e) };
  } finally {
    endSyncWaitWindow();
  }

  if (result && result.ok) {
    allowWindowClose = true;
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.close();
    return;
  }

  const r = await dialog.showMessageBox(mainWindow, {
    type: 'error',
    title: '同步失败',
    message: '数据同步失败，是否仍然退出？',
    detail: (result && (result.error || result.message)) || '未知错误',
    buttons: ['仍然退出', '返回应用'],
    defaultId: 1,
    cancelId: 1,
    noLink: true
  });
  if (r.response === 0) {
    allowWindowClose = true;
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.close();
  }
}

async function handleCloseRequest() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (closeDialogOpen) return;
  closeDialogOpen = true;
  try {
    if (!backup) {
      allowWindowClose = true;
      mainWindow.close();
      return;
    }

    let info = null;
    try { info = backup.getInfo(); } catch (e) { info = null; }
    if (!info || !info.config.configured || !info.token.authorized || !info.config.enabled) {
      allowWindowClose = true;
      mainWindow.close();
      return;
    }

    if (backup.isRunning()) {
      await dialog.showMessageBox(mainWindow, {
        type: 'info',
        title: '正在同步',
        message: '云端同步正在进行中',
        detail: '请等待本次同步完成后再关闭应用。',
        buttons: ['知道了'],
        noLink: true
      });
      return;
    }

    await flushRendererData();
    if (!backup.hasPendingChanges()) {
      allowWindowClose = true;
      mainWindow.close();
      return;
    }

    const r = await dialog.showMessageBox(mainWindow, {
      type: 'question',
      title: '退出前同步',
      message: '检测到本地数据有变化',
      detail: '是否先将最新数据同步到百度网盘，再退出？\n\n选择「不同步」后，修改仍保存在本机，下次打开应用会继续同步。',
      buttons: ['立即同步并退出', '不同步，直接退出', '取消'],
      defaultId: 0,
      cancelId: 2,
      noLink: true
    });
    if (r.response === 2) return;
    if (r.response === 1) {
      allowWindowClose = true;
      mainWindow.close();
      return;
    }
    await syncBeforeClose();
  } finally {
    closeDialogOpen = false;
  }
}


/* Windows 任务栏统一身份：安装版与便携版共用同一个 AUMID */
if (process.platform === 'win32') {
  app.setAppUserModelId(APP_USER_MODEL_ID);
}

/* 便于自动化验证：设置 PM_DEBUG_PORT 可开启远程调试端口 */
if (process.env.PM_DEBUG_PORT) {
  app.commandLine.appendSwitch('remote-debugging-port', String(process.env.PM_DEBUG_PORT));
}

/* 程序目录：
 *  - 便携版：electron-builder 会注入 PORTABLE_EXECUTABLE_DIR（exe 所在目录）
 *  - 安装版：exe 所在目录
 *  - 开发：desktop/ */
function appRootDir() {
  if (process.env.PORTABLE_EXECUTABLE_DIR) return process.env.PORTABLE_EXECUTABLE_DIR;
  return app.isPackaged ? path.dirname(app.getPath('exe')) : __dirname;
}

function ensureAppAssets() {
  const appDir = path.join(__dirname, 'app');
  if (!fs.existsSync(path.join(appDir, 'index.html'))) {
    throw new Error('缺少 app/index.html，请先执行 npm run prepack');
  }
  return appDir;
}

function openDataFolder(dir) {
  shell.openPath(dir).catch(() => { });
}

/* 原生选择文件夹：返回绝对路径，取消返回空字符串 */
async function pickFolder() {
  const win = BrowserWindow.getFocusedWindow() || mainWindow;
  const options = {
    title: '选择项目本地文件夹',
    properties: ['openDirectory', 'createDirectory']
  };
  const r = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
  if (r.canceled || !r.filePaths || !r.filePaths.length) return '';
  return r.filePaths[0];
}

/* 选择发布包根目录 */
async function pickReleaseRoot() {
  const win = BrowserWindow.getFocusedWindow() || mainWindow;
  const options = {
    title: '选择发布包根目录',
    properties: ['openDirectory', 'createDirectory']
  };
  const r = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
  if (r.canceled || !r.filePaths || !r.filePaths.length) return '';
  return r.filePaths[0];
}

/* 发布包源文件：多选文件 / 选择文件夹 */
async function pickSources(mode) {
  const win = BrowserWindow.getFocusedWindow() || mainWindow;
  const isFolder = mode === 'folder';
  const options = {
    title: isFolder ? '选择要加入发布包的文件夹' : '选择要加入发布包的文件（可多选）',
    properties: isFolder ? ['openDirectory'] : ['openFile', 'multiSelections']
  };
  const r = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
  if (r.canceled || !r.filePaths || !r.filePaths.length) return null;
  if (isFolder) return { path: r.filePaths[0] };
  return { paths: r.filePaths };
}

/* 保存文件：弹出另存为对话框，用户自选目录；取消返回空字符串 */
async function saveFileAs(defaultName, base64) {
  const win = BrowserWindow.getFocusedWindow() || mainWindow;
  const name = String(defaultName || 'download.bin');
  const ext = (name.match(/\.[^.]+$/) || ['.xlsx'])[0];
  const options = {
    title: '保存导出文件',
    defaultPath: path.join(app.getPath('documents'), name),
    filters: [
      { name: ext.replace('.', '').toUpperCase() + ' 文件', extensions: [ext.replace('.', '')] },
      { name: '所有文件', extensions: ['*'] }
    ]
  };
  const r = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options);
  if (r.canceled || !r.filePath) return '';
  fs.writeFileSync(r.filePath, Buffer.from(String(base64 || ''), 'base64'));
  return r.filePath;
}

/* 打开任意本机文件夹，返回错误字符串（空表示成功） */
async function openPath(dir) {
  const err = await shell.openPath(dir);
  return err || '';
}

async function openUrl(url) {
  const u = String(url || '').trim();
  if (!/^https?:\/\//i.test(u)) return '只支持 http / https 链接';
  try { await shell.openExternal(u); return ''; } catch (e) { return (e && e.message) || '打开失败'; }
}

async function createWindow() {
  const dataDir = resolveDataDir(appRootDir());
  ensureDir(dataDir);
  const appDir = ensureAppAssets();

  try {
    backup = createBackupManager({
      appRoot: appRootDir(),
      dataDir: dataDir,
      version: app.getVersion()
    });
  } catch (e) {
    backup = null;
    dialog.showErrorBox('云端备份初始化失败', (e && e.message) || String(e));
  }

  serverInfo = await startServer({
    appDir: appDir,
    appRoot: appRootDir(),
    dataDir: dataDir,
    port: 17897,
    version: app.getVersion(),
    backup: backup,
    onOpenFolder: openDataFolder,
    onPickFolder: pickFolder,
    onPickRoot: pickReleaseRoot,
    onPickSources: pickSources,
    onSaveFile: saveFileAs,
    onOpenPath: openPath,
    onOpenUrl: openUrl
  });

  if (backup) {
    try {
      backup.setLocalPort(serverInfo.port);
      backup.start();
    } catch (e) {
      console.warn('[backup] 启动调度失败', e && e.message);
    }
  }

  mainWindow = new BrowserWindow({
    width: 1360,
    height: 900,
    minWidth: 1060,
    minHeight: 700,
    title: PRODUCT + ' · 工作台账',
    backgroundColor: '#f4f6fb',
    icon: path.join(__dirname, 'build', 'icon.ico'),
    autoHideMenuBar: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
      devTools: !app.isPackaged
    }
  });

  mainWindow.loadURL(serverInfo.baseUrl + '/index.html');

  mainWindow.on('close', function (event) {
    if (allowWindowClose) return;
    event.preventDefault();
    if (closingForSync || closeDialogOpen) return;
    handleCloseRequest().catch(function (e) {
      console.warn('[close] 关闭前检查失败', e && e.message ? e.message : e);
    });
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    if (syncWaitWindow && !syncWaitWindow.isDestroyed()) {
      try { syncWaitWindow.destroy(); } catch (e) { }
    }
    syncWaitWindow = null;
    mainWindow = null;
  });
}

function ensureDir(dir) {
  try { fs.mkdirSync(dir, { recursive: true }); } catch (e) { }
}

function isUnderDir(parent, child) {
  const rel = path.relative(path.resolve(parent), path.resolve(child));
  return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel);
}

/* 便携版每次启动都会解压到随机临时目录，从运行窗口固定任务栏时，
 * Windows 会把快捷方式目标记成临时目录里的 WorkLedger.exe。
 * 程序运行期间把任务栏固定项纠正为外层便携 exe，并写入统一 AUMID。 */
function repairPortableTaskbarShortcuts() {
  if (process.platform !== 'win32') return;
  const launcher = process.env.PORTABLE_EXECUTABLE_FILE;
  if (!launcher || !fs.existsSync(launcher)) return;

  const pinDir = process.env.PM_PIN_DIR || path.join(app.getPath('appData'),
    'Microsoft', 'Internet Explorer', 'Quick Launch', 'User Pinned', 'TaskBar');
  let names = [];
  try {
    names = fs.readdirSync(pinDir).filter(n => n.toLowerCase().endsWith('.lnk'));
  } catch (e) { return; }

  const launcherPath = path.resolve(launcher).toLowerCase();
  const currentExe = path.resolve(process.execPath).toLowerCase();

  for (const name of names) {
    const file = path.join(pinDir, name);
    let info = null;
    try { info = shell.readShortcutLink(file); } catch (e) { continue; }
    const target = String((info && info.target) || '').trim();
    if (!target) continue;

    const targetPath = path.resolve(target);
    const base = path.basename(targetPath).toLowerCase();
    const isInner = targetPath.toLowerCase() === currentExe ||
      (base === 'workledger.exe' && isUnderDir(os.tmpdir(), targetPath));
    const isLauncher = targetPath.toLowerCase() === launcherPath;
    const sameAumid = String((info && info.appUserModelId) || '') === APP_USER_MODEL_ID;
    if (!isInner && !isLauncher && !sameAumid) continue;
    if (isLauncher && sameAumid) continue;

    const opts = {
      target: launcher,
      args: info.args || '',
      cwd: path.dirname(launcher),
      description: info.description || (PRODUCT + ' · 工作台账'),
      icon: launcher,
      iconIndex: 0,
      appUserModelId: APP_USER_MODEL_ID
    };
    if (info.toastActivatorClsid) opts.toastActivatorClsid = info.toastActivatorClsid;
    try {
      if (shell.writeShortcutLink(file, 'update', opts)) {
        console.log('[taskbar] 已修复固定快捷方式：' + name);
      }
    } catch (e) {
      console.warn('[taskbar] 修复固定快捷方式失败：' + name, e && e.message ? e.message : e);
    }
  }
}

function watchPortableTaskbar() {
  if (process.platform !== 'win32' || !process.env.PORTABLE_EXECUTABLE_FILE) return;
  repairPortableTaskbarShortcuts();
  if (taskbarTimer) clearInterval(taskbarTimer);
  taskbarTimer = setInterval(repairPortableTaskbarShortcuts, 3000);
  if (taskbarTimer.unref) taskbarTimer.unref();
}

function buildMenu() {
  const template = [
    {
      label: '文件',
      submenu: [
        {
          label: '打开数据文件夹',
          click: () => {
            const dir = serverInfo ? serverInfo.dataDir : resolveDataDir(appRootDir());
            ensureDir(dir);
            shell.openPath(dir);
          }
        },
        {
          label: '立即备份数据…',
          click: async () => {
            if (!mainWindow) return;
            const dir = serverInfo ? serverInfo.dataDir : resolveDataDir(appRootDir());
            const src = path.join(dir, 'data.json');
            if (!fs.existsSync(src)) {
              dialog.showMessageBox(mainWindow, { type: 'info', message: '还没有数据文件', detail: '先在工作台里做一次改动，系统会自动生成 data.json。' });
              return;
            }
            const stamp = new Date().toISOString().slice(0, 10);
            const r = await dialog.showSaveDialog(mainWindow, {
              title: '备份 data.json',
              defaultPath: path.join(app.getPath('documents'), 'WorkLedger-' + stamp + '.json'),
              filters: [{ name: 'JSON', extensions: ['json'] }]
            });
            if (!r.canceled && r.filePath) {
              fs.copyFileSync(src, r.filePath);
              dialog.showMessageBox(mainWindow, { type: 'info', message: '备份完成', detail: r.filePath });
            }
          }
        },
        {
          label: '立即云备份…',
          click: async () => {
            if (!mainWindow || !backup) return;
            const info = backup.getInfo();
            if (!info.config.configured) {
              dialog.showMessageBox(mainWindow, { type: 'info', message: '还没有配置百度网盘', detail: '请到「设置 → 云端备份」填写 AppKey、SecretKey 并完成授权。' });
              return;
            }
            const r = await backup.runBackup({ reason: 'manual', force: true });
            dialog.showMessageBox(mainWindow, {
              type: r.ok ? 'info' : 'error',
              message: r.ok ? '云备份完成' : '云备份失败',
              detail: r.ok ? (r.path || '数据没有变化') : (r.error || '未知错误')
            });
          }
        },
        { type: 'separator' },
        { label: '退出', role: 'quit' }
      ]
    },
    {
      label: '视图',
      submenu: [
        { label: '刷新页面', role: 'reload' },
        { label: '实际大小', role: 'resetZoom' },
        { label: '放大', role: 'zoomIn' },
        { label: '缩小', role: 'zoomOut' },
        { type: 'separator' },
        { label: '全屏', role: 'togglefullscreen' }
      ]
    },
    {
      label: '帮助',
      submenu: [
        {
          label: '关于',
          click: () => {
            dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: '关于 ' + PRODUCT,
              message: PRODUCT + ' ' + app.getVersion(),
              detail: '项目与需求工作台（桌面版）\n数据目录：' + (serverInfo ? serverInfo.dataDir : '') +
                '\n\n数据保存在本机，不上传任何服务器。'
            });
          }
        }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

/* 单实例：再次双击时聚焦已有窗口 */
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    buildMenu();
    watchPortableTaskbar();
    try {
      await createWindow();
    } catch (e) {
      dialog.showErrorBox('启动失败', (e && e.message) || String(e));
      app.quit();
    }
  });

  app.on('window-all-closed', () => {
    app.quit();
  });

  app.on('will-quit', () => {
    if (taskbarTimer) { clearInterval(taskbarTimer); taskbarTimer = null; }
    repairPortableTaskbarShortcuts();
    if (backup) { try { backup.stop(); } catch (e) { } }
  });
}
