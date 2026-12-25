/* ============================================================
 * WorkLedger · 应用层
 * ============================================================ */
(function () {
  'use strict';

  /* ---------------- 工具 ---------------- */
  var D = function () { return Store.data; };
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pad(n) { return String(n).padStart(2, '0'); }
  function fmtDate(iso) { return iso ? String(iso).slice(0, 10) : '—'; }
  function weekName(iso) {
    if (!iso) return '';
    var d = new Date(String(iso).slice(0, 10) + 'T00:00:00');
    return ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()];
  }
  function fmtDateTime(iso) {
    if (!iso) return '—';
    var d = new Date(iso);
    if (isNaN(d)) return String(iso).slice(0, 16).replace('T', ' ');
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function diffDays(a, b) {
    if (!a || !b) return null;
    var d1 = new Date(String(a).slice(0, 10) + 'T00:00:00');
    var d2 = new Date(String(b).slice(0, 10) + 'T00:00:00');
    return Math.round((d2 - d1) / 86400000);
  }
  function today() { return Store.todayISO(); }
  function daysAgoText(iso) {
    if (!iso) return '';
    var d = new Date(iso); if (isNaN(d)) return '';
    var mins = Math.floor((Date.now() - d.getTime()) / 60000);
    if (mins < 1) return '刚刚';
    if (mins < 60) return mins + ' 分钟前';
    if (mins < 1440) return Math.floor(mins / 60) + ' 小时前';
    if (mins < 43200) return Math.floor(mins / 1440) + ' 天前';
    return fmtDate(iso);
  }
  function byId(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return null; }
  function projectOf(r) { return byId(D().projects, r.projectId); }

  /* ---------------- 常量 ---------------- */
  var REQ_ST = {
    recorded: { l: '已记录', c: 'gray', i: 0 },
    assessed: { l: '已评估', c: 'blue', i: 1 },
    running: { l: '进行中', c: 'purple', i: 2 },
    completed: { l: '已完成', c: 'amber', i: 3 },
    delivered: { l: '已交付', c: 'green', i: 4 }
  };
  var PRIORITY = {
    urgent: { l: '紧急', c: 'red' },
    high: { l: '高', c: 'amber' },
    medium: { l: '中', c: 'blue' },
    low: { l: '低', c: 'gray' }
  };
  var P_STATUS = {
    planning: { l: '规划中', c: 'gray' },
    active: { l: '进行中', c: 'blue' },
    paused: { l: '已暂停', c: 'amber' },
    done: { l: '已完成', c: 'green' }
  };
  var ISSUE_TYPE = {
    bug: { l: '功能BUG', c: 'red', i: 'alert' },
    scan: { l: '扫描漏洞', c: 'amber', i: 'search' },
    other: { l: '其他问题', c: 'gray', i: 'file' }
  };
  var ISSUE_ST = {
    recorded: { l: '已记录', c: 'gray', i: 0 },
    reopened: { l: '重复打开', c: 'amber', i: 1 },
    handled: { l: '已处理', c: 'blue', i: 2 },
    closed: { l: '已关闭', c: 'green', i: 3 }
  };
  var SOURCE = {
    email: { l: '邮件', i: 'mail' },
    wechat: { l: '微信', i: 'chat' },
    verbal: { l: '口头', i: 'mic' },
    meeting: { l: '会议', i: 'users' }
  };
  var STEP_LABELS = ['已记录', '已评估', '进行中', '已完成', '已交付'];

  /* ---------------- 图标 ---------------- */
  var ICONS = {
    home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5.5 9.8V21h13V9.8"/><path d="M9.5 21v-6h5v6"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="3.5" cy="6" r="1.2"/><circle cx="3.5" cy="12" r="1.2"/><circle cx="3.5" cy="18" r="1.2"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    download: '<path d="M12 3v12"/><path d="m7 11 5 5 5-5"/><path d="M4 21h16"/>',
    settings: '<circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1A2 2 0 1 1 4.1 17l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.6-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1A2 2 0 1 1 7 4.1l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1A2 2 0 1 1 19.9 7l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    trash: '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v5M14 11v5"/>',
    check: '<path d="m4 12.5 5 5L20 6"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3.5 6.5 8.5 6 8.5-6"/>',
    chat: '<path d="M21 12c0 4.4-4 8-9 8a10 10 0 0 1-3.4-.6L4 21l1.2-3.6A7.6 7.6 0 0 1 3 12c0-4.4 4-8 9-8s9 3.6 9 8z"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0"/><path d="M12 18v3"/>',
    users: '<circle cx="9" cy="8" r="3.2"/><path d="M2.5 20c0-3.3 2.9-5.5 6.5-5.5s6.5 2.2 6.5 5.5"/><path d="M17 5.5a3 3 0 0 1 0 5.6"/><path d="M18 14.5c2.2.5 3.8 2.3 3.8 5"/>',
    down: '<path d="M6 9l6 6 6-6"/>',
    up: '<path d="M12 19V5"/><path d="m6 11 6-6 6 6"/>',
    top: '<path d="M5 4h14"/><path d="M12 20V8"/><path d="m7 12 5-5 5 5"/>',
    sortmove: '<path d="M12 3v18"/><path d="m8 7 4-4 4 4"/><path d="m8 17 4 4 4-4"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    alert: '<path d="M12 3 2.5 20h19z"/><path d="M12 9v5"/><path d="M12 17.5h.01"/>',
    file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>',
    package: '<path d="M21 8.5 12 3 3 8.5v7L12 21l9-5.5z"/><path d="M3 8.5 12 14l9-5.5"/><path d="M12 14v7"/>',
    refresh: '<path d="M20 11a8 8 0 1 0-2.3 6.3"/><path d="M20 4v7h-7"/>',
    pen: '<path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3z"/><path d="M13.5 6.5 17.5 10.5"/>',
    timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 1.5"/><path d="M9 2h6"/>',
    more: '<circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9" r="1.6"/><path d="m4 17 5-5 4 4 3-3 4 4"/>',
    eye: '<path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z"/><circle cx="12" cy="12" r="2.6"/>',
    play: '<path d="M8 5v14l11-7z"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3.2 9h17.6M3.2 15h17.6"/><path d="M12 3c2.6 2.4 4 5.6 4 9s-1.4 6.6-4 9c-2.6-2.4-4-5.6-4-9s1.4-6.6 4-9z"/>',
    lock: '<rect x="4.5" y="10.5" width="15" height="10.5" rx="2.4"/><path d="M8 10.5V7.8a4 4 0 0 1 8 0v2.7"/><path d="M12 15v2.5"/>',
    shield: '<path d="M12 3l7.5 3v5.6c0 4.6-3.1 7.9-7.5 9.4-4.4-1.5-7.5-4.8-7.5-9.4V6z"/><path d="m8.8 12 2.3 2.3 4.1-4.4"/>',
    key: '<circle cx="8" cy="10" r="4.2"/><path d="m11 13 8.5 8.5"/><path d="m16 18 2-2"/><path d="m18.5 20.5 2-2"/>',
    hash: '<path d="M5 9h14M4 15h14M10 3 8 21M16 3l-2 18"/>',
    code: '<path d="m9 8-4 4 4 4"/><path d="m15 8 4 4-4 4"/>',
    swap: '<path d="M4 8h13l-3.5-3.5"/><path d="M20 16H7l3.5 3.5"/>'
  };
  function icon(name, size) {
    return '<svg viewBox="0 0 24 24" width="' + (size || 18) + '" height="' + (size || 18) + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + (ICONS[name] || '') + '</svg>';
  }

  /* ---------------- 通用组件 ---------------- */
  function stBadge(r) {
    if (r && r.kind === 'maintenance') return '<span class="badge green">全年进行中</span>';
    var m = REQ_ST[r.status] || REQ_ST.recorded;
    return '<span class="badge ' + m.c + '">' + m.l + '</span>';
  }
  function prioBadge(p) {
    var m = PRIORITY[p] || PRIORITY.medium;
    return '<span class="badge ' + m.c + '"><span class="dot" style="background:currentColor"></span>' + m.l + '</span>';
  }
  function pStatusBadge(s) {
    var m = P_STATUS[s] || P_STATUS.active;
    return '<span class="badge ' + m.c + '">' + m.l + '</span>';
  }
  function sourceChip(s) {
    var m = SOURCE[s] || SOURCE.email;
    return '<span class="badge gray" style="gap:4px">' + icon(m.i, 12) + m.l + '</span>';
  }
  function emptyBox(title, sub) {
    return '<div class="empty"><div class="big">' + esc(title) + '</div>' + (sub ? '<div>' + esc(sub) + '</div>' : '') + '</div>';
  }
  /* ---------------- Element Plus 风格日期选择器 ---------------- */
  var DP = {
    pop: null, open: false, kind: 'date', target: null, root: null,
    y: 0, m: 1, mode: 'day', yearStart: 2020,
    value: '', rangeStart: '', rangeEnd: '', hover: '',
    origStart: '', origEnd: ''
  };
  function dpParseDate(v) {
    var m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(v || '').trim());
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3];
    if (mo < 1 || mo > 12 || d < 1 || d > dpMonthDays(y, mo)) return null;
    return { y: y, m: mo, d: d };
  }
  function dpParseMonth(v) {
    var m = /^(\d{4})-(\d{1,2})$/.exec(String(v || '').trim());
    if (!m) return null;
    var y = +m[1], mo = +m[2];
    if (mo < 1 || mo > 12) return null;
    return { y: y, m: mo };
  }
  function dpDateStr(y, m, d) { return y + '-' + pad(m) + '-' + pad(d); }
  function dpMonthDays(y, m) { return new Date(y, m, 0).getDate(); }
  function dpFirstWeekday(y, m) { return (new Date(y, m - 1, 1).getDay() + 6) % 7; }
  function dpShiftMonth(y, m, delta) {
    var n = y * 12 + (m - 1) + delta;
    return { y: Math.floor(n / 12), m: n % 12 + 1 };
  }
  function dpTodayParts() {
    var p = dpParseDate(today());
    if (p) return p;
    var d = new Date();
    return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() };
  }
  function dpEnsurePop() {
    if (DP.pop) return;
    var el = document.createElement('div');
    el.className = 'dp-pop';
    el.id = 'dpPop';
    el.hidden = true;
    el.addEventListener('mousedown', function (e) { e.preventDefault(); });
    el.addEventListener('click', dpPopClick);
    el.addEventListener('mouseover', dpPopHover);
    document.body.appendChild(el);
    DP.pop = el;
    document.addEventListener('mousedown', function (e) {
      if (!DP.open) return;
      if (DP.pop && DP.pop.contains(e.target)) return;
      var inpTarget = e.target.closest ? e.target.closest('input[data-picker="date"],input[data-picker="month"]') : null;
      var drTarget = e.target.closest ? e.target.closest('[data-picker-range]') : null;
      if (DP.kind === 'daterange' && drTarget && drTarget === DP.root) return;
      if (DP.kind !== 'daterange' && inpTarget && inpTarget === DP.target) return;
      if (DP.kind === 'daterange' && DP.rangeStart && DP.rangeEnd) dpCommit();
      else dpClose(true);
    });
    window.addEventListener('resize', function () { if (DP.open) dpPosition(); });
    document.addEventListener('scroll', function () { if (DP.open) dpPosition(); }, true);
  }
  function dpOpen(target, kind) {
    if (!target) return;
    dpEnsurePop();
    if (DP.open && DP.target === target && DP.kind === kind) { dpPosition(); return; }
    DP.open = true;
    DP.kind = kind;
    DP.target = target;
    DP.root = kind === 'daterange' ? target : null;
    DP.mode = kind === 'month' ? 'month' : 'day';
    DP.hover = '';
    if (kind === 'daterange') {
      var a = $('[data-dr="start"]', target), b = $('[data-dr="end"]', target);
      DP.origStart = a ? a.value : '';
      DP.origEnd = b ? b.value : '';
      var sp = dpParseDate(DP.origStart), ep = dpParseDate(DP.origEnd);
      DP.rangeStart = sp ? DP.origStart : '';
      DP.rangeEnd = ep ? DP.origEnd : '';
      var base = sp || dpTodayParts();
      DP.y = base.y; DP.m = base.m;
    } else {
      DP.value = String(target.value || '').trim();
      if (kind === 'month') {
        var mp = dpParseMonth(DP.value) || dpTodayParts();
        DP.y = mp.y; DP.m = mp.m;
      } else {
        var p = dpParseDate(DP.value) || dpTodayParts();
        DP.y = p.y; DP.m = p.m;
      }
    }
    DP.yearStart = Math.floor(DP.y / 10) * 10;
    dpRender();
  }
  function dpClose(restore) {
    if (!DP.open) return;
    if (restore && DP.kind === 'daterange') {
      var a = $('[data-dr="start"]', DP.root), b = $('[data-dr="end"]', DP.root);
      if (a) a.value = DP.origStart || '';
      if (b) b.value = DP.origEnd || '';
    }
    if (DP.pop) DP.pop.hidden = true;
    DP.open = false;
    DP.target = null;
    DP.root = null;
  }
  function dpCommit() {
    if (DP.kind === 'daterange') {
      if (!DP.rangeStart || !DP.rangeEnd) { toast('请选择完整的日期范围', 'warn'); return; }
      var root = DP.root;
      var a = $('[data-dr="start"]', root), b = $('[data-dr="end"]', root);
      if (a) a.value = DP.rangeStart;
      if (b) b.value = DP.rangeEnd;
      dpClose(false);
      if (root) root.dispatchEvent(new CustomEvent('pm-range-change', { bubbles: true, detail: { from: DP.rangeStart, to: DP.rangeEnd } }));
      return;
    }
    var val = DP.value;
    if (DP.kind === 'month') {
      if (!/^\d{4}-\d{2}$/.test(val)) return;
    } else if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) {
      return;
    }
    var inp = DP.target;
    if (!inp) return;
    inp.value = val;
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    inp.dispatchEvent(new Event('change', { bubbles: true }));
    dpClose(false);
  }
  function dpSetMonthView(y, m) {
    DP.y = y; DP.m = m;
    DP.yearStart = Math.floor(y / 10) * 10;
  }
  function dpRender() {
    if (!DP.pop) return;
    var body = '';
    if (DP.mode === 'year') body = dpYearPanel();
    else if (DP.mode === 'month') body = dpMonthPanel();
    else body = dpDayPanels();
    DP.pop.className = 'dp-pop' + (DP.kind === 'daterange' ? ' range' : '') +
      (DP.kind === 'daterange' && DP.mode !== 'day' ? ' range-drill' : '');
    DP.pop.innerHTML = body + dpFooter();
    DP.pop.hidden = false;
    dpPosition();
  }
  function dpPosition() {
    if (!DP.open || !DP.pop) return;
    var anchor = DP.kind === 'daterange' ? DP.root : DP.target;
    if (!anchor) return;
    var r = anchor.getBoundingClientRect();
    DP.pop.style.visibility = 'hidden';
    DP.pop.hidden = false;
    var w = DP.pop.offsetWidth, h = DP.pop.offsetHeight;
    var left = Math.min(Math.max(8, r.left), Math.max(8, window.innerWidth - w - 8));
    var top = r.bottom + 6;
    if (top + h > window.innerHeight - 8) top = Math.max(8, r.top - h - 6);
    DP.pop.style.left = left + 'px';
    DP.pop.style.top = top + 'px';
    DP.pop.style.visibility = '';
  }
  function dpHead(title) {
    var prevY = '<button type="button" class="dp-nav" data-nav="prev-year" title="上一年">«</button>';
    var prevM = '<button type="button" class="dp-nav" data-nav="prev-month" title="上个月">‹</button>';
    var nextM = '<button type="button" class="dp-nav" data-nav="next-month" title="下个月">›</button>';
    var nextY = '<button type="button" class="dp-nav" data-nav="next-year" title="下一年">»</button>';
    if (DP.mode === 'year') return '<div class="dp-head">' + prevY + '<div class="dp-title" data-title="1">' + title + '</div>' + nextY + '</div>';
    if (DP.mode === 'month') return '<div class="dp-head">' + prevY + '<div class="dp-title" data-title="1">' + title + '</div>' + nextY + '</div>';
    if (DP.kind === 'daterange') return '<div class="dp-head">' + prevY + prevM + '<div class="dp-title" data-title="1">' + title + '</div>' + nextM + nextY + '</div>';
    return '<div class="dp-head">' + prevY + prevM + '<div class="dp-title" data-title="1">' + title + '</div>' + nextM + nextY + '</div>';
  }
  function dpWeekRow() {
    return '<div class="dp-week"><span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span>六</span><span>日</span></div>';
  }
  function dpCellClass(ds, cy, cm) {
    var cls = 'dp-cell';
    if (DP.kind !== 'daterange') {
      if (cy !== DP.y || cm !== DP.m) cls += ' muted';
    } else {
      var left = dpShiftMonth(DP.y, DP.m, 0), right = dpShiftMonth(DP.y, DP.m, 1);
      var inView = (cy === left.y && cm === left.m) || (cy === right.y && cm === right.m);
      if (!inView) cls += ' muted';
    }
    if (ds === today()) cls += ' today';
    if (DP.kind === 'daterange') {
      var a = DP.rangeStart, b = DP.rangeEnd || DP.hover;
      if (a && b && b < a) { var t = a; a = b; b = t; }
      if (a && ds >= a && ds <= b) cls += ' in-range';
      if (a && ds === a) cls += ' range-start';
      if (b && ds === b) cls += ' range-end';
    } else if (ds === DP.value) cls += ' selected';
    return cls;
  }
  function dpGrid(y, m) {
    var out = '';
    var first = dpFirstWeekday(y, m), days = dpMonthDays(y, m);
    var prev = dpShiftMonth(y, m, -1), prevDays = dpMonthDays(prev.y, prev.m);
    for (var i = 0; i < 42; i++) {
      var cy = y, cm = m, cd = i - first + 1;
      if (cd < 1) { cy = prev.y; cm = prev.m; cd = prevDays + cd; }
      else if (cd > days) { var nx = dpShiftMonth(y, m, 1); cy = nx.y; cm = nx.m; cd = cd - days; }
      var ds = dpDateStr(cy, cm, cd);
      out += '<div class="' + dpCellClass(ds, cy, cm) + '" data-date="' + ds + '">' + cd + '</div>';
    }
    return dpWeekRow() + '<div class="dp-grid">' + out + '</div>';
  }
  function dpDayPanels() {
    var title, panels;
    if (DP.kind === 'daterange') {
      var right = dpShiftMonth(DP.y, DP.m, 1);
      title = DP.y + '年' + DP.m + '月 - ' + right.y + '年' + right.m + '月';
      panels = '<div class="dp-panels"><div class="dp-cal">' + dpGrid(DP.y, DP.m) + '</div><div class="dp-cal">' + dpGrid(right.y, right.m) + '</div></div>';
    } else {
      title = DP.y + '年' + DP.m + '月';
      panels = '<div class="dp-panels single"><div class="dp-cal">' + dpGrid(DP.y, DP.m) + '</div></div>';
    }
    return dpHead(title) + panels;
  }
  function dpMonthPanel() {
    var out = '';
    for (var m = 1; m <= 12; m++) {
      var sel = DP.kind === 'month' ? DP.value === DP.y + '-' + pad(m) : (m === DP.m);
      out += '<div class="dp-month-cell' + (sel ? ' selected' : '') + '" data-month="' + m + '">' + m + '月</div>';
    }
    return dpHead(DP.y + '年') + '<div class="dp-month-grid">' + out + '</div>';
  }
  function dpYearPanel() {
    var out = '';
    for (var i = 0; i < 10; i++) {
      var y = DP.yearStart + i;
      out += '<div class="dp-year-cell' + (y === DP.y ? ' selected' : '') + '" data-year="' + y + '">' + y + '</div>';
    }
    return dpHead(DP.yearStart + '年 - ' + (DP.yearStart + 9) + '年') + '<div class="dp-year-grid">' + out + '</div>';
  }
  function dpFooter() {
    if (DP.kind === 'daterange') {
      return '<div class="dp-foot"><button type="button" class="dp-text" data-dp="clear">清空</button><button type="button" class="dp-ok" data-dp="ok">确定</button></div>';
    }
    if (DP.kind === 'month') {
      return '<div class="dp-foot"><button type="button" class="dp-text" data-dp="this-month">本月</button><button type="button" class="dp-ok" data-dp="ok">确定</button></div>';
    }
    return '<div class="dp-foot"><button type="button" class="dp-text" data-dp="today">今天</button><button type="button" class="dp-ok" data-dp="ok">确定</button></div>';
  }
  function dpPopClick(e) {
    var nav = e.target.closest('[data-nav]');
    if (nav) {
      var dir = nav.getAttribute('data-nav');
      if (DP.mode === 'year') {
        DP.yearStart += dir === 'prev-year' ? -10 : 10;
      } else if (DP.mode === 'month') {
        DP.y += dir === 'prev-year' ? -1 : 1;
      } else {
        if (dir === 'prev-month') { var p = dpShiftMonth(DP.y, DP.m, -1); DP.y = p.y; DP.m = p.m; }
        else if (dir === 'next-month') { var n = dpShiftMonth(DP.y, DP.m, 1); DP.y = n.y; DP.m = n.m; }
        else if (dir === 'prev-year') { DP.y--; }
        else if (dir === 'next-year') { DP.y++; }
        DP.yearStart = Math.floor(DP.y / 10) * 10;
      }
      dpRender();
      return;
    }
    var title = e.target.closest('[data-title]');
    if (title) {
      if (DP.mode === 'day') DP.mode = 'month';
      else if (DP.mode === 'month') DP.mode = 'year';
      dpRender();
      return;
    }
    var cell = e.target.closest('[data-date]');
    if (cell) {
      var ds = cell.getAttribute('data-date');
      if (DP.kind === 'daterange') {
        if (!DP.rangeStart || DP.rangeEnd) {
          DP.rangeStart = ds;
          DP.rangeEnd = '';
          DP.hover = '';
        } else if (ds < DP.rangeStart) {
          DP.rangeEnd = DP.rangeStart;
          DP.rangeStart = ds;
        } else {
          DP.rangeEnd = ds;
        }
        var a = $('[data-dr="start"]', DP.root), b = $('[data-dr="end"]', DP.root);
        if (a) a.value = DP.rangeStart;
        if (b) b.value = DP.rangeEnd || '';
        dpRender();
      } else {
        DP.value = ds;
        dpCommit();
      }
      return;
    }
    var mon = e.target.closest('[data-month]');
    if (mon) {
      DP.m = +mon.getAttribute('data-month');
      if (DP.kind === 'month') {
        DP.value = DP.y + '-' + pad(DP.m);
        dpCommit();
      } else {
        DP.mode = 'day';
        dpRender();
      }
      return;
    }
    var yr = e.target.closest('[data-year]');
    if (yr) {
      DP.y = +yr.getAttribute('data-year');
      DP.yearStart = Math.floor(DP.y / 10) * 10;
      DP.mode = 'month';
      dpRender();
      return;
    }
    var act = e.target.closest('[data-dp]');
    if (!act) return;
    var a2 = act.getAttribute('data-dp');
    if (a2 === 'ok') { dpCommit(); return; }
    if (a2 === 'clear') {
      var rootC = DP.root;
      var a3 = $('[data-dr="start"]', rootC), b3 = $('[data-dr="end"]', rootC);
      if (a3) a3.value = '';
      if (b3) b3.value = '';
      dpClose(false);
      if (rootC) rootC.dispatchEvent(new CustomEvent('pm-range-change', { bubbles: true, detail: { from: '', to: '' } }));
      return;
    }
    var tp = dpTodayParts();
    if (a2 === 'today') { DP.value = dpDateStr(tp.y, tp.m, tp.d); dpCommit(); return; }
    if (a2 === 'this-month') { DP.y = tp.y; DP.m = tp.m; DP.value = tp.y + '-' + pad(tp.m); dpCommit(); return; }
  }
  function dpPopHover(e) {
    if (DP.kind !== 'daterange' || !DP.rangeStart || DP.rangeEnd) return;
    var cell = e.target.closest('[data-date]');
    if (!cell) return;
    var ds = cell.getAttribute('data-date');
    if (ds === DP.hover) return;
    DP.hover = ds;
    var cells = DP.pop.querySelectorAll('[data-date]');
    var a = DP.rangeStart, b = DP.hover;
    if (b < a) { var t = a; a = b; b = t; }
    Array.prototype.forEach.call(cells, function (c) {
      var d = c.getAttribute('data-date');
      c.classList.remove('in-range', 'range-start', 'range-end');
      if (d >= a && d <= b) c.classList.add('in-range');
      if (d === a) c.classList.add('range-start');
      if (d === b) c.classList.add('range-end');
    });
  }

  /* ---------------- Element Plus 风格时间选择器（时 / 分，无秒） ---------------- */
  var TP = { pop: null, open: false, target: null, h: 9, m: 0, orig: '' };
  function tpParse(v) {
    var x = /^(\d{1,2}):(\d{2})$/.exec(String(v || '').trim());
    if (!x) return null;
    var h = +x[1], m = +x[2];
    if (h < 0 || h > 23 || m < 0 || m > 59) return null;
    return { h: h, m: m };
  }
  function tpClock(m) {
    m = Math.max(0, Math.min(1439, Math.round(m)));
    return pad(Math.floor(m / 60)) + ':' + pad(m % 60);
  }
  function tpEnsurePop() {
    if (TP.pop) return;
    var el = document.createElement('div');
    el.className = 'tp-pop';
    el.id = 'tpPop';
    el.hidden = true;
    el.addEventListener('mousedown', function (e) { e.preventDefault(); });
    el.addEventListener('click', tpPopClick);
    document.body.appendChild(el);
    TP.pop = el;
    document.addEventListener('mousedown', function (e) {
      if (!TP.open) return;
      if (TP.pop && TP.pop.contains(e.target)) return;
      if (TP.target && (e.target === TP.target || TP.target.contains(e.target))) return;
      tpClose(false);
    });
    window.addEventListener('resize', function () { if (TP.open) tpPosition(); });
    document.addEventListener('scroll', function () { if (TP.open) tpPosition(); }, true);
  }
  function tpOpen(target) {
    if (!target) return;
    tpEnsurePop();
    if (TP.open && TP.target === target) { tpPosition(); return; }
    TP.open = true;
    TP.target = target;
    TP.orig = target.value;
    var p = tpParse(target.value) || tpParse(Store.workTime().amStart) || { h: 9, m: 0 };
    TP.h = p.h; TP.m = p.m;
    tpRender();
  }
  function tpRender() {
    var hours = '', mins = '';
    for (var h = 0; h < 24; h++) {
      hours += '<div class="tp-item' + (h === TP.h ? ' active' : '') + '" data-tp="h" data-v="' + h + '">' + pad(h) + '</div>';
    }
    for (var m = 0; m < 60; m++) {
      mins += '<div class="tp-item' + (m === TP.m ? ' active' : '') + '" data-tp="m" data-v="' + m + '">' + pad(m) + '</div>';
    }
    TP.pop.innerHTML = '<div class="tp-cols">' +
      '<div class="tp-col"><div class="tp-list" data-tp-list="h">' + hours + '</div></div>' +
      '<div class="tp-col"><div class="tp-list" data-tp-list="m">' + mins + '</div></div>' +
      '</div><div class="tp-foot"><button type="button" class="tp-btn" data-tp-act="cancel">取消</button><button type="button" class="tp-ok" data-tp-act="ok">确定</button></div>';
    TP.pop.hidden = false;
    tpPosition();
    requestAnimationFrame(tpCenter);
  }
  function tpCenter() {
    if (!TP.pop) return;
    ['h', 'm'].forEach(function (k) {
      var list = TP.pop.querySelector('[data-tp-list="' + k + '"]');
      var item = list ? list.querySelector('.tp-item.active') : null;
      if (!list || !item) return;
      list.scrollTop = Math.max(0, item.offsetTop - list.clientHeight / 2 + item.offsetHeight / 2);
    });
  }
  function tpSet(kind, val) {
    if (!TP.pop) return;
    if (kind === 'h') TP.h = val; else TP.m = val;
    var items = TP.pop.querySelectorAll('[data-tp="' + kind + '"]');
    Array.prototype.forEach.call(items, function (x) {
      x.classList.toggle('active', +x.getAttribute('data-v') === val);
    });
  }
  function tpPopClick(e) {
    var act = e.target.closest ? e.target.closest('[data-tp-act]') : null;
    if (act) {
      if (act.getAttribute('data-tp-act') === 'ok') tpCommit();
      else tpClose(false);
      return;
    }
    var item = e.target.closest ? e.target.closest('[data-tp]') : null;
    if (!item) return;
    tpSet(item.getAttribute('data-tp'), +item.getAttribute('data-v'));
  }
  function tpCommit() {
    if (!TP.target) return;
    var inp = TP.target;
    inp.value = pad(TP.h) + ':' + pad(TP.m);
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    inp.dispatchEvent(new Event('change', { bubbles: true }));
    tpClose(false);
  }
  function tpClose(restore) {
    if (restore && TP.target) TP.target.value = TP.orig;
    TP.open = false;
    TP.target = null;
    if (TP.pop) TP.pop.hidden = true;
  }
  function tpPosition() {
    if (!TP.pop || !TP.target) return;
    var r = TP.target.getBoundingClientRect();
    var w = TP.pop.offsetWidth || 208, h = TP.pop.offsetHeight || 286;
    var left = Math.min(Math.max(8, r.left), window.innerWidth - w - 8);
    var top = r.bottom + 6;
    if (top + h > window.innerHeight - 8) top = Math.max(8, r.top - h - 6);
    TP.pop.style.left = Math.round(left) + 'px';
    TP.pop.style.top = Math.round(top) + 'px';
  }

  function destroyPickers(root) {
    dpClose(true);
    tpClose(false);
    if (!root) return;
    $$('input[data-picker]', root).forEach(function (inp) {
      if (inp._flatpickr) { try { inp._flatpickr.destroy(); } catch (e) { } }
    });
  }
  function remainHtml(r) {
    if (isMaintenanceReq(r)) return '<span class="badge blue">全年维护</span>';
    if (!r.estimate || !r.estimate.endDate) return '<span style="color:var(--muted)">—</span>';
    var d = diffDays(today(), r.estimate.endDate);
    if (r.status === 'delivered') return '<span class="badge green">已交付</span>';
    if (r.status === 'completed') return '<span class="badge amber">待交付</span>';
    if (d < 0) return '<span style="color:var(--red);font-weight:600">逾期 ' + (-d) + ' 天</span>';
    if (d === 0) return '<span style="color:var(--amber);font-weight:600">今天到期</span>';
    return '<span style="color:' + (d <= 7 ? 'var(--amber)' : 'var(--text-2)') + '">' + d + ' 天</span>';
  }

  function projProgress(p) {
    var rs = D().requirements.filter(function (r) { return r.projectId === p.id && !isMaintenanceReq(r); });
    if (!rs.length) return 0;
    return Math.round(rs.filter(function (r) { return r.status === 'delivered'; }).length / rs.length * 100);
  }
  function projProgressClass(p) {
    return projProgress(p) >= 100 ? 'done' : '';
  }

  /* ---------------- 全局 UI 状态 ---------------- */
  var PAGES = {
    home: { t: '工作台', d: '正在做什么与需求推进情况' },
    projects: { t: '项目管理', d: '维护项目基础信息与需求交付进度' },
    reqs: { t: '需求管理', d: '需求全生命周期记录、流转与追溯' },
    issues: { t: '项目问题', d: '客户反馈与现场问题追踪、处理和经验沉淀' },
    releases: { t: '版本发布', d: '按项目记录发布版本，维护本地发布包与替换日志' },
    notes: { t: '个人笔记', d: '按目录整理 Markdown 笔记，本地保存' },
    daily: { t: '每日日报', d: '按天记录做了什么与投入工时，自动汇总实际工时' },
    calendar: { t: '日期看板', d: '按月 / 按周查看计划排班与实际投入，支持复制日报与周报' },
    stats: { t: '统计分析', d: '按月 / 按年查看完成情况、工作量投入与实际工时' },
    export: { t: '数据导出', d: '按条件导出需求清单、工时日报、工作量统计与部门例会周报' },
    tools: { t: '常用工具', d: '常用网站卡片（点开即用默认浏览器访问）与离线运维、密码学小工具' },
    settings: { t: '设置', d: '数据存储位置与运行环境' }
  };
  var ui = {
    page: 'home',
    req: { q: '', project: '', status: '', priority: '', source: '' },
    issue: { q: '', project: '', type: '', status: '' },
    release: { q: '', project: '', publisher: '', order: 'date_desc', fileDetail: null },
    proj: { q: '', status: '' },
    stats: { mode: 'month', period: (function () { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1); })(), scope: 'project' },
    exp: { type: 'req', project: '', status: '', dateField: 'proposeDate', from: '', to: '', q: '', year: String(new Date().getFullYear()), workRangeSet: false, wkWeek: '' },
    daily: { date: today(), person: '', reqId: '', reqChosen: false, showAll: false, nextStart: '', nextStartDate: '', dateTouched: false, timeTouched: false },
    notes: { folderId: null, noteId: null, editing: false, query: '', expanded: {}, saveState: '', saveTimer: null, saveHideTimer: null, searchTimer: null, hitCount: 0, focusEditor: false },
    settings: { tab: 'basic', year: new Date().getFullYear() },
    calendar: {
      view: 'month',
      month: (function () { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1); })(),
      week: today()
    },
    drawerReq: null,
    drawerProject: null,
    drawerRelease: null
  };

  /* ---------------- 路由 ---------------- */
  function goto(page) {
    if (!PAGES[page]) page = 'home';
    if (ui.page === 'notes' && page !== 'notes') notesCommitDraft(true);
    if (page !== 'tools' && window.Tools && Tools.reset) Tools.reset();
    destroyPickers(document.body);
    ui.page = page;
    try { if (location.hash !== '#' + page) history.replaceState(null, '', '#' + page); } catch (e) { }
    $$('.nav-item').forEach(function (n) { n.classList.toggle('active', n.getAttribute('data-page') === page); });
    $$('.page').forEach(function (p) { p.classList.toggle('active', p.id === 'page-' + page); });
    $('#pageTitle').textContent = PAGES[page].t;
    $('#pageDesc').textContent = PAGES[page].d;
    $('#scroll').classList.toggle('notes-mode', page === 'notes');
    renderTopActions();
    renderCurrent();
    $('#scroll').scrollTop = 0;
  }
  function renderCurrent() {
    destroyPickers($('#page-' + ui.page));
    if (ui.page === 'home') renderHome();
    else if (ui.page === 'projects') renderProjects();
    else if (ui.page === 'reqs') renderReqs();
    else if (ui.page === 'issues') renderIssues();
    else if (ui.page === 'releases') renderReleases();
    else if (ui.page === 'notes') renderNotes();
    else if (ui.page === 'daily') renderDaily();
    else if (ui.page === 'calendar') renderCalendar();
    else if (ui.page === 'stats') renderStats();
    else if (ui.page === 'export') renderExport();
    else if (ui.page === 'tools') renderTools();
    else if (ui.page === 'settings') renderSettings();
  }
  function renderAll() {
    renderBrand();
    renderCurrent();
    renderTopActions();
    renderSyncChip();
    if (ui.drawerReq) {
      var r = byId(D().requirements, ui.drawerReq);
      if (r) openReqDrawer(r.id, true); else closeDrawer();
    }
    if (ui.drawerProject) {
      var p = byId(D().projects, ui.drawerProject);
      if (p) openProjectDrawer(p.id, true); else closeDrawer();
    }
    if (ui.drawerRelease) {
      var rel = byId(D().releases || [], ui.drawerRelease);
      if (rel) openReleaseDrawer(rel.id, true); else closeDrawer();
    }
  }
  function renderBrand() {
    var name = (defaultReporter() || '').trim();
    var surname = name ? Array.from(name)[0] : 'W';
    var logo = $('.brand-logo');
    if (logo) logo.textContent = surname;
    var strong = $('.brand-txt strong');
    if (strong) strong.textContent = name ? name + '的工作台' : 'WorkLedger';
    var span = $('.brand-txt span');
    if (span) span.textContent = name ? '工作台账' : '工作台账 · 工时与周报';
    document.title = name ? name + '的工作台 · WorkLedger' : 'WorkLedger · 工作台账';
    var link = document.querySelector('link[rel="icon"]');
    if (link) {
      var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#2f6bff"/><text x="32" y="45" font-family="Arial" font-size="36" font-weight="bold" fill="white" text-anchor="middle">' +
        surname.replace(/[<>&"]/g, '') + '</text></svg>';
      link.href = 'data:image/svg+xml,' + encodeURIComponent(svg);
    }
  }
  function renderTopActions() {
    var box = $('#topActions');
    var html = '';
    if (ui.page === 'home') html = '<button class="btn" data-act="new-project">' + icon('plus', 15) + '新建项目</button><button class="btn primary" data-act="new-req">' + icon('plus', 15) + '新建需求</button>';
    else if (ui.page === 'projects') html = '<button class="btn primary" data-act="new-project">' + icon('plus', 15) + '新建项目</button>';
    else if (ui.page === 'reqs') html = '<button class="btn primary" data-act="new-req">' + icon('plus', 15) + '新建需求</button>';
    else if (ui.page === 'issues') html = '<button class="btn primary" data-act="new-issue">' + icon('plus', 15) + '新增问题</button>';
    else if (ui.page === 'releases') html = '<button class="btn" data-act="rel-root-open">' + icon('folder', 15) + (ReleaseFS.isNative() ? '打开发布目录' : '复制发布库路径') + '</button><button class="btn primary" data-act="new-release">' + icon('plus', 15) + '新增发布</button>';
    else if (ui.page === 'stats') html = '';
    else if (ui.page === 'export') html = '';
    else if (ui.page === 'settings') html = '';
    box.innerHTML = html;
  }

  /* ---------------- 首页 ---------------- */
  function renderHome() {
    var ps = D().projects, rs = D().requirements;
    var doing = rs.filter(function (r) { return r.status === 'running' && !isMaintenanceReq(r); });
    var ready = rs.filter(function (r) { return r.status === 'assessed'; });
    var openRs = rs.filter(isOpenReq);
    var toAssess = rs.filter(function (r) { return r.status === 'recorded'; });
    var overdue = openRs.filter(function (r) { return !isMaintenanceReq(r) && r.estimate && r.estimate.endDate && diffDays(today(), r.estimate.endDate) < 0; });
    var todayLogs = logsOnDate(today());
    var todayH = todayLogs.reduce(function (s, w) { return s + (+w.hours || 0); }, 0);

    var focusText = toAssess.length
      ? '先处理 <b>' + toAssess.length + ' 项待评估需求</b>'
      : '<b>当前没有待评估需求</b>';
    var overdueText = overdue.length
      ? '<span class="hi-warn">另有 ' + overdue.length + ' 项逾期，需优先处理</span>'
      : '<span class="hi-ok">当前无逾期</span>';

    var html = '<div class="home-insight"><span class="hi-tag">今日重点</span>' +
      '<span>' + focusText + '<span class="hi-sep">·</span>' + overdueText + '</span></div>';

    html += '<div class="kpi-groups">' +
      '<div class="kpi-group"><div class="kpi-group-head"><b>需要关注</b><span>按处理优先级</span></div>' +
      '<div class="kpis two">' +
        kpiA({
          label: '待评估需求', val: toAssess.length + '<small>项</small>', scope: '当前',
          dot: toAssess.length ? 'amber' : '',
          sub: ready.length ? '另有 ' + ready.length + ' 项已评估待开始' : (toAssess.length ? '等待评估工期与工作量' : '暂无待评估'),
          click: true, act: 'req-filter', status: 'recorded', go: '去评估 →'
        }) +
        kpiA({
          label: '已逾期需求', val: overdue.length + '<small>项</small>', scope: '当前',
          sub: overdue.length ? '已超过计划完成日期' : '暂无逾期，保持良好',
          state: overdue.length ? '逾期' : '正常', stateTone: overdue.length ? 'red' : 'green',
          alert: overdue.length > 0
        }) +
      '</div></div>' +
      '<div class="kpi-group"><div class="kpi-group-head"><b>执行状态</b><span>当前正在推进</span></div>' +
      '<div class="kpis two">' +
        kpiA({
          label: '正在推进需求', val: doing.length + '<small>项</small>', scope: '当前',
          dot: doing.length ? 'blue' : '',
          sub: doing.length ? '已开始实施、尚未完成' : '暂无进行中的需求',
          click: true, act: 'req-filter', status: 'running', go: '查看推进 →'
        }) +
        kpiA({
          label: '今日工时', val: Math.round(todayH * 10) / 10 + '<small>h</small>', scope: '今日',
          sub: todayLogs.length + ' 条日报 · 合计 ' + (Math.round(todayH * 10) / 10) + 'h',
          click: true, act: 'go', page: 'daily', go: '打开日报 →'
        }) +
      '</div></div>' +
    '</div>';

    html += '<div class="grid2 even" style="gap:14px">';

    /* 正在做什么 */
    var workList = doing.slice().sort(function (a, b) {
      var da = (a.estimate && a.estimate.endDate) || '9999-12-31';
      var db = (b.estimate && b.estimate.endDate) || '9999-12-31';
      return da < db ? -1 : (da > db ? 1 : 0);
    });
    html += '<div class="card"><div class="card-head"><div class="card-title">正在做什么 <span class="count">' + workList.length + '</span></div>' +
      '<span class="link" data-act="go" data-page="reqs">需求列表 →</span></div><div class="card-body" style="padding-top:6px;padding-bottom:8px">';
    if (!workList.length) html += emptyBox('当前没有进行中的需求', '评估完成后，在需求详情里点「开始实施」即可进入进行中');
    workList.slice(0, 6).forEach(function (r) {
      var p = projectOf(r);
      var plan = plannedHours(r);
      var act = actualHoursOf(r.id);
      var pct = plan ? Math.min(100, Math.round(act / plan * 100)) : 0;
      var d = r.estimate && r.estimate.endDate ? diffDays(today(), r.estimate.endDate) : null;
      var right = (d === null ? '<span style="color:var(--muted)">—</span>' :
          (d < 0 ? '<span class="badge red">逾期 ' + (-d) + ' 天</span>' :
            '<span class="badge ' + (d <= 3 ? 'amber' : 'gray') + '">' + (d === 0 ? '今天到期' : '剩 ' + d + ' 天') + '</span>'));
      var last = latestLogOf(r);
      html += '<div class="list-row" data-act="open-req" data-id="' + r.id + '" style="cursor:pointer;align-items:flex-start">' +
        '<div class="main-col">' +
        '<div class="nm">' + esc(r.name) + '</div>' +
        '<div class="sb"><span class="code-chip">' + esc(r.no) + '</span><span>' + esc(p ? p.name : '未关联项目') + '</span>' +
        '<span>·</span><span>' + esc((r.estimate && r.estimate.owner) || '未指定实施人') + '</span></div>' +
        '<div class="prog" style="margin-top:7px"><div class="bar ' + (act > (plan || 0) ? 'danger' : (pct >= 80 ? 'warn' : '')) + '" style="width:' + pct + '%"></div></div>' +
        '<div class="sb" style="margin-top:5px">' +
        (plan ? '<span>工时 ' + act + '/' + plan + ' h</span>' : '<span>未评估工时</span>') +
        (last ? '<span>·</span><span style="color:var(--text-2)">最新 ' + fmtDate(last.date) + '：' + esc(last.content.slice(0, 28)) + (last.content.length > 28 ? '…' : '') + '</span>' : '<span>·</span><span>今日尚未填报</span>') +
        '</div></div>' +
        '<div class="rgt">' + right + '</div></div>';
    });
    html += '</div></div>';

    /* 需要关注 */
    var attention = openRs.filter(function (r) {
      if (isMaintenanceReq(r)) return false;
      if (r.status === 'recorded') return true;
      if (!r.estimate || !r.estimate.endDate) return false;
      return diffDays(today(), r.estimate.endDate) <= 7;
    }).sort(function (a, b) {
      var da = (a.estimate && a.estimate.endDate) || '9999-12-31';
      var db = (b.estimate && b.estimate.endDate) || '9999-12-31';
      return da < db ? -1 : 1;
    });
    html += '<div class="card"><div class="card-head"><div class="card-title">需要关注 <span class="count">' + attention.length + '</span></div>' +
      '<span class="link" data-act="go" data-page="reqs">需求列表 →</span></div><div class="card-body" style="padding-top:6px;padding-bottom:8px">';
    if (!attention.length) html += emptyBox('一切正常', '没有待处理或临近到期的需求');
    attention.slice(0, 5).forEach(function (r) {
      var p = projectOf(r);
      var d = r.estimate && r.estimate.endDate ? diffDays(today(), r.estimate.endDate) : null;
      var right = '';
      if (r.status === 'recorded') right = '<span class="badge gray">待评估</span>';
      else if (d !== null && d < 0) right = '<span class="badge red">逾期 ' + (-d) + ' 天</span>';
      else if (d !== null && d <= 7) right = '<span class="badge amber">' + (d === 0 ? '今天到期' : '剩 ' + d + ' 天') + '</span>';
      html += '<div class="list-row" data-act="open-req" data-id="' + r.id + '" style="cursor:pointer">' +
        '<div class="main-col"><div class="nm">' + esc(r.name) + '</div>' +
        '<div class="sb"><span>' + esc(p ? p.name : '未关联项目') + '</span><span>·</span><span>' + esc(r.estimate && r.estimate.owner ? r.estimate.owner : r.proposer) + '</span></div></div>' +
        '<div class="rgt">' + right + '</div></div>';
    });
    html += '</div></div>';
    html += '</div>';

    /* 今日工时 */
    var openForLog = rs.filter(canLogReq).filter(isOpenReq).filter(function (r) { return !isMaintenanceReq(r); });
    var loggedReqIds = todayLogs.map(function (w) { return w.reqId; });
    var unloggedN = openForLog.filter(function (r) { return loggedReqIds.indexOf(r.id) < 0; }).length;
    var weekH = (D().worklogs || []).filter(function (w) { return w.date >= Store.addDays(today(), -6) && w.date <= today(); })
      .reduce(function (s, w) { return s + (+w.hours || 0); }, 0);
    html += '<div class="card section" style="margin-top:16px"><div class="card-head"><div class="card-title">今日工时 <span class="count">' + todayLogs.length + ' 条日报</span></div>' +
      '<span class="link" data-act="go" data-page="daily">去填写日报 →</span></div><div class="card-body">';
    html += '<div class="stat-line" style="gap:22px;font-size:13px">' +
      '<span class="pill">今日 <b>' + fmtHours(todayH) + '</b></span>' +
      '<span class="pill">折算 <b>' + (Math.round(todayH / hoursPerDay() * 10) / 10) + '</b> 人天</span>' +
      '<span class="pill">近 7 天 <b>' + fmtHours(weekH) + '</b></span>' +
      '<span class="pill">' + (unloggedN ? '还有 <b>' + unloggedN + '</b> 个进行中需求未填' : '进行中需求均已填写') + '</span>' +
      '</div>';
    if (todayLogs.length) {
      html += '<div style="margin-top:8px">' + todayLogs.slice(0, 4).map(function (w) {
        var r = byId(rs, w.reqId);
        return '<div class="list-row" style="padding:8px 0"><div class="main-col">' +
          '<div class="nm" data-act="open-req" data-id="' + w.reqId + '" style="font-size:12.5px">' + esc(r ? r.name : '（需求已删除）') + '</div>' +
          '<div class="sb">' + fmtDate(w.date) + ' · ' + esc(w.person || '—') + '</div></div>' +
          '<div class="rgt" style="font-weight:600">' + fmtHours(w.hours) + '</div></div>';
      }).join('') + '</div>';
    }
    html += '</div></div>';

    /* 最近动态 */
    var acts = [];
    rs.forEach(function (r) {
      (r.logs || []).forEach(function (l) { acts.push({ at: l.at, text: l.text, r: r }); });
    });
    acts.sort(function (a, b) { return a.at < b.at ? 1 : -1; });
    html += '<div class="card section" style="margin-top:16px"><div class="card-head"><div class="card-title">最近动态</div><span class="card-sub">按操作时间倒序</span></div><div class="card-body">';
    if (!acts.length) html += emptyBox('暂无动态');
    else {
      html += '<div style="display:flex;flex-direction:column;gap:2px">';
      acts.slice(0, 8).forEach(function (a) {
        html += '<div class="list-row" style="padding:8px 0">' +
          '<div class="avatar" style="width:26px;height:26px;flex:0 0 26px">' + icon('clock', 13) + '</div>' +
          '<div class="main-col"><div style="font-size:12.5px;color:var(--text-2)"><span style="color:var(--text);font-weight:550;cursor:pointer" data-act="open-req" data-id="' + a.r.id + '">' + esc(a.r.name) + '</span> · ' + esc(a.text) + '</div></div>' +
          '<div class="rgt" style="font-size:11.5px;color:var(--muted)">' + daysAgoText(a.at) + '</div></div>';
      });
      html += '</div>';
    }
    html += '</div></div>';

    $('#page-home').innerHTML = html;
  }

  function kpi(label, val, sub, ico, tone) {
    return '<div class="kpi"><div class="kpi-top"><span class="kpi-lbl">' + label + '</span>' +
      '<span class="kpi-ico ' + (tone || '') + '">' + icon(ico, 16) + '</span></div>' +
      '<div class="kpi-val">' + val + '</div><div class="kpi-sub">' + esc(sub) + '</div></div>';
  }
  /* 方案 A 数据卡：无右上角图标，用状态点 / 文字标签表达状态 */
  function kpiA(o) {
    o = o || {};
    var attrs = '';
    if (o.click) {
      attrs = ' data-act="' + esc(o.act || '') + '"';
      if (o.page) attrs += ' data-page="' + esc(o.page) + '"';
      if (o.status !== undefined && o.status !== null) attrs += ' data-status="' + esc(o.status) + '"';
    }
    var cls = 'kpi kpi-a' + (o.click ? ' clickable' : '') + (o.alert ? ' alert' : '') + (o.cls ? ' ' + o.cls : '');
    var dot = o.dot ? '<span class="kpi-dot ' + esc(o.dot) + '"></span>' : '';
    var scope = o.scope ? '<span class="kpi-scope">' + esc(o.scope) + '</span>' : '';
    var info = o.info ? '<span class="kpi-info" title="' + esc(o.info) + '">i</span>' : '';
    var state = o.state ? '<span class="kpi-state ' + esc(o.stateTone || 'gray') + '">' + esc(o.state) + '</span>' : '';
    return '<div class="' + cls + '"' + attrs + '>' +
      '<div class="kpi-top">' + dot + '<span class="kpi-lbl">' + esc(o.label) + '</span>' + scope + info + state + '</div>' +
      '<div class="kpi-val">' + o.val + '</div>' +
      '<div class="kpi-foot"><span class="kpi-sub">' + esc(o.sub) + '</span>' + (o.go ? '<span class="kpi-go">' + o.go + '</span>' : '') + '</div></div>';
  }

  /* ---------------- 项目页 ---------------- */
  function renderProjects() {
    var all = D().projects;
    var q = ui.proj.q.trim().toLowerCase();
    var list = all.filter(function (p) {
      if (ui.proj.status && p.status !== ui.proj.status) return false;
      if (!q) return true;
      return (p.name + ' ' + p.code + ' ' + (p.desc || '') + ' ' + (p.owner || '')).toLowerCase().indexOf(q) >= 0;
    });

    var html = '<div class="toolbar">' +
      '<div class="search">' + icon('search', 15) + '<input class="input" id="projQ" placeholder="搜索项目名称 / 编号 / 负责人" value="' + esc(ui.proj.q) + '"></div>' +
      '<select class="select" id="projStatus">' + opt('', '全部状态', ui.proj.status) + Object.keys(P_STATUS).map(function (k) { return opt(k, P_STATUS[k].l, ui.proj.status); }).join('') + '</select>' +
      '<div class="spacer"></div><span class="card-sub">共 ' + list.length + ' 个项目</span></div>';

    if (!list.length) {
      html += '<div class="card">' + emptyBox('没有符合条件的项目', '调整筛选条件，或新建一个项目') + '</div>';
    } else {
      html += '<div class="project-grid">';
      list.forEach(function (p) {
        var reqs = D().requirements.filter(function (r) { return r.projectId === p.id && !isMaintenanceReq(r); });
        var maintN = D().requirements.filter(function (r) { return r.projectId === p.id && isMaintenanceReq(r); }).length;
        var maintH = D().requirements.filter(function (r) { return r.projectId === p.id && isMaintenanceReq(r); })
          .reduce(function (s, r) { return s + actualHoursOf(r.id); }, 0);
        var deliveredN = reqs.filter(function (r) { return r.status === 'delivered'; }).length;
        var doingN = reqs.filter(function (r) { return r.status === 'running'; }).length;
        var waitN = reqs.filter(function (r) { return r.status === 'recorded'; }).length;
        var readyN = reqs.filter(function (r) { return r.status === 'assessed'; }).length;
        var actH = reqs.reduce(function (s, r) { return s + actualHoursOf(r.id); }, 0);
        var rate = reqs.length ? Math.round(deliveredN / reqs.length * 100) : 0;
        html += '<div class="pcard" data-act="open-project" data-id="' + p.id + '">' +
          '<div class="pcard-top"><span class="code-chip">' + esc(p.code) + '</span>' +
          '<div class="pcard-tools">' + pStatusBadge(p.status) +
          '<button type="button" class="icon-btn" data-act="gen-maintenance" data-id="' + p.id + '" title="生成年度维护需求">' + icon('plus', 14) + '</button>' +
          '<button type="button" class="icon-btn' + (p.memo ? ' has' : '') + '" data-act="proj-memo" data-id="' + p.id + '" title="' + (p.memo ? '查看 / 编辑备忘录' : '添加备忘录') + '">' + icon('file', 14) + '</button>' +
          '<button type="button" class="icon-btn' + (p.folder ? '' : ' off') + '" data-act="proj-folder" data-id="' + p.id + '" title="' + (p.folder ? '打开项目文件夹：' + esc(p.folder) : '未绑定项目文件夹') + '">' + icon('folder', 14) + '</button>' +
          '</div></div>' +
          '<h3>' + esc(p.name) + '</h3>' +
          '<div class="pdesc">' + esc(p.desc || '暂无项目描述') + '</div>' +
          '<div class="prog"><div class="bar ' + (rate >= 100 ? 'done' : '') + '" style="width:' + rate + '%"></div></div>' +
          '<div class="pmeta"><span>交付率 ' + rate + '%</span>' +
          '<span>需求 ' + reqs.length + ' · 进行中 ' + doingN + ' · 待开始 ' + readyN + ' · 待评估 ' + waitN + ' · 已交付 ' + deliveredN + (maintN ? '　<span class="badge blue">维护 ' + maintN + '</span>' : '') + '</span></div>' +
          '<div class="pfoot">' + (p.owner ? '<span class="avatar">' + esc(p.owner.slice(0, 1)) + '</span>' + esc(p.owner) : '<span style="color:var(--muted)">未指定负责人</span>') +
          '<span class="dates">累计工时 ' + (Math.round(actH * 10) / 10) + ' h' + (maintH ? ' · 维护 ' + (Math.round(maintH * 10) / 10) + ' h' : '') + '</span></div>' +
          '</div>';
      });
      html += '</div>';
    }
    $('#page-projects').innerHTML = html;

    var qEl = $('#projQ');
    if (qEl) qEl.oninput = function () { ui.proj.q = this.value; renderProjects(); var e = $('#projQ'); e.focus(); e.setSelectionRange(e.value.length, e.value.length); };
    var sEl = $('#projStatus');
    if (sEl) sEl.onchange = function () { ui.proj.status = this.value; renderProjects(); };
  }
  function opt(v, l, cur) { return '<option value="' + esc(v) + '"' + (String(cur) === String(v) ? ' selected' : '') + '>' + esc(l) + '</option>'; }
  /* 下拉框上方的关键字搜索框：输入后实时过滤并自动选中第一条匹配项 */
  function searchFor(selectId, placeholder) {
    return '<input class="input select-search" data-search="' + selectId + '" autocomplete="off" placeholder="' + esc(placeholder || '输入关键字搜索，自动匹配第一条') + '">';
  }
  /* 可输入搜索的下拉框：可见输入框 + 隐藏值，兼容原有 #id.value 读取方式 */
  function comboBox(id, items, value, placeholder, cls) {
    var cur = items.filter(function (x) { return String(x.v) === String(value); })[0] || items[0] || { v: '', l: '' };
    return '<div class="combo' + (cls ? ' ' + cls : '') + '" data-combo="' + id + '">' +
      '<input type="hidden" id="' + id + '" value="' + esc(cur.v) + '">' +
      '<input class="input combo-input" data-combo-input="' + id + '" autocomplete="off" placeholder="' + esc(placeholder || '输入关键字搜索或选择') + '" value="' + esc(cur.l) + '">' +
      '<span class="combo-caret">' + icon('down', 14) + '</span>' +
      '<div class="combo-menu">' + items.map(function (x) {
        return '<div class="combo-item' + (String(x.v) === String(cur.v) ? ' active' : '') + '" data-v="' + esc(x.v) + '" data-label="' + esc(x.l) + '">' + esc(x.l) + '</div>';
      }).join('') + '<div class="combo-empty" hidden>没有匹配项</div></div>' +
      '</div>';
  }

  /* ---------------- 需求页 ---------------- */
  function renderReqs() {
    var all = D().requirements.slice();
    var q = ui.req.q.trim().toLowerCase();
    var list = all.filter(function (r) {
      if (ui.req.project && r.projectId !== ui.req.project) return false;
      if (ui.req.status && r.status !== ui.req.status) return false;
      if (ui.req.priority && r.priority !== ui.req.priority) return false;
      if (ui.req.source && r.source !== ui.req.source) return false;
      if (!q) return true;
      var p = projectOf(r);
      return (r.name + ' ' + r.no + ' ' + r.desc + ' ' + r.proposer + ' ' + (p ? p.name : '')).toLowerCase().indexOf(q) >= 0;
    });
    list.sort(function (a, b) {
      var sa = REQ_ST[a.status] ? REQ_ST[a.status].i : 0, sb = REQ_ST[b.status] ? REQ_ST[b.status].i : 0;
      if (sa !== sb) return sa - sb;
      return (b.proposeDate || '') < (a.proposeDate || '') ? -1 : 1;
    });

    var html = '<div class="toolbar">' +
      '<div class="search">' + icon('search', 15) + '<input class="input" id="reqQ" placeholder="搜索需求名称 / 编号 / 提出人" value="' + esc(ui.req.q) + '"></div>' +
      comboBox('reqProject', [{ v: '', l: '全部项目' }].concat(D().projects.map(function (p) {
        return { v: p.id, l: p.code + ' · ' + p.name };
      })), ui.req.project, '搜索项目', 'filter') +
      '<select class="select" id="reqStatus">' + opt('', '全部状态', ui.req.status) + Object.keys(REQ_ST).map(function (k) { return opt(k, REQ_ST[k].l, ui.req.status); }).join('') + '</select>' +
      '<select class="select" id="reqPriority">' + opt('', '全部优先级', ui.req.priority) + Object.keys(PRIORITY).map(function (k) { return opt(k, PRIORITY[k].l, ui.req.priority); }).join('') + '</select>' +
      '<select class="select" id="reqSource">' + opt('', '全部来源', ui.req.source) + Object.keys(SOURCE).map(function (k) { return opt(k, SOURCE[k].l, ui.req.source); }).join('') + '</select>' +
      '<div class="spacer"></div><span class="card-sub">共 ' + list.length + ' 条</span></div>';

    if (!list.length) {
      html += '<div class="card">' + emptyBox('没有符合条件的需求', '调整筛选条件，或点击右上角「新建需求」') + '</div>';
    } else {
      html += '<div class="table-wrap"><table class="tbl"><thead><tr>' +
        '<th style="min-width:260px">需求</th><th>所属项目</th><th>来源</th><th>优先级</th><th>状态</th><th>实施人</th><th>计划完成</th><th>剩余</th><th style="width:96px"></th>' +
        '</tr></thead><tbody>';
      list.forEach(function (r) {
        var p = projectOf(r);
        html += '<tr>' +
          '<td><div class="t-name" data-act="open-req" data-id="' + r.id + '">' + esc(r.name) + (isMaintenanceReq(r) ? ' <span class="badge blue">年度维护</span>' : '') + '</div>' +
          '<div class="t-sub"><span class="code-chip">' + esc(r.no) + '</span> ' + esc(r.proposer) + ' · ' + fmtDate(r.proposeDate) + '</div></td>' +
          '<td>' + (p ? '<span data-act="open-project" data-id="' + p.id + '" class="link" style="font-weight:500">' + esc(p.name) + '</span>' : '<span style="color:var(--muted)">—</span>') + '</td>' +
          '<td>' + sourceChip(r.source) + '</td>' +
          '<td>' + prioBadge(r.priority) + '</td>' +
          '<td>' + stBadge(r) + '</td>' +
          '<td>' + esc((r.estimate && r.estimate.owner) || (isMaintenanceReq(r) ? maintOwnerOf(r) : '') || '—') + '</td>' +
          '<td class="num">' + (r.estimate ? fmtDate(r.estimate.endDate) : (isMaintenanceReq(r) ? '<span style="color:var(--muted)">全年</span>' : '—')) + '</td>' +
          '<td class="num">' + remainHtml(r) + '</td>' +
          '<td class="right"><button class="btn sm" data-act="open-req" data-id="' + r.id + '">详情</button></td>' +
          '</tr>';
      });
      html += '</tbody></table></div>';
    }
    $('#page-reqs').innerHTML = html;
    bindReqFilters();
  }
  function bindReqFilters() {
    var q = $('#reqQ');
    if (q) q.oninput = function () { ui.req.q = this.value; renderReqs(); var e = $('#reqQ'); e.focus(); e.setSelectionRange(e.value.length, e.value.length); };
    [['reqProject', 'project'], ['reqStatus', 'status'], ['reqPriority', 'priority'], ['reqSource', 'source']].forEach(function (pair) {
      var el = $('#' + pair[0]);
      if (el) el.onchange = function () { ui.req[pair[1]] = this.value; renderReqs(); };
    });
  }

  /* ---------------- 项目问题 ---------------- */
  function nextIssueNo() {
    var y = new Date().getFullYear();
    var prefix = 'ISS-' + y + '-';
    var max = 0;
    (D().issues || []).forEach(function (it) {
      var no = String(it.no || '');
      if (no.indexOf(prefix) === 0) {
        var n = parseInt(no.slice(prefix.length), 10);
        if (n > max) max = n;
      }
    });
    return prefix + String(max + 1).padStart(3, '0');
  }
  function projectImplementer(pid) {
    var rs = D().requirements.filter(function (r) { return r.projectId === pid && !isMaintenanceReq(r); })
      .slice().sort(function (a, b) { return String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')); });
    for (var i = 0; i < rs.length; i++) {
      var owner = estimateOwner(rs[i]);
      if (owner) return String(owner).split(/[、,，/]/)[0].trim();
    }
    return defaultOwner() || '';
  }
  function issueTypeBadge(t) {
    var m = ISSUE_TYPE[t] || ISSUE_TYPE.other;
    return '<span class="badge ' + m.c + '" style="gap:4px">' + icon(m.i, 12) + m.l + '</span>';
  }
  function issueStBadge(s) {
    var m = ISSUE_ST[s] || ISSUE_ST.recorded;
    return '<span class="badge ' + m.c + '">' + m.l + '</span>';
  }
  function issueHours(it) {
    return (it.handlings || []).reduce(function (s, h) { return s + (+h.hours || 0); }, 0);
  }
  function lastHandling(it) {
    var hs = it.handlings || [];
    return hs.length ? hs[hs.length - 1] : null;
  }
  function issueDoneDate(it) {
    var h = lastHandling(it);
    if (h && h.finishDate) return h.finishDate;
    var cs = it.closes || [];
    return cs.length ? cs[cs.length - 1].date : '';
  }
  function issueTitle(it) {
    var s = String(it.desc || '').replace(/\s+/g, ' ').trim();
    return s.length > 52 ? s.slice(0, 52) + '…' : (s || '（未填写问题描述）');
  }
  function issueHasExperience(it) {
    return (it.handlings || []).some(function (h) { return !!(h.experience || '').trim(); });
  }

  function renderIssues() {
    var all = D().issues || [];
    var q = ui.issue.q.trim().toLowerCase();
    var list = all.filter(function (it) {
      if (ui.issue.project && it.projectId !== ui.issue.project) return false;
      if (ui.issue.type && it.type !== ui.issue.type) return false;
      if (ui.issue.status === 'open') {
        if (it.status !== 'recorded' && it.status !== 'reopened') return false;
      } else if (ui.issue.status && it.status !== ui.issue.status) return false;
      if (!q) return true;
      var p = byId(D().projects, it.projectId);
      var hs = (it.handlings || []).map(function (h) { return (h.cause || '') + ' ' + (h.solution || '') + ' ' + (h.experience || ''); }).join(' ');
      return (it.desc + ' ' + it.no + ' ' + it.owner + ' ' + (p ? p.name : '') + ' ' + hs).toLowerCase().indexOf(q) >= 0;
    });
    list.sort(function (a, b) {
      var sa = (ISSUE_ST[a.status] || {}).i, sb = (ISSUE_ST[b.status] || {}).i;
      if (sa !== sb) return sa - sb;
      return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
    });

    var openN = all.filter(function (x) { return x.status === 'recorded' || x.status === 'reopened'; }).length;
    var handledN = all.filter(function (x) { return x.status === 'handled'; }).length;
    var closedN = all.filter(function (x) { return x.status === 'closed'; }).length;
    var totalH = all.reduce(function (s, x) { return s + issueHours(x); }, 0);
    var closedH = all.filter(function (x) { return x.status === 'closed'; }).reduce(function (s, x) { return s + issueHours(x); }, 0);
    var avgH = closedN ? Math.round(closedH / closedN * 10) / 10 : 0;
    var openSelected = ui.issue.status === 'open' || ui.issue.status === 'recorded' || ui.issue.status === 'reopened';
    var summary, summaryTone;
    if (openN || handledN) {
      var pending = [];
      if (openN) pending.push('<b>' + openN + ' 个待处理</b>');
      if (handledN) pending.push('<b>' + handledN + ' 个待验证</b>');
      summary = '当前有 ' + pending.join('、') + '，需要继续跟进';
      summaryTone = 'warn';
    } else if (all.length) {
      summary = '<b>' + closedN + ' 个问题已关闭</b>，当前无待处理、无待验证';
      summaryTone = 'ok';
    } else {
      summary = '暂无问题记录，新增问题后可在这里查看闭环进度';
      summaryTone = 'muted';
    }
    var issueTag = openN ? { l: '待处理', c: 'amber' } : (handledN ? { l: '待验证', c: 'blue' } : { l: '正常', c: 'green' });

    var html = '<div class="issue-overview-grid">' +
      '<div class="issue-overview">' +
        '<div class="issue-top"><span class="kpi-lbl">问题闭环</span><span class="kpi-scope">当前</span>' +
          '<span class="kpi-info" title="按问题当前状态统计；点击阶段可筛选下方问题列表">i</span>' +
          '<span class="kpi-state ' + issueTag.c + '">' + issueTag.l + '</span></div>' +
        '<div class="issue-summary ' + summaryTone + '">' + summary + '</div>' +
        '<div class="issue-stages">' +
          '<button class="issue-stage neutral' + (ui.issue.status === '' ? ' selected' : '') + '" data-act="issue-filter" data-status="">' +
            '<span class="issue-stage-label"><i></i>全部问题</span><span class="issue-stage-val">' + all.length + '<small>个</small></span></button>' +
          '<span class="issue-stage-arrow">→</span>' +
          '<button class="issue-stage amber' + (openSelected ? ' selected' : '') + '" data-act="issue-filter" data-status="open">' +
            '<span class="issue-stage-label"><i></i>待处理</span><span class="issue-stage-val">' + openN + '<small>个</small></span></button>' +
          '<span class="issue-stage-arrow">→</span>' +
          '<button class="issue-stage blue' + (ui.issue.status === 'handled' ? ' selected' : '') + '" data-act="issue-filter" data-status="handled">' +
            '<span class="issue-stage-label"><i></i>待验证</span><span class="issue-stage-val">' + handledN + '<small>个</small></span></button>' +
          '<span class="issue-stage-arrow">→</span>' +
          '<button class="issue-stage green' + (ui.issue.status === 'closed' ? ' selected' : '') + '" data-act="issue-filter" data-status="closed">' +
            '<span class="issue-stage-label"><i></i>已关闭</span><span class="issue-stage-val">' + closedN + '<small>个</small></span></button>' +
        '</div>' +
        '<div class="issue-overview-foot"><span>点击阶段可筛选下方问题列表</span><span class="link" data-act="issue-filter" data-status="">查看全部 →</span></div>' +
      '</div>' +
      kpiA({
        label: '累计处理工时', val: Math.round(totalH * 10) / 10 + '<small>h</small>', scope: '累计',
        sub: closedN ? '已关闭 ' + closedN + ' 个问题 · 平均 ' + avgH + 'h/项' : '暂无已关闭问题',
        click: closedN > 0, act: 'issue-filter', status: 'closed', go: closedN ? '查看已关闭 →' : '',
        cls: 'issue-hours'
      }) +
    '</div>';

    html += '<div class="toolbar">' +
      '<div class="search">' + icon('search', 15) + '<input class="input" id="issueQ" placeholder="搜索问题描述 / 编号 / 责任人 / 处理经验" value="' + esc(ui.issue.q) + '"></div>' +
      comboBox('issueProject', [{ v: '', l: '全部项目' }].concat(D().projects.map(function (p) {
        return { v: p.id, l: p.code + ' · ' + p.name };
      })), ui.issue.project, '搜索项目', 'filter') +
      '<select class="select" id="issueType">' + opt('', '全部类型', ui.issue.type) + Object.keys(ISSUE_TYPE).map(function (k) { return opt(k, ISSUE_TYPE[k].l, ui.issue.type); }).join('') + '</select>' +
      '<select class="select" id="issueStatus">' + opt('', '全部状态', ui.issue.status) + opt('open', '待处理（含重复打开）', ui.issue.status) + Object.keys(ISSUE_ST).map(function (k) { return opt(k, ISSUE_ST[k].l, ui.issue.status); }).join('') + '</select>' +
      '<div class="spacer"></div><span class="card-sub">共 ' + list.length + ' 个问题</span></div>';

    if (!list.length) {
      html += '<div class="card">' + emptyBox('没有符合条件的问题', all.length ? '调整筛选条件，或点击右上角「新增问题」' : '点击右上角「新增问题」，记录客户反馈或现场问题') + '</div>';
    } else {
      html += '<div class="table-wrap"><table class="tbl" style="min-width:1060px"><thead><tr>' +
        '<th style="min-width:280px">问题</th><th style="min-width:140px">所属项目</th><th>类型</th><th>责任人</th><th>优先级</th><th>状态</th>' +
        '<th style="white-space:nowrap">记录 / 完成</th><th>处理工时</th><th style="width:76px"></th></tr></thead><tbody>';
      list.forEach(function (it) {
        var p = byId(D().projects, it.projectId);
        var h = lastHandling(it);
        var hrs = issueHours(it);
        html += '<tr>' +
          '<td><div class="t-name" data-act="open-issue" data-id="' + it.id + '">' + esc(issueTitle(it)) + '</div>' +
          '<div class="t-sub"><span class="code-chip">' + esc(it.no || '—') + '</span>' +
          (it.status === 'reopened' ? ' <span class="badge amber">复现 ' + ((it.reopens || []).length) + ' 次</span>' : '') +
          (issueHasExperience(it) ? ' <span class="badge blue">有经验</span>' : '') + '</div></td>' +
          '<td>' + (p ? '<span class="link" style="font-weight:500" data-act="open-project" data-id="' + p.id + '">' + esc(p.name) + '</span>' : '<span style="color:var(--muted)">—</span>') + '</td>' +
          '<td>' + issueTypeBadge(it.type) + '</td>' +
          '<td>' + esc(it.owner || '—') + '</td>' +
          '<td>' + prioBadge(it.priority) + '</td>' +
          '<td>' + issueStBadge(it.status) + '</td>' +
          '<td class="num" style="white-space:nowrap;font-size:12px;line-height:1.7">' + fmtDate(it.createdAt) +
          '<div style="color:var(--muted);font-size:11.5px">完成 ' + (issueDoneDate(it) ? fmtDate(issueDoneDate(it)) : '—') + '</div></td>' +
          '<td class="num"><b>' + (hrs ? fmtHours(hrs) : '—') + '</b></td>' +
          '<td class="right"><button class="btn sm" data-act="open-issue" data-id="' + it.id + '">详情</button></td>' +
          '</tr>';
      });
      html += '</tbody></table></div>';
    }
    $('#page-issues').innerHTML = html;
    bindIssueFilters();
  }
  function bindIssueFilters() {
    var q = $('#issueQ');
    if (q) q.oninput = function () { ui.issue.q = this.value; renderIssues(); var e = $('#issueQ'); e.focus(); e.setSelectionRange(e.value.length, e.value.length); };
    [['issueProject', 'project'], ['issueType', 'type'], ['issueStatus', 'status']].forEach(function (pair) {
      var el = $('#' + pair[0]);
      if (el) el.onchange = function () { ui.issue[pair[1]] = this.value; renderIssues(); };
    });
  }

  /* ================= 个人笔记 ================= */
  function noteFoldersList() { return D().noteFolders || []; }
  function noteEntries() { return D().notes || []; }
  function noteFolderOf(id) { return byId(noteFoldersList(), id); }
  function noteOf(id) { return byId(noteEntries(), id); }

  function notesScopeFolderId() {
    if (ui.notes.noteId) {
      var n = noteOf(ui.notes.noteId);
      return n ? (n.parentId || null) : null;
    }
    return ui.notes.folderId || null;
  }
  function notesExpandPath(folderId) {
    var byIdMap = {};
    noteFoldersList().forEach(function (f) { byIdMap[f.id] = f; });
    var cur = folderId ? byIdMap[folderId] : null, guard = 0;
    ui.notes.expanded['__root'] = true;
    while (cur && guard++ < 500) {
      ui.notes.expanded[cur.id] = true;
      cur = cur.parentId ? byIdMap[cur.parentId] : null;
    }
  }
  function notesNextSort(parentId) {
    var max = 0;
    noteFoldersList().forEach(function (f) { if ((f.parentId || null) === (parentId || null)) max = Math.max(max, +f.sort || 0); });
    noteEntries().forEach(function (n) { if ((n.parentId || null) === (parentId || null)) max = Math.max(max, +n.sort || 0); });
    return max + 10;
  }
  function notesNameExists(name, parentId, exceptType, exceptId) {
    var low = String(name || '').trim().toLowerCase();
    if (!low) return true;
    return noteFoldersList().some(function (f) {
      return (f.parentId || null) === (parentId || null) && f.name.trim().toLowerCase() === low && !(exceptType === 'folder' && f.id === exceptId);
    }) || noteEntries().some(function (n) {
      return (n.parentId || null) === (parentId || null) && n.title.trim().toLowerCase() === low && !(exceptType === 'note' && n.id === exceptId);
    });
  }
  function notesUniqueTitle(base, parentId) {
    var name = base || '未命名笔记', i = 2;
    while (notesNameExists(name, parentId)) { name = base + ' ' + i; i++; }
    return name;
  }
  function notesCrumb(folderId, noteTitle) {
    var parts = NoteUtils.folderPath(folderId, noteFoldersList());
    if (!parts.length) parts.push('我的笔记');
    if (noteTitle) parts.push(noteTitle);
    return parts.map(function (p) { return '<span>' + esc(p) + '</span>'; }).join('<em>/</em>');
  }
  function notesSetSaveState(state) {
    ui.notes.saveState = state;
    var el = $('#noteSaveState');
    if (!el) return;
    el.className = 'note-save ' + (state || 'saved');
    el.innerHTML = (state === 'saving' ? '<span class="ns-dot"></span>保存中…' : state === 'error' ? '<span class="ns-dot"></span>保存失败' : '<span class="ns-dot"></span>已保存');
  }
  function notesUpdateWordCount() {
    var ta = $('#noteEditor'), wc = $('#noteWordCount');
    if (ta && wc) wc.textContent = NoteUtils.countWords(ta.value) + ' 字';
  }
  function notesSyncTreeTitle(id, title) {
    var el = $('.note-row[data-note-file="' + id + '"] .note-name');
    if (el) el.textContent = title;
    var crumb = $('.notes-note .notes-crumb');
    if (crumb) {
      var last = crumb.querySelector('span:last-child');
      if (last) last.textContent = title;
    }
  }

  function notesCommitDraft(flush) {
    if (ui.notes.editing && ui.notes.noteId) {
      var n = noteOf(ui.notes.noteId);
      var titleEl = $('#noteTitleInput'), editorEl = $('#noteEditor');
      if (n && titleEl) {
        var title = titleEl.value.trim() || '未命名笔记';
        if (title !== n.title) { n.title = title; n.updatedAt = Store.nowISO(); ui.notes.dirty = true; }
      }
      if (n && editorEl && editorEl.value !== n.content) {
        n.content = editorEl.value;
        n.updatedAt = Store.nowISO();
        ui.notes.dirty = true;
      }
      if (ui.notes.dirty) {
        if (ui.notes.saveTimer) { clearTimeout(ui.notes.saveTimer); ui.notes.saveTimer = null; }
        Store.scheduleSave();
        ui.notes.dirty = false;
      }
    }
    if (flush) {
      notesSetSaveState('saving');
      return Store.flushNow().then(function () { notesSetSaveState('saved'); }).catch(function () { notesSetSaveState('error'); });
    }
    return Promise.resolve();
  }

  function notesScheduleSave() {
    var n = noteOf(ui.notes.noteId);
    if (!n) return;
    var titleEl = $('#noteTitleInput'), editorEl = $('#noteEditor');
    if (titleEl) n.title = titleEl.value;
    if (editorEl) n.content = editorEl.value;
    n.updatedAt = Store.nowISO();
    ui.notes.dirty = true;
    notesSetSaveState('saving');
    notesUpdateWordCount();
    if (ui.notes.saveTimer) clearTimeout(ui.notes.saveTimer);
    ui.notes.saveTimer = setTimeout(function () {
      Store.scheduleSave();
      ui.notes.dirty = false;
      ui.notes.saveTimer = null;
      setTimeout(function () {
        if (ui.notes.saveState === 'saving') notesSetSaveState('saved');
      }, 700);
    }, 550);
  }

  function notesOpenNameDialog(opts) {
    var wrap = showModal({
      title: esc(opts.title),
      sub: opts.sub ? esc(opts.sub) : '',
      body: '<div class="field"><label>' + esc(opts.label || '名称') + '<span class="req">*</span></label>' +
        '<input class="input" id="noteNameInput" maxlength="80" value="' + esc(opts.value || '') + '" placeholder="' + esc(opts.placeholder || '') + '">' +
        (opts.hint ? '<div class="hint">' + esc(opts.hint) + '</div>' : '') + '</div>',
      foot: '<button class="btn" data-close="1">取消</button><button class="btn primary" id="noteNameOk">' + esc(opts.okText || '确定') + '</button>'
    });
    var inp = $('#noteNameInput');
    function submit() {
      var val = (inp.value || '').trim();
      if (!val) { toast('名称不能为空', 'warn'); inp.focus(); return; }
      if (opts.onOk(val) !== false) closeModal();
    }
    $('#noteNameOk').onclick = submit;
    inp.onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); submit(); } };
    setTimeout(function () { inp.focus(); inp.select(); }, 80);
    return wrap;
  }

  function notesCreateFolder(parentId) {
    ui.notes.query = '';
    if (ui.notes.searchTimer) { clearTimeout(ui.notes.searchTimer); ui.notes.searchTimer = null; }
    notesOpenNameDialog({
      title: '新建目录', label: '目录名称', okText: '创建目录',
      sub: (parentId ? '将创建在「' + (noteFolderOf(parentId) || {}).name + '」下' : '将创建在根目录'),
      placeholder: '例如：客户问题记录',
      onOk: function (name) {
        if (notesNameExists(name, parentId)) { toast('同级已存在同名目录或笔记', 'warn'); return false; }
        var now = Store.nowISO();
        var f = { id: Store.uid('nf'), parentId: parentId || null, name: name, sort: notesNextSort(parentId), createdAt: now, updatedAt: now };
        D().noteFolders.push(f);
        ui.notes.folderId = f.id;
        ui.notes.noteId = null;
        ui.notes.editing = false;
        ui.notes.expanded[f.id] = true;
        notesExpandPath(f.id);
        Store.scheduleSave();
        renderNotes();
        toast('目录「' + name + '」已创建');
      }
    });
  }

  function notesCreateNote(parentId) {
    notesCommitDraft(false);
    ui.notes.query = '';
    if (ui.notes.searchTimer) { clearTimeout(ui.notes.searchTimer); ui.notes.searchTimer = null; }
    var now = Store.nowISO();
    var title = notesUniqueTitle('未命名笔记', parentId);
    var n = {
      id: Store.uid('n'), parentId: parentId || null, title: title, content: '',
      format: 'markdown', sort: notesNextSort(parentId), createdAt: now, updatedAt: now
    };
    D().notes.push(n);
    ui.notes.noteId = n.id;
    ui.notes.folderId = n.parentId || null;
    ui.notes.editing = true;
    ui.notes.saveState = 'saved';
    notesExpandPath(n.parentId);
    Store.scheduleSave();
    renderNotes();
    setTimeout(function () {
      var inp = $('#noteTitleInput');
      if (inp) { inp.focus(); inp.select(); }
    }, 50);
    toast('已新建笔记，直接开始输入即可');
  }

  function notesRename(kind, id) {
    var obj = kind === 'folder' ? noteFolderOf(id) : noteOf(id);
    if (!obj) return;
    var parentId = obj.parentId || null;
    notesOpenNameDialog({
      title: kind === 'folder' ? '重命名目录' : '重命名笔记',
      label: kind === 'folder' ? '目录名称' : '笔记标题',
      value: kind === 'folder' ? obj.name : obj.title,
      okText: '保存',
      onOk: function (name) {
        if (notesNameExists(name, parentId, kind, id)) { toast('同级已存在同名目录或笔记', 'warn'); return false; }
        if (kind === 'folder') obj.name = name; else obj.title = name;
        obj.updatedAt = Store.nowISO();
        Store.scheduleSave();
        renderNotes();
        toast('已重命名');
      }
    });
  }

  function notesMoveDialog(kind, id) {
    var obj = kind === 'folder' ? noteFolderOf(id) : noteOf(id);
    if (!obj) return;
    var blocked = kind === 'folder' ? NoteUtils.descendantFolderIds(id, noteFoldersList()) : {};
    var options = ['<option value="">我的笔记（根目录）</option>'];
    NoteUtils.flattenFolders(noteFoldersList()).forEach(function (it) {
      if (blocked[it.folder.id]) return;
      options.push('<option value="' + esc(it.folder.id) + '"' + ((obj.parentId || '') === it.folder.id ? ' selected' : '') + '>' + esc(it.path.join(' / ')) + '</option>');
    });
    showModal({
      title: '移动到…',
      sub: esc(kind === 'folder' ? obj.name : obj.title),
      body: '<div class="field"><label>目标目录</label><select class="select" id="noteMoveSelect">' + options.join('') + '</select>' +
        '<div class="hint">目录不能移动到自身或自己的子目录。</div></div>',
      foot: '<button class="btn" data-close="1">取消</button><button class="btn primary" id="noteMoveOk">移动</button>'
    });
    $('#noteMoveOk').onclick = function () {
      var target = $('#noteMoveSelect').value || null;
      if (kind === 'folder' && target && NoteUtils.descendantFolderIds(id, noteFoldersList())[target]) {
        toast('不能移动到自身或子目录', 'warn'); return;
      }
      if ((obj.parentId || null) === target) { closeModal(); return; }
      obj.parentId = target;
      obj.sort = notesNextSort(target);
      obj.updatedAt = Store.nowISO();
      if (kind === 'folder') {
        if (ui.notes.folderId === id) ui.notes.folderId = target;
      } else if (ui.notes.noteId === id) {
        ui.notes.folderId = target;
      }
      notesExpandPath(target);
      Store.scheduleSave();
      closeModal();
      renderNotes();
      toast('已移动');
    };
  }

  function notesDeleteFolder(id) {
    var f = noteFolderOf(id);
    if (!f) return;
    var stats = NoteUtils.folderStats(id, noteFoldersList(), noteEntries());
    var subs = Math.max(0, stats.folders - 1);
    var parentId = f.parentId || null;
    confirmModal('删除目录', '将删除目录「' + esc(f.name) + '」' +
      (subs ? '、' + subs + ' 个子目录' : '') + (stats.notes ? '，以及其中 ' + stats.notes + ' 篇笔记' : '') +
      '。<b>此操作不可恢复。</b>', '删除', function () {
      var ids = NoteUtils.descendantFolderIds(id, noteFoldersList());
      D().noteFolders = noteFoldersList().filter(function (x) { return !ids[x.id]; });
      D().notes = noteEntries().filter(function (n) { return !ids[n.parentId]; });
      if (ui.notes.noteId && !noteOf(ui.notes.noteId)) ui.notes.noteId = null;
      if (ui.notes.folderId && ids[ui.notes.folderId]) ui.notes.folderId = parentId;
      ui.notes.editing = false;
      Store.scheduleSave();
      renderNotes();
      toast('目录已删除');
    }, true);
  }

  function notesDeleteNote(id) {
    var n = noteOf(id);
    if (!n) return;
    confirmModal('删除笔记', '将删除笔记「' + esc(n.title) + '」，<b>此操作不可恢复。</b>', '删除', function () {
      var parentId = n.parentId || null;
      D().notes = noteEntries().filter(function (x) { return x.id !== id; });
      if (ui.notes.noteId === id) { ui.notes.noteId = null; ui.notes.folderId = parentId; ui.notes.editing = false; }
      Store.scheduleSave();
      renderNotes();
      toast('笔记已删除');
    }, true);
  }

  /* -------- 同级排序（上移 / 下移 / 置顶） -------- */
  function noteSiblingGroup(kind, obj) {
    var pid = obj.parentId || null;
    var list = (kind === 'folder' ? noteFoldersList() : noteEntries()).filter(function (x) {
      return (x.parentId || null) === pid;
    });
    list.sort(function (a, b) {
      var sa = +a.sort || 0, sb = +b.sort || 0;
      if (sa !== sb) return sa - sb;
      return String(a.name || a.title || '').localeCompare(String(b.name || b.title || ''), 'zh-CN');
    });
    return list;
  }

  function notesMoveSort(kind, id, action) {
    var obj = kind === 'folder' ? noteFolderOf(id) : noteOf(id);
    if (!obj) return;
    var list = noteSiblingGroup(kind, obj);
    var i = -1;
    list.forEach(function (x, idx) { if (x.id === id) i = idx; });
    if (i < 0) return;
    var target = action === 'top' ? 0 : action === 'up' ? i - 1 : i + 1;
    if (target === i) { toast(action === 'down' ? '已经在最后一项' : '已经在最前一项', 'warn'); return; }
    if (target < 0 || target > list.length - 1) {
      toast(action === 'down' ? '已经在最后一项' : '已经在最前一项', 'warn');
      return;
    }
    var moved = list.splice(i, 1)[0];
    list.splice(target, 0, moved);
    list.forEach(function (x, idx) { x.sort = (idx + 1) * 10; });
    Store.scheduleSave();
    notesRefreshTree();
    var row = document.querySelector('.note-row[data-note-' + (kind === 'folder' ? 'folder' : 'file') + '="' + id + '"]');
    if (row && row.scrollIntoView) row.scrollIntoView({ block: 'nearest' });
    toast(action === 'top' ? '已置顶' : action === 'up' ? '已上移' : '已下移');
  }

  /* -------- 「更多操作」浮层菜单 -------- */
  var noteMenuEl = null;
  var noteMenuBound = false;

  function closeNoteMenu() {
    if (noteMenuEl && noteMenuEl.parentNode) noteMenuEl.parentNode.removeChild(noteMenuEl);
    noteMenuEl = null;
    $$('.note-more.open').forEach(function (b) { b.classList.remove('open'); });
  }

  function notesMenuBindGlobal() {
    if (noteMenuBound) return;
    noteMenuBound = true;
    document.addEventListener('mousedown', function (e) {
      if (!noteMenuEl) return;
      if (noteMenuEl.contains(e.target)) return;
      if (e.target.closest && e.target.closest('[data-note-menu]')) return;
      closeNoteMenu();
    }, true);
    window.addEventListener('resize', closeNoteMenu);
    window.addEventListener('scroll', closeNoteMenu, true);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeNoteMenu(); });
  }

  function notesMenu(kind, id, anchor) {
    var obj = kind === 'folder' ? noteFolderOf(id) : noteOf(id);
    if (!obj) return;
    notesMenuBindGlobal();
    var key = kind + ':' + id;
    var wasOpen = noteMenuEl && noteMenuEl.getAttribute('data-for') === key;
    closeNoteMenu();
    if (wasOpen) return;

    var list = noteSiblingGroup(kind, obj);
    var idx = -1;
    list.forEach(function (x, i) { if (x.id === id) idx = i; });
    var atFirst = idx <= 0, atLast = idx === list.length - 1;

    var items = [];
    if (kind === 'folder') {
      items.push({ act: 'new-folder', ico: 'folder', label: '新建子目录' });
      items.push({ act: 'new-note', ico: 'file', label: '在此新建笔记' });
      items.push({ sep: true });
    }
    items.push({ act: 'top', ico: 'top', label: '置顶', disabled: atFirst });
    items.push({ act: 'up', ico: 'up', label: '上移', disabled: atFirst });
    items.push({ act: 'down', ico: 'down', label: '下移', disabled: atLast });
    items.push({ sep: true });
    items.push({ act: 'rename', ico: 'edit', label: '重命名' });
    items.push({ act: 'move', ico: 'sortmove', label: '移动到…' });
    items.push({ act: 'del', ico: 'trash', label: '删除', danger: true });

    var html = '<div class="note-menu-pop" data-for="' + key + '" role="menu">';
    items.forEach(function (it) {
      if (it.sep) { html += '<div class="nm-sep"></div>'; return; }
      html += '<button type="button" role="menuitem" data-nm="' + it.act + '"' +
        (it.disabled ? ' disabled' : '') + (it.danger ? ' class="danger"' : '') + '>' +
        icon(it.ico, 15) + '<span>' + it.label + '</span></button>';
    });
    html += '</div>';
    var box = document.createElement('div');
    box.innerHTML = html;
    noteMenuEl = box.firstChild;
    document.body.appendChild(noteMenuEl);
    if (anchor && anchor.classList) anchor.classList.add('open');

    var rect = anchor && anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : null;
    var mw = noteMenuEl.offsetWidth, mh = noteMenuEl.offsetHeight;
    var gap = 6, pad = 8;
    var vw = window.innerWidth, vh = window.innerHeight;
    var left, top;
    if (rect) {
      left = rect.right + gap;
      if (left + mw > vw - pad) left = rect.left - mw - gap;
      top = rect.top - 4;
      if (top + mh > vh - pad) top = rect.bottom + 4 - mh;
    } else {
      left = (vw - mw) / 2;
      top = (vh - mh) / 2;
    }
    left = Math.max(pad, Math.min(left, vw - mw - pad));
    top = Math.max(pad, Math.min(top, vh - mh - pad));
    noteMenuEl.style.left = Math.round(left) + 'px';
    noteMenuEl.style.top = Math.round(top) + 'px';

    noteMenuEl.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-nm]');
      if (!btn || btn.disabled) return;
      e.preventDefault();
      e.stopPropagation();
      var act = btn.getAttribute('data-nm');
      closeNoteMenu();
      if (act === 'new-folder') notesCreateFolder(id);
      else if (act === 'new-note') notesCreateNote(id);
      else if (act === 'rename') notesRename(kind, id);
      else if (act === 'move') notesMoveDialog(kind, id);
      else if (act === 'del') kind === 'folder' ? notesDeleteFolder(id) : notesDeleteNote(id);
      else if (act === 'top' || act === 'up' || act === 'down') notesMoveSort(kind, id, act);
    });
    noteMenuEl.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }

  function notesReplaceSelection(prefix, suffix, placeholder) {
    var ta = $('#noteEditor');
    if (!ta) return;
    var s = ta.selectionStart, e = ta.selectionEnd;
    var sel = ta.value.slice(s, e) || placeholder || '';
    var rep = prefix + sel + suffix;
    ta.setRangeText(rep, s, e, 'end');
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    ta.focus();
    ta.setSelectionRange(s + prefix.length, s + prefix.length + sel.length);
  }
  function notesPrefixLines(prefix, numbered) {
    var ta = $('#noteEditor');
    if (!ta) return;
    var s = ta.selectionStart, e = ta.selectionEnd;
    var val = ta.value;
    var lineStart = val.lastIndexOf('\n', s - 1) + 1;
    var lineEnd = val.indexOf('\n', e);
    if (lineEnd < 0) lineEnd = val.length;
    var block = val.slice(lineStart, lineEnd);
    var lines = block.split('\n');
    var rep = lines.map(function (line, i) {
      if (numbered) return (i + 1) + '. ' + line.replace(/^\s*(?:\d+\.|-)\s*/, '');
      return prefix + line.replace(/^\s*(?:\d+\.|-)\s*/, '');
    }).join('\n');
    ta.setRangeText(rep, lineStart, lineEnd, 'end');
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    ta.focus();
  }
  function notesInsertMarkdown(kind) {
    var ta = $('#noteEditor');
    if (!ta) { toast('请先进入编辑模式', 'warn'); return; }
    if (kind === 'bold') notesReplaceSelection('**', '**', '加粗文字');
    else if (kind === 'italic') notesReplaceSelection('*', '*', '斜体文字');
    else if (kind === 'h2') notesReplaceSelection('## ', '', '小标题');
    else if (kind === 'ul') notesPrefixLines('- ');
    else if (kind === 'ol') notesPrefixLines('', true);
    else if (kind === 'quote') notesPrefixLines('> ');
    else if (kind === 'code') notesReplaceSelection('`', '`', '代码');
    else if (kind === 'codeblock') notesReplaceSelection('\n```\n', '\n```\n', '代码片段');
    else if (kind === 'link') notesReplaceSelection('[', '](https://)', '链接文字');
    else if (kind === 'hr') notesReplaceSelection('\n\n---\n\n', '');
    else if (kind === 'table') notesReplaceSelection('\n| 事项 | 负责人 | 截止 | 状态 |\n| --- | --- | --- | --- |\n|  |  |  |  |\n', '');
    else if (kind === 'image') {
      var pick = $('#noteImagePicker');
      if (pick) pick.click();
    }
  }

  function notesCompressImage(file) {
    return new Promise(function (resolve, reject) {
      if (!file || !/^image\//.test(file.type || '')) { reject(new Error('不是图片文件')); return; }
      var objUrl = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        try {
          var max = 1600;
          var w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
          if (w > max || h > max) {
            var scale = Math.min(max / w, max / h);
            w = Math.round(w * scale); h = Math.round(h * scale);
          }
          var cv = document.createElement('canvas');
          cv.width = w; cv.height = h;
          var ctx = cv.getContext('2d');
          ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          var url = cv.toDataURL('image/webp', 0.86);
          if (!/^data:image\/webp/.test(url)) url = cv.toDataURL('image/jpeg', 0.86);
          URL.revokeObjectURL(objUrl);
          resolve(url);
        } catch (e) { URL.revokeObjectURL(objUrl); reject(e); }
      };
      img.onerror = function () { URL.revokeObjectURL(objUrl); reject(new Error('图片解析失败')); };
      img.src = objUrl;
    });
  }
  function notesInsertImageFile(file) {
    if (!$('#noteEditor')) { toast('请先进入编辑模式再粘贴图片', 'warn'); return; }
    if (!file || !/^image\//.test(file.type || '')) return;
    toast('正在处理图片…');
    notesCompressImage(file).then(function (dataUrl) {
      var ta = $('#noteEditor');
      if (!ta) return;
      var now = new Date();
      var alt = '截图 ' + pad(now.getMonth() + 1) + '-' + pad(now.getDate()) + ' ' + pad(now.getHours()) + ':' + pad(now.getMinutes());
      var s = ta.selectionStart, e = ta.selectionEnd;
      var lead = s > 0 ? '\n\n' : '';
      var tail = e < ta.value.length ? '\n' : '';
      var text = lead + '![' + alt + '](' + dataUrl + ')' + tail + '\n';
      ta.setRangeText(text, s, e, 'end');
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      ta.focus();
      toast('图片已插入，可切到预览查看');
    }).catch(function (e) { toast('图片插入失败：' + (e.message || '未知错误'), 'warn'); });
  }

  function notesRefreshTree() {
    closeNoteMenu();
    var body = $('#noteTreeBody');
    if (!body) return;
    var st = body.scrollTop;
    var q = ui.notes.query.trim().toLowerCase();
    var tree = NoteUtils.buildTree(noteFoldersList(), noteEntries());
    var matchMap = {}, matchCount = 0;
    if (q) {
      noteEntries().forEach(function (n) {
        var m = NoteUtils.noteMatches(n, q);
        if (m.hit) { matchMap[n.id] = m.count || 1; matchCount++; }
      });
    }
    function rowFolder(node, depth, root) {
      var inner = '', total = 0;
      node.children.forEach(function (child) {
        var res = child.type === 'folder' ? rowFolder(child, depth + 1, false) : rowNote(child, depth + 1);
        if (res) { inner += res.html; total += res.count; }
      });
      if (q && total === 0) {
        return root ? { html: rowHtmlFolder(node, depth, 0, root, '') + '<div class="note-tree-empty">没有匹配的笔记</div>', count: 0 } : null;
      }
      var open = q ? true : root ? ui.notes.expanded['__root'] !== false : ui.notes.expanded[node.id] !== false;
      return {
        html: rowHtmlFolder(node, depth, total, root, open ? inner : ''),
        count: total
      };
    }
    function rowNote(node, depth) {
      if (q && !matchMap[node.id]) return null;
      var active = ui.notes.noteId === node.id;
      var hit = q ? '<span class="note-hit">' + (matchMap[node.id] || 0) + '</span>' : '';
      return {
        html: '<div class="note-row file' + (active ? ' active' : '') + '" data-note-file="' + node.id + '" style="--d:' + Math.min(depth, 10) + '">' +
          '<span class="note-chev blank"></span><span class="note-ico">' + icon('file', 15) + '</span>' +
          '<span class="note-name">' + esc(node.name) + '</span>' + hit +
          '<button class="note-more" data-note-menu="note" data-note-id="' + node.id + '" title="更多操作">' + icon('more', 14) + '</button></div>',
        count: 1
      };
    }
    function rowHtmlFolder(node, depth, total, root, childrenHtml) {
      var idAttr = root ? 'root' : node.id;
      var active = !ui.notes.noteId && ((root && !ui.notes.folderId) || (!root && ui.notes.folderId === node.id));
      var open = q ? true : root ? ui.notes.expanded['__root'] !== false : ui.notes.expanded[node.id] !== false;
      var count = q ? total : total;
      return '<div class="note-row folder' + (active ? ' active' : '') + (open ? ' open' : '') + '" data-note-folder="' + idAttr + '" style="--d:' + Math.min(depth, 10) + '">' +
        '<span class="note-chev" data-note-toggle="' + idAttr + '">' + icon('down', 12) + '</span>' +
        '<span class="note-ico">' + icon('folder', 15) + '</span>' +
        '<span class="note-name">' + esc(node.name) + '</span>' +
        '<span class="note-count">' + count + '</span>' +
        (root ? '' : '<button class="note-more" data-note-menu="folder" data-note-id="' + node.id + '" title="更多操作">' + icon('more', 14) + '</button>') + '</div>' +
        (childrenHtml ? '<div class="note-children">' + childrenHtml + '</div>' : '');
    }
    var rootRes = rowFolder(tree, 0, true);
    body.innerHTML = rootRes ? rootRes.html : '';
    body.scrollTop = st;
    var summary = $('#noteTreeCount');
    if (summary) {
      summary.textContent = q ? ('找到 ' + matchCount + ' 篇') : (noteFoldersList().length + ' 个目录 · ' + noteEntries().length + ' 篇笔记');
    }
  }

  function notesRenderTreeRowActive() {
    notesRefreshTree();
  }

  function notesSelectFolder(id) {
    notesCommitDraft(false);
    ui.notes.noteId = null;
    ui.notes.editing = false;
    ui.notes.folderId = id || null;
    notesExpandPath(ui.notes.folderId);
    notesRefreshTree();
    notesRenderPane(false);
  }
  function notesSelectNote(id, edit) {
    var n = noteOf(id);
    if (!n) return;
    notesCommitDraft(false);
    ui.notes.noteId = id;
    ui.notes.folderId = n.parentId || null;
    ui.notes.editing = !!edit;
    notesExpandPath(n.parentId);
    notesRefreshTree();
    notesRenderPane(false);
    if (edit) setTimeout(function () { var inp = $('#noteTitleInput'); if (inp) { inp.focus(); inp.select(); } }, 40);
  }

  function notesRenderPane(keepScroll) {
    var pane = $('#notesPane');
    if (!pane) return;
    var oldScroll = $('#noteScroll');
    var scrollTop = keepScroll && oldScroll ? oldScroll.scrollTop : 0;
    var n = ui.notes.noteId ? noteOf(ui.notes.noteId) : null;
    if (ui.notes.noteId && !n) { ui.notes.noteId = null; ui.notes.editing = false; }
    pane.innerHTML = n ? notesNoteHtml(n) : notesFolderOverviewHtml();
    notesBindPane();
    if (n && !ui.notes.editing) notesApplyHighlight();
    var sc = $('#noteScroll');
    if (sc) sc.scrollTop = scrollTop;
  }

  function notesFolderOverviewHtml() {
    var folderId = ui.notes.folderId || null;
    var f = folderId ? noteFolderOf(folderId) : null;
    var stats = NoteUtils.folderStats(folderId, noteFoldersList(), noteEntries());
    var name = f ? f.name : '我的笔记';
    var dirText = folderId ? (stats.subFolders + ' 个子目录') : (stats.folders + ' 个目录');
    var recent = stats.noteList.slice().sort(function (a, b) { return String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')); }).slice(0, 5);
    var html = '<div class="notes-overview">' +
      '<div class="notes-crumb">' + notesCrumb(folderId, null) + '</div>' +
      '<div class="notes-ov-head"><div><h2>' + esc(name) + '</h2><p>' + (folderId ? '当前目录' : '全部笔记') + ' · ' + dirText + ' · ' + stats.notes + ' 篇笔记</p></div>' +
      '<div class="notes-ov-acts"><button class="btn" id="noteOvFolder">' + icon('folder', 15) + '新建子目录</button>' +
      '<button class="btn primary" id="noteOvNote">' + icon('plus', 15) + '新建笔记</button></div></div>';
    if (recent.length) {
      html += '<div class="notes-recent-title">最近更新</div><div class="notes-recent">';
      recent.forEach(function (r) {
        html += '<button class="note-recent" data-note-open="' + r.id + '"><span class="note-recent-ico">' + icon('file', 16) + '</span>' +
          '<span class="note-recent-main"><b>' + esc(r.title) + '</b><i>' + esc(NoteUtils.excerpt(r.content, 84) || '空白笔记') + '</i></span>' +
          '<span class="note-recent-meta">' + fmtDate(r.updatedAt) + '</span></button>';
      });
      html += '</div>';
    } else {
      html += '<div class="notes-ov-empty"><div class="notes-ov-illust">' + icon('file', 34) + '</div><p>这个目录还没有笔记</p><span>新建一篇笔记，记录排查过程、会议纪要或操作步骤。</span></div>';
    }
    html += '</div>';
    return html;
  }

  function notesNoteHtml(n) {
    var editing = !!ui.notes.editing;
    var crumb = notesCrumb(n.parentId || null, n.title || '未命名笔记');
    var mode = '<div class="mode-switch">' +
      '<button class="mode-btn' + (editing ? ' on' : '') + '" data-note-mode="edit">' + icon('edit', 14) + '编辑</button>' +
      '<button class="mode-btn' + (!editing ? ' on' : '') + '" data-note-mode="preview">' + icon('eye', 14) + '预览</button></div>';
    var html = '<div class="notes-note"><div class="notes-bar"><div class="notes-crumb">' + crumb + '</div>' + mode + '</div>';
    if (editing) {
      var words = NoteUtils.countWords(n.content || '');
      html += '<div class="note-editor">' +
        '<div class="note-title-wrap"><input id="noteTitleInput" class="note-title-input" maxlength="120" value="' + esc(n.title || '') + '" placeholder="笔记标题"></div>' +
        '<div class="note-toolbar">' +
        '<button class="md-tool" data-md="h2" title="小标题">H2</button>' +
        '<button class="md-tool" data-md="bold" title="加粗"><b>B</b></button>' +
        '<button class="md-tool" data-md="italic" title="斜体"><i>I</i></button>' +
        '<button class="md-tool" data-md="ul" title="无序列表">' + icon('list', 14) + '</button>' +
        '<button class="md-tool" data-md="ol" title="有序列表">1.</button>' +
        '<button class="md-tool" data-md="quote" title="引用">“</button>' +
        '<button class="md-tool" data-md="code" title="行内代码">&lt;/&gt;</button>' +
        '<button class="md-tool" data-md="codeblock" title="代码块">{ }</button>' +
        '<button class="md-tool" data-md="link" title="链接">链接</button>' +
        '<button class="md-tool" data-md="table" title="表格">表格</button>' +
        '<button class="md-tool" data-md="hr" title="分割线">—</button>' +
        '<button class="md-tool" data-md="image" title="插入图片">' + icon('image', 14) + '图片</button>' +
        '<span class="note-tool-hint">截图可直接 Ctrl+V 粘贴</span></div>' +
        '<textarea id="noteEditor" class="note-textarea" spellcheck="false" placeholder="在这里写 Markdown…">' + esc(n.content || '') + '</textarea>' +
        '<div class="note-edit-foot"><span id="noteWordCount">' + words + ' 字</span><span id="noteSaveState" class="note-save saved"><span class="ns-dot"></span>已保存</span><span class="note-edit-tip">Ctrl+S 立即保存 · Ctrl+E 切换预览</span></div>' +
        '<input type="file" id="noteImagePicker" accept="image/*" hidden></div>';
    } else {
      html += '<div class="note-scroll" id="noteScroll"><div class="note-doc">' +
        '<div class="note-doc-head"><h1 id="notePreviewTitle">' + esc(n.title || '未命名笔记') + '</h1><span class="md-badge">MARKDOWN</span></div>' +
        '<div class="note-meta"><span>' + fmtDateTime(n.updatedAt) + ' 更新</span><span>' + NoteUtils.countWords(n.content) + ' 字</span>' +
        '<span id="noteSaveState" class="note-save saved"><span class="ns-dot"></span>已保存</span><span class="note-hit-chip" id="noteHitChip" hidden></span></div>' +
        '<div class="md-body" id="notePreviewBody">' + (String(n.content || '').trim() ? NoteUtils.renderMarkdown(n.content) : '<div class="note-empty-doc">这篇笔记还是空的，点右上角「编辑」开始记录。</div>') + '</div>' +
        '</div></div>';
    }
    html += '</div>';
    return html;
  }

  function notesApplyHighlight() {
    var body = $('#notePreviewBody');
    var title = $('#notePreviewTitle');
    var chip = $('#noteHitChip');
    var q = ui.notes.query.trim();
    if (!body) return;
    if (!q) { if (chip) chip.hidden = true; return; }
    var count = NoteUtils.highlight(body, q);
    if (title) count += NoteUtils.highlight(title, q);
    if (chip) {
      chip.hidden = false;
      chip.textContent = count ? ('已高亮 ' + count + ' 处') : '正文无命中';
    }
  }

  function notesBindPane() {
    var pane = $('#notesPane');
    if (!pane) return;
    $$('[data-note-mode]', pane).forEach(function (btn) {
      btn.onclick = function () {
        var mode = btn.getAttribute('data-note-mode');
        if (mode === 'edit') {
          ui.notes.editing = true;
          ui.notes.focusEditor = true;
          notesRenderPane(false);
        } else {
          notesCommitDraft(false);
          ui.notes.editing = false;
          notesRenderPane(false);
        }
      };
    });
    $$('[data-note-open]', pane).forEach(function (btn) {
      btn.onclick = function () { notesSelectNote(btn.getAttribute('data-note-open'), false); };
    });
    var ovF = $('#noteOvFolder');
    if (ovF) ovF.onclick = function () { notesCreateFolder(ui.notes.folderId || null); };
    var ovN = $('#noteOvNote');
    if (ovN) ovN.onclick = function () { notesCreateNote(ui.notes.folderId || null); };
    var titleEl = $('#noteTitleInput');
    if (titleEl) titleEl.oninput = function () {
      notesScheduleSave();
      notesSyncTreeTitle(ui.notes.noteId, titleEl.value || '未命名笔记');
    };
    var ta = $('#noteEditor');
    if (ta) {
      ta.oninput = notesScheduleSave;
      ta.onkeydown = function (e) {
        if (e.key === 'Tab') {
          e.preventDefault();
          var s = ta.selectionStart, en = ta.selectionEnd;
          ta.setRangeText('  ', s, en, 'end');
          ta.dispatchEvent(new Event('input', { bubbles: true }));
        }
      };
      if (ui.notes.focusEditor) {
        ui.notes.focusEditor = false;
        setTimeout(function () { ta.focus(); }, 20);
      }
    }
    $$('.note-toolbar [data-md]', pane).forEach(function (btn) {
      btn.onclick = function () { notesInsertMarkdown(btn.getAttribute('data-md')); };
    });
    var picker = $('#noteImagePicker');
    if (picker) picker.onchange = function () {
      var f = picker.files && picker.files[0];
      if (f) notesInsertImageFile(f);
      picker.value = '';
    };
    var body = $('#notePreviewBody');
    if (body) {
      $$('a', body).forEach(function (a) {
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
      });
      $$('img', body).forEach(function (img) {
        img.loading = 'lazy';
        img.className = 'note-img';
        img.onclick = function () {
          $('#lightboxImg').src = img.src;
          $('#lightbox').classList.add('open');
        };
      });
    }
    notesSetSaveState(ui.notes.saveState || 'saved');
  }

  function notesBindShell() {
    var search = $('#noteSearch');
    if (search) {
      search.oninput = function () {
        ui.notes.query = search.value;
        var clr = $('#noteSearchClear');
        if (clr) clr.style.visibility = search.value ? 'visible' : 'hidden';
        if (ui.notes.searchTimer) clearTimeout(ui.notes.searchTimer);
        ui.notes.searchTimer = setTimeout(function () {
          notesRefreshTree();
          if (ui.notes.noteId && !ui.notes.editing) notesRenderPane(true);
        }, 220);
      };
      search.onkeydown = function (e) {
        if (e.key === 'Escape') {
          search.value = ''; ui.notes.query = '';
          var clr = $('#noteSearchClear'); if (clr) clr.style.visibility = 'hidden';
          notesRefreshTree(); if (ui.notes.noteId) notesRenderPane(true);
        }
        if (e.key === 'Enter') {
          var q = search.value.trim();
          if (!q) return;
          var hit = noteEntries().filter(function (n) { return NoteUtils.noteMatches(n, q).hit; })[0];
          if (hit) notesSelectNote(hit.id, false);
          else toast('没有匹配的笔记', 'warn');
        }
      };
    }
    var clear = $('#noteSearchClear');
    if (clear) clear.onclick = function () {
      var s = $('#noteSearch');
      if (s) { s.value = ''; s.focus(); }
      clear.style.visibility = 'hidden';
      ui.notes.query = '';
      notesRefreshTree();
      if (ui.notes.noteId) notesRenderPane(true);
    };
    var nf = $('#ntNewFolder');
    if (nf) nf.onclick = function () { notesCreateFolder(notesScopeFolderId()); };
    var treeBody = $('#noteTreeBody');
    if (treeBody) {
      treeBody.onclick = function (e) {
        var more = e.target.closest('[data-note-menu]');
        if (more) {
          e.preventDefault(); e.stopPropagation();
          var mk = more.getAttribute('data-note-menu');
          var mid = more.getAttribute('data-note-id');
          if (mid && mid !== 'root') notesMenu(mk, mid, more);
          return;
        }
        var toggle = e.target.closest('[data-note-toggle]');
        if (toggle) {
          e.preventDefault(); e.stopPropagation();
          var tid = toggle.getAttribute('data-note-toggle');
          var key = tid === 'root' ? '__root' : tid;
          ui.notes.expanded[key] = ui.notes.expanded[key] === false;
          notesRefreshTree();
          return;
        }
        var rowF = e.target.closest('[data-note-folder]');
        if (rowF) {
          var fid = rowF.getAttribute('data-note-folder');
          notesSelectFolder(fid === 'root' ? null : fid);
          return;
        }
        var rowN = e.target.closest('[data-note-file]');
        if (rowN) notesSelectNote(rowN.getAttribute('data-note-file'), false);
      };
      treeBody.oncontextmenu = function (e) {
        var row = e.target.closest('[data-note-folder],[data-note-file]');
        if (!row) return;
        e.preventDefault();
        if (row.hasAttribute('data-note-file')) notesMenu('note', row.getAttribute('data-note-file'), row);
        else {
          var fid = row.getAttribute('data-note-folder');
          if (fid !== 'root') notesMenu('folder', fid, row);
        }
      };
    }
  }

  function notesFitShell() {
    var shell = $('.notes-shell'), scroll = $('#scroll');
    if (!shell || !scroll) return;
    var hint = $('#fsHint');
    var hasHint = hint && hint.classList.contains('show');
    var pt = parseFloat(getComputedStyle(scroll).paddingTop) || 0;
    var pb = parseFloat(getComputedStyle(scroll).paddingBottom) || 0;
    var hintH = hasHint ? (hint.offsetHeight || 0) + 16 : 0;
    var h = scroll.clientHeight - pt - pb - hintH;
    shell.style.height = Math.max(540, h) + 'px';
  }

  /* ---------------- 版本发布 ---------------- */
  var relInfoCache = null;
  var relInfoLoading = null;
  var relFileCache = {};
  var relForm = null;
  var relRep = null;

  function relProjectOf(rel) { return byId(D().projects || [], rel.projectId); }
  function relCanUse(info) {
    info = info || relInfoCache || ReleaseFS.infoCache;
    if (!info || !info.loaded) return false;
    if (info.native) return !!info.writable;
    return !!info.configured && (info.permission === 'granted' || info.writable);
  }
  function refreshRelInfo(force) {
    if (relInfoLoading && !force) return relInfoLoading;
    relInfoLoading = ReleaseFS.refreshInfo().then(function (info) {
      relInfoCache = info;
      relInfoLoading = null;
      if (ui.page === 'releases') renderReleases();
      if (ui.page === 'settings' && ui.settings.tab === 'data') renderSettings();
      renderTopActions();
      return info;
    }).catch(function (e) {
      relInfoLoading = null;
      relInfoCache = Object.assign({}, ReleaseFS.infoCache, { loaded: true, error: (e && e.message) || '读取发布目录失败' });
      return relInfoCache;
    });
    return relInfoLoading;
  }
  function relPrefix(v) {
    var s = String(v || '').trim().toUpperCase();
    s = s.replace(/^V/, '').replace(/\s+/g, '');
    if (!s || !/^\d+(\.\d+)*$/.test(s)) return '';
    return 'V' + s;
  }
  function relVersion(prefix, date) {
    var p = relPrefix(prefix);
    var ymd = String(date || '').replace(/-/g, '');
    if (!p || !/^\d{8}$/.test(ymd)) return '';
    return p + '.' + ymd.slice(2);
  }
  function relProjectFolder(p) {
    if (!p) return '';
    var parts = [];
    if (p.code) parts.push(ReleaseFS.seg(p.code, 24));
    parts.push(ReleaseFS.seg(p.name, 32));
    return parts.join('_');
  }
  function relRootText() {
    var info = relInfoCache || ReleaseFS.infoCache;
    if (ReleaseFS.isNative()) return info.root || '（未设置）';
    if (info.name) return info.name + '（浏览器授权目录）';
    return info.configured ? '（已授权发布目录）' : '（未授权发布目录）';
  }
  function relPathText(rel) {
    return ReleaseFS.displayPath(rel.relPath);
  }
  function relShortPath(rel) {
    var segs = ReleaseFS.normalizeRel(rel.relPath).split('/');
    if (segs.length >= 2) {
      var proj = segs[segs.length - 2];
      var chars = Array.from(proj);
      if (chars.length > 14) proj = chars.slice(0, 13).join('') + '…';
      return proj + ' / ' + segs[segs.length - 1];
    }
    return rel.relPath;
  }
  function relVersionHtml(v) { return '<span class="rel-ver">' + esc(v) + '</span>'; }
  function relFileMeta(r) {
    return (r.fileCount || 0) + ' 个 · ' + fmtBytes(r.totalSize || 0);
  }
  function relIssuesOf(rel) {
    return D().releases.filter(function (x) { return x.projectId === rel.projectId && x.date === rel.date; });
  }

  function renderReleases() {
    var info = relInfoCache || ReleaseFS.infoCache;
    if (!info || !info.loaded || info.native !== ReleaseFS.isNative()) refreshRelInfo(true);
    var all = D().releases || [];
    var q = ui.release.q.trim().toLowerCase();
    var list = all.filter(function (rel) {
      if (ui.release.project && rel.projectId !== ui.release.project) return false;
      if (ui.release.publisher && rel.publisher !== ui.release.publisher) return false;
      if (!q) return true;
      var p = relProjectOf(rel);
      return (rel.version + ' ' + rel.description + ' ' + rel.publisher + ' ' + rel.relPath + ' ' +
        (p ? p.name + ' ' + (p.code || '') : '')).toLowerCase().indexOf(q) >= 0;
    });
    list.sort(function (a, b) {
      if (ui.release.order === 'date_asc') return (a.date || '') < (b.date || '') ? -1 : 1;
      if (ui.release.order === 'created_desc') return (b.createdAt || '') < (a.createdAt || '') ? -1 : 1;
      if ((a.date || '') !== (b.date || '')) return (b.date || '') < (a.date || '') ? -1 : 1;
      return (b.createdAt || '') < (a.createdAt || '') ? -1 : 1;
    });

    var projectCount = {};
    all.forEach(function (r) { projectCount[r.projectId] = 1; });
    var totalFiles = all.reduce(function (s, r) { return s + (r.fileCount || 0); }, 0);
    var latest = all.slice().sort(function (a, b) { return (b.date || '') < (a.date || '') ? -1 : 1; })[0];

    var html = '';
    if (info && info.loaded && !relCanUse(info)) {
      html += '<div class="rel-root-warn">' + icon('alert', 16) + '<div><b>还没有可用的发布包目录</b><span>' +
        (ReleaseFS.isNative() ? '当前目录不可写，请在设置中选择发布包根目录。' : '浏览器版需要先授权一个本地文件夹用于保存发布包。') +
        '</span></div><button class="btn sm" data-act="rel-goto-root">去设置</button></div>';
    }
    html += '<div class="rel-summary">' +
      '<div class="rel-sum-item"><span>发布版本</span><b>' + all.length + '</b><i>个</i></div>' +
      '<div class="rel-sum-item"><span>覆盖项目</span><b>' + Object.keys(projectCount).length + '</b><i>个</i></div>' +
      '<div class="rel-sum-item"><span>发布包文件</span><b>' + totalFiles + '</b><i>个</i></div>' +
      '<div class="rel-sum-item"><span>最近发布</span><b class="rel-sum-date">' + (latest ? esc(latest.date) : '—') + '</b>' +
      (latest ? '<i class="rel-sum-ver">' + esc(latest.version) + '</i>' : '') + '</div>' +
      '</div>';

    html += '<div class="toolbar rel-toolbar">' +
      '<div class="search">' + icon('search', 15) + '<input class="input" id="relQ" placeholder="搜索版本 / 项目 / 说明" value="' + esc(ui.release.q) + '"></div>' +
      comboBox('relProjectFilter', [{ v: '', l: '全部项目' }].concat(D().projects.map(function (p) {
        return { v: p.id, l: (p.code ? p.code + ' · ' : '') + p.name };
      })), ui.release.project, '搜索项目', 'filter') +
      comboBox('relPublisherFilter', [{ v: '', l: '全部发布人' }].concat((function () {
        var names = {};
        all.forEach(function (r) { if (r.publisher) names[r.publisher] = 1; });
        peopleOf().forEach(function (p) { names[p.name] = 1; });
        return Object.keys(names).sort().map(function (n) { return { v: n, l: n }; });
      })()), ui.release.publisher, '搜索发布人', 'filter') +
      '<select class="select" id="relOrder">' + opt('date_desc', '按发布日期（新→旧）', ui.release.order) + opt('date_asc', '按发布日期（旧→新）', ui.release.order) + opt('created_desc', '按创建时间（新→旧）', ui.release.order) + '</select>' +
      '<div class="spacer"></div><span class="card-sub">共 ' + list.length + ' 条</span></div>';

    if (!list.length) {
      html += '<div class="card">' + emptyBox(all.length ? '没有符合条件的发布版本' : '还没有发布版本', all.length ? '调整筛选条件，或点击右上角「新增发布」' : '点击右上角「新增发布」，把前端、后端、Server 与 SQL 脚本归档到本地发布包') + '</div>';
    } else {
      html += '<div class="table-wrap rel-table-wrap"><table class="tbl rel-tbl"><colgroup><col style="width:31%"><col style="width:19%"><col style="width:9%"><col style="width:7%"><col style="width:24%"><col style="width:10%"></colgroup><thead><tr>' +
        '<th>版本 / 发布说明</th><th>项目</th><th>发布日期</th><th>发布人</th><th>存放路径 / 文件</th><th></th>' +
        '</tr></thead><tbody>';
      list.forEach(function (rel) {
        var p = relProjectOf(rel);
        html += '<tr>' +
          '<td><div class="rel-vline">' + relVersionHtml(rel.version) + '<span class="rel-vdate">' + esc(rel.date) + '</span></div>' +
          '<div class="t-sub rel-desc-line" title="' + esc(rel.description || '') + '">' + (rel.description ? esc(rel.description.split(/\r?\n/)[0]) : '<span style="color:var(--muted)">未填写发布说明</span>') + '</div></td>' +
          '<td class="rel-proj-cell" title="' + esc(p ? p.name : '项目已删除') + '">' + (p ? '<span class="link" data-act="open-project" data-id="' + p.id + '">' + esc(p.name) + '</span>' : '<span style="color:var(--muted)">项目已删除</span>') + '</td>' +
          '<td class="num rel-date-cell">' + esc(rel.date) + '</td>' +
          '<td class="rel-pub-cell">' + esc(rel.publisher || '—') + '</td>' +
          '<td><div class="rel-path" data-act="rel-open-path" data-id="' + rel.id + '" title="' + esc(relPathText(rel)) + '">' +
          '<span class="rel-path-ico">' + icon('folder', 13) + '</span><span class="rel-path-txt">' + esc(relShortPath(rel)) + '</span></div>' +
          '<div class="t-sub rel-file-sub">' + relFileMeta(rel) + '</div></td>' +
          '<td class="right"><button class="btn sm" data-act="rel-detail" data-id="' + rel.id + '">详情</button>' +
          '<button class="btn sm" data-act="rel-replace" data-id="' + rel.id + '">替换</button></td>' +
          '</tr>';
      });
      html += '</tbody></table></div>';
    }

    $('#page-releases').innerHTML = html;
    bindReleaseFilters();
  }

  function bindReleaseFilters() {
    var q = $('#relQ');
    if (q) q.oninput = function () {
      ui.release.q = this.value;
      renderReleases();
      var e = $('#relQ');
      if (e) { e.focus(); e.setSelectionRange(e.value.length, e.value.length); }
    };
    var pairs = [['relProjectFilter', 'project'], ['relPublisherFilter', 'publisher']];
    pairs.forEach(function (pair) {
      var el = $('#' + pair[0]);
      if (el) el.onchange = function () { ui.release[pair[1]] = this.value; renderReleases(); };
    });
    var order = $('#relOrder');
    if (order) order.onchange = function () { ui.release.order = this.value; renderReleases(); };
  }

  function relCopy(label, text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast(label); }, function () { copyText(text); });
    } else copyText(text);
  }
  function relOpenPath(id) {
    var rel = byId(D().releases || [], id);
    if (!rel) return;
    if (!relCanUse()) { toast('发布包目录不可用，请先在设置中设置', 'warn'); return; }
    if (!ReleaseFS.isNative()) {
      relCopy('浏览器版无法打开资源管理器，已复制路径', relPathText(rel));
      return;
    }
    ReleaseFS.open(rel.relPath).then(function () {
      toast('已在资源管理器中打开');
    }).catch(function (e) { toast((e && e.message) || '打开目录失败', 'warn'); });
  }
  function relCopyPath(id) {
    var rel = byId(D().releases || [], id);
    if (rel) relCopy('已复制发布包路径', relPathText(rel));
  }
  function relOpenRoot() {
    if (!relCanUse()) { goto('settings'); ui.settings.tab = 'data'; renderSettings(); toast('请先设置发布包目录', 'warn'); return; }
    if (!ReleaseFS.isNative()) {
      relCopy('浏览器版无法打开资源管理器，已复制发布库路径', relRootText());
      return;
    }
    ReleaseFS.openRoot().then(function () { toast('已打开发布库目录'); })
      .catch(function (e) { toast((e && e.message) || '打开目录失败', 'warn'); });
  }

  /* --------- 发布详情 --------- */
  function openReleaseDrawer(id, silent) {
    var rel = byId(D().releases || [], id);
    if (!rel) return;
    if (ReleaseFS.isNative() && (!relInfoCache || !relInfoCache.native)) {
      refreshRelInfo(true).then(function () { openReleaseDrawer(id, silent); });
      return;
    }
    ui.drawerRelease = id;
    ui.drawerReq = null;
    ui.drawerProject = null;
    var p = relProjectOf(rel);
    var sub = relVersionHtml(rel.version) +
      (p ? '<span class="link" data-act="open-project" data-id="' + p.id + '">' + esc(p.name) + '</span>' : '<span>项目已删除</span>') +
      '<span class="badge gray">' + esc(rel.date) + '</span>';

    var body = '<div class="blk"><div class="blk-title">发布信息</div><div class="meta-grid">' +
      meta('项目', p ? ((p.code ? p.code + ' · ' : '') + p.name) : '项目已删除') +
      meta('发布日期', rel.date) +
      meta('发布人', rel.publisher || '—') +
      meta('文件数量', (rel.fileCount || 0) + ' 个') +
      meta('发布包大小', fmtBytes(rel.totalSize || 0)) +
      '<div class="meta-item"><label>存放路径</label><div class="v"><div class="rel-path rel-path-lg" data-act="rel-open-path" data-id="' + rel.id + '" title="' + esc(relPathText(rel)) + '">' +
      '<span class="rel-path-ico">' + icon('folder', 13) + '</span><span class="rel-path-txt">' + esc(relPathText(rel)) + '</span></div></div></div>' +
      '</div>' +
      '<div class="rel-detail-tools"><button class="btn sm" data-act="rel-copy-path" data-id="' + rel.id + '">' + icon('file', 13) + '复制路径</button>' +
      (ReleaseFS.isNative() ? '<button class="btn sm" data-act="rel-open-path" data-id="' + rel.id + '">' + icon('folder', 13) + '打开目录</button>' : '') + '</div>' +
      '</div>';

    body += '<div class="blk"><div class="blk-title">发布说明</div><div class="rel-desc-box">' + (rel.description ? esc(rel.description) : '<span style="color:var(--muted)">未填写</span>') + '</div></div>';

    body += '<div class="blk"><div class="blk-title">发布包文件<span class="spacer"></span><span class="card-sub" id="relFilesTotal">' + (relFileCache[id] ? fmtBytes(relFileCache[id].totalSize || 0) : '读取中…') + '</span></div>' +
      '<div id="relFilesBox">' + relFilesHtml(relFileCache[id], null) + '</div></div>';

    body += '<div class="blk"><div class="blk-title">替换与追加记录</div>' + relReplacementsHtml(rel) + '</div>';

    var foot = '<button class="btn primary" data-act="rel-replace" data-id="' + rel.id + '">' + icon('refresh', 15) + '替换文件</button>' +
      '<button class="btn" data-act="rel-append" data-id="' + rel.id + '">' + icon('plus', 15) + '追加文件</button>' +
      '<button class="btn" data-act="rel-regen" data-id="' + rel.id + '">' + icon('file', 15) + '重建说明</button>' +
      '<div class="spacer"></div><button class="btn danger" data-act="rel-del" data-id="' + rel.id + '">删除</button>';

    openDrawerShell(esc(rel.version), sub, body, foot);
    if (!silent) releaseLoadTree(id, false);
    else if (!relFileCache[id]) releaseLoadTree(id, true);
  }

  function relFilesHtml(tree, error) {
    if (error) {
      return '<div class="rel-empty-warn">' + icon('alert', 15) + '<span>' + esc(error) + '</span></div>';
    }
    if (!tree) return '<div class="rel-loading">正在读取发布包文件…</div>';
    if (tree.loading) return '<div class="rel-loading">正在读取发布包文件…</div>';
    if (!tree.files.length) return '<div class="rel-empty-warn">' + icon('alert', 15) + '<span>发布包内还没有文件，可点击「追加文件」加入。</span></div>';
    var files = tree.files.slice().sort(function (a, b) { return a.rel < b.rel ? -1 : 1; });
    var shown = files.slice(0, 300);
    var html = '<div class="rel-file-list">' + shown.map(function (f) {
      return '<div class="rel-file-row"><span class="rel-file-ico">' + icon('file', 14) + '</span>' +
        '<span class="rel-file-path" title="' + esc(f.rel) + '">' + esc(f.rel) + '</span>' +
        '<span class="rel-file-size">' + fmtBytes(f.size) + '</span></div>';
    }).join('') + '</div>';
    if (files.length > shown.length) html += '<div class="rel-more">仅显示前 300 个，共 ' + files.length + ' 个文件</div>';
    return html;
  }
  function relReplacementsHtml(rel) {
    var list = (rel.replacements || []).slice().reverse();
    if (!list.length) return '<div class="rel-loading" style="padding:10px 0">还没有替换或追加记录</div>';
    return list.slice(0, 30).map(function (x) {
      var names = (x.files || []).map(function (f) {
        return (f.action === 'add' ? '新增 ' : '替换 ') + f.targetRel;
      });
      return '<div class="rel-log-item"><div class="rel-log-head"><span>' + fmtDateTime(x.at) + '</span>' +
        '<span class="badge ' + (x.mode === 'append' ? 'blue' : 'amber') + '">' + (x.mode === 'append' ? '追加' : '替换') + '</span>' +
        '<span>' + esc(x.user || '—') + '</span><span>共 ' + (x.files || []).length + ' 个</span></div>' +
        '<div class="rel-log-files">' + names.map(function (n) { return '<span>' + esc(n) + '</span>'; }).join('') + '</div></div>';
    }).join('') + (list.length > 30 ? '<div class="rel-more">仅显示最近 30 条</div>' : '');
  }
  function releaseLoadTree(id, force) {
    var rel = byId(D().releases || [], id);
    if (!rel) return;
    if (!relCanUse()) {
      var box0 = $('#relFilesBox');
      if (box0) box0.innerHTML = relFilesHtml(null, '发布包目录不可用，请先在设置中设置发布目录');
      var tot0 = $('#relFilesTotal'); if (tot0) tot0.textContent = '';
      return;
    }
    if (!force && relFileCache[id] && relFileCache[id].loading) return;
    relFileCache[id] = { loading: true, files: [], totalSize: 0 };
    ReleaseFS.tree(rel.relPath).then(function (t) {
      relFileCache[id] = { files: t.files || [], totalSize: t.totalSize || 0 };
      if (ui.drawerRelease === id) {
        var box = $('#relFilesBox');
        if (box) box.innerHTML = relFilesHtml(relFileCache[id], null);
        var tot = $('#relFilesTotal'); if (tot) tot.textContent = fmtBytes(relFileCache[id].totalSize || 0);
      }
    }).catch(function (e) {
      relFileCache[id] = null;
      if (ui.drawerRelease === id) {
        var box = $('#relFilesBox');
        if (box) box.innerHTML = relFilesHtml(null, (e && e.message) || '读取发布包失败');
        var tot = $('#relFilesTotal'); if (tot) tot.textContent = '';
      }
    });
  }

  /* --------- 发布说明与清单 --------- */
  function relReadmeText(rel, files) {
    var p = relProjectOf(rel);
    var total = files.reduce(function (s, f) { return s + (f.size || 0); }, 0);
    var lines = [
      'WorkLedger 版本发布说明',
      '=========================',
      '',
      '项目：' + (p ? ((p.code ? p.code + ' · ' : '') + p.name) : '项目已删除'),
      '版本号：' + rel.version,
      '发布日期：' + rel.date,
      '发布人：' + (rel.publisher || '—'),
      '创建时间：' + fmtDateTime(rel.createdAt),
      '最后更新：' + fmtDateTime(rel.updatedAt || rel.createdAt),
      '',
      '发布说明',
      '---------',
      rel.description || '（未填写）',
      '',
      '文件清单（' + files.length + ' 个，共 ' + fmtBytes(total) + '）',
      '------------------------------'
    ];
    files.slice().sort(function (a, b) { return a.rel < b.rel ? -1 : 1; }).forEach(function (f, i) {
      lines.push((i + 1 < 10 ? ' ' : '') + (i + 1) + '. ' + f.rel + '    ' + fmtBytes(f.size || 0));
    });
    lines.push('', '本文件由 WorkLedger 自动生成；替换或追加文件后会自动更新，请勿手工修改。');
    return lines.join('\r\n') + '\r\n';
  }
  function relManifest(rel, files) {
    var p = relProjectOf(rel);
    return JSON.stringify({
      app: 'WorkLedger',
      schema: 1,
      generatedAt: Store.nowISO(),
      release: {
        id: rel.id, projectId: rel.projectId, projectName: p ? p.name : '',
        version: rel.version, prefix: rel.prefix, date: rel.date,
        publisher: rel.publisher, description: rel.description,
        relPath: rel.relPath, createdAt: rel.createdAt, updatedAt: rel.updatedAt
      },
      files: files.map(function (f) { return { rel: f.rel, name: f.name, size: f.size }; }),
      totalSize: files.reduce(function (s, f) { return s + (f.size || 0); }, 0)
    }, null, 2);
  }
  function relWriteDocs(rel, files) {
    return Promise.all([
      ReleaseFS.writeText(rel.relPath, 'README.txt', relReadmeText(rel, files), true),
      ReleaseFS.writeText(rel.relPath, 'release.json', relManifest(rel, files), false)
    ]);
  }

  /* --------- 新增发布 --------- */
  function relFormHtml() {
    return '<div class="rel-modal-note">' + icon('alert', 15) + '<div><b>同一项目一天只允许一个发布版本。</b>' +
      '版本号 = 主版本 + 发布日期（YYMMDD），保存后随发布包目录一起锁定。</div></div>' +
      '<div class="form-grid rel-form-grid">' +
      '<div class="field"><label>项目<span class="req">*</span></label>' +
      comboBox('relProject', [{ v: '', l: '请选择项目' }].concat(D().projects.map(function (p) {
        return { v: p.id, l: (p.code ? p.code + ' · ' : '') + p.name };
      })), relForm.projectId, '搜索或选择项目', 'rel-combo') + '</div>' +
      '<div class="field"><label>发布日期<span class="req">*</span></label>' +
      '<input type="text" data-picker="date" class="input" id="relDate" value="' + esc(relForm.date) + '" autocomplete="off">' +
      '<div class="hint">用于生成版本号后缀，也是发布记录日期</div></div>' +
      '<div class="field"><label>主版本号<span class="req">*</span></label>' +
      '<input class="input" id="relPrefix" value="' + esc(relForm.prefix) + '" placeholder="例如 V3.1 或 3.1" autocomplete="off">' +
      '<div class="rel-version-preview" id="relVersionPreview"></div></div>' +
      '<div class="field"><label>发布人<span class="req">*</span></label>' +
      '<input class="input" id="relPublisher" list="dlPeople" value="' + esc(relForm.publisher) + '" placeholder="谁发布了这个版本">' +
      datalistPeople() + '</div>' +
      '<div class="field span2"><label>发布说明<span class="req">*</span></label>' +
      '<textarea class="textarea" id="relDesc" rows="4" placeholder="建议写清：变更内容 / 影响范围 / 升级与回滚方式">' + esc(relForm.description) + '</textarea></div>' +
      '</div>' +
      '<div id="relDupWarn"></div>' +
      relFilesSectionHtml();
  }
  function relFilesSectionHtml() {
    return '<div class="rel-files-card"><div class="rel-files-head"><div><b>发布包文件</b><span>前端 / 后端 / Server / SQL 脚本等，可多选或整个文件夹加入</span></div>' +
      '<div class="rel-files-actions"><button class="btn sm" data-act="rel-pick-files">' + icon('plus', 13) + '选择文件</button>' +
      '<button class="btn sm" data-act="rel-pick-folder">' + icon('folder', 13) + '选择文件夹</button></div></div>' +
      '<div class="rel-drop" id="relDrop"><div class="rel-drop-ico">' + icon('package', 22) + '</div>' +
      '<div><b>把文件拖到这里</b><span>也可以从资源管理器直接复制后按 Ctrl+V 粘贴</span></div></div>' +
      '<input type="file" id="relFileInput" multiple hidden><input type="file" id="relFolderInput" webkitdirectory directory multiple hidden>' +
      '<div id="relItemList" class="rel-item-list"></div></div>';
  }
  function relItemHtml(it, i) {
    var iconName = it.kind === 'folder' || it.kind === 'browser-group' ? 'folder' : 'file';
    var sub = it.kind === 'folder' ? '整个文件夹' : (it.kind === 'browser-group' ? it.count + ' 个文件' : fmtBytes(it.size || 0));
    return '<div class="rel-item"><span class="rel-item-ico">' + icon(iconName, 15) + '</span>' +
      '<div class="rel-item-main"><div class="rel-item-name" title="' + esc(it.name) + '">' + esc(it.name) + '</div><div class="rel-item-sub">' + esc(sub) + (it.path ? ' · ' + esc(it.path) : '') + '</div></div>' +
      '<button class="icon-btn" data-act="rel-item-rm" data-i="' + i + '" title="移除">' + icon('close', 13) + '</button></div>';
  }
  function relRenderItems() {
    var list = $('#relItemList');
    if (!list) return;
    if (!relForm.items.length) {
      list.innerHTML = '<div class="rel-item-empty">还没有加入文件，至少加入一个文件才能创建发布包</div>';
      return;
    }
    var count = 0, size = 0;
    relForm.items.forEach(function (it) {
      if (it.kind === 'browser-group') { count += it.count; size += it.size; }
      else if (it.kind === 'folder') { count += 1; }
      else { count += 1; size += it.size || 0; }
    });
    list.innerHTML = '<div class="rel-item-total">已加入 ' + relForm.items.length + ' 项 · ' + count + ' 个文件 · ' + fmtBytes(size) + '</div>' +
      relForm.items.map(relItemHtml).join('');
  }
  function relAddItems(items) {
    if (!relForm || !items || !items.length) return;
    items.forEach(function (it) { relForm.items.push(it); });
    relRenderItems();
  }
  function relPickNativeSources(mode) {
    ReleaseFS.pickSources(mode).then(function (j) {
      if (!j || !j.ok) return;
      if (mode === 'folder') {
        relAddItems([{ kind: 'folder', name: j.name, path: j.path, size: 0 }]);
      } else {
        relAddItems((j.paths || []).map(function (p) {
          return { kind: 'file', name: p.name, path: p.path, size: p.size || 0, targetRel: p.name };
        }));
      }
    }).catch(function (e) { toast((e && e.message) || '选择文件失败', 'warn'); });
  }
  function relBrowserInputFiles(isFolder) {
    var input = isFolder ? $('#relFolderInput') : $('#relFileInput');
    if (!input) return;
    input.value = '';
    input.onchange = function () {
      var files = Array.prototype.slice.call(input.files || []);
      if (!files.length) return;
      if (isFolder) {
        var groups = {};
        files.forEach(function (f) {
          var rel = f.webkitRelativePath || f.name;
          var top = rel.split('/')[0] || f.name;
          if (!groups[top]) groups[top] = { name: top, files: [], size: 0 };
          groups[top].files.push({ file: f, targetRel: rel });
          groups[top].size += f.size || 0;
        });
        relAddItems(Object.keys(groups).map(function (k) {
          var g = groups[k];
          return { kind: 'browser-group', name: g.name, files: g.files, count: g.files.length, size: g.size };
        }));
      } else {
        relAddItems(files.map(function (f) {
          return { kind: ReleaseFS.isNative() ? 'upload' : 'browser', file: f, name: f.name, size: f.size || 0, targetRel: f.name };
        }));
      }
    };
    input.click();
  }
  function relCollectDrop(dt) {
    if (!dt) return Promise.resolve([]);
    var items = Array.prototype.slice.call(dt.items || []);
    if (items.length && items[0].webkitGetAsEntry) {
      var entries = items.map(function (it) { return it.webkitGetAsEntry ? it.webkitGetAsEntry() : null; }).filter(Boolean);
      if (entries.length) {
        return Promise.all(entries.map(function (en) { return relReadEntry(en, ''); })).then(function (all) {
          return all.reduce(function (a, b) { return a.concat(b); }, []);
        });
      }
    }
    return Promise.resolve(Array.prototype.slice.call(dt.files || []).map(function (f) {
      return { kind: ReleaseFS.isNative() ? 'upload' : 'browser', file: f, name: f.name, size: f.size || 0, targetRel: f.name };
    }));
  }
  function relReadEntry(entry, prefix) {
    return new Promise(function (resolve) {
      if (!entry) return resolve([]);
      if (entry.isFile) {
        entry.file(function (f) {
          resolve([{ kind: ReleaseFS.isNative() ? 'upload' : 'browser', file: f, name: f.name, size: f.size || 0, targetRel: prefix + f.name }]);
        }, function () { resolve([]); });
        return;
      }
      if (entry.isDirectory) {
        var name = prefix ? prefix + entry.name + '/' : entry.name + '/';
        var reader = entry.createReader(), all = [];
        var read = function () {
          reader.readEntries(function (batch) {
            if (!batch.length) {
              Promise.all(all.map(function (en) { return relReadEntry(en, name); })).then(function (r) {
                resolve(r.reduce(function (a, b) { return a.concat(b); }, []));
              });
              return;
            }
            all = all.concat(Array.prototype.slice.call(batch));
            read();
          }, function () { resolve([]); });
        };
        read();
        return;
      }
      resolve([]);
    });
  }
  function relBindForm() {
    var proj = $('#relProject');
    if (proj) proj.onchange = function () {
      relForm.projectId = this.value;
      relUpdatePreview();
    };
    var date = $('#relDate');
    if (date) date.onchange = function () { relForm.date = this.value; relUpdatePreview(); };
    var prefix = $('#relPrefix');
    if (prefix) prefix.oninput = function () { relForm.prefix = this.value; relUpdatePreview(); };
    var pub = $('#relPublisher');
    if (pub) pub.oninput = function () { relForm.publisher = this.value; };
    var desc = $('#relDesc');
    if (desc) desc.oninput = function () { relForm.description = this.value; };
    var drop = $('#relDrop');
    if (drop) {
      ['dragenter', 'dragover'].forEach(function (ev) {
        drop.addEventListener(ev, function (e) { e.preventDefault(); e.stopPropagation(); drop.classList.add('over'); });
      });
      ['dragleave', 'dragend'].forEach(function (ev) {
        drop.addEventListener(ev, function (e) { e.preventDefault(); e.stopPropagation(); drop.classList.remove('over'); });
      });
      drop.addEventListener('drop', function (e) {
        e.preventDefault(); e.stopPropagation(); drop.classList.remove('over');
        relCollectDrop(e.dataTransfer).then(relAddItems);
      });
    }
    var modalBody = $('#modalRoot .modal-body');
    if (modalBody) modalBody.addEventListener('paste', function (e) {
      var files = e.clipboardData && e.clipboardData.files ? Array.prototype.slice.call(e.clipboardData.files) : [];
      if (files.length) {
        e.preventDefault();
        relAddItems(files.map(function (f) {
          return { kind: ReleaseFS.isNative() ? 'upload' : 'browser', file: f, name: f.name, size: f.size || 0, targetRel: f.name };
        }));
      }
    });
    relRenderItems();
    relUpdatePreview();
  }
  function relUpdatePreview() {
    var prev = $('#relVersionPreview');
    var v = relVersion(relForm.prefix, relForm.date);
    if (prev) {
      prev.innerHTML = v ? '<span>生成版本号</span><b>' + esc(v) + '</b><em>' + esc(relPrefix(relForm.prefix)) + ' + ' + esc(String(relForm.date || '').replace(/-/g, '').slice(2)) + '</em>'
        : '<span>生成版本号</span><b class="muted">请填写主版本，如 V3.1</b>';
    }
    var warn = $('#relDupWarn');
    if (!warn) return;
    var dup = (D().releases || []).filter(function (rel) {
      return rel.projectId === relForm.projectId && rel.date === relForm.date;
    })[0];
    warn.innerHTML = dup ? '<div class="rel-dup-warn">' + icon('alert', 15) + '<span>该项目在 ' + esc(relForm.date) + ' 已有版本 <b>' + esc(dup.version) + '</b>。同一项目一天只允许一个版本，请打开已有版本替换或追加文件。</span>' +
      '<button class="btn sm" data-act="rel-open-dup" data-id="' + dup.id + '">打开已有版本</button></div>' : '';
  }
  function openReleaseForm() {
    if (!D().projects.length) { toast('请先在「项目管理」新建项目', 'warn'); return; }
    if (!relCanUse()) {
      toast('请先在设置中设置发布包目录', 'warn');
      ui.settings.tab = 'data';
      goto('settings');
      return;
    }
    var first = (D().projects.filter(function (p) { return p.id === ui.release.project; })[0] || D().projects[0]);
    relForm = {
      projectId: first ? first.id : '',
      date: today(),
      prefix: '',
      publisher: defaultReporter() || '',
      description: '',
      items: [],
      busy: false
    };
    showModal({
      title: '新增版本发布',
      sub: '发布记录写入项目台账，发布包文件保存到本地独立目录，不参与百度网盘同步',
      xwide: true,
      body: relFormHtml(),
      foot: '<button class="btn" data-close="1">取消</button><button class="btn primary" id="relSave">' + icon('check', 15) + '创建发布包</button>'
    });
    relBindForm();
    $('#relSave').onclick = saveRelease;
  }

  function relBrowserCreateItems() {
    var out = [];
    relForm.items.forEach(function (it) {
      if (it.kind === 'browser') out.push({ kind: 'browser', file: it.file, targetRel: it.targetRel || it.name });
      else if (it.kind === 'browser-group') (it.files || []).forEach(function (f) { out.push({ kind: 'browser', file: f.file, targetRel: f.targetRel }); });
    });
    return out;
  }
  async function relNativeCreateItems() {
    var out = [];
    for (var i = 0; i < relForm.items.length; i++) {
      var it = relForm.items[i];
      if (it.kind === 'file' || it.kind === 'folder') {
        out.push({ kind: it.kind, path: it.path, name: it.name, targetRel: it.targetRel || it.name });
      } else if (it.kind === 'upload') {
        out.push({ kind: 'upload', name: it.name, targetRel: it.targetRel || it.name, data: await ReleaseFS.fileToBase64(it.file) });
      } else if (it.kind === 'browser') {
        out.push({ kind: 'upload', name: it.name, targetRel: it.targetRel || it.name, data: await ReleaseFS.fileToBase64(it.file) });
      } else if (it.kind === 'browser-group') {
        for (var j = 0; j < it.files.length; j++) {
          var f = it.files[j];
          out.push({ kind: 'upload', name: f.file.name, targetRel: f.targetRel, data: await ReleaseFS.fileToBase64(f.file) });
        }
      }
    }
    return out;
  }

  async function saveRelease() {
    if (!relForm || relForm.busy) return;
    var p = byId(D().projects || [], relForm.projectId);
    if (!p) { toast('请选择项目', 'warn'); return; }
    var prefix = relPrefix(relForm.prefix);
    if (!prefix) { toast('主版本号格式不正确，请填写如 V3.1 或 3.1', 'warn'); return; }
    if (!relForm.date || !/^\d{4}-\d{2}-\d{2}$/.test(relForm.date)) { toast('请选择发布日期', 'warn'); return; }
    if (!relForm.publisher.trim()) { toast('请填写发布人', 'warn'); return; }
    if (!relForm.description.trim()) { toast('请填写发布说明', 'warn'); return; }
    if (!relForm.items.length) { toast('请至少加入一个发布包文件', 'warn'); return; }
    if (!relCanUse()) { toast('发布包目录不可用，请先在设置中设置', 'warn'); return; }
    var dup = (D().releases || []).filter(function (rel) { return rel.projectId === p.id && rel.date === relForm.date; })[0];
    if (dup) {
      toast('该项目在 ' + relForm.date + ' 已有版本 ' + dup.version + '，请打开已有版本替换或追加文件', 'warn');
      openReleaseDrawer(dup.id);
      return;
    }
    var version = relVersion(prefix, relForm.date);
    var relPath = relProjectFolder(p) + '/' + version;
    var saveBtn = $('#relSave');
    relForm.busy = true;
    if (saveBtn) { saveBtn.disabled = true; saveBtn.innerHTML = '正在创建发布包…'; }
    try {
      var items = ReleaseFS.isNative() ? await relNativeCreateItems() : relBrowserCreateItems();
      var res = await ReleaseFS.create(relPath, items);
      var files = res.files || [];
      var rel = {
        id: Store.uid('rel'),
        projectId: p.id,
        prefix: prefix,
        version: version,
        date: relForm.date,
        publisher: relForm.publisher.trim(),
        description: relForm.description.trim(),
        relPath: relPath,
        fileCount: files.length,
        totalSize: files.reduce(function (s, f) { return s + (f.size || 0); }, 0),
        createdAt: Store.nowISO(),
        updatedAt: Store.nowISO(),
        replacements: []
      };
      try {
        await relWriteDocs(rel, files);
      } catch (e) {
        try { await ReleaseFS.remove(relPath, true); } catch (e2) { }
        throw new Error('发布包文件已写入，但 README 生成失败，已撤销本次创建：' + ((e && e.message) || e));
      }
      D().releases.push(rel);
      Store.scheduleSave();
      relForm = null;
      closeModal();
      renderAll();
      openReleaseDrawer(rel.id);
      toast('发布版本 ' + version + ' 已创建，README 已自动生成');
    } catch (e) {
      toast((e && e.message) || '创建发布包失败', 'warn');
      if (saveBtn) { saveBtn.disabled = false; saveBtn.innerHTML = icon('check', 15) + '创建发布包'; }
      relForm.busy = false;
    }
  }

  /* --------- 替换 / 追加文件 --------- */
  function openReleaseReplace(id, mode) {
    var rel = byId(D().releases || [], id);
    if (!rel) return;
    if (!relCanUse()) { toast('发布包目录不可用，请先在设置中设置', 'warn'); return; }
    relRep = {
      releaseId: id,
      mode: mode === 'append' ? 'append' : 'replace',
      items: [],
      scanning: false,
      busy: false,
      stamp: ReleaseFS.nowStamp()
    };
    showModal({
      title: (relRep.mode === 'append' ? '向 ' : '替换 ') + rel.version + (relRep.mode === 'append' ? ' 追加文件' : ' 的文件'),
      sub: relRep.mode === 'replace' ? '系统按文件名在发布包内检索目标路径；同名多路径需逐个选择，确认后才会写入' : '新文件直接加入 package 目录，不改动已有文件',
      xwide: true,
      body: '<div class="rel-modal-note rel-rep-note">' + icon('alert', 15) + '<div>' +
        (relRep.mode === 'replace'
          ? '只替换 <b>package</b> 内的文件。系统会先检索同名文件并列出所在路径；未找到同名文件时，可选择作为新文件追加。'
          : '追加的文件按原文件名保存到 package 根目录；如果需要保持子目录，请选择文件夹。') +
        '</div></div>' +
        '<div class="rel-files-actions rel-rep-pick"><button class="btn" data-act="rel-rep-pick-files">' + icon('plus', 15) + '选择文件</button>' +
        '<span class="card-sub">可一次选择多个文件；也可以直接拖进来</span></div>' +
        '<div class="rel-drop rel-drop-sm" id="relRepDrop"><div class="rel-drop-ico">' + icon('package', 20) + '</div><div><b>拖入要' + (relRep.mode === 'append' ? '追加' : '替换') + '的文件</b><span>选择后会先在发布包内检索路径</span></div></div>' +
        '<input type="file" id="relRepFileInput" multiple hidden>' +
        '<div id="relRepList" class="rel-rep-list"><div class="rel-item-empty">还没有选择文件</div></div>',
      foot: '<button class="btn" data-close="1">取消</button><button class="btn primary" id="relRepConfirm" disabled>' + icon('check', 15) + (relRep.mode === 'append' ? '确认追加' : '确认替换') + '</button>'
    });
    relBindRep();
  }
  function relBindRep() {
    var drop = $('#relRepDrop');
    if (drop) {
      ['dragenter', 'dragover'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); e.stopPropagation(); drop.classList.add('over'); }); });
      ['dragleave', 'dragend'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('over'); }); });
      drop.addEventListener('drop', function (e) {
        e.preventDefault(); drop.classList.remove('over');
        relCollectDrop(e.dataTransfer).then(function (its) { relRepAddItems(its); });
      });
    }
    var modalBody = $('#modalRoot .modal-body');
    if (modalBody) modalBody.addEventListener('paste', function (e) {
      var files = e.clipboardData && e.clipboardData.files ? Array.prototype.slice.call(e.clipboardData.files) : [];
      if (files.length) {
        e.preventDefault();
        relRepAddItems(files.map(function (f) { return { kind: ReleaseFS.isNative() ? 'upload' : 'browser', file: f, name: f.name, size: f.size || 0, targetRel: f.name }; }));
      }
    });
    var confirm = $('#relRepConfirm');
    if (confirm) confirm.onclick = relRepDo;
    var input = $('#relRepFileInput');
    if (input) input.onchange = function () {
      var files = Array.prototype.slice.call(input.files || []);
      input.value = '';
      if (!files.length) return;
      relRepAddItems(files.map(function (f) {
        return { kind: ReleaseFS.isNative() ? 'upload' : 'browser', file: f, name: f.name, size: f.size || 0, targetRel: f.name };
      }));
    };
    relRepRender();
  }
  function relRepAddItems(items) {
    if (!relRep) return;
    (items || []).forEach(function (it) {
      if (it.kind === 'browser-group') {
        (it.files || []).forEach(function (f) {
          relRep.items.push({ id: Store.uid('rf'), name: f.file.name, size: f.file.size || 0, file: f.file, path: '', targetRel: f.targetRel, choice: '', append: false });
        });
      } else {
        relRep.items.push({ id: Store.uid('rf'), name: it.name || (it.file && it.file.name) || '文件', size: it.size || 0, file: it.file || null, path: it.path || '', targetRel: it.targetRel || it.name, choice: '', append: false });
      }
    });
    relRepScan();
  }
  function relRepPickFiles() {
    if (!relRep) return;
    if (ReleaseFS.isNative()) {
      ReleaseFS.pickSources('files').then(function (j) {
        if (!j || !j.ok) return;
        relRepAddItems((j.paths || []).map(function (p) {
          return { kind: 'file', name: p.name, path: p.path, size: p.size || 0, targetRel: p.name };
        }));
      }).catch(function (e) { toast((e && e.message) || '选择文件失败', 'warn'); });
      return;
    }
    var input = $('#relRepFileInput');
    if (input) { input.value = ''; input.click(); }
  }
  function relRepScan() {
    if (!relRep) return;
    var rel = byId(D().releases || [], relRep.releaseId);
    if (!relDirOk(rel)) return;
    var names = relRep.items.map(function (x) { return x.name; });
    relRep.scanning = true;
    relRepRender();
    ReleaseFS.match(rel.relPath, names).then(function (j) {
      var m = j.matches || {};
      relRep.items.forEach(function (it) {
        var ms = m[it.name] || [];
        it.matches = ms;
        it.choice = '';
        it.append = false;
        if (relRep.mode === 'append') {
          it.append = true;
        } else if (ms.length === 1) {
          it.choice = ms[0].rel;
        } else if (ms.length === 0) {
          it.append = false;
        }
      });
      relRep.scanning = false;
      relRepRender();
    }).catch(function (e) {
      relRep.scanning = false;
      toast((e && e.message) || '检索同名文件失败', 'warn');
      relRepRender();
    });
  }
  function relDirOk(rel) { return !!rel; }
  function relRepRender() {
    var box = $('#relRepList');
    if (!box || !relRep) return;
    if (!relRep.items.length) {
      box.innerHTML = '<div class="rel-item-empty">还没有选择文件</div>';
      relRepValidate();
      return;
    }
    box.innerHTML = relRep.items.map(function (it) {
      var matches = it.matches || [];
      var body = '';
      if (relRep.mode === 'append') {
        body = '<div class="rel-rep-note">将追加到 <code>package/' + esc(it.targetRel) + '</code></div>';
      } else if (relRep.scanning && it.matches == null) {
        body = '<div class="rel-loading" style="padding:6px 0">正在检索路径…</div>';
      } else if (!matches.length) {
        body = '<div class="rel-rep-miss">' + icon('alert', 14) + '<span>未找到同名文件</span>' +
          '<label class="rel-check"><input type="checkbox" data-rep-append="' + it.id + '"' + (it.append ? ' checked' : '') + '> 作为新文件追加到 package/' + esc(it.targetRel) + '</label></div>';
      } else if (matches.length === 1) {
        body = '<label class="rel-rep-choice"><input type="radio" name="rep_' + it.id + '" data-rep-choice="' + it.id + '" value="' + esc(matches[0].rel) + '"' + (it.choice === matches[0].rel ? ' checked' : '') + '>' +
          '<span class="rel-rep-path">package/' + esc(matches[0].rel) + '</span><span class="rel-rep-size">' + fmtBytes(matches[0].size) + '</span></label>';
      } else {
        body = '<div class="rel-rep-multi"><div class="rel-rep-multi-tip">' + icon('alert', 14) + '同名文件有 ' + matches.length + ' 处，请选择要替换的位置</div>' +
          matches.map(function (m, mi) {
            var id = it.id + '_' + mi;
            return '<label class="rel-rep-choice"><input type="radio" name="rep_' + it.id + '" data-rep-choice="' + it.id + '" value="' + esc(m.rel) + '"' + (it.choice === m.rel ? ' checked' : '') + '>' +
              '<span class="rel-rep-path">package/' + esc(m.rel) + '</span><span class="rel-rep-size">' + fmtBytes(m.size) + '</span></label>';
          }).join('') + '</div>';
      }
      return '<div class="rel-rep-item"><div class="rel-rep-head"><span class="rel-item-ico">' + icon('file', 14) + '</span>' +
        '<span class="rel-rep-name">' + esc(it.name) + '</span><span class="rel-rep-size">' + fmtBytes(it.size || 0) + '</span>' +
        '<button class="icon-btn" data-act="rel-rep-rm" data-id="' + it.id + '" title="移除">' + icon('close', 13) + '</button></div>' + body + '</div>';
    }).join('');
    var list = $('#relRepList');
    if (list) {
      list.querySelectorAll('[data-rep-choice]').forEach(function (el) {
        el.onchange = function () {
          var self = this;
          var it = relRep.items.filter(function (x) { return x.id === self.getAttribute('data-rep-choice'); })[0];
          if (it) { it.choice = self.value; it.append = false; }
          relRepValidate();
        };
      });
      list.querySelectorAll('[data-rep-append]').forEach(function (el) {
        el.onchange = function () {
          var self = this;
          var it = relRep.items.filter(function (x) { return x.id === self.getAttribute('data-rep-append'); })[0];
          if (it) { it.append = self.checked; if (self.checked) it.choice = ''; }
          relRepRender();
        };
      });
    }
    relRepValidate();
  }
  function relRepValidate() {
    var btn = $('#relRepConfirm');
    if (!btn || !relRep) return;
    var ok = relRep.items.length > 0 && !relRep.scanning;
    if (relRep.mode === 'replace') {
      ok = ok && relRep.items.every(function (it) { return it.append || !!it.choice; });
    }
    btn.disabled = !ok;
  }
  async function relRepDo() {
    if (!relRep || relRep.busy) return;
    var rel = byId(D().releases || [], relRep.releaseId);
    if (!rel) return;
    var items = [];
    for (var i = 0; i < relRep.items.length; i++) {
      var it = relRep.items[i];
      var targetRel = it.append ? (it.targetRel || it.name) : it.choice;
      if (!targetRel) continue;
      var match = (it.matches || []).filter(function (m) { return m.rel === it.choice; })[0];
      var o = {
        kind: it.path ? 'file' : (ReleaseFS.isNative() ? 'upload' : 'browser'),
        name: it.name, targetRel: targetRel, append: !!it.append,
        beforeSize: match ? match.size : 0,
        path: it.path || '', file: it.file || null
      };
      if (ReleaseFS.isNative() && !it.path && it.file) o.data = await ReleaseFS.fileToBase64(it.file);
      items.push(o);
    }
    if (!items.length) { toast('没有可写入的文件', 'warn'); return; }
    var btn = $('#relRepConfirm');
    var repMode = relRep.mode;
    relRep.busy = true;
    if (btn) { btn.disabled = true; btn.innerHTML = '正在写入…'; }
    try {
      var res = await ReleaseFS.replace(rel.relPath, items, relRep.stamp, relRep.mode);
      var files = res.files || [];
      var replaced = res.replaced || items.map(function (x) {
        return { name: x.name, targetRel: x.targetRel, action: x.append ? 'add' : 'replace', beforeSize: x.beforeSize || 0, size: 0 };
      });
      rel.fileCount = files.length;
      rel.totalSize = files.reduce(function (s, f) { return s + (f.size || 0); }, 0);
      rel.lastReplaceAt = Store.nowISO();
      rel.updatedAt = Store.nowISO();
      rel.replacements = rel.replacements || [];
      rel.replacements.push({
        at: Store.nowISO(),
        user: defaultReporter() || rel.publisher || '',
        mode: relRep.mode,
        stamp: relRep.stamp,
        files: replaced
      });
      relFileCache[rel.id] = { files: files, totalSize: rel.totalSize };
      Store.scheduleSave();
      var docError = '';
      try { await relWriteDocs(rel, files); } catch (e) { docError = (e && e.message) || 'README 更新失败'; }
      relRep = null;
      closeModal();
      renderAll();
      openReleaseDrawer(rel.id);
      toast(docError ? '文件已写入，但 README 更新失败，可在详情页点「重建说明」重试' : (repMode === 'append' ? '文件已追加到发布包' : '发布包文件已替换'), docError ? 'warn' : 'ok');
    } catch (e) {
      toast((e && e.message) || '写入发布包失败', 'warn');
      relRep.busy = false;
      if (btn) { btn.disabled = false; btn.innerHTML = icon('check', 15) + (relRep.mode === 'append' ? '确认追加' : '确认替换'); }
    }
  }

  /* --------- 重建说明 / 删除 --------- */
  function relRegen(id) {
    var rel = byId(D().releases || [], id);
    if (!rel) return;
    if (!relCanUse()) { toast('发布包目录不可用', 'warn'); return; }
    toast('正在读取发布包并重建说明…');
    ReleaseFS.tree(rel.relPath).then(function (t) {
      var files = t.files || [];
      rel.fileCount = files.length;
      rel.totalSize = t.totalSize || 0;
      rel.updatedAt = Store.nowISO();
      relFileCache[id] = { files: files, totalSize: rel.totalSize };
      return relWriteDocs(rel, files).then(function () {
        Store.scheduleSave(); renderAll();
        toast('README.txt 与 release.json 已重建');
      });
    }).catch(function (e) { toast((e && e.message) || '重建说明失败', 'warn'); });
  }
  function relDelete(id) {
    var rel = byId(D().releases || [], id);
    if (!rel) return;
    showModal({
      title: '删除发布版本',
      body: '<div style="font-size:13px;color:var(--text-2);line-height:1.8">将删除发布记录 <b>' + esc(rel.version) + '</b>。' +
        '<div style="margin-top:12px;padding:10px 12px;background:var(--bg-2);border-radius:8px">' +
        '<label class="rel-check"><input type="checkbox" id="relDelFiles"> 同时删除本地发布包目录（不可恢复）</label>' +
        '<div style="font-size:12px;color:var(--muted);margin-top:6px">不勾选时只删除台账记录，发布包文件仍保留在本地。</div></div></div>',
      foot: '<button class="btn" data-close="1">取消</button><button class="btn danger" id="relDelOk">删除</button>'
    });
    $('#relDelOk').onclick = async function () {
      var delFiles = $('#relDelFiles') && $('#relDelFiles').checked;
      var btn = $('#relDelOk');
      btn.disabled = true;
      try {
        if (delFiles) await ReleaseFS.remove(rel.relPath, true);
        D().releases = D().releases.filter(function (x) { return x.id !== rel.id; });
        delete relFileCache[rel.id];
        Store.scheduleSave(); closeModal();
        if (ui.drawerRelease === rel.id) closeDrawer();
        renderAll();
        toast(delFiles ? '发布记录与本地发布包已删除' : '发布记录已删除，发布包文件仍保留');
      } catch (e) {
        btn.disabled = false;
        toast((e && e.message) || '删除发布包失败', 'warn');
      }
    };
  }

  /* --------- 设置页：发布包目录 --------- */
  function relRootCardHtml() {
    var info = relInfoCache || ReleaseFS.infoCache;
    var native = ReleaseFS.isNative();
    if (!info || !info.loaded || info.native !== native) refreshRelInfo(true);
    if (!info || !info.loaded) return '<div class="card section"><div class="card-head"><div class="card-title">发布包存储</div><span class="badge gray">读取中</span></div><div class="card-body"><div class="rel-loading">正在读取发布目录…</div></div></div>';
    var ok = relCanUse(info);
    var html = '<div class="card section"><div class="card-head"><div class="card-title">发布包存储</div>' +
      '<span class="badge ' + (ok ? 'green' : 'amber') + '">' + (ok ? '可用' : '未设置或不可写') + '</span></div><div class="card-body">';
    if (native) {
      html += '<div class="kv"><span class="k">发布包根目录</span><span class="v" style="word-break:break-all">' + esc(info.root || '—') + '</span></div>' +
        '<div class="kv"><span class="k">目录类型</span><span class="v">桌面版本机目录 · 可打开资源管理器</span></div>' +
        '<div class="rel-root-form"><input class="input" id="relRootInput" value="' + esc(info.root || '') + '" placeholder="例如 E:\\工作计划\\工作台\\发布版本">' +
        '<button class="btn" data-act="rel-root-pick">' + icon('folder', 15) + '选择目录</button>' +
        '<button class="btn primary" data-act="rel-root-save">' + icon('check', 15) + '保存路径</button></div>';
    } else {
      html += '<div class="kv"><span class="k">发布包目录</span><span class="v">' + (info.name ? esc(info.name) + '（浏览器授权目录）' : (info.configured ? '已授权目录' : '—')) + '</span></div>' +
        '<div class="kv"><span class="k">目录类型</span><span class="v">浏览器授权 · 只能复制路径，不能打开资源管理器</span></div>' +
        '<div class="rel-root-form"><button class="btn primary" data-act="rel-root-pick">' + icon('folder', 15) + (info.configured ? '重新选择并授权' : '选择并授权发布包目录') + '</button></div>';
    }
    if (info.error) html += '<div class="rel-root-error">' + icon('alert', 14) + '<span>' + esc(info.error) + '</span></div>';
    html += '<div class="rel-root-note">发布包只保存在本机独立目录，不写入 <code class="code-chip">data</code>，也不参与百度网盘云备份。换电脑时如需迁移，请把发布包目录与 data 目录分别复制。</div>';
    return html + '</div></div>';
  }
  function relRootPick() {
    ReleaseFS.pickRoot().then(function (info) {
      relInfoCache = info;
      toast('发布包目录已更新：' + (info.name || info.root || ''));
      if (ui.page === 'settings') renderSettings();
      if (ui.page === 'releases') renderReleases();
      renderTopActions();
    }).catch(function (e) {
      if (String((e && e.message) || '').indexOf('cancel') >= 0 || String((e && e.name) || '') === 'AbortError') return;
      toast((e && e.message) || '设置发布目录失败', 'warn');
    });
  }
  function relRootSave() {
    var input = $('#relRootInput');
    if (!input) return;
    ReleaseFS.setRoot(input.value.trim()).then(function (info) {
      relInfoCache = info;
      toast('发布包目录已保存：' + (info.root || ''));
      renderSettings();
      if (ui.page === 'releases') renderReleases();
      renderTopActions();
    }).catch(function (e) { toast((e && e.message) || '保存发布目录失败', 'warn'); });
  }

  function renderNotes() {
    if (ui.notes.noteId && !noteOf(ui.notes.noteId)) { ui.notes.noteId = null; ui.notes.editing = false; }
    if (ui.notes.folderId && !noteFolderOf(ui.notes.folderId)) ui.notes.folderId = null;
    var html = '<div class="notes-shell">' +
      '<div class="notes-tree card">' +
      '<div class="nt-head"><div class="nt-title">目录 <span class="nt-count" id="noteTreeCount"></span></div>' +
      '<div class="nt-tools"><button class="mini-btn" id="ntNewFolder" title="新建目录">' + icon('plus', 15) + '</button></div></div>' +
      '<div class="nt-search"><span class="nt-search-ico">' + icon('search', 15) + '</span>' +
      '<input id="noteSearch" class="nt-search-input" placeholder="搜索标题或正文…" value="' + esc(ui.notes.query) + '">' +
      '<button class="nt-search-clear" id="noteSearchClear" title="清空" style="visibility:' + (ui.notes.query ? 'visible' : 'hidden') + '">' + icon('close', 13) + '</button></div>' +
      '<div class="nt-body" id="noteTreeBody"></div>' +
      '<div class="nt-foot">' + icon('search', 12) + '<span>搜索结果会自动高亮，右键可管理目录</span></div>' +
      '</div>' +
      '<div class="notes-main card" id="notesPane"></div>' +
      '</div>';
    $('#page-notes').innerHTML = html;
    notesBindShell();
    notesRefreshTree();
    notesRenderPane(false);
    notesFitShell();
  }

  function notesGlobalPaste(e) {
    if (!ui.notes.editing || !e.target || e.target.id !== 'noteEditor') return;
    var items = e.clipboardData && e.clipboardData.items;
    if (!items) return;
    for (var i = 0; i < items.length; i++) {
      if (items[i].type && items[i].type.indexOf('image/') === 0) {
        var f = items[i].getAsFile();
        if (f) { e.preventDefault(); notesInsertImageFile(f); return; }
      }
    }
  }

  /* ---------------- 统计分析 ---------------- */
  function periodRange(mode, period) {
    if (mode === 'month') {
      var parts = (period || '').split('-');
      var y = +parts[0], m = +parts[1];
      var last = new Date(y, m, 0).getDate();
      return { start: y + '-' + pad(m) + '-01', end: y + '-' + pad(m) + '-' + pad(last), label: y + ' 年 ' + m + ' 月' };
    }
    return { start: period + '-01-01', end: period + '-12-31', label: period + ' 年' };
  }
  function inRange(d, rg) { return !!d && d >= rg.start && d <= rg.end; }
  function reqEventDates(r) {
    var out = [];
    if (r.proposeDate) out.push(r.proposeDate);
    (r.timeline || []).forEach(function (t) { if (t.date) out.push(t.date); });
    if (r.estimate && r.estimate.at) out.push(String(r.estimate.at).slice(0, 10));
    if (r.estimate && r.estimate.endDate) out.push(r.estimate.endDate);
    if (r.complete && r.complete.date) out.push(r.complete.date);
    if (r.deliver && r.deliver.date) out.push(r.deliver.date);
    return out;
  }
  function reqHasActivity(r, rg) {
    return reqEventDates(r).some(function (d) { return inRange(d, rg); });
  }
  function workloadAttrDate(r) {
    if (r.deliver && r.deliver.date) return r.deliver.date;
    if (r.complete && r.complete.date) return r.complete.date;
    if (r.estimate && r.estimate.endDate) return r.estimate.endDate;
    return r.proposeDate;
  }

  /* ---------------- 日报 / 实际工时 ---------------- */
  function hoursPerDay() {
    return (D().settings && +D().settings.hoursPerDay) || 8;
  }
  function worklogsOf(reqId) {
    return (D().worklogs || []).filter(function (w) { return w.reqId === reqId; })
      .sort(function (a, b) { return a.date < b.date ? -1 : (a.date > b.date ? 1 : 0); });
  }
  function logsOnDate(date) {
    return (D().worklogs || []).filter(function (w) { return w.date === date; });
  }
  function actualHoursOf(reqId) {
    return worklogsOf(reqId).reduce(function (s, w) { return s + (+w.hours || 0); }, 0);
  }
  function plannedHours(r) {
    return (r.estimate && +r.estimate.workload) ? +r.estimate.workload * hoursPerDay() : null;
  }
  function plannedDays(r) {
    if (!r.estimate || !r.estimate.startDate || !r.estimate.endDate) return null;
    return diffDays(r.estimate.startDate, r.estimate.endDate) + 1;
  }
  /* 开发周期：首条日报 → 最后一条日报（若已完成/交付，取较晚的完成或交付日期），含头尾 */
  function cycleOf(r) {
    var ls = worklogsOf(r.id);
    if (!ls.length) return null;
    var start = ls[0].date;
    var end = ls[ls.length - 1].date;
    if (r.complete && r.complete.date && r.complete.date > end) end = r.complete.date;
    if (r.deliver && r.deliver.date && r.deliver.date > end) end = r.deliver.date;
    return {
      start: start, end: end, logs: ls,
      days: diffDays(start, end) + 1,
      activeDays: Array.from(new Set(ls.map(function (w) { return w.date; }))).length,
      hours: ls.reduce(function (s, w) { return s + (+w.hours || 0); }, 0)
    };
  }
  function fmtHours(h) {
    if (h == null) return '—';
    return (Math.round(h * 10) / 10) + ' h';
  }
  function isOpenReq(r) { return ['recorded', 'assessed', 'running'].indexOf(r.status) >= 0; }
  /* 可填报日报：必须已开始实施；已完成 / 已交付仍可补录历史日报 */
  function canLogReq(r) {
    return !!r && ['running', 'completed', 'delivered'].indexOf(r.status) >= 0;
  }

  /* 日报下拉排序：进行中按计划完成日期靠前，其余按最近 30 天日报工时优先 */
  function planEndOf(r) {
    return (r && r.estimate && r.estimate.endDate) || '';
  }
  function recentHoursMap(days) {
    var from = Store.addDays(today(), -(days - 1));
    var map = {};
    (D().worklogs || []).forEach(function (w) {
      if (String(w.date || '') < from) return;
      map[w.reqId] = (map[w.reqId] || 0) + (+w.hours || 0);
    });
    return map;
  }
  function sortDailyReqs(list) {
    var recent = recentHoursMap(30);
    return list.slice().sort(function (a, b) {
      var oa = a.status === 'running' ? 0 : 1;
      var ob = b.status === 'running' ? 0 : 1;
      if (oa !== ob) return oa - ob;
      var ha = recent[a.id] || 0, hb = recent[b.id] || 0;
      if (oa === 0) {
        /* 进行中：计划完成日期升序（无计划排最后），同日期按近期工时降序 */
        var ea = planEndOf(a) || '9999-99-99';
        var eb = planEndOf(b) || '9999-99-99';
        if (ea !== eb) return ea < eb ? -1 : 1;
        if (ha !== hb) return hb - ha;
      } else {
        /* 已完成 / 已交付：近期有日报的优先，按工时降序；都没日报按计划完成日期倒序 */
        if ((ha > 0) !== (hb > 0)) return ha > 0 ? -1 : 1;
        if (ha !== hb) return hb - ha;
        var ea2 = planEndOf(a), eb2 = planEndOf(b);
        if (ea2 !== eb2) return ea2 > eb2 ? -1 : 1;
      }
      return String(a.no || '') < String(b.no || '') ? -1 : 1;
    });
  }

  /* ---------------- 人员与默认值 ---------------- */
  function peopleOf() { return D().people || []; }
  function personLabel(p) { return p ? (p.dept ? p.dept + ' · ' + p.name : p.name) : ''; }
  function personValue(p) { return p ? (p.dept ? p.name + '（' + p.dept + '）' : p.name) : ''; }
  function personIdOf(str) {
    if (!str) return '';
    var name = String(str).replace(/[（(].*?[)）]/g, '').trim();
    var hit = peopleOf().filter(function (p) { return p.name === name; })[0];
    return hit ? hit.id : '';
  }
  function personById(id) {
    return peopleOf().filter(function (p) { return p.id === id; })[0] || null;
  }
  function addPerson(dept, name) {
    var exist = peopleOf().filter(function (p) { return p.name === name && p.dept === dept; })[0];
    if (exist) return exist;
    var p = { id: Store.uid('m'), dept: (dept || '').trim(), name: (name || '').trim() };
    D().people.push(p);
    Store.scheduleSave();
    return p;
  }
  function appendPersonOption(sel, p) {
    if (!sel) return;
    var manual = null;
    for (var i = 0; i < sel.options.length; i++) if (sel.options[i].value === '__manual') manual = sel.options[i];
    var o = document.createElement('option');
    o.value = p.id; o.textContent = personValue(p);
    if (manual) sel.insertBefore(o, manual); else sel.appendChild(o);
    sel.value = p.id;
  }
  function appendComboItem(id, p) {
    var root = document.querySelector('.combo[data-combo="' + id + '"]');
    if (!root) return;
    var label = personValue(p);
    var menu = root.querySelector('.combo-menu');
    var item = menu.querySelector('.combo-item[data-v="' + p.id + '"]');
    if (!item) {
      item = document.createElement('div');
      item.className = 'combo-item';
      item.setAttribute('data-v', p.id);
      item.setAttribute('data-label', label);
      item.textContent = label;
      var manualItem = menu.querySelector('.combo-item[data-v="__manual"]');
      menu.insertBefore(item, manualItem || menu.querySelector('.combo-empty'));
    }
    var hidden = root.querySelector('#' + id);
    hidden.value = p.id;
    root.querySelector('.combo-input').value = label;
    closeCombos(root);
    hidden.dispatchEvent(new Event('change', { bubbles: true }));
  }
  function personNames() { return peopleOf().map(function (p) { return p.name; }); }
  function defaultReporter() { return (D().settings && D().settings.defaultReporter) || ''; }
  function estimateOwner(r) {
    if (!r || !r.estimate) return '';
    return r.estimate.owner || ((r.estimate.items || [])[0] || {}).owner || '';
  }
  function defaultOwner() { return (D().settings && D().settings.defaultOwner) || ''; }
  function datalistPeople(bare) {
    var id = bare ? 'dlBarePeople' : 'dlPeople';
    return '<datalist id="' + id + '">' + peopleOf().map(function (p) {
      return '<option value="' + esc(p.name) + '">' + esc(p.dept) + '</option>';
    }).join('') + '</datalist>';
  }
  function latestLogOf(r) {
    var ls = worklogsOf(r.id);
    return ls.length ? ls[ls.length - 1] : null;
  }
  /* 年度维护需求：全年持续，不按天排班 */
  function isMaintenanceReq(r) {
    if (!r) return false;
    if (r.kind === 'maintenance' || r.maintenanceYear) return true;
    var e = r.estimate || {};
    if (!e.startDate || !e.endDate) return false;
    var s = String(e.startDate).slice(0, 10), en = String(e.endDate).slice(0, 10);
    return /维护/.test(String(r.name || '')) && s.slice(5) === '01-01' && en.slice(5) === '12-31' && s.slice(0, 4) === en.slice(0, 4);
  }
  function maintenanceYearOf(r) {
    if (!r) return 0;
    if (r.maintenanceYear) return +r.maintenanceYear;
    if (r.estimate && r.estimate.startDate) return +String(r.estimate.startDate).slice(0, 4);
    return 0;
  }
  /* ---------------- 维护专项（只做日报归类，不评估、不排期） ---------------- */
  var MAINT_DEFAULT = '日常维护（非专项）';
  function ensureSpecials(r) {
    if (!r) return [];
    if (!Array.isArray(r.specials)) r.specials = [];
    return r.specials;
  }
  function activeSpecials(r) {
    return ensureSpecials(r).filter(function (s) { return s && s.active !== false; });
  }
  function specialById(r, sid) {
    if (!sid) return null;
    return ensureSpecials(r).filter(function (s) { return s.id === sid; })[0] || null;
  }
  /* 日报上的专项名：优先取填报时的快照，其次按 id 找当前名，都没有就是日常维护 */
  function specialNameOfLog(w, r) {
    if (!w) return MAINT_DEFAULT;
    if (w.specialName) return w.specialName;
    if (w.specialId) {
      var s = specialById(r, w.specialId);
      if (s) return s.name;
    }
    return MAINT_DEFAULT;
  }
  function specialOptionsHtml(r, curId) {
    var list = [{ id: '', name: MAINT_DEFAULT }];
    activeSpecials(r).forEach(function (s) { list.push({ id: s.id, name: s.name }); });
    if (curId && !list.some(function (x) { return x.id === curId; })) {
      var sp = specialById(r, curId);
      if (sp) list.push({ id: sp.id, name: sp.name + '（已停用）' });
    }
    return list.map(function (x) {
      return '<option value="' + esc(x.id) + '"' + (x.id === (curId || '') ? ' selected' : '') + '>' + esc(x.name) + '</option>';
    }).join('') + '<option value="__new">＋ 新建专项…</option>';
  }
  function specialFieldHtml(wrapId, selId) {
    return '<div class="field span2" id="' + wrapId + '" hidden><label>维护专项</label>' +
      '<select class="select" id="' + selId + '"></select>' +
      '<span class="hint">维护需求专用：只用于把日报归类，默认「' + MAINT_DEFAULT + '」，不影响评估与排期</span></div>';
  }
  /* 需求切换时刷新专项下拉；普通需求整块隐藏 */
  function refreshSpecialField(r, wrapEl, selEl, curId) {
    if (!wrapEl || !selEl) return;
    var isM = isMaintenanceReq(r);
    wrapEl.hidden = !isM;
    if (!isM) { selEl.innerHTML = ''; return; }
    selEl.innerHTML = specialOptionsHtml(r, curId);
  }

  function maintOwnerOf(r) {
    if (!r) return '';
    if (r.estimate && r.estimate.owner) return r.estimate.owner;
    var t = (r.timeline || [])[0];
    return (t && t.person) || r.proposer || '';
  }
  /* 维护汇总：总工时、折人天、日报数、专项构成（不出现进度与完成度） */
  function maintSummary(r, year) {
    var ls = worklogsOf(r.id);
    if (year) ls = ls.filter(function (w) { return String(w.date || '').slice(0, 4) === String(year); });
    var hpd = hoursPerDay();
    var hours = 0, bySpecial = {}, order = [];
    ls.forEach(function (w) {
      var h = +w.hours || 0;
      hours += h;
      var nm = specialNameOfLog(w, r);
      if (!bySpecial[nm]) { bySpecial[nm] = { name: nm, hours: 0, count: 0, last: '' }; order.push(nm); }
      bySpecial[nm].hours += h;
      bySpecial[nm].count++;
      if (!bySpecial[nm].last || String(w.date) > bySpecial[nm].last) bySpecial[nm].last = String(w.date);
    });
    var rows = order.map(function (k) { return bySpecial[k]; }).sort(function (a, b) { return b.hours - a.hours; });
    return {
      hours: hours,
      manDays: Math.round(hours / hpd * 10) / 10,
      count: ls.length,
      months: Array.from(new Set(ls.map(function (w) { return String(w.date || '').slice(0, 7); }))).length,
      specials: rows,
      specialCount: rows.filter(function (x) { return x.name !== MAINT_DEFAULT; }).length
    };
  }
  function defaultLogDate(reqId) {
    var r = byId(D().requirements, reqId);
    if (!r) return today();
    /* 维护需求全年持续，日期不按评估或上一条记录推算 */
    if (isMaintenanceReq(r)) return today();
    var ls = worklogsOf(reqId);
    if (ls.length) {
      var last = ls[ls.length - 1].date;
      return Store.addWorkdays(Store.addDays(last, 1), 1);
    }
    if (r.estimate && r.estimate.startDate) return Store.addWorkdays(r.estimate.startDate, 1);
    return today();
  }
  function defaultLogTimes(date, person) {
    var cfg = Store.workTime();
    var start = cfg.amStart;
    var latest = -1;
    var who = personKey(person || defaultReporter());
    (D().worklogs || []).forEach(function (w) {
      if (w.date !== date) return;
      if (who && personKey(w.person) !== who) return;
      var e = Store.timeToMin(w.endTime);
      if (e != null && e > latest) latest = e;
    });
    if (latest >= 0) start = tpClock(latest);
    var amEnd = Store.timeToMin(cfg.amEnd), pmStart = Store.timeToMin(cfg.pmStart);
    var sm = Store.timeToMin(start);
    if (amEnd != null && pmStart != null && pmStart > amEnd && sm != null && sm >= amEnd && sm < pmStart) {
      start = tpClock(pmStart);
    }
    var end = Store.addWorkHours(start, 1) || tpClock((Store.timeToMin(start) || 0) + 60);
    return { start: start, end: end };
  }
  /* 同一填报人同一天的时间段不能重叠；跨需求、跨项目统一判断 */
  function timeConflicts(date, person, start, end, excludeId) {
    var s = Store.timeToMin(start), e = Store.timeToMin(end);
    var who = personKey(person || '');
    if (!date || s == null || e == null || e <= s || !who) return [];
    return (D().worklogs || []).filter(function (w) {
      if (w.id === excludeId || w.date !== date) return false;
      if (personKey(w.person) !== who) return false;
      var ws = Store.timeToMin(w.startTime), we = Store.timeToMin(w.endTime);
      if (ws == null || we == null || we <= ws) return false;
      return s < we && ws < e;
    }).sort(function (a, b) { return (a.startTime || '') < (b.startTime || '') ? -1 : 1; });
  }
  function conflictHtml(conflicts) {
    if (!conflicts.length) return '';
    return '<div class="cf-title">该时间段与已有日报冲突</div><ul>' + conflicts.map(function (w) {
      var r = byId(D().requirements, w.reqId);
      var p = r ? projectOf(r) : null;
      return '<li><b>' + esc(w.startTime || '') + '–' + esc(w.endTime || '') + '</b>' +
        '<span>' + esc(r ? r.name : '未关联需求') + (p ? ' · ' + esc(p.name) : '') + '</span>' +
        '<em>' + fmtHours(w.hours) + '</em></li>';
    }).join('') + '</ul><div class="cf-tip">同一填报人同一天的时间段不能重叠，请调整开始或结束时间。</div>';
  }
  function renderConflictBox(el, conflicts) {
    if (!el) return false;
    if (!conflicts.length) {
      el.hidden = true;
      el.innerHTML = '';
      return false;
    }
    el.innerHTML = conflictHtml(conflicts);
    el.hidden = false;
    return true;
  }
  function personKey(name) {
    return String(name || '').trim().replace(/[（(][^）)]*[）)]\s*$/, '').trim();
  }
  function personFullName(name) {
    var n = String(name || '').trim();
    if (!n) return '';
    var p = peopleOf().filter(function (x) { return x.name === n; })[0];
    return p ? personValue(p) : n;
  }
  function maintenanceReqOf(pid, year) {
    var start = year + '-01-01', end = year + '-12-31';
    return (D().requirements || []).filter(function (r) {
      if (r.projectId !== pid || !isMaintenanceReq(r)) return false;
      if (maintenanceYearOf(r) === +year) return true;
      return !!(r.estimate && r.estimate.startDate <= end && r.estimate.endDate >= start);
    })[0] || null;
  }

  function renderDaily() {
    var d = ui.daily;
    var rs = D().requirements;
    if (d.reqId && !canLogReq(byId(rs, d.reqId))) { d.reqId = ''; d.reqChosen = false; }
    var loggableReqs = rs.filter(canLogReq);
    var openReqs = loggableReqs.filter(isOpenReq);
    if (d.showAll) openReqs = loggableReqs.slice();
    openReqs = sortDailyReqs(openReqs);
    /* 默认带出：计划最紧的进行中需求（只自动选一次，用户清空后不再强行选回） */
    if (!d.reqId && !d.autoPicked && openReqs.length) {
      var defReq = openReqs.filter(function (r) { return r.status === 'running' && !isMaintenanceReq(r); })[0]
        || openReqs.filter(function (r) { return r.status === 'running'; })[0];
      if (defReq) {
        d.reqId = defReq.id;
        d.autoPicked = true;
        d.reqChosen = true;
      }
    }
    var dayLogs = logsOnDate(d.date).slice().sort(function (a, b) {
      return (a.createdAt || '') < (b.createdAt || '') ? -1 : 1;
    });
    var dayHours = dayLogs.reduce(function (s, w) { return s + (+w.hours || 0); }, 0);
    var autoTimes = defaultLogTimes(d.date, d.person || defaultReporter());

    /* 近 7 天工时 */
    var weekStart = Store.addDays(d.date, -6);
    var weekHours = (D().worklogs || []).filter(function (w) { return w.date >= weekStart && w.date <= d.date; })
      .reduce(function (s, w) { return s + (+w.hours || 0); }, 0);
    var todayTotal = logsOnDate(today()).reduce(function (s, w) { return s + (+w.hours || 0); }, 0);
    var progressReqs = openReqs.filter(function (r) { return !isMaintenanceReq(r); });
    var unlogged = progressReqs.filter(function (r) { return logsOnDate(today()).every(function (w) { return w.reqId !== r.id; }); });

    var html = '<div class="toolbar">' +
      '<div class="field" style="flex-direction:row;align-items:center;gap:8px">' +
      '<label style="font-size:12.5px;color:var(--sub);margin:0">日期</label>' +
      '<input type="text" data-picker="date" class="input" id="dlyDate" value="' + esc(d.date) + '" style="width:150px"></div>' +
      '<div class="field" style="flex-direction:row;align-items:center;gap:8px">' +
      '<label style="font-size:12.5px;color:var(--sub);margin:0">填报人</label>' +
      '<input class="input" id="dlyPerson" list="dlBarePeople" value="' + esc(d.person || defaultReporter()) + '" placeholder="姓名" style="width:120px">' + datalistPeople(true) + '</div>' +
      '<div class="seg" id="dlyScope"><button data-scope="open" class="' + (d.showAll ? '' : 'active') + '">进行中</button><button data-scope="all" class="' + (d.showAll ? 'active' : '') + '" title="含已完成 / 已交付，可补录日报">全部可填</button></div>' +
      '<div class="spacer"></div>' +
      '<span class="pill">当日工时 <b>' + fmtHours(dayHours) + '</b></span>' +
      '<span class="pill">近 7 天 <b>' + fmtHours(weekHours) + '</b></span>' +
      '<span class="pill">折算 <b>' + (Math.round(dayHours / hoursPerDay() * 10) / 10) + '</b> 人天</span>' +
      '</div>';

    /* 填写区 */
    html += '<div class="card section"><div class="card-head"><div class="card-title">填写日报</div>' +
      '<span class="card-sub">按天记录做了什么、投入多少工时；同一填报人一天可填多段，时段跨项目统一接续</span></div><div class="card-body">';
    if (!openReqs.length) {
      html += emptyBox('暂无可填报的需求', '需求需先完成评估并点击「开始实施」，才能选择并填写日报；已完成 / 已交付可在「全部可填」中补录');
    } else {
      html += '<div class="form-grid">' +
        '<div class="field span2"><label>对应需求<span class="req">*</span></label>' +
        comboBox('dlyReq', [{ v: '', l: '请选择需求' }].concat(openReqs.map(function (r) {
          var p = projectOf(r);
          var act = actualHoursOf(r.id);
          return { v: r.id, l: r.no + ' · ' + r.name + (act ? '（已填 ' + (Math.round(act * 10) / 10) + 'h）' : '') + '　' + (p ? p.name : '') };
        })), d.reqId, '输入需求编号 / 名称 / 项目搜索') +
        '<span class="hint">仅显示已开始实施的需求；未评估 / 未开始的需求需先评估并点「开始实施」</span></div>' +
        specialFieldHtml('dlySpecialWrap', 'dlySpecial') +
        '<div class="field"><label>开始时间<span class="req">*</span></label>' +
        '<input type="text" data-picker="time" class="input" id="dlyStart" value="' + esc(autoTimes.start) + '">' +
        '<span class="hint">已按当天已占用时段自动接续，不分项目，可修改</span></div>' +
        '<div class="field"><label>结束时间<span class="req">*</span></label>' +
        '<input type="text" data-picker="time" class="input" id="dlyEnd" value="' + esc(autoTimes.end) + '"></div>' +
        '<div class="field"><label>本次工时</label>' +
        '<input type="number" min="0.5" step="0.5" class="input" id="dlyHours" placeholder="可填工时反推结束时间">' +
        '<span class="hint" id="dlyHoursHint">按时间段自动计算，扣除午休；也可填工时反推结束时间</span></div>' +
        '<div class="field"><label>快捷填写</label><div style="display:flex;gap:6px;flex-wrap:wrap">' +
        [1, 2, 4, 6, 8].map(function (h) { return '<button class="btn sm" data-act="quick-hours" data-h="' + h + '">' + h + 'h</button>'; }).join('') +
        '</div></div>' +
        '<div class="field span2"><label>今天做了什么<span class="req">*</span></label>' +
        '<textarea class="textarea" id="dlyContent" style="min-height:86px" placeholder="例如：完成批量录入核心逻辑，扫码去重与数量累加已联调通过；明日计划接入促销优惠提示"></textarea></div>' +
        '</div>' +
        '<div class="conflict-box" id="dlyConflict" hidden></div>' +
        '<div style="display:flex;align-items:center;gap:8px;margin-top:14px">' +
        '<button class="btn primary" data-act="save-daily">' + icon('check', 15) + '保存日报</button>' +
        '<button class="btn" data-act="save-daily" data-keep="1">保存并继续填写</button>' +
        '<span style="font-size:12px;color:var(--muted)">保存后自动累计到该需求的实际工时</span></div>';
    }
    html += '</div></div>';

    /* 当日记录 */
    html += '<div class="card section"><div class="card-head"><div class="card-title">' + esc(d.date) + ' 的记录 <span class="count">' + dayLogs.length + ' 条 · ' + fmtHours(dayHours) + '</span></div>' +
      '<span class="card-sub">' + (dayLogs.length ? '可修改或删除' : '当日暂无填报') + '</span></div><div class="card-body" style="padding-top:0">';
    if (!dayLogs.length) html += emptyBox('当日还没有日报', '填写上面的表单即可记录');
    else {
      html += '<div class="table-wrap" style="box-shadow:none;border:none"><table class="tbl"><thead><tr>' +
        '<th style="min-width:220px">需求</th><th>工作内容</th><th style="width:118px">时段</th><th style="width:80px">工时</th><th style="width:90px">填报人</th><th style="width:122px"></th></tr></thead><tbody>';
      dayLogs.forEach(function (w) {
        var r = byId(rs, w.reqId);
        var p = r ? projectOf(r) : null;
        html += '<tr>' +
          '<td><div class="t-name" style="font-size:12.5px" data-act="open-req" data-id="' + w.reqId + '">' + esc(r ? r.name : '（需求已删除）') + '</div>' +
          '<div class="t-sub">' + esc(r ? r.no : '') + (p ? ' · ' + esc(p.name) : '') +
          (r && isMaintenanceReq(r) ? ' · <span style="color:#2158d8">' + esc(specialNameOfLog(w, r)) + '</span>' : '') + '</div></td>' +
          '<td style="font-size:12.5px;color:var(--text-2);line-height:1.6">' + esc(w.content) + '</td>' +
          '<td class="num" style="font-size:12.5px;color:var(--sub);white-space:nowrap">' + (w.startTime && w.endTime ? esc(w.startTime) + '–' + esc(w.endTime) : '—') + '</td>' +
          '<td class="num"><b>' + fmtHours(w.hours) + '</b></td>' +
          '<td style="font-size:12.5px;color:var(--sub)">' + esc(w.person || '—') + '</td>' +
          '<td class="right"><div class="row-actions"><button class="btn sm" data-act="edit-worklog" data-id="' + w.id + '">' + icon('edit', 13) + '编辑</button>' +
          '<button class="icon-btn" style="width:26px;height:26px" data-act="del-worklog" data-id="' + w.id + '" title="删除">' + icon('trash', 13) + '</button></div></td>' +
          '</tr>';
      });
      html += '</tbody></table></div>';
    }
    html += '</div></div>';

    /* 未完成需求工时进度 */
    var rows = progressReqs.filter(function (r) { return r.estimate || worklogsOf(r.id).length; })
      .sort(function (a, b) { return actualHoursOf(b.id) - actualHoursOf(a.id); });
    html += '<div class="card section"><div class="card-head"><div class="card-title">进行中需求的工时进度</div>' +
      '<span class="card-sub">今日已填 ' + (progressReqs.length - unlogged.length) + ' / ' + progressReqs.length + ' 个需求</span></div><div class="card-body" style="padding-top:0">';
    if (!rows.length) html += emptyBox('暂无工时数据', '需求开始实施并填写日报后显示');
    else {
      html += '<div class="table-wrap" style="box-shadow:none;border:none"><table class="tbl"><thead><tr>' +
        '<th style="min-width:230px">需求</th><th>项目</th><th>评估</th><th>实际</th><th style="min-width:150px">进度</th><th>填报天数</th><th>开发周期</th><th style="width:76px"></th></tr></thead><tbody>';
      rows.forEach(function (r) {
        var p = projectOf(r);
        var act = actualHoursOf(r.id);
        var plan = plannedHours(r);
        var pct = plan ? Math.min(100, Math.round(act / plan * 100)) : 0;
        var cls = !plan ? '' : (act > plan ? 'danger' : (pct >= 80 ? 'warn' : ''));
        var cyc = cycleOf(r);
        var todayLogged = logsOnDate(d.date).some(function (w) { return w.reqId === r.id; });
        html += '<tr>' +
          '<td><div class="t-name" data-act="open-req" data-id="' + r.id + '">' + esc(r.name) + (isMaintenanceReq(r) ? ' <span class="badge blue">年度维护</span>' : '') + '</div>' +
          '<div class="t-sub">' + esc(r.no) + ' · ' + (REQ_ST[r.status] || {}).l + (todayLogged ? ' · <span style="color:var(--green)">当日已填</span>' : '') + '</div></td>' +
          '<td style="font-size:12.5px;color:var(--sub)">' + esc(p ? p.name : '—') + '</td>' +
          '<td class="num">' + (plan ? fmtHours(plan) : '—') + '</td>' +
          '<td class="num"><b>' + fmtHours(act) + '</b></td>' +
          '<td><div class="prog" style="height:6px"><div class="bar ' + cls + '" style="width:' + pct + '%"></div></div>' +
          '<div style="font-size:11px;color:var(--muted);margin-top:3px">' + (plan ? pct + '% · ' + (act > plan ? '超估 ' + fmtHours(act - plan) : '剩余 ' + fmtHours(plan - act)) : '未评估') + '</div></td>' +
          '<td class="num">' + (cyc ? cyc.activeDays + ' 天' : '—') + '</td>' +
          '<td class="num">' + (cyc ? cyc.days + ' 天' : '—') + '</td>' +
          '<td class="right"><button class="btn sm" data-act="log-for" data-id="' + r.id + '">填写</button></td></tr>';
      });
      html += '</tbody></table></div>';
    }
    html += '</div></div>';

    $('#page-daily').innerHTML = html;

    var dd = $('#dlyDate');
    if (dd) dd.onchange = function () {
      ui.daily.date = this.value || today();
      ui.daily.dateTouched = true;
      ui.daily.nextStart = '';
      ui.daily.nextStartDate = '';
      renderDaily();
    };
    var pp = $('#dlyPerson');
    if (pp) {
      pp.oninput = function () {
        ui.daily.person = this.value.trim();
        try { localStorage.setItem('pm_daily_person', ui.daily.person); } catch (e) { }
      };
      pp.onchange = function () {
        pp.oninput.call(this);
        if (!ui.daily.timeTouched) {
          var t = defaultLogTimes(ui.daily.date, ui.daily.person || defaultReporter());
          if (st) st.value = t.start;
          if (en) en.value = t.end;
        }
        dlyCalc();
      };
    }
    var sel = $('#dlyReq');
    if (sel) sel.onchange = function () {
      ui.daily.reqId = this.value;
      ui.daily.specialId = '';
      var rr = byId(rs, ui.daily.reqId);
      var firstPick = !ui.daily.reqChosen;
      ui.daily.reqChosen = !!ui.daily.reqId;
      refreshSpecialField(rr, $('#dlySpecialWrap'), $('#dlySpecial'), '');
      /* 首次选需求时按需求带出默认日期；之后切换项目保留已填的日期、时段与工时 */
      if (firstPick && rr && !ui.daily.dateTouched && !ui.daily.timeTouched) {
        ui.daily.date = defaultLogDate(rr.id);
        renderDaily();
        return;
      }
      dlyCalc();
    };
    /* 维护专项：选中维护需求才出现，切到「＋ 新建专项…」直接建 */
    refreshSpecialField(byId(rs, ui.daily.reqId), $('#dlySpecialWrap'), $('#dlySpecial'), ui.daily.specialId || '');
    var spSel = $('#dlySpecial');
    if (spSel) spSel.onchange = function () {
      if (this.value === '__new') {
        var rid = ui.daily.reqId;
        if (!rid) return;
        this.value = ui.daily.specialId || '';
        openSpecialCreate(rid, function (sid) {
          ui.daily.specialId = sid || '';
          renderDaily();
        });
        return;
      }
      ui.daily.specialId = this.value;
    };
    function dlyCalc() {
      var s = $('#dlyStart') ? $('#dlyStart').value : '';
      var e = $('#dlyEnd') ? $('#dlyEnd').value : '';
      var date = ($('#dlyDate') && $('#dlyDate').value) || ui.daily.date;
      var who = ($('#dlyPerson') && $('#dlyPerson').value.trim()) || ui.daily.person || defaultReporter();
      var cf = timeConflicts(date, who, s, e, '');
      renderConflictBox($('#dlyConflict'), cf);
      var stEl = $('#dlyStart'), enEl = $('#dlyEnd');
      if (stEl) stEl.classList.toggle('conflict', cf.length > 0);
      if (enEl) enEl.classList.toggle('conflict', cf.length > 0);
      var h = s && e ? Store.workHoursBetween(s, e) : 0;
      var out = $('#dlyHours');
      if (out) out.value = h > 0 ? Math.round(h * 100) / 100 : '';
      var hint = $('#dlyHoursHint');
      if (hint) {
        hint.textContent = cf.length
          ? '该时段已被占用，请调整时间后再保存'
          : (h > 0
            ? '折合 ' + (Math.round(h / hoursPerDay() * 10) / 10) + ' 人天（' + hoursPerDay() + ' 小时 = 1 人天）'
            : '按时间段自动计算，扣除午休；也可填工时反推结束时间');
      }
      return h;
    }
    var st = $('#dlyStart'), en = $('#dlyEnd'), hs = $('#dlyHours');
    function touchTime() { ui.daily.timeTouched = true; dlyCalc(); }
    if (st) st.onchange = st.oninput = touchTime;
    if (en) en.onchange = en.oninput = touchTime;
    if (hs) {
      hs.oninput = function () {
        var h = parseFloat(this.value);
        var s = st ? st.value : '';
        if (!(h > 0) || !s) return;
        if (en) en.value = Store.addWorkHours(s, h);
        ui.daily.timeTouched = true;
        dlyCalc();
        var hint = $('#dlyHoursHint');
        var cfEl = $('#dlyConflict');
        if (hint && cfEl && cfEl.hidden) hint.textContent = '按 ' + h + ' 小时反推，结束时间 ' + (en ? en.value : '') + '，折合 ' + (Math.round(h / hoursPerDay() * 10) / 10) + ' 人天';
      };
    }
    ui.daily.timeTouched = false;
    dlyCalc();
    $$('#dlyScope button').forEach(function (b) {
      b.onclick = function () {
        var v = this.getAttribute('data-scope');
        if ((v === 'all') === ui.daily.showAll) return;
        ui.daily.showAll = v === 'all';
        renderDaily();
      };
    });
  }

  function saveDaily(keep) {
    var date = ($('#dlyDate') && $('#dlyDate').value) || ui.daily.date;
    var person = (($('#dlyPerson') && $('#dlyPerson').value) || ui.daily.person || '').trim();
    var reqId = $('#dlyReq') ? $('#dlyReq').value : '';
    var startTime = $('#dlyStart') ? $('#dlyStart').value : '';
    var endTime = $('#dlyEnd') ? $('#dlyEnd').value : '';
    var content = ($('#dlyContent') ? $('#dlyContent').value : '').trim();

    if (!reqId) return toast('请选择对应的需求', 'warn');
    if (!startTime || !endTime) return toast('请选择开始与结束时间', 'warn');
    if (Store.timeToMin(endTime) <= Store.timeToMin(startTime)) return toast('结束时间需要晚于开始时间', 'warn');
    var hours = Store.workHoursBetween(startTime, endTime);
    if (!hours || hours <= 0) return toast('该时段没有有效工时，请检查时间', 'warn');
    if (hours > 24) return toast('单条工时不能超过 24 小时', 'warn');
    if (!content) return toast('请填写今天做了什么', 'warn');
    if (!person) return toast('请填写填报人', 'warn');
    var conflicts = timeConflicts(date, person, startTime, endTime, '');
    if (conflicts.length) {
      renderConflictBox($('#dlyConflict'), conflicts);
      var box = $('#dlyConflict');
      if (box && box.scrollIntoView) box.scrollIntoView({ block: 'nearest' });
      return toast('该时间段与已有日报冲突，请调整后再保存', 'warn');
    }

    var r = byId(D().requirements, reqId);
    if (!canLogReq(r)) return toast('该需求还未开始实施，需先评估并点击「开始实施」后才能填写日报', 'warn');
    var spWrap = $('#dlySpecialWrap'), spSel = $('#dlySpecial');
    var spObj = (isMaintenanceReq(r) && spWrap && !spWrap.hidden && spSel && spSel.value && spSel.value !== '__new')
      ? specialById(r, spSel.value) : null;
    var entry = {
      id: Store.uid('w'), reqId: reqId, date: date, person: person,
      startTime: startTime, endTime: endTime,
      hours: Math.round(hours * 100) / 100, content: content,
      createdAt: Store.nowISO(), updatedAt: Store.nowISO()
    };
    if (spObj) { entry.specialId = spObj.id; entry.specialName = spObj.name; }
    D().worklogs.push(entry);
    try { localStorage.setItem('pm_daily_person', person); } catch (e) { }
    ui.daily.reqId = reqId;
    ui.daily.person = person;
    ui.daily.nextStart = '';
    ui.daily.nextStartDate = '';
    /* 保存并继续填写：留在同一天，开始时间自动接上一段结束时间 */
    ui.daily.date = keep ? date : defaultLogDate(reqId);
    ui.daily.dateTouched = !!keep;
    ui.daily.timeTouched = false;
    Store.scheduleSave();
    renderAll();
    renderSyncChip();
    toast('日报已保存：' + startTime + '–' + endTime + ' · ' + fmtHours(hours));
    var c = $('#dlyContent');
    if (c) {
      if (keep) { c.value = ''; c.focus(); }
    }
  }

  function openWorklogForm(opts) {
    opts = opts || {};
    var log = opts.logId ? (D().worklogs || []).filter(function (w) { return w.id === opts.logId; })[0] : null;
    var reqId = log ? log.reqId : (opts.reqId || '');
    var reqObj = byId(D().requirements, reqId);
    if (!log && reqObj && !canLogReq(reqObj)) {
      return toast('该需求还未开始实施，需先评估并点击「开始实施」后才能记录工时', 'warn');
    }
    var autoPerson = (log ? log.person : estimateOwner(reqObj)) || defaultReporter() || '';
    var autoDate = log ? log.date : (opts.date || defaultLogDate(reqId));
    var autoTimes = log ? {
      start: log.startTime || Store.workTime().amStart,
      end: log.endTime || Store.addWorkHours(log.startTime || Store.workTime().amStart, +log.hours || 1)
    } : defaultLogTimes(autoDate, autoPerson);
    var v = log || {
      date: autoDate,
      startTime: autoTimes.start, endTime: autoTimes.end,
      hours: '', content: '', person: autoPerson
    };
    var reqs = D().requirements.filter(canLogReq);
    if (log && reqObj && reqs.indexOf(reqObj) < 0) reqs = [reqObj].concat(reqs);
    var body = '<div class="form-grid">' +
      '<div class="field span2"><label>对应需求<span class="req">*</span></label>' +
      comboBox('wfReq', [{ v: '', l: '请选择需求' }].concat(reqs.map(function (r) {
        var p = projectOf(r);
        return { v: r.id, l: r.no + ' · ' + r.name + '　' + (p ? p.name : '') };
      })), reqId, '输入需求编号 / 名称 / 项目搜索') + '</div>' +
      specialFieldHtml('wfSpecialWrap', 'wfSpecial') +
      '<div class="field"><label>日期<span class="req">*</span></label><input type="text" data-picker="date" class="input" id="wfDate" value="' + esc(v.date) + '"><span class="hint" id="wfDateHint"></span></div>' +
      '<div class="field"><label>开始时间<span class="req">*</span></label><input type="text" data-picker="time" class="input" id="wfStart" value="' + esc(v.startTime || Store.workTime().amStart) + '"></div>' +
      '<div class="field"><label>结束时间<span class="req">*</span></label><input type="text" data-picker="time" class="input" id="wfEnd" value="' + esc(v.endTime || Store.addWorkHours(v.startTime || Store.workTime().amStart, +v.hours || 1)) + '"></div>' +
      '<div class="field"><label>工时</label><input type="number" min="0.5" step="0.5" class="input" id="wfHours" placeholder="可填工时反推结束时间" value=""></div>' +
      '<div class="field"><label>填报人<span class="req">*</span></label><input class="input" id="wfPerson" value="' + esc(v.person) + '" placeholder="默认取实施人"></div>' +
      '<div class="field"><label>折算</label><input class="input" id="wfDay" disabled value=""></div>' +
      '<div class="field span2"><label>工作内容<span class="req">*</span></label>' +
      '<textarea class="textarea" id="wfContent" style="min-height:100px" placeholder="今天完成了什么、进展到哪一步、遇到什么问题">' + esc(v.content) + '</textarea></div>' +
      '</div><div class="conflict-box" id="wfConflict" hidden></div>';
    showModal({
      title: log ? '编辑日报' : '记录工时',
      sub: log ? esc(log.date) + ' · ' + esc(log.person || '') : '按时间段记录，也可填工时反推结束时间',
      wide: true, body: body,
      foot: '<button class="btn" data-close="1">取消</button><button class="btn primary" id="wfSave">保存</button>'
    });
    var dateTouched = false, timeTouched = false;
    function renderWfConflict() {
      var cf = timeConflicts($('#wfDate').value, $('#wfPerson').value.trim(), $('#wfStart').value, $('#wfEnd').value, log ? log.id : '');
      renderConflictBox($('#wfConflict'), cf);
      $('#wfStart').classList.toggle('conflict', cf.length > 0);
      $('#wfEnd').classList.toggle('conflict', cf.length > 0);
      return cf;
    }
    function calcDay() {
      var h = Store.workHoursBetween($('#wfStart').value, $('#wfEnd').value);
      $('#wfHours').value = h > 0 ? Math.round(h * 100) / 100 : '';
      $('#wfDay').value = h > 0 ? (Math.round(h / hoursPerDay() * 10) / 10) + ' 人天' : '—';
      renderWfConflict();
      return h;
    }
    function fromHours() {
      var h = parseFloat($('#wfHours').value);
      if (!(h > 0)) return;
      var s = $('#wfStart').value || Store.workTime().amStart;
      $('#wfEnd').value = Store.addWorkHours(s, h);
      timeTouched = true;
      $('#wfDay').value = (Math.round(h / hoursPerDay() * 10) / 10) + ' 人天';
      renderWfConflict();
    }
    function wfHint() {
      var el = $('#wfDateHint');
      if (!el) return;
      var reqEl = $('#wfReq');
      if (!reqEl) { el.textContent = '日常维护日期默认今天，可修改'; return; }
      var rr = byId(D().requirements, reqEl.value);
      if (isMaintenanceReq(rr)) el.textContent = '年度维护需求，日期默认今天；补录历史请手动选择日期';
      else if (rr && rr.estimate) el.textContent = '默认按评估开始日或上一条记录的下一个工作日带出，可修改';
      else if (rr) el.textContent = '未评估需求默认今天，可修改';
      else el.textContent = '';
    }
    function applyLogDefaults() {
      var reqEl = $('#wfReq');
      var rid = reqEl ? reqEl.value : '';
      if (dateTouched) {
        /* 保留用户手动选择的日期，只更新未被手动改过的时间 */
      } else {
        $('#wfDate').value = defaultLogDate(rid);
      }
      if (!timeTouched) {
        var t = defaultLogTimes($('#wfDate').value, $('#wfPerson').value.trim());
        $('#wfStart').value = t.start;
        $('#wfEnd').value = t.end;
      }
      calcDay();
      wfHint();
    }
    $('#wfStart').onchange = function () { timeTouched = true; calcDay(); };
    $('#wfStart').oninput = function () { timeTouched = true; calcDay(); };
    $('#wfEnd').onchange = function () { timeTouched = true; calcDay(); };
    $('#wfEnd').oninput = function () { timeTouched = true; calcDay(); };
    $('#wfDate').onchange = function () { dateTouched = true; applyLogDefaults(); };
    $('#wfPerson').oninput = function () { renderWfConflict(); };
    $('#wfPerson').onchange = function () {
      if (!timeTouched) {
        var t = defaultLogTimes($('#wfDate').value, this.value.trim());
        $('#wfStart').value = t.start;
        $('#wfEnd').value = t.end;
      }
      calcDay();
    };
    $('#wfHours').oninput = function () { fromHours(); };
    var lastAutoPerson = autoPerson;
    var reqChosen = !!reqId;
    var wfReqEl = $('#wfReq');
    /* 维护专项：编辑已有日报时带出原专项 */
    var curSid = log ? (log.specialId || '') : '';
    refreshSpecialField(byId(D().requirements, reqId), $('#wfSpecialWrap'), $('#wfSpecial'), curSid);
    var wfSpSel = $('#wfSpecial');
    if (wfSpSel) wfSpSel.onchange = function () {
      if (this.value !== '__new') return;
      var rid = $('#wfReq') ? $('#wfReq').value : '';
      var me = this;
      if (!rid) return;
      me.value = curSid || '';
      openSpecialCreate(rid, function (sid) {
        var rr2 = byId(D().requirements, rid);
        curSid = sid || '';
        refreshSpecialField(rr2, $('#wfSpecialWrap'), $('#wfSpecial'), curSid);
      });
    };
    if (wfReqEl) wfReqEl.onchange = function () {
      var rr = byId(reqs, this.value);
      var ow = estimateOwner(rr) || defaultReporter() || '';
      var pe = $('#wfPerson');
      if (pe && (!pe.value.trim() || pe.value.trim() === lastAutoPerson)) pe.value = ow;
      lastAutoPerson = ow;
      curSid = '';
      refreshSpecialField(rr, $('#wfSpecialWrap'), $('#wfSpecial'), '');
      /* 已进入表单后切换项目只更新关联，不改日期、时段和工时 */
      if (!reqChosen) {
        reqChosen = true;
        applyLogDefaults();
      } else {
        wfHint();
        renderWfConflict();
      }
    };
    calcDay();
    wfHint();

    $('#wfSave').onclick = function () {
      var rid = $('#wfReq') ? $('#wfReq').value : '';
      var date = $('#wfDate').value;
      var startTime = $('#wfStart').value, endTime = $('#wfEnd').value;
      var person = $('#wfPerson').value.trim();
      var content = $('#wfContent').value.trim();
      if (!rid) return toast('请选择需求', 'warn');
      var rr = byId(D().requirements, rid);
      if (!rr || (!canLogReq(rr) && !(log && rid === log.reqId))) {
        return toast('该需求还未开始实施，需先评估并点击「开始实施」后才能记录工时', 'warn');
      }
      if (!date) return toast('请选择日期', 'warn');
      if (!startTime || !endTime) return toast('请选择开始与结束时间', 'warn');
      if (Store.timeToMin(endTime) <= Store.timeToMin(startTime)) return toast('结束时间需要晚于开始时间', 'warn');
      var h = Store.workHoursBetween(startTime, endTime);
      if (!h || h > 24) return toast('该时段工时无效', 'warn');
      if (!person) return toast('请填写填报人', 'warn');
      if (!content) return toast('请填写工作内容', 'warn');
      var conflicts = renderWfConflict();
      if (conflicts.length) {
        var cfBox = $('#wfConflict');
        if (cfBox && cfBox.scrollIntoView) cfBox.scrollIntoView({ block: 'nearest' });
        return toast('该时间段与已有日报冲突，请调整后再保存', 'warn');
      }
      var spEl = $('#wfSpecial'), spWrap = $('#wfSpecialWrap');
      var spObj = (isMaintenanceReq(rr) && spWrap && !spWrap.hidden && spEl && spEl.value && spEl.value !== '__new')
        ? specialById(rr, spEl.value) : null;
      if (log) {
        log.reqId = rid; log.date = date; log.startTime = startTime; log.endTime = endTime;
        log.hours = Math.round(h * 100) / 100; log.person = person;
        log.content = content; log.updatedAt = Store.nowISO();
        if (spObj) { log.specialId = spObj.id; log.specialName = spObj.name; }
        else { delete log.specialId; delete log.specialName; }
        toast('日报已更新：' + startTime + '–' + endTime);
      } else {
        var wEntry = {
          id: Store.uid('w'), reqId: rid, date: date, person: person,
          startTime: startTime, endTime: endTime, hours: Math.round(h * 100) / 100, content: content,
          createdAt: Store.nowISO(), updatedAt: Store.nowISO()
        };
        if (spObj) { wEntry.specialId = spObj.id; wEntry.specialName = spObj.name; }
        D().worklogs.push(wEntry);
        toast('日报已保存：' + startTime + '–' + endTime);
      }
      try { localStorage.setItem('pm_daily_person', person); } catch (e) { }
      ui.daily.person = person;
      ui.daily.reqId = rid;
      Store.scheduleSave();
      closeModal();
      renderAll();
      if (ui.drawerReq) openReqDrawer(ui.drawerReq);
    };
  }

  function deleteWorklog(id) {
    var w = (D().worklogs || []).filter(function (x) { return x.id === id; })[0];
    if (!w) return;
    var r = byId(D().requirements, w.reqId);
    var label = r ? r.name : '';
    confirmModal('删除该条日报', '将删除 ' + esc(w.date) + ' · ' + fmtHours(w.hours) + ' 的记录' + (label ? '（' + esc(label) + '）' : '') + '，实际工时随之减少。', '删除', function () {
      D().worklogs = D().worklogs.filter(function (x) { return x.id !== id; });
      Store.scheduleSave(); renderAll();
      if (ui.drawerReq) openReqDrawer(ui.drawerReq);
      toast('日报已删除');
    }, true);
  }

  /* ---------------- 日期看板 ---------------- */
  var CAL_COLORS = ['#2f6bff', '#0ea5a4', '#a855f7', '#f59e0b', '#ef4444', '#10b981', '#6366f1', '#ec4899'];
  function projColor(p) {
    if (!p) return '#98a2b3';
    var code = String(p.code || p.id || p.name);
    var h = 0;
    for (var i = 0; i < code.length; i++) h = (h * 31 + code.charCodeAt(i)) % 9973;
    return CAL_COLORS[h % CAL_COLORS.length];
  }
  function calPlanOn(date) {
    var out = [];
    if (!Store.isWorkday(date)) return out;
    D().requirements.forEach(function (r) {
      if (isMaintenanceReq(r)) return;
      var items = (r.estimate && r.estimate.items) || [];
      items.forEach(function (it) {
        if (it.startDate && it.endDate && it.startDate <= date && date <= it.endDate) {
          out.push({ req: r, item: it, p: projectOf(r) });
        }
      });
    });
    return out.sort(function (a, b) { return (a.p ? a.p.name : '').localeCompare(b.p ? b.p.name : ''); });
  }
  function calLogsOn(date) {
    return logsOnDate(date).slice().sort(function (a, b) {
      var ta = a.startTime || '99:99', tb = b.startTime || '99:99';
      return ta < tb ? -1 : (ta > tb ? 1 : 0);
    });
  }
  function copyText(text) {
    function fallback() {
      try {
        var ta = document.createElement('textarea');
        ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select();
        document.execCommand('copy'); document.body.removeChild(ta);
        toast('已复制到剪贴板');
      } catch (e) { toast('复制失败，请手动选择文本', 'warn'); }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast('已复制到剪贴板'); }, fallback);
    } else fallback();
  }
  function dayReportText(date) {
    var pName = function (r) { var p = projectOf(r); return p ? p.name : '未关联项目'; };
    var lines = [];
    var hd = date + ' ' + weekName(date) + (Store.holidayOf(date) ? '（' + (Store.holidayOf(date).name || '休息日') + '）' : (Store.makeupOf(date) ? '（' + (Store.makeupOf(date).name || '调休上班') + '）' : ''));
    lines.push(hd + ' 日报');
    var plans = calPlanOn(date);
    if (plans.length) {
      lines.push('【计划】');
      plans.forEach(function (x) {
        lines.push('- ' + pName(x.req) + ' / ' + x.req.name + '：' + (x.item.name || '实施'));
      });
    }
    var logs = calLogsOn(date);
    if (logs.length) {
      lines.push('【实际】');
      logs.forEach(function (w) {
        var r = byId(D().requirements, w.reqId);
        var t = (w.startTime && w.endTime) ? w.startTime + '-' + w.endTime + ' ' : '';
        lines.push('- ' + t + (r ? pName(r) + ' / ' + r.name : '需求已删除') + '：' + (w.content || ''));
      });
      lines.push('合计 ' + fmtHours(logs.reduce(function (s, w) { return s + (+w.hours || 0); }, 0)));
    } else {
      lines.push('【实际】当日无日报');
    }
    return lines.join('\n');
  }
  function weekStartOf(date) {
    var d = new Date(String(date).slice(0, 10) + 'T00:00:00');
    var off = (d.getDay() + 6) % 7;
    d.setDate(d.getDate() - off);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function planLoadInRange(it, a, b) {
    if (!it.startDate || !it.endDate) return { load: 0, days: 0, total: 0 };
    var total = Store.workdaysBetween(it.startDate, it.endDate);
    if (!total) return { load: 0, days: 0, total: 0 };
    var d = a, days = 0, guard = 0;
    while (d <= b && guard++ < 400) {
      if (d >= it.startDate && d <= it.endDate && Store.isWorkday(d)) days++;
      d = Store.addDays(d, 1);
    }
    return { load: (+it.workload || 0) * days / total, days: days, total: total };
  }
  function weekRows(start) {
    var end = Store.addDays(start, 6);
    var map = {};
    D().requirements.forEach(function (r) {
      var plan = 0, planNames = [];
      ((r.estimate && r.estimate.items) || []).forEach(function (it) {
        var x = planLoadInRange(it, start, end);
        if (x.days) { plan += x.load; planNames.push((it.name || '实施') + ' ' + x.days + '天'); }
      });
      var logs = (D().worklogs || []).filter(function (w) { return w.reqId === r.id && w.date >= start && w.date <= end; })
        .sort(function (a, b) { return a.date < b.date ? -1 : (a.date > b.date ? 1 : 0); });
      if (!plan && !logs.length) return;
      map[r.id] = {
        req: r, p: projectOf(r), plan: Math.round(plan * 10) / 10,
        planNames: planNames, logs: logs,
        hours: logs.reduce(function (s, w) { return s + (+w.hours || 0); }, 0)
      };
    });
    return Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) {
      var pa = a.p ? a.p.name : '', pb = b.p ? b.p.name : '';
      if (pa !== pb) return pa.localeCompare(pb);
      return a.req.name.localeCompare(b.req.name);
    });
  }
  function weekReportText(start) {
    var end = Store.addDays(start, 6);
    var rows = weekRows(start).filter(function (x) { return x.hours > 0; });
    var planTotal = 0, hourTotal = 0;
    rows.forEach(function (x) { planTotal += x.plan; hourTotal += x.hours; });
    var out = [];
    out.push('# ' + start + ' ~ ' + end + ' 周报');
    out.push('');
    if (!rows.length) {
      out.push('本周无产生工作量的内容。');
      return out.join('\n');
    }
    out.push('## 一、本周计划（仅列有实际工时的需求）');
    if (!rows.some(function (x) { return x.plan > 0; })) out.push('- 有实际工时的需求本周无排班计划');
    rows.filter(function (x) { return x.plan > 0; }).forEach(function (x) {
      out.push('- ' + (x.p ? x.p.name : '未关联项目') + ' / ' + x.req.name + '：' + x.plan + ' 人天（' + x.planNames.join('；') + '）');
    });
    out.push('');
    out.push('## 二、本周实际');
    rows.forEach(function (x) {
      out.push('- ' + (x.p ? x.p.name : '未关联项目') + ' / ' + x.req.name + '：' + fmtHours(x.hours) + '，' + x.logs.length + ' 条');
      x.logs.forEach(function (w) {
        out.push('  - ' + String(w.date).slice(5) + ' ' + (w.startTime && w.endTime ? w.startTime + '-' + w.endTime + ' ' : '') + (w.content || ''));
      });
    });
    out.push('');
    out.push('## 三、汇总');
    out.push('- 上述需求计划 ' + (Math.round(planTotal * 10) / 10) + ' 人天，实际 ' + fmtHours(hourTotal) + '（' + (Math.round(hourTotal / hoursPerDay() * 10) / 10) + ' 人天）');
    out.push('- 产生工时的需求 ' + rows.length + ' 个');
    return out.join('\n');
  }

  function renderCalendar() {
    destroyPickers($('#page-calendar'));
    var c = ui.calendar;
    var mode = c.view;
    var html = '<div class="toolbar cal-toolbar">' +
      '<div class="seg" id="calView"><button data-view="month" class="' + (mode === 'month' ? 'active' : '') + '">月历</button><button data-view="week" class="' + (mode === 'week' ? 'active' : '') + '">周报</button></div>' +
      (mode === 'month'
        ? '<input type="text" data-picker="month" class="input" id="calMonth" value="' + esc(c.month) + '" style="width:150px">'
        : '<input type="text" data-picker="date" class="input" id="calWeekPick" value="' + esc(weekStartOf(c.week)) + '" style="width:170px">') +
      '<button class="btn sm" data-act="cal-shift" data-d="-1">' + (mode === 'month' ? '上一月' : '上一周') + '</button>' +
      '<button class="btn sm" data-act="cal-shift" data-d="1">' + (mode === 'month' ? '下一月' : '下一周') + '</button>' +
      '<button class="btn sm" data-act="cal-today">今天</button>' +
      '<div class="spacer"></div>' +
      (mode === 'month'
        ? '<span class="cal-legend"><i class="lg plan"></i>计划排班<i class="lg act"></i>实际日报</span>'
        : '<button class="btn" data-act="copy-week">' + icon('file', 14) + '复制周报</button>') +
      '</div>';

    if (mode === 'month') {
      var ym = /^(\d{4})-(\d{2})$/.exec(c.month) || [];
      var y = +ym[1] || new Date().getFullYear(), m = +ym[2] || (new Date().getMonth() + 1);
      var first = y + '-' + pad(m) + '-01';
      var offset = (new Date(first + 'T00:00:00').getDay() + 6) % 7;
      var days = new Date(y, m, 0).getDate();
      var totalCells = Math.ceil((offset + days) / 7) * 7;
      var start = Store.addDays(first, -offset);
      html += '<div class="card cal-card"><div class="cal-week-head">' +
        ['周一', '周二', '周三', '周四', '周五', '周六', '周日'].map(function (w) { return '<div>' + w + '</div>'; }).join('') + '</div>' +
        '<div class="cal-grid">';
      for (var i = 0; i < totalCells; i++) {
        var d = Store.addDays(start, i);
        var monthOfCell = +d.slice(5, 7);
        var isOther = monthOfCell !== m;
        var logs = calLogsOn(d);
        var plans = calPlanOn(d);
        var hol = Store.holidayOf(d), mk = Store.makeupOf(d);
        var wd = Store.isWorkday(d);
        var pShow = plans.length, lShow = logs.length;
        if (plans.length && logs.length) { pShow = Math.min(plans.length, 1); lShow = Math.min(logs.length, 2); }
        else if (plans.length) { pShow = Math.min(plans.length, 3); }
        else { lShow = Math.min(logs.length, 3); }
        var pRest = plans.slice(pShow), lRest = logs.slice(lShow);
        var tipAll = logs.map(function (w) {
          var r = byId(D().requirements, w.reqId);
          return (w.startTime || '') + (w.endTime ? '-' + w.endTime : '') + ' ' + (r ? r.name : '') + '：' + (w.content || '') + '（' + fmtHours(w.hours) + '）';
        }).join('\n');
        html += '<div class="cal-cell' + (isOther ? ' other' : '') + (d === today() ? ' today' : '') + (!wd ? ' off' : '') + '">' +
          '<div class="cc-head"><span class="cc-day">' + (+d.slice(8, 10)) + '</span>' +
          (hol ? '<span class="cc-tag off">休</span>' : (mk ? '<span class="cc-tag on">班</span>' : '')) +
          (logs.length ? '<button class="cc-copy" data-act="copy-day" data-date="' + d + '" title="复制当天日报">复制</button>' : '') +
          '</div>' +
          '<div class="cc-body">' +
          plans.slice(0, pShow).map(function (x) {
            return '<div class="plan-bar" style="--pc:' + projColor(x.p) + '" title="' + esc((x.p ? x.p.name : '') + ' / ' + x.req.name + ' / ' + (x.item.name || '实施') + '：' + x.item.startDate + ' ~ ' + x.item.endDate) + '">' +
              '<span>' + esc((x.p ? x.p.name : '') + '·' + x.req.name) + '</span></div>';
          }).join('') +
          logs.slice(0, lShow).map(function (w) {
            var r = byId(D().requirements, w.reqId);
            var t = w.startTime ? w.startTime + (w.endTime ? '-' + w.endTime : '') : fmtHours(w.hours);
            return '<div class="act-item" title="' + esc(t + ' ' + (r ? r.name : '') + '：' + (w.content || '')) + '">' +
              '<span class="t">' + esc(t) + '</span><span class="x">' + esc(r ? r.name : '') + '</span></div>';
          }).join('') +
          ((pRest.length || lRest.length) ? '<div class="cc-more" title="' +
            esc(pRest.map(function (x) { return '计划：' + (x.p ? x.p.name : '') + ' / ' + x.req.name + ' / ' + (x.item.name || '实施'); })
              .concat(lRest.map(function (w) { var r = byId(D().requirements, w.reqId); return '日报：' + (w.startTime || '') + (w.endTime ? '-' + w.endTime : '') + ' ' + (r ? r.name : '') + ' ' + (w.content || ''); }))
              .join('\n')) + '">+' +
            (pRest.length ? pRest.length + ' 项计划' : '') + (pRest.length && lRest.length ? ' · ' : '') + (lRest.length ? lRest.length + ' 条日报' : '') +
            '</div>' : '') +
          '</div></div>';
      }
      html += '</div></div>';
      html += '<div class="cal-tip">计划来自需求评估中的实施项（仅工作日显示），实际来自当日日报；鼠标悬停可看全文，点「复制」导出当天日报文本。</div>';
    } else {
      var ws = weekStartOf(c.week), we = Store.addDays(ws, 6);
      var rows = weekRows(ws);
      var workRows = rows.filter(function (x) { return x.hours > 0; });
      var planTotal = 0, hourTotal = 0, logCount = 0;
      rows.forEach(function (x) { planTotal += x.plan; hourTotal += x.hours; logCount += x.logs.length; });
      html += '<div class="kpis kpis-4">' +
        kpi('本周计划', Math.round(planTotal * 10) / 10 + '<small>人天</small>', '按实施项工作日分摊', 'calendar', '') +
        kpi('本周实际', fmtHours(hourTotal), logCount + ' 条日报', 'timer', '') +
        kpi('折算人天', Math.round(hourTotal / hoursPerDay() * 10) / 10 + '<small>人天</small>', '按 ' + hoursPerDay() + ' 小时/人天', 'chart', '') +
        kpi('涉及需求', rows.length, workRows.length + ' 个有实际投入', 'list', '') +
        '</div>';
      html += '<div class="card"><div class="card-head"><div class="card-title">' + ws + ' ~ ' + we + ' 周报</div>' +
        '<span class="card-sub">仅展示本周有实际工时的需求（' + workRows.length + ' / ' + rows.length + '）</span></div><div class="card-body" style="padding-top:0">';
      if (!workRows.length) html += emptyBox('本周暂无产生工作量的内容', '填写日报并产生工时后显示');
      else {
        html += '<div class="table-wrap" style="box-shadow:none;border:none"><table class="tbl week-tbl"><thead><tr>' +
          '<th style="min-width:230px">项目 / 需求</th><th>状态</th><th style="width:92px">计划人天</th><th style="width:92px">实际工时</th><th style="width:150px">进度</th><th style="min-width:180px">本周计划</th><th style="min-width:240px">本周实际</th></tr></thead><tbody>';
        var lastProj = null;
        workRows.forEach(function (x) {
          var pn = x.p ? x.p.name : '未关联项目';
          if (pn !== lastProj) {
            html += '<tr class="cal-group"><td colspan="7">' + esc(pn) + '</td></tr>';
            lastProj = pn;
          }
          var planH = x.req.estimate && x.req.estimate.workload ? x.req.estimate.workload * hoursPerDay() : 0;
          var actAll = actualHoursOf(x.req.id);
          var pct = planH ? Math.min(100, Math.round(actAll / planH * 100)) : 0;
          html += '<tr>' +
            '<td><div class="t-name" data-act="open-req" data-id="' + x.req.id + '">' + esc(x.req.name) + '</div>' +
            '<div class="t-sub">' + esc(x.req.no) + ' · ' + esc(x.req.estimate ? x.req.estimate.owner : '') + '</div></td>' +
            '<td>' + stBadge(x.req) + '</td>' +
            '<td class="num">' + (x.plan ? Math.round(x.plan * 10) / 10 : '—') + '</td>' +
            '<td class="num"><b>' + (x.hours ? fmtHours(x.hours) : '—') + '</b></td>' +
            '<td><div class="prog" style="height:6px"><div class="bar" style="width:' + pct + '%"></div></div>' +
            '<div style="font-size:11px;color:var(--muted);margin-top:3px">累计 ' + fmtHours(actAll) + (planH ? ' / ' + pct + '%' : ' / 未评估') + '</div></td>' +
            '<td style="font-size:12px;color:var(--text-2);line-height:1.6">' + (x.planNames.length ? esc(x.planNames.join('；')) : '<span style="color:var(--muted)">—</span>') + '</td>' +
            '<td style="font-size:12px;color:var(--text-2);line-height:1.6">' + (x.logs.length
              ? x.logs.map(function (w) {
                return '<div>' + String(w.date).slice(5) + ' ' + (w.startTime ? esc(w.startTime + '-' + w.endTime) + ' ' : '') + esc(w.content || '') + '</div>';
              }).join('')
              : '<span style="color:var(--muted)">—</span>') + '</td></tr>';
        });
        html += '</tbody></table></div>';
      }
      html += '</div></div>';
    }

    $('#page-calendar').innerHTML = html;

    $$('#calView button').forEach(function (b) {
      b.onclick = function () {
        var v = this.getAttribute('data-view');
        if (v === c.view) return;
        c.view = v; renderCalendar();
      };
    });
    var cm = $('#calMonth');
    if (cm) cm.onchange = function () { if (this.value) { c.month = this.value; renderCalendar(); } };
    var cw = $('#calWeekPick');
    if (cw) cw.onchange = function () { if (this.value) { c.week = this.value; renderCalendar(); } };
  }

  function renderStats() {
    destroyPickers($('#page-stats'));
    var statYears = managedYears().slice().sort(function (a, b) { return b - a; });
    if (ui.stats.mode === 'year' && statYears.indexOf(+ui.stats.period) < 0) ui.stats.period = String(statYears[0]);
    var rg = periodRange(ui.stats.mode, ui.stats.period);
    var rs = D().requirements, ps = D().projects;
    var projectReqs = rs.filter(function (r) { return !isMaintenanceReq(r); });
    var maintReqs = rs.filter(isMaintenanceReq);
    var periodYear = +String(rg.start).slice(0, 4);

    var newReqs = projectReqs.filter(function (r) { return inRange(r.proposeDate, rg); });
    var doneReqs = projectReqs.filter(function (r) { return r.complete && inRange(r.complete.date, rg); });
    var deliverReqs = projectReqs.filter(function (r) { return r.deliver && inRange(r.deliver.date, rg); });
    var activeReqs = projectReqs.filter(function (r) { return reqHasActivity(r, rg); });

    var byProject = {};
    activeReqs.forEach(function (r) { byProject[r.projectId] = byProject[r.projectId] || []; byProject[r.projectId].push(r); });
    var touchedProjects = Object.keys(byProject);

    var workloadMap = {};
    var totalWorkload = 0;
    projectReqs.forEach(function (r) {
      var d = workloadAttrDate(r);
      if (!inRange(d, rg)) return;
      var w = (r.estimate && +r.estimate.workload) || 0;
      if (!w) return;
      workloadMap[r.projectId] = (workloadMap[r.projectId] || 0) + w;
      totalWorkload += w;
    });

    var maintWorkload = 0; /* 维护需求不做评估，没有计划人天，只有实际投入 */

    var years = statYears.map(String);

    var html = '<div class="toolbar">' +
      '<div class="seg" id="statSeg"><button data-mode="month" class="' + (ui.stats.mode === 'month' ? 'active' : '') + '">按月</button><button data-mode="year" class="' + (ui.stats.mode === 'year' ? 'active' : '') + '">按年</button></div>' +
      (ui.stats.mode === 'month'
        ? '<input type="text" data-picker="month" class="input" id="statPeriod" value="' + esc(ui.stats.period) + '" style="width:150px">'
        : '<select class="select" id="statPeriod" style="width:130px">' + years.map(function (v) { return opt(v, v + ' 年', ui.stats.period); }).join('') + '</select>') +
      '<div class="spacer"></div><span class="card-sub">统计区间 ' + rg.start + ' ~ ' + rg.end + '</span></div>';

    var workInRange = (D().worklogs || []).filter(function (w) { return inRange(w.date, rg); });
    var projectWorkInRange = workInRange.filter(function (w) {
      var rr = byId(rs, w.reqId);
      return !rr || !isMaintenanceReq(rr);
    });
    var maintWorkInRange = workInRange.filter(function (w) {
      var rr = byId(rs, w.reqId);
      return !!(rr && isMaintenanceReq(rr));
    });
    var actualHours = projectWorkInRange.reduce(function (s, w) { return s + (+w.hours || 0); }, 0);
    var projectHours = actualHours;
    var maintHours = maintWorkInRange.reduce(function (s, w) { return s + (+w.hours || 0); }, 0);
    var actualDayCount = Array.from(new Set(projectWorkInRange.map(function (w) { return w.date; }))).length;
    var touchedReqIds = Array.from(new Set(projectWorkInRange.map(function (w) { return w.reqId; })));
    var maintActive = Array.from(new Set(maintWorkInRange.map(function (w) { return w.reqId; }))).length;
    var maintPeople = Array.from(new Set(maintWorkInRange.map(function (w) { return w.person; }).filter(Boolean))).length;
    var overReqs = projectReqs.filter(function (r) {
      var plan = plannedHours(r);
      return plan && actualHoursOf(r.id) > plan;
    });

    html += '<div class="stat-section-head">' +
      '<div class="stat-section-title"><b>需求流转</b><span>本期 · 按状态变更次数统计</span></div>' +
      '<span class="stat-rule"></span><span class="link" data-act="req-filter" data-status="">查看需求列表 →</span></div>' +
      '<div class="kpis">' +
        kpiA({ label: '涉及项目', val: touchedProjects.length + '<small>个</small>', sub: '本期有需求活动', info: '本期有需求新增、完成、交付或日报活动的项目' }) +
        kpiA({ label: '新增需求', val: newReqs.length + '<small>项</small>', sub: '本期新提出', info: '本期新提出的项目需求数量' }) +
        kpiA({ label: '完成需求', val: doneReqs.length + '<small>项</small>', sub: '本期标记完成', info: '本期内标记完成的需求数量；与新增需求不是同一批需求' }) +
        kpiA({ label: '交付需求', val: deliverReqs.length + '<small>项</small>', sub: '本期确认交付', info: '本期内确认交付的需求数量' }) +
      '</div>';

    html += '<div class="stat-section-head stat-section-head-2">' +
      '<div class="stat-section-title"><b>工时与覆盖</b><span>本期 · 来自日报与需求预估</span></div>' +
      '<span class="stat-rule"></span><span class="link" data-act="go" data-page="daily">查看日报 →</span></div>' +
      '<div class="kpis">' +
        kpiA({
          label: '本期实际工时', val: Math.round(actualHours * 10) / 10 + '<small>h</small>',
          sub: '折合 ' + (Math.round(actualHours / hoursPerDay() * 10) / 10) + ' 人天 · 来自日报',
          info: '来自本期日报的项目实际工时'
        }) +
        kpiA({ label: '填报天数', val: actualDayCount + '<small>天</small>', sub: '有日报记录的自然日', info: '本期有日报记录的自然日数量' }) +
        kpiA({ label: '有工时需求', val: touchedReqIds.length + '<small>项</small>', sub: '本期日报覆盖的需求', info: '本期日报中实际填报过工时的项目需求' }) +
        kpiA({
          label: '超估需求', val: overReqs.length + '<small>项</small>',
          sub: overReqs.length ? '实际工时已超出评估' : '暂无超估，保持良好',
          state: overReqs.length ? '超估' : '正常', stateTone: overReqs.length ? 'red' : 'green',
          alert: overReqs.length > 0,
          info: '实际工时超过评估工时的项目需求'
        }) +
      '</div>';

    html += '<div class="stat-note"><span class="kpi-info" title="实际工时来自日报；项目工作量投入属于需求归属口径">i</span>' +
      '<span><b>口径提示：</b>实际工时来自日报；下方「项目工作量投入」属于需求归属口径，两者不直接相加。</span></div>';

    /* 工作量条 */
    var shownWorkload = totalWorkload;
    html += '<div class="card section"><div class="card-head"><div class="card-title">' + rg.label + ' · 项目工作量投入</div>' +
      '<span class="card-sub">合计 ' + (Math.round(shownWorkload * 10) / 10) + ' 人天</span></div><div class="card-body">';
    html += '<div class="note-bar"><b>统计口径：</b>需求工作量按「交付日期 → 完成日期 → 计划完成日期」的顺序归入对应月份 / 年度，仅统计已填写工作量的项目需求；维护不计入。</div>';
    var rows = Object.keys(workloadMap).map(function (pid) { return { pid: pid, w: workloadMap[pid] }; });
    rows.sort(function (a, b) { return b.w - a.w; });
    if (!rows.length) html += emptyBox('本期暂无项目工作量数据', '需求完成评估并填写工作量后即可统计');
    else {
      var max = rows[0].w || 1;
      rows.forEach(function (row) {
        var p = row.maint ? null : byId(ps, row.pid);
        var name = row.maint ? ('全年维护（' + maintReqs.length + ' 个容器）') : (p ? p.name : '未关联项目');
        var pct = Math.max(3, Math.round(row.w / max * 100));
        html += '<div class="bar-row"><div class="bar-name" title="' + esc(name) + '">' + esc(name) + '</div>' +
          '<div class="bar-track"><div class="bar-fill' + (row.maint ? ' maint' : '') + '" style="width:' + pct + '%"></div></div>' +
          '<div class="bar-val">' + (Math.round(row.w * 10) / 10) + ' 人天</div></div>';
      });
    }
    html += '</div></div>';

    /* 年度维护：只汇总「今年花了多少、花在哪些事上」，不看完成度 */
    if (maintReqs.length) {
      var myear = periodYear;
      var mHours = 0, mCount = 0, mSpec = {}, mOrder = [];
      (D().worklogs || []).forEach(function (w) {
        var rr = byId(rs, w.reqId);
        if (!rr || !isMaintenanceReq(rr)) return;
        if (String(w.date || '').slice(0, 4) !== String(myear)) return;
        var nm = specialNameOfLog(w, rr);
        if (!mSpec[nm]) { mSpec[nm] = { name: nm, hours: 0, count: 0 }; mOrder.push(nm); }
        mSpec[nm].hours += (+w.hours || 0);
        mSpec[nm].count++;
        mHours += (+w.hours || 0);
        mCount++;
      });
      var mRows = mOrder.map(function (k) { return mSpec[k]; }).sort(function (a, b) { return b.hours - a.hours; });
      var mMan = Math.round(mHours / hoursPerDay() * 10) / 10;
      var mSpecialN = mRows.filter(function (x) { return x.name !== MAINT_DEFAULT; }).length;
      html += '<div class="card section"><div class="card-head"><div class="card-title">' + myear + ' 年度维护构成' +
        '<span class="count">' + maintReqs.length + ' 个维护容器</span></div>' +
        '<span class="card-sub">' + (ui.stats.mode === 'year' ? '按年度汇总' : '无论按月还是按年，维护都按整年汇总') + '</span></div><div class="card-body">';
      html += '<div class="kpis">' +
        kpiA({ label: '维护总工时', val: Math.round(mHours * 10) / 10 + '<small>h</small>', sub: '来自 ' + myear + ' 年维护日报', info: '该年度全部维护需求日报工时合计' }) +
        kpiA({ label: '折合人天', val: mMan + '<small>人天</small>', sub: hoursPerDay() + ' 小时 = 1 人天', info: '按设置里的每日标准工时折算' }) +
        kpiA({ label: '日报条数', val: mCount + '<small>条</small>', sub: mCount ? '有日报才算产生工作量' : '本年度还没有维护日报', info: '维护不做评估，只有日报才计入工作量' }) +
        kpiA({ label: '专项个数', val: mSpecialN + '<small>个</small>', sub: '另有日常维护（非专项）', info: '专项用于把维护日报归类，不计人天、不排期' }) +
        '</div>';
      if (!mRows.length) html += emptyBox('本年度还没有维护日报', '在「每日日报」里选择维护需求并选好专项');
      else {
        var mMax = mRows[0].hours || 1;
        mRows.forEach(function (row) {
          var pct = Math.max(3, Math.round(row.hours / mMax * 100));
          html += '<div class="bar-row"><div class="bar-name" title="' + esc(row.name) + '">' + esc(row.name) + '</div>' +
            '<div class="bar-track"><div class="bar-fill maint" style="width:' + pct + '%"></div></div>' +
            '<div class="bar-val">' + fmtHours(row.hours) + ' · ' + (Math.round(row.hours / hoursPerDay() * 10) / 10) + ' 人天（' + row.count + ' 条）</div></div>';
        });
      }
      html += '<div class="note-bar" style="margin-top:10px"><b>说明：</b>这里只回答「今年维护花了多少」和「花在哪些事上」；维护需求不做评估、没有工期与预算，因此不出现完成率、进度、超期等指标，也不计入项目需求交付率。</div>';
      html += '</div></div>';
    }

    /* 实际工时与开发周期 */
    var wlRows = projectReqs.filter(function (r) {
      if (!worklogsOf(r.id).length) return false;
      if (inRange(r.proposeDate, rg)) return true;
      if (r.estimate && inRange(r.estimate.endDate, rg)) return true;
      if (r.complete && inRange(r.complete.date, rg)) return true;
      if (r.deliver && inRange(r.deliver.date, rg)) return true;
      return false;
    }).sort(function (a, b) {
      var ca = cycleOf(a), cb = cycleOf(b);
      return (cb ? cb.days : 0) - (ca ? ca.days : 0);
    });

    html += '<div class="card section"><div class="card-head"><div class="card-title">' + rg.label + ' · 实际工时与开发周期</div>' +
      '<span class="card-sub">项目需求 ' + wlRows.length + ' 条 · ' + (Math.round(projectHours * 10) / 10) + ' h</span></div><div class="card-body" style="padding-top:0">';
    html += '<div class="note-bar"><b>统计口径：</b>仅统计项目需求；实际工时 = 该需求全部日报工时之和；折算人天 = 工时 / ' + hoursPerDay() + '；' +
      '开发周期 = 首条日报日期至最后一条日报日期（若已完成 / 交付，取较晚的完成或交付日期），含头尾自然日。</div>';
    if (!wlRows.length) html += emptyBox('本期暂无项目需求工时数据', '在「每日日报」中记录项目工时后即可统计');
    else {
      html += '<div class="table-wrap" style="box-shadow:none;border:none"><table class="tbl"><thead><tr>' +
        '<th style="min-width:210px">需求</th><th>项目</th><th>评估工时</th><th>实际工时</th><th>偏差</th>' +
        '<th>评估工期</th><th>开发周期</th><th>填报天数</th><th>状态</th></tr></thead><tbody>';
      wlRows.forEach(function (r) {
        var p = projectOf(r);
        var plan = plannedHours(r);
        var act = actualHoursOf(r.id);
        var cyc = cycleOf(r);
        var pd = plannedDays(r);
        var diff = plan == null ? null : act - plan;
        var diffHtml = diff == null ? '<span style="color:var(--muted)">—</span>' :
          (diff > 0 ? '<span style="color:var(--red);font-weight:600">+' + (Math.round(diff * 10) / 10) + ' h</span>' :
            '<span style="color:var(--green)">' + (Math.round(diff * 10) / 10) + ' h</span>');
        html += '<tr>' +
          '<td><div class="t-name" data-act="open-req" data-id="' + r.id + '">' + esc(r.name) + '</div><div class="t-sub">' + esc(r.no) + '</div></td>' +
          '<td style="font-size:12.5px;color:var(--sub)">' + esc(p ? p.name : '—') + '</td>' +
          '<td class="num">' + (plan == null ? '—' : fmtHours(plan)) + '</td>' +
          '<td class="num"><b>' + fmtHours(act) + '</b><div style="font-size:11px;color:var(--muted)">' + (Math.round(act / hoursPerDay() * 10) / 10) + ' 人天</div></td>' +
          '<td class="num">' + diffHtml + '</td>' +
          '<td class="num">' + (pd == null ? '—' : pd + ' 天') + '</td>' +
          '<td class="num">' + (cyc ? '<b>' + cyc.days + ' 天</b><div style="font-size:11px;color:var(--muted)">' + fmtDate(cyc.start) + ' → ' + fmtDate(cyc.end) + '</div>' : '—') + '</td>' +
          '<td class="num">' + (cyc ? cyc.activeDays : '—') + '</td>' +
          '<td>' + stBadge(r) + '</td></tr>';
      });
      html += '</tbody></table></div>';
    }
    html += '</div></div>';

    /* 项目明细 */
    html += '<div class="card section"><div class="card-head"><div class="card-title">本期项目与需求完成情况</div><span class="card-sub">' + touchedProjects.length + ' 个项目</span></div><div class="card-body" style="padding-top:0">';
    if (!touchedProjects.length) html += emptyBox('本期没有需求活动', '切换月份 / 年度查看更多');
    else {
      html += '<div class="table-wrap" style="box-shadow:none;border:none"><table class="tbl"><thead><tr><th>项目</th><th>本期新增</th><th>本期完成</th><th>本期交付</th><th>评估工作量</th><th>实际工时</th><th>项目状态</th></tr></thead><tbody>';
      touchedProjects.sort(function (a, b) { return (workloadMap[b] || 0) - (workloadMap[a] || 0); }).forEach(function (pid) {
        var p = byId(ps, pid);
        var list = byProject[pid];
        var n1 = list.filter(function (r) { return inRange(r.proposeDate, rg); }).length;
        var n2 = list.filter(function (r) { return r.complete && inRange(r.complete.date, rg); }).length;
        var n3 = list.filter(function (r) { return r.deliver && inRange(r.deliver.date, rg); }).length;
        var actP = projectWorkInRange.filter(function (w) {
          var rr = byId(rs, w.reqId);
          return rr && rr.projectId === pid;
        }).reduce(function (s, w) { return s + (+w.hours || 0); }, 0);
        html += '<tr>' +
          '<td><div class="t-name" data-act="open-project" data-id="' + pid + '">' + esc(p ? p.name : '未关联项目') + '</div><div class="t-sub">' + esc(p ? p.code : '') + '</div></td>' +
          '<td class="num">' + n1 + '</td><td class="num">' + n2 + '</td><td class="num">' + n3 + '</td>' +
          '<td class="num">' + (workloadMap[pid] || 0) + ' 人天</td>' +
          '<td class="num"><b>' + fmtHours(actP) + '</b><div style="font-size:11px;color:var(--muted)">' + (Math.round(actP / hoursPerDay() * 10) / 10) + ' 人天</div></td>' +
          '<td>' + (p ? pStatusBadge(p.status) : '—') + '</td></tr>';
      });
      html += '</tbody></table></div>';
    }
    html += '</div></div>';

    /* 需求明细 */
    html += '<div class="card section"><div class="card-head"><div class="card-title">本期需求明细</div><span class="card-sub">' + activeReqs.length + ' 条</span></div><div class="card-body" style="padding-top:0">';
    if (!activeReqs.length) html += emptyBox('本期没有需求记录');
    else {
      var sorted = activeReqs.slice().sort(function (a, b) {
        var da = workloadAttrDate(a) || '', db = workloadAttrDate(b) || '';
        return da < db ? 1 : -1;
      });
      html += '<div class="table-wrap" style="box-shadow:none;border:none"><table class="tbl"><thead><tr><th>需求</th><th>项目</th><th>状态</th><th>评估工作量</th><th>实际工时</th><th>实施人</th><th>关键节点</th></tr></thead><tbody>';
      sorted.forEach(function (r) {
        var p = projectOf(r);
        var nodes = [];
        if (inRange(r.proposeDate, rg)) nodes.push('提出 ' + fmtDate(r.proposeDate));
        if (r.estimate && inRange(String(r.estimate.at).slice(0, 10), rg)) nodes.push('评估');
        if (r.complete && inRange(r.complete.date, rg)) nodes.push('完成 ' + fmtDate(r.complete.date));
        if (r.deliver && inRange(r.deliver.date, rg)) nodes.push('交付 ' + fmtDate(r.deliver.date));
        if (!nodes.length && r.estimate) nodes.push('工期 ' + fmtDate(r.estimate.startDate) + ' ~ ' + fmtDate(r.estimate.endDate));
        html += '<tr>' +
          '<td><div class="t-name" data-act="open-req" data-id="' + r.id + '">' + esc(r.name) + '</div><div class="t-sub">' + esc(r.no) + '</div></td>' +
          '<td style="font-size:12.5px;color:var(--sub)">' + esc(p ? p.name : '—') + '</td>' +
          '<td>' + stBadge(r) + '</td>' +
          '<td class="num">' + ((r.estimate && r.estimate.workload) ? r.estimate.workload + ' 人天' : '—') + '</td>' +
          '<td class="num">' + (worklogsOf(r.id).length ? '<b>' + fmtHours(actualHoursOf(r.id)) + '</b>' : '—') + '</td>' +
          '<td>' + esc((r.estimate && r.estimate.owner) || '—') + '</td>' +
          '<td style="font-size:12px;color:var(--sub)">' + esc(nodes.join(' · ') || '—') + '</td></tr>';
      });
      html += '</tbody></table></div>';
    }
    html += '</div></div>';

    $('#page-stats').innerHTML = html;

    $$('#statSeg button').forEach(function (b) {
      b.onclick = function () {
        ui.stats.mode = this.getAttribute('data-mode');
        if (ui.stats.mode === 'year') ui.stats.period = String(managedYearDefault(new Date().getFullYear()));
        else ui.stats.period = (function () { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1); })();
        renderStats();
      };
    });
    var sp = $('#statPeriod');
    if (sp) sp.onchange = function () { if (this.value) { ui.stats.period = this.value; renderStats(); } };
  }

  /* ---------------- 数据导出 ---------------- */
  function currentMonthRange() {
    var d = new Date();
    var y = d.getFullYear(), m = d.getMonth() + 1;
    return {
      from: y + '-' + pad(m) + '-01',
      to: y + '-' + pad(m) + '-' + new Date(y, m, 0).getDate()
    };
  }

  function renderExport() {
    destroyPickers($('#page-export'));
    var e = ui.exp;
    if (e.type === 'proj' || e.type === 'all') e.type = 'req';
    var types = [
      { k: 'req', l: '需求清单' },
      { k: 'workload', l: '工作量统计' },
      { k: 'work', l: '工时日报' },
      { k: 'weekly', l: '工作周报' }
    ];

    /* 工作周报：独立版式，页面由 weekly.js 渲染 */
    if (e.type === 'weekly') {
      if (!e.wkWeek) e.wkWeek = weekStartOf(today());
      if (window.WeeklyStore.isLoaded()) window.WeeklyStore.ensure(e.wkWeek);
      $('#page-export').innerHTML = window.WeeklyStore.pageHtml();
      window.WeeklyStore.bind($('#page-export'));
      $$('#expType button').forEach(function (b) {
        b.onclick = function () {
          e.type = this.getAttribute('data-t');
          renderExport();
        };
      });
      return;
    }

    var html = '<div class="card"><div class="card-head"><div class="card-title">导出条件</div><span class="card-sub">Excel / CSV</span></div><div class="card-body">';
    html += '<div class="form-grid">';
    html += '<div class="field span2"><label>导出内容</label><div class="seg" id="expType">' +
      types.map(function (t) {
        return '<button data-t="' + t.k + '" class="' + (e.type === t.k ? 'active' : '') + '">' + t.l + '</button>';
      }).join('') + '</div></div>';

    html += '<div class="field"><label>所属项目</label>' +
      comboBox('expProject', [{ v: '', l: '全部项目' }].concat(D().projects.map(function (p) {
        return { v: p.id, l: p.code + ' · ' + p.name };
      })), e.project, '搜索项目') + '</div>';

    if (e.type === 'workload') {
      var ylist = managedYears().slice().sort(function (a, b) { return b - a; });
      if (ylist.indexOf(+e.year) < 0) e.year = String(ylist[0]);
      html += '<div class="field"><label>统计年份</label><select class="select" id="expYear">' +
        ylist.map(function (y) { return opt(String(y), y + ' 年', e.year); }).join('') + '</select></div>';
    }
    if (e.type === 'req') {
      html += '<div class="field"><label>需求状态</label><select class="select" id="expStatus">' + opt('', '全部状态', e.status) +
        Object.keys(REQ_ST).map(function (k) { return opt(k, REQ_ST[k].l, e.status); }).join('') + '</select></div>';
      html += '<div class="field"><label>日期字段</label><select class="select" id="expField">' +
        opt('proposeDate', '发起日期', e.dateField) + opt('completeDate', '完成日期', e.dateField) +
        opt('deliverDate', '交付日期', e.dateField) + opt('updateDate', '最后更新', e.dateField) + '</select></div>';
      html += '<div class="field"><label>关键词</label><input class="input" id="expQ" placeholder="需求名称 / 编号 / 项目" value="' + esc(e.q) + '"></div>';
    }
    if (e.type === 'work') {
      html += '<div class="field"><label>填报人</label><input class="input" id="expQ" placeholder="姓名，留空为全部" value="' + esc(e.q) + '"></div>';
    }
    if (e.type !== 'workload') {
      html += '<div class="field span2"><label>日期范围</label>' +
        '<div class="date-range" data-picker-range>' +
        '<span class="dr-icon">' + icon('calendar', 14) + '</span>' +
        '<input class="dr-input" data-dr="start" id="expFrom" placeholder="开始日期" value="' + esc(e.from) + '" autocomplete="off">' +
        '<span class="dr-sep">至</span>' +
        '<input class="dr-input" data-dr="end" id="expTo" placeholder="结束日期" value="' + esc(e.to) + '" autocomplete="off">' +
        '<button type="button" class="dr-clear" data-dr-clear title="清空日期范围">' + icon('close', 12) + '</button>' +
        '</div></div>';
    }
    html += '</div>';

    var tips = {
      req: '按「项目 → 需求」两级汇总，同一项目的多行合并项目名称；覆盖已记录、已评估、实施中、已完成、已交付的全部需求。年度维护需求也列在其中，状态写「全年进行中」，工期与评估工作量留空。',
      work: '逐条导出日报明细，日期区间按日报填写日期筛选，末行为工时合计。',
      workload: '汇总所选年份有日报填写的需求（含年度维护需求），按项目分组汇总，末行为合计；实际工作量取日报工时折算人天。'
    };
    html += '<div class="hint" style="margin-top:12px;line-height:1.8">' + tips[e.type] + '</div>';
    html += '<div style="display:flex;gap:8px;margin-top:18px"><button class="btn primary" data-act="do-export" data-fmt="xls">' + icon('download', 15) + '导出 Excel</button>' +
      '<button class="btn" data-act="do-export" data-fmt="csv">导出 CSV</button></div>';
    html += '</div></div>';

    var rows = buildExportRows();
    html += '<div class="card section" style="margin-top:16px"><div class="card-head"><div class="card-title">导出预览</div><span class="card-sub">共 ' + rows.count + ' 条记录</span></div><div class="card-body">';
    var notes = {
      req: 'Excel 为 .xls 格式（HTML 表格），同一项目的多行会合并项目名称单元格；CSV 为 UTF-8 编码，项目名称逐行重复，便于筛选。',
      work: '「工时日报」按日报填写日期筛选，末行为合计；CSV 为 UTF-8 编码，适合导入其他系统。',
      workload: '「工作量统计」包含有日报填写的需求与年度维护需求，按项目分组并合并项目名称，末行为合计；实际工作量按每日标准工时折算人天。'
    };
    html += '<div class="note-bar"><b>说明：</b>' + notes[e.type] + '</div>';
    if (!rows.count) html += emptyBox('当前条件没有匹配记录');
    else {
      var minW = e.type === 'work' ? 900 : 1080;
      var mergeMap = {}, skipRow = {};
      (rows.merges || []).forEach(function (m) {
        mergeMap[m.row] = m.span;
        for (var k = 1; k < m.span; k++) skipRow[m.row + k] = true;
      });
      html += '<div class="table-wrap export-preview"><table class="tbl" style="min-width:' + minW + 'px"><thead><tr>' +
        rows.headers.map(function (h) {
          return '<th style="white-space:nowrap">' + esc(h) + '</th>';
        }).join('') + '</tr></thead><tbody>';
      rows.rows.forEach(function (row, ri) {
        html += '<tr>';
        row.forEach(function (c, ci) {
          if (ci === 0 && mergeMap[ri]) {
            html += '<td rowspan="' + mergeMap[ri] + '" style="font-size:12.5px;line-height:1.6;font-weight:600">' + esc(c) + '</td>';
            return;
          }
          if (ci === 0 && skipRow[ri]) return;
          var st = 'font-size:12.5px;line-height:1.6';
          if (e.type === 'work') {
            if (ci === 5 || ci === 6) st += ';text-align:right';
          } else {
            if (ci === 2) st += ';text-align:center;color:var(--sub)';
            else if (ci === 7 || ci === 10) st += ';text-align:right';
          }
          html += '<td style="' + st + '">' + esc(c) + '</td>';
        });
        html += '</tr>';
      });
      html += '</tbody></table></div>';
      html += '<div style="font-size:12px;color:var(--muted);margin-top:8px">预览与导出文件内容一致，表格可横向滚动查看；导出 Excel / CSV 使用右上角的按钮。</div>';
    }
    html += '</div></div>';

    $('#page-export').innerHTML = html;

    $$('#expType button').forEach(function (b) {
      b.onclick = function () {
        var next = this.getAttribute('data-t');
        if (next === 'work' && e.type !== 'work' && !e.workRangeSet) {
          var mr = currentMonthRange();
          e.from = mr.from;
          e.to = mr.to;
          e.workRangeSet = true;
        }
        e.type = next;
        renderExport();
      };
    });
    var bind = function (id, key) {
      var el = $('#' + id);
      if (el) el.onchange = function () { e[key] = this.value; renderExport(); };
    };
    bind('expProject', 'project'); bind('expStatus', 'status'); bind('expField', 'dateField');
    bind('expFrom', 'from'); bind('expTo', 'to'); bind('expYear', 'year');
    var dr = $('.date-range');
    if (dr) {
      dr.addEventListener('pm-range-change', function (ev) {
        e.from = ev.detail.from || '';
        e.to = ev.detail.to || '';
        renderExport();
      });
      var drClear = $('[data-dr-clear]', dr);
      if (drClear) drClear.onclick = function () { e.from = ''; e.to = ''; renderExport(); };
    }
    var q = $('#expQ');
    if (q) q.oninput = function () { e.q = this.value; clearTimeout(q._t); q._t = setTimeout(function () { renderExport(); var el = $('#expQ'); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }, 300); };
  }

  function reqDateBy(r, field) {
    if (field === 'completeDate') return r.complete ? r.complete.date : '';
    if (field === 'deliverDate') return r.deliver ? r.deliver.date : '';
    if (field === 'updateDate') return r.updatedAt ? String(r.updatedAt).slice(0, 10) : '';
    return r.proposeDate || '';
  }

  function mdText(h) {
    if (!h) return '—';
    return (Math.round(h / hoursPerDay() * 10) / 10) + ' 人天';
  }

  function buildSheet(type) {
    if (type === 'work') {
      var e0 = ui.exp;
      var headers0 = ['日期', '需求编号', '需求名称', '所属项目', '填报人', '工时(小时)', '折合人天', '工作内容'];
      var logs = (D().worklogs || []).filter(function (w) {
        var r = byId(D().requirements, w.reqId);
        if (e0.project && (!r || r.projectId !== e0.project)) return false;
        if (e0.from && (!w.date || w.date < e0.from)) return false;
        if (e0.to && (!w.date || w.date > e0.to)) return false;
        if (e0.q) {
          var p = r ? projectOf(r) : null;
          var hay = (w.person || '') + ' ' + (w.content || '') + ' ' + (r ? r.name + ' ' + r.no : '') + ' ' + (p ? p.name : '');
          if (hay.toLowerCase().indexOf(e0.q.toLowerCase()) < 0) return false;
        }
        return true;
      }).sort(function (a, b) {
        if (a.date !== b.date) return a.date < b.date ? 1 : -1;
        return (a.createdAt || '') < (b.createdAt || '') ? 1 : -1;
      });
      var wrows = logs.map(function (w) {
        var r = byId(D().requirements, w.reqId);
        var p = r ? projectOf(r) : null;
        return [fmtDate(w.date), r ? r.no : '', r ? r.name : '', p ? p.name : '', w.person || '',
        Math.round((+w.hours || 0) * 10) / 10, Math.round((+w.hours || 0) / hoursPerDay() * 10) / 10, w.content || ''];
      });
      var totalH = logs.reduce(function (s, w) { return s + (+w.hours || 0); }, 0);
      wrows.push(['合计', '', '', '', '', Math.round(totalH * 10) / 10, Math.round(totalH / hoursPerDay() * 10) / 10, '共 ' + logs.length + ' 条日报']);
      return { headers: headers0, rows: wrows, count: logs.length, title: '工时日报' };
    }

    var e = ui.exp;
    var workload = type === 'workload';
    var year = +e.year || new Date().getFullYear();
    var headers = ['项目名称', '需求内容', '当前状态', '发起人', '发起日期', '评估开始时间', '评估结束时间', '评估工作量', '实际开始时间', '实际完成时间', '实际工作量'];
    var allLogs = D().worklogs || [];

    var reqs = D().requirements.filter(function (r) {
      if (e.project && r.projectId !== e.project) return false;
      if (e.status && !workload && r.status !== e.status) return false;
      if (e.q && !workload) {
        var p = projectOf(r);
        if ((r.name + ' ' + r.no + ' ' + (p ? p.name : '')).toLowerCase().indexOf(e.q.toLowerCase()) < 0) return false;
      }
      if (workload) {
        if (['running', 'completed', 'delivered'].indexOf(r.status) < 0) return false;
        var ylogs = allLogs.filter(function (w) {
          return w.reqId === r.id && String(w.date || '').slice(0, 4) === String(year);
        });
        if (!ylogs.length) return false;
      } else {
        var d = reqDateBy(r, e.dateField);
        if (e.from && (!d || d < e.from)) return false;
        if (e.to && (!d || d > e.to)) return false;
      }
      return true;
    });

    var byProject = {};
    reqs.forEach(function (r) {
      var pid = r.projectId || '__none__';
      (byProject[pid] = byProject[pid] || []).push(r);
    });
    var projOrder = D().projects.slice().sort(function (a, b) {
      return String(a.code || '').localeCompare(String(b.code || '')) || String(a.name || '').localeCompare(String(b.name || ''));
    }).map(function (p) { return p.id; }).filter(function (pid) { return byProject[pid]; });
    if (byProject.__none__) projOrder.push('__none__');

    var stIdx = function (r) { return (REQ_ST[r.status] || {}).i || 0; };
    var rows = [], merges = [], totalHours = 0;
    projOrder.forEach(function (pid) {
      var p = pid === '__none__' ? null : byId(D().projects, pid);
      var pname = p ? p.name : '未关联项目';
      var list = byProject[pid].slice().sort(function (a, b) {
        var da = a.proposeDate || '', db = b.proposeDate || '';
        if (da !== db) return da < db ? -1 : 1;
        return stIdx(a) - stIdx(b);
      });
      list.forEach(function (r) {
        var est = r.estimate || {};
        var maint = isMaintenanceReq(r);
        var logs = allLogs.filter(function (w) { return w.reqId === r.id; })
          .slice().sort(function (a, b) { return String(a.date || '') < String(b.date || '') ? -1 : 1; });
        if (workload) logs = logs.filter(function (w) { return String(w.date || '').slice(0, 4) === String(year); });
        var first = logs.length ? logs[0].date : '';
        var done = (r.complete && r.complete.date) || (r.deliver && r.deliver.date) || '';
        var hours = logs.reduce(function (s, w) { return s + (+w.hours || 0); }, 0);
        if (workload) totalHours += hours;
        rows.push([
          pname,
          r.name || '',
          maint ? '全年进行中' : ((REQ_ST[r.status] || {}).l || r.status),
          r.proposer ? String(r.proposer).replace(/（[^）]*）|\([^)]*\)/g, '').trim() : '',
          fmtDate(r.proposeDate) || '—',
          maint ? '—' : (fmtDate(est.startDate) || '—'),
          maint ? '—' : (fmtDate(est.endDate) || '—'),
          maint ? '—' : (est.workload ? (+est.workload) + ' 人天' : '—'),
          fmtDate(first) || '—',
          fmtDate(done) || '—',
          hours ? mdText(hours) : '—'
        ]);
      });
      if (list.length) merges.push({ row: rows.length - list.length, span: list.length });
    });

    if (workload && rows.length) {
      rows.push(['合计', '共 ' + reqs.length + ' 项（需求与维护，' + year + ' 年）', '', '', '', '', '', '', '', '', mdText(totalHours)]);
    }

    return {
      headers: headers, rows: rows, merges: merges, count: reqs.length,
      title: workload ? (year + '年工作量统计') : '需求清单'
    };
  }

  function buildExportRows() {
    var t = ui.exp.type;
    return buildSheet(t === 'work' ? 'work' : (t === 'workload' ? 'workload' : 'req'));
  }

  /* ---------------- 设置页 ---------------- */
  /* ---------------- 设置 ---------------- */
  var SET_TABS = [
    { k: 'basic', l: '默认与口径' },
    { k: 'people', l: '人员名单' },
    { k: 'cal', l: '工作日与工时' },
    { k: 'years', l: '年份管理' },
    { k: 'backup', l: '云端备份' },
    { k: 'flow', l: '状态流转' },
    { k: 'data', l: '数据与存储' }
  ];
  var pendingCal = null;

  /* ---------------- 云端备份（百度网盘） ---------------- */
  var backupInfo = null;
  var backupLoading = null;
  var backupPollTimer = null;
  var backupBusy = false;
  var BK_FREQ = { 10: '10 分钟', 15: '15 分钟', 30: '30 分钟', 120: '2 小时', 240: '4 小时', 480: '8 小时', 1440: '24 小时' };

  function bkLabel(m) { return BK_FREQ[+m] || (+m + ' 分钟'); }

  function bkApi(method, url, body) {
    var opt = { method: method, cache: 'no-store' };
    if (body !== undefined) { opt.headers = { 'Content-Type': 'application/json' }; opt.body = JSON.stringify(body); }
    return fetch(url, opt).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) throw new Error((j && j.error) || ('HTTP ' + r.status));
        return j || {};
      });
    });
  }

  function loadBackupInfo() {
    if (!Store.S.native) { backupInfo = { supported: false }; return Promise.resolve(backupInfo); }
    if (backupLoading) return backupLoading;
    backupLoading = bkApi('GET', '/api/backup/status')
      .then(function (j) { backupInfo = j; backupLoading = null; return j; })
      .catch(function (e) {
        backupInfo = { supported: true, error: (e && e.message) || String(e) };
        backupLoading = null;
        return backupInfo;
      });
    return backupLoading;
  }

  function bkTime(ts) {
    if (!ts) return '—';
    if (typeof ts === 'number') return fmtDateTime(new Date(ts).toISOString());
    return fmtDateTime(ts);
  }

  function renderBackupPanel() {
    if (!Store.S.native) {
      return '<div class="card"><div class="card-head"><div class="card-title">百度网盘自动备份</div>' +
        '<span class="badge gray">仅桌面版</span></div><div class="card-body">' +
        '<div class="note-bar"><b>说明：</b>自动备份只提供在 <b>WorkLedger 桌面便携版</b>。浏览器无法在关闭页面后继续定时上传，也不适合保存 SecretKey。</div>' +
        '<div style="font-size:13px;color:var(--text-2);line-height:1.9;margin-top:12px">' +
        '请打开 <code class="code-chip">WorkLedger-桌面版</code> 中的 exe，在「设置 → 云端备份」里填写 AppKey、SecretKey 并授权。HTML 版的数据仍可通过「数据导出」页手动备份。</div>' +
        '</div></div>';
    }

    if (!backupInfo) {
      loadBackupInfo().then(function () {
        if (ui.page === 'settings' && ui.settings.tab === 'backup') renderSettings();
      });
      return '<div class="card"><div class="card-body" style="color:var(--muted)">正在读取备份状态…</div></card>';
    }
    if (backupInfo.error || backupInfo.supported === false) {
      return '<div class="card"><div class="card-head"><div class="card-title">百度网盘自动备份</div><span class="badge red">不可用</span></div>' +
        '<div class="card-body"><div class="note-bar">读取备份服务失败：' + esc(backupInfo.error || '当前版本不支持') + '。请重启桌面版后重试。</div></div></div>';
    }

    var cfg = backupInfo.config || {};
    var tk = backupInfo.token || {};
    var st = backupInfo.state || {};
    var warn = backupInfo.warnings || [];
    var authText = tk.authorized
      ? '已授权' + (tk.expiresAt ? '（有效期至 ' + bkTime(tk.expiresAt) + '）' : '')
      : (cfg.configured ? '等待授权' : '未配置凭据');
    var resultText = st.lastResult === 'success' ? '成功' : (st.lastResult === 'unchanged' ? '数据无变化，已跳过' : (st.lastResult === 'error' ? '失败' : '—'));

    var html = '<div class="card"><div class="card-head"><div class="card-title">百度网盘自动备份</div>' +
      '<div>' + (cfg.configured ? (tk.authorized ? '<span class="badge green">已授权</span>' : '<span class="badge amber">待授权</span>') : '<span class="badge gray">未配置</span>') +
      ' ' + (cfg.enabled ? '<span class="badge blue">自动备份开</span>' : '<span class="badge gray">自动备份关</span>') +
      (st.running ? ' <span class="badge purple">正在备份</span>' : '') + '</div></div>' +
      '<div class="card-body">' +
      '<div class="note-bar"><b>说明：</b>按设定频率检查 data 目录，内容有变化时打包为 zip 上传到百度网盘；未变化不重复上传。打开应用时若距上次同步超过设定频率，会立即补一次同步；关闭应用时若检测到数据变化，会提示是否同步后再退出。凭据与授权 token 使用 Windows 本机加密（DPAPI）保存，不写入 data.json，也不会进入备份包。</div>' +
      (warn.length ? '<div class="note-bar" style="margin-top:10px;background:#fff6e8;color:#b25a00">' + warn.map(esc).join('<br>') + '</div>' : '') +
      '<div style="margin-top:12px">' +
      '<div class="kv"><span class="k">授权状态</span><span class="v">' + esc(authText) + '</span></div>' +
      '<div class="kv"><span class="k">上次检查</span><span class="v">' + esc(bkTime(st.lastCheckAt)) + '</span></div>' +
      '<div class="kv"><span class="k">上次同步</span><span class="v">' + esc(bkTime(st.lastSyncAt)) + '</span></div>' +
      '<div class="kv"><span class="k">上次成功</span><span class="v">' + esc(st.lastSuccessAt ? bkTime(st.lastSuccessAt) + (st.lastSize ? ' · ' + fmtBytes(st.lastSize) : '') : '—') + '</span></div>' +
      '<div class="kv"><span class="k">最近结果</span><span class="v">' + esc(resultText) + '</span></div>' +
      '<div class="kv"><span class="k">下次检查</span><span class="v">' + esc(!cfg.enabled ? '未开启自动备份' : (!tk.authorized ? '授权后开始计时' : bkTime(st.nextRunAt))) + '</span></div>' +
      '<div class="kv"><span class="k">远端最新</span><span class="v" style="font-size:12px">' + esc(st.lastRemotePath || '—') + '</span></div>' +
      (st.lastError ? '<div class="kv"><span class="k">上次错误</span><span class="v" style="color:#c92a2a">' + esc(st.lastError) + '</span></div>' : '') +
      '<div class="kv"><span class="k">配置目录</span><span class="v" style="font-size:12px">' + esc(backupInfo.configDir || '') + '</span></div>' +
      '</div>' +
      '<div style="display:flex;gap:8px;margin-top:16px;flex-wrap:wrap">' +
      '<button class="btn primary" data-act="backup-auth">' + icon('check', 15) + (tk.authorized ? '重新授权百度网盘' : '授权百度网盘') + '</button>' +
      '<button class="btn" data-act="backup-run" ' + (backupBusy ? 'disabled' : '') + '>' + icon('download', 15) + (backupBusy ? '备份中…' : '立即备份') + '</button>' +
      '<button class="btn" data-act="backup-test" ' + (backupBusy ? 'disabled' : '') + '>测试连接</button>' +
      '<button class="btn" data-act="backup-refresh">刷新状态</button>' +
      '<button class="btn" data-act="backup-open-config">打开配置文件夹</button>' +
      '</div></div></div>';

    html += '<div class="card section"><div class="card-head"><div class="card-title">凭据与上传频率</div>' +
      '<span class="card-sub">修改后点「保存配置」生效</span></div><div class="card-body">' +
      '<div class="bk-grid">' +
      '<div class="field"><label>AppKey（应用 Key）</label><input class="input" id="bkAppKey" value="' + esc(cfg.appKey || '') + '" placeholder="百度网盘开放平台 AppKey"></div>' +
      '<div class="field"><label>SecretKey（应用密钥）</label><input type="password" class="input" id="bkAppSecret" value="" placeholder="' +
      (cfg.hasAppSecret ? '已保存 ' + esc(cfg.appSecretMasked) + '，留空表示不修改' : '粘贴 SecretKey') + '"></div>' +
      '<div class="field"><label>SignKey（可选）</label><input type="password" class="input" id="bkSignKey" value="" placeholder="' +
      (cfg.hasSignKey ? '已保存 ' + esc(cfg.signKeyMasked) + '，留空表示不修改' : '当前流程不使用，可留空') + '"></div>' +
      '<div class="field"><label>OAuth 回调地址</label><input class="input" id="bkRedirect" value="' + esc(cfg.redirectUri || '') + '" placeholder="http://127.0.0.1:17897/api/baidu/callback"></div>' +
      '<div class="field"><label>远端目录</label><input class="input" id="bkRemote" value="' + esc(cfg.remoteRoot || '') + '" placeholder="/apps/WorkLedgerBackup/"></div>' +
      '<div class="field"><label>上传频率</label><select class="select" id="bkFreq">' +
      (cfg.frequencyOptions || [10, 15, 30, 120, 240, 480, 1440]).map(function (m) {
        return '<option value="' + m + '"' + (+cfg.frequencyMinutes === +m ? ' selected' : '') + '>' + bkLabel(m) + '</option>';
      }).join('') + '</select></div>' +
      '<div class="field"><label>远端保留版本</label><input type="number" class="input" id="bkKeep" min="1" max="500" step="1" value="' + (cfg.keepVersions || 30) + '" placeholder="30"></div>' +
      '<div class="field"><label>本机保留快照</label><input type="number" class="input" id="bkKeepLocal" min="0" max="50" step="1" value="' + (cfg.keepLocal === 0 ? 0 : (cfg.keepLocal || 5)) + '" placeholder="5"></div>' +
      '</div>' +
      '<div style="display:flex;gap:14px;align-items:center;margin-top:6px;flex-wrap:wrap">' +
      '<label style="display:inline-flex;gap:8px;align-items:center;font-size:13px;color:var(--text-2)">' +
      '<input type="checkbox" id="bkEnabled"' + (cfg.enabled ? ' checked' : '') + '> 开启自动备份</label>' +
      '<label style="display:inline-flex;gap:8px;align-items:center;font-size:13px;color:var(--text-2)">' +
      '<input type="checkbox" id="bkSkip"' + (cfg.skipUnchanged === false ? '' : ' checked') + '> 数据无变化时跳过大上传</label>' +
      '<button class="btn primary" data-act="backup-save">' + icon('check', 15) + '保存配置</button>' +
      '</div>' +
      '<div class="hint" style="margin-top:12px;line-height:1.9">' +
      '① 在百度网盘开放平台创建应用后，把 AppKey / SecretKey 填到这里；回调地址必须与应用后台填写的一致。<br>' +
      '② 点「授权百度网盘」会用系统浏览器打开授权页，登录并同意后自动回调，无需手工复制授权码。<br>' +
      '③ 备份包为 zip：<code class="code-chip">data.json</code> + <code class="code-chip">files/</code> + <code class="code-chip">picture/</code> + <code class="code-chip">manifest.json</code>，恢复时解压回 data 目录即可。' +
      '</div></div></div>';

    return html;
  }

  function fmtBytes(n) {
    n = +n || 0;
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    if (n < 1024 * 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + ' MB';
    return (n / 1024 / 1024 / 1024).toFixed(2) + ' GB';
  }

  function saveBackupForm() {
    var val = function (id) { var el = $('#' + id); return el ? el.value : ''; };
    var chk = function (id) { var el = $('#' + id); return el ? !!el.checked : false; };
    return bkApi('POST', '/api/backup/config', {
      appKey: val('bkAppKey').trim(),
      appSecret: val('bkAppSecret').trim(),
      signKey: val('bkSignKey').trim(),
      redirectUri: val('bkRedirect').trim(),
      remoteRoot: val('bkRemote').trim(),
      frequencyMinutes: +val('bkFreq') || 30,
      keepVersions: +val('bkKeep') || 30,
      keepLocal: (val('bkKeepLocal') === '' ? 5 : +val('bkKeepLocal')),
      enabled: chk('bkEnabled'),
      skipUnchanged: chk('bkSkip')
    }).then(function (j) { backupInfo = j.info || backupInfo; return j; });
  }

  function clearBackupPoll() {
    if (backupPollTimer) { clearTimeout(backupPollTimer); backupPollTimer = null; }
  }

  function scheduleBackupPoll() {
    clearBackupPoll();
    backupPollTimer = setTimeout(function () {
      backupPollTimer = null;
      if (ui.page !== 'settings' || ui.settings.tab !== 'backup') return;
      var ae = document.activeElement;
      if (ae && /^(INPUT|SELECT|TEXTAREA)$/.test(ae.tagName)) { scheduleBackupPoll(); return; }
      loadBackupInfo().then(function () {
        if (ui.page === 'settings' && ui.settings.tab === 'backup') renderSettings();
      });
    }, 6000);
  }

  function parseHolidayText(text, year) {
    var out = { holidays: [], workdays: [], errors: [], lines: 0 };
    String(text || '').split(/\r?\n/).forEach(function (raw) {
      var line = raw.replace(/[\u200b-\u200d\ufeff]/g, '').trim();
      if (!line) return;
      var name = line, ci = line.search(/[：:]/);
      if (ci > 0) name = line.slice(0, ci).trim();
      var m = /(\d{1,2})月(\d{1,2})日[^至]*?至\s*(?:(\d{1,2})月)?(\d{1,2})日/.exec(line);
      if (!m) { out.errors.push(line); return; }
      var m1 = +m[1], d1 = +m[2], m2 = m[3] ? +m[3] : m1, d2 = +m[4];
      var a = year + '-' + pad(m1) + '-' + pad(d1);
      var b = year + '-' + pad(m2) + '-' + pad(d2);
      if (b < a) { out.errors.push(line + '（跨年区间暂不支持）'); return; }
      var d = a, guard = 0;
      while (d <= b && guard++ < 60) {
        out.holidays.push({ date: d, name: name || '休息日' });
        d = Store.addDays(d, 1);
      }
      line.split(/[，,；;]/).forEach(function (seg) {
        if (seg.indexOf('上班') < 0 || seg.indexOf('放假') >= 0) return;
        var re = /(\d{1,2})月(\d{1,2})日/g, mm;
        while ((mm = re.exec(seg))) {
          out.workdays.push({ date: year + '-' + pad(+mm[1]) + '-' + pad(+mm[2]), name: (name || '') + '调休上班' });
        }
      });
      out.lines++;
    });
    var seenH = {}, seenW = {};
    out.holidays = out.holidays.filter(function (x) { if (seenH[x.date]) return false; seenH[x.date] = 1; return true; });
    out.workdays = out.workdays.filter(function (x) { if (seenW[x.date]) return false; seenW[x.date] = 1; return true; });
    return out;
  }

  function managedYears() {
    var s = D().settings || {};
    var ys = (s.managedYears || []).map(Number).filter(function (y) { return y >= 2000 && y <= 2100; });
    ys = ys.filter(function (y, i) { return ys.indexOf(y) === i; }).sort(function (a, b) { return a - b; });
    if (!ys.length) { for (var y = 2025; y <= 2030; y++) ys.push(y); }
    return ys;
  }
  function managedYearDefault(y) {
    var ys = managedYears();
    y = +y;
    return ys.indexOf(y) >= 0 ? y : ys[0];
  }
  function shiftManagedYear(cur, delta) {
    var ys = managedYears(), i = ys.indexOf(+cur);
    if (i < 0) i = 0;
    i = Math.max(0, Math.min(ys.length - 1, i + (+delta || 0)));
    return ys[i];
  }
  function applyManagedYears(list) {
    var ys = (list || []).map(Number).filter(function (y) { return y >= 2000 && y <= 2100; });
    ys = ys.filter(function (y, i) { return ys.indexOf(y) === i; }).sort(function (a, b) { return a - b; });
    if (!ys.length) { for (var y = 2025; y <= 2030; y++) ys.push(y); }
    D().settings.managedYears = ys;
    var last = ys[ys.length - 1];
    if (ys.indexOf(+ui.settings.year) < 0) ui.settings.year = last;
    if (ys.indexOf(+String(ui.stats.period).slice(0, 4)) < 0) {
      ui.stats.period = ui.stats.mode === 'year' ? String(last) : (last + '-01');
    }
    if (ys.indexOf(+ui.exp.year) < 0) ui.exp.year = String(last);
    return ys;
  }

  function calYearList() {
    return managedYears();
  }

  function renderCalPreview() {
    var box = $('#calPreview');
    if (!box) return;
    if (!pendingCal) { box.innerHTML = ''; return; }
    var p = pendingCal;
    var chips = function (list, cls) {
      return list.map(function (x) {
        return '<span class="cp-chip ' + cls + '">' + fmtDate(x.date) + ' ' + weekName(x.date) + ' · ' + esc(x.name) + '</span>';
      }).join('');
    };
    box.innerHTML = '<div class="cp-head">识别结果：休息日 <b>' + p.holidays.length + '</b> 天 · 调休上班 <b>' + p.workdays.length + '</b> 天 · 共 ' + p.lines + ' 条' +
      (p.errors.length ? ' · <span style="color:var(--red)">' + p.errors.length + ' 条无法识别</span>' : '') + '</div>' +
      '<div class="cp-chips">' + chips(p.holidays, 'off') + chips(p.workdays, 'on') + '</div>' +
      (p.errors.length ? '<div class="cp-err">未识别：' + p.errors.map(esc).join('；') + '</div>' : '');
  }

  /* ---------------- 常用工具 ---------------- */
  function renderTools() {
    var host = $('#page-tools');
    if (window.Tools) Tools.render(host);
    else host.innerHTML = '<div class="card"><div class="card-body hint">工具模块未加载</div></div>';
  }

  function renderSettings() {
    var s = Store.S;
    var native = !!s.native;
    var tab = ui.settings.tab || 'basic';
    var yearsManaged = managedYears();
    var year = +ui.settings.year || yearsManaged[0];
    if (yearsManaged.indexOf(year) < 0) { year = yearsManaged[0]; ui.settings.year = year; }
    var statusText = native ? '桌面版本地存储：改动自动写入 data.json，无需选择目录或授权'
      : ({
        ready: '已连接 data 目录，改动会自动写入 data/data.json',
        needPermission: '已记住上次的目录，需要重新授权后才能写入',
        none: '尚未连接 data 目录，数据暂存在浏览器本地',
        error: '写入失败：' + (s.errMsg || '未知错误'),
        unsupported: '当前浏览器不支持直接写文件'
      }[s.fsStatus] || '');

    var html = '<div class="set-tabs">' + SET_TABS.map(function (t) {
      return '<button class="set-tab' + (t.k === tab ? ' active' : '') + '" data-act="settings-tab" data-tab="' + t.k + '">' + t.l + '</button>';
    }).join('') + '</div>';

    /* ---- 默认与口径 ---- */
    if (tab === 'basic') {
      html += '<div class="card"><div class="card-head"><div class="card-title">默认人员</div>' +
        '<span class="card-sub">新增日报、评估时的默认值</span></div><div class="card-body">' +
        '<div style="display:flex;gap:14px;flex-wrap:wrap;align-items:flex-end">' +
        '<div class="field" style="width:210px"><label>默认填报人<span class="req">*</span></label>' +
        '<input class="input" id="setReporter" list="dlBarePeople" value="' + esc(defaultReporter()) + '" placeholder="姓名，例如 张伟">' + datalistPeople(true) + '</div>' +
        '<div class="field" style="width:210px"><label>默认实施人</label>' +
        '<input class="input" id="setOwner" list="dlBarePeople" value="' + esc(defaultOwner()) + '" placeholder="姓名，可多人以顿号分隔"></div>' +
        '<button class="btn primary" data-act="save-defaults">' + icon('check', 15) + '保存默认值</button>' +
        '</div>' +
        '<div style="font-size:12.5px;color:var(--muted);margin-top:10px;line-height:1.8">默认填报人用于「每日日报」的初始填报人（日报页手动改过会记住该人）；默认实施人会预填到评估的实施人。</div>' +
        '</div></div>';

      html += '<div class="card section"><div class="card-head"><div class="card-title">统计口径</div><span class="card-sub">用于工时与人天的换算</span></div><div class="card-body">' +
        '<div style="display:flex;gap:12px;align-items:flex-end;flex-wrap:wrap">' +
        '<div class="field" style="width:190px"><label>每日标准工时</label>' +
        '<input type="number" class="input" id="hpdInput" min="1" max="24" step="0.5" value="' + hoursPerDay() + '"></div>' +
        '<button class="btn primary" data-act="save-hours-per-day">' + icon('check', 15) + '保存</button></div>' +
        '<div class="hint" style="margin-top:8px">默认 8 小时 = 1 人天</div>' +
        '<div style="font-size:12.5px;color:var(--muted);margin-top:12px;line-height:1.8">当前：' + hoursPerDay() + ' 小时 = 1 人天；工作时间合计 ' + Store.workTimeTotal() + ' 小时/天（可在「工作日与工时」中调整）。<br>' +
        '实际工时 = 需求下全部日报工时之和；开发周期 = 首条日报日期至最后一条日报日期（已完成 / 交付的取较晚日期），含头尾自然日。</div>' +
        '</div></div>';
    }

    /* ---- 人员名单 ---- */
    if (tab === 'people') {
      html += '<div class="card section"><div class="card-head"><div class="card-title">需求提出人名单</div>' +
        '<span class="pill">共 ' + peopleOf().length + ' 人</span></div><div class="card-body">' +
        (peopleOf().length ? '<div class="tbl-wrap"><table class="tbl"><thead><tr><th style="width:60px">序号</th><th>部门</th><th>姓名</th><th style="width:90px">操作</th></tr></thead><tbody>' +
          peopleOf().map(function (p, i) {
            return '<tr><td>' + (i + 1) + '</td><td>' + (esc(p.dept) || '<span style="color:var(--muted)">未填部门</span>') + '</td><td><b>' + esc(p.name) + '</b></td>' +
              '<td><button class="btn sm danger" data-act="del-person" data-id="' + p.id + '">删除</button></td></tr>';
          }).join('') + '</tbody></table></div>'
          : emptyBox('还没有人员', '在下方添加部门与姓名，新增需求时即可直接选择')) +
        '<div style="display:flex;gap:8px;align-items:center;margin-top:14px;flex-wrap:wrap">' +
        '<input class="input" id="newDept" placeholder="部门，例如 运营部" style="flex:1;min-width:160px">' +
        '<input class="input" id="newName" placeholder="姓名" style="flex:0 0 140px">' +
        '<button class="btn" data-act="add-person">' + icon('plus', 13) + '添加人员</button></div>' +
        '</div></div>';
    }

    /* ---- 工作日与工时 ---- */
    if (tab === 'cal') {
      var wt = Store.workTime();
      var total = Store.workTimeTotal();
      var c = D().settings.calendar || { holidays: [], workdays: [] };
      var hs = (c.holidays || []).filter(function (x) { return String(x.date).slice(0, 4) === String(year); })
        .sort(function (a, b) { return a.date < b.date ? -1 : 1; });
      var ws = (c.workdays || []).filter(function (x) { return String(x.date).slice(0, 4) === String(year); })
        .sort(function (a, b) { return a.date < b.date ? -1 : 1; });

      html += '<div class="card"><div class="card-head"><div class="card-title">每日工作时间</div>' +
        '<span class="card-sub">日报按时段推算工时，会自动扣除午休</span></div><div class="card-body">' +
        '<div class="wt-grid">' +
        '<div class="field"><label>上午上班</label><input type="text" data-picker="time" class="input" id="wtAmStart" value="' + esc(wt.amStart) + '"></div>' +
        '<div class="field"><label>上午下班</label><input type="text" data-picker="time" class="input" id="wtAmEnd" value="' + esc(wt.amEnd) + '"></div>' +
        '<div class="field"><label>下午上班</label><input type="text" data-picker="time" class="input" id="wtPmStart" value="' + esc(wt.pmStart) + '"></div>' +
        '<div class="field"><label>下午下班</label><input type="text" data-picker="time" class="input" id="wtPmEnd" value="' + esc(wt.pmEnd) + '"></div>' +
        '<button class="btn primary" data-act="save-worktime">' + icon('check', 15) + '保存工作时间</button>' +
        '</div>' +
        '<div class="hint" style="margin-top:10px;line-height:1.8">当前每天可填报合计 <b>' + total + '</b> 小时（午休 ' +
        (Store.timeToMin(wt.pmStart) - Store.timeToMin(wt.amEnd)) / 60 + ' 小时）。' +
        (Math.abs(total - hoursPerDay()) > 0.01 ? '工时按实际时间段累计，折算人天时按设置中的「每日标准工时 ' + hoursPerDay() + ' 小时」计算。' : '') +
        '<br>日报第一个时段默认从上午上班时间开始，保存后下一段默认接上一段结束时间。</div>' +
        '</div></div>';

      html += '<div class="card section"><div class="card-head"><div class="card-title">工作日维护</div>' +
        '<div style="display:flex;gap:8px;align-items:center">' +
        '<button class="btn sm" data-act="cal-year" data-d="-1">上年</button>' +
        '<select class="select" id="calYear" style="width:110px">' + calYearList().map(function (y) {
          return '<option value="' + y + '"' + (y === +year ? ' selected' : '') + '>' + y + ' 年</option>';
        }).join('') + '</select>' +
        '<button class="btn sm" data-act="cal-year" data-d="1">下年</button>' +
        '</div></div><div class="card-body">' +
        '<div class="hint" style="line-height:1.8;margin-bottom:12px">周六日按日历自动识别为休息日；「休息日」可把工作日设为放假，「调休上班」可把周六日设为上班。判定优先级：调休上班 &gt; 休息日 &gt; 周六日。</div>' +
        '<div class="cal-import"><div class="field"><label>按文字识别导入（粘贴节假日安排原文）</label>' +
        '<textarea class="textarea" id="calText" style="min-height:120px" placeholder="示例：&#10;元旦：1月1日（周四）至3日（周六）放假，共3天，1月4日（周日）上班。&#10;春节：2月15日（周日）至23日（周一）放假调休，共9天，2月14日（周六）、2月28日（周六）上班。"></textarea></div>' +
        '<div style="display:flex;gap:8px;align-items:center;margin-top:8px;flex-wrap:wrap">' +
        '<button class="btn" data-act="parse-holidays">' + icon('search', 14) + '识别</button>' +
        '<button class="btn primary" data-act="import-holidays">' + icon('download', 14) + '导入并覆盖 ' + year + ' 年</button>' +
        '<button class="btn" data-act="clear-cal-year">清空该年</button>' +
        '<span class="hint">识别后可先核对，再导入；导入会覆盖该年已有配置</span></div>' +
        '<div id="calPreview" class="cal-preview"></div></div>' +

        '<div class="blk" style="margin-top:18px"><div class="blk-title">手动添加</div>' +
        '<div class="cal-add"><input type="text" data-picker="date" class="input" id="calDate">' +
        '<input class="input" id="calName" placeholder="名称，例如 国庆节 / 调休上班">' +
        '<select class="select" id="calKind"><option value="holiday">休息日</option><option value="workday">调休上班</option></select>' +
        '<button class="btn" data-act="add-cal">' + icon('plus', 13) + '添加</button></div></div>' +

        '<div class="cal-cols">' +
        '<div class="blk"><div class="blk-title">休息日<span class="spacer"></span><span class="pill">' + hs.length + ' 天</span></div>' +
        (hs.length ? '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>日期</th><th>星期</th><th>名称</th><th style="width:64px"></th></tr></thead><tbody>' +
          hs.map(function (x) {
            return '<tr><td>' + fmtDate(x.date) + '</td><td style="color:var(--sub)">' + weekName(x.date) + '</td><td>' + esc(x.name || '') + '</td>' +
              '<td><button class="icon-btn" style="width:26px;height:26px" data-act="del-cal" data-kind="holiday" data-date="' + x.date + '" title="删除">' + icon('trash', 13) + '</button></td></tr>';
          }).join('') + '</tbody></table></div>' : emptyBox('该年还没有休息日', '可粘贴原文识别导入，或手动添加')) +
        '</div>' +
        '<div class="blk"><div class="blk-title">调休上班<span class="spacer"></span><span class="pill">' + ws.length + ' 天</span></div>' +
        (ws.length ? '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>日期</th><th>星期</th><th>名称</th><th style="width:64px"></th></tr></thead><tbody>' +
          ws.map(function (x) {
            return '<tr><td>' + fmtDate(x.date) + '</td><td style="color:var(--sub)">' + weekName(x.date) + '</td><td>' + esc(x.name || '') + '</td>' +
              '<td><button class="icon-btn" style="width:26px;height:26px" data-act="del-cal" data-kind="workday" data-date="' + x.date + '" title="删除">' + icon('trash', 13) + '</button></td></tr>';
          }).join('') + '</tbody></table></div>' : emptyBox('该年还没有调休上班', '调休上班日会按工作日计算工期')) +
        '</div></div>' +
        '</div></div>';
    }

    /* ---- 年份管理 ---- */
    if (tab === 'years') {
      var ys = managedYears();
      var minY = ys[0], maxY = ys[ys.length - 1];
      html += '<div class="card"><div class="card-head"><div class="card-title">年份管理</div>' +
        '<span class="card-sub">共 ' + ys.length + ' 个年份' + (minY !== maxY ? ' · ' + minY + '–' + maxY : '') + '</span></div><div class="card-body">' +
        '<div class="note-bar"><b>说明：</b>这里维护的年份是所有业务年份下拉的统一来源。工作日维护、生成年度维护需求、统计分析和「工作量统计」导出都会从此列表读取；新增年份后，这些下拉立即出现，不需要改代码。</div>' +
        '<div style="display:flex;gap:10px;align-items:flex-end;flex-wrap:wrap;margin-top:14px">' +
        '<div class="field" style="width:170px"><label>新增年份</label>' +
        '<input type="number" class="input" id="yearNew" min="2000" max="2100" step="1" placeholder="例如 2029" value=""></div>' +
        '<button class="btn primary" data-act="add-year">' + icon('plus', 14) + '添加年份</button>' +
        '<button class="btn" data-act="reset-years">恢复默认 2025–2030</button>' +
        '</div>' +
        '<div class="year-chips">' + ys.map(function (y) {
          return '<span class="year-chip">' + y + ' 年<button type="button" data-act="del-year" data-year="' + y + '" title="从年份列表移除">' + icon('close', 11) + '</button></span>';
        }).join('') + '</div>' +
        '<div class="hint" style="margin-top:12px;line-height:1.8">默认维护 2025–2030 年。删除年份只会从所有下拉中移除该选项，不会删除已有项目、需求、日报或节假日数据；重新添加该年份后即可继续选择。</div>' +
        '</div></div>';
    }

    /* ---- 云端备份 ---- */
    if (tab === 'backup') {
      html += renderBackupPanel();
    }

    /* ---- 状态流转 ---- */
    if (tab === 'flow') {
      html += '<div class="card section"><div class="card-head"><div class="card-title">需求状态流转</div></div><div class="card-body">' +
        '<div class="steps" style="max-width:720px">' +
        STEP_LABELS.map(function (t, i) {
          return '<div class="step ' + (i === 0 ? 'current' : '') + '"><div class="bullet">' + (i + 1) + '</div><div class="lbl">' + t + '</div></div>';
        }).join('') + '</div>' +
        '<div style="font-size:12.5px;color:var(--sub);margin-top:14px;line-height:1.8">已记录 → 评估（整体评估或按项拆分，逐项填写工作量与工期，结束日期按工作日推算）→ 进行中（开始实施）→ 已完成（完成日期与凭证）→ 已交付（交付日期与凭证）。<br>每个需求的全部提出记录、来源、截图、状态变更都会写入时间轴与操作日志，可在需求详情中完整追溯。</div>' +
        '</div></div>';
    }

    /* ---- 数据与存储 ---- */
    if (tab === 'data') {
      html += '<div class="grid2 even"><div class="card"><div class="card-head"><div class="card-title">数据存储</div>' +
        (s.fsStatus === 'ready' ? '<span class="badge green">已同步</span>' : '<span class="badge amber">未同步</span>') + '</div><div class="card-body">';
      html += '<div class="kv"><span class="k">存储状态</span><span class="v">' + esc(statusText) + '</span></div>';
      if (native) {
        html += '<div class="kv"><span class="k">数据文件</span><span class="v" style="word-break:break-all">' + esc(s.dataPath || 'data/data.json') + '</span></div>';
        html += '<div class="kv"><span class="k">附件目录</span><span class="v">data/files/项目名/需求名/</span></div>';
      } else {
        html += '<div class="kv"><span class="k">数据目录</span><span class="v">' + (s.dirName ? esc(s.dirName) + ' / WorkLedger\\data' : '—') + '</span></div>';
        html += '<div class="kv"><span class="k">数据文件</span><span class="v">data/data.json</span></div>';
        html += '<div class="kv"><span class="k">附件目录</span><span class="v">data/files/项目名/需求名/</span></div>';
      }
      html += '<div class="kv"><span class="k">最近保存</span><span class="v">' + (s.lastSavedAt ? fmtDateTime(s.lastSavedAt.toISOString()) : '—') + '</span></div>';
      html += '<div class="kv"><span class="k">本地缓存</span><span class="v">localStorage（' + (function () { try { return (localStorage.getItem(Store.localStorageKey) || '').length; } catch (e) { return 0; } })() + ' 字符）</span></div>';
      if (native) {
        html += '<div style="display:flex;gap:8px;margin-top:16px;flex-wrap:wrap">' +
          '<button class="btn primary" data-act="open-data-dir">' + icon('folder', 15) + '打开数据文件夹</button>' +
          '<button class="btn" data-act="save-now">' + icon('check', 15) + '立即保存</button>' +
          '</div>';
      } else {
        html += '<div style="display:flex;gap:8px;margin-top:16px;flex-wrap:wrap">' +
          '<button class="btn primary" data-act="connect-dir">' + icon('folder', 15) + (s.dirName ? '重新选择目录' : '连接 data 目录') + '</button>' +
          (s.fsStatus === 'needPermission' ? '<button class="btn" data-act="reconnect-dir">重新授权</button>' : '') +
          '<button class="btn" data-act="save-now">' + icon('check', 15) + '立即保存</button>' +
          (s.dirName ? '<button class="btn danger" data-act="disconnect-dir">断开连接</button>' : '') +
          '</div>';
      }
      html += '</div></div>';

      html += relRootCardHtml();

      html += '<div class="card section"><div class="card-head"><div class="card-title">数据备份与恢复</div>' +
        '<span class="card-sub">JSON 全量备份，可导入或清空</span></div><div class="card-body">' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" data-act="backup-json">' + icon('download', 15) + '导出 data.json 备份</button>' +
        '<button class="btn" data-act="import-json">导入 JSON 备份</button>' +
        '<button class="btn danger" data-act="clear-data">清空全部数据</button></div>' +
        '<div style="font-size:12px;color:var(--muted);margin-top:10px">备份文件包含全部项目、需求、日报、个人笔记与凭证信息；需求凭证图片以相对路径记录，个人笔记截图以 WebP 内嵌在 JSON 中。若需完整迁移需求凭证，请连同 data/files 文件夹一起复制。</div>' +
        '</div></div>';

      var guide = native
        ? '<div><b>1.</b> 桌面版把数据保存在本机，打开即用，不经过浏览器，也不需要选择目录或授权。</div>' +
          '<div><b>2.</b> 所有改动自动写入 <code class="code-chip">data/data.json</code>，需求凭证写入 <code class="code-chip">data/files/项目名/需求名/</code>。</div>' +
          '<div><b>3.</b> 迁移数据：把 HTML 版 WorkLedger 下的整个 <code class="code-chip">data</code> 文件夹复制到本程序的数据目录即可，路径见上方「数据文件」。</div>' +
          '<div><b>4.</b> 备份：菜单「文件 → 立即备份数据…」，或在上方「数据备份与恢复」导出 JSON。</div>'
        : '<div><b>1.</b> 首次使用点击「连接 data 目录」，选择本目录下的 <code class="code-chip">data</code> 文件夹并授权读写。</div>' +
          '<div><b>2.</b> 目录会被记住，下次打开不用重新选择；若浏览器弹出授权提示，勾选<b>「允许每次访问」</b>（或「始终允许」）即可完全免确认，否则点一次「授权并继续」即可恢复。</div>' +
          '<div><b>3.</b> 授权后所有改动会自动保存到 <code class="code-chip">data/data.json</code>，需求凭证存入 <code class="code-chip">data/files/项目名/需求名/</code>。</div>' +
          '<div><b>4.</b> 请固定使用 <code class="code-chip">启动.bat</code>（http://127.0.0.1:8787）打开。直接用 file:// 双击 index.html 会被浏览器视为另一个站点，需要重新授权。</div>';

      html += '<div class="card" style="grid-column:1/-1"><div class="card-head"><div class="card-title">使用说明</div>' +
        (native ? '<span class="badge blue">桌面版免授权</span>' : (s.dirName ? '<span class="badge blue">目录已记忆</span>' : '')) + '</div><div class="card-body" style="font-size:13px;color:var(--text-2);line-height:1.9">' +
        guide +
        '<div><b style="color:var(--text)">建议：</b>定期在「数据与存储」页导出 data.json 备份。</div>' +
        '</div></div></div>';
    }

    $('#page-settings').innerHTML = html;

    if (tab === 'backup' && native) scheduleBackupPoll(); else clearBackupPoll();

    var cy = $('#calYear');
    if (cy) cy.onchange = function () { ui.settings.year = +this.value; renderSettings(); };
    var yn = $('#yearNew');
    if (yn) yn.onkeydown = function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        var btn = document.querySelector('[data-act="add-year"]');
        if (btn) btn.click();
      }
    };
  }

  /* ---------------- 抽屉：需求详情 ---------------- */
  function closeDrawer() {
    $('#drawer').classList.remove('open');
    $('#drawerMask').classList.remove('open');
    ui.drawerReq = null;
    ui.drawerProject = null;
    ui.drawerRelease = null;
  }
  function openDrawerShell(title, sub, body, foot) {
    $('#drawerTitle').innerHTML = title;
    $('#drawerSub').innerHTML = sub;
    $('#drawerBody').innerHTML = body;
    $('#drawerFoot').innerHTML = foot;
    $('#drawer').classList.add('open');
    $('#drawerMask').classList.add('open');
    $('#drawerBody').scrollTop = 0;
  }

  function openReqDrawer(id, silent) {
    var r = byId(D().requirements, id);
    if (!r) return;
    ui.drawerReq = id;
    ui.drawerProject = null;
    var p = projectOf(r);
    var st = REQ_ST[r.status] || REQ_ST.recorded;

    var sub = '<span class="code-chip">' + esc(r.no) + '</span>' +
      (p ? '<span class="link" data-act="open-project" data-id="' + p.id + '">' + esc(p.name) + '</span>' : '<span>未关联项目</span>') +
      stBadge(r) + prioBadge(r.priority);

    var body = '';
    var isMaint = isMaintenanceReq(r);

    /* 状态步骤（维护需求全年进行中，不走进度流程） */
    if (!isMaint) {
      body += '<div class="steps">' + STEP_LABELS.map(function (l, i) {
        var cls = i < st.i ? 'done' : (i === st.i ? 'current' : '');
        return '<div class="step ' + cls + '"><div class="bullet">' + (i < st.i ? '✓' : (i + 1)) + '</div><div class="lbl">' + l + '</div></div>';
      }).join('') + '</div>';
    }

    /* 基本信息 */
    body += '<div class="blk"><div class="blk-title">基本信息</div>' +
      '<div class="meta-grid">' +
      meta('发起人', r.proposer) + meta('发起日期', fmtDate(r.proposeDate)) +
      meta('来源', (SOURCE[r.source] || {}).l || '—') + meta('提出次数', (r.timeline || []).length + ' 次') +
      '<div class="meta-item" style="grid-column:span 2"><label>需求描述</label><div class="v" style="font-weight:400;white-space:pre-wrap;line-height:1.7">' + (esc(r.desc) || '—') + '</div></div>' +
      (r.sourceNote ? '<div class="meta-item" style="grid-column:span 2"><label>来源说明</label><div class="v" style="font-weight:400;white-space:pre-wrap">' + esc(r.sourceNote) + '</div></div>' : '') +
      ((r.evidence || []).length ? '<div class="meta-item" style="grid-column:span 2"><label>来源凭证（' + r.evidence.length + ' 张）</label>' + thumbs(r.evidence) + '</div>' : '') +
      '</div></div>';

    /* 评估（维护需求不做评估） */
    if (!isMaint && r.estimate) {
      var wdTotal = r.estimate.startDate && r.estimate.endDate ? Store.workdaysBetween(r.estimate.startDate, r.estimate.endDate) : null;
      var natTotal = r.estimate.startDate && r.estimate.endDate ? diffDays(r.estimate.startDate, r.estimate.endDate) + 1 : null;
      var estItems = r.estimate.items || [];
      var canEditEst = ['recorded', 'assessed', 'running'].indexOf(r.status) >= 0;
      var isWhole = r.estimate.mode === 'whole' || estItems.length === 1;
      body += '<div class="blk"><div class="blk-title">评估信息' +
        (canEditEst ? '<span class="spacer"></span><button class="btn sm" data-act="assess" data-id="' + r.id + '">' + icon('edit', 13) + '编辑评估</button>' : '') +
        '</div>' +
        '<div class="meta-grid">' +
        meta('合计工作量', (r.estimate.workload || '—') + ' 人天') +
        meta('整体工期', fmtDate(r.estimate.startDate) + ' ~ ' + fmtDate(r.estimate.endDate) + (wdTotal != null ? '（工作日 ' + wdTotal + ' 天 / 自然日 ' + natTotal + ' 天）' : '')) +
        meta('实施人', r.estimate.owner) +
        (isOpenReq(r) ? meta('剩余天数', remainHtml(r).replace(/<[^>]+>/g, '')) : meta('当前状态', (REQ_ST[r.status] || {}).l)) +
        '</div>';
      if (estItems.length && !isWhole) {
        body += '<div class="assess-items"><div class="ai-head"><span>拆分项</span><span>工作量</span><span>工期</span><span>实施人</span></div>' +
          estItems.map(function (it) {
            var d = it.startDate && it.endDate ? Store.workdaysBetween(it.startDate, it.endDate) : null;
            return '<div class="ai-row"><span class="ai-name">' + esc(it.name || '—') + '</span>' +
              '<span class="num">' + (it.workload || '—') + ' 人天</span>' +
              '<span>' + (it.startDate ? fmtDate(it.startDate) + ' ~ ' + fmtDate(it.endDate) + (d != null ? '（工作日 ' + d + ' 天）' : '') : '—') + '</span>' +
              '<span>' + esc(it.owner || '—') + '</span></div>';
          }).join('') + '</div>';
      }
      if (r.estimate.note) body += '<div style="font-size:12.5px;color:var(--sub);margin-top:10px">评估备注：' + esc(r.estimate.note) + '</div>';
      body += '</div>';
    }

    /* 完成 / 交付（维护需求不标记完成与交付） */
    if (!isMaint && (r.complete || r.deliver)) {
      body += '<div class="blk"><div class="blk-title">完成与交付</div><div class="meta-grid">';
      if (r.complete) {
        body += meta('完成日期', fmtDate(r.complete.date));
        body += '<div class="meta-item"><label>完成凭证</label><div class="v" style="font-weight:400;white-space:pre-wrap">' + (esc(r.complete.note) || '—') + '</div></div>';
        if (r.complete.images && r.complete.images.length) body += '<div class="meta-item" style="grid-column:span 2"><label>完成凭证图片</label>' + thumbs(r.complete.images) + '</div>';
      }
      if (r.deliver) {
        body += meta('交付日期', fmtDate(r.deliver.date));
        body += '<div class="meta-item"><label>交付凭证</label><div class="v" style="font-weight:400;white-space:pre-wrap">' + (esc(r.deliver.note) || '—') + '</div></div>';
        if (r.deliver.images && r.deliver.images.length) body += '<div class="meta-item" style="grid-column:span 2"><label>交付凭证图片</label>' + thumbs(r.deliver.images) + '</div>';
      }
      body += '</div></div>';
    }

    /* 维护需求：维护信息 + 年度投入 + 专项清单 + 台账 */
    if (isMaint) {
      var myear = maintenanceYearOf(r);
      var sm = maintSummary(r, myear);
      body += '<div class="blk"><div class="blk-title">维护信息</div><div class="meta-grid">' +
        meta('归属年度', myear ? myear + ' 年（按年份归档）' : '—') +
        meta('默认实施人', maintOwnerOf(r)) +
        meta('需求状态', '全年进行中') +
        meta('评估 / 排期', '不做评估、不排期、无工期') +
        '</div><div style="font-size:12px;color:var(--muted);margin-top:10px">年度维护需求只做全年记录：不填人天预算、不排工期、不做完成度，日报填多少就算多少。</div></div>';

      body += '<div class="blk"><div class="blk-title">' + (myear || '') + ' 年度实际投入<span class="spacer"></span>' +
        '<span style="font-size:12px;color:var(--muted)">只汇总绝对值，不看进度</span></div>' +
        '<div class="meta-grid">' +
        meta('累计工时', fmtHours(sm.hours)) +
        meta('折合人天（' + hoursPerDay() + 'h/天）', sm.manDays + ' 人天') +
        meta('日报条数', sm.count + ' 条') +
        meta('覆盖月份 / 专项', sm.months + ' 个月 · ' + sm.specialCount + ' 个专项') +
        '</div></div>';

      /* 专项清单 */
      var spUsed = {};
      sm.specials.forEach(function (x) { spUsed[x.name] = x; });
      var spRows = [{ name: MAINT_DEFAULT, used: spUsed[MAINT_DEFAULT] || null, def: true }];
      sm.specials.forEach(function (x) { if (x.name !== MAINT_DEFAULT) spRows.push({ name: x.name, used: x }); });
      ensureSpecials(r).forEach(function (s) {
        if (!s || !s.name || s.name === MAINT_DEFAULT) return;
        if (spRows.some(function (x) { return x.name === s.name; })) return;
        spRows.push({ name: s.name, used: null, sp: s });
      });
      var spTotal = sm.hours || 0;
      body += '<div class="blk"><div class="blk-title">维护专项<span class="spacer"></span>' +
        '<span style="font-size:12px;color:var(--muted);margin-right:8px">用于把日报归类，不是计划条目</span>' +
        '<button class="btn sm" data-act="maint-special-add" data-id="' + r.id + '">' + icon('plus', 13) + '新增专项</button></div>';
      body += '<div class="table-wrap" style="box-shadow:none;border:none"><table class="tbl"><thead><tr>' +
        '<th style="min-width:190px">专项</th><th>工时</th><th>折人天</th><th style="min-width:140px">占比</th><th>日报</th><th>最近一次</th><th style="width:150px"></th></tr></thead><tbody>';
      spRows.forEach(function (row) {
        var u = row.used || { hours: 0, count: 0, last: '' };
        var pct = spTotal ? Math.round(u.hours / spTotal * 100) : 0;
        var sp = row.sp || ensureSpecials(r).filter(function (s) { return s.name === row.name; })[0] || null;
        var off = sp && sp.active === false;
        var ops = '';
        if (row.def) {
          ops = '<span style="font-size:11.5px;color:var(--muted)">默认，不可停用</span>';
        } else if (!sp) {
          ops = '<span style="font-size:11.5px;color:var(--muted)">历史专项</span>';
        } else if (off) {
          ops = '<span style="font-size:11.5px;color:var(--muted)">已停用</span>';
        } else if (u.count > 0) {
          ops = '<button class="btn sm" data-act="maint-special-rename" data-id="' + r.id + '" data-sid="' + sp.id + '">重命名</button>' +
            '<button class="btn sm" style="margin-left:6px" data-act="maint-special-off" data-id="' + r.id + '" data-sid="' + sp.id + '">停用</button>';
        } else {
          ops = '<button class="btn sm" data-act="maint-special-rename" data-id="' + r.id + '" data-sid="' + sp.id + '">重命名</button>' +
            '<button class="btn sm" style="margin-left:6px" data-act="maint-special-del" data-id="' + r.id + '" data-sid="' + sp.id + '">删除</button>';
        }
        body += '<tr>' +
          '<td><b>' + esc(row.name) + '</b>' + (row.def ? ' <span class="badge gray">默认</span>' : '') + (off ? ' <span class="badge gray">已停用</span>' : '') +
          (sp && sp.note ? '<div class="t-sub">' + esc(sp.note) + '</div>' : '') + '</td>' +
          '<td class="num" style="white-space:nowrap">' + fmtHours(u.hours) + '</td>' +
          '<td class="num" style="white-space:nowrap">' + (Math.round(u.hours / hoursPerDay() * 10) / 10) + ' 人天</td>' +
          '<td><div class="prog" style="height:6px"><div class="bar" style="width:' + pct + '%"></div></div>' +
          '<div style="font-size:11px;color:var(--muted);margin-top:3px">' + pct + '%</div></td>' +
          '<td class="num" style="white-space:nowrap">' + u.count + ' 条</td>' +
          '<td class="num" style="white-space:nowrap">' + (u.last ? fmtDate(u.last) : '—') + '</td>' +
          '<td class="right">' + ops + '</td></tr>';
      });
      body += '</tbody></table></div>' +
        '<div style="font-size:12px;color:var(--muted);margin-top:10px">专项只填名称（可加备注），不填人天、不填起止日期、不参与排班；已产生日报的专项只能停用，历史日报仍显示原专项名。</div></div>';

      /* 台账 */
      var tls = worklogsOf(r.id).slice().reverse();
      body += '<div class="blk"><div class="blk-title">' + (myear || '') + ' 年度维护台账<span class="spacer"></span>' +
        '<span style="font-size:12px;color:var(--muted)">共 ' + tls.length + ' 条日报</span></div>';
      if (!tls.length) body += emptyBox('还没有维护日报', '在「每日日报」里选择该需求并选好专项即可');
      else {
        body += '<div style="margin-top:4px">' + tls.slice(0, 60).map(function (w) {
          return '<div class="list-row" style="padding:9px 0">' +
            '<div style="flex:0 0 84px;font-size:12px;color:var(--sub);font-variant-numeric:tabular-nums">' + fmtDate(w.date) + '</div>' +
            '<div class="main-col"><div style="font-size:12.5px;color:var(--text-2);line-height:1.6">' + esc(w.content) + '</div>' +
            '<div class="sb"><span class="badge blue">' + esc(specialNameOfLog(w, r)) + '</span><span>' + esc(w.person || '—') + '</span>' +
            (w.startTime && w.endTime ? '<span>·</span><span>' + esc(w.startTime) + '–' + esc(w.endTime) + '</span>' : '') + '</div></div>' +
            '<div class="rgt" style="font-weight:600;color:var(--text)">' + fmtHours(w.hours) + '</div>' +
            '<button class="icon-btn" style="width:26px;height:26px" data-act="edit-worklog" data-id="' + w.id + '" title="编辑">' + icon('edit', 13) + '</button>' +
            '</div>';
        }).join('') + '</div>';
        if (tls.length > 60) body += '<div style="font-size:12px;color:var(--muted);margin-top:8px">仅显示最近 60 条，完整记录可在「工时日报」导出中查看。</div>';
      }
      body += '</div>';
    }

    if (!isMaint) {
    /* 实际工时与开发周期 */
    var wls = worklogsOf(r.id);
    var cyc = cycleOf(r);
    var act = actualHoursOf(r.id);
    var planH = plannedHours(r);
    var pdDays = plannedDays(r);
    body += '<div class="blk"><div class="blk-title">实际工时与开发周期<span class="spacer"></span>' +
      (canLogReq(r)
        ? '<button class="btn sm" data-act="log-for" data-id="' + r.id + '">' + icon('plus', 13) + '记录工时</button>'
        : '<span style="font-size:12px;color:var(--muted)">开始实施后可记录工时</span>') + '</div>';
    body += '<div class="meta-grid">' +
      meta('实际工时', wls.length ? fmtHours(act) + '（' + (Math.round(act / hoursPerDay() * 10) / 10) + ' 人天）' : '尚未填报') +
      meta('评估工时', planH == null ? '未评估' : fmtHours(planH) + '（' + r.estimate.workload + ' 人天）') +
      meta('开发周期', cyc ? cyc.days + ' 天（' + fmtDate(cyc.start) + ' → ' + fmtDate(cyc.end) + '）' : '尚未填报日报') +
      meta('评估工期', pdDays == null ? '未评估' : pdDays + ' 天') +
      meta('填报天数', cyc ? cyc.activeDays + ' 天（共 ' + wls.length + ' 条）' : '—') +
      meta('工时偏差', planH == null || !wls.length ? '—' : ((act - planH) > 0 ? '超估 ' + fmtHours(act - planH) : '剩余 ' + fmtHours(planH - act))) +
      '</div>';
    if (planH && wls.length) {
      var pct = Math.min(100, Math.round(act / planH * 100));
      body += '<div class="prog" style="height:6px;margin-top:10px"><div class="bar ' + (act > planH ? 'danger' : (pct >= 80 ? 'warn' : '')) + '" style="width:' + pct + '%"></div></div>' +
        '<div style="font-size:11.5px;color:var(--muted);margin-top:4px">已投入 ' + pct + '% 的评估工时</div>';
    }
    if (wls.length) {
      body += '<div style="margin-top:12px">' + wls.slice().reverse().map(function (w) {
        return '<div class="list-row" style="padding:9px 0">' +
          '<div style="flex:0 0 84px;font-size:12px;color:var(--sub);font-variant-numeric:tabular-nums">' + fmtDate(w.date) + '</div>' +
          '<div class="main-col"><div style="font-size:12.5px;color:var(--text-2);line-height:1.6">' + esc(w.content) + '</div>' +
          '<div class="sb"><span>' + esc(w.person || '—') + '</span>' + (w.startTime && w.endTime ? '<span>·</span><span>' + esc(w.startTime) + '–' + esc(w.endTime) + '</span>' : '') + '</div></div>' +
          '<div class="rgt" style="font-weight:600;color:var(--text)">' + fmtHours(w.hours) + '</div>' +
          '<button class="icon-btn" style="width:26px;height:26px" data-act="edit-worklog" data-id="' + w.id + '" title="编辑">' + icon('edit', 13) + '</button>' +
          '</div>';
      }).join('') + '</div>';
    } else {
      body += '<div style="font-size:12.5px;color:var(--muted);margin-top:10px">' +
        (canLogReq(r) ? '还没有日报记录，点击上方「记录工时」开始填报。' : '还没有日报记录；需求开始实施后才能记录工时。') + '</div>';
    }
    body += '</div>';
    }

    /* 时间轴 */
    body += '<div class="blk"><div class="blk-title">需求内容时间轴<span class="spacer"></span>' +
      '<button class="btn sm" data-act="add-timeline" data-id="' + r.id + '">' + icon('plus', 13) + '补充需求内容</button></div>';
    if (!(r.timeline || []).length) body += emptyBox('暂无提出记录');
    else {
      body += '<div class="timeline">';
      r.timeline.forEach(function (t, i) {
        body += '<div class="tl-item ' + (i === r.timeline.length - 1 ? 'new' : '') + '"><div class="tl-dot"></div><div class="tl-card">' +
          '<div class="tl-head"><span class="tl-date">' + fmtDate(t.date) + '</span>' +
          '<span style="font-size:12px;color:var(--sub)">' + esc(t.person || '—') + '</span>' +
          sourceChip(t.source) +
          (i === 0 ? '<span class="badge gray">首次提出</span>' : '<span class="badge purple">第 ' + (i + 1) + ' 次补充</span>') +
          '<span class="spacer" style="flex:1"></span>' +
          '<button class="icon-btn" style="width:26px;height:26px" title="编辑该条记录" data-act="edit-timeline" data-id="' + r.id + '" data-tid="' + t.id + '">' + icon('edit', 13) + '</button>' +
          '</div>' +
          '<div class="tl-text">' + esc(t.content) + '</div>' +
          (t.sourceNote ? '<div class="tl-note">' + esc(t.sourceNote) + '</div>' : '') +
          (t.images && t.images.length ? thumbs(t.images) : '') +
          '</div></div>';
      });
      body += '</div>';
    }
    body += '</div>';

    /* 日志 */
    body += '<div class="blk"><div class="blk-title">操作记录</div><div style="font-size:12.5px;color:var(--sub);line-height:2">' +
      (r.logs || []).slice().reverse().map(function (l) {
        return '<div style="display:flex;gap:10px"><span style="color:var(--muted);font-variant-numeric:tabular-nums;flex:0 0 132px">' + fmtDateTime(l.at) + '</span><span>' + esc(l.text) + '</span></div>';
      }).join('') + '</div></div>';

    /* 底部操作 */
    var foot = (canLogReq(r) ? '<button class="btn" data-act="log-for" data-id="' + r.id + '">' + icon('timer', 15) + '记录工时</button>' : '') +
      '<button class="btn" data-act="edit-req" data-id="' + r.id + '">' + icon('edit', 15) + '编辑</button>' +
      '<div class="spacer"></div>' +
      '<button class="btn danger" data-act="del-req" data-id="' + r.id + '">删除</button>';
    if (!isMaint) {
      if (r.status === 'recorded') {
        foot += '<button class="btn primary" data-act="assess" data-id="' + r.id + '">' + icon('check', 15) + '评估工期与工作量</button>';
      } else if (r.status === 'assessed') {
        foot += '<button class="btn primary" data-act="start-work" data-id="' + r.id + '">' + icon('play', 15) + '开始实施</button>';
      } else if (r.status === 'running') {
        foot += '<button class="btn primary" data-act="complete" data-id="' + r.id + '">标记完成</button>';
      } else if (r.status === 'completed') {
        foot += '<button class="btn primary" data-act="deliver" data-id="' + r.id + '">确认交付</button>';
      }
    }

    openDrawerShell(esc(r.name), sub, body, foot);
    if (!silent) { /* noop */ }
  }

  function meta(label, val) {
    return '<div class="meta-item"><label>' + esc(label) + '</label><div class="v">' + (esc(val) || '—') + '</div></div>';
  }
  function thumbs(images) {
    return '<div class="thumbs">' + images.map(function (im) {
      return '<div class="thumb" data-act="zoom" data-src="' + esc(im.url) + '" title="' + esc(im.name || '') + '"><img src="' + esc(im.url) + '" alt="' + esc(im.name || '') + '" loading="lazy"></div>';
    }).join('') + '</div>';
  }

  /* ---------------- 抽屉：项目详情 ---------------- */
  function openProjectDrawer(id, silent) {
    var p = byId(D().projects, id);
    if (!p) return;
    ui.drawerProject = id;
    ui.drawerReq = null;
    var allReqs = D().requirements.filter(function (r) { return r.projectId === p.id; });
    var reqs = allReqs.filter(function (r) { return !isMaintenanceReq(r); });
    var maintN = allReqs.length - reqs.length;
    var del = reqs.filter(function (r) { return r.status === 'delivered'; }).length;
    var done = reqs.filter(function (r) { return r.status === 'completed'; }).length;
    var doing = reqs.filter(function (r) { return r.status === 'running'; }).length;
    var ready = reqs.filter(function (r) { return r.status === 'assessed'; }).length;
    var wait = reqs.filter(function (r) { return r.status === 'recorded'; }).length;
    var wl = reqs.reduce(function (s, r) { return s + ((r.estimate && +r.estimate.workload) || 0); }, 0);
    var actH = reqs.reduce(function (s, r) { return s + actualHoursOf(r.id); }, 0);
    var maintH = allReqs.filter(isMaintenanceReq).reduce(function (s, r) { return s + actualHoursOf(r.id); }, 0);
    var rate = reqs.length ? Math.round(del / reqs.length * 100) : 0;

    var sub = '<span class="code-chip">' + esc(p.code) + '</span>' + pStatusBadge(p.status) +
      '<span>需求 ' + reqs.length + ' 条</span>' +
      (maintN ? '<span class="badge blue">维护 ' + maintN + '</span>' : '') +
      '<span>交付率 ' + rate + '%</span>';

    var body = '<div class="meta-grid">' +
      meta('项目负责人', p.owner) +
      meta('交付率', reqs.length ? rate + '%（' + del + ' / ' + reqs.length + '）' : '—') +
      meta('需求总数', reqs.length + ' 条') +
      meta('累计评估工作量', wl + ' 人天') +
      meta('累计实际工时', (Math.round(actH * 10) / 10) + ' h（' + (Math.round(actH / hoursPerDay() * 10) / 10) + ' 人天）') +
      (maintN ? meta('维护实际工时', (Math.round(maintH * 10) / 10) + ' h（' + (Math.round(maintH / hoursPerDay() * 10) / 10) + ' 人天）') : '') +
      meta('当前进行中', doing + ' 条（待开始 ' + ready + ' 条）') +
      '<div class="meta-item" style="grid-column:span 2"><label>项目描述</label><div class="v" style="font-weight:400;white-space:pre-wrap;line-height:1.7">' + (esc(p.desc) || '—') + '</div></div>' +
      '</div>';

    body += '<div class="blk"><div class="blk-title">需求交付进度</div><div class="prog" style="height:8px"><div class="bar ' + (rate >= 100 ? 'done' : '') + '" style="width:' + rate + '%"></div></div>' +
      '<div style="display:flex;justify-content:space-between;font-size:12px;color:var(--sub);margin-top:8px"><span>已交付 ' + del + ' / ' + reqs.length + '</span>' +
      '<span>进行中 ' + doing + ' · 待开始 ' + ready + ' · 待评估 ' + wait + ' · 已完成待交付 ' + done + '</span></div></div>';

    body += '<div class="blk"><div class="blk-title">项目下的需求<span class="spacer"></span>' +
      '<button class="btn sm" style="margin-right:6px" data-act="gen-maintenance" data-id="' + p.id + '">生成维护需求</button>' +
      '<button class="btn sm" data-act="new-req-for" data-id="' + p.id + '">' + icon('plus', 13) + '新增需求</button></div>';
    if (!allReqs.length) body += emptyBox('该项目下暂无需求');
    else {
      allReqs.slice().sort(function (a, b) { return (REQ_ST[a.status] || {}).i - (REQ_ST[b.status] || {}).i; }).forEach(function (r) {
        body += '<div class="list-row" data-act="open-req" data-id="' + r.id + '" style="cursor:pointer">' +
          '<div class="main-col"><div class="nm">' + esc(r.name) + (isMaintenanceReq(r) ? ' <span class="badge blue">年度维护</span>' : '') + '</div>' +
          '<div class="sb"><span class="code-chip">' + esc(r.no) + '</span><span>' + esc(r.proposer) + '</span><span>·</span>' + remainHtml(r) + '</div></div>' +
          '<div class="rgt">' + stBadge(r) + '</div></div>';
      });
    }
    body += '</div>';

    var pIssues = (D().issues || []).filter(function (x) { return x.projectId === p.id; });
    body += '<div class="blk"><div class="blk-title">项目问题<span class="spacer"></span>' +
      '<button class="btn sm" data-act="new-issue-for" data-id="' + p.id + '">' + icon('plus', 13) + '新增问题</button></div>';
    if (!pIssues.length) body += emptyBox('该项目下暂无问题记录', '客户反馈、现场故障可在这里持续追踪');
    else {
      pIssues.slice().sort(function (a, b) { return String(b.createdAt || '').localeCompare(String(a.createdAt || '')); }).forEach(function (it) {
        body += '<div class="list-row" data-act="open-issue" data-id="' + it.id + '" style="cursor:pointer">' +
          '<div class="main-col"><div class="nm">' + esc(issueTitle(it)) + '</div>' +
          '<div class="sb"><span class="code-chip">' + esc(it.no || '—') + '</span><span>' + esc(it.owner || '未指定责任人') + '</span><span>·</span><span>' + fmtDate(it.createdAt) + '</span></div></div>' +
          '<div class="rgt">' + issueStBadge(it.status) + '</div></div>';
      });
    }
    body += '</div>';

    var foot = '<button class="btn" data-act="edit-project" data-id="' + p.id + '">' + icon('edit', 15) + '编辑项目</button>' +
      '<div class="spacer"></div><button class="btn danger" data-act="del-project" data-id="' + p.id + '">删除</button>';

    openDrawerShell(esc(p.name), sub, body, foot);
  }

  /* ---------------- 弹窗基础 ---------------- */
  var modalOpen = false;
  var modalSeq = 0;
  function showModal(opts) {
    activeUpload = null;
    modalSeq++;
    var root = $('#modalRoot');
    destroyPickers(root);
    root.innerHTML = '';
    var wrap = document.createElement('div');
    wrap.className = 'modal' + (opts.wide ? ' wide' : '') + (opts.xwide ? ' xwide' : '');
    wrap.innerHTML =
      '<div class="modal-head"><div><h3>' + opts.title + '</h3>' + (opts.sub ? '<p>' + opts.sub + '</p>' : '') + '</div>' +
      '<button class="icon-btn" data-close="1">' + icon('close') + '</button></div>' +
      '<div class="modal-body">' + opts.body + '</div>' +
      (opts.foot === false ? '' : '<div class="modal-foot">' + (opts.foot || '') + '</div>');
    root.appendChild(wrap);
    $('#modalMask').classList.add('open');
    requestAnimationFrame(function () { wrap.classList.add('open'); });
    modalOpen = true;
    var first = wrap.querySelector('input,select,textarea');
    if (first) setTimeout(function () { first.focus(); }, 120);
    return wrap;
  }
  function closeModal() {
    destroyPickers($('#modalRoot'));
    $('#modalMask').classList.remove('open');
    var m = $('#modalRoot .modal');
    var mySeq = modalSeq;
    if (m) {
      m.classList.remove('open');
      setTimeout(function () {
        if (modalSeq !== mySeq) return;
        if (!$('#modalRoot .modal.open')) $('#modalRoot').innerHTML = '';
      }, 200);
    }
    modalOpen = false;
  }
  function confirmModal(title, text, okText, onOk, danger) {
    var wrap = showModal({
      title: esc(title),
      body: '<div style="font-size:13px;color:var(--text-2);line-height:1.8">' + text + '</div>',
      foot: '<button class="btn" data-close="1">取消</button><button class="btn ' + (danger ? 'danger' : 'primary') + '" id="mOk">' + esc(okText || '确定') + '</button>'
    });
    $('#mOk').onclick = function () { closeModal(); onOk(); };
  }

  /* ---------------- 项目问题：新增 / 处理 / 关闭 / 详情 ---------------- */
  function openIssueForm(id, presetProjectId) {
    var it = id ? byId(D().issues || [], id) : null;
    var projs = D().projects;
    if (!projs.length) return toast('请先创建项目，再记录问题', 'warn');
    var v = it || {
      projectId: presetProjectId || projs[0].id, type: 'bug', owner: '',
      desc: '', priority: 'medium'
    };
    var autoOwner = it ? (it.owner || '') : (projectImplementer(v.projectId) || defaultOwner() || '');
    var body = '<div class="form-grid">' +
      '<div class="field"><label>所属项目<span class="req">*</span></label>' +
      comboBox('ifProject', projs.map(function (p) { return { v: p.id, l: p.code + ' · ' + p.name }; }), v.projectId, '输入或选择项目') + '</div>' +
      '<div class="field"><label>问题类型<span class="req">*</span></label><select class="select" id="ifType">' +
      Object.keys(ISSUE_TYPE).map(function (k) { return opt(k, ISSUE_TYPE[k].l, v.type); }).join('') + '</select></div>' +
      '<div class="field"><label>责任人</label><input class="input" id="ifOwner" list="dlPeople" placeholder="默认取项目实施人" value="' + esc(autoOwner) + '">' + datalistPeople() + '</div>' +
      '<div class="field"><label>优先级</label><select class="select" id="ifPriority">' +
      Object.keys(PRIORITY).map(function (k) { return opt(k, PRIORITY[k].l, v.priority); }).join('') + '</select></div>' +
      '<div class="field span2"><label>问题描述<span class="req">*</span></label>' +
      '<textarea class="textarea" id="ifDesc" style="min-height:150px" placeholder="客户反馈的现象、复现步骤、影响范围、现场环境等">' + esc(v.desc || '') + '</textarea></div>' +
      '</div>' +
      '<div class="note-bar" style="margin-top:14px"><b>说明：</b>新增后状态为「已记录」，记录时间自动生成；处理时再补充产生原因、处理方案、耗费工时和完成时间。</div>';
    showModal({
      title: it ? '编辑问题' : '新增项目问题',
      sub: it ? esc(it.no || '') + (it.createdAt ? ' · 记录于 ' + fmtDateTime(it.createdAt) : '') : '记录客户反馈或现场问题，便于后续追踪与经验沉淀',
      body: body,
      foot: '<button class="btn" data-close="1">取消</button><button class="btn primary" id="ifSave">保存</button>',
      wide: true
    });
    var sel = $('#ifProject'), owner = $('#ifOwner');
    if (sel) sel.onchange = function () {
      var next = projectImplementer(this.value) || defaultOwner() || '';
      if (!owner.value.trim() || owner.value.trim() === autoOwner) owner.value = next;
      autoOwner = next;
    };
    $('#ifSave').onclick = function () {
      var pid = $('#ifProject').value;
      var desc = $('#ifDesc').value.trim();
      if (!pid) return toast('请选择所属项目', 'warn');
      if (!desc) return toast('请填写问题描述', 'warn');
      var obj = {
        projectId: pid,
        type: $('#ifType').value,
        owner: $('#ifOwner').value.trim(),
        desc: desc,
        priority: $('#ifPriority').value
      };
      if (it) {
        Object.assign(it, obj);
        it.updatedAt = Store.nowISO();
        it.logs = it.logs || [];
        it.logs.push({ at: Store.nowISO(), text: '更新问题基本信息' });
        Store.scheduleSave(); closeModal(); renderAll(); toast('问题已更新');
      } else {
        var cur = Object.assign({
          id: Store.uid('i'), no: nextIssueNo(), status: 'recorded',
          handlings: [], closes: [], reopens: [], logs: []
        }, obj);
        cur.createdAt = Store.nowISO();
        cur.updatedAt = cur.createdAt;
        cur.logs.push({ at: cur.createdAt, text: '创建问题，状态：已记录' });
        D().issues.push(cur);
        Store.scheduleSave(); closeModal(); renderAll();
        toast('问题已记录，可点击列表中的「详情」继续跟进');
      }
    };
  }

  function openIssueHandleForm(id) {
    var it = byId(D().issues || [], id);
    if (!it) return;
    var again = it.status === 'reopened' || (it.handlings || []).length > 0;
    var body = '<div class="form-grid">' +
      '<div class="field span2"><label>产生原因<span class="req">*</span></label>' +
      '<textarea class="textarea" id="ihCause" style="min-height:92px" placeholder="根因分析：代码逻辑、配置、环境、数据或操作流程等">' + '</textarea></div>' +
      '<div class="field span2"><label>处理方案<span class="req">*</span></label>' +
      '<textarea class="textarea" id="ihSolution" style="min-height:92px" placeholder="具体修复动作、发布版本、配置调整或客户侧处理方式">' + '</textarea></div>' +
      '<div class="field"><label>耗费工时（小时）<span class="req">*</span></label><input type="number" min="0.5" step="0.5" class="input" id="ihHours" placeholder="例如 2"></div>' +
      '<div class="field"><label>完成时间<span class="req">*</span></label><input type="text" data-picker="date" class="input" id="ihDate" value="' + today() + '"></div>' +
      '<div class="field span2"><label>经验总结</label>' +
      '<textarea class="textarea" id="ihExp" style="min-height:76px" placeholder="以后遇到同类问题如何快速定位和规避（可选）"></textarea></div>' +
      '</div>' +
      '<div class="note-bar" style="margin-top:14px"><b>说明：</b>保存后状态变为「已处理」；验证未复现即可关闭，若客户复现可重新打开再处理。多次处理的工时与方案都会保留。</div>';
    showModal({
      title: again ? '再次处理问题' : '处理问题',
      sub: esc((it.no || '') + ' · ' + issueTitle(it)),
      body: body,
      foot: '<button class="btn" data-close="1">取消</button><button class="btn primary" id="ihSave">保存处理结果</button>',
      wide: true
    });
    $('#ihSave').onclick = function () {
      var cause = $('#ihCause').value.trim();
      var solution = $('#ihSolution').value.trim();
      var hours = parseFloat($('#ihHours').value);
      var finishDate = $('#ihDate').value;
      if (!cause) return toast('请填写产生原因', 'warn');
      if (!solution) return toast('请填写处理方案', 'warn');
      if (!(hours > 0)) return toast('请填写处理耗费工时', 'warn');
      if (!finishDate) return toast('请选择完成时间', 'warn');
      it.handlings = it.handlings || [];
      it.handlings.push({
        cause: cause, solution: solution, hours: Math.round(hours * 100) / 100,
        finishDate: finishDate, experience: $('#ihExp').value.trim(), at: Store.nowISO()
      });
      it.status = 'handled';
      it.updatedAt = Store.nowISO();
      it.logs = it.logs || [];
      it.logs.push({ at: Store.nowISO(), text: '完成第 ' + it.handlings.length + ' 次处理，状态：已处理，工时 ' + (Math.round(hours * 100) / 100) + ' h' });
      Store.scheduleSave(); closeModal(); renderAll();
      toast('已标记为已处理，可在列表中查看或关闭');
    };
  }

  function openIssueCloseForm(id) {
    var it = byId(D().issues || [], id);
    if (!it) return;
    var h = lastHandling(it);
    var body = '<div class="form-grid">' +
      '<div class="field"><label>关闭时间<span class="req">*</span></label><input type="text" data-picker="date" class="input" id="icDate" value="' + today() + '"></div>' +
      '<div class="field"><label>当前状态</label><input class="input" disabled value="已处理，验证通过后关闭"></div>' +
      '<div class="field span2"><label>验证说明</label><textarea class="textarea" id="icNote" style="min-height:90px" placeholder="例如：客户现场验证 3 天未复现，版本 V3.2.6 已上线（可选）"></textarea></div>' +
      '</div>' +
      (h ? '<div class="note-bar" style="margin-top:14px"><b>上次处理：</b>' + esc(h.solution) + '（' + esc(h.finishDate) + '，' + h.hours + ' h）</div>' : '');
    showModal({
      title: '关闭问题',
      sub: esc((it.no || '') + ' · ' + issueTitle(it)),
      body: body,
      foot: '<button class="btn" data-close="1">取消</button><button class="btn primary" id="icSave">确认关闭</button>'
    });
    $('#icSave').onclick = function () {
      var date = $('#icDate').value;
      if (!date) return toast('请选择关闭时间', 'warn');
      it.closes = it.closes || [];
      it.closes.push({ date: date, note: $('#icNote').value.trim(), at: Store.nowISO() });
      it.status = 'closed';
      it.updatedAt = Store.nowISO();
      it.logs = it.logs || [];
      it.logs.push({ at: Store.nowISO(), text: '验证未复现，关闭问题' });
      Store.scheduleSave(); closeModal(); renderAll(); toast('问题已关闭');
    };
  }

  function openIssueReopenForm(id) {
    var it = byId(D().issues || [], id);
    if (!it) return;
    var body = '<div class="form-grid"><div class="field span2"><label>复现说明<span class="req">*</span></label>' +
      '<textarea class="textarea" id="irReason" style="min-height:120px" placeholder="客户再次复现的现象、时间、版本、现场条件等"></textarea></div></div>' +
      '<div class="note-bar" style="margin-top:14px"><b>说明：</b>重新打开后状态变为「重复打开」，可再次处理；之前的处理记录会保留。</div>';
    showModal({
      title: '重新打开问题',
      sub: esc((it.no || '') + ' · ' + issueTitle(it)),
      body: body,
      foot: '<button class="btn" data-close="1">取消</button><button class="btn primary" id="irSave">确认重新打开</button>'
    });
    $('#irSave').onclick = function () {
      var reason = $('#irReason').value.trim();
      if (!reason) return toast('请填写复现说明', 'warn');
      it.reopens = it.reopens || [];
      it.reopens.push({ reason: reason, at: Store.nowISO() });
      it.status = 'reopened';
      it.updatedAt = Store.nowISO();
      it.logs = it.logs || [];
      it.logs.push({ at: Store.nowISO(), text: '客户复现，重新打开（第 ' + it.reopens.length + ' 次）' });
      Store.scheduleSave(); closeModal(); renderAll(); toast('问题已重新打开');
    };
  }

  function openIssueDetail(id) {
    var it = byId(D().issues || [], id);
    if (!it) return;
    var p = byId(D().projects, it.projectId);
    var h = lastHandling(it);
    var hrs = issueHours(it);
    var hs = it.handlings || [];
    var body = '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:14px">' +
      issueStBadge(it.status) + issueTypeBadge(it.type) + prioBadge(it.priority) +
      '<span class="code-chip">' + esc(it.no || '—') + '</span>' +
      (issueHasExperience(it) ? '<span class="badge blue">已沉淀经验</span>' : '') + '</div>' +
      '<div class="blk"><div class="blk-title">问题描述</div>' +
      '<div class="note-bar" style="line-height:1.8"><div style="flex:1;min-width:0;white-space:pre-wrap;word-break:break-word">' + esc(it.desc || '—') + '</div></div></div>' +
      '<div class="meta-grid" style="margin-top:14px">' +
      meta('所属项目', p ? p.name : '—') +
      meta('责任人', it.owner || '—') +
      meta('记录时间', fmtDateTime(it.createdAt)) +
      meta('完成时间', issueDoneDate(it) ? fmtDate(issueDoneDate(it)) : '—') +
      meta('累计处理工时', hrs ? fmtHours(hrs) + ' h' : '—') +
      meta('复现次数', String((it.reopens || []).length) + ' 次') +
      '</div>';

    body += '<div class="blk" style="margin-top:16px"><div class="blk-title">处理记录<span class="spacer"></span>' +
      '<span class="card-sub">' + hs.length + ' 次</span></div>';
    if (!hs.length) body += emptyBox('还没有处理记录', '状态变为「已处理」时，会记录原因、方案与工时');
    else {
      hs.forEach(function (x, i) {
        body += '<div style="border:1px solid var(--line);border-radius:11px;padding:12px 14px;margin-bottom:10px;background:#fff">' +
          '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px">' +
          '<b style="font-size:13px">第 ' + (i + 1) + ' 次处理</b>' +
          '<span class="badge gray">' + esc(x.finishDate || '—') + '</span>' +
          '<span class="badge blue">' + (+x.hours || 0) + ' h</span></div>' +
          '<div style="font-size:12.5px;line-height:1.8;color:var(--text-2)"><b style="color:var(--text)">产生原因：</b>' + esc(x.cause || '—') + '</div>' +
          '<div style="font-size:12.5px;line-height:1.8;color:var(--text-2);margin-top:4px"><b style="color:var(--text)">处理方案：</b>' + esc(x.solution || '—') + '</div>' +
          (x.experience ? '<div style="font-size:12.5px;line-height:1.8;color:var(--text-2);margin-top:4px"><b style="color:var(--text)">经验总结：</b>' + esc(x.experience) + '</div>' : '') +
          '</div>';
      });
    }
    body += '</div>';

    if ((it.reopens || []).length) {
      body += '<div class="blk" style="margin-top:8px"><div class="blk-title">复现记录</div>';
      it.reopens.forEach(function (x, i) {
        body += '<div class="list-row"><div class="main-col"><div class="nm">第 ' + (i + 1) + ' 次重新打开</div>' +
          '<div class="sb">' + esc(x.reason || '') + '</div></div><div class="rgt"><span class="card-sub">' + fmtDateTime(x.at) + '</span></div></div>';
      });
      body += '</div>';
    }
    if ((it.closes || []).length) {
      var c = it.closes[it.closes.length - 1];
      body += '<div class="blk" style="margin-top:8px"><div class="blk-title">关闭信息</div>' +
        '<div style="font-size:12.5px;line-height:1.8;color:var(--text-2)">关闭时间：' + esc(c.date || '—') +
        (c.note ? '<br>验证说明：' + esc(c.note) : '') + '</div></div>';
    }

    var foot = '<button class="btn" data-act="edit-issue" data-id="' + it.id + '">' + icon('edit', 14) + '编辑</button>' +
      '<button class="btn danger" data-act="del-issue" data-id="' + it.id + '">删除</button><div class="spacer"></div>';
    if (it.status === 'recorded') foot += '<button class="btn primary" data-act="handle-issue" data-id="' + it.id + '">标记已处理</button>';
    else if (it.status === 'reopened') foot += '<button class="btn primary" data-act="handle-issue" data-id="' + it.id + '">再次处理</button>';
    else if (it.status === 'handled') {
      foot += '<button class="btn" data-act="reopen-issue" data-id="' + it.id + '">重新打开</button>' +
        '<button class="btn primary" data-act="close-issue" data-id="' + it.id + '">关闭问题</button>';
    }
    showModal({
      title: '问题详情',
      sub: esc((it.no || '') + ' · ' + (p ? p.name : '未关联项目')),
      body: body,
      foot: foot,
      wide: true
    });
  }

  function openProjectMemo(id) {
    var p = byId(D().projects, id);
    if (!p) return;
    showModal({
      title: '项目备忘录',
      sub: esc(p.code + ' · ' + p.name),
      body: '<div class="field"><textarea class="textarea" id="pmMemo" style="min-height:260px" placeholder="记录项目背景、关键决策、待办、联系人、环境地址等信息，随时可查看和修改">' + esc(p.memo || '') + '</textarea>' +
        '<span class="hint">按 Ctrl + Enter 可快速保存</span></div>',
      foot: '<button class="btn" data-close="1">取消</button><button class="btn primary" id="mSaveMemo">保存</button>'
    });
    var ta = $('#pmMemo');
    if (ta) {
      ta.focus();
      ta.onkeydown = function (e) {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); save(); }
      };
    }
    function save() {
      p.memo = ta.value.replace(/\s+$/, '');
      Store.scheduleSave();
      closeModal();
      renderProjects();
      toast(p.memo ? '备忘录已保存' : '备忘录已清空');
    }
    $('#mSaveMemo').onclick = save;
  }

  function openProjectFolder(id) {
    var p = byId(D().projects, id);
    if (!p) return;
    if (!p.folder) {
      toast('先为项目选择本地文件夹', 'warn');
      openProjectForm(p.id);
      return;
    }
    if (!Store.S.native) {
      return toast('网页版无法打开本机文件夹，请用桌面版打开：' + p.folder, 'warn');
    }
    fetch('/api/open-path', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: p.folder })
    }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (res) {
        if (res.ok) toast('已打开项目文件夹');
        else toast((res.j && res.j.error) || '打开文件夹失败', 'warn');
      })
      .catch(function () { toast('打开文件夹失败', 'warn'); });
  }

  /* ---------------- 项目表单 ---------------- */
  function openProjectForm(id) {
    var p = id ? byId(D().projects, id) : null;
    var v = p || { code: Store.nextProjectCode(), name: '', desc: '', status: 'active', owner: defaultOwner() };
    v = Object.assign({}, v);
    var body = '<div class="form-grid">' +
      '<div class="field"><label>项目编号<span class="req">*</span></label><input class="input" id="fCode" value="' + esc(v.code) + '"></div>' +
      '<div class="field"><label>项目状态</label><select class="select" id="fStatus">' + Object.keys(P_STATUS).map(function (k) { return opt(k, P_STATUS[k].l, v.status); }).join('') + '</select></div>' +
      '<div class="field span2"><label>项目名称<span class="req">*</span></label><input class="input" id="fName" placeholder="例如：零售门店结算终端 POS 系统升级" value="' + esc(v.name) + '"></div>' +
      '<div class="field"><label>负责人</label><input class="input" id="fOwner" list="dlPeople" placeholder="姓名" value="' + esc(v.owner || '') + '">' + datalistPeople() + '</div>' +
      '<div class="field"><label>项目性质</label><input class="input" disabled value="长期跟进 · 不设有效期，进度以需求为准"></div>' +
      '<div class="field span2"><label>项目本地文件夹</label><div style="display:flex;gap:8px;align-items:center;width:100%">' +
      '<input class="input" id="fFolder" style="flex:1;min-width:0" placeholder="例如 D:\\项目资料\\零售门店结算终端" value="' + esc(v.folder || '') + '">' +
      '<button type="button" class="btn" id="fFolderPick" style="white-space:nowrap;flex:none">选择文件夹</button></div>' +
      '<span class="hint">绑定后可在项目卡片上点文件夹图标直接打开；网页版仅保存路径，需用桌面版打开</span></div>' +
      '<div class="field span2"><label>项目描述</label><textarea class="textarea" id="fDesc" placeholder="项目背景、范围与目标">' + esc(v.desc) + '</textarea></div>' +
      '</div>' +
      '<div class="note-bar" style="margin-top:14px"><b>说明：</b>项目本身不设起止日期，所有时间节点（评估工期、计划完成、实际工时与开发周期）均以需求为准。</div>';
    showModal({
      title: p ? '编辑项目' : '新建项目',
      sub: p ? esc(p.code) : '项目编号可修改，建议保持 PJ-YYYY-NNN 规则',
      body: body,
      foot: '<button class="btn" data-close="1">取消</button><button class="btn primary" id="mSave">保存</button>'
    });
    $('#fFolderPick').onclick = function () {
      var input = $('#fFolder');
      if (!Store.S.native) {
        input.focus();
        return toast('网页版无法调起系统文件夹选择，请手动填写文件夹路径', 'warn');
      }
      fetch('/api/pick-folder', { method: 'POST' })
        .then(function (r) { return r.json(); })
        .then(function (res) {
          if (res && res.path) { input.value = res.path; toast('已选择文件夹'); }
          else toast('未选择文件夹', 'warn');
        })
        .catch(function () { toast('调起文件夹选择失败，请手动填写路径', 'warn'); });
    };
    $('#mSave').onclick = function () {
      var code = $('#fCode').value.trim(), name = $('#fName').value.trim();
      if (!code) return toast('请填写项目编号', 'warn');
      if (!name) return toast('请填写项目名称', 'warn');
      var dup = D().projects.filter(function (x) { return x.code === code && (!p || x.id !== p.id); });
      if (dup.length) return toast('项目编号已存在', 'warn');
      var obj = {
        id: p ? p.id : Store.uid('p'),
        code: code, name: name,
        desc: $('#fDesc').value.trim(),
        folder: $('#fFolder').value.trim(),
        memo: p ? (p.memo || '') : '',
        status: $('#fStatus').value,
        owner: $('#fOwner').value.trim(),
        startDate: p ? (p.startDate || '') : '',
        endDate: p ? (p.endDate || '') : '',
        createdAt: p ? p.createdAt : Store.nowISO()
      };
      if (p) { Object.assign(p, obj); addSystemLog(p.id, '更新项目信息'); }
      else D().projects.push(obj);
      Store.scheduleSave();
      closeModal();
      renderAll();
      toast(p ? '项目已更新' : '项目已创建');
    };
  }

  /* ---------------- 需求表单 ---------------- */
  function openReqForm(id, presetProjectId) {
    var r = id ? byId(D().requirements, id) : null;
    var projs = D().projects;
    if (!projs.length) {
      return toast('请先创建项目，再登记需求', 'warn');
    }
    var v = r || {
      no: Store.nextReqNo(), name: '', projectId: presetProjectId || projs[0].id, desc: '',
      proposer: '', proposeDate: today(), priority: 'medium', source: 'email', sourceNote: '', evidence: []
    };
    v = Object.assign({ evidence: [] }, v);
    var curPid = personIdOf(v.proposer);
    var manualP = !!v.proposer && !curPid;
    var evHolder = { images: (v.evidence || []).slice() };
    var body = '<div class="form-grid">' +
      '<div class="field"><label>需求编号</label><input class="input" id="rfNo" value="' + esc(v.no) + '"></div>' +
      '<div class="field"><label>发起日期<span class="req">*</span></label><input type="text" data-picker="date" class="input" id="rfDate" value="' + esc(v.proposeDate) + '"></div>' +
      '<div class="field span2"><label>需求名称<span class="req">*</span></label><input class="input" id="rfName" placeholder="一句话概括需求" value="' + esc(v.name) + '"></div>' +
      '<div class="field"><label>所属项目<span class="req">*</span></label>' +
      comboBox('rfProject', [{ v: '', l: '（未关联项目）' }].concat(projs.map(function (p) { return { v: p.id, l: p.code + ' · ' + p.name }; })), v.projectId, '输入项目编号 / 名称搜索') + '</div>' +
      '<div class="field"><label>发起人<span class="req">*</span></label>' +
      comboBox('rfProposer', [{ v: '', l: '请选择提出人' }]
        .concat(peopleOf().map(function (p) { return { v: p.id, l: personValue(p) }; }))
        .concat([{ v: '__manual', l: '手动输入（不在名单内）' }]),
        manualP ? '__manual' : curPid, '输入姓名 / 部门搜索') +
      '<input class="input" id="rfProposerText" placeholder="姓名（部门）" value="' + (manualP ? esc(v.proposer) : '') + '" style="margin-top:6px;display:' + (manualP ? 'block' : 'none') + '"></div>' +
      '<div class="field"><label>需求来源</label><select class="select" id="rfSource">' + Object.keys(SOURCE).map(function (k) { return opt(k, SOURCE[k].l, v.source); }).join('') + '</select></div>' +
      '<div class="field"><label>优先级</label><select class="select" id="rfPriority">' + Object.keys(PRIORITY).map(function (k) { return opt(k, PRIORITY[k].l, v.priority); }).join('') + '</select></div>' +
      '<div class="field span2"><label>来源凭证（邮件 / 微信 / 会议截图）</label>' + uploadBlock('rfEv') +
      '<div class="hint">可直接按 Ctrl+V 粘贴截图，也可上传图片；已连接 data 目录时保存到 data/picture</div></div>' +
      '<div class="field span2"><label>来源说明</label><input class="input" id="rfSourceNote" placeholder="例如：11/3 运营部邮件《…》第 2 条" value="' + esc(v.sourceNote) + '"></div>' +
      '<div class="field span2"><label>需求描述</label><textarea class="textarea" id="rfDesc" placeholder="需求背景、期望效果、约束条件">' + esc(v.desc) + '</textarea></div>' +
      '<div class="field span2"><label>新增提出人（部门 + 姓名）</label>' +
      '<div style="display:flex;gap:8px;align-items:center">' +
      '<input class="input" id="rfNewDept" placeholder="部门，例如 运营部" style="flex:1">' +
      '<input class="input" id="rfNewName" placeholder="姓名" style="flex:0 0 140px">' +
      '<button type="button" class="btn sm" id="rfAddPerson">' + icon('plus', 13) + '加入名单</button>' +
      '</div><div class="hint">加入后可直接在上方「发起人」下拉中选择，并同步保存到设置中的人员名单</div></div>' +
      '</div>';
    if (!r) {
      body += '<label class="switch" style="margin-top:14px"><input type="checkbox" id="rfAsFirst" checked> 同时生成第 1 条需求内容记录（可在详情中补充后续提出内容）</label>';
    }
    showModal({
      title: r ? '编辑需求' : '新建需求',
      sub: r ? esc(r.no) : '需求创建后状态为「已记录」，可在详情中评估工期与工作量',
      wide: true,
      body: body,
      foot: '<button class="btn" data-close="1">取消</button><button class="btn primary" id="rfSave">保存</button>'
    });
    bindUpload('rfEv', evHolder, function () { return currentFormCtx('来源凭证'); });
    $('#rfProposer').onchange = function () {
      var t = $('#rfProposerText');
      if (this.value === '__manual') { t.style.display = 'block'; t.focus(); }
      else t.style.display = 'none';
    };
    $('#rfAddPerson').onclick = function () {
      var dept = $('#rfNewDept').value.trim(), nm = $('#rfNewName').value.trim();
      if (!nm) return toast('请填写姓名', 'warn');
      var p = addPerson(dept, nm);
      appendComboItem('rfProposer', p);
      $('#rfProposerText').style.display = 'none';
      $('#rfNewDept').value = ''; $('#rfNewName').value = '';
      toast('已加入人员名单并选中');
    };
    $('#rfSave').onclick = function () {
      var name = $('#rfName').value.trim();
      var pid = $('#rfProposer').value;
      var proposer = pid === '__manual' ? $('#rfProposerText').value.trim() : personValue(personById(pid));
      if (!name) return toast('请填写需求名称', 'warn');
      if (!proposer || proposer === '()') return toast('请选择或填写发起人', 'warn');
      var obj = {
        id: r ? r.id : Store.uid('r'),
        no: $('#rfNo').value.trim() || Store.nextReqNo(),
        name: name,
        projectId: $('#rfProject').value,
        desc: $('#rfDesc').value.trim(),
        proposer: proposer,
        proposeDate: $('#rfDate').value || today(),
        priority: $('#rfPriority').value,
        source: $('#rfSource').value,
        sourceNote: $('#rfSourceNote').value.trim(),
        evidence: evHolder.images.slice()
      };
      if (r) {
        Object.assign(r, obj);
        r.logs = r.logs || [];
        r.logs.push({ at: Store.nowISO(), text: '更新需求基本信息' });
        Store.scheduleSave(); closeModal(); renderAll(); toast('需求已更新');
      } else {
        var asFirst = $('#rfAsFirst') && $('#rfAsFirst').checked;
        var cur = Object.assign({}, obj, {
          status: 'recorded',
          timeline: asFirst ? [{
            id: Store.uid('t'), date: obj.proposeDate, person: obj.proposer,
            content: obj.desc || obj.name, source: obj.source, sourceNote: obj.sourceNote, images: []
          }] : [],
          estimate: null, complete: null, deliver: null,
          logs: [{ at: Store.nowISO(), text: '创建需求，状态：已记录' }],
          createdAt: Store.nowISO(), updatedAt: Store.nowISO()
        });
        D().requirements.push(cur);
        Store.scheduleSave(); closeModal(); renderAll();
        toast('需求已创建');
        setTimeout(function () { openReqDrawer(cur.id); }, 120);
      }
    };
  }

  /* ---------------- 年度维护需求 ---------------- */
  function openMaintenanceForm(projectId) {
    var p = byId(D().projects, projectId);
    if (!p) return;
    if (p.status !== 'active') return toast('只有在用项目可以生成年度维护需求', 'warn');
    var cy = managedYearDefault(new Date().getFullYear());
    var years = managedYears();
    var owner = (p.owner || projectImplementer(p.id) || defaultOwner() || '').trim();
    var nameTouched = false;
    var body = '<div class="form-grid">' +
      '<div class="field span2"><label>所属项目</label><input class="input" disabled value="' + esc(p.code + ' · ' + p.name) + '"></div>' +
      '<div class="field"><label>维护年度<span class="req">*</span></label><select class="select" id="mnYear">' +
      years.map(function (y) { return opt(y, y + ' 年', cy); }).join('') + '</select></div>' +
      '<div class="field"><label>需求名称<span class="req">*</span></label><input class="input" id="mnName" value="' + esc(cy + '年系统维护') + '"></div>' +
      '<div class="field"><label>实施人<span class="req">*</span></label><input class="input" id="mnOwner" list="dlPeople" value="' + esc(owner) + '">' + datalistPeople() + '</div>' +
      '<div class="field"><label>评估 / 工期</label><input class="input" disabled value="不评估、不排期、无工期"></div>' +
      '<div class="field span2"><label>需求描述</label><textarea class="textarea" id="mnDesc" placeholder="日常系统问题维护">日常系统问题维护</textarea></div>' +
      '</div><div class="hint" id="mnHint" style="margin-top:10px"></div><div class="hint" id="mnDup" style="margin-top:6px;color:var(--amber)"></div>';
    showModal({
      title: '生成年度维护需求',
      sub: esc(p.code) + ' · ' + esc(p.name),
      wide: true, body: body,
      foot: '<button class="btn" data-close="1">取消</button><button class="btn primary" id="mnSave">生成并开始</button>'
    });
    function refresh() {
      var y = +$('#mnYear').value;
      if (!nameTouched) $('#mnName').value = y + '年系统维护';
      $('#mnHint').textContent = '生成后直接是「全年进行中」，按 ' + y + ' 年归档；不填人天预算、不排工期，日报填多少算多少，日报里可选择维护专项归类。';
      var dup = maintenanceReqOf(p.id, y);
      $('#mnDup').textContent = dup ? '该项目已存在 ' + y + ' 年维护需求，点击生成会直接打开已有需求。' : '';
    }
    $('#mnName').oninput = function () { nameTouched = true; };
    $('#mnYear').onchange = refresh;
    refresh();
    $('#mnSave').onclick = function () {
      var year = +$('#mnYear').value;
      var dup = maintenanceReqOf(p.id, year);
      if (dup) {
        closeModal();
        openReqDrawer(dup.id);
        return toast('该项目已有 ' + year + ' 年维护需求，已为你打开');
      }
      var name = $('#mnName').value.trim();
      var own = $('#mnOwner').value.trim();
      var desc = $('#mnDesc').value.trim() || '日常系统问题维护';
      var s = year + '-01-01';
      if (!name) return toast('请填写需求名称', 'warn');
      if (!own) return toast('请填写实施人', 'warn');
      var now = Store.nowISO();
      var proposer = personFullName(own) || p.owner || defaultReporter() || '';
      var r = {
        id: Store.uid('r'), no: Store.nextReqNo(), name: name, projectId: p.id,
        desc: desc, proposer: proposer, proposeDate: s, priority: 'high',
        source: 'verbal', sourceNote: '年度维护需求', evidence: [],
        status: 'running',
        kind: 'maintenance', maintenanceYear: year, scheduleMode: 'annual',
        timeline: [{
          id: Store.uid('t'), date: s, person: proposer, content: desc,
          source: 'verbal', sourceNote: '年度维护需求', images: []
        }],
        estimate: null,
        specials: [],
        complete: null, deliver: null,
        logs: [
          { at: now, text: '创建年度维护需求，状态：全年进行中' },
          { at: now, text: '维护需求不做评估、不排期、无工期，日报按实际填写计入' }
        ],
        createdAt: now, updatedAt: now
      };
      D().requirements.push(r);
      Store.scheduleSave();
      closeModal();
      renderAll();
      openReqDrawer(r.id);
      toast('已生成 ' + year + ' 年维护需求，可直接在日报中填写');
    };
  }

  /* ---------------- 维护专项 ---------------- */
  function worklogsOfSpecial(reqId, sid) {
    return (D().worklogs || []).filter(function (w) { return w.reqId === reqId && w.specialId === sid; });
  }
  function maintSpecialModal(reqId, sid, cb) {
    var r = byId(D().requirements, reqId);
    if (!r || !isMaintenanceReq(r)) return;
    var sp = sid ? specialById(r, sid) : null;
    if (sid && !sp) return;
    var body = '<div class="form-grid">' +
      '<div class="field span2"><label>专项名称<span class="req">*</span></label>' +
      '<input class="input" id="msName" maxlength="30" placeholder="例如：数据审计 / 线上 BUG 处理 / 漏洞扫描与修复" value="' + esc(sp ? sp.name : '') + '"></div>' +
      '<div class="field span2"><label>备注</label>' +
      '<input class="input" id="msNote" maxlength="60" placeholder="可选，例如：按集团安全检查要求整改" value="' + esc(sp ? (sp.note || '') : '') + '"></div>' +
      '</div><div class="hint" style="margin-top:10px">专项只用于把维护日报归类：不填人天、不填起止日期、不参与排班与完成度。</div>';
    showModal({
      title: sp ? '重命名专项' : '新增维护专项',
      sub: esc(r.name) + ' · ' + (maintenanceYearOf(r) || '') + ' 年',
      body: body,
      foot: '<button class="btn" data-close="1">取消</button><button class="btn primary" id="msSave">保存</button>'
    });
    $('#msSave').onclick = function () {
      var name = $('#msName').value.trim();
      var note = $('#msNote').value.trim();
      if (!name) return toast('请填写专项名称', 'warn');
      if (name === MAINT_DEFAULT) return toast('「' + MAINT_DEFAULT + '」是默认项，不能作为专项名', 'warn');
      var dup = activeSpecials(r).filter(function (s) { return s.name === name && (!sp || s.id !== sp.id); })[0];
      if (dup) return toast('已有同名专项', 'warn');
      var now = Store.nowISO();
      var createdId = '';
      if (sp) {
        var old = sp.name;
        sp.name = name;
        sp.note = note;
        /* 重命名同步历史日报的快照名，保证归类不被打散 */
        (D().worklogs || []).forEach(function (w) {
          if (w.reqId === r.id && w.specialId === sp.id) w.specialName = name;
        });
        r.logs = r.logs || [];
        r.logs.push({ at: now, text: '专项重命名：' + old + ' → ' + name });
        createdId = sp.id;
      } else {
        var ns = {
          id: Store.uid('s'), name: name, note: note, active: true, createdAt: now
        };
        ensureSpecials(r).push(ns);
        r.logs = r.logs || [];
        r.logs.push({ at: now, text: '新增维护专项：' + name });
        createdId = ns.id;
      }
      r.updatedAt = now;
      Store.scheduleSave();
      closeModal();
      renderAll();
      if (ui.drawerReq) openReqDrawer(ui.drawerReq);
      toast(sp ? '专项已重命名' : '专项已新增');
      if (typeof cb === 'function') cb(createdId);
    };
  }
  function openSpecialCreate(reqId, cb) {
    maintSpecialModal(reqId, '', cb);
  }
  function maintSpecialOff(reqId, sid) {
    var r = byId(D().requirements, reqId);
    var sp = r ? specialById(r, sid) : null;
    if (!r || !sp) return;
    confirmModal('停用专项', '停用「' + esc(sp.name) + '」后，新日报不再能选它；已有 ' + worklogsOfSpecial(reqId, sid).length + ' 条日报仍显示原专项名并保留工时。', '停用', function () {
      sp.active = false;
      sp.disabledAt = Store.nowISO();
      r.logs = r.logs || [];
      r.logs.push({ at: sp.disabledAt, text: '停用维护专项：' + sp.name });
      r.updatedAt = sp.disabledAt;
      Store.scheduleSave(); renderAll();
      if (ui.drawerReq) openReqDrawer(ui.drawerReq);
      toast('专项已停用');
    });
  }
  function maintSpecialDel(reqId, sid) {
    var r = byId(D().requirements, reqId);
    var sp = r ? specialById(r, sid) : null;
    if (!r || !sp) return;
    var used = worklogsOfSpecial(reqId, sid).length;
    if (used) return toast('该专项已有 ' + used + ' 条日报，只能停用不能删除', 'warn');
    confirmModal('删除专项', '「' + esc(sp.name) + '」还没有任何日报，删除后不可恢复。', '删除', function () {
      r.specials = ensureSpecials(r).filter(function (s) { return s.id !== sid; });
      r.logs = r.logs || [];
      r.logs.push({ at: Store.nowISO(), text: '删除维护专项：' + sp.name });
      r.updatedAt = Store.nowISO();
      Store.scheduleSave(); renderAll();
      if (ui.drawerReq) openReqDrawer(ui.drawerReq);
      toast('专项已删除');
    }, true);
  }

  /* ---------------- 附件上传组件 ---------------- */
  var activeUpload = null;
  function uploadBlock(id) {
    return '<div class="upload" id="' + id + '">' +
      '<div class="up-actions"><button type="button" class="btn sm" data-act="pick-file" data-target="' + id + '">' + icon('file', 14) + '上传图片</button>' +
      '<span class="up-hint">支持 JPG / PNG，可多选；也可截图后直接 Ctrl+V 粘贴；文件保存到 data/files/项目名/需求名/</span></div>' +
      '<div class="thumbs" id="' + id + '_thumbs"></div></div>';
  }
  var FILE_CATEGORY = { rfEv: '来源凭证', tfUp: '时间轴截图', cfUp: '完成凭证', dfUp: '交付凭证' };
  function safeSeg(s) { return String(s || '未命名').replace(/[\\/:*?"<>|\s]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || '未命名'; }
  function reqUploadCtx(r, cat) {
    var p = r ? projectOf(r) : null;
    return { project: safeSeg(p ? p.name : '未归属项目'), requirement: safeSeg(r ? r.name : '未命名需求'), category: cat || '', prefix: cat || '' };
  }
  function currentFormCtx(cat) {
    var projSel = $('#rfProject');
    var p = projSel ? D().projects.filter(function (x) { return x.id === projSel.value; })[0] : null;
    var rn = $('#rfName');
    return {
      project: safeSeg(p ? p.name : '未归属项目'),
      requirement: safeSeg(rn && rn.value.trim() ? rn.value.trim() : '未命名需求'),
      category: cat || '', prefix: cat || ''
    };
  }
  function bindUpload(id, store, ctxFn) {
    var box = $('#' + id);
    if (!box) return;
    if (ctxFn) store.ctx = ctxFn;
    var input = document.createElement('input');
    input.type = 'file'; input.accept = 'image/*'; input.multiple = true; input.style.display = 'none';
    box.appendChild(input);
    activeUpload = { id: id, store: store };
    box.addEventListener('mouseenter', function () { activeUpload = { id: id, store: store }; });
    box.addEventListener('click', function () { activeUpload = { id: id, store: store }; });
    input.onchange = async function () {
      var files = Array.prototype.slice.call(input.files || []);
      if (!files.length) return;
      await addImageFiles(id, store, files);
      input.value = '';
    };
    renderThumbs(id, store);
  }
  async function addImageFiles(id, store, files) {
    for (var i = 0; i < files.length; i++) {
      try {
        var res = await Store.saveImage(files[i], typeof store.ctx === 'function' ? store.ctx() : (store.ctx || {}));
        store.images.push(res);
      } catch (e) { toast('图片上传失败：' + e.message, 'warn'); }
    }
    renderThumbs(id, store);
    if (store.images.length) toast('已添加 ' + files.length + ' 张凭证图片');
  }
  document.addEventListener('paste', function (e) {
    if (!modalOpen || !activeUpload) return;
    var items = (e.clipboardData && e.clipboardData.items) || [];
    var picked = [];
    for (var i = 0; i < items.length; i++) {
      if (items[i].kind === 'file' && items[i].type.indexOf('image') === 0) {
        var f = items[i].getAsFile();
        if (f) picked.push(f);
      }
    }
    if (!picked.length) return;
    e.preventDefault();
    addImageFiles(activeUpload.id, activeUpload.store, picked);
  });
  function renderThumbs(id, store) {
    var box = $('#' + id + '_thumbs');
    if (!box) return;
    box.innerHTML = store.images.map(function (im, i) {
      return '<div class="thumb"><img src="' + esc(im.url) + '" alt=""><span class="del" data-act="rm-img" data-target="' + id + '" data-i="' + i + '">✕</span></div>';
    }).join('');
    box._store = store;
  }

  /* ---------------- 时间轴表单 ---------------- */
  function openTimelineForm(reqId, tid) {
    var r = byId(D().requirements, reqId);
    if (!r) return;
    r.timeline = r.timeline || [];
    var t = tid ? r.timeline.filter(function (x) { return x.id === tid; })[0] : null;
    var v = t || { date: today(), person: '', content: '', source: r.source || 'email', sourceNote: '', images: [] };
    var holder = { images: (v.images || []).slice() };
    var isFirst = !t && r.timeline.length === 0;
    var tfPersonId = personIdOf(v.person || r.proposer);
    var tfManual = !!(v.person || r.proposer) && !tfPersonId;

    var body = '<div class="form-grid">' +
      '<div class="field"><label>提出日期<span class="req">*</span></label><input type="text" data-picker="date" class="input" id="tfDate" value="' + esc(v.date) + '"></div>' +
      '<div class="field"><label>提出人<span class="req">*</span></label>' +
      comboBox('tfPerson', [{ v: '', l: '请选择提出人' }]
        .concat(peopleOf().map(function (p) { return { v: p.id, l: personValue(p) }; }))
        .concat([{ v: '__manual', l: '手动输入（不在名单内）' }]),
        tfManual ? '__manual' : tfPersonId, '输入姓名 / 部门搜索') +
      '<input class="input" id="tfPersonText" placeholder="姓名（部门）" value="' + (tfManual ? esc(v.person || r.proposer) : '') + '" style="margin-top:6px;display:' + (tfManual ? 'block' : 'none') + '"></div>' +
      '<div class="field"><label>来源</label><select class="select" id="tfSource">' + Object.keys(SOURCE).map(function (k) { return opt(k, SOURCE[k].l, v.source); }).join('') + '</select></div>' +
      '<div class="field"><label>来源说明</label><input class="input" id="tfNote" placeholder="邮件主题 / 会议名称 / 聊天记录说明" value="' + esc(v.sourceNote) + '"></div>' +
      '<div class="field span2"><label>' + (isFirst ? '需求内容' : '本次补充内容') + '<span class="req">*</span></label>' +
      '<textarea class="textarea" id="tfContent" style="min-height:110px" placeholder="记录本次提出的具体内容、期望效果与约束">' + esc(v.content) + '</textarea></div>' +
      '<div class="field span2"><label>来源截图 / 会议记录</label>' + uploadBlock('tfUp') + '</div>' +
      '</div>';

    showModal({
      title: t ? '编辑需求内容记录' : '补充需求内容',
      sub: '第 ' + (t ? (r.timeline.indexOf(t) + 1) : (r.timeline.length + 1)) + ' 次记录 · 全部记录按时间排序，可完整追溯',
      wide: true,
      body: body,
      foot: '<button class="btn" data-close="1">取消</button><button class="btn primary" id="tfSave">保存</button>'
    });
    bindUpload('tfUp', holder, function () { return reqUploadCtx(r, '时间轴截图'); });
    $('#tfPerson').onchange = function () {
      var box = $('#tfPersonText');
      if (this.value === '__manual') { box.style.display = 'block'; box.focus(); }
      else box.style.display = 'none';
    };

    $('#tfSave').onclick = function () {
      var date = $('#tfDate').value;
      var pid = $('#tfPerson').value.trim();
      var person = pid === '__manual' ? $('#tfPersonText').value.trim() : (pid ? personValue(personById(pid)) : '');
      var content = $('#tfContent').value.trim();
      if (!date) return toast('请选择提出日期', 'warn');
      if (!person) return toast('请填写提出人', 'warn');
      if (!content) return toast('请填写需求内容', 'warn');
      var item = {
        id: t ? t.id : Store.uid('t'),
        date: date, person: person, content: content,
        source: $('#tfSource').value,
        sourceNote: $('#tfNote').value.trim(),
        images: holder.images.slice()
      };
      if (t) {
        var idx = r.timeline.indexOf(t);
        r.timeline[idx] = item;
        r.logs.push({ at: Store.nowISO(), text: '修改第 ' + (idx + 1) + ' 次需求内容记录' });
      } else {
        r.timeline.push(item);
        r.timeline.sort(function (a, b) { return a.date < b.date ? -1 : 1; });
        r.logs.push({ at: Store.nowISO(), text: '补充需求内容（第 ' + r.timeline.length + ' 次提出）' });
      }
      r.updatedAt = Store.nowISO();
      Store.scheduleSave();
      closeModal(); renderAll(); toast('需求内容已保存');
      openReqDrawer(r.id);
    };
  }

  /* ---------------- 评估 / 完成 / 交付 ---------------- */
  /* ---------------- 评估 ---------------- */
  var assessMode = 'split';

  function assessRowHtml(it) {
    var v = it || {};
    var start = v.startDate || today();
    var end = v.endDate || Store.addWorkdays(start, Math.max(1, Math.ceil(v.workload || 1)));
    return '<div class="assess-row" data-id="' + esc(v.id || Store.uid('e')) + '" data-manual="' + (v.endDate && v.manual !== false ? '1' : '0') + '">' +
      '<input class="input" data-k="name" placeholder="拆分项名称" value="' + esc(v.name || '') + '">' +
      '<input class="input" type="number" min="0.5" step="0.5" data-k="workload" placeholder="人天" value="' + esc(v.workload || '') + '">' +
      '<input class="input" type="text" data-picker="date" data-k="startDate" value="' + esc(start) + '">' +
      '<div class="end-cell"><input class="input" type="text" data-picker="date" data-k="endDate" value="' + esc(end) + '"><span class="wd"></span></div>' +
      '<input class="input" data-k="owner" list="dlPeople" placeholder="实施人" value="' + esc(v.owner || defaultOwner()) + '">' +
      '<button type="button" class="icon-btn" data-act="del-assess-item" title="删除该拆分项">' + icon('trash', 14) + '</button>' +
      '</div>';
  }
  function afRowEls() { return $$('#afItems .assess-row'); }
  function afRowGet(row, k) { var el = row.querySelector('[data-k="' + k + '"]'); return el ? el.value.trim() : ''; }
  function collectAssessItems() {
    return afRowEls().map(function (row, i) {
      return {
        id: row.getAttribute('data-id') || Store.uid('e'),
        name: assessMode === 'whole' ? '整体实施' : (afRowGet(row, 'name') || ('拆分项 ' + (i + 1))),
        workload: parseFloat(afRowGet(row, 'workload')),
        startDate: afRowGet(row, 'startDate'),
        endDate: afRowGet(row, 'endDate'),
        owner: afRowGet(row, 'owner')
      };
    });
  }
  function afSyncRow(row) {
    var start = afRowGet(row, 'startDate'), end = afRowGet(row, 'endDate'), wl = parseFloat(afRowGet(row, 'workload'));
    var wd = start && end ? Store.workdaysBetween(start, end) : 0;
    var need = wl > 0 ? Math.ceil(wl) : 0;
    var cell = row.querySelector('.wd');
    if (cell) {
      if (!start || !end) { cell.textContent = ''; cell.className = 'wd'; }
      else {
        var bad = need && wd !== need;
        cell.textContent = '工作日 ' + wd + ' 天' + (bad ? ' / 需 ' + need + ' 天' : '');
        cell.className = 'wd' + (bad ? ' bad' : '');
      }
    }
    row.classList.toggle('mismatch', !!(need && wd !== need));
  }
  function afAutoEnd(row) {
    var wl = parseFloat(afRowGet(row, 'workload'));
    var start = afRowGet(row, 'startDate');
    if (!(wl > 0) || !start) return;
    var endEl = row.querySelector('[data-k="endDate"]');
    if (endEl) endEl.value = Store.addWorkdays(start, Math.ceil(wl));
    row.setAttribute('data-manual', '0');
  }
  function afAutoWorkload(row) {
    var start = afRowGet(row, 'startDate');
    var end = afRowGet(row, 'endDate');
    if (!start || !end || end < start) return;
    var wd = Store.workdaysBetween(start, end);
    if (!(wd > 0)) return;
    var wlEl = row.querySelector('[data-k="workload"]');
    if (wlEl) wlEl.value = wd;
  }
  function updateAssessSum() {
    var box = $('#afSum');
    if (!box) return;
    afRowEls().forEach(afSyncRow);
    var items = collectAssessItems();
    var total = 0, start = '', end = '', owners = [];
    items.forEach(function (it) {
      if (it.workload > 0) total += it.workload;
      if (it.startDate && (!start || it.startDate < start)) start = it.startDate;
      if (it.endDate && (!end || it.endDate > end)) end = it.endDate;
      if (it.owner && owners.indexOf(it.owner) < 0) owners.push(it.owner);
    });
    total = Math.round(total * 10) / 10;
    var wd = start && end ? Store.workdaysBetween(start, end) : 0;
    var nat = start && end ? diffDays(start, end) + 1 : 0;
    var mismatch = items.filter(function (it) {
      return it.workload > 0 && it.startDate && it.endDate && Store.workdaysBetween(it.startDate, it.endDate) !== Math.ceil(it.workload);
    }).length;
    box.innerHTML = '合计 <b>' + total + '</b> 人天' +
      ' · 整体工期 <b>' + (wd ? wd + ' 个工作日' : '—') + '</b>' + (start && end ? '（' + fmtDate(start) + ' ~ ' + fmtDate(end) + ' · 自然日 ' + nat + ' 天）' : '') +
      ' · 实施人 <b>' + (owners.length ? esc(owners.join('、')) : '—') + '</b>' +
      ' · 共 <b>' + items.length + '</b> 个' + (assessMode === 'whole' ? '整体项' : '拆分项') +
      (mismatch ? '<span class="sum-warn">其中 ' + mismatch + ' 项工期与工作量不匹配</span>' : '');
  }
  function addAssessRow() {
    var box = $('#afItems');
    if (!box) return;
    var start = today();
    box.insertAdjacentHTML('beforeend', assessRowHtml({ name: '', workload: '', startDate: start, endDate: Store.addWorkdays(start, 1), owner: defaultOwner(), manual: false }));
    updateAssessSum();
    var inputs = box.querySelectorAll('.assess-row:last-child input');
    if (inputs.length) inputs[0].focus();
  }
  function afSetMode(mode) {
    assessMode = mode === 'whole' ? 'whole' : 'split';
    var wrap = $('#afWrap');
    if (!wrap) return;
    wrap.classList.toggle('whole', assessMode === 'whole');
    $$('#afMode button').forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-mode') === assessMode); });
    var rows = afRowEls();
    if (assessMode === 'whole') {
      while (rows.length > 1) { rows[rows.length - 1].remove(); rows = afRowEls(); }
      if (rows[0]) {
        var nm = rows[0].querySelector('[data-k="name"]');
        if (nm) { nm.value = '整体实施'; }
      }
      var hint = $('#afModeHint');
      if (hint) hint.textContent = '整体评估：只填一份工作量、开始日期与实施人；填开始+工作量自动推算结束日期，填开始+结束日期自动回填工作量。';
    } else {
      var hint2 = $('#afModeHint');
      if (hint2) hint2.textContent = '按项拆分：每个实施项单独填工作量与工期；填开始+工作量自动推算结束日期，填起止日期自动回填工作量。';
      var r0 = afRowEls()[0];
      if (r0) {
        var nm2 = r0.querySelector('[data-k="name"]');
        if (nm2 && nm2.value === '整体实施') nm2.value = '';
      }
    }
    updateAssessSum();
  }

  function openAssessForm(reqId) {
    var r = byId(D().requirements, reqId);
    if (!r) return;
    if (isMaintenanceReq(r)) return toast('年度维护需求不做评估，日报填多少算多少', 'warn');
    var e = r.estimate || {};
    var savedItems = (e.items && e.items.length) ? e.items.slice() : null;
    assessMode = (e.mode === 'whole') || (savedItems && savedItems.length === 1) ? 'whole' : 'split';
    if (e.items && e.items.length > 1) assessMode = 'split';
    var items = savedItems || [{
      name: '整体实施',
      workload: e.workload || '',
      startDate: e.startDate || today(),
      endDate: e.endDate || '',
      owner: e.owner || defaultOwner()
    }];
    var body = '<div id="afWrap" class="' + (assessMode === 'whole' ? 'whole' : '') + '">' +
      '<div class="af-top"><div class="seg" id="afMode">' +
      '<button type="button" data-act="assess-mode" data-mode="whole" class="' + (assessMode === 'whole' ? 'active' : '') + '">整体评估</button>' +
      '<button type="button" data-act="assess-mode" data-mode="split" class="' + (assessMode === 'split' ? 'active' : '') + '">按项拆分</button>' +
      '</div><span class="hint" id="afModeHint">' + (assessMode === 'whole'
        ? '整体评估：只填一份工作量、开始日期与实施人；填开始+工作量自动推算结束日期，填开始+结束日期自动回填工作量。'
        : '按项拆分：每个实施项单独填工作量与工期；填开始+工作量自动推算结束日期，填起止日期自动回填工作量。') + '</span></div>' +
      '<div class="assess-head"><span class="c-name">' + (assessMode === 'whole' ? '评估项' : '拆分项名称') + '</span><span>工作量(人天)</span><span>开始</span><span>结束</span><span>实施人</span><span></span></div>' +
      '<div class="assess-list" id="afItems">' + items.map(assessRowHtml).join('') + '</div>' +
      '<div class="af-foot"><button type="button" class="btn sm" data-act="add-assess-item">' + icon('plus', 13) + '添加拆分项</button>' +
      '<button type="button" class="btn sm" data-act="recalc-assess">' + icon('refresh', 13) + '按工作量重算工期</button>' +
      '<span class="hint">填起止日期回填工作量；填开始与工作量推算结束日期（跳过周末与休息日，含调休上班日）</span></div>' +
      '</div>' +
      '<div class="assess-sum" id="afSum"></div>' +
      '<div class="form-grid" style="margin-top:14px">' +
      '<div class="field span2"><label>评估备注</label><textarea class="textarea" id="afNote" placeholder="技术方案、依赖条件、风险说明">' + esc(e.note || '') + '</textarea></div>' +
      '</div>';
    showModal({
      title: (r.estimate ? '编辑评估' : '评估工期与工作量'),
      sub: esc(r.name) + (r.estimate ? '' : ' · 保存后状态为「已评估」，可再点「开始实施」'),
      wide: true,
      body: body,
      foot: '<button class="btn" data-close="1">取消</button><button class="btn primary" id="afSave">保存评估结果</button>'
    });

    var box = $('#afItems');
    box.addEventListener('input', function (ev) {
      var row = ev.target.closest('.assess-row');
      if (row && ev.target.getAttribute('data-k') === 'endDate') row.setAttribute('data-manual', '1');
      updateAssessSum();
    });
    box.addEventListener('change', function (ev) {
      var row = ev.target.closest('.assess-row');
      var k = ev.target.getAttribute('data-k');
      if (row && k === 'endDate') {
        row.setAttribute('data-manual', '1');
        afAutoWorkload(row);
      } else if (row && k === 'startDate') {
        if (row.getAttribute('data-manual') === '1') afAutoWorkload(row);
        else afAutoEnd(row);
      } else if (row && k === 'workload' && row.getAttribute('data-manual') !== '1') {
        afAutoEnd(row);
      }
      updateAssessSum();
    });
    afRowEls().forEach(function (row) {
      if (!afRowGet(row, 'endDate')) afAutoEnd(row);
    });
    updateAssessSum();

    $('#afSave').onclick = function () {
      var items2 = collectAssessItems();
      for (var i = 0; i < items2.length; i++) {
        var it = items2[i];
        if (!(it.workload > 0)) return toast('第 ' + (i + 1) + ' 项请填写有效的工作量', 'warn');
        if (!it.startDate || !it.endDate) return toast('第 ' + (i + 1) + ' 项请选择完整工期', 'warn');
        if (it.endDate < it.startDate) return toast('第 ' + (i + 1) + ' 项结束日期不能早于开始日期', 'warn');
        if (!it.owner) return toast('第 ' + (i + 1) + ' 项请填写实施人', 'warn');
      }
      var total = 0, start = '', end = '', owners = [];
      items2.forEach(function (it) {
        total += it.workload;
        if (!start || it.startDate < start) start = it.startDate;
        if (!end || it.endDate > end) end = it.endDate;
        if (owners.indexOf(it.owner) < 0) owners.push(it.owner);
      });
      total = Math.round(total * 10) / 10;
      var note = $('#afNote').value.trim();
      var wasEstimate = !!r.estimate;
      r.estimate = {
        workload: total, startDate: start, endDate: end,
        owner: owners.join('、'), note: note, mode: assessMode,
        items: items2, at: Store.nowISO()
      };
      if (r.status === 'recorded') r.status = 'assessed';
      r.logs.push({
        at: Store.nowISO(),
        text: (wasEstimate ? '更新评估' : '完成评估') + '：' + (assessMode === 'whole' ? '整体评估' : items2.length + ' 个拆分项') +
          '，合计 ' + total + ' 人天，工期 ' + start + ' ~ ' + end + '（工作日 ' + Store.workdaysBetween(start, end) + ' 天）'
      });
      r.updatedAt = Store.nowISO();
      Store.scheduleSave(); closeModal(); renderAll(); openReqDrawer(r.id);
      toast(r.status === 'running' ? '评估已更新' : '评估已保存，状态更新为已评估');
    };
  }

  function startWork(reqId) {
    var r = byId(D().requirements, reqId);
    if (!r || !r.estimate) return toast('请先完成评估', 'warn');
    r.status = 'running';
    r.logs.push({ at: Store.nowISO(), text: '开始实施，状态更新为进行中' });
    r.updatedAt = Store.nowISO();
    Store.scheduleSave(); renderAll(); openReqDrawer(r.id);
    toast('已开始实施，需求进入进行中');
  }

  function openCompleteForm(reqId) {
    var r = byId(D().requirements, reqId);
    if (!r) return;
    var holder = { images: [] };
    var body = '<div class="form-grid">' +
      '<div class="field span2"><label>完成日期<span class="req">*</span></label><input type="text" data-picker="date" class="input" id="cfDate" value="' + today() + '"></div>' +
      '<div class="field span2"><label>完成情况说明<span class="req">*</span></label><textarea class="textarea" id="cfNote" placeholder="交付内容、验证结果、上线范围"></textarea></div>' +
      '<div class="field span2"><label>完成凭证（截图 / 测试报告 / 上线记录）</label>' + uploadBlock('cfUp') + '</div>' +
      '</div>' +
      '<div class="alert" style="margin-top:14px">完成后需求进入「已完成」，确认交付后流转为「已交付」。</div>';
    showModal({
      title: '标记完成', sub: esc(r.name), wide: true, body: body,
      foot: '<button class="btn" data-close="1">取消</button><button class="btn primary" id="cfSave">确认完成</button>'
    });
    bindUpload('cfUp', holder, function () { return reqUploadCtx(r, '完成凭证'); });
    $('#cfSave').onclick = function () {
      var date = $('#cfDate').value, note = $('#cfNote').value.trim();
      if (!date) return toast('请选择完成日期', 'warn');
      if (!note) return toast('请填写完成情况说明', 'warn');
      r.complete = { date: date, note: note, images: holder.images.slice(), at: Store.nowISO() };
      r.status = 'completed';
      r.logs.push({ at: Store.nowISO(), text: '标记完成，完成日期 ' + date });
      r.updatedAt = Store.nowISO();
      Store.scheduleSave(); closeModal(); renderAll(); openReqDrawer(r.id);
      toast('已标记完成');
    };
  }

  function openDeliverForm(reqId) {
    var r = byId(D().requirements, reqId);
    if (!r) return;
    var holder = { images: [] };
    var def = today();
    var body = '<div class="form-grid">' +
      '<div class="field span2"><label>交付日期<span class="req">*</span></label><input type="text" data-picker="date" class="input" id="dfDate" value="' + def + '"></div>' +
      '<div class="field span2"><label>交付凭证说明<span class="req">*</span></label><textarea class="textarea" id="dfNote" placeholder="交付版本、验收人、签收记录、培训情况"></textarea></div>' +
      '<div class="field span2"><label>交付凭证（签收单 / 上线截图 / 验收邮件）</label>' + uploadBlock('dfUp') + '</div>' +
      '</div>';
    showModal({
      title: '确认交付', sub: esc(r.name), wide: true, body: body,
      foot: '<button class="btn" data-close="1">取消</button><button class="btn primary" id="dfSave">确认交付</button>'
    });
    bindUpload('dfUp', holder, function () { return reqUploadCtx(r, '交付凭证'); });
    $('#dfSave').onclick = function () {
      var date = $('#dfDate').value, note = $('#dfNote').value.trim();
      if (!date) return toast('请选择交付日期', 'warn');
      if (!note) return toast('请填写交付凭证说明', 'warn');
      r.deliver = { date: date, note: note, images: holder.images.slice(), at: Store.nowISO() };
      r.status = 'delivered';
      r.logs.push({ at: Store.nowISO(), text: '确认交付，交付日期 ' + date });
      r.updatedAt = Store.nowISO();
      Store.scheduleSave(); closeModal(); renderAll(); openReqDrawer(r.id);
      toast('已确认交付');
    };
  }

  /* ---------------- 日志辅助 ---------------- */
  function addSystemLog(projectId, text) {
    // 项目级日志暂不单独存储，保留扩展点
  }

  /* ---------------- 导出实现 ---------------- */
  function download(blob, filename) {
    var a = document.createElement('a');
    var url = URL.createObjectURL(blob);
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 800);
  }
  function stamp() {
    var d = new Date();
    return '' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '_' + pad(d.getHours()) + pad(d.getMinutes());
  }
  function csvOf(res) {
    return res.rows.map(function (row) {
      return row.map(function (c) {
        var s = String(c == null ? '' : c).replace(/"/g, '""');
        return '"' + s + '"';
      }).join(',');
    }).join('\r\n');
  }
  function csvHead(res) {
    return res.headers.map(function (h) { return '"' + String(h).replace(/"/g, '""') + '"'; }).join(',');
  }
  function tableOf(res) {
    var mergeMap = {}, skipRow = {};
    (res.merges || []).forEach(function (m) {
      mergeMap[m.row] = m.span;
      for (var k = 1; k < m.span; k++) skipRow[m.row + k] = true;
    });
    var html = '<table><thead><tr>' + res.headers.map(function (h) { return '<th>' + esc(h) + '</th>'; }).join('') + '</tr></thead><tbody>';
    res.rows.forEach(function (row, ri) {
      html += '<tr>';
      row.forEach(function (c, ci) {
        if (ci === 0 && mergeMap[ri] && mergeMap[ri] > 1) { html += '<td rowspan="' + mergeMap[ri] + '" style="vertical-align:middle">' + esc(c) + '</td>'; return; }
        if (ci === 0 && skipRow[ri]) return;
        html += '<td>' + esc(c) + '</td>';
      });
      html += '</tr>';
    });
    return html + '</tbody></table>';
  }
  function writeWorkbook(sheets, fmt, name) {
    if (fmt === 'csv') {
      var content = '\ufeff' + sheets.map(function (res) {
        return res.title + '\r\n' + csvHead(res) + '\r\n' + csvOf(res);
      }).join('\r\n\r\n');
      download(new Blob([content], { type: 'text/csv;charset=utf-8' }), name + '.csv');
      return;
    }
    var html = '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel">' +
      '<head><meta charset="utf-8"><style>' +
      'td,th{font-family:"Microsoft YaHei",sans-serif;font-size:11pt;vertical-align:top;mso-number-format:"\\@";}' +
      'th{background:#eef3ff;font-weight:bold;border:1px solid #b9ccff;padding:6px;}' +
      'td{border:1px solid #d9e0ec;padding:5px;}' +
      'table{border-collapse:collapse;margin-bottom:6px;}' +
      'h2{font-family:"Microsoft YaHei";font-size:14pt;margin:18px 0 8px;}' +
      '.meta{font-family:"Microsoft YaHei";font-size:9pt;color:#666;}' +
      '</style></head><body>';
    html += '<div class="meta">导出时间：' + new Date().toLocaleString('zh-CN') + '　共 ' + sheets.reduce(function (s, x) { return s + x.count; }, 0) + ' 条记录</div>';
    sheets.forEach(function (res) {
      html += '<h2>' + esc(res.title) + '（' + res.count + ' 条）</h2>' + tableOf(res) + '<br>';
    });
    html += '</body></html>';
    download(new Blob(['\ufeff' + html], { type: 'application/vnd.ms-excel;charset=utf-8' }), name + '.xls');
  }
  function exportData(fmt) {
    if (ui.exp.type === 'weekly') {
      var wr = window.WeeklyStore && window.WeeklyStore.reportOf(ui.exp.wkWeek);
      if (!wr) return toast('请先生成本周周报', 'warn');
      window.WeeklyStore.exportExcel(wr);
      return;
    }
    var t = ui.exp.type === 'work' ? 'work' : (ui.exp.type === 'workload' ? 'workload' : 'req');
    var sheet = buildSheet(t);
    if (!sheet.count) return toast('当前条件没有可导出的数据', 'warn');
    writeWorkbook([sheet], fmt, sheet.title + '_' + stamp());
    toast('已生成导出文件');
  }
  function backupJson() {
    var content = JSON.stringify(D(), null, 2);
    download(new Blob([content], { type: 'application/json' }), 'WorkLedger备份_' + stamp() + '.json');
    toast('已导出 JSON 备份');
  }
  function importJson() {
    var input = document.createElement('input');
    input.type = 'file'; input.accept = '.json,application/json';
    input.onchange = function () {
      var f = input.files[0];
      if (!f) return;
      var fr = new FileReader();
      fr.onload = function () {
        try {
          var obj = JSON.parse(fr.result);
          if (!obj || !Array.isArray(obj.projects)) throw new Error('文件格式不正确');
          confirmModal('导入数据', '将用备份文件覆盖当前全部数据（共 ' + obj.projects.length + ' 个项目、' + (obj.requirements || []).length + ' 条需求、' + (obj.notes || []).length + ' 篇笔记），是否继续？', '确认导入', function () {
            Store.replaceData(obj).then(function () { renderAll(); toast('数据已导入'); })
              .catch(function (e) { toast('导入失败：' + ((e && e.message) || '写入失败'), 'warn'); });
          }, true);
        } catch (e) {
          toast('导入失败：' + e.message, 'warn');
        }
      };
      fr.readAsText(f, 'utf-8');
    };
    input.click();
  }

  /* ---------------- Toast ---------------- */
  var toastTimer = null;
  function toast(msg, type) {
    var el = $('#toast');
    el.textContent = msg;
    el.style.background = type === 'warn' ? '#b25a00' : (type === 'error' ? '#b42318' : '#101828');
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2400);
  }

  /* ---------------- 同步状态 ---------------- */
  function renderSyncChip() {
    var s = Store.S;
    var chip = $('#syncChip'), txt = $('#syncText');
    chip.classList.remove('ok', 'local', 'err');
    if (Store.S.native) { chip.classList.add('ok'); txt.textContent = '桌面版 · 已自动保存'; }
    else if (s.fsStatus === 'ready') { chip.classList.add('ok'); txt.textContent = '已保存到 data.json'; }
    else if (s.fsStatus === 'needPermission') { chip.classList.add('local'); txt.textContent = '待授权 · 点击恢复'; }
    else if (s.fsStatus === 'error') { chip.classList.add('err'); txt.textContent = '写入异常 · 点击查看'; }
    else { chip.classList.add('local'); txt.textContent = '浏览器本地存储'; }
    chip.title = s.fsStatus === 'ready' ? ('数据目录：' + (s.dirName || '') + '　最近保存：' + (s.lastSavedAt ? s.lastSavedAt.toLocaleTimeString('zh-CN') : '—')) : '点击前往设置连接 data 目录';
    renderFsHint();
  }

  /* ---------------- 目录记忆提示 ---------------- */
  function fsHintDismissed() {
    try { return localStorage.getItem('pm_fs_hint_done') === '1'; } catch (e) { return false; }
  }
  function renderFsHint() {
    var box = $('#fsHint');
    if (!box) return;
    var s = Store.S;
    if (s.native) { box.className = 'fs-hint'; box.innerHTML = ''; return; }
    if (s.fsStatus === 'needPermission') {
      box.className = 'fs-hint show';
      box.innerHTML = '<div class="fs-hint-main">' + icon('folder', 16) +
        '<span>已记住上次的数据目录' + (s.dirName ? '「<b>' + esc(s.dirName) + '</b>」' : '') + '，浏览器出于安全需要<b>一次</b>授权确认。点一下即可恢复自动保存，不用重新选目录。</span></div>' +
        '<div class="fs-hint-acts"><button class="btn sm primary" data-act="reconnect-dir">' + icon('check', 13) + '授权并继续</button>' +
        '<button class="btn sm" data-act="connect-dir">换一个目录</button></div>';
    } else if (s.fsStatus === 'error') {
      box.className = 'fs-hint show err';
      box.innerHTML = '<div class="fs-hint-main">' + icon('alert', 16) +
        '<span>写入 data.json 失败：' + esc(s.errMsg || '未知错误') + '，当前改动暂存在浏览器本地。</span></div>' +
        '<div class="fs-hint-acts"><button class="btn sm" data-act="reconnect-dir">重试授权</button>' +
        '<button class="btn sm" data-act="connect-dir">重新选择目录</button></div>';
    } else if (s.fsStatus === 'none' && !fsHintDismissed()) {
      box.className = 'fs-hint show soft';
      box.innerHTML = '<div class="fs-hint-main">' + icon('folder', 16) +
        '<span>数据目前只保存在浏览器本地。连接一次 <b>data</b> 目录后，所有改动会自动写入 <b>data/data.json</b>，下次打开自动沿用（浏览器只需确认一次授权）。</span></div>' +
        '<div class="fs-hint-acts"><button class="btn sm primary" data-act="connect-dir">连接 data 目录</button>' +
        '<button class="btn sm" data-act="dismiss-fs-hint">稍后</button></div>';
    } else {
      box.className = 'fs-hint';
      box.innerHTML = '';
    }
    if (ui.page === 'notes') notesFitShell();
  }

  /* ---------------- 事件绑定 ---------------- */
  function bindGlobal() {
    $('#nav').addEventListener('click', function (e) {
      var item = e.target.closest('.nav-item');
      if (item) goto(item.getAttribute('data-page'));
    });
    $('#syncChip').onclick = function () {
      if (Store.S.fsStatus === 'needPermission' && Store.S.dirHandle) {
        Store.reconnect().then(function () { renderAll(); toast('已恢复自动保存'); })
          .catch(function (err) { toast(err.message || '授权失败', 'warn'); });
      } else {
        goto('settings');
      }
    };
    $('#drawerMask').onclick = closeDrawer;
    $('#modalMask').onclick = closeModal;
    $('#lightbox').onclick = function () { this.classList.remove('open'); $('#lightboxImg').src = ''; };
    document.addEventListener('paste', notesGlobalPaste);
    window.addEventListener('beforeunload', function () {
      if (ui.page === 'notes') notesCommitDraft(false);
    });
    window.addEventListener('resize', function () { if (ui.page === 'notes') notesFitShell(); });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && TP.open) {
        e.preventDefault();
        tpClose(false);
        return;
      }
      if (e.key === 'Escape' && DP.open) {
        e.preventDefault();
        dpClose(true);
        return;
      }
      if (e.key === 'Escape') {
        if ($('#lightbox').classList.contains('open')) { $('#lightbox').classList.remove('open'); return; }
        if (modalOpen) return closeModal();
        if ($('#drawer').classList.contains('open')) return closeDrawer();
      }
      if (!modalOpen && ui.page === 'notes' && (e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        notesCommitDraft(false);
        notesSetSaveState('saving');
        Store.flushNow().then(function () { notesSetSaveState('saved'); }).catch(function () { notesSetSaveState('error'); });
        return;
      }
      if (!modalOpen && ui.page === 'notes' && (e.ctrlKey || e.metaKey) && (e.key === 'e' || e.key === 'E')) {
        e.preventDefault();
        if (!ui.notes.noteId) return;
        if (ui.notes.editing) {
          notesCommitDraft(false);
          ui.notes.editing = false;
          notesRenderPane(false);
          toast('已切到预览');
        } else {
          ui.notes.editing = true;
          ui.notes.focusEditor = true;
          notesRenderPane(false);
        }
        return;
      }
      if (!modalOpen && ui.page === 'notes' && (e.ctrlKey || e.metaKey) && (e.key === 'f' || e.key === 'F')) {
        e.preventDefault();
        var ns = $('#noteSearch');
        if (ns) { ns.focus(); ns.select(); }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        goto('reqs');
        setTimeout(function () { var q = $('#reqQ'); if (q) q.focus(); }, 60);
      }
    });

    /* 下拉框搜索：过滤选项，并自动选中第一条匹配项 */
    document.addEventListener('input', function (e) {
      var inp = e.target.closest ? e.target.closest('[data-search]') : null;
      if (!inp) return;
      var sel = document.getElementById(inp.getAttribute('data-search'));
      if (!sel) return;
      var q = (inp.value || '').trim().toLowerCase();
      var first = '';
      Array.prototype.forEach.call(sel.options, function (o) {
        var fixed = !o.value || o.value === '__manual';
        var hit = !q || fixed || o.text.toLowerCase().indexOf(q) >= 0;
        o.hidden = !hit;
        o.disabled = !hit;
        if (!fixed && hit && !first) first = o.value;
      });
      if (q && first) {
        sel.value = first;
        sel.dispatchEvent(new Event('change'));
      }
    });

    /* 可搜索下拉框：输入过滤、上下键选择、回车确认 */
    function comboRootOf(el) { return el && el.closest ? el.closest('.combo') : null; }
    function closeCombos(except) {
      $$('.combo.open').forEach(function (c) { if (c !== except) c.classList.remove('open'); });
    }
    function showCombo(root, q) {
      if (!root) return;
      root.classList.add('open');
      var first = null, count = 0;
      $$('.combo-item', root).forEach(function (it) {
        var hit = !q || String(it.getAttribute('data-label') || '').toLowerCase().indexOf(q) >= 0;
        it.hidden = !hit;
        it.classList.remove('active');
        if (hit) { count++; if (!first) first = it; }
      });
      if (first) first.classList.add('active');
      var empty = $('.combo-empty', root);
      if (empty) empty.hidden = count > 0;
    }
    function chooseCombo(root, item) {
      if (!root || !item) return;
      var hidden = $('#' + root.getAttribute('data-combo'));
      var input = $('.combo-input', root);
      if (!hidden || !input) return;
      hidden.value = item.getAttribute('data-v');
      input.value = item.getAttribute('data-label');
      $$('.combo-item', root).forEach(function (x) { x.classList.toggle('active', x === item); });
      root.classList.remove('open');
      hidden.dispatchEvent(new Event('change', { bubbles: true }));
    }
    document.addEventListener('focusin', function (e) {
      var ci = e.target.closest ? e.target.closest('.combo-input') : null;
      if (!ci) return;
      var root = comboRootOf(ci);
      closeCombos(root);
      showCombo(root, '');
      setTimeout(function () { if (document.activeElement === ci) { try { ci.select(); } catch (e) { } } }, 0);
    });
    /* 日期 / 月份：Element Plus 风格面板；时间：自研时/分双列面板 */
    document.addEventListener('focusin', function (e) {
      var dr = e.target.closest ? e.target.closest('[data-picker-range]') : null;
      if (dr) { dpOpen(dr, 'daterange'); return; }
      var inp = e.target.closest ? e.target.closest('input[data-picker]') : null;
      if (!inp) return;
      var kind = inp.getAttribute('data-picker');
      if (kind === 'date' || kind === 'month') { dpOpen(inp, kind); return; }
      if (kind === 'time') { tpOpen(inp); return; }
    });
    document.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('[data-dr-clear]')) return;
      var dr = e.target.closest ? e.target.closest('[data-picker-range]') : null;
      if (dr) { dpOpen(dr, 'daterange'); return; }
      var inp = e.target.closest ? e.target.closest('input[data-picker]') : null;
      if (!inp) return;
      var k = inp.getAttribute('data-picker');
      if (k === 'date' || k === 'month') dpOpen(inp, k);
      else if (k === 'time') tpOpen(inp);
    });
    document.addEventListener('input', function (e) {
      var ci = e.target.closest ? e.target.closest('.combo-input') : null;
      if (!ci) return;
      showCombo(comboRootOf(ci), (ci.value || '').trim().toLowerCase());
    });
    document.addEventListener('keydown', function (e) {
      var ci = e.target.closest ? e.target.closest('.combo-input') : null;
      if (!ci) return;
      var root = comboRootOf(ci);
      if (!root) return;
      var items = $$('.combo-item', root).filter(function (x) { return !x.hidden; });
      if (!items.length) return;
      var idx = items.findIndex(function (x) { return x.classList.contains('active'); });
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        idx = e.key === 'ArrowDown' ? Math.min(items.length - 1, idx + 1) : Math.max(0, idx - 1);
        items.forEach(function (x) { x.classList.remove('active'); });
        items[idx].classList.add('active');
        items[idx].scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter') {
        e.preventDefault();
        chooseCombo(root, items[idx >= 0 ? idx : 0]);
      } else if (e.key === 'Escape') {
        root.classList.remove('open');
      }
    });
    document.addEventListener('focusout', function (e) {
      var ci = e.target.closest ? e.target.closest('.combo-input') : null;
      if (!ci) return;
      var root = comboRootOf(ci);
      setTimeout(function () {
        if (root.contains(document.activeElement)) return;
        var hidden = $('#' + root.getAttribute('data-combo'));
        var cur = hidden ? $$('.combo-item', root).filter(function (x) { return x.getAttribute('data-v') === hidden.value; })[0] : null;
        if (cur) ci.value = cur.getAttribute('data-label');
        root.classList.remove('open');
      }, 130);
    });

    document.addEventListener('click', function (e) {
      var item = e.target.closest ? e.target.closest('.combo-item') : null;
      if (item) {
        var cr = comboRootOf(item);
        chooseCombo(cr, item);
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      var inCombo = e.target.closest ? e.target.closest('.combo') : null;
      if (inCombo) {
        var ci = $('.combo-input', inCombo);
        if (ci && e.target !== ci) ci.focus();
        if (!inCombo.classList.contains('open')) showCombo(inCombo, '');
        e.stopPropagation();
        return;
      }
      closeCombos();

      var closer = e.target.closest('[data-close]');
      if (closer) { closeModal(); return; }

      var target = e.target.closest('[data-act]');
      if (!target) return;
      var act = target.getAttribute('data-act');
      var id = target.getAttribute('data-id');

      if (act !== 'zoom') e.stopPropagation();

      switch (act) {
        case 'go': goto(target.getAttribute('data-page')); break;
        case 'req-filter':
          ui.req.q = ''; ui.req.project = ''; ui.req.priority = ''; ui.req.source = '';
          ui.req.status = target.getAttribute('data-status') || '';
          goto('reqs');
          break;
        case 'issue-filter':
          ui.issue.status = target.getAttribute('data-status') || '';
          renderIssues();
          break;
        case 'close-drawer': closeDrawer(); break;
        case 'new-project': openProjectForm(); break;
        case 'new-req': openReqForm(); break;
        case 'new-issue': openIssueForm(); break;
        case 'new-release': openReleaseForm(); break;
        case 'rel-detail': openReleaseDrawer(id); break;
        case 'rel-replace': openReleaseReplace(id, 'replace'); break;
        case 'rel-append': openReleaseReplace(id, 'append'); break;
        case 'rel-open-path': relOpenPath(id); break;
        case 'rel-copy-path': relCopyPath(id); break;
        case 'rel-open-dup': closeModal(); openReleaseDrawer(id); break;
        case 'rel-goto-root':
          ui.settings.tab = 'data'; goto('settings');
          break;
        case 'rel-root-open': relOpenRoot(); break;
        case 'rel-root-copy': relCopy('已复制发布库路径', relRootText()); break;
        case 'rel-regen': relRegen(id); break;
        case 'rel-del': relDelete(id); break;
        case 'rel-pick-files':
          if (ReleaseFS.isNative()) relPickNativeSources('files'); else relBrowserInputFiles(false);
          break;
        case 'rel-pick-folder':
          if (ReleaseFS.isNative()) relPickNativeSources('folder'); else relBrowserInputFiles(true);
          break;
        case 'rel-item-rm':
          if (relForm) {
            relForm.items.splice(+target.getAttribute('data-i'), 1);
            relRenderItems();
          }
          break;
        case 'rel-rep-pick-files': relRepPickFiles(); break;
        case 'rel-rep-rm':
          if (relRep) {
            relRep.items = relRep.items.filter(function (x) { return x.id !== id; });
            relRepRender();
          }
          break;
        case 'rel-root-pick': relRootPick(); break;
        case 'rel-root-save': relRootSave(); break;
        case 'new-issue-for': openIssueForm(null, id); break;
        case 'open-issue': openIssueDetail(id); break;
        case 'edit-issue': closeModal(); openIssueForm(id); break;
        case 'handle-issue': closeModal(); openIssueHandleForm(id); break;
        case 'close-issue': closeModal(); openIssueCloseForm(id); break;
        case 'reopen-issue': closeModal(); openIssueReopenForm(id); break;
        case 'del-issue':
          var di = byId(D().issues || [], id);
          if (!di) break;
          confirmModal('删除问题', '将删除问题「' + esc(issueTitle(di)) + '」及其处理记录。<b>此操作不可恢复。</b>', '删除', function () {
            D().issues = D().issues.filter(function (x) { return x.id !== id; });
            Store.scheduleSave(); closeModal(); renderAll(); toast('问题已删除');
          }, true);
          break;
        case 'new-req-for': openReqForm(null, id); break;
        case 'gen-maintenance': openMaintenanceForm(id); break;
      case 'maint-special-add': maintSpecialModal(id, ''); break;
      case 'maint-special-rename': maintSpecialModal(id, target.getAttribute('data-sid')); break;
      case 'maint-special-off': maintSpecialOff(id, target.getAttribute('data-sid')); break;
      case 'maint-special-del': maintSpecialDel(id, target.getAttribute('data-sid')); break;
        case 'edit-project': openProjectForm(id); break;
        case 'edit-req': openReqForm(id); break;
        case 'open-req': openReqDrawer(id); break;
        case 'open-project': openProjectDrawer(id); break;
        case 'proj-memo': openProjectMemo(id); break;
        case 'proj-folder': openProjectFolder(id); break;
        case 'add-timeline': openTimelineForm(id); break;
        case 'edit-timeline': openTimelineForm(id, target.getAttribute('data-tid')); break;
        case 'assess': openAssessForm(id); break;
        case 'assess-mode': afSetMode(target.getAttribute('data-mode')); break;
        case 'recalc-assess':
          afRowEls().forEach(function (row) { afAutoEnd(row); });
          updateAssessSum();
          toast('已按工作量重算结束日期');
          break;
        case 'start-work': startWork(id); break;
        case 'add-assess-item': addAssessRow(); break;
        case 'del-assess-item':
          var arow = target.closest('.assess-row');
          if (arow) {
            if (document.querySelectorAll('#afItems .assess-row').length > 1) { arow.remove(); updateAssessSum(); }
            else toast('至少保留一个拆分项', 'warn');
          }
          break;
        case 'complete': openCompleteForm(id); break;
        case 'deliver': openDeliverForm(id); break;
        case 'prior': break;
        case 'zoom':
          var src = target.getAttribute('data-src');
          if (src) { $('#lightboxImg').src = src; $('#lightbox').classList.add('open'); }
          break;
        case 'pick-file':
          var boxId = target.getAttribute('data-target');
          var box = $('#' + boxId);
          var inp = box ? box.querySelector('input[type=file]') : null;
          if (inp) inp.click();
          break;
        case 'rm-img':
          var hid = target.getAttribute('data-target');
          var hbox = $('#' + hid + '_thumbs');
          if (hbox && hbox._store) {
            var i = +target.getAttribute('data-i');
            hbox._store.images.splice(i, 1);
            renderThumbs(hid, hbox._store);
          }
          break;
        case 'do-export':
          exportData(target.getAttribute('data-fmt')); break;
        case 'save-daily':
          saveDaily(target.getAttribute('data-keep') === '1'); break;
        case 'quick-hours':
          var hVal = +target.getAttribute('data-h');
          var stEl = $('#dlyStart');
          if (stEl && stEl.value) {
            var enEl = $('#dlyEnd');
            if (enEl) {
              enEl.value = Store.addWorkHours(stEl.value, hVal);
              if (enEl.onchange) enEl.onchange();
            }
          }
          break;
        case 'log-for':
          openWorklogForm({ reqId: id, date: (location.hash === '#daily' ? ui.daily.date : '') }); break;
        case 'edit-worklog':
          openWorklogForm({ logId: id }); break;
        case 'del-worklog':
          deleteWorklog(id); break;
        case 'open-data-dir':
          fetch('/api/open-folder', { method: 'POST' })
            .then(function () { toast('已在资源管理器中打开数据目录'); })
            .catch(function () { toast('打开目录失败', 'warn'); });
          break;
        case 'dismiss-fs-hint':
          try { localStorage.setItem('pm_fs_hint_done', '1'); } catch (e) { }
          renderFsHint(); break;
        case 'settings-tab':
          ui.settings.tab = target.getAttribute('data-tab') || 'basic';
          try { localStorage.setItem('pm_set_tab', ui.settings.tab); } catch (e) { }
          renderSettings();
          break;
        case 'add-year':
          var yearInput = $('#yearNew');
          var newYear = yearInput ? parseInt(yearInput.value, 10) : NaN;
          if (!(newYear >= 2000 && newYear <= 2100)) { toast('请输入 2000–2100 之间的年份', 'warn'); break; }
          var yearList = managedYears();
          if (yearList.indexOf(newYear) >= 0) { toast(newYear + ' 年已在年份列表中', 'warn'); break; }
          applyManagedYears(yearList.concat(newYear));
          Store.scheduleSave(); renderSettings();
          toast('已添加 ' + newYear + ' 年');
          break;
        case 'del-year':
          var delYear = +target.getAttribute('data-year');
          if (managedYears().length <= 1) { toast('至少保留一个年份', 'warn'); break; }
          applyManagedYears(managedYears().filter(function (y) { return y !== delYear; }));
          Store.scheduleSave(); renderSettings();
          toast('已从年份列表移除 ' + delYear + ' 年');
          break;
        case 'reset-years':
          var resetList = [];
          for (var ry = 2025; ry <= 2030; ry++) resetList.push(ry);
          applyManagedYears(resetList);
          Store.scheduleSave(); renderSettings();
          toast('年份列表已恢复为 2025–2030');
          break;
        case 'backup-save':
          saveBackupForm().then(function () {
            renderSettings();
            toast('备份配置已保存');
          }).catch(function (e) { toast((e && e.message) || '保存失败', 'warn'); });
          break;
        case 'backup-auth':
          saveBackupForm().then(function () {
            return bkApi('POST', '/api/backup/auth');
          }).then(function (j) {
            if (!j || !j.url) throw new Error('未获取到授权地址');
            window.open(j.url);
            toast('已打开百度网盘授权页，请在浏览器中完成授权');
          }).catch(function (e) { toast((e && e.message) || '无法开始授权', 'warn'); });
          break;
        case 'backup-run':
          if (backupBusy) break;
          backupBusy = true;
          renderSettings();
          bkApi('POST', '/api/backup/run').then(function (j) {
            backupBusy = false;
            return loadBackupInfo().then(function () {
              renderSettings();
              if (j.ok) toast(j.skipped ? '数据没有变化，已跳过上传' : '云备份完成：' + fmtBytes(j.size || 0));
              else toast(j.error || '备份失败', 'warn');
            });
          }).catch(function (e) {
            backupBusy = false;
            loadBackupInfo().then(function () { renderSettings(); });
            toast((e && e.message) || '备份失败', 'warn');
          });
          break;
        case 'backup-test':
          bkApi('POST', '/api/backup/test').then(function (j) {
            toast('连接成功：' + (j.user || '已授权') + ' · 剩余空间 ' + fmtBytes(j.free || 0));
            loadBackupInfo().then(function () { renderSettings(); });
          }).catch(function (e) {
            toast((e && e.message) || '连接测试失败', 'warn');
            loadBackupInfo().then(function () { renderSettings(); });
          });
          break;
        case 'backup-refresh':
          loadBackupInfo().then(function () { renderSettings(); toast('已刷新备份状态'); });
          break;
        case 'backup-open-config':
          bkApi('POST', '/api/backup/open-config').then(function () {
            toast('已打开备份配置文件夹');
          }).catch(function (e) { toast((e && e.message) || '打开失败', 'warn'); });
          break;
        case 'cal-shift':
          var cd = +target.getAttribute('data-d') || 0;
          if (ui.calendar.view === 'month') {
            var ym2 = /^(\d{4})-(\d{2})$/.exec(ui.calendar.month) || [];
            var dt2 = new Date((+ym2[1] || new Date().getFullYear()), ((+ym2[2] || 1) - 1) + cd, 1);
            ui.calendar.month = dt2.getFullYear() + '-' + pad(dt2.getMonth() + 1);
          } else {
            ui.calendar.week = Store.addDays(weekStartOf(ui.calendar.week), cd * 7);
          }
          renderCalendar();
          break;
        case 'cal-today':
          var nd2 = new Date();
          ui.calendar.month = nd2.getFullYear() + '-' + pad(nd2.getMonth() + 1);
          ui.calendar.week = today();
          renderCalendar();
          break;
        case 'copy-day':
          copyText(dayReportText(target.getAttribute('data-date')));
          break;
        case 'copy-week':
          copyText(weekReportText(weekStartOf(ui.calendar.week)));
          break;
        case 'cal-year':
          ui.settings.year = shiftManagedYear(+ui.settings.year || managedYears()[0], +target.getAttribute('data-d') || 0);
          pendingCal = null;
          renderSettings();
          break;
        case 'save-worktime':
          var amS = $('#wtAmStart').value, amE = $('#wtAmEnd').value, pmS = $('#wtPmStart').value, pmE = $('#wtPmEnd').value;
          if (!amS || !amE || !pmS || !pmE) { toast('请填写完整的工作时间', 'warn'); break; }
          if (!(Store.timeToMin(amS) < Store.timeToMin(amE) && Store.timeToMin(amE) <= Store.timeToMin(pmS) && Store.timeToMin(pmS) < Store.timeToMin(pmE))) {
            toast('时间顺序应为：上午上班 < 上午下班 ≤ 下午上班 < 下午下班', 'warn'); break;
          }
          D().settings.workTime = { amStart: amS, amEnd: amE, pmStart: pmS, pmEnd: pmE };
          Store.scheduleSave(); renderSettings();
          toast('工作时间已保存，每天合计 ' + Store.workTimeTotal() + ' 小时');
          break;
        case 'parse-holidays':
          var txt = $('#calText') ? $('#calText').value : '';
          if (!txt.trim()) { toast('请先粘贴节假日安排文字', 'warn'); break; }
          pendingCal = parseHolidayText(txt, +ui.settings.year);
          pendingCal.year = +ui.settings.year;
          renderCalPreview();
          if (!pendingCal.holidays.length) toast('没有识别到放假区间，请检查格式', 'warn');
          else toast('已识别 ' + pendingCal.holidays.length + ' 天休息、' + pendingCal.workdays.length + ' 天调休上班');
          break;
        case 'import-holidays':
          if (!pendingCal || !pendingCal.holidays.length) { toast('请先点「识别」并确认结果', 'warn'); break; }
          (function () {
            var pc = pendingCal;
            confirmModal('导入 ' + pc.year + ' 年节假日', '将写入休息日 ' + pc.holidays.length + ' 天、调休上班 ' + pc.workdays.length + ' 天，并覆盖该年原有配置。确认导入？', '导入', function () {
              var cal = D().settings.calendar;
              cal.holidays = (cal.holidays || []).filter(function (x) { return String(x.date).slice(0, 4) !== String(pc.year); }).concat(pc.holidays);
              cal.workdays = (cal.workdays || []).filter(function (x) { return String(x.date).slice(0, 4) !== String(pc.year); }).concat(pc.workdays);
              pendingCal = null;
              Store.scheduleSave(); renderAll();
              toast('已导入 ' + pc.year + ' 年节假日安排');
            });
          })();
          break;
        case 'clear-cal-year':
          (function () {
            var y = String(ui.settings.year);
            confirmModal('清空 ' + y + ' 年配置', '将删除该年全部休息日与调休上班记录，周六日仍按默认规则识别。', '清空', function () {
              var cal = D().settings.calendar;
              cal.holidays = (cal.holidays || []).filter(function (x) { return String(x.date).slice(0, 4) !== y; });
              cal.workdays = (cal.workdays || []).filter(function (x) { return String(x.date).slice(0, 4) !== y; });
              pendingCal = null;
              Store.scheduleSave(); renderAll(); toast('已清空该年配置');
            }, true);
          })();
          break;
        case 'add-cal':
          var cdate = $('#calDate').value, cname = $('#calName').value.trim(), ckind = $('#calKind').value;
          if (!cdate) { toast('请选择日期', 'warn'); break; }
          var cal0 = D().settings.calendar;
          var dupH = (cal0.holidays || []).filter(function (x) { return x.date === cdate; })[0];
          var dupW = (cal0.workdays || []).filter(function (x) { return x.date === cdate; })[0];
          if (ckind === 'holiday' && dupH) { toast('该日期已在休息日中', 'warn'); break; }
          if (ckind === 'workday' && dupW) { toast('该日期已在调休上班中', 'warn'); break; }
          if (ckind === 'holiday' && dupW) cal0.workdays = cal0.workdays.filter(function (x) { return x.date !== cdate; });
          if (ckind === 'workday' && dupH) cal0.holidays = cal0.holidays.filter(function (x) { return x.date !== cdate; });
          if (ckind === 'holiday') cal0.holidays.push({ date: cdate, name: cname || '休息日' });
          else cal0.workdays.push({ date: cdate, name: cname || '调休上班' });
          Store.scheduleSave(); renderAll();
          toast('已添加 ' + cdate + '（' + weekName(cdate) + '）');
          break;
        case 'del-cal':
          (function () {
            var kind = target.getAttribute('data-kind'), date = target.getAttribute('data-date');
            var cal1 = D().settings.calendar;
            if (kind === 'holiday') cal1.holidays = (cal1.holidays || []).filter(function (x) { return x.date !== date; });
            else cal1.workdays = (cal1.workdays || []).filter(function (x) { return x.date !== date; });
            Store.scheduleSave(); renderSettings();
            toast('已移除 ' + date);
          })();
          break;
        case 'save-defaults':
          var dr = $('#setReporter'), doo = $('#setOwner');
          if (dr && !dr.value.trim()) { toast('请填写默认填报人', 'warn'); break; }
          D().settings.defaultReporter = dr ? dr.value.trim() : '';
          D().settings.defaultOwner = doo ? doo.value.trim() : '';
          Store.scheduleSave(); renderAll();
          toast('默认人员已保存');
          break;
        case 'add-person':
          var nd = $('#newDept').value.trim(), nn = $('#newName').value.trim();
          if (!nn) { toast('请填写姓名', 'warn'); break; }
          if (peopleOf().some(function (p) { return p.name === nn && (p.dept || '') === nd; })) {
            toast('该人员已存在', 'warn'); break;
          }
          addPerson(nd, nn);
          renderAll(); toast('已添加 ' + (nd ? nd + ' ' : '') + nn);
          break;
        case 'del-person':
          var pDel = personById(id);
          if (!pDel) break;
          confirmModal('删除人员', '将从提出人名单中移除「' + esc((pDel.dept || '') + ' ' + pDel.name) + '」，已登记的需求不受影响。', '删除', function () {
            D().people = D().people.filter(function (x) { return x.id !== id; });
            Store.scheduleSave(); renderAll(); toast('人员已删除');
          }, true);
          break;
        case 'save-hours-per-day':
          var hp = parseFloat($('#hpdInput').value);
          if (!hp || hp <= 0 || hp > 24) { toast('请填写 1~24 之间的标准工时', 'warn'); break; }
          D().settings.hoursPerDay = hp;
          Store.scheduleSave(); renderAll(); toast('已更新折算标准：' + hp + ' 小时 / 人天');
          break;
        case 'backup-json': backupJson(); break;
        case 'import-json': importJson(); break;
        case 'save-now':
          Store.flushNow().then(function () { renderSyncChip(); toast('已保存到 data.json'); });
          break;
        case 'connect-dir':
          Store.connectDir().then(function (loaded) {
            renderAll(); renderSyncChip();
            toast(loaded ? '已连接目录，并从 data.json 载入数据' : '已连接目录，数据已写入 data.json');
          }).catch(function (err) { toast(err.message || '连接失败', 'warn'); });
          break;
        case 'reconnect-dir':
          Store.reconnect().then(function () { renderAll(); toast('授权成功，已恢复自动保存'); })
            .catch(function (err) { toast(err.message || '授权失败', 'warn'); });
          break;
        case 'disconnect-dir':
          confirmModal('断开数据目录', '断开后将不再自动写入 data.json，数据仅保存在浏览器本地。确定断开？', '确定断开', function () {
            Store.disconnect().then(function () { renderAll(); toast('已断开目录'); });
          }, true);
          break;
        case 'del-req':
          var rr = byId(D().requirements, id);
          if (!rr) break;
          confirmModal('删除需求', '将删除需求「' + esc(rr.name) + '」及其全部时间轴、日报、凭证记录，且不可恢复。', '删除', function () {
            D().requirements = D().requirements.filter(function (x) { return x.id !== id; });
            D().worklogs = (D().worklogs || []).filter(function (w) { return w.reqId !== id; });
            Store.scheduleSave(); closeDrawer(); renderAll(); toast('需求已删除');
          }, true);
          break;
        case 'del-project':
          var pp = byId(D().projects, id);
          if (!pp) break;
          var cnt = D().requirements.filter(function (x) { return x.projectId === id; }).length;
          var icnt = (D().issues || []).filter(function (x) { return x.projectId === id; }).length;
          confirmModal('删除项目', '将删除项目「' + esc(pp.name) + '」' +
            (cnt ? '，该项目下 ' + cnt + ' 条需求会变为未关联项目' : '') +
            (icnt ? '，' + icnt + ' 个问题会变为未关联项目' : '') + '。', '删除', function () {
            D().projects = D().projects.filter(function (x) { return x.id !== id; });
            D().requirements.forEach(function (x) { if (x.projectId === id) x.projectId = ''; });
            (D().issues || []).forEach(function (x) { if (x.projectId === id) x.projectId = ''; });
            Store.scheduleSave(); closeDrawer(); renderAll(); toast('项目已删除');
          }, true);
          break;
        case 'clear-data':
          confirmModal('清空全部数据', '将删除所有项目、需求、项目问题、日报工时、个人笔记与日志记录，建议先导出备份。<b>此操作不可恢复。</b>', '确认清空', function () {
            Store.data.projects = [];
            Store.data.requirements = [];
            Store.data.issues = [];
            Store.data.releases = [];
            Store.data.worklogs = [];
            Store.data.noteFolders = [];
            Store.data.notes = [];
            Store.data.updatedAt = Store.nowISO();
            Store.scheduleSave(); Store.flushNow(); closeDrawer(); renderAll(); toast('数据已清空');
          }, true);
          break;
      }
    });
  }

  /* ---------------- 启动 ---------------- */
  /* 供 weekly.js 等独立模块使用的桥接 */
  window.PM = {
    D: D,
    ui: function () { return ui; },
    projectOf: projectOf,
    planLoadInRange: planLoadInRange,
    hoursPerDay: hoursPerDay,
    weekStartOf: weekStartOf,
    todayISO: today,
    defaultReporter: defaultReporter,
    isMaint: isMaintenanceReq,
    toast: toast,
    confirmModal: confirmModal,
    icon: icon,
    esc: esc,
    rerenderExport: function () { renderExport(); }
  };

  /* 常用工具模块桥接 */
  window.WLUI = {
    icon: icon,
    esc: esc,
    toast: toast,
    showModal: showModal,
    closeModal: closeModal,
    $: $,
    $$: $$,
    data: function () { return Store.S.data; },
    save: function () { try { Store.scheduleSave(); } catch (e) { } },
    uid: function (p) { return (Store.uid ? Store.uid(p) : p + Date.now().toString(36)); },
    confirm: function (msg, okText) {
      return new Promise(function (resolve) {
        var wrap = showModal({
          title: '请确认',
          sub: esc(msg),
          body: '<div class="hint" style="padding:2px 0 6px">' + esc(msg) + '</div>',
          foot: '<button class="btn" data-close="1">取消</button><button class="btn danger" id="wlConfirmOk">' + esc(okText || '确定') + '</button>'
        });
        var ok = wrap.querySelector('#wlConfirmOk');
        if (ok) ok.onclick = function () { closeModal(); resolve(true); };
        var cancel = wrap.querySelector('[data-close="1"]');
        if (cancel) cancel.addEventListener('click', function () { resolve(false); });
      });
    }
  };

  function boot() {
    $$('.nav-ico').forEach(function (el) {
      var n = el.getAttribute('data-ico');
      el.innerHTML = icon(n, 18);
    });
    Store.loadLocal();
    try { ui.daily.person = localStorage.getItem('pm_daily_person') || defaultReporter() || ''; } catch (e) { ui.daily.person = defaultReporter() || ''; }
    try { var st = localStorage.getItem('pm_set_tab'); if (st) ui.settings.tab = st; } catch (e) { }
    bindGlobal();
    Store.onChange(function () { renderSyncChip(); });
    var initial = (location.hash || '').replace('#', '');
    goto(PAGES[initial] ? initial : 'home');
    renderSyncChip();
    window.addEventListener('hashchange', function () {
      var p = (location.hash || '').replace('#', '');
      if (PAGES[p] && p !== ui.page) goto(p);
    });
    window.addEventListener('beforeunload', function () {
      try { if (window.WeeklyStore) window.WeeklyStore.flush(); } catch (e) { }
    });
    Store.initFS().then(function () {
      return window.WeeklyStore ? window.WeeklyStore.load() : null;
    }).then(function () {
      renderAll();
      refreshRelInfo();
      if (!Store.data.projects.length && !Store.data.people.length && !Store.data.noteFolders.length && !Store.data.notes.length) {
        setTimeout(function () { toast('欢迎使用：先到「设置 → 人员名单」添加成员，再新建项目'); }, 700);
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    setTimeout(boot, 0);
  }
})();

