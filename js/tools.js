/* ============================================================
 * WorkLedger · 常用工具
 * 依赖：vendor/cryptojs/crypto-js.min.js  DES / 3DES / MD5 / SHA
 *      vendor/smcrypto/sm2.js sm3.js sm4.js  国密算法
 * 桌面版额外：/api/tool/tcp、/api/tool/http 本地代理
 * ============================================================ */
window.Tools = (function () {
  'use strict';

  /* ---------------- 宿主桥接 ---------------- */
  function UI() { return window.WLUI || {}; }
  function esc(s) { return UI().esc ? UI().esc(s) : String(s == null ? '' : s); }
  function ico(n, s) { return UI().icon ? UI().icon(n, s) : ''; }
  function tip(m, t) { try { if (UI().toast) UI().toast(m, t); } catch (e) { } }
  function isNative() { try { return !!(window.Store && Store.S && Store.S.native); } catch (e) { return false; } }

  /* ================= 字节与编码 ================= */
  var TE = new TextEncoder();
  var TD = new TextDecoder('utf-8');

  function hexToBytes(h) {
    var s = String(h == null ? '' : h).replace(/0x/gi, '').replace(/[\s:,\-]/g, '');
    if (s.length % 2) s = '0' + s;
    if (!/^[0-9a-fA-F]*$/.test(s)) throw new Error('不是合法的十六进制字符串');
    var out = new Uint8Array(s.length / 2);
    for (var i = 0; i < out.length; i++) out[i] = parseInt(s.substr(i * 2, 2), 16);
    return out;
  }
  function bytesToHex(b) {
    var u = new Uint8Array(b || []), s = '';
    for (var i = 0; i < u.length; i++) s += (u[i] < 16 ? '0' : '') + u[i].toString(16);
    return s;
  }
  function hexPairs(b) {
    var h = bytesToHex(b), out = [];
    for (var i = 0; i < h.length; i += 2) out.push(h.substr(i, 2));
    return out;
  }
  function bytesToB64(b) {
    var u = new Uint8Array(b || []), s = '', step = 0x8000;
    for (var i = 0; i < u.length; i += step) s += String.fromCharCode.apply(null, u.subarray(i, i + step));
    return btoa(s);
  }
  function b64ToBytes(s) {
    var t = String(s == null ? '' : s).replace(/[^A-Za-z0-9+/=_-]/g, '').replace(/-/g, '+').replace(/_/g, '/');
    var bin = atob(t), u = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return u;
  }
  function bytesToText(b) { try { return TD.decode(b); } catch (e) { return bytesToHex(b); } }
  function hexDump(b) {
    var u = new Uint8Array(b || []), lines = [];
    for (var i = 0; i < u.length; i += 16) {
      var row = u.subarray(i, i + 16), hex = '', asc = '';
      for (var j = 0; j < 16; j++) {
        hex += j < row.length ? ((row[j] < 16 ? '0' : '') + row[j].toString(16) + ' ') : '   ';
        if (j === 7) hex += ' ';
        asc += j < row.length ? (row[j] > 31 && row[j] < 127 ? String.fromCharCode(row[j]) : '.') : ' ';
      }
      lines.push(('00000000' + i.toString(16)).slice(-8) + '  ' + hex + ' |' + asc + '|');
    }
    return lines.join('\n');
  }
  function toBytes(text, enc) {
    if (enc === 'hex') return hexToBytes(text);
    if (enc === 'base64') return b64ToBytes(text);
    return TE.encode(String(text == null ? '' : text));
  }
  function fromBytes(b, enc) {
    if (enc === 'hex') return bytesToHex(b);
    if (enc === 'base64') return bytesToB64(b);
    return bytesToText(b);
  }
  function fitKey(bytes, len) {
    var u = new Uint8Array(len);
    u.set(new Uint8Array(bytes).subarray(0, len));
    return u;
  }
  function toArray(u8) { var a = []; for (var i = 0; i < u8.length; i++) a.push(u8[i]); return a; }

  /* ================= ASN.1 / DER ================= */
  function tlv(buf, off, end) {
    if (off >= end) throw new Error('DER 解析越界');
    var tag = buf[off], p = off + 1, len = buf[p++];
    if (len & 0x80) {
      var n = len & 0x7f; len = 0;
      for (var k = 0; k < n; k++) len = (len << 8) | buf[p++];
    }
    if (p + len > end) throw new Error('DER 长度字段与内容不符');
    var val = buf.subarray(p, p + len);
    var node = { tag: tag, len: len, val: val, raw: buf.subarray(off, p + len), children: null };
    if (tag & 0x20) {
      node.children = [];
      var q = 0;
      while (q < val.length) {
        var c = tlv(val, q, val.length);
        node.children.push(c);
        q += c.raw.length;
      }
    }
    return node;
  }
  function derParse(buf) { return tlv(new Uint8Array(buf), 0, buf.length); }

  function derLenBytes(n) {
    if (n < 0x80) return new Uint8Array([n]);
    var arr = [];
    while (n > 0) { arr.unshift(n & 0xff); n >>= 8; }
    return new Uint8Array([0x80 | arr.length].concat(arr));
  }
  function derCat(parts) {
    var total = 0, i;
    parts = parts.map(function (x) { return x instanceof Uint8Array ? x : new Uint8Array(x); });
    for (i = 0; i < parts.length; i++) total += parts[i].length;
    var out = new Uint8Array(total), off = 0;
    for (i = 0; i < parts.length; i++) { out.set(parts[i], off); off += parts[i].length; }
    return out;
  }
  function derTlv(tag, content) {
    var c = content instanceof Uint8Array ? content : new Uint8Array(content);
    return derCat([new Uint8Array([tag]), derLenBytes(c.length), c]);
  }
  function derSeq(parts) { return derTlv(0x30, derCat(parts)); }
  function derOctet(bytes) { return derTlv(0x04, bytes); }
  function derBit(bytes) { return derTlv(0x03, derCat([new Uint8Array([0]), bytes])); }
  function derNull() { return new Uint8Array([0x05, 0x00]); }
  function derInt0() { return new Uint8Array([0x02, 0x01, 0x00]); }
  function derOid(str) {
    var p = str.split('.').map(Number), out = [p[0] * 40 + p[1]];
    for (var i = 2; i < p.length; i++) {
      var v = p[i], stack = [v & 0x7f];
      v >>= 7;
      while (v > 0) { stack.unshift((v & 0x7f) | 0x80); v >>= 7; }
      out = out.concat(stack);
    }
    return derTlv(0x06, new Uint8Array(out));
  }

  function oidOf(node) {
    if (!node || node.tag !== 0x06) return '';
    var v = node.val, first = v[0], out = [Math.floor(first / 40), first % 40], cur = 0;
    for (var i = 1; i < v.length; i++) {
      cur = (cur << 7) | (v[i] & 0x7f);
      if (!(v[i] & 0x80)) { out.push(cur); cur = 0; }
    }
    return out.join('.');
  }
  var OID_NAME = {
    '1.2.840.113549.1.1.1': 'RSA (rsaEncryption)',
    '1.2.840.113549.1.1.5': 'SHA1 with RSA',
    '1.2.840.113549.1.1.11': 'SHA256 with RSA',
    '1.2.840.113549.1.1.12': 'SHA384 with RSA',
    '1.2.840.113549.1.1.13': 'SHA512 with RSA',
    '1.2.840.113549.1.1.10': 'RSASSA-PSS',
    '1.2.840.10045.2.1': 'EC 椭圆曲线',
    '1.2.840.10045.3.1.7': 'P-256 (prime256v1)',
    '1.3.132.0.34': 'P-384 (secp384r1)',
    '1.2.156.10197.1.301': 'SM2 椭圆曲线',
    '1.2.156.10197.1.401': 'SM3 摘要',
    '1.2.156.10197.1.501': 'SM3 with SM2',
    '1.2.840.10045.4.3.2': 'ECDSA with SHA256',
    '1.2.840.113549.1.9.1': 'emailAddress',
    '2.5.29.14': 'SubjectKeyIdentifier',
    '2.5.29.15': 'KeyUsage',
    '2.5.29.17': 'SubjectAltName',
    '2.5.29.19': 'BasicConstraints',
    '2.5.29.31': 'CRLDistributionPoints',
    '2.5.29.32': 'CertificatePolicies',
    '2.5.29.35': 'AuthorityKeyIdentifier',
    '2.5.29.37': 'ExtendedKeyUsage',
    '1.3.6.1.5.5.7.1.1': 'AuthorityInfoAccess'
  };
  var DN_OID = {
    '2.5.4.3': 'CN', '2.5.4.6': 'C', '2.5.4.7': 'L', '2.5.4.8': 'ST', '2.5.4.9': 'STREET',
    '2.5.4.10': 'O', '2.5.4.11': 'OU', '2.5.4.4': 'SN', '2.5.4.42': 'GN', '2.5.4.5': 'serialNumber',
    '2.5.4.12': 'title', '2.5.4.46': 'dnQualifier', '0.9.2342.19200300.100.1.25': 'DC',
    '1.2.840.113549.1.9.1': 'E'
  };
  function oidName(o) { return OID_NAME[o] || o; }

  function dnOf(node) {
    if (!node || node.tag !== 0x30) return '';
    var parts = [];
    node.children.forEach(function (set) {
      (set.children || []).forEach(function (atv) {
        if (!atv.children || atv.children.length < 2) return;
        var k = DN_OID[oidOf(atv.children[0])] || oidOf(atv.children[0]);
        var v = atv.children[1].val;
        var str = '';
        for (var i = 0; i < v.length; i++) str += String.fromCharCode(v[i]);
        try { str = decodeURIComponent(escape(str)); } catch (e) { }
        parts.push(k + '=' + str);
      });
    });
    return parts.join(', ');
  }
  function timeOf(node) {
    if (!node) return '';
    var s = '';
    for (var i = 0; i < node.val.length; i++) s += String.fromCharCode(node.val[i]);
    s = s.replace(/Z$/, '');
    var y, mo, d, h, mi, se;
    if (node.tag === 0x17) {
      y = +s.substr(0, 2); y += y < 50 ? 2000 : 1900;
      mo = s.substr(2, 2); d = s.substr(4, 2); h = s.substr(6, 2); mi = s.substr(8, 2); se = s.substr(10, 2);
    } else {
      y = s.substr(0, 4); mo = s.substr(4, 2); d = s.substr(6, 2);
      h = s.substr(8, 2); mi = s.substr(10, 2); se = s.substr(12, 2);
    }
    return y + '-' + mo + '-' + d + ' ' + (h || '00') + ':' + (mi || '00') + ':' + (se || '00');
  }

  /* ================= 证书解析 ================= */
  function pemBlocks(text) {
    var out = [], re = /-----BEGIN ([A-Z0-9 ]+)-----([\s\S]*?)-----END \1-----/g, m;
    while ((m = re.exec(String(text)))) {
      var body = m[2].replace(/[^A-Za-z0-9+/=]/g, '');
      try { out.push({ label: m[1], der: b64ToBytes(body) }); } catch (e) { }
    }
    if (!out.length) {
      var raw = String(text || '').replace(/[^A-Za-z0-9+/=]/g, '');
      if (raw.length > 40) { try { out.push({ label: 'BASE64', der: b64ToBytes(raw) }); } catch (e) { } }
    }
    return out;
  }

  function parseCert(der) {
    var root = derParse(der);
    if (root.tag !== 0x30 || !root.children || root.children.length < 3) throw new Error('不是合法的 X.509 证书');
    var tbs = root.children[0], sigAlgNode = root.children[1], sigVal = root.children[2];
    if (tbs.tag !== 0x30) throw new Error('证书结构异常（tbsCertificate）');
    var c = tbs.children.slice(), idx = 0, version = 1, c0 = c[0];
    if (c0 && c0.tag === 0xa0) { version = (c0.children[0].val[0] || 0) + 1; idx = 1; }
    var cert = {
      version: 'V' + version,
      serial: (function () {
        var u = c[idx].val, h = '';
        for (var i = 0; i < u.length; i++) h += (u[i] < 16 ? '0' : '') + u[i].toString(16);
        return h.replace(/^00/, '').toUpperCase() || '00';
      })(),
      der: der
    };
    idx++;
    cert.sigAlg = oidOf(c[idx].children ? c[idx].children[0] : null); idx++;
    cert.issuer = dnOf(c[idx]); idx++;
    var val = c[idx].children;
    cert.notBefore = timeOf(val[0]);
    cert.notAfter = timeOf(val[1]); idx++;
    cert.subject = dnOf(c[idx]); idx++;
    cert.spki = c[idx]; idx++;

    /* 签名算法参数（如 SM2 的 userId 缺省、PSS 参数）忽略 */
    try {
      var algParams = sigAlgNode.children.length > 1 ? sigAlgNode.children[1] : null;
      if (algParams && algParams.tag === 0x06) cert.sigAlgParam = oidOf(algParams);
    } catch (e) { }

    /* BIT STRING：首字节为未使用位数 */
    cert.sigBytes = sigVal.val.subarray(1);
    cert.tbsDer = tbs.raw;

    /* 公钥信息 */
    var spkiAlg = cert.spki.children[0], spkiBits = cert.spki.children[1];
    cert.pubAlgOid = oidOf(spkiAlg.children[0]);
    cert.pubAlgName = oidName(cert.pubAlgOid);
    cert.pubParam = spkiAlg.children.length > 1 ? oidOf(spkiAlg.children[1]) : '';
    cert.pubBytes = spkiBits.val.subarray(1);

    /* 扩展 */
    cert.ext = {};
    cert.extList = [];
    for (var i = idx; i < c.length; i++) {
      if (c[i].tag !== 0xa3) continue;
      var exts = c[i].children[0];
      (exts.children || []).forEach(function (ext) {
        var o = oidOf(ext.children[0]);
        var p = 1, critical = false;
        if (ext.children[1] && ext.children[1].tag === 0x01) { critical = ext.children[1].val[0] !== 0; p = 2; }
        var oct = ext.children[p];
        var info = { oid: o, name: oidName(o), critical: critical, text: '' };
        try { info.text = extText(o, oct.val); } catch (e) { info.text = '(解析失败)'; }
        cert.ext[o] = info;
        cert.extList.push(info);
      });
    }
    return cert;
  }

  function bitsOf(node) {
    var out = [], v = node.val;
    for (var i = 1; i < v.length; i++) {
      for (var b = 7; b >= 0; b--) out.push((v[i] >> b) & 1);
    }
    return out;
  }
  var KU_NAMES = ['digitalSignature', 'nonRepudiation', 'keyEncipherment', 'dataEncipherment',
    'keyAgreement', 'keyCertSign', 'cRLSign', 'encipherOnly', 'decipherOnly'];
  function extText(oid, val) {
    if (oid === '2.5.29.19') {
      var bc = derParse(val), ca = false, pl = '';
      (bc.children || []).forEach(function (n) {
        if (n.tag === 0x01) ca = n.val[0] !== 0;
        if (n.tag === 0x02) pl = '，pathLen=' + n.val[0];
      });
      return 'CA=' + (ca ? 'TRUE' : 'FALSE') + pl;
    }
    if (oid === '2.5.29.15') {
      var bits = bitsOf(derParse(val)), names = [];
      bits.forEach(function (b, i) { if (b && KU_NAMES[i]) names.push(KU_NAMES[i]); });
      return names.join(', ') || '(空)';
    }
    if (oid === '2.5.29.17') {
      var san = derParse(val), items = [];
      (san.children || []).forEach(function (g) {
        var t = g.tag & 0x1f;
        if (t === 2) {
          var s = '';
          for (var i = 0; i < g.val.length; i++) s += String.fromCharCode(g.val[i]);
          items.push('DNS:' + s);
        } else if (t === 7) items.push('IP:' + g.val.join('.'));
        else if (t === 6) {
          var u = '';
          for (var k = 0; k < g.val.length; k++) u += String.fromCharCode(g.val[k]);
          items.push('URI:' + u);
        } else if (t === 1) {
          var e = '';
          for (var q = 0; q < g.val.length; q++) e += String.fromCharCode(g.val[q]);
          items.push('Email:' + e);
        } else items.push('类型' + t + ':' + bytesToHex(g.val));
      });
      return items.join('; ');
    }
    if (oid === '2.5.29.14') return bytesToHex(derParse(val).val).toUpperCase();
    if (oid === '2.5.29.35') {
      var aki = derParse(val), kid = '';
      (aki.children || []).forEach(function (n) { if (n.tag === 0x80) kid = bytesToHex(n.val); });
      return 'keyIdentifier=' + kid.toUpperCase();
    }
    if (oid === '2.5.29.37') {
      var eku = derParse(val), list = [];
      (eku.children || []).forEach(function (n) { list.push(oidName(oidOf(n))); });
      return list.join(', ');
    }
    return bytesToHex(val.subarray(0, 64)) + (val.length > 64 ? ' …(' + val.length + ' 字节)' : '');
  }

  /* SM2 公钥点：SPKI BIT STRING 04||X||Y */
  function sm2PointFromSpki(spki) {
    var bits = spki.children[1].val.subarray(1);
    var h = bytesToHex(bits);
    return h.substr(0, 2) === '04' ? h : '04' + h;
  }

  async function digestHex(name, bytes) {
    var u = new Uint8Array(bytes);
    if (name === 'SM3') return window.sm3 ? sm3(toArray(u)) : '';
    var subtle = (window.crypto && crypto.subtle) ? crypto.subtle : null;
    if (!subtle) return null;
    var d = await subtle.digest(name, u);
    return bytesToHex(new Uint8Array(d));
  }

  async function verifySignatureByAlg(sigAlgOid, spkiNode, sigBytes, dataBytes) {
    var pub = spkiNode.children[1].val.subarray(1);
    if (sigAlgOid === '1.2.156.10197.1.501') {
      if (!window.sm2) throw new Error('未加载 SM2 组件');
      var pubHex = sm2PointFromSpki(spkiNode);
      return sm2.doVerifySignature(toArray(new Uint8Array(dataBytes)), bytesToHex(sigBytes), pubHex, { hash: true, der: true });
    }
    var hashName = { '1.2.840.113549.1.1.5': 'SHA-1', '1.2.840.113549.1.1.11': 'SHA-256', '1.2.840.113549.1.1.12': 'SHA-384', '1.2.840.113549.1.1.13': 'SHA-512' }[sigAlgOid];
    if (hashName) {
      var key = await crypto.subtle.importKey('spki', spkiNode.raw, { name: 'RSASSA-PKCS1-v1_5', hash: hashName }, false, ['verify']);
      return crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, new Uint8Array(sigBytes), new Uint8Array(dataBytes));
    }
    if (sigAlgOid === '1.2.840.10045.4.3.2') {
      var k2 = await crypto.subtle.importKey('spki', spkiNode.raw, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
      return crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k2, new Uint8Array(sigBytes), new Uint8Array(dataBytes));
    }
    throw new Error('暂不支持校验该签名算法：' + oidName(sigAlgOid));
  }

  /* ================= 密钥导入（RSA / SM2） ================= */
  function pemToDer(text) {
    var blocks = pemBlocks(text);
    if (blocks.length) return blocks[0];
    throw new Error('未找到 PEM 内容（需要 -----BEGIN ...-----）');
  }
  function looksPkcs1Public(der) {
    try { var r = derParse(der); return r.children && r.children[0] && r.children[0].tag === 0x02; } catch (e) { return false; }
  }
  function looksPkcs1Private(der) {
    try {
      var r = derParse(der), c = r.children;
      if (!c || c.length < 3) return false;
      return c[0].tag === 0x02 && c[1].tag === 0x02;
    } catch (e) { return false; }
  }
  function rsaPubToSpki(der) {
    return derSeq([derSeq([derOid('1.2.840.113549.1.1.1'), derNull()]), derBit(der)]);
  }
  function rsaPrivToPkcs8(der) {
    return derSeq([derInt0(), derSeq([derOid('1.2.840.113549.1.1.1'), derNull()]), derOctet(der)]);
  }
  async function importRsa(pemText, kind, usage, algName, hashName) {
    var der = pemToDer(pemText).der;
    if (kind === 'public' && looksPkcs1Public(der)) der = rsaPubToSpki(der);
    if (kind === 'private' && looksPkcs1Private(der)) der = rsaPrivToPkcs8(der);
    var alg = { name: algName };
    if (algName !== 'RSAES-PKCS1-v1_5') alg.hash = hashName || 'SHA-256';
    return crypto.subtle.importKey(kind === 'public' ? 'spki' : 'pkcs8', der, alg, false, [usage]);
  }
  /* ---- RSA PKCS#1 v1.5（浏览器 WebCrypto 不支持，用 BigInt 实现） ---- */
  function bytesToBig(b) {
    var h = bytesToHex(b);
    return h ? BigInt('0x' + h) : BigInt(0);
  }
  function bigToBytes(n, len) {
    var h = n.toString(16);
    if (h.length % 2) h = '0' + h;
    var out = hexToBytes(h);
    if (len && out.length < len) {
      var p = new Uint8Array(len);
      p.set(out, len - out.length);
      return p;
    }
    return out;
  }
  function modPow(base, exp, mod) {
    var r = BigInt(1), b = base % mod, e = exp;
    while (e > BigInt(0)) {
      if (e & BigInt(1)) r = (r * b) % mod;
      b = (b * b) % mod;
      e >>= BigInt(1);
    }
    return r;
  }
  function rsaPubNumbers(pemText) {
    var der = pemToDer(pemText).der;
    if (looksPkcs1Public(der)) {
      var r0 = derParse(der);
      return { n: bytesToBig(r0.children[0].val), e: bytesToBig(r0.children[1].val) };
    }
    var root = derParse(der);
    var bits = root.children[1].val.subarray(1);
    var r1 = derParse(bits);
    return { n: bytesToBig(r1.children[0].val), e: bytesToBig(r1.children[1].val) };
  }
  function rsaPrivNumbers(pemText) {
    var der = pemToDer(pemText).der;
    var r;
    if (looksPkcs1Private(der)) {
      r = derParse(der);
    } else {
      var root = derParse(der), oct = null;
      (root.children || []).forEach(function (x) { if (x.tag === 0x04 && !oct) oct = x; });
      if (!oct) throw new Error('PKCS#8 私钥结构异常');
      r = derParse(oct.val);
    }
    var c = r.children;
    return { n: bytesToBig(c[1].val), e: bytesToBig(c[2].val), d: bytesToBig(c[3].val) };
  }
  function rsaPkcs1Encrypt(pemText, data) {
    var k = rsaPubNumbers(pemText);
    var keyLen = Math.ceil(k.n.toString(16).length / 2);
    if (data.length > keyLen - 11) throw new Error('明文过长：PKCS#1 v1.5 最多 ' + (keyLen - 11) + ' 字节');
    var psLen = keyLen - 3 - data.length;
    var em = new Uint8Array(keyLen);
    em[0] = 0x00; em[1] = 0x02;
    var rnd = new Uint8Array(psLen);
    crypto.getRandomValues(rnd);
    for (var i = 0; i < psLen; i++) em[2 + i] = rnd[i] === 0 ? 1 : rnd[i];
    em[2 + psLen] = 0x00;
    em.set(data, 3 + psLen);
    var c = modPow(bytesToBig(em), k.e, k.n);
    return bigToBytes(c, keyLen);
  }
  function rsaPkcs1Decrypt(pemText, data) {
    var k = rsaPrivNumbers(pemText);
    var keyLen = Math.ceil(k.n.toString(16).length / 2);
    if (data.length !== keyLen) throw new Error('密文长度应为 ' + keyLen + ' 字节，当前 ' + data.length + ' 字节');
    var m = modPow(bytesToBig(data), k.d, k.n);
    var em = bigToBytes(m, keyLen);
    if (em[0] !== 0x00 || em[1] !== 0x02) throw new Error('解密结果不是 PKCS#1 v1.5 格式');
    var sep = -1;
    for (var i = 2; i < em.length; i++) { if (em[i] === 0) { sep = i; break; } }
    if (sep < 0) throw new Error('解密结果缺少分隔符');
    return em.subarray(sep + 1);
  }

  function sm2PrivHex(pemText) {
    var t = String(pemText || '').trim();
    var clean = t.replace(/0x/gi, '').replace(/[\s:]/g, '');
    if (/^[0-9a-fA-F]{64}$/.test(clean)) return clean.toLowerCase();
    var blk = pemToDer(t);
    var der = blk.der, label = blk.label || '';
    var node = derParse(der);
    var hex = '';
    if (/PRIVATE KEY/.test(label) && !/EC/.test(label)) {
      /* PKCS#8：取内层 ECPrivateKey 的私钥 */
      var inner = null;
      (node.children || []).forEach(function (n) { if (n.tag === 0x04 && !inner) inner = n; });
      if (!inner) throw new Error('PKCS#8 结构异常');
      var sec1 = derParse(inner.val);
      sec1.children.forEach(function (n) { if (n.tag === 0x04 && !hex) hex = bytesToHex(n.val); });
    } else {
      node.children.forEach(function (n) { if (n.tag === 0x04 && !hex) hex = bytesToHex(n.val); });
    }
    if (hex.length < 64) hex = ('0000000000000000000000000000000000000000000000000000000000000000' + hex).slice(-64);
    if (!/^[0-9a-f]{64}$/.test(hex)) throw new Error('未能从私钥中取出 32 字节 SM2 私钥');
    return hex;
  }
  function sm2PubHex(text) {
    var t = String(text || '').trim().replace(/0x/gi, '').replace(/[\s:]/g, '');
    if (/^(04)?[0-9a-fA-F]{128}$/.test(t)) return t.length === 128 ? '04' + t.toLowerCase() : t.toLowerCase();
    var blk = pemToDer(t);
    var node = derParse(blk.der);
    if (/PUBLIC KEY/.test(blk.label || '')) {
      return sm2PointFromSpki(node);
    }
    /* 私钥 → 推导公钥 */
    return sm2.getPublicKeyFromPrivateKey(sm2PrivHex(text));
  }

  /* ---- 导出 PEM：SM2 用 SPKI / PKCS#8 包装 ---- */
  function toPem(der, label) {
    var b64 = bytesToB64(der).replace(/(.{64})/g, '$1\n').replace(/\n+$/, '');
    return '-----BEGIN ' + label + '-----\n' + b64 + '\n-----END ' + label + '-----';
  }
  var SM2_OID = '1.2.156.10197.1.301';
  function rsaPubToPkcs1(spkiDer) {
    var n = derParse(spkiDer);
    return n.children[1].val.subarray(1);
  }
  function rsaPrivToPkcs1(pkcs8Der) {
    var n = derParse(pkcs8Der);
    return n.children[2].val;
  }
  function sm2PointBytes(pubHex) {
    var h = String(pubHex || '').replace(/^04/i, '');
    return derCat([new Uint8Array([0x04]), hexToBytes(h)]);
  }
  function sm2SpkiDer(pubHex) {
    return derSeq([derSeq([derOid(SM2_OID)]), derBit(sm2PointBytes(pubHex))]);
  }
  function sm2Pkcs8Der(privHex, pubHex) {
    var ec = derSeq([
      new Uint8Array([0x02, 0x01, 0x01]),
      derOctet(hexToBytes(privHex)),
      derTlv(0xa0, derOid(SM2_OID)),
      derTlv(0xa1, derBit(sm2PointBytes(pubHex)))
    ]);
    return derSeq([derInt0(), derSeq([derOid(SM2_OID)]), derOctet(ec)]);
  }

  /* ================= 对称算法 ================= */
  var C = window.CryptoJS;
  function cjsWA(u8) { return C.lib.WordArray.create(new Uint8Array(u8)); }
  function cjsPad(name) {
    if (name === 'none') return C.pad.NoPadding;
    if (name === 'zero') return C.pad.ZeroPadding;
    return C.pad.Pkcs7;
  }
  function cjsMode(name) { return name === 'cbc' ? C.mode.CBC : C.mode.ECB; }

  function desCrypt(alg, dir, data, keyBytes, ivBytes, mode, padding) {
    var key = cjsWA(keyBytes);
    var cfg = { mode: cjsMode(mode), padding: cjsPad(padding) };
    if (mode === 'cbc') cfg.iv = cjsWA(ivBytes);
    if (dir === 'enc') {
      var wa = cjsWA(data);
      var enc = alg === 'des' ? C.DES.encrypt(wa, key, cfg) : C.TripleDES.encrypt(wa, key, cfg);
      return new Uint8Array(CJSbytes(enc.ciphertext));
    }
    var dec = alg === 'des'
      ? C.DES.decrypt({ ciphertext: cjsWA(data) }, key, cfg)
      : C.TripleDES.decrypt({ ciphertext: cjsWA(data) }, key, cfg);
    var out = new Uint8Array(dec.sigBytes);
    for (var i = 0; i < dec.sigBytes; i++) out[i] = (dec.words[i >>> 2] >>> (24 - (i % 4) * 8)) & 0xff;
    return out;
  }
  function CJSbytes(wa) {
    var out = new Uint8Array(wa.sigBytes);
    for (var i = 0; i < wa.sigBytes; i++) out[i] = (wa.words[i >>> 2] >>> (24 - (i % 4) * 8)) & 0xff;
    return out;
  }
  function sm4Crypt(dir, data, keyBytes, ivBytes, mode, padding) {
    var keyArr = toArray(fitKey(keyBytes, 16));
    var cfg = { mode: mode === 'cbc' ? 'cbc' : 'ecb', padding: padding === 'none' ? 'none' : 'pkcs#7', output: 'array' };
    if (mode === 'cbc') cfg.iv = toArray(fitKey(ivBytes, 16));
    var arr = dir === 'enc' ? sm4.encrypt(toArray(data), keyArr, cfg) : sm4.decrypt(toArray(data), keyArr, cfg);
    return new Uint8Array(arr);
  }

  /* DES 单块 ECB（BC 算法用） */
  function desBlock(data8, key8) {
    var enc = C.DES.encrypt(cjsWA(data8), cjsWA(key8), { mode: C.mode.ECB, padding: C.pad.NoPadding });
    return CJSbytes(enc.ciphertext);
  }
  function desBlockDec(data8, key8) {
    var dec = C.DES.decrypt({ ciphertext: cjsWA(data8) }, cjsWA(key8), { mode: C.mode.ECB, padding: C.pad.NoPadding });
    return CJSbytes(dec);
  }

  /* ================= BC 银行算法 ================= */
  function xor8(a, b) {
    var o = new Uint8Array(8);
    for (var i = 0; i < 8; i++) o[i] = a[i] ^ b[i];
    return o;
  }
  function pinBlock(pin, pan, keyHex, alg) {
    pin = String(pin || '').trim();
    if (!/^\d{4,12}$/.test(pin)) throw new Error('PIN 需为 4–12 位数字');
    var panDigits = String(pan || '').replace(/\D/g, '');
    if (panDigits.length < 13) throw new Error('卡号需为 13–19 位数字');
    var p1 = ('4' + pin.length + pin + 'FFFFFFFFFF').slice(0, 16);
    var p2 = ('0000' + panDigits.slice(-13, -1)).slice(-16);
    var clear = xor8(hexToBytes(p1), hexToBytes(p2));
    var key = fitKey(hexToBytes(keyHex), 8);
    var ct = alg === '3des'
      ? desBlock(desBlockDec(clear, key), key) /* 单倍长 3DES 等价 DES */
      : desBlock(clear, key);
    return { clearHex: bytesToHex(clear).toUpperCase(), pinBlock: bytesToHex(ct).toUpperCase() };
  }
  function macX99(dataBytes, keyHex) {
    var key = fitKey(hexToBytes(keyHex), 8);
    var buf = new Uint8Array(Math.ceil(dataBytes.length / 8) * 8);
    buf.set(dataBytes);
    var chain = new Uint8Array(8);
    for (var i = 0; i < buf.length; i += 8) chain = desBlock(xor8(chain, buf.subarray(i, i + 8)), key);
    return bytesToHex(chain).toUpperCase();
  }
  function macX919(dataBytes, keyHex) {
    var key = fitKey(hexToBytes(keyHex), 8);
    var buf = new Uint8Array(Math.ceil(dataBytes.length / 8) * 8);
    buf.set(dataBytes);
    var chain = new Uint8Array(8), blocks = buf.length / 8;
    for (var i = 0; i < blocks; i++) {
      var blk = buf.subarray(i * 8, i * 8 + 8);
      chain = desBlock(xor8(chain, blk), key);
    }
    /* X9.19：最后一块用 K2 解密、K1 加密（单倍长密钥时等价 X9.9） */
    var k2 = fitKey(hexToBytes(keyHex).subarray(8, 16).length ? hexToBytes(keyHex).subarray(8, 16) : key, 8);
    var last = buf.subarray((blocks - 1) * 8);
    var prev = chain;
    /* 重算：除最后一块外正常链，最后一块 K2 解 K1 加 */
    var c = new Uint8Array(8);
    for (var j = 0; j < blocks - 1; j++) c = desBlock(xor8(c, buf.subarray(j * 8, j * 8 + 8)), key);
    var x = xor8(c, last);
    var mid = desBlockDec(x, k2);
    return bytesToHex(desBlock(mid, key)).toUpperCase();
  }

  /* ================= 文本工具 ================= */
  function indentStr(indent) {
    var n = parseInt(indent, 10);
    if (String(indent) === 'tab') return '\t';
    if (!n || n < 1) n = 2;
    return new Array(n + 1).join(' ');
  }
  function formatJson(text, indent, sortKeys) {
    var obj = JSON.parse(text);
    if (sortKeys) obj = sortObj(obj);
    var pad = indentStr(indent);
    return JSON.stringify(obj, null, pad);
  }
  function sortObj(v) {
    if (Array.isArray(v)) return v.map(sortObj);
    if (v && typeof v === 'object') {
      var o = {};
      Object.keys(v).sort().forEach(function (k) { o[k] = sortObj(v[k]); });
      return o;
    }
    return v;
  }
  function formatXml(xml, indent) {
    var src = String(xml || '').replace(/>\s+</g, '><').trim();
    var re = /(<!\[CDATA\[[\s\S]*?\]\]>|<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>|<\/[^>]+>|<[^>]+\/>|<[^>]+>|[^<]+)/g;
    var tokens = src.match(re) || [], out = [], depth = 0;
    var pad = indentStr(indent);
    for (var i = 0; i < tokens.length; i++) {
      var tk = tokens[i].trim();
      if (!tk) continue;
      var next = (tokens[i + 1] || '').trim();
      if (!/^</.test(tk) && /^<\//.test(next)) {
        /* 纯文本紧跟闭合标签时保持同行，例如 <a>1</a> */
        var prevLine = out.length ? out[out.length - 1] : '';
        if (/^<[^\/!?][^>]*>$/.test(prevLine.trim())) out[out.length - 1] = prevLine + tk + next;
        else out.push(pad.repeat(Math.max(0, depth - 1)) + tk + next);
        depth = Math.max(0, depth - 1);
        i++;
        continue;
      }
      if (/^<\//.test(tk)) { depth = Math.max(0, depth - 1); out.push(pad.repeat(depth) + tk); }
      else if (/\/>$/.test(tk) || /^<[!?]/.test(tk)) out.push(pad.repeat(depth) + tk);
      else if (/^</.test(tk)) { out.push(pad.repeat(depth) + tk); depth++; }
      else out.push(pad.repeat(depth) + tk);
    }
    return out.join('\n');
  }
  function minifyXml(xml) {
    return String(xml || '').replace(/>\s+</g, '><').replace(/\s{2,}/g, ' ').trim();
  }
  function lineDiff(aText, bText) {
    var A = String(aText).split('\n'), B = String(bText).split('\n');
    if (A.length > 1200 || B.length > 1200) throw new Error('行数超过 1200 行，请分段对比');
    var n = A.length, m = B.length, i, j;
    var dp = [];
    for (i = 0; i <= n; i++) dp.push(new Uint16Array(m + 1));
    for (i = n - 1; i >= 0; i--) {
      for (j = m - 1; j >= 0; j--) {
        dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
    var rows = [], x = 0, y = 0, add = 0, del = 0;
    while (x < n && y < m) {
      if (A[x] === B[y]) { rows.push({ t: 'same', s: A[x], a: x + 1, b: y + 1 }); x++; y++; }
      else if (dp[x + 1][y] >= dp[x][y + 1]) { rows.push({ t: 'del', s: A[x], a: x + 1 }); x++; del++; }
      else { rows.push({ t: 'add', s: B[y], b: y + 1 }); y++; add++; }
    }
    while (x < n) { rows.push({ t: 'del', s: A[x], a: x + 1 }); x++; del++; }
    while (y < m) { rows.push({ t: 'add', s: B[y], b: y + 1 }); y++; add++; }
    return { rows: rows, add: add, del: del };
  }

  /* ================= 速查数据 ================= */
  var HTTP_CODES = [
    [100, 'Continue', '继续，客户端应继续发送请求体'],
    [101, 'Switching Protocols', '切换协议（WebSocket 升级）'],
    [102, 'Processing', '处理中（WebDAV）'],
    [200, 'OK', '请求成功'],
    [201, 'Created', '已创建资源'],
    [202, 'Accepted', '已接受，异步处理中'],
    [203, 'Non-Authoritative Information', '非权威信息'],
    [204, 'No Content', '成功但无内容返回'],
    [205, 'Reset Content', '重置内容'],
    [206, 'Partial Content', '部分内容（断点续传）'],
    [207, 'Multi-Status', '多状态（WebDAV）'],
    [301, 'Moved Permanently', '永久重定向'],
    [302, 'Found', '临时重定向'],
    [303, 'See Other', '查看其他地址（POST 后跳转）'],
    [304, 'Not Modified', '资源未修改，用缓存'],
    [307, 'Temporary Redirect', '临时重定向，保持原方法'],
    [308, 'Permanent Redirect', '永久重定向，保持原方法'],
    [400, 'Bad Request', '请求语法错误或参数不合法'],
    [401, 'Unauthorized', '未认证，需要登录'],
    [402, 'Payment Required', '需要付费'],
    [403, 'Forbidden', '已认证但无权限'],
    [404, 'Not Found', '资源不存在'],
    [405, 'Method Not Allowed', '请求方法不被允许'],
    [406, 'Not Acceptable', '无法满足 Accept 头'],
    [407, 'Proxy Authentication Required', '需要代理认证'],
    [408, 'Request Timeout', '请求超时'],
    [409, 'Conflict', '资源冲突'],
    [410, 'Gone', '资源已永久删除'],
    [411, 'Length Required', '缺少 Content-Length'],
    [412, 'Precondition Failed', '前置条件不满足'],
    [413, 'Payload Too Large', '请求体过大'],
    [414, 'URI Too Long', 'URI 过长'],
    [415, 'Unsupported Media Type', '不支持的媒体类型'],
    [416, 'Range Not Satisfiable', '范围请求无法满足'],
    [417, 'Expectation Failed', 'Expect 头无法满足'],
    [422, 'Unprocessable Entity', '语义校验失败'],
    [423, 'Locked', '资源被锁定'],
    [425, 'Too Early', '请求过早（防重放）'],
    [426, 'Upgrade Required', '需要升级协议'],
    [428, 'Precondition Required', '要求前置条件'],
    [429, 'Too Many Requests', '请求过于频繁（限流）'],
    [431, 'Request Header Fields Too Large', '请求头过大'],
    [451, 'Unavailable For Legal Reasons', '因法律原因不可用'],
    [500, 'Internal Server Error', '服务端内部错误'],
    [501, 'Not Implemented', '功能未实现'],
    [502, 'Bad Gateway', '网关收到无效响应'],
    [503, 'Service Unavailable', '服务暂不可用（过载 / 维护）'],
    [504, 'Gateway Timeout', '网关超时'],
    [505, 'HTTP Version Not Supported', 'HTTP 版本不支持'],
    [506, 'Variant Also Negotiates', '内容协商循环'],
    [507, 'Insufficient Storage', '存储不足'],
    [508, 'Loop Detected', '检测到循环'],
    [510, 'Not Extended', '需要扩展'],
    [511, 'Network Authentication Required', '需要网络认证（Portal）']
  ];
  var ASCII_CTRL = ['NUL 空字符', 'SOH 标题开始', 'STX 正文开始', 'ETX 正文结束', 'EOT 传输结束', 'ENQ 询问', 'ACK 确认', 'BEL 响铃',
    'BS 退格', 'HT 水平制表', 'LF 换行', 'VT 垂直制表', 'FF 换页', 'CR 回车', 'SO 移出', 'SI 移入',
    'DLE 数据链路转义', 'DC1 设备控制1', 'DC2 设备控制2', 'DC3 设备控制3', 'DC4 设备控制4', 'NAK 拒绝接收', 'SYN 同步空闲', 'ETB 块传输结束',
    'CAN 取消', 'EM 介质中断', 'SUB 替换', 'ESC 转义', 'FS 文件分隔符', 'GS 组分隔符', 'RS 记录分隔符', 'US 单元分隔符'];
  function asciiRows() {
    var rows = [];
    for (var i = 0; i < 128; i++) {
      var desc = '', ch = '';
      if (i < 32) desc = ASCII_CTRL[i];
      else if (i === 32) { desc = 'SPACE 空格'; ch = '␠'; }
      else if (i === 127) { desc = 'DEL 删除'; ch = '␡'; }
      else { ch = String.fromCharCode(i); desc = '可打印字符'; }
      rows.push({ d: i, h: i.toString(16).toUpperCase().padStart(2, '0'), b: i.toString(2).padStart(8, '0'), ch: ch, desc: desc });
    }
    return rows;
  }

  /* ================= 表单组件 ================= */
  function L(label, inner, hint, style) {
    return '<div class="field"' + (style ? ' style="' + style + '"' : '') + '>' +
      (label ? '<label>' + label + '</label>' : '') + inner +
      (hint ? '<span class="hint">' + hint + '</span>' : '') + '</div>';
  }
  function IN(id, ph, val, type) {
    return '<input class="input" id="' + id + '" type="' + (type || 'text') + '" placeholder="' + esc(ph || '') + '"' +
      (val != null ? ' value="' + esc(val) + '"' : '') + '>';
  }
  function TA(id, ph, rows, val) {
    return '<textarea class="textarea" id="' + id + '" rows="' + (rows || 4) + '" placeholder="' + esc(ph || '') + '" ' +
      'style="min-height:' + ((rows || 4) * 22 + 18) + 'px;font-family:ui-monospace,Consolas,monospace">' + esc(val || '') + '</textarea>';
  }
  function SEL(id, opts, val) {
    return '<select class="select" id="' + id + '">' + opts.map(function (o) {
      var v = Array.isArray(o) ? o[0] : o, t = Array.isArray(o) ? o[1] : o;
      return '<option value="' + esc(v) + '"' + (String(v) === String(val) ? ' selected' : '') + '>' + esc(t) + '</option>';
    }).join('') + '</select>';
  }
  function SEG(id, items, active) {
    return '<div class="seg" id="' + id + '">' + items.map(function (it) {
      return '<button type="button" data-v="' + it[0] + '"' + (it[0] === active ? ' class="active"' : '') + '>' + it[1] + '</button>';
    }).join('') + '</div>';
  }
  function OUT(id, label) {
    return '<div class="tool-out"><div class="tool-out-head"><span>' + (label || '输出') + '</span>' +
      '<button class="btn sm" type="button" data-copy="' + id + '">' + ico('file', 13) + '复制</button></div>' +
      '<pre class="tool-pre" id="' + id + '">—</pre></div>';
  }
  function grid(inner, cls) { return '<div class="form-grid' + (cls ? ' ' + cls : '') + '">' + inner + '</div>'; }

  function segVal(root, id) {
    var b = root.querySelector('#' + id + ' button.active');
    return b ? b.getAttribute('data-v') : '';
  }
  function bindSeg(root, id, cb) {
    var el = root.querySelector('#' + id);
    if (!el) return;
    el.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      Array.prototype.forEach.call(el.querySelectorAll('button'), function (x) { x.classList.remove('active'); });
      b.classList.add('active');
      if (cb) cb(b.getAttribute('data-v'));
    });
  }
  function setOut(root, id, text) {
    var el = root.querySelector('#' + id);
    if (el) el.textContent = text == null || text === '' ? '—' : text;
  }
  function v(root, id) {
    var el = root.querySelector('#' + id);
    return el ? String(el.value || '').trim() : '';
  }
  function raw(root, id) {
    var el = root.querySelector('#' + id);
    return el ? String(el.value == null ? '' : el.value) : '';
  }
  function btn(id, label, primary) {
    return '<button class="btn' + (primary ? ' primary' : '') + '" type="button" id="' + id + '">' + label + '</button>';
  }
  function errText(e) { return '失败：' + ((e && e.message) || e); }

  /* ================= 工具定义 ================= */
  var lastQuery = '';
  var curKey = '';
  var hostEl = null;
  var httpLib = { id: '' };
  var curTab = 'web';        /* web = 常用网站（默认）, tool = 小工具 */
  var webEditor = null;      /* null = 收起；'' = 新增；其它 = 正在编辑的卡片 id */
  var webNote = null;        /* null = 收起；{ id, edit } = 正在查看 / 编辑某张卡片的备注 */
  var TOOLS = [], GROUPS = [
    { k: 'net', n: '网络调试', d: '和远端服务直接对话，看原始报文与响应', i: 'globe' },
    { k: 'cert', n: '证书与密钥', d: 'X.509 / SM2 证书解析、证书链校验与公私钥运算', i: 'shield' },
    { k: 'gen', n: '密钥与密码', d: '对称密钥、RSA / SM2 密钥对与随机密码生成', i: 'key' },
    { k: 'sym', n: '对称加解密', d: 'SM4 / DES / 3DES 与银行 BC 算法', i: 'lock' },
    { k: 'hash', n: '摘要与校验', d: 'MD5 / SHA 文本与文件摘要', i: 'hash' },
    { k: 'code', n: '编码与文本', d: 'Base64、JSON / XML 格式化、文本对比', i: 'code' },
    { k: 'conv', n: '进制与位运算', d: '十 / 十六 / 二进制互转与异或', i: 'swap' },
    { k: 'ref', n: '速查表', d: 'HTTP 状态码与 ASCII 码表', i: 'list' }
  ];
  function def(o) { TOOLS.push(o); }

  /* ---------- 网络调试 ---------- */
  def({
    k: 'tcp', n: 'TCP/IP 请求', g: 'net', i: 'globe', tag: '桌面版',
    d: '向指定 host:port 发送原始报文并抓取回包',
    body: function () {
      return grid(
        L('主机 / IP', IN('tHost', '127.0.0.1', '127.0.0.1')) +
        L('端口', IN('tPort', '80', '80', 'number'))
      ) + grid(
        L('发送内容', TA('tData', 'GET / HTTP/1.1\r\nHost: example.com\r\nConnection: close\r\n\r\n', 4), '支持 \\r\\n 转义', 'grid-column:1/-1') +
        L('发送编码', SEG('tEnc', [['text', '文本'], ['hex', 'HEX']], 'text'), '文本按 UTF-8 发送') +
        L('连接超时 (ms)', IN('tTime', '3000', '3000', 'number')) +
        L('收包静默 (ms)', IN('tIdle', '600', '600', 'number'))
      ) + '<div class="tool-inline" style="margin:10px 0">' + btn('tRun', '发送请求', true) + '</div>' + OUT('tOut', '响应');
    },
    ready: function (root) {
      root.querySelector('#tRun').onclick = async function () {
        setOut(root, 'tOut', '请求中…');
        try {
          if (!isNative()) throw new Error('TCP 直连仅桌面版支持（浏览器无法建立原始 socket），请在 WorkLedger 桌面版中使用');
          var data = raw(root, 'tData').replace(/\\r/g, '\r').replace(/\\n/g, '\n').replace(/\\t/g, '\t');
          var payload = segVal(root, 'tEnc') === 'hex' ? bytesToHex(toBytes(data, 'hex')) : bytesToHex(TE.encode(data));
          var r = await api('/api/tool/tcp', {
            host: v(root, 'tHost'), port: +v(root, 'tPort'), dataHex: payload,
            timeout: +v(root, 'tTime') || 3000, idle: +v(root, 'tIdle') || 600
          });
          var head = '耗时 ' + r.elapsed + ' ms  发送 ' + r.sentBytes + ' 字节  接收 ' + r.recvBytes + ' 字节' +
            (r.closed ? '  连接已关闭' : '  读超时结束');
          var txt = r.text || '';
          setOut(root, 'tOut', head + '\n\n===== 文本 =====\n' + (txt || '(无)') + '\n\n===== HEX =====\n' + hexDump(hexToBytes(r.hex || '')));
        } catch (e) { setOut(root, 'tOut', errText(e)); }
      };
    }
  });

  function httpBody() {
    return '<div class="tool-savebar">' +
      '<div class="field"><label>已保存的请求</label>' + SEL('hSaved', [['', '— 新建请求（未保存）—']], '') + '</div>' +
      '<div class="field"><label>名称</label>' + IN('hName', '给这次请求起个名字，如「网关健康检查」') + '</div>' +
      '<div class="tool-inline" style="margin:0">' + btn('hSave', '保存') + btn('hSaveAs', '另存为') + btn('hDel', '删除') + '</div>' +
      '</div>' +
      '<div class="hint" style="margin-top:6px">保存后写入本地数据文件，下次进来在下拉里选一下即可载入（含 URL、请求头、请求体、证书与签名配置）。</div>' +
      grid(
      L('请求方法', SEL('hMethod', ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'], 'GET')) +
      L('URL', IN('hUrl', 'https://www.example.com/', 'https://www.example.com/'), 'http:// 或 https:// 均可')
    ) + grid(
      L('SSL 证书校验', SEL('hVerify', [['1', '严格校验（推荐）'], ['0', '忽略证书错误']], '1'), '仅 https 生效') +
      L('超时 (ms)', IN('hTime', '10000', '10000', 'number'), '默认 10 秒') +
      L('跟随重定向', SEL('hRedirect', [['1', '跟随（最多 5 跳）'], ['0', '不跟随']], '1'), '')
    , 'g3') + L('自定义 CA 证书（PEM，可选）', TA('hCa', '-----BEGIN CERTIFICATE-----\n...\n-----END CERTIFICATE-----', 3), '粘贴私有 CA 或自签证书后按此链校验；留空则用系统根证书', '') +
      L('请求头', TA('hHeaders', 'Content-Type: application/json\nUser-Agent: WorkLedger', 3), '每行一个 Key: Value；生成的签名会自动写在这里', 'grid-column:1/-1') +
      L('请求体', TA('hBody', '{"hello":"world"}', 3), 'GET / HEAD 不发送请求体', 'grid-column:1/-1') +
      '<div class="tool-sub"><div class="tool-sub-head"><b>请求头签名</b><span>对报文签名后写入请求头，可选摘要 / HMAC / RSA / SM2</span></div>' +
      grid(
        L('签名算法', SEL('hSigAlg', [['md5', 'MD5（待签串）'], ['md5salt', 'MD5（待签串 + 盐）'], ['hmac', 'HMAC-SHA256（待签串, 密钥）'], ['rsa', 'RSA 私钥签名 PKCS#1 v1.5'], ['sm2', 'SM2（SM3）私钥签名']], 'md5')) +
        L('签名头名称', IN('hSigName', 'Sign', 'Sign')) +
        L('签名编码', SEL('hSigEnc', [['hex', 'HEX 大写'], ['base64', 'Base64']], 'hex')) +
        L('RSA 摘要', SEL('hSigHash', ['SHA-256', 'SHA-1', 'SHA-512'], 'SHA-256'), '仅 RSA 生效')
      ) +
      L('盐值 / 密钥 / 私钥', TA('hSigKey', 'MD5 加盐填盐值；HMAC 填密钥；RSA / SM2 填私钥 PEM', 3), '按所选算法填写', '') +
      L('待签字符串', TA('hSigData', '', 4), '留空则按「方法 / 路径 / 排序后的查询串 / 请求体」四行自动拼装', '') +
      '<div class="tool-inline" style="margin:8px 0">' + btn('hSigAuto', '按当前请求生成待签串') + btn('hSigMake', '生成签名并写入请求头', true) + '</div>' +
      OUT('hSigOut', '签名值') + '</div>' +
      '<div class="tool-inline" style="margin:12px 0">' + btn('hRun', '发送请求', true) + '</div>' +
      '<div class="hint" id="hNote" style="margin-bottom:8px"></div>' + OUT('hOut', '响应');
  }
  function httpReady(root) {
    var note = root.querySelector('#hNote');
    if (note && !isNative()) note.textContent = '浏览器版受同源策略（CORS）限制，跨域目标可能读不到响应；桌面版无此限制，可校验 SSL 证书并查看 TLS 信息。';

    /* ---------- 收藏（保存到本地数据文件） ---------- */
    var savedSel = root.querySelector('#hSaved');
    function lib() {
      var d = UI().data ? UI().data() : null;
      if (!d) return [];
      if (!Array.isArray(d.httpRequests)) d.httpRequests = [];
      return d.httpRequests;
    }
    function suggestName(url) {
      var u = String(url || '').trim(), s = '';
      try {
        var x = new URL(u, 'http://local');
        s = (x.host || '') + (x.pathname === '/' ? '' : x.pathname);
      } catch (e) { s = u; }
      return s || ('请求 ' + (lib().length + 1));
    }
    function refreshSaved(selId) {
      var list = lib().slice().sort(function (a, b) { return String(b.updatedAt || '') < String(a.updatedAt || '') ? -1 : 1; });
      var cur = selId == null ? httpLib.id : selId;
      savedSel.innerHTML = '<option value="">— 新建请求（未保存）—</option>' + list.map(function (x) {
        var path = x.url || '';
        try { var u = new URL(path, 'http://local'); path = u.pathname || '/'; } catch (e) { }
        if (path.length > 34) path = path.slice(0, 33) + '…';
        return '<option value="' + esc(x.id) + '"' + (x.id === cur ? ' selected' : '') + '>' +
          esc(x.name) + '（' + esc(x.method) + ' ' + esc(path) + '）</option>';
      }).join('');
    }
    function setVal(id, val) {
      var el = root.querySelector('#' + id);
      if (el) el.value = val == null ? '' : val;
    }
    function applySaved(x) {
      setVal('hMethod', x.method); setVal('hUrl', x.url);
      setVal('hHeaders', x.headers); setVal('hBody', x.body);
      setVal('hVerify', x.verify); setVal('hCa', x.ca);
      setVal('hTime', x.timeout); setVal('hRedirect', x.redirect);
      var s = x.sig || {};
      setVal('hSigAlg', s.alg || 'md5'); setVal('hSigName', s.name || 'Sign');
      setVal('hSigEnc', s.enc || 'hex'); setVal('hSigHash', s.hash || 'SHA-256');
      setVal('hSigKey', s.key || ''); setVal('hSigData', s.data || '');
      setVal('hName', x.name || '');
      httpLib.id = x.id;
    }
    function collect() {
      return {
        method: v(root, 'hMethod'), url: raw(root, 'hUrl').trim(),
        headers: raw(root, 'hHeaders'), body: raw(root, 'hBody'),
        verify: v(root, 'hVerify'), ca: raw(root, 'hCa'),
        timeout: v(root, 'hTime'), redirect: v(root, 'hRedirect'),
        sig: {
          alg: v(root, 'hSigAlg'), name: v(root, 'hSigName'), enc: v(root, 'hSigEnc'),
          hash: v(root, 'hSigHash'), key: raw(root, 'hSigKey'), data: raw(root, 'hSigData')
        }
      };
    }
    function persist(asNew) {
      var list = lib(), data = collect(), name = v(root, 'hName'), now = new Date().toISOString();
      if (!data.url) { tip('先填写 URL 再保存', 'warn'); return; }
      if (!asNew && httpLib.id) {
        var cur = null;
        list.forEach(function (x) { if (x.id === httpLib.id) cur = x; });
        if (cur) {
          Object.assign(cur, data);
          cur.name = name || cur.name;
          cur.updatedAt = now;
          root.querySelector('#hName').value = cur.name;
          UI().save && UI().save();
          refreshSaved(cur.id);
          tip('已保存：' + cur.name);
          return;
        }
      }
      var item = Object.assign({
        id: UI().uid ? UI().uid('hr') : 'hr' + Date.now().toString(36),
        name: name || suggestName(data.url),
        createdAt: now, updatedAt: now
      }, data);
      list.push(item);
      httpLib.id = item.id;
      root.querySelector('#hName').value = item.name;
      UI().save && UI().save();
      refreshSaved(item.id);
      tip('已保存到本地：' + item.name);
    }
    refreshSaved();
    savedSel.onchange = function () {
      var id = savedSel.value;
      if (!id) {
        httpLib.id = '';
        root.querySelector('#hName').value = '';
        return;
      }
      var hit = null;
      lib().forEach(function (x) { if (x.id === id) hit = x; });
      if (hit) { applySaved(hit); setOut(root, 'hOut', '已载入「' + hit.name + '」，可直接点发送请求'); }
    };
    root.querySelector('#hSave').onclick = function () { persist(false); };
    root.querySelector('#hSaveAs').onclick = function () { persist(true); };
    root.querySelector('#hDel').onclick = async function () {
      var id = savedSel.value;
      if (!id) { tip('先在左边下拉里选中要删除的请求', 'warn'); return; }
      var hit = null;
      lib().forEach(function (x) { if (x.id === id) hit = x; });
      if (!hit) return;
      if (UI().confirm) {
        var ok = await UI().confirm('删除已保存的请求「' + hit.name + '」？只删本地这份配置，不影响数据文件其他内容。', '删除');
        if (!ok) return;
      }
      var list = lib(), i = list.findIndex(function (x) { return x.id === id; });
      if (i >= 0) list.splice(i, 1);
      httpLib.id = '';
      UI().save && UI().save();
      refreshSaved('');
      setVal('hName', '');
      tip('已删除：' + hit.name);
    };

    function getHeaders() {
      var headers = {};
      raw(root, 'hHeaders').split('\n').forEach(function (line) {
        var i = line.indexOf(':');
        if (i > 0) headers[line.slice(0, i).trim()] = line.slice(i + 1).trim();
      });
      return headers;
    }
    /* 默认待签串：方法 / 路径 / 排序后的查询串 / 请求体 */
    function autoSignText() {
      var url = v(root, 'hUrl'), method = v(root, 'hMethod');
      var path = url, qs = '';
      try {
        var u = new URL(url, 'http://local');
        path = u.pathname || '/';
        qs = u.search.replace(/^\?/, '');
      } catch (e) { }
      if (qs) qs = qs.split('&').filter(function (x) { return x; }).sort().join('&');
      var body = /^(GET|HEAD)$/.test(method) ? '' : raw(root, 'hBody');
      return [method, path, qs, body].join('\n');
    }
    async function computeSig() {
      var alg = v(root, 'hSigAlg'), enc = v(root, 'hSigEnc');
      var data = raw(root, 'hSigData');
      if (!data.trim()) data = autoSignText();
      var key = raw(root, 'hSigKey').trim();
      var bytes = null, text = '';
      if (alg === 'md5') {
        text = C.MD5(C.enc.Utf8.parse(data)).toString();
      } else if (alg === 'md5salt') {
        if (!key) throw new Error('MD5 加盐需要填写盐值');
        text = C.MD5(C.enc.Utf8.parse(data + key)).toString();
      } else if (alg === 'hmac') {
        if (!key) throw new Error('HMAC 需要填写密钥');
        text = C.HmacSHA256(C.enc.Utf8.parse(data), C.enc.Utf8.parse(key)).toString();
      } else if (alg === 'rsa') {
        if (!key) throw new Error('RSA 签名需要填写私钥 PEM');
        var hashName = v(root, 'hSigHash') || 'SHA-256';
        var pk = await importRsa(key, 'private', 'sign', 'RSASSA-PKCS1-v1_5', hashName);
        bytes = new Uint8Array(await crypto.subtle.sign({ name: 'RSASSA-PKCS1-v1_5' }, pk, TE.encode(data)));
      } else {
        if (!window.sm2) throw new Error('未加载 SM2 组件');
        if (!key) throw new Error('SM2 签名需要填写私钥');
        var priv = sm2PrivHex(key);
        var pub = sm2.getPublicKeyFromPrivateKey(priv);
        bytes = hexToBytes(sm2.doSignature(toArray(TE.encode(data)), priv, { hash: true, publicKey: pub, der: true }));
      }
      if (bytes) text = enc === 'base64' ? bytesToB64(bytes) : bytesToHex(bytes).toUpperCase();
      else if (enc === 'base64') text = bytesToB64(hexToBytes(text));
      else text = text.toUpperCase();
      return { data: data, value: text };
    }
    root.querySelector('#hSigAuto').onclick = function () {
      var el = root.querySelector('#hSigData');
      if (el) el.value = autoSignText();
      setOut(root, 'hSigOut', '已按当前请求生成待签串，可在「待签字符串」里继续修改');
    };
    root.querySelector('#hSigMake').onclick = async function () {
      setOut(root, 'hSigOut', '签名中…');
      try {
        var r = await computeSig();
        var name = v(root, 'hSigName') || 'Sign';
        var list = raw(root, 'hHeaders').split('\n').filter(function (l) { return l.trim(); });
        var hit = false;
        list = list.map(function (l) {
          var i = l.indexOf(':');
          if (i > 0 && l.slice(0, i).trim().toLowerCase() === name.toLowerCase()) { hit = true; return name + ': ' + r.value; }
          return l;
        });
        if (!hit) list.push(name + ': ' + r.value);
        root.querySelector('#hHeaders').value = list.join('\n');
        var dEl = root.querySelector('#hSigData');
        if (dEl && !dEl.value.trim()) dEl.value = r.data;
        setOut(root, 'hSigOut', '已写入请求头：' + name + '\n\n===== 待签串 =====\n' + r.data + '\n\n===== 签名值 =====\n' + r.value);
      } catch (e) { setOut(root, 'hSigOut', errText(e)); }
    };
    root.querySelector('#hRun').onclick = async function () {
      setOut(root, 'hOut', '请求中…');
      var url = v(root, 'hUrl'), method = v(root, 'hMethod');
      var headers = getHeaders();
      var bodyText = raw(root, 'hBody');
      try {
        if (isNative()) {
          var r = await api('/api/tool/http', {
            method: method, url: url, headers: headers, body: bodyText,
            timeout: +v(root, 'hTime') || 10000, follow: v(root, 'hRedirect') === '1',
            verify: v(root, 'hVerify') === '1', ca: raw(root, 'hCa')
          });
          var lines = ['状态：' + r.status + ' ' + r.statusText + '   耗时 ' + r.elapsed + ' ms   大小 ' + r.size + ' 字节'];
          if (r.tls) {
            lines.push('TLS：' + (r.tls.protocol || '—') + ' / ' + (r.tls.cipher || '—'));
            lines.push('证书校验：' + (v(root, 'hVerify') === '1' ? '严格校验通过' : '已忽略证书错误'));
            if (r.tls.cert) {
              lines.push('证书：' + r.tls.cert.subject + '\n      签发：' + r.tls.cert.issuer +
                '\n      有效期：' + r.tls.cert.validFrom + ' ~ ' + r.tls.cert.validTo +
                (r.tls.cert.serial ? '\n      序列号：' + r.tls.cert.serial : '') +
                (r.tls.cert.fingerprint ? '\n      指纹：' + r.tls.cert.fingerprint : ''));
            }
            if (r.tls.chain && r.tls.chain.length) lines.push('链：' + r.tls.chain.join('  →  '));
          }
          lines.push('', '===== 响应头 =====');
          Object.keys(r.headers || {}).forEach(function (k) { lines.push(k + ': ' + r.headers[k]); });
          lines.push('', '===== 响应体 =====', r.body || '(空)');
          setOut(root, 'hOut', lines.join('\n'));
        } else {
          var t0 = performance.now();
          var resp = await fetch(url, { method: method, headers: headers, body: (method === 'GET' || method === 'HEAD') ? undefined : bodyText, redirect: v(root, 'hRedirect') === '1' ? 'follow' : 'manual' });
          var text = await resp.text();
          var t1 = performance.now();
          var out = ['状态：' + resp.status + ' ' + resp.statusText + '   耗时 ' + Math.round(t1 - t0) + ' ms'];
          out.push('', '===== 响应头 =====');
          resp.headers.forEach(function (val, key) { out.push(key + ': ' + val); });
          out.push('', '===== 响应体 =====', text);
          setOut(root, 'hOut', out.join('\n'));
        }
      } catch (e) {
        setOut(root, 'hOut', errText(e) + (isNative() ? '' : '\n\n提示：浏览器版可能被 CORS 拦截，可改用桌面版或 TCP 请求工具。'));
      }
    };
  }
  def({
    k: 'http', n: 'HTTP / HTTPS 请求', g: 'net', i: 'globe', tag: '桌面版',
    d: '构造请求、自定义请求头与签名，HTTPS 可校验证书并看 TLS 信息',
    body: function () { return httpBody(); }, ready: httpReady
  });

  /* ---------- 证书与密钥 ---------- */
  function certSummaryTable(cert) {
    var pubLen = cert.pubAlgOid === '1.2.840.113549.1.1.1'
      ? (function () {
        try {
          var r = derParse(cert.pubBytes), bits = r.children[0].val.length * 8;
          return bits + ' bit RSA';
        } catch (e) { return ''; }
      })()
      : (cert.pubAlgOid === '1.2.156.10197.1.301' ? 'SM2 256 bit' : cert.pubAlgName);
    var kv = [
      ['版本', cert.version],
      ['序列号', cert.serial],
      ['签名算法', cert.sigAlg + '（' + oidName(cert.sigAlg) + '）'],
      ['颁发者', cert.issuer],
      ['主体', cert.subject],
      ['生效时间', cert.notBefore],
      ['失效时间', cert.notAfter],
      ['公钥算法', cert.pubAlgName + (cert.pubParam ? '（' + oidName(cert.pubParam) + '）' : '')],
      ['公钥强度', pubLen]
    ];
    (cert.extList || []).forEach(function (e) {
      kv.push([e.name + (e.critical ? '（关键）' : ''), e.text]);
    });
    return '<div class="tool-kv">' + kv.map(function (r) {
      return '<div>' + esc(r[0]) + '</div><div>' + esc(r[1]) + '</div>';
    }).join('') + '</div>';
  }

  def({
    k: 'certparse', n: '证书格式解析', g: 'cert', i: 'file',
    d: '解析 X.509 / SM2 证书全部字段、扩展与指纹',
    body: function () {
      return L('证书内容（PEM 或 Base64）', TA('pPem', '-----BEGIN CERTIFICATE-----\n...\n-----END CERTIFICATE-----', 8), '支持一次粘贴多张，逐张解析', '') +
        '<div class="tool-inline" style="margin:10px 0">' + btn('pRun', '解析证书', true) + '</div>' +
        '<div id="pOut" style="display:flex;flex-direction:column;gap:12px"></div>' + OUT('pText', '文本结果');
    },
    ready: function (root) {
      root.querySelector('#pRun').onclick = async function () {
        var box = root.querySelector('#pOut');
        box.innerHTML = '';
        setOut(root, 'pText', '解析中…');
        try {
          var blocks = pemBlocks(raw(root, 'pPem'));
          if (!blocks.length) throw new Error('未找到证书内容');
          var texts = [];
          for (var i = 0; i < blocks.length; i++) {
            var cert = parseCert(blocks[i].der);
            var sha256 = await digestHex('SHA-256', cert.der);
            var sha1 = await digestHex('SHA-1', cert.der);
            var sm3v = await digestHex('SM3', cert.der);
            var fp = 'SHA-256: ' + (sha256 || '-') + '\nSHA-1:   ' + (sha1 || '-') + (sm3v ? '\nSM3:     ' + sm3v : '');
            texts.push('#' + (i + 1) + ' ' + cert.subject + '\n' + fp);
            box.insertAdjacentHTML('beforeend',
              '<div><div style="font-size:12.5px;font-weight:600;margin-bottom:6px">证书 #' + (i + 1) + '</div>' +
              certSummaryTable(cert) +
              '<pre class="tool-pre" style="margin-top:8px">' + esc(fp) + '</pre></div>');
          }
          setOut(root, 'pText', texts.join('\n\n'));
        } catch (e) {
          setOut(root, 'pText', errText(e));
          box.innerHTML = '<div class="hint">' + esc(errText(e)) + '</div>';
        }
      };
    }
  });

  def({
    k: 'certchain', n: '证书链校验', g: 'cert', i: 'shield', tag: '桌面版推荐',
    d: '按链验证签发关系、签名与有效期，定位断裂点',
    body: function () {
      return L('证书链（PEM，顺序任意：站点证书 + 中间证书 + 根证书）',
        TA('cPem', '-----BEGIN CERTIFICATE-----\n...\n-----END CERTIFICATE-----', 10), '支持粘贴多张，自动寻找上下级关系', '') +
        '<div class="tool-inline" style="margin:10px 0">' + btn('cRun', '开始校验', true) + '</div>' + OUT('cOut', '校验结果');
    },
    ready: function (root) {
      root.querySelector('#cRun').onclick = async function () {
        setOut(root, 'cOut', '校验中…');
        try {
          var blocks = pemBlocks(raw(root, 'cPem'));
          if (!blocks.length) throw new Error('未找到证书内容');
          if (!(window.crypto && crypto.subtle)) throw new Error('当前环境不支持 WebCrypto，无法校验签名');
          var certs = blocks.map(function (b) { return parseCert(b.der); });
          var now = Date.now(), lines = [], okAll = true;
          for (var i = 0; i < certs.length; i++) {
            var c = certs[i];
            var parentIdx = -1;
            if (c.subject === c.issuer) parentIdx = i;      /* 自签根 */
            else {
              for (var j = 0; j < certs.length; j++) {
                if (j !== i && certs[j].subject === c.issuer) { parentIdx = j; break; }
              }
            }
            var sigOk = null, sigErr = '';
            if (parentIdx >= 0) {
              try { sigOk = await verifySignatureByAlg(c.sigAlg, certs[parentIdx].spki, c.sigBytes, c.tbsDer); }
              catch (e) { sigOk = false; sigErr = e.message; }
            }
            var nb = new Date(c.notBefore.replace(' ', 'T') + 'Z').getTime();
            var na = new Date(c.notAfter.replace(' ', 'T') + 'Z').getTime();
            var valid = nb <= now && now <= na;
            if (!valid || sigOk === false || parentIdx < 0) okAll = false;
            lines.push(
              '#' + (i + 1) + '  ' + c.subject +
              '\n     签发者：' + c.issuer +
              '\n     算法：' + oidName(c.sigAlg) +
              '\n     有效期：' + c.notBefore + ' ~ ' + c.notAfter + (valid ? '（有效）' : '（已过期或未生效）') +
              '\n     上级：' + (parentIdx < 0 ? '未找到（链断裂）' : (parentIdx === i ? '自签根证书' : '#' + (parentIdx + 1))) +
              '\n     签名校验：' + (sigOk === null ? '未执行' : (sigOk ? '通过' : '不通过' + (sigErr ? '（' + sigErr + '）' : ''))) +
              '\n     CA：' + ((c.ext['2.5.29.19'] || {}).text || '未声明') + '\n');
          }
          lines.unshift(okAll ? '结论：证书链校验通过 ✅' : '结论：证书链存在问题 ❌（见下方逐张明细）', '');
          setOut(root, 'cOut', lines.join('\n'));
        } catch (e) { setOut(root, 'cOut', errText(e)); }
      };
    }
  });

  def({
    k: 'pubenc', n: '公钥加密 / 私钥解密', g: 'cert', i: 'key',
    d: 'SM2 或 RSA 加解密，支持 PEM 与十六进制密钥',
    body: function () {
      return grid(
        L('算法', SEG('eAlg', [['sm2', 'SM2'], ['rsa', 'RSA']], 'sm2')) +
        L('动作', SEG('eDir', [['enc', '加密'], ['dec', '解密']], 'enc'))
      ) + grid(
        L('RSA 填充方式', SEL('ePad', [['pkcs1', 'PKCS#1 v1.5'], ['oaep', 'OAEP-SHA256']], 'pkcs1'), '仅 RSA 生效') +
        L('RSA 摘要', SEL('eHash', ['SHA-256', 'SHA-1', 'SHA-512'], 'SHA-256'), '仅 OAEP 生效')
      ) + L('密钥（公钥 PEM/HEX，解密时填私钥 PEM）', TA('eKey', '-----BEGIN PUBLIC KEY-----\n...\n-----END PUBLIC KEY-----', 5), '') +
        grid(
          L('输入编码', SEG('eInEnc', [['text', '文本'], ['hex', 'HEX'], ['base64', 'Base64']], 'text')) +
          L('输出编码', SEG('eOutEnc', [['hex', 'HEX'], ['base64', 'Base64']], 'hex'))
        ) + L('输入内容', TA('eIn', '待加密的明文 / 待解密的密文', 3), '') +
        '<div class="tool-inline" style="margin:10px 0">' + btn('eRun', '执行', true) + '</div>' + OUT('eOut', '结果');
    },
    ready: function (root) {
      var padField = root.querySelector('#ePad') ? root.querySelector('#ePad').closest('.field') : null;
      var hashField = root.querySelector('#eHash') ? root.querySelector('#eHash').closest('.field') : null;
      function syncAlg() {
        var isRsa = segVal(root, 'eAlg') === 'rsa';
        if (padField) padField.hidden = !isRsa;
        if (hashField) hashField.hidden = !isRsa;
      }
      var algSeg = root.querySelector('#eAlg');
      if (algSeg) algSeg.addEventListener('click', function () { setTimeout(syncAlg, 0); });
      syncAlg();
      root.querySelector('#eRun').onclick = async function () {
        setOut(root, 'eOut', '处理中…');
        try {
          var alg = segVal(root, 'eAlg'), dir = segVal(root, 'eDir');
          var inEnc = segVal(root, 'eInEnc'), outEnc = segVal(root, 'eOutEnc');
          var data = toBytes(raw(root, 'eIn'), dir === 'enc' ? inEnc : inEnc);
          var keyText = raw(root, 'eKey');
          var out;
          if (alg === 'sm2') {
            if (dir === 'enc') {
              var pubHex = sm2PubHex(keyText);
              if (!window.sm2) throw new Error('未加载 SM2 组件');
              out = sm2.doEncrypt(bytesToText(data), pubHex, 1);
              out = fromBytes(hexToBytes(out), outEnc);
            } else {
              if (!window.sm2) throw new Error('未加载 SM2 组件');
              var ctHex = bytesToHex(data);
              out = sm2.doDecrypt(ctHex, sm2PrivHex(keyText), 1);
            }
          } else {
            var hashName = v(root, 'eHash') || 'SHA-256';
            var pad = v(root, 'ePad');
            var algName = 'RSA-OAEP';
            if (dir === 'enc') {
              if (pad === 'pkcs1') {
                out = fromBytes(rsaPkcs1Encrypt(keyText, data), outEnc);
              } else {
                var pubKey = await importRsa(keyText, 'public', 'encrypt', algName, hashName);
                var ct = await crypto.subtle.encrypt({ name: algName }, pubKey, data);
                out = fromBytes(new Uint8Array(ct), outEnc);
              }
            } else {
              if (pad === 'pkcs1') {
                out = bytesToText(rsaPkcs1Decrypt(keyText, data));
              } else {
                var privKey = await importRsa(keyText, 'private', 'decrypt', algName, hashName);
                var pt = await crypto.subtle.decrypt({ name: algName }, privKey, data);
                out = bytesToText(new Uint8Array(pt));
              }
            }
          }
          setOut(root, 'eOut', out);
        } catch (e) { setOut(root, 'eOut', errText(e)); }
      };
    }
  });

  def({
    k: 'sign', n: '私钥签名 / 公钥验签', g: 'cert', i: 'check',
    d: 'SM2（SM3）或 RSA 签名与验签',
    body: function () {
      return grid(
        L('算法', SEG('sAlg', [['sm2', 'SM2'], ['rsa', 'RSA']], 'sm2')) +
        L('动作', SEG('sDir', [['sign', '签名'], ['verify', '验签']], 'sign'))
      ) + grid(
        L('RSA 摘要', SEL('sHash', ['SHA-256', 'SHA-1', 'SHA-512'], 'SHA-256'), 'SM2 固定使用 SM3') +
        L('RSA 方案', SEL('sScheme', [['pkcs1', 'PKCS#1 v1.5'], ['pss', 'PSS']], 'pkcs1'))
      ) + L('私钥 / 公钥（PEM）', TA('sKey', '-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----', 5), '签名填私钥，验签填公钥') +
        grid(
          L('签名格式', SEG('sFmt', [['hex', 'HEX'], ['base64', 'Base64']], 'hex')) +
          L('数据编码', SEG('sDataEnc', [['text', '文本'], ['hex', 'HEX']], 'text'))
        ) + L('原文数据', TA('sData', '待签名 / 待验签的原始内容', 3), '') +
        L('签名值（验签时填写）', TA('sSig', '', 3), '') +
        '<div class="tool-inline" style="margin:10px 0">' + btn('sRun', '执行', true) + '</div>' + OUT('sOut', '结果');
    },
    ready: function (root) {
      var hashField = root.querySelector('#sHash') ? root.querySelector('#sHash').closest('.field') : null;
      var schemeField = root.querySelector('#sScheme') ? root.querySelector('#sScheme').closest('.field') : null;
      var sigField = root.querySelector('#sSig') ? root.querySelector('#sSig').closest('.field') : null;
      function syncAlg() {
        var isRsa = segVal(root, 'sAlg') === 'rsa';
        if (hashField) hashField.hidden = !isRsa;
        if (schemeField) schemeField.hidden = !isRsa;
      }
      function syncDir() { if (sigField) sigField.hidden = segVal(root, 'sDir') !== 'verify'; }
      var algSeg = root.querySelector('#sAlg'), dirSeg = root.querySelector('#sDir');
      if (algSeg) algSeg.addEventListener('click', function () { setTimeout(syncAlg, 0); });
      if (dirSeg) dirSeg.addEventListener('click', function () { setTimeout(syncDir, 0); });
      syncAlg(); syncDir();
      root.querySelector('#sRun').onclick = async function () {
        setOut(root, 'sOut', '处理中…');
        try {
          var alg = segVal(root, 'sAlg'), dir = segVal(root, 'sDir');
          var fmt = segVal(root, 'sFmt');
          var data = toBytes(raw(root, 'sData'), segVal(root, 'sDataEnc'));
          var keyText = raw(root, 'sKey');
          if (alg === 'sm2') {
            if (!window.sm2) throw new Error('未加载 SM2 组件');
            if (dir === 'sign') {
              var priv = sm2PrivHex(keyText);
              var pub = sm2.getPublicKeyFromPrivateKey(priv);
              var sig = sm2.doSignature(toArray(data), priv, { hash: true, publicKey: pub, der: true });
              setOut(root, 'sOut', fmt === 'base64' ? bytesToB64(hexToBytes(sig)) : sig.toUpperCase());
            } else {
              var sigHex = fmt === 'base64' ? bytesToHex(b64ToBytes(raw(root, 'sSig'))) : bytesToHex(toBytes(raw(root, 'sSig'), 'hex'));
              var ok = sm2.doVerifySignature(toArray(data), sigHex, sm2PubHex(keyText), { hash: true, der: true });
              setOut(root, 'sOut', ok ? '验签通过 ✅' : '验签不通过 ❌');
            }
          } else {
            var hashName = v(root, 'sHash'), pss = v(root, 'sScheme') === 'pss';
            var rsaAlg = pss ? 'RSA-PSS' : 'RSASSA-PKCS1-v1_5';
            if (dir === 'sign') {
              var pk = await importRsa(keyText, 'private', 'sign', rsaAlg, hashName);
              var algorithm = pss ? { name: 'RSA-PSS', saltLength: hashName === 'SHA-1' ? 20 : 32 } : { name: 'RSASSA-PKCS1-v1_5' };
              var sigBuf = await crypto.subtle.sign(algorithm, pk, data);
              var u = new Uint8Array(sigBuf);
              setOut(root, 'sOut', fmt === 'base64' ? bytesToB64(u) : bytesToHex(u).toUpperCase());
            } else {
              var pk2 = await importRsa(keyText, 'public', 'verify', rsaAlg, hashName);
              var sigBytes = fmt === 'base64' ? b64ToBytes(raw(root, 'sSig')) : hexToBytes(raw(root, 'sSig'));
              var algorithm2 = pss ? { name: 'RSA-PSS', saltLength: hashName === 'SHA-1' ? 20 : 32 } : { name: 'RSASSA-PKCS1-v1_5' };
              var good = await crypto.subtle.verify(algorithm2, pk2, sigBytes, data);
              setOut(root, 'sOut', good ? '验签通过 ✅' : '验签不通过 ❌');
            }
          }
        } catch (e) { setOut(root, 'sOut', errText(e)); }
      };
    }
  });

  /* ---------- 对称加解密 ---------- */
  function symBody(alg) {
    var keyPh = alg === 'sm4' ? '十六进制 32 位（16 字节）或 16 字符文本' :
      (alg === 'des' ? '十六进制 16 位（8 字节）或 8 字符文本' : '十六进制 48/32 位（24/16 字节）或文本');
    var ivBlock = alg === 'des' || alg === '3des' ? '8' : '16';
    return grid(
      L('动作', SEG('yDir', [['enc', '加密'], ['dec', '解密']], 'enc')) +
      L('工作模式', SEL('yMode', [['ecb', 'ECB'], ['cbc', 'CBC']], 'ecb'))
    ) + L('密钥', IN('yKey', keyPh), '不足会自动补 0x00 到标准长度') +
      grid(
        L('IV（CBC 必填，' + ivBlock + ' 字节）', IN('yIv', '十六进制或文本')) +
        L('填充', SEL('yPad', [['pkcs7', 'PKCS#7'], ['zero', 'ZeroPadding'], ['none', '不填充']], 'pkcs7'))
      ) + grid(
        L('输入编码', SEG('yInEnc', [['text', '文本'], ['hex', 'HEX'], ['base64', 'Base64']], 'text')) +
        L('输出编码', SEG('yOutEnc', [['hex', 'HEX'], ['base64', 'Base64'], ['text', '文本']], 'hex'))
      ) + L('输入内容', TA('yIn', '待加密明文 / 待解密密文', 4), '') +
      '<div class="tool-inline" style="margin:10px 0">' + btn('yRun', '执行', true) + '</div>' + OUT('yOut', '结果');
  }
  function symReady(root, alg) {
    var keyLen = alg === 'sm4' ? 16 : (alg === 'des' ? 8 : 24);
    var blockLen = alg === 'sm4' ? 16 : 8;
    var ivField = root.querySelector('#yIv') ? root.querySelector('#yIv').closest('.field') : null;
    var modeSel = root.querySelector('#yMode');
    function syncIv() { if (ivField && modeSel) ivField.hidden = modeSel.value !== 'cbc'; }
    if (modeSel) { modeSel.addEventListener('change', syncIv); syncIv(); }
    root.querySelector('#yRun').onclick = function () {
      setOut(root, 'yOut', '处理中…');
      try {
        var dir = segVal(root, 'yDir'), mode = v(root, 'yMode'), pad = v(root, 'yPad');
        var inEnc = segVal(root, 'yInEnc'), outEnc = segVal(root, 'yOutEnc');
        var keyRaw = v(root, 'yKey');
        if (!keyRaw) throw new Error('请填写密钥');
        var keyBytes = /^[0-9a-fA-F\s]+$/.test(keyRaw) && keyRaw.replace(/\s/g, '').length === keyLen * 2
          ? hexToBytes(keyRaw) : TE.encode(keyRaw);
        keyBytes = fitKey(keyBytes, keyLen);
        if (alg === '3des' && keyBytes.length === 16) {
          var k24 = new Uint8Array(24); k24.set(keyBytes.subarray(0, 16)); k24.set(keyBytes.subarray(0, 8), 16); keyBytes = k24;
        }
        var ivRaw = v(root, 'yIv');
        var ivBytes = new Uint8Array(blockLen);
        if (mode === 'cbc') {
          if (!ivRaw) throw new Error('CBC 模式必须填写 IV');
          ivBytes = fitKey(/^[0-9a-fA-F\s]+$/.test(ivRaw) && ivRaw.replace(/\s/g, '').length === blockLen * 2 ? hexToBytes(ivRaw) : TE.encode(ivRaw), blockLen);
        }
        var data = toBytes(raw(root, 'yIn'), dir === 'enc' ? inEnc : inEnc);
        if (pad === 'none' && data.length % blockLen !== 0) throw new Error('不填充模式下输入长度必须是 ' + blockLen + ' 字节的整数倍');
        var out;
        if (alg === 'sm4') out = sm4Crypt(dir, data, keyBytes, ivBytes, mode, pad);
        else out = desCrypt(alg, dir, data, keyBytes, ivBytes, mode, pad);
        setOut(root, 'yOut', outEnc === 'text' ? bytesToText(out) : fromBytes(out, outEnc));
      } catch (e) { setOut(root, 'yOut', errText(e)); }
    };
  }
  def({ k: 'sm4', n: 'SM4 加解密', g: 'sym', i: 'lock', d: '国密对称算法，ECB / CBC + PKCS#7', body: function () { return symBody('sm4'); }, ready: function (r) { symReady(r, 'sm4'); } });
  def({ k: 'des', n: 'DES 加解密', g: 'sym', i: 'lock', d: '单倍长 DES，ECB / CBC', body: function () { return symBody('des'); }, ready: function (r) { symReady(r, 'des'); } });
  def({ k: 't3des', n: '3DES 加解密', g: 'sym', i: 'lock', d: 'Triple DES，支持 16 / 24 字节密钥', body: function () { return symBody('3des'); }, ready: function (r) { symReady(r, '3des'); } });

  def({
    k: 'bc', n: 'BC 密码算法', g: 'sym', i: 'package', tag: 'POS 常用',
    d: 'PIN Block（ISO9564-1 / X9.8）与 MAC（X9.9 / X9.19）计算',
    body: function () {
      return SEG('bMode', [['pin', 'PIN Block'], ['x99', 'MAC X9.9'], ['x919', 'MAC X9.19']], 'pin') +
        '<div id="bPin" style="margin-top:12px">' +
        grid(
          L('卡号 PAN', IN('bPan', '6222021234567890123')) +
          L('PIN', IN('bPin2', '123456'))
        ) + L('DES 密钥（16 位十六进制）', IN('bKey', '0123456789ABCDEF')) +
        '<div class="hint" style="margin-top:6px">PIN Block = XOR(4+PIN长度+PIN+F 填充, 0000+卡号后 12 位前 1 位)</div></div>' +
        '<div id="bMac" hidden style="margin-top:12px">' +
        grid(
          L('数据编码', SEG('bDataEnc', [['text', '文本'], ['hex', 'HEX']], 'text')) +
          L('DES 密钥', IN('bKey2', '0123456789ABCDEF'))
        ) + L('待计算数据', TA('bData', '报文内容或十六进制数据', 4), '长度不足 8 字节时右侧补 0x00') + '</div>' +
        '<div class="tool-inline" style="margin:10px 0">' + btn('bRun', '计算', true) + '</div>' + OUT('bOut', '结果');
    },
    ready: function (root) {
      var pinBox = root.querySelector('#bPin'), macBox = root.querySelector('#bMac');
      bindSeg(root, 'bMode', function (val) {
        pinBox.hidden = val !== 'pin';
        macBox.hidden = val === 'pin';
      });
      root.querySelector('#bRun').onclick = function () {
        setOut(root, 'bOut', '计算中…');
        try {
          var mode = segVal(root, 'bMode'), lines = [];
          if (mode === 'pin') {
            var r = pinBlock(v(root, 'bPin2'), v(root, 'bPan'), v(root, 'bKey'), 'des');
            lines.push('组合后的明文块：' + r.clearHex, 'PIN Block：' + r.pinBlock);
          } else {
            var key = v(root, 'bKey2');
            if (!/^[0-9a-fA-F]{16,32}$/.test(key.replace(/\s/g, ''))) throw new Error('MAC 密钥需为 16 或 32 位十六进制');
            var data = toBytes(raw(root, 'bData'), segVal(root, 'bDataEnc'));
            lines.push('数据长度：' + data.length + ' 字节');
            lines.push(mode === 'x99' ? 'MAC (X9.9)：' + macX99(data, key) : 'MAC (X9.19)：' + macX919(data, key));
          }
          setOut(root, 'bOut', lines.join('\n'));
        } catch (e) { setOut(root, 'bOut', errText(e)); }
      };
    }
  });

  /* ---------- 摘要与校验 ---------- */
  def({
    k: 'md5', n: 'MD5 编码', g: 'hash', i: 'hash',
    d: '文本 MD5（32 / 16 位）与常用摘要一览',
    body: function () {
      return L('输入文本', TA('mIn', '任意文本，支持中文', 5), '') +
        '<div class="tool-inline" style="margin:10px 0">' + btn('mRun', '计算', true) + '</div>' + OUT('mOut', '摘要结果');
    },
    ready: function (root) {
      root.querySelector('#mRun').onclick = async function () {
        setOut(root, 'mOut', '计算中…');
        try {
          var text = raw(root, 'mIn');
          var md5v = C.MD5(text).toString();
          var sm3v = window.sm3 ? sm3(text) : '';
          var lines = [
            'MD5 (32 小写)：' + md5v,
            'MD5 (32 大写)：' + md5v.toUpperCase(),
            'MD5 (16 位)：' + md5v.substr(8, 16),
            'MD5 (16 位大写)：' + md5v.substr(8, 16).toUpperCase(),
            '',
            'SHA-1：' + (await digestHex('SHA-1', TE.encode(text))),
            'SHA-256：' + (await digestHex('SHA-256', TE.encode(text))),
            'SHA-512：' + (await digestHex('SHA-512', TE.encode(text)))
          ];
          if (sm3v) lines.push('SM3：' + sm3v);
          setOut(root, 'mOut', lines.join('\n'));
        } catch (e) { setOut(root, 'mOut', errText(e)); }
      };
    }
  });

  function fileHashBody(id) {
    return L('选择文件', '<input class="input" type="file" id="' + id + '" style="padding:6px 8px;height:auto">', '大文件按 8 MB 分片读取，进度见下方') +
      '<div class="hint" id="' + id + 'Prog" style="margin:8px 0"></div>' + OUT(id + 'Out', '结果');
  }
  async function runFileHash(root, id, wantMd5Only) {
    var input = root.querySelector('#' + id);
    var prog = root.querySelector('#' + id + 'Prog');
    var file = input.files && input.files[0];
    if (!file) { tip('请先选择文件', 'warn'); return; }
    var hashers = { md5: C.algo.MD5.create() };
    if (!wantMd5Only) {
      hashers.sha1 = C.algo.SHA1.create();
      hashers.sha256 = C.algo.SHA256.create();
      hashers.sha512 = C.algo.SHA512.create();
    }
    var size = 8 * 1024 * 1024, pos = 0, t0 = Date.now();
    setOut(root, id + 'Out', '读取中…');
    try {
      while (pos < file.size) {
        var buf = await file.slice(pos, Math.min(pos + size, file.size)).arrayBuffer();
        var wa = cjsWA(new Uint8Array(buf));
        Object.keys(hashers).forEach(function (k) { hashers[k].update(wa); });
        pos += size;
        prog.textContent = '已读取 ' + (Math.min(pos, file.size) / 1048576).toFixed(1) + ' / ' + (file.size / 1048576).toFixed(1) + ' MB';
        await new Promise(function (r) { setTimeout(r, 0); });
      }
      var lines = ['文件：' + file.name, '大小：' + file.size + ' 字节', ''];
      if (wantMd5Only) {
        var m = hashers.md5.finalize().toString();
        lines.push('MD5：' + m, 'MD5（大写）：' + m.toUpperCase());
      } else {
        lines.push('MD5：' + hashers.md5.finalize().toString());
        lines.push('SHA-1：' + hashers.sha1.finalize().toString());
        lines.push('SHA-256：' + hashers.sha256.finalize().toString());
        lines.push('SHA-512：' + hashers.sha512.finalize().toString());
      }
      lines.push('', '耗时：' + ((Date.now() - t0) / 1000).toFixed(2) + ' 秒');
      prog.textContent = '完成';
      setOut(root, id + 'Out', lines.join('\n'));
    } catch (e) {
      prog.textContent = '';
      setOut(root, id + 'Out', errText(e));
    }
  }
  def({
    k: 'filemd5', n: '文件 MD5', g: 'hash', i: 'file', d: '计算本地文件的 MD5 校验值',
    body: function () { return fileHashBody('fmIn'); },
    ready: function (root) {
      root.querySelector('#fmIn').onchange = function () { runFileHash(root, 'fmIn', true); };
    }
  });
  def({
    k: 'filehash', n: '文件 Hash 值', g: 'hash', i: 'check', d: '一次算出 MD5 / SHA-1 / SHA-256 / SHA-512',
    body: function () { return fileHashBody('fhIn'); },
    ready: function (root) {
      root.querySelector('#fhIn').onchange = function () { runFileHash(root, 'fhIn', false); };
    }
  });

  /* ---------- 编码与文本 ---------- */
  def({
    k: 'base64', n: 'Base64 编解码', g: 'code', i: 'code',
    d: '文本与 Base64 互转，支持 URL 安全字符集',
    body: function () {
      return grid(
        L('方向', SEG('b64Dir', [['enc', '编码'], ['dec', '解码']], 'enc')) +
        L('URL 安全', SEL('b64Url', [['0', '普通（+/）'], ['1', 'URL 安全（-_，去 =）']], '0'))
      ) + L('输入', TA('b64In', '待编码文本 / 待解码 Base64', 6), '') +
        '<div class="tool-inline" style="margin:10px 0">' + btn('b64Run', '转换', true) + '</div>' + OUT('b64Out', '结果');
    },
    ready: function (root) {
      root.querySelector('#b64Run').onclick = function () {
        setOut(root, 'b64Out', '转换中…');
        try {
          var dir = segVal(root, 'b64Dir'), urlSafe = v(root, 'b64Url') === '1';
          var text = raw(root, 'b64In'), out;
          if (dir === 'enc') {
            out = bytesToB64(TE.encode(text));
            if (urlSafe) out = out.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
          } else {
            out = bytesToText(b64ToBytes(text));
          }
          setOut(root, 'b64Out', out);
        } catch (e) { setOut(root, 'b64Out', errText(e)); }
      };
    }
  });

  def({
    k: 'json', n: 'JSON 格式化', g: 'code', i: 'code',
    d: '格式化 / 压缩 / 键排序，并定位语法错误位置',
    body: function () {
      return grid(
        L('缩进', SEL('jIndent', [['2', '2 空格'], ['4', '4 空格'], ['tab', 'Tab']], '2')) +
        L('键排序', SEL('jSort', [['0', '保持原顺序'], ['1', '按键名升序']], '0'))
      ) + L('JSON 内容', TA('jIn', '{"a":1,"b":[1,2,3]}', 8), '', '') +
        '<div class="tool-inline" style="margin:10px 0">' + btn('jFmt', '格式化', true) + btn('jMin', '压缩成一行') + '</div>' +
        OUT('jOut', '结果');
    },
    ready: function (root) {
      function run(min) {
        setOut(root, 'jOut', '处理中…');
        try {
          var text = raw(root, 'jIn');
          if (min) {
            var obj = JSON.parse(text);
            setOut(root, 'jOut', JSON.stringify(v(root, 'jSort') === '1' ? sortObj(obj) : obj));
          } else {
            setOut(root, 'jOut', formatJson(text, v(root, 'jIndent'), v(root, 'jSort') === '1'));
          }
        } catch (e) {
          var msg = e.message || String(e);
          var m = /position (\d+)/.exec(msg);
          if (m) {
            var p = +m[1], before = raw(root, 'jIn').slice(0, p).split('\n');
            msg += '\n定位：第 ' + before.length + ' 行，第 ' + (before[before.length - 1].length + 1) + ' 列';
          }
          setOut(root, 'jOut', 'JSON 语法错误：' + msg);
        }
      }
      root.querySelector('#jFmt').onclick = function () { run(false); };
      root.querySelector('#jMin').onclick = function () { run(true); };
    }
  });

  def({
    k: 'xml', n: 'XML 格式化', g: 'code', i: 'code',
    d: '按层级缩进排版或压缩 XML / HTML 片段',
    body: function () {
      return L('缩进', SEL('xIndent', [['2', '2 空格'], ['4', '4 空格'], ['tab', 'Tab']], '2'), '', 'width:150px') +
        L('XML 内容', TA('xIn', '<root><item id="1">value</item></root>', 8), '', '') +
        '<div class="tool-inline" style="margin:10px 0">' + btn('xFmt', '格式化', true) + btn('xMin', '压缩') + '</div>' +
        OUT('xOut', '结果');
    },
    ready: function (root) {
      root.querySelector('#xFmt').onclick = function () {
        try { setOut(root, 'xOut', formatXml(raw(root, 'xIn'), v(root, 'xIndent'))); }
        catch (e) { setOut(root, 'xOut', errText(e)); }
      };
      root.querySelector('#xMin').onclick = function () {
        try { setOut(root, 'xOut', minifyXml(raw(root, 'xIn'))); }
        catch (e) { setOut(root, 'xOut', errText(e)); }
      };
    }
  });

  def({
    k: 'diff', n: '文本对比', g: 'code', i: 'swap',
    d: '按行比对两段文本，标出新增与删除',
    body: function () {
      return grid(
        L('原文本', TA('dA', '左侧原始内容', 8)) +
        L('新文本', TA('dB', '右侧新内容', 8))
      ) + '<div class="tool-inline" style="margin:10px 0">' + btn('dRun', '开始对比', true) + '</div>' +
        '<div class="hint" id="dStat" style="margin-bottom:8px"></div>' +
        '<div class="diff-box" id="dOut" style="padding:6px 0">—</div>';
    },
    ready: function (root) {
      root.querySelector('#dRun').onclick = function () {
        var stat = root.querySelector('#dStat'), box = root.querySelector('#dOut');
        try {
          var r = lineDiff(raw(root, 'dA'), raw(root, 'dB'));
          stat.textContent = '共 ' + r.rows.length + ' 行对比，新增 ' + r.add + ' 行，删除 ' + r.del + ' 行';
          box.innerHTML = r.rows.map(function (row) {
            var cls = row.t === 'add' ? 'add' : (row.t === 'del' ? 'del' : 'same');
            var no = row.t === 'add' ? (row.b || '') : (row.a || '');
            var pre = row.t === 'add' ? '+ ' : (row.t === 'del' ? '- ' : '  ');
            return '<div class="diff-row ' + cls + '"><span class="ln">' + no + '</span><span>' + esc(pre + row.s) + '</span></div>';
          }).join('') || '<div class="diff-row same"><span>两段文本完全一致</span></div>';
        } catch (e) {
          stat.textContent = '';
          box.innerHTML = '<div class="diff-row del"><span>' + esc(errText(e)) + '</span></div>';
        }
      };
    }
  });

  /* ---------- 进制与位运算 ---------- */
  function convDef(key, name, desc, from, to, ph, active) {
    def({
      k: key, n: name, g: 'conv', i: 'sortmove', d: desc,
      body: function () {
        return L('输入（' + from + '）', TA(key + 'In', ph, 5), '多个值可用空格、逗号或换行分隔', '') +
          '<div class="tool-inline" style="margin:10px 0">' + btn(key + 'Run', '转换', true) +
          (to === '十六进制' ? SEG(key + 'Case', [['lower', '小写'], ['upper', '大写'], ['prefix', '0x 前缀']], 'upper') : '') +
          '</div>' + OUT(key + 'Out', '结果');
      },
      ready: function (root) {
        root.querySelector('#' + key + 'Run').onclick = function () {
          setOut(root, key + 'Out', '转换中…');
          try {
            var parts = raw(root, key + 'In').split(/[\s,;]+/).filter(Boolean);
            if (!parts.length) throw new Error('请输入要转换的数值');
            var out = parts.map(function (p) {
              var n = parseNum(p, key);
              if (n === null) throw new Error('无法识别的数值：' + p);
              if (to === '十六进制') {
                var mode = segVal(root, key + 'Case') || 'upper';
                var h = n.toString(16);
                h = mode === 'lower' ? h.toLowerCase() : h.toUpperCase();
                return mode === 'prefix' ? '0x' + h : h;
              }
              if (to === '二进制') return n.toString(2);
              return String(n);
            });
            setOut(root, key + 'Out', out.join('\n'));
          } catch (e) { setOut(root, key + 'Out', errText(e)); }
        };
      }
    });
  }
  function parseNum(p, key) {
    var s = String(p).trim().replace(/_/g, '');
    if (key === 'h2d') {
      s = s.replace(/^0x/i, '').replace(/[^0-9a-fA-F]/g, '');
      if (!s) return null;
      return parseInt(s, 16);
    }
    if (key === 'b2d') {
      s = s.replace(/[^01]/g, '');
      if (!s) return null;
      return parseInt(s, 2);
    }
    s = s.replace(/[^0-9]/g, '');
    if (!s) return null;
    return parseInt(s, 10);
  }
  convDef('d2h', '10 → 16 进制', '十进制整数转十六进制', '十进制', '十六进制', '255, 4096, 100000');
  convDef('h2d', '16 → 10 进制', '十六进制转十进制整数', '十六进制', '十进制', 'FF, 0x1000, deadbeef');
  convDef('b2d', '2 → 10 进制', '二进制转十进制整数', '二进制', '十进制', '1010, 11111111');
  convDef('d2b', '10 → 2 进制', '十进制整数转二进制', '十进制', '二进制', '10, 255, 1024');

  def({
    k: 'xor', n: '异或运算', g: 'conv', i: 'swap',
    d: '两段数据按字节异或，输出 HEX 与文本',
    body: function () {
      return grid(
        L('输入 A', TA('xA', '第一段数据', 4)) +
        L('输入 B', TA('xB', '第二段数据（短则循环复用）', 4))
      ) + grid(
        L('编码', SEG('xEnc', [['text', '文本'], ['hex', 'HEX']], 'hex')) +
        L('输出大小写', SEL('xCase', [['upper', '大写'], ['lower', '小写']], 'upper'))
      ) + '<div class="tool-inline" style="margin:10px 0">' + btn('xRun', '计算', true) + '</div>' + OUT('xOut', '结果');
    },
    ready: function (root) {
      root.querySelector('#xRun').onclick = function () {
        setOut(root, 'xOut', '计算中…');
        try {
          var enc = segVal(root, 'xEnc');
          var a = toBytes(raw(root, 'xA'), enc), b = toBytes(raw(root, 'xB'), enc);
          if (!a.length || !b.length) throw new Error('两段数据都不能为空');
          var out = new Uint8Array(a.length);
          for (var i = 0; i < a.length; i++) out[i] = a[i] ^ b[i % b.length];
          var hex = bytesToHex(out);
          hex = segVal(root, 'xCase') === 'lower' ? hex : hex.toUpperCase();
          setOut(root, 'xOut', 'HEX：' + hex + '\n文本：' + bytesToText(out));
        } catch (e) { setOut(root, 'xOut', errText(e)); }
      };
    }
  });

  /* ---------- 速查表 ---------- */
  def({
    k: 'httpcodes', n: 'HTTP 状态码', g: 'ref', i: 'list', xwide: true,
    d: '常用状态码含义与典型场景速查',
    body: function () {
      return '<div class="tool-inline" style="margin-bottom:10px">' + IN('hcQ', '输入 404 或 Not Found 过滤', '') +
        '<span class="pill" id="hcCount">共 ' + HTTP_CODES.length + ' 条</span></div>' +
        '<div class="tool-table" id="hcTbl"></div>';
    },
    ready: function (root) {
      var box = root.querySelector('#hcTbl'), q = root.querySelector('#hcQ'), cnt = root.querySelector('#hcCount');
      function render() {
        var key = q.value.trim().toLowerCase();
        var list = HTTP_CODES.filter(function (r) {
          return !key || String(r[0]).indexOf(key) === 0 || r[1].toLowerCase().indexOf(key) >= 0 || r[2].indexOf(key) >= 0;
        });
        cnt.textContent = '共 ' + list.length + ' 条';
        box.innerHTML = '<table class="tbl"><thead><tr><th style="width:76px">码</th><th style="width:230px">名称</th><th>说明</th></tr></thead><tbody>' +
          list.map(function (r) {
            var cls = r[0] < 300 ? 'ok' : (r[0] < 400 ? 'warn' : 'err');
            return '<tr><td><span class="code-chip ' + cls + '">' + r[0] + '</span></td><td>' + esc(r[1]) + '</td><td>' + esc(r[2]) + '</td></tr>';
          }).join('') + '</tbody></table>';
      }
      q.addEventListener('input', render);
      render();
    }
  });

  def({
    k: 'ascii', n: 'ASCII 码表', g: 'ref', i: 'list', xwide: true,
    d: '0–127 十进制 / 十六进制 / 二进制 / 字符对照',
    body: function () {
      return '<div class="tool-inline" style="margin-bottom:10px">' + IN('asQ', '输入字符、65 或 0x41 过滤', '') +
        '<span class="pill" id="asCount">共 128 条</span></div><div class="tool-table" id="asTbl"></div>';
    },
    ready: function (root) {
      var rows = asciiRows(), box = root.querySelector('#asTbl'), q = root.querySelector('#asQ'), cnt = root.querySelector('#asCount');
      function render() {
        var key = q.value.trim().toLowerCase();
        var list = rows.filter(function (r) {
          if (!key) return true;
          return String(r.d) === key || String(r.d) === String(parseInt(key, 10)) ||
            r.h.toLowerCase() === key.replace(/^0x/, '') || r.ch.toLowerCase() === key ||
            r.desc.toLowerCase().indexOf(key) >= 0;
        });
        cnt.textContent = '共 ' + list.length + ' 条';
        box.innerHTML = '<table class="tbl"><thead><tr><th style="width:70px">十进制</th><th style="width:70px">十六进制</th>' +
          '<th style="width:110px">二进制</th><th style="width:70px">字符</th><th>说明</th></tr></thead><tbody>' +
          list.map(function (r) {
            return '<tr><td class="num">' + r.d + '</td><td class="num">0x' + r.h + '</td><td class="num">' + r.b + '</td>' +
              '<td style="font-family:ui-monospace,Consolas,monospace">' + esc(r.ch || '·') + '</td><td>' + esc(r.desc) + '</td></tr>';
          }).join('') + '</tbody></table>';
      }
      q.addEventListener('input', render);
      render();
    }
  });

  /* ---------- 密钥与密码 ---------- */
  var SYM_KINDS = {
    des: { n: 'DES', len: 8, bits: 64, tip: 'DES 有效密钥 56 位，第 8 位是奇偶校验位；对接老系统时一般要求符合奇校验' },
    tdes24: { n: '3DES', len: 24, bits: 192, tip: '三倍长 3DES：K1 / K2 / K3 各 8 字节' },
    tdes16: { n: '3DES', len: 16, bits: 128, tip: '双倍长 3DES：K1 / K2，运算时按 K1-K2-K1 使用' },
    aes16: { n: 'AES-128', len: 16, bits: 128, tip: '' },
    aes24: { n: 'AES-192', len: 24, bits: 192, tip: '' },
    aes32: { n: 'AES-256', len: 32, bits: 256, tip: '' },
    sm4: { n: 'SM4', len: 16, bits: 128, tip: '' }
  };
  function randBytes(len) {
    var u = new Uint8Array(len);
    (window.crypto || window.msCrypto).getRandomValues(u);
    return u;
  }
  function oddParity(u8) {
    for (var i = 0; i < u8.length; i++) {
      var b = u8[i] & 0xfe, ones = 0;
      for (var k = 1; k < 8; k++) if (b & (1 << k)) ones++;
      u8[i] = ones % 2 === 0 ? (b | 1) : b;
    }
    return u8;
  }
  def({
    k: 'symkey', n: '对称密钥生成', g: 'gen', i: 'lock',
    d: '按 DES / 3DES / AES / SM4 标准长度生成随机密钥',
    body: function () {
      return grid(
        L('密钥类型', SEL('kgType', [
          ['des', 'DES（8 字节 / 64 位）'],
          ['tdes24', '3DES 三倍长（24 字节 / 192 位）'],
          ['tdes16', '3DES 双倍长（16 字节 / 128 位）'],
          ['aes16', 'AES-128（16 字节）'],
          ['aes24', 'AES-192（24 字节）'],
          ['aes32', 'AES-256（32 字节）'],
          ['sm4', 'SM4（16 字节）']
        ], 'aes32')) +
        L('输出编码', SEG('kgEnc', [['hex', 'HEX 大写'], ['b64', 'Base64'], ['text', '可打印字符']], 'hex')) +
        L('生成数量', IN('kgNum', '1', '1', 'number'), '1 ~ 50 个，每个一行')
      ) + grid(
        L('DES 奇偶校验', SEL('kgParity', [['1', '按奇校验补齐（推荐）'], ['0', '保持随机字节']], '1'), '仅 DES / 3DES 生效')
      ) + '<div class="hint" id="kgTip" style="margin:6px 0 10px"></div>' +
        '<div class="tool-inline" style="margin:10px 0">' + btn('kgGen', '生成密钥', true) + '</div>' + OUT('kgOut', '生成的密钥');
    },
    ready: function (root) {
      var tipEl = root.querySelector('#kgTip');
      function syncTip() {
        var k = v(root, 'kgType'), s = SYM_KINDS[k] || SYM_KINDS.aes32;
        if (tipEl) tipEl.textContent = s.n + ' 共 ' + s.len + ' 字节（' + s.bits + ' 位）' + (s.tip ? '；' + s.tip : '');
      }
      var sel = root.querySelector('#kgType');
      if (sel) sel.onchange = syncTip;
      syncTip();
      root.querySelector('#kgGen').onclick = function () {
        try {
          var k = v(root, 'kgType'), s = SYM_KINDS[k] || SYM_KINDS.aes32;
          var enc = segVal(root, 'kgEnc') || 'hex';
          var num = Math.max(1, Math.min(50, +v(root, 'kgNum') || 1));
          var parity = v(root, 'kgParity') === '1' && s.len % 8 === 0 && (k === 'des' || k === 'tdes24' || k === 'tdes16');
          var lines = [];
          for (var i = 0; i < num; i++) {
            var b = randBytes(s.len);
            if (parity) b = oddParity(b);
            if (enc === 'hex') lines.push(bytesToHex(b).toUpperCase());
            else if (enc === 'b64') lines.push(bytesToB64(b));
            else {
              var t = '';
              for (var j = 0; j < b.length; j++) t += String.fromCharCode(33 + (b[j] % 94));
              lines.push(t);
            }
          }
          setOut(root, 'kgOut', lines.join('\n'));
        } catch (e) { setOut(root, 'kgOut', errText(e)); }
      };
    }
  });

  def({
    k: 'rsakey', n: 'RSA 密钥对', g: 'gen', i: 'key',
    d: '生成 RSA 公私钥（SPKI 公钥 + PKCS#8 私钥）',
    body: function () {
      return grid(
        L('密钥长度', SEL('rkSize', [['1024', '1024 位（兼容老系统，已不推荐）'], ['2048', '2048 位（推荐）'], ['3072', '3072 位'], ['4096', '4096 位（较慢）']], '2048')) +
        L('输出格式', SEL('rkFmt', [['pem', 'PEM（可直接粘贴到其它工具）'], ['b64', 'Base64 单行（DER）'], ['p1', 'PKCS#1（传统格式）']], 'pem'))
      ) + '<div class="hint" style="margin:6px 0 10px">生成后可直接粘贴到「公钥加密 / 私钥解密」或「私钥签名 / 公钥验签」工具里使用；私钥请自行保管。</div>' +
        '<div class="tool-inline" style="margin:10px 0">' + btn('rkGen', '生成密钥对', true) + '</div>' +
        OUT('rkPub', '公钥') + OUT('rkPri', '私钥');
    },
    ready: function (root) {
      root.querySelector('#rkGen').onclick = async function () {
        setOut(root, 'rkPub', '生成中…');
        setOut(root, 'rkPri', '生成中…');
        try {
          var bits = +v(root, 'rkSize') || 2048, fmt = v(root, 'rkFmt') || 'pem';
          var kp = await crypto.subtle.generateKey(
            { name: 'RSASSA-PKCS1-v1_5', modulusLength: bits, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
            true, ['sign', 'verify']
          );
          var spki = new Uint8Array(await crypto.subtle.exportKey('spki', kp.publicKey));
          var pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', kp.privateKey));
          var pubText, priText;
          if (fmt === 'pem') {
            pubText = toPem(spki, 'PUBLIC KEY');
            priText = toPem(pkcs8, 'PRIVATE KEY');
          } else if (fmt === 'b64') {
            pubText = bytesToB64(spki);
            priText = bytesToB64(pkcs8);
          } else {
            pubText = toPem(rsaPubToPkcs1(spki), 'RSA PUBLIC KEY');
            priText = toPem(rsaPrivToPkcs1(pkcs8), 'RSA PRIVATE KEY');
          }
          setOut(root, 'rkPub', 'RSA ' + bits + ' 位\n\n' + pubText);
          setOut(root, 'rkPri', 'RSA ' + bits + ' 位\n\n' + priText);
        } catch (e) {
          setOut(root, 'rkPub', errText(e));
          setOut(root, 'rkPri', errText(e));
        }
      };
    }
  });

  def({
    k: 'sm2key', n: 'SM2 密钥对', g: 'gen', i: 'key',
    d: '生成国密 SM2 公私钥，HEX 与 PEM 两种写法',
    body: function () {
      return '<div class="hint" style="margin:0 0 10px">私钥 64 位十六进制，公钥 130 位（04 开头未压缩点）；同时给出 SPKI / PKCS#8 的 PEM，可直接贴到证书与密钥类工具。</div>' +
        '<div class="tool-inline" style="margin:10px 0">' + btn('skGen', '生成密钥对', true) + '</div>' +
        OUT('skPub', '公钥') + OUT('skPri', '私钥');
    },
    ready: function (root) {
      root.querySelector('#skGen').onclick = async function () {
        try {
          if (!window.sm2) throw new Error('未加载 SM2 组件');
          var kp = sm2.generateKeyPairHex();
          var priv = String(kp.privateKey || '').toLowerCase();
          var pub = String(kp.publicKey || '').toLowerCase();
          setOut(root, 'skPub', 'HEX\n' + pub + '\n\nSPKI PEM\n' + toPem(sm2SpkiDer(pub), 'PUBLIC KEY'));
          setOut(root, 'skPri', 'HEX\n' + priv + '\n\nPKCS#8 PEM\n' + toPem(sm2Pkcs8Der(priv, pub), 'PRIVATE KEY'));
        } catch (e) {
          setOut(root, 'skPub', errText(e));
          setOut(root, 'skPri', errText(e));
        }
      };
    }
  });

  def({
    k: 'pwdgen', n: '随机密码生成', g: 'gen', i: 'key',
    d: '按长度与字符集生成强随机密码，含熵估算',
    body: function () {
      return grid(
        L('长度', IN('pwLen', '16', '16', 'number'), '4 ~ 128 位') +
        L('生成数量', IN('pwNum', '1', '1', 'number'), '1 ~ 50 个')
      ) + L('包含字符', '<div class="tool-chks" id="pwSet">' +
        '<label><input type="checkbox" id="pwUp" checked> 大写字母 A-Z</label>' +
        '<label><input type="checkbox" id="pwLow" checked> 小写字母 a-z</label>' +
        '<label><input type="checkbox" id="pwNum2" checked> 数字 0-9</label>' +
        '<label><input type="checkbox" id="pwSym" checked> 符号 !@#$%^&*</label>' +
        '<label><input type="checkbox" id="pwNoAmb" checked> 排除易混淆 0O1lI|`\'"</label>' +
        '</div>', '', 'grid-column:1/-1') +
        grid(
          L('每种至少一个', SEL('pwEach', [['1', '是（保证四类都出现）'], ['0', '否']], '1'), '仅勾选的字符集参与')
        ) + '<div class="tool-inline" style="margin:10px 0">' + btn('pwGen', '生成密码', true) + '</div>' + OUT('pwOut', '生成的密码');
    },
    ready: function (root) {
      root.querySelector('#pwGen').onclick = function () {
        try {
          var len = Math.max(4, Math.min(128, +v(root, 'pwLen') || 16));
          var num = Math.max(1, Math.min(50, +v(root, 'pwNum') || 1));
          var up = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', low = 'abcdefghijklmnopqrstuvwxyz',
            dig = '0123456789', sym = '!@#$%^&*()-_=+[]{};:,.?';
          var amb = '0O1lI|`\'"';
          var noAmb = root.querySelector('#pwNoAmb').checked;
          var sets = [];
          if (root.querySelector('#pwUp').checked) sets.push(up);
          if (root.querySelector('#pwLow').checked) sets.push(low);
          if (root.querySelector('#pwNum2').checked) sets.push(dig);
          if (root.querySelector('#pwSym').checked) sets.push(sym);
          if (!sets.length) throw new Error('至少要勾选一类字符');
          if (noAmb) sets = sets.map(function (s) {
            return s.split('').filter(function (c) { return amb.indexOf(c) < 0; }).join('');
          });
          var pool = sets.join('');
          var each = v(root, 'pwEach') === '1';
          var lines = [];
          for (var n = 0; n < num; n++) {
            var cs = [];
            if (each) sets.forEach(function (s) { cs.push(s[Math.floor(Math.random() * s.length)]); });
            while (cs.length < len) cs.push(pool[Math.floor(Math.random() * pool.length)]);
            for (var i = cs.length - 1; i > 0; i--) {
              var j = Math.floor(Math.random() * (i + 1)), t = cs[i]; cs[i] = cs[j]; cs[j] = t;
            }
            lines.push(cs.slice(0, len).join(''));
          }
          var entropy = (len * Math.log(pool.length) / Math.LN2).toFixed(1);
          setOut(root, 'pwOut', '长度 ' + len + '，可用字符 ' + pool.length + ' 个，理论熵约 ' + entropy + ' bit\n\n' + lines.join('\n'));
        } catch (e) { setOut(root, 'pwOut', errText(e)); }
      };
    }
  });

  /* ================= 本地服务接口 ================= */
  async function api(path, payload) {
    var resp = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload || {})
    });
    var text = await resp.text();
    var data = null;
    try { data = JSON.parse(text); } catch (e) { }
    if (!resp.ok) throw new Error((data && (data.error || data.message)) || ('服务返回 ' + resp.status));
    if (!data) throw new Error('服务返回内容无法解析');
    if (data.error) throw new Error(data.error);
    return data;
  }

  /* ================= 页面渲染 ================= */
  function toolGridHtml() {
    var h = '';
    GROUPS.forEach(function (g) {
      var list = TOOLS.filter(function (t) { return t.g === g.k; });
      if (!list.length) return;
      h += '<section class="tool-group" data-group="' + g.k + '">' +
        '<div class="tool-group-head"><span class="tool-group-ico">' + ico(g.i, 16) + '</span>' +
        '<div><h4>' + g.n + '</h4><p>' + g.d + '</p></div>' +
        '<span class="pill">' + list.length + ' 个</span></div>' +
        '<div class="tool-grid">' + list.map(function (t) {
          return '<button class="tool-card" type="button" data-tool="' + t.k + '">' +
            '<span class="tool-card-ico">' + ico(t.i, 17) + '</span>' +
            '<span class="tool-card-main"><span class="tool-card-name">' + t.n +
            (t.tag ? '<em class="tool-tag">' + t.tag + '</em>' : '') + '</span>' +
            '<span class="tool-card-desc">' + t.d + '</span></span></button>';
        }).join('') + '</div></section>';
    });
    return h;
  }

  /* ---------- 常用网站 ---------- */
  function webArr() {
    var d = UI().data ? UI().data() : null;
    if (!d) return [];
    if (!Array.isArray(d.webCards)) d.webCards = [];
    return d.webCards;
  }
  function webList() {
    return webArr().slice().sort(function (a, b) {
      var sa = isFinite(+a.sort) ? +a.sort : 0, sb = isFinite(+b.sort) ? +b.sort : 0;
      if (sa !== sb) return sa - sb;
      return String(a.createdAt || '') < String(b.createdAt || '') ? -1 : 1;
    });
  }
  function webById(id) {
    var hit = null;
    webList().forEach(function (x) { if (x.id === id) hit = x; });
    return hit;
  }
  function normalizeUrl(u) {
    var s = String(u || '').trim();
    if (!s) return '';
    if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = 'https://' + s.replace(/^\/+/, '');
    var p;
    try { p = new URL(s); } catch (e) { return ''; }
    if (!/^https?:$/.test(p.protocol)) return '';
    if (!p.hostname) return '';
    return p.toString();
  }
  function hostOf(u) {
    try { return new URL(u, 'http://local').host || u; } catch (e) { return u; }
  }
  function hueOf(s) {
    var h = 0, t = String(s || 'x');
    for (var i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) % 360;
    return 'linear-gradient(135deg,hsl(' + h + ',72%,58%),hsl(' + ((h + 38) % 360) + ',72%,48%))';
  }
  /* ---------- 备注面板（新增后才出现，可查看 / 复制 / 编辑） ---------- */
  function webNoteHtml() {
    if (!webNote) return '';
    var cur = webById(webNote.id);
    if (!cur) return '';
    var head = '<div class="web-note-head"><b>备注 · ' + esc(cur.name) + '</b>' +
      '<span class="hint" style="margin:0">只存在本机数据文件里，用来记账号、密码、联系人这类信息</span>' +
      '<div class="tool-inline" style="margin:0 0 0 auto">' +
      btn('wnCopy', '复制') + btn('wnEdit', webNote.edit ? '完成' : '编辑') + btn('wnClose', '关闭') + '</div></div>';
    if (webNote.edit) {
      return '<div class="web-note">' + head +
        TA('wnText', '例如：\n账号：ops_admin\n密码：……\n联系人：张三 / 13800000000', 6, cur.note) +
        '<div class="tool-inline" style="margin:8px 0 2px">' + btn('wnSave', '保存备注', true) + btn('wnClear', '清空备注') + '</div>' +
        '</div>';
    }
    return '<div class="web-note">' + head +
      (cur.note
        ? '<pre class="web-note-text" id="wnText">' + esc(cur.note) + '</pre>'
        : '<div class="hint" style="margin:0">还没有备注，点「编辑」写一条。</div>') +
      '</div>';
  }

  function webHtml() {
    var list = webList();
    var editing = webEditor ? webById(webEditor) : null;
    var editor = '';
    if (webEditor !== null) {
      editor = '<div class="web-editor">' +
        '<div class="field" style="width:230px"><label>名称</label>' + IN('wName', '如「公司 OA」「测试环境」', editing ? editing.name : '') + '</div>' +
        '<div class="field" style="flex:1;min-width:260px"><label>网址</label>' + IN('wUrl', 'https://example.com 或 example.com', editing ? editing.url : '') + '</div>' +
        '<div class="tool-inline" style="margin:0">' + btn('wSave', editing ? '保存修改' : '添加', true) + btn('wCancel', '取消') + '</div>' +
        '</div>';
    }
    var cards = list.map(function (x) {
      return '<div class="web-card" data-web="' + esc(x.id) + '" draggable="true" title="' + esc(x.url) + '">' +
        '<span class="web-grip" data-nodrag="1" title="按住拖动可调整顺序">⋮⋮</span>' +
        '<span class="web-avatar" style="background:' + hueOf(x.name) + '">' + esc((x.name || '?').slice(0, 1).toUpperCase()) + '</span>' +
        '<span class="web-main"><span class="web-name">' + esc(x.name) +
        (x.note ? '<em class="web-note-tag" title="有备注">备注</em>' : '') + '</span>' +
        '<span class="web-host">' + esc(hostOf(x.url)) + '</span></span>' +
        '<span class="web-acts"><b class="web-act" data-web-act="note">' + (x.note ? '备注' : '加备注') + '</b>' +
        '<b class="web-act" data-web-act="edit">编辑</b><b class="web-act danger" data-web-act="del">删除</b></span>' +
        '</div>';
    }).join('');
    return '<div class="tool-bar web-bar">' +
      '<button class="btn primary sm" type="button" id="wAdd">' + ico('plus', 13) + ' 新增网站</button>' +
      '<span class="tool-crumb">共 <b>' + list.length + '</b> 个网站卡片，点击卡片用默认浏览器打开，按住左侧 ⋮⋮ 可拖动排序</span>' +
      '<div class="search tool-search" style="margin-left:auto;width:220px">' + ico('search', 14) + '<input class="input" id="wQ" placeholder="搜索名称或网址"></div>' +
      '</div>' + editor + webNoteHtml() +
      (list.length
        ? '<div class="web-grid" id="wGrid">' + cards + '</div>'
        : '<div class="web-empty">' + ico('globe', 24) + '<b>还没有网站卡片</b>' +
          '<span>点「新增网站」，把常用的 OA、内网系统、文档地址存成卡片，下次点一下就用浏览器打开</span></div>');
  }

  function pageHtml() {
    var isWeb = curTab === 'web';
    var h = '<div class="tool-hero"><div><h2>常用工具</h2>' +
      '<p>' + (isWeb
        ? '常用的网页存成卡片，点一下就用系统默认浏览器打开；随时可以改名、换地址或删掉。'
        : '离线可用的运维与密码学小工具，点开卡片即用。桌面版额外支持 TCP / HTTPS 直连与完整证书链校验。') + '</p></div>' +
      (isWeb ? '' : '<div class="search tool-search">' + ico('search', 15) + '<input class="input" id="toolQ" placeholder="搜索工具，如 sm4、证书、base64"></div>') +
      '</div>' +
      '<div class="tool-tabs">' +
      '<button class="tool-tab' + (isWeb ? ' active' : '') + '" type="button" data-tab="web">' + ico('globe', 14) + '网站</button>' +
      '<button class="tool-tab' + (isWeb ? '' : ' active') + '" type="button" data-tab="tool">' + ico('grid', 14) + '工具</button>' +
      '</div>';
    h += isWeb ? webHtml() : toolGridHtml();
    return h;
  }

  function detailHtml(t) {
    var g = null;
    GROUPS.forEach(function (x) { if (x.k === t.g) g = x; });
    return '<div class="tool-bar">' +
      '<button class="btn sm tool-back" type="button" id="toolBack">← 返回全部工具</button>' +
      '<span class="tool-crumb">常用工具' + (g ? ' / ' + esc(g.n) : '') + ' / <b>' + esc(t.n) + '</b></span></div>' +
      '<div class="tool-hero tool-hero-detail"><div><h2>' + esc(t.n) +
      (t.tag ? '<em class="tool-tag">' + esc(t.tag) + '</em>' : '') + '</h2><p>' + esc(t.d) + '</p></div></div>';
  }

  function render(host) {
    if (host) hostEl = host;
    if (!hostEl) return;
    if (curKey) { renderDetail(hostEl, curKey); return; }
    hostEl.innerHTML = pageHtml();
    /* 标签切换 */
    Array.prototype.forEach.call(hostEl.querySelectorAll('.tool-tab'), function (b) {
      b.addEventListener('click', function () {
        var t = b.getAttribute('data-tab');
        if (t === curTab) return;
        curTab = t; curKey = ''; webEditor = null; webNote = null;
        render(hostEl);
      });
    });
    if (curTab === 'web') { bindWeb(hostEl); return; }
    var q = hostEl.querySelector('#toolQ');
    if (!q) return;
    var apply = function (key) {
      Array.prototype.forEach.call(hostEl.querySelectorAll('.tool-card'), function (card) {
        var t = byKey(card.getAttribute('data-tool'));
        var hit = !key || (t && ((t.n + t.d + t.k).toLowerCase().indexOf(key) >= 0));
        card.classList.toggle('hide', !hit);
      });
      Array.prototype.forEach.call(hostEl.querySelectorAll('.tool-group'), function (g) {
        var any = Array.prototype.some.call(g.querySelectorAll('.tool-card'), function (c) { return !c.classList.contains('hide'); });
        g.hidden = !any;
      });
    };
    if (lastQuery) { q.value = lastQuery; apply(lastQuery.toLowerCase()); }
    q.addEventListener('input', function () {
      lastQuery = q.value.trim();
      apply(lastQuery.toLowerCase());
    });
  }

  function openWeb(url) {
    var u = normalizeUrl(url);
    if (!u) { tip('网址为空', 'warn'); return; }
    if (!isNative()) {
      var w = window.open(u, '_blank', 'noopener');
      if (!w) tip('浏览器拦截了新窗口，请允许弹出窗口', 'warn');
      return;
    }
    api('/api/open-url', { url: u })
      .then(function () { tip('已用默认浏览器打开'); })
      .catch(function (e) { tip((e && e.message) || '打开失败', 'warn'); });
  }

  function bindWeb(host) {
    var add = host.querySelector('#wAdd');
    if (add) add.onclick = function () { webEditor = ''; render(host); focusEl(host, '#wName'); };
    var cancel = host.querySelector('#wCancel');
    if (cancel) cancel.onclick = function () { webEditor = null; render(host); };
    var save = host.querySelector('#wSave');
    if (save) {
      save.onclick = function () {
        var nameEl = host.querySelector('#wName'), urlEl = host.querySelector('#wUrl');
        var name = String(nameEl.value || '').trim();
        var url = normalizeUrl(urlEl.value);
        if (!url) { tip('网址格式不正确，只支持 http / https（如 https://oa.example.com）', 'warn'); urlEl.focus(); return; }
        var now = new Date().toISOString();
        if (webEditor) {
          var cur = webById(webEditor);
          if (cur) {
            cur.name = name || hostOf(url);
            cur.url = url;
            cur.updatedAt = now;
            tip('已保存：' + cur.name);
          }
        } else {
          var arr = webArr();
          arr.push({
            id: UI().uid ? UI().uid('wc') : 'wc' + Date.now().toString(36),
            name: name || hostOf(url), url: url, note: '',
            sort: (arr.length + 1) * 10, createdAt: now, updatedAt: now
          });
          tip('已添加网站卡片，卡片右侧可以「加备注」');
        }
        webEditor = null;
        UI().save && UI().save();
        render(host);
      };
      var urlEl0 = host.querySelector('#wUrl');
      if (urlEl0) urlEl0.onkeydown = function (e) { if (e.key === 'Enter') save.onclick(); };
      var nameEl0 = host.querySelector('#wName');
      if (nameEl0) nameEl0.onkeydown = function (e) { if (e.key === 'Enter') { var u = host.querySelector('#wUrl'); if (u) u.focus(); } };
    }

    /* ---------- 备注面板 ---------- */
    function saveNote(text) {
      var cur = webNote ? webById(webNote.id) : null;
      if (!cur) { webNote = null; render(host); return; }
      cur.note = String(text == null ? '' : text).trim();
      cur.updatedAt = new Date().toISOString();
      UI().save && UI().save();
      webNote.edit = false;
      tip(cur.note ? '备注已保存' : '备注已清空');
      render(host);
    }
    var wn = host.querySelector('#wnClose');
    if (wn) wn.onclick = function () { webNote = null; render(host); };
    wn = host.querySelector('#wnCopy');
    if (wn) wn.onclick = function () {
      var cur = webNote ? webById(webNote.id) : null;
      if (!cur || !cur.note) { tip('还没有备注内容', 'warn'); return; }
      copyText(cur.note);
    };
    wn = host.querySelector('#wnEdit');
    if (wn) wn.onclick = function () {
      var cur = webNote ? webById(webNote.id) : null;
      if (!cur) { webNote = null; render(host); return; }
      if (webNote.edit) {
        var t = host.querySelector('#wnText');
        saveNote(t ? t.value : cur.note);
        return;
      }
      webNote.edit = true; render(host); focusEl(host, '#wnText');
    };
    wn = host.querySelector('#wnSave');
    if (wn) wn.onclick = function () {
      var t = host.querySelector('#wnText');
      saveNote(t ? t.value : '');
    };
    wn = host.querySelector('#wnClear');
    if (wn) wn.onclick = function () {
      if (UI().confirm) {
        UI().confirm('清空这条备注？', '清空').then(function (ok) { if (ok) saveNote(''); });
        return;
      }
      saveNote('');
    };

    var grid = host.querySelector('#wGrid');
    if (grid) {
      var dragId = '', moved = false;
      function commitOrder() {
        var ids = Array.prototype.map.call(grid.querySelectorAll('.web-card'), function (c) { return c.getAttribute('data-web'); });
        var map = {};
        webArr().forEach(function (x) { map[x.id] = x; });
        ids.forEach(function (id, i) { if (map[id]) map[id].sort = (i + 1) * 10; });
        UI().save && UI().save();
        tip('顺序已保存');
      }
      grid.addEventListener('dragstart', function (e) {
        var card = e.target.closest ? e.target.closest('.web-card') : null;
        if (!card) return;
        dragId = card.getAttribute('data-web');
        moved = false;
        card.classList.add('dragging');
        try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', dragId); } catch (x) { }
      });
      grid.addEventListener('dragover', function (e) {
        if (!dragId) return;
        e.preventDefault();
        var over = e.target.closest ? e.target.closest('.web-card') : null;
        var drag = grid.querySelector('.web-card.dragging');
        if (!over || !drag || over === drag) return;
        var r = over.getBoundingClientRect();
        var after = (e.clientX - r.left) > r.width / 2;
        grid.insertBefore(drag, after ? over.nextSibling : over);
        moved = true;
      });
      grid.addEventListener('drop', function (e) { if (dragId) e.preventDefault(); });
      grid.addEventListener('dragend', function () {
        var d = grid.querySelector('.web-card.dragging');
        if (d) d.classList.remove('dragging');
        if (dragId && moved) commitOrder();
        dragId = '';
        setTimeout(function () { moved = false; }, 80);
      });
      grid.addEventListener('click', async function (e) {
        if (moved) { moved = false; return; }
        var act = e.target.closest ? e.target.closest('[data-web-act]') : null;
        var card = e.target.closest ? e.target.closest('[data-web]') : null;
        if (!card) return;
        var id = card.getAttribute('data-web');
        var item = webById(id);
        if (!item) return;
        if (act) {
          e.stopPropagation();
          var what = act.getAttribute('data-web-act');
          if (what === 'note') {
            webEditor = null;
            webNote = { id: id, edit: !item.note };
            render(host);
            if (webNote.edit) focusEl(host, '#wnText');
            return;
          }
          if (what === 'edit') {
            webNote = null;
            webEditor = id; render(host); focusEl(host, '#wName');
          } else {
            if (UI().confirm) {
              var ok = await UI().confirm('删除网站卡片「' + item.name + '」？只删这张卡片，不影响浏览器收藏夹。', '删除');
              if (!ok) return;
            }
            var arr = webArr();
            for (var i = 0; i < arr.length; i++) { if (arr[i].id === id) { arr.splice(i, 1); break; } }
            if (webNote && webNote.id === id) webNote = null;
            UI().save && UI().save();
            tip('已删除：' + item.name);
            render(host);
          }
          return;
        }
        openWeb(item.url);
      });
    }
    var q = host.querySelector('#wQ');
    if (q) {
      q.addEventListener('input', function () {
        var key = q.value.trim().toLowerCase();
        var box = host.querySelector('#wGrid');
        if (!box) return;
        Array.prototype.forEach.call(box.querySelectorAll('.web-card'), function (c) {
          var item = webById(c.getAttribute('data-web'));
          var hit = !key || (item && ((item.name + ' ' + item.url).toLowerCase().indexOf(key) >= 0));
          c.classList.toggle('hide', !hit);
        });
      });
    }
  }

  function focusEl(host, sel) {
    setTimeout(function () { try { var el = host.querySelector(sel); if (el) el.focus(); } catch (e) { } }, 80);
  }

  function renderDetail(host, key) {
    var t = byKey(key);
    if (!t) { curKey = ''; render(host); return; }
    host.innerHTML = detailHtml(t) + '<div class="card tool-panel"><div class="card-body" id="toolPanel">' + t.body() + '</div></div>';
    var panel = host.querySelector('#toolPanel');
    var back = host.querySelector('#toolBack');
    if (back) back.onclick = function () { curKey = ''; render(host); };
    if (t.ready) { try { t.ready(panel); } catch (e) { tip('工具初始化失败：' + e.message, 'error'); } }
    /* 通用分段控件 */
    Array.prototype.forEach.call(panel.querySelectorAll('.seg'), function (segEl) {
      segEl.addEventListener('click', function (e) {
        var b = e.target.closest('button');
        if (!b || !segEl.contains(b)) return;
        Array.prototype.forEach.call(segEl.querySelectorAll('button'), function (x) { x.classList.remove('active'); });
        b.classList.add('active');
      });
    });
    var sc = document.getElementById('scroll');
    if (sc) sc.scrollTop = 0;
    var q = panel.querySelector('textarea,input');
    if (q) setTimeout(function () { try { q.focus(); } catch (e) { } }, 80);
  }

  function byKey(k) {
    for (var i = 0; i < TOOLS.length; i++) if (TOOLS[i].k === k) return TOOLS[i];
    return null;
  }

  function open(key) {
    if (!byKey(key)) return;
    curTab = 'tool';
    curKey = key;
    render(hostEl || document.getElementById('page-tools'));
  }

  function reset() { curKey = ''; curTab = 'web'; webEditor = null; webNote = null; }

  /* ================= 全局事件 ================= */
  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { tip('已复制'); }, function () { fallbackCopy(text); });
    } else fallbackCopy(text);
  }
  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); tip('已复制'); } catch (e) { tip('复制失败，请手动选择', 'warn'); }
    document.body.removeChild(ta);
  }

  document.addEventListener('click', function (e) {
    var el = e.target.closest ? e.target.closest('[data-tool]') : null;
    if (el) { open(el.getAttribute('data-tool')); return; }
    var cp = e.target.closest ? e.target.closest('[data-copy]') : null;
    if (cp) {
      var src = document.getElementById(cp.getAttribute('data-copy'));
      if (src) copyText(src.textContent || '');
      e.preventDefault();
    }
  });

  return { render: render, open: open, reset: reset, list: TOOLS };
})();

