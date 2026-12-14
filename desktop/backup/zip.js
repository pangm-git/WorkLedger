/* 极简 ZIP 打包器：不依赖第三方库，供数据快照备份使用
 * 支持 UTF-8 文件名、deflate 压缩、标准中央目录，Windows 资源管理器可直接解压。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c;
  }
  return t;
})();

function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

/* MS-DOS 时间戳（本地时间） */
function dosStamp(date) {
  const d = date instanceof Date ? date : new Date(date || Date.now());
  const y = Math.max(1980, d.getFullYear());
  const time = ((d.getHours() & 31) << 11) | ((d.getMinutes() & 63) << 5) | ((d.getSeconds() / 2) & 31);
  const day = (((y - 1980) & 127) << 9) | (((d.getMonth() + 1) & 15) << 5) | (d.getDate() & 31);
  return { time: time & 0xFFFF, date: day & 0xFFFF };
}

/** 由 { name, data, mtime } 列表生成 ZIP Buffer */
function buildZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const e of entries) {
    const name = String(e.name || '').replace(/\\/g, '/').replace(/^\/+/, '');
    if (!name) continue;
    const data = Buffer.isBuffer(e.data) ? e.data : Buffer.from(e.data == null ? '' : e.data);
    const crc = crc32(data);
    const deflated = zlib.deflateRawSync(data, { level: 9 });
    const useDeflate = deflated.length < data.length;
    const body = useDeflate ? deflated : data;
    const method = useDeflate ? 8 : 0;
    const stamp = dosStamp(e.mtime);
    const nameBuf = Buffer.from(name, 'utf8');

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);          // UTF-8 文件名
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(stamp.time, 10);
    local.writeUInt16LE(stamp.date, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);

    localParts.push(local, nameBuf, body);

    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(0x0800, 8);
    cd.writeUInt16LE(method, 10);
    cd.writeUInt16LE(stamp.time, 12);
    cd.writeUInt16LE(stamp.date, 14);
    cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(body.length, 20);
    cd.writeUInt32LE(data.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt16LE(0, 30);
    cd.writeUInt16LE(0, 32);
    cd.writeUInt16LE(0, 34);
    cd.writeUInt16LE(0, 36);
    cd.writeUInt32LE(0, 38);
    cd.writeUInt32LE(offset, 42);

    centralParts.push(cd, nameBuf);
    offset += 30 + nameBuf.length + body.length;
  }

  const cdBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, cdBuf, eocd]);
}

/** 递归收集目录下的文件条目（跳过符号链接与隐藏临时文件） */
function collectEntries(rootDir, options) {
  const opts = options || {};
  const out = [];
  const prefix = opts.prefix || '';
  let total = 0;

  function walk(dir, rel) {
    let items;
    try { items = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
    items.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const item of items) {
      if (item.name === '.DS_Store') continue;
      if (opts.skip && opts.skip(item.name, rel)) continue;
      const full = path.join(dir, item.name);
      const nextRel = rel ? rel + '/' + item.name : item.name;
      if (item.isDirectory()) { walk(full, nextRel); continue; }
      if (!item.isFile()) continue;
      let st;
      try { st = fs.statSync(full); } catch (e) { continue; }
      if (st.size > (opts.maxFileBytes || 512 * 1024 * 1024)) continue;
      const data = fs.readFileSync(full);
      out.push({ name: prefix + nextRel, data: data, mtime: st.mtime, size: st.size, mtimeMs: st.mtimeMs });
      total += st.size;
    }
  }

  walk(rootDir, '');
  return { entries: out, totalBytes: total };
}

/** 直接生成 zip 文件，返回 { file, size, files, bytes } */
function zipDirectory(rootDir, outFile, options) {
  const opts = options || {};
  const collected = collectEntries(rootDir, opts);
  const entries = collected.entries.slice();
  if (opts.replace) {
    Object.keys(opts.replace).forEach(name => {
      const hit = entries.filter(x => x.name === name)[0];
      if (hit) hit.data = opts.replace[name];
    });
  }
  (opts.extra || []).forEach(x => entries.push({ name: x.name, data: Buffer.from(x.data), mtime: x.mtime || new Date() }));
  entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const buf = buildZip(entries);
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, buf);
  return { file: outFile, size: buf.length, files: entries.length, rawBytes: collected.totalBytes };
}

module.exports = { buildZip, collectEntries, zipDirectory, crc32 };
