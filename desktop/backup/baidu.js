/* 百度网盘开放平台客户端：OAuth2.0 授权、分片上传、目录与文件管理
 * 只依赖 Node 内置模块，不引入第三方 SDK。
 * 接口参考：https://pan.baidu.com/union/document/oauth 与 upload
 */
'use strict';

const https = require('https');
const crypto = require('crypto');

const OAUTH_BASE = 'https://openapi.baidu.com/oauth/2.0';
const PAN_BASE = 'https://pan.baidu.com';
const PCS_BASE = 'https://d.pcs.baidu.com';
const USER_AGENT = 'pan.baidu.com';
const BLOCK_SIZE = 4 * 1024 * 1024; // 百度网盘普通用户分片固定 4MB

function qs(obj) {
  const p = new URLSearchParams();
  Object.keys(obj || {}).forEach(k => {
    const v = obj[k];
    if (v === undefined || v === null) return;
    p.append(k, String(v));
  });
  return p.toString();
}

function request(url, options) {
  const opts = options || {};
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = https.request({
      protocol: u.protocol,
      hostname: u.hostname,
      port: u.port || 443,
      path: u.pathname + u.search,
      method: opts.method || 'GET',
      headers: Object.assign({ 'User-Agent': USER_AGENT, 'Accept': '*/*' }, opts.headers || {})
    }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
      res.on('error', reject);
    });
    req.setTimeout(opts.timeout || 60000, () => req.destroy(new Error('请求超时')));
    req.on('error', reject);
    if (opts.body) req.write(opts.body);
    req.end();
  });
}

async function requestJson(url, options) {
  const r = await request(url, options);
  const text = r.body.toString('utf8');
  let json = null;
  try { json = JSON.parse(text); } catch (e) { json = null; }
  if (!json) {
    const err = new Error('接口返回非 JSON（HTTP ' + r.status + '）：' + text.slice(0, 160));
    err.status = r.status;
    throw err;
  }
  return json;
}

function panError(j, action) {
  if (!j) return null;
  const hasErrno = j.errno !== undefined;
  const hasErrorCode = j.error_code !== undefined;
  if (!hasErrno && !hasErrorCode) return null;
  const raw = hasErrno ? j.errno : j.error_code;
  if (raw === 0 || raw === '0') return null;
  const map = {
    '-6': '授权失效，请重新授权百度网盘',
    '-7': '文件或目录不存在',
    '2': '参数错误',
    '3': '应用没有该接口权限（开放平台未开通）',
    '4': '文件不存在',
    '5': '目录不存在',
    '6': '文件已存在',
    '8': '目录已存在',
    '12': '批量操作数量超限',
    '110': 'access_token 已失效，请重新授权',
    '111': 'access_token 已失效，请重新授权',
    '31066': '文件不存在或已被删除',
    '31023': '参数错误',
    '31064': '文件已存在',
    '31065': '文件或目录名非法',
    '31061': '文件已存在',
    '31363': '空间不足',
    '31364': '请求过于频繁，请稍后再试',
    '20017': '登录凭证无效，请重新授权'
  };
  const code = String(raw);
  const msg = map[code] || j.errmsg || j.error_msg || j.show_msg || ('接口错误 ' + code);
  const err = new Error((action ? action + '失败：' : '') + msg + '（错误码 ' + code + '）');
  err.errno = raw;
  return err;
}

/* ---------- OAuth ---------- */

function buildAuthUrl(o) {
  const p = qs({
    client_id: o.appKey,
    response_type: 'code',
    redirect_uri: o.redirectUri,
    scope: o.scope || 'basic,netdisk',
    display: 'page'
  });
  return OAUTH_BASE + '/authorize?' + p;
}

async function exchangeToken(o) {
  const p = qs({
    grant_type: 'authorization_code',
    code: o.code,
    client_id: o.appKey,
    client_secret: o.appSecret,
    redirect_uri: o.redirectUri
  });
  const j = await requestJson(OAUTH_BASE + '/token?' + p);
  if (j.error) throw new Error(j.error_description || j.error);
  if (!j.access_token) throw new Error('未获取到 access_token');
  return j;
}

async function refreshToken(o) {
  const p = qs({
    grant_type: 'refresh_token',
    refresh_token: o.refreshToken,
    client_id: o.appKey,
    client_secret: o.appSecret
  });
  const j = await requestJson(OAUTH_BASE + '/token?' + p);
  if (j.error) throw new Error(j.error_description || j.error);
  if (!j.access_token) throw new Error('刷新后仍未获取到 access_token');
  return j;
}

/* ---------- 网盘接口 ---------- */

async function apiGet(pathname, params, token) {
  const p = qs(Object.assign({}, params, { access_token: token }));
  return requestJson(PAN_BASE + pathname + '?' + p);
}

async function apiPost(pathname, form, token) {
  const body = Object.assign({}, form || {});
  const query = { access_token: token };
  /* method / opera 必须放在查询串，放在表单会被判为 Unsupported open api */
  ['method', 'opera'].forEach(k => {
    if (body[k] !== undefined) { query[k] = body[k]; delete body[k]; }
  });
  const url = PAN_BASE + pathname + '?' + qs(query);
  const text = qs(body);
  return requestJson(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
      'Content-Length': Buffer.byteLength(text)
    },
    body: text
  });
}

async function userInfo(token) {
  const j = await apiGet('/rest/2.0/xpan/nas', { method: 'uinfo' }, token);
  const err = panError(j, '读取账号信息');
  if (err) throw err;
  return j;
}

async function quota(token) {
  const j = await apiGet('/api/quota', { checkfree: 1, checkexpire: 1 }, token);
  const err = panError(j, '读取网盘容量');
  if (err) throw err;
  return j;
}

/** 创建目录（已存在视为成功） */
async function ensureDir(token, dirPath) {
  const clean = String(dirPath || '').replace(/\/+$/, '');
  if (!clean) return;
  if (!clean.startsWith('/apps/')) throw new Error('远端目录必须以 /apps/ 开头（开放平台应用目录限制）');
  const segs = clean.split('/').filter(Boolean);
  let cur = '';
  for (const s of segs) {
    cur += '/' + s;
    if (cur === '/apps') continue;
    const j = await apiPost('/rest/2.0/xpan/file', {
      method: 'create',
      path: cur,
      isdir: 1,
      size: 0,
      block_list: '[]',
      rtype: 0
    }, token);
    if (j.errno && j.errno !== -8 && j.errno !== 8 && String(j.errno) !== '31064') {
      const err = panError(j, '创建目录 ' + cur);
      if (err) throw err;
    }
  }
}

function fileMd5(buf) {
  return crypto.createHash('md5').update(buf).digest('hex');
}

function splitBlocks(buf) {
  const blocks = [];
  for (let off = 0; off < buf.length; off += BLOCK_SIZE) {
    blocks.push(buf.slice(off, Math.min(off + BLOCK_SIZE, buf.length)));
  }
  if (!blocks.length) blocks.push(Buffer.alloc(0));
  return blocks;
}

/** 分片上传：precreate → superfile2 → create */
async function uploadFile(token, remotePath, buf, onProgress) {
  if (!String(remotePath).startsWith('/apps/')) throw new Error('上传路径必须以 /apps/ 开头');
  const size = buf.length;
  const blocks = splitBlocks(buf);
  const md5s = blocks.map(fileMd5);

  const pre = await apiPost('/rest/2.0/xpan/file', {
    method: 'precreate',
    path: remotePath,
    size: size,
    isdir: 0,
    autoinit: 1,
    rtype: 3,
    block_list: JSON.stringify(md5s)
  }, token);
  const preErr = panError(pre, '预上传');
  if (preErr) throw preErr;

  const uploadId = pre.uploadid;
  const needSeqs = Array.isArray(pre.block_list) ? pre.block_list : [];

  for (let i = 0; i < needSeqs.length; i++) {
    const seq = Number(needSeqs[i]);
    const data = blocks[seq];
    if (!data) continue;
    const md5 = await uploadPart(token, remotePath, uploadId, seq, data);
    if (md5) md5s[seq] = md5;
    if (typeof onProgress === 'function') onProgress((i + 1) / Math.max(1, needSeqs.length));
  }

  const j = await apiPost('/rest/2.0/xpan/file', {
    method: 'create',
    path: remotePath,
    size: size,
    isdir: 0,
    rtype: 3,
    uploadid: uploadId,
    block_list: JSON.stringify(md5s)
  }, token);
  const err = panError(j, '合并文件');
  if (err) throw err;
  return { path: remotePath, size: size, fsId: j.fs_id };
}

/** 上传单个分片（multipart/form-data，字段名 file） */
function uploadPart(token, remotePath, uploadId, partSeq, data) {
  const boundary = '----PMBoundary' + crypto.randomBytes(8).toString('hex');
  const head = Buffer.from(
    '--' + boundary + '\r\n' +
    'Content-Disposition: form-data; name="file"; filename="blob"\r\n' +
    'Content-Type: application/octet-stream\r\n\r\n',
    'utf8'
  );
  const tail = Buffer.from('\r\n--' + boundary + '--\r\n', 'utf8');
  const body = Buffer.concat([head, data, tail]);

  const query = qs({
    method: 'upload',
    type: 'tmpfile',
    path: remotePath,
    uploadid: uploadId,
    partseq: partSeq,
    access_token: token
  });
  const url = PCS_BASE + '/rest/2.0/pcs/superfile2?' + query;

  return request(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'multipart/form-data; boundary=' + boundary,
      'Content-Length': body.length
    },
    body: body,
    timeout: 120000
  }).then(r => {
    let j = null;
    try { j = JSON.parse(r.body.toString('utf8')); } catch (e) { j = null; }
    if (!j) throw new Error('分片上传返回异常（HTTP ' + r.status + '）');
    if (j.error_code || j.errno) throw new Error('分片上传失败：' + (j.error_msg || j.errmsg || ('错误 ' + (j.error_code || j.errno))));
    return j.md5 || '';
  });
}

async function listDir(token, dirPath) {
  const j = await apiGet('/rest/2.0/xpan/file', {
    method: 'list',
    dir: dirPath,
    order: 'name',
    start: 0,
    limit: 1000,
    web: 1
  }, token);
  const err = panError(j, '读取远端目录');
  if (err) throw err;
  return Array.isArray(j.list) ? j.list : [];
}

async function deleteFiles(token, paths) {
  if (!paths || !paths.length) return;
  /* 删除必须走 filemanager 接口：method=file 会被开放平台判为 internal error（31296） */
  const j = await apiPost('/rest/2.0/xpan/file', {
    method: 'filemanager',
    opera: 'delete',
    async: 1,
    filelist: JSON.stringify(paths)
  }, token);
  const err = panError(j, '删除远端文件');
  if (err) throw err;
  return j;
}

module.exports = {
  BLOCK_SIZE,
  buildAuthUrl,
  exchangeToken,
  refreshToken,
  userInfo,
  quota,
  ensureDir,
  uploadFile,
  listDir,
  deleteFiles,
  panError
};
