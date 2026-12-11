/* ============================================================
 * WorkLedger · 工作周报（部门例会周报表）
 * 生成 → 在线编辑 → 自动保存 → 导出 Excel（版式对齐部门模板）
 * 数据独立存 weekly.json，随 data 目录一起进网盘备份
 * ============================================================ */
(function () {
  'use strict';

  var LS_KEY = 'projectmanage_weekly_v1';
  var W = { data: { version: 1, reports: [] }, loaded: false, timer: null, loading: null };

  function PM() { return window.PM || {}; }
  function D() { return (PM().D ? PM().D() : { projects: [], requirements: [], worklogs: [] }); }
  /* 维护性内容：年度维护需求，或名称含「维护 / 运维」的项目与需求 */
  function isMaintReq(r) {
    if (!r) return false;
    try { if (PM().isMaint && PM().isMaint(r)) return true; } catch (e) { }
    return /维护|运维/.test(String(r.name || ''));
  }
  function isMaintProject(p) {
    return !!p && /维护|运维/.test(String(p.name || ''));
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pad(n) { return String(n).padStart(2, '0'); }
  function ymd(iso) { return String(iso || '').slice(0, 10).replace(/-/g, ''); }
  function hhmm(iso) {
    if (!iso) return '—';
    var d = new Date(iso);
    if (isNaN(d)) return String(iso).slice(0, 16).replace('T', ' ');
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function uid() { return 'wr' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  /* ---------------- 存储 ---------------- */
  function emptyData() { return { version: 1, reports: [], skipped: [] }; }
  function normRow(row, fields) {
    var o = {};
    Object.keys(fields).forEach(function (k) { o[k] = String((row && row[k]) == null ? '' : row[k]); });
    o.key = (row && row.key) || (o.content || '') || uid();
    return o;
  }
  var SUM_FIELDS = { content: 1, owner: 1, plan: 1, criteria: 1, stage: 1, detail: 1, remark: 1 };
  var PLN_FIELDS = { content: 1, owner: 1, plan: 1, criteria: 1, stage: 1, planEnd: 1, remark: 1 };
  function normalize(raw) {
    var out = emptyData();
    if (!raw || !Array.isArray(raw.reports)) return out;
    out.skipped = Array.isArray(raw.skipped) ? raw.skipped.map(function (x) { return String(x).slice(0, 10); }) : [];
    out.reports = raw.reports.filter(function (r) { return r && r.weekStart; }).map(function (r) {
      return {
        id: r.id || uid(),
        weekStart: String(r.weekStart).slice(0, 10),
        weekEnd: String(r.weekEnd || '').slice(0, 10),
        owner: String(r.owner || ''),
        dept: String(r.dept || '系统开发部门'),
        final: !!r.final,
        genVer: +r.genVer || 0,
        generatedAt: r.generatedAt || '',
        updatedAt: r.updatedAt || '',
        edited: r.edited && typeof r.edited === 'object' ? r.edited : {},
        summary: Array.isArray(r.summary) ? r.summary.map(function (x) { return normRow(x, SUM_FIELDS); }) : [],
        plan: Array.isArray(r.plan) ? r.plan.map(function (x) { return normRow(x, PLN_FIELDS); }) : []
      };
    });
    return out;
  }

  function load() {
    if (W.loading) return W.loading;
    W.loading = (async function () {
      var raw = null, fromFile = false;
      var S = (window.Store && window.Store.S) || {};
      if (S.native) {
        try {
          var r = await fetch('/api/weekly', { cache: 'no-store' });
          var t = await r.text();
          if (t && t.trim() && t.trim() !== 'null') { raw = JSON.parse(t); fromFile = true; }
        } catch (e) { console.warn('读取 weekly.json 失败', e); }
      } else if (S.dirHandle) {
        try {
          var fh = await S.dirHandle.getFileHandle('weekly.json');
          var f = await fh.getFile();
          var txt = await f.text();
          if (txt && txt.trim()) { raw = JSON.parse(txt); fromFile = true; }
        } catch (e) { /* 无文件 */ }
      }
      if (!raw) {
        try { var ls = localStorage.getItem(LS_KEY); if (ls) raw = JSON.parse(ls); } catch (e) { }
      }
      W.data = normalize(raw || emptyData());
      W.loaded = true;
      W.loading = null;
      /* 本地缓存里有周报、但数据目录还没有 weekly.json（首次升级/换机恢复）：补写到文件，保证随备份同步 */
      if (!fromFile && (S.native || S.dirHandle) && W.data.reports.length) {
        saveNow();
      }
      return W.data;
    })();
    return W.loading;
  }

  function persistLocal() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(W.data)); } catch (e) { }
  }
  async function saveNow() {
    persistLocal();
    var S = (window.Store && window.Store.S) || {};
    if (S.native) {
      try {
        var r = await fetch('/api/weekly', {
          method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(W.data)
        });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        W.err = '';
      } catch (e) { W.err = (e && e.message) || '保存失败'; }
      updateState();
      return;
    }
    if (S.dirHandle) {
      try {
        var fh = await S.dirHandle.getFileHandle('weekly.json', { create: true });
        var w = await fh.createWritable();
        await w.write(new Blob([JSON.stringify(W.data, null, 2)], { type: 'application/json' }));
        await w.close();
        W.err = '';
      } catch (e) { W.err = (e && e.message) || '保存失败'; }
    }
    updateState();
  }
  function updateState() {
    var st = document.querySelector('#wkState');
    if (!st) return;
    var e = PM().ui ? PM().ui().exp : {};
    var rep = reportOf(e.wkWeek || '');
    if (!rep) { st.textContent = '未生成'; return; }
    st.textContent = (W.err ? '保存异常：' + W.err : '已自动保存') + ' · 更新于 ' + hhmm(rep.updatedAt);
  }
  function save() {
    persistLocal();
    if (W.timer) clearTimeout(W.timer);
    W.timer = setTimeout(function () { W.timer = null; saveNow(); }, 400);
  }
  function flush() {
    if (W.timer) { clearTimeout(W.timer); W.timer = null; }
    return saveNow();
  }

  function reportOf(weekStart) {
    return W.data.reports.filter(function (r) { return r.weekStart === weekStart; })[0] || null;
  }
  function upsert(rep) {
    var arr = W.data.reports;
    var i = -1;
    arr.forEach(function (r, k) { if (r.weekStart === rep.weekStart) i = k; });
    if (i >= 0) arr[i] = rep; else arr.push(rep);
    arr.sort(function (a, b) { return a.weekStart < b.weekStart ? 1 : -1; });
  }
  function removeReport(id) {
    var hit = W.data.reports.filter(function (r) { return r.id === id; })[0];
    if (hit) {
      W.data.skipped = (W.data.skipped || []).filter(function (x) { return x !== hit.weekStart; });
      W.data.skipped.push(hit.weekStart);
    }
    W.data.reports = W.data.reports.filter(function (r) { return r.id !== id; });
    save();
  }

  /* 进入页面时自动生成（用户删过的那期不再自动复活） */
  var GEN_VER = 4;   /* 生成口径版本：口径变了就给本周已保存的周报重算一次 */
  function ensure(week) {
    if (!week) return null;
    var hit = reportOf(week);
    if (hit) {
      if (+hit.genVer !== GEN_VER && week === weeklyDefaultWeek()) {
        var fresh = buildReport(week, { owner: hit.owner || PM().defaultReporter(), dept: hit.dept || '系统开发部门' });
        var next = regenerate(hit, fresh);
        upsert(next);
        save();
        return next;
      }
      return hit;
    }
    if ((W.data.skipped || []).indexOf(week) >= 0) return null;
    var rep = buildReport(week, { owner: PM().defaultReporter(), dept: '系统开发部门' });
    if (!rep.summary.length && !rep.plan.length) return null;
    upsert(rep);
    save();
    return rep;
  }

  /* ---------------- 口径：阶段与完成度 ---------------- */
  var STAGE_ORDER = ['设计', '编码', '测试', '部署', '支持'];
  function stageOf(name) {
    var s = String(name || '');
    if (/设计|方案|评估|调研|需求分析|架构/.test(s)) return '设计';
    if (/编码|开发|实现|改造|编写|研发/.test(s)) return '编码';
    if (/测试|验证|联调|验收|压测/.test(s)) return '测试';
    if (/部署|上线|发布|升级|安装|投产|灰度/.test(s)) return '部署';
    if (/支持|维护|运维|答疑|处理|售后|巡检/.test(s)) return '支持';
    return '实施';
  }
  function reqStageMap(r) {
    var map = {}, total = 0;
    ((r.estimate && r.estimate.items) || []).forEach(function (it) {
      var s = stageOf(it.name);
      var w = +it.workload || 0;
      map[s] = (map[s] || 0) + w;
      total += w;
    });
    if (!total && r.estimate && +r.estimate.workload > 0) {
      map['实施'] = +r.estimate.workload;
      total = map['实施'];
    }
    return { map: map, total: total };
  }
  function stageSeq(map) {
    var arr = [];
    STAGE_ORDER.forEach(function (s) { if ((map[s] || 0) > 0) arr.push(s); });
    Object.keys(map).forEach(function (s) { if (arr.indexOf(s) < 0 && map[s] > 0) arr.push(s); });
    return arr;
  }
  /* 顺序推进：累计人天依次填满各阶段，得到每阶段完成百分比 */
  function stagePcts(cumManDays) {
    return function (map, seq) {
      var out = {}, remain = cumManDays;
      seq.forEach(function (s) {
        var need = map[s] || 0;
        if (need <= 0) { out[s] = 0; return; }
        var used = Math.min(Math.max(remain, 0), need);
        out[s] = used / need * 100;
        remain -= used;
      });
      return out;
    };
  }
  function roundPct(p) {
    if (!isFinite(p) || p <= 0) return 0;
    if (p >= 95) return 100;
    return Math.max(5, Math.min(100, Math.round(p / 5) * 5));
  }
  function logsOf(reqId, a, b) {
    return (D().worklogs || []).filter(function (w) {
      return w.reqId === reqId && w.date && (!a || w.date >= a) && (!b || w.date <= b);
    }).sort(function (x, y) {
      if (x.date !== y.date) return x.date < y.date ? -1 : 1;
      return (x.startTime || '') < (y.startTime || '') ? -1 : 1;
    });
  }
  function hoursOf(reqId, upto) {
    return (D().worklogs || []).filter(function (w) {
      return w.reqId === reqId && w.date && (!upto || w.date <= upto);
    }).reduce(function (s, w) { return s + (+w.hours || 0); }, 0);
  }
  function shortDate(iso) { return iso ? String(iso).slice(5).replace('-', '.') : ''; }
  /* 措施 / 计划分解列的事项文字：
   * 拆分了细项 → 「需求名 细项名」；没拆分（只有"整体实施"这类笼统名）→ 只写需求名 */
  var GENERIC_ITEM = /^(整体实施|整体|实施|整体开发|整体推进|整体实施阶段)$/;
  function itemLabel(it, r) {
    var nm = String((it && it.name) || '').trim();
    var rn = String((r && r.name) || '').trim();
    if (!nm || GENERIC_ITEM.test(nm)) return rn || nm || '实施';
    if (rn && rn !== nm) return rn + ' ' + nm;
    return nm;
  }
  function cleanText(t) {
    return String(t || '').replace(/\r/g, '').replace(/\s+$/g, '').replace(/[。；;]+$/, '').trim();
  }

  /* ---------------- 生成周报 ---------------- */
  function buildReport(weekStart, opts) {
    opts = opts || {};
    var add = window.Store.addDays;
    var a = weekStart, b = add(weekStart, 4);
    var c = add(weekStart, 7), d = add(weekStart, 11);
    var hpd = PM().hoursPerDay ? PM().hoursPerDay() : 8;
    var owner = String(opts.owner || PM().defaultReporter() || '').trim();
    var dept = String(opts.dept || '系统开发部门').trim();

    /* 项目分组 */
    var groups = {}, order = [];
    function groupOf(r) {
      var p = PM().projectOf ? PM().projectOf(r) : null;
      var key = p ? p.id : '__none';
      if (!groups[key]) { groups[key] = { p: p, reqs: [] }; order.push(key); }
      return groups[key];
    }
    D().requirements.forEach(function (r) {
      var wk = 0;
      ((r.estimate && r.estimate.items) || []).forEach(function (it) {
        if (PM().planLoadInRange(it, a, b).days) wk += PM().planLoadInRange(it, a, b).load;
      });
      var logs = logsOf(r.id, a, b);
      /* 维护性内容没有实际工时就不体现（排班里有也不算） */
      if (isMaintReq(r) && !logs.length) return;
      if (!wk && !logs.length) return;
      var g = groupOf(r);
      g.reqs.push({ r: r, wk: wk, logs: logs });
    });
    /* 维护性项目本周没有任何实际工时 → 整项目不体现 */
    order.slice().forEach(function (key) {
      var g = groups[key];
      if (!isMaintProject(g.p)) return;
      var anyLog = g.reqs.some(function (it) { return it.logs.length; });
      if (anyLog) return;
      delete groups[key];
      order.splice(order.indexOf(key), 1);
    });
    order.sort(function (x, y) {
      var gx = groups[x], gy = groups[y];
      var cx = gx.p ? (gx.p.code || '') : 'zzzz', cy = gy.p ? (gy.p.code || '') : 'zzzz';
      return cx.localeCompare(cy);
    });

    /* 周五（本周最后工作日）按计划补齐 */
    var lastWd = b;
    var guard = 0;
    while (lastWd >= a && guard++ < 8 && !(window.Store.isWorkday(lastWd))) lastWd = add(lastWd, -1);
    var today = PM().todayISO ? PM().todayISO() : '';
    var canFill = lastWd >= a && (!today || lastWd <= today);

    var summary = [], plan = [];
    order.forEach(function (key) {
      var g = groups[key];
      var p = g.p;
      var pname = p ? p.name : '未关联项目';
      var detailLines = [], criteriaParts = [], stageParts = [];
      var planParts = [];
      var planNo = 0;

      g.reqs.forEach(function (item, ri) {
        var r = item.r, st = reqStageMap(r), seq = stageSeq(st.map);
        var cum = hoursOf(r.id, b) / hpd;
        var done = (r.status === 'completed' || r.status === 'delivered');
        var pcts = done ? null : stagePcts(cum)(st.map, seq);
        var shown = seq.filter(function (s) { return done || (pcts[s] || 0) > 0; });
        if (!shown.length) shown = seq.slice(0, 1);
        if (shown.length) {
          criteriaParts.push((ri + 1) + '.' + shown.map(function (s) {
            return '完成' + s + (done ? 100 : roundPct(pcts[s])) + '%';
          }).join('、') + '。');
          stageParts.push((ri + 1) + '、' + shown.map(function (s) { return s + '阶段'; }).join('、') + '。');
        }
        /* 措施 / 计划分解：本周排班事项 */
        var wItems = ((r.estimate && r.estimate.items) || []).filter(function (it) {
          return PM().planLoadInRange(it, a, b).days > 0;
        });
        wItems.forEach(function (it, ii) {
          var x = PM().planLoadInRange(it, a, b);
          planParts.push((++planNo) + '.' + itemLabel(it, r) +
            (it.startDate && it.endDate ? '（' + shortDate(it.startDate) + '~' + shortDate(it.endDate) + '，本周' + (Math.round(x.load * 10) / 10) + '人天）' : ''));
        });
        /* 年度维护：没有评估与排班，措施列按本周实际填报的专项罗列「需求名 专项名」 */
        if (isMaintReq(r)) {
          var spLabels = [];
          item.logs.forEach(function (w) {
            var nm = String(w.specialName || '').trim();
            var label = String(r.name || '').trim() + (nm ? ' ' + nm : '');
            if (label && spLabels.indexOf(label) < 0) spLabels.push(label);
          });
          spLabels.forEach(function (label) { planParts.push((++planNo) + '.' + label); });
        }
        /* 明细：本周日报内容 */
        item.logs.forEach(function (w) {
          var txt = cleanText(w.content);
          if (!txt) return;
          if (detailLines.indexOf(txt) >= 0) return;
          detailLines.push(txt);
        });
      });

      /* 只有年度维护的项目行：不写完成度与阶段百分比 */
      var onlyMaint = g.reqs.length > 0 && g.reqs.every(function (it) { return isMaintReq(it.r); });
      if (onlyMaint) {
        criteriaParts = ['—（维护不写完成度）'];
        stageParts = ['维护阶段。'];
      }

      /* 周五无日报 → 按计划补一条 */
      if (canFill) {
        var hasFridayLog = g.reqs.some(function (item) {
          return item.logs.some(function (w) { return w.date === lastWd; });
        });
        if (!hasFridayLog) {
          g.reqs.forEach(function (item) {
            ((item.r.estimate && item.r.estimate.items) || []).forEach(function (it) {
              if (PM().planLoadInRange(it, lastWd, lastWd).days > 0) {
                detailLines.push('（按计划）' + itemLabel(it, item.r));
              }
            });
          });
        }
      }

      var detail = pname + (detailLines.length
        ? '\n' + detailLines.map(function (t, i) { return '  ' + (i + 1) + '）' + String(t).replace(/[。\s]+$/, '') + '。'; }).join('\n')
        : '');

      summary.push({
        key: pname,
        content: pname,
        owner: owner,
        plan: planParts.length ? (ymd(a) + '-' + ymd(b) + '\n' + planParts.join('\n')) : (ymd(a) + '-' + ymd(b)),
        criteria: criteriaParts.join(''),
        stage: stageParts.join(''),
        detail: detail,
        remark: ''
      });
    });

    /* 下周计划 */
    var planGroups = {}, planOrder = [];
    D().requirements.forEach(function (r) {
      var nItems = ((r.estimate && r.estimate.items) || []).filter(function (it) {
        return PM().planLoadInRange(it, c, d).days > 0;
      });
      if (!nItems.length) return;
      /* 维护性内容本周没有实际工时，下周计划里也不体现 */
      if (isMaintReq(r) && !logsOf(r.id, a, b).length) return;
      var p = PM().projectOf ? PM().projectOf(r) : null;
      var key = p ? p.id : '__none';
      if (!planGroups[key]) { planGroups[key] = { p: p, reqs: [] }; planOrder.push(key); }
      planGroups[key].reqs.push({ r: r, items: nItems });
    });
    planOrder.slice().forEach(function (key) {
      var g = planGroups[key];
      if (!isMaintProject(g.p)) return;
      var anyLog = g.reqs.some(function (it) { return logsOf(it.r.id, a, b).length; });
      if (anyLog) return;
      delete planGroups[key];
      planOrder.splice(planOrder.indexOf(key), 1);
    });
    planOrder.sort(function (x, y) {
      var gx = planGroups[x], gy = planGroups[y];
      return (gx.p ? gx.p.code || '' : 'zzzz').localeCompare(gy.p ? gy.p.code || '' : 'zzzz');
    });
    planOrder.forEach(function (key) {
      var g = planGroups[key], p = g.p;
      var pname = p ? p.name : '未关联项目';
      var crit = [], stg = [], parts = [], ends = [];
      var partNo = 0;
      g.reqs.forEach(function (item, ri) {
        var r = item.r, st = reqStageMap(r), seq = stageSeq(st.map);
        var plannedManDays = 0;
        item.items.forEach(function (it) { plannedManDays += PM().planLoadInRange(it, c, d).load; });
        var cum = hoursOf(r.id, d) / hpd + plannedManDays;
        var pcts = stagePcts(cum)(st.map, seq);
        var rStages = [];
        item.items.forEach(function (it) { var s = stageOf(it.name); if (rStages.indexOf(s) < 0) rStages.push(s); });
        rStages.sort(function (x, y) { return seq.indexOf(x) - seq.indexOf(y); });
        crit.push((ri + 1) + '.' + rStages.map(function (s) {
          return '预计完成' + s + roundPct(pcts[s] || 0) + '%';
        }).join('、') + '。');
        stg.push((ri + 1) + '、' + rStages.map(function (s) { return s + '阶段'; }).join('、') + '。');
        item.items.forEach(function (it, ii) {
          var x = PM().planLoadInRange(it, c, d);
          parts.push((++partNo) + '.' + itemLabel(it, r) +
            (it.startDate && it.endDate ? '（' + shortDate(it.startDate) + '~' + shortDate(it.endDate) + '，下周' + (Math.round(x.load * 10) / 10) + '人天）' : ''));
          if (it.endDate) ends.push(it.endDate);
        });
        if (r.estimate && r.estimate.endDate) ends.push(r.estimate.endDate);
      });
      ends.sort();
      /* 计划结束时间：取该计划范围内最晚的完成日，超出下周则截到周五 */
      var lastEnd = ends.length ? ends[ends.length - 1] : d;
      var end = lastEnd > d ? d : lastEnd;
      plan.push({
        key: pname,
        content: pname,
        owner: owner,
        plan: ymd(c) + '-' + ymd(d) + '\n' + parts.join('\n'),
        criteria: crit.join(''),
        stage: stg.join(''),
        planEnd: ymd(end),
        remark: ''
      });
    });

    return {
      id: uid(), weekStart: a, weekEnd: b, owner: owner, dept: dept,
      final: false, genVer: GEN_VER, generatedAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
      edited: {}, summary: summary, plan: plan
    };
  }

  /* 重新计算：保留手工改过的单元格
   * 口径变化后自动生成、且从没被手改过的旧行不再保留（例如以前给维护需求算出来的「预计完成 xx%」）；
   * 只要你手改过这一行的任一格，或者自己加过行，整行都会保留。 */
  function regenerate(old, fresh) {
    function handTouched(row, fields) {
      var ed = old.edited || {};
      if (ed[row.key + '|__row']) return true;
      return Object.keys(fields).some(function (f) { return !!ed[row.key + '|' + f]; });
    }
    function merge(oldRows, newRows, fields) {
      return newRows.map(function (nr) {
        var o = (oldRows || []).filter(function (x) { return x.content === nr.content; })[0];
        if (!o) return nr;
        Object.keys(fields).forEach(function (f) {
          if ((old.edited || {})[nr.key + '|' + f]) nr[f] = o[f];
        });
        if ((old.edited || {})[nr.key + '|__row']) nr.remark = o.remark;
        return nr;
      }).concat((oldRows || []).filter(function (x) {
        if (newRows.some(function (n) { return n.content === x.content; })) return false;
        return handTouched(x, fields);
      }));
    }
    fresh.summary = merge(old.summary, fresh.summary, SUM_FIELDS);
    fresh.plan = merge(old.plan, fresh.plan, PLN_FIELDS);
    fresh.id = old.id;
    fresh.dept = old.dept;
    fresh.owner = old.owner;
    fresh.final = false;
    fresh.generatedAt = old.generatedAt || fresh.generatedAt;
    fresh.edited = old.edited || {};
    return fresh;
  }

  /* ---------------- 周期列表 ---------------- */
  function weekList() {
    var ws = PM().weekStartOf ? PM().weekStartOf(PM().todayISO()) : '';
    var add = window.Store.addDays;
    var out = [];
    var d = ws;
    for (var i = 0; i < 30; i++) {
      out.push({ v: d, l: '' });
      d = add(d, -7);
    }
    W.data.reports.forEach(function (r) {
      if (!out.some(function (x) { return x.v === r.weekStart; })) out.push({ v: r.weekStart, l: '' });
    });
    out.sort(function (x, y) { return x.v < y.v ? 1 : -1; });
    return out;
  }
  function periodLabel(weekStart) {
    var e = window.Store.addDays(weekStart, 4);
    return weekStart + ' ~ ' + e;
  }

  /* ---------------- 渲染 ---------------- */
  var HEAD_SUM = ['序号', '工作内容', '负责人', '措施/计划分解', '完成情况衡量标准', '工作状态', '  ', '备注'];
  var HEAD_PLN = ['序号', '工作内容', '负责人', '措施/计划分解', '完成情况衡量标准', '工作状态', '计划结束时间', '备注'];
  var SUMM_FIELDS = ['content', 'owner', 'plan', 'criteria', 'stage', 'detail', 'remark'];
  var PLAN_FIELDS = ['content', 'owner', 'plan', 'criteria', 'stage', 'planEnd', 'remark'];

  function cellHtml(row, field, i, isPlan) {
    var v = row[field] == null ? '' : row[field];
    var cls = 'wk-cell' + (field === 'content' ? ' strong' : '');
    return '<td class="' + cls + '" contenteditable="true" data-r="' + i + '" data-f="' + field + '" data-p="' + (isPlan ? 1 : 0) + '">' + esc(v) + '</td>';
  }
  function sheetHtml(rep) {
    var h = '';
    h += '<div class="weekly-sheet"><table class="wk-table"><colgroup>' +
      '<col style="width:5.8%"><col style="width:12.4%"><col style="width:6.6%"><col style="width:24%">' +
      '<col style="width:10.1%"><col style="width:8.4%"><col style="width:23.8%"><col style="width:8.9%">' +
      '</colgroup>';
    /* 标题 */
    h += '<tr class="wk-title"><td colspan="8">' + esc((rep.dept || '系统开发部门') + '工作例会') + '</td></tr>';
    /* 总结带 */
    h += '<tr class="wk-band sum"><td colspan="8">工作总结</td></tr>';
    h += '<tr class="wk-head">' + HEAD_SUM.map(function (t) { return '<th>' + esc(t) + '</th>'; }).join('') + '</tr>';
    if (!rep.summary.length) {
      h += '<tr class="wk-empty"><td colspan="8">暂无内容：点击上方「生成本周周报」按项目自动汇总，或手动新增一行</td></tr>';
    }
    rep.summary.forEach(function (row, i) {
      h += '<tr class="wk-row" data-p="0" data-i="' + i + '">' +
        '<td class="wk-seq"><span>' + (i + 1) + '</span></td>' +
        SUMM_FIELDS.map(function (f, ci) { return cellHtml(row, f, i, false); }).join('') + '</tr>';
    });
    h += '<tr class="wk-band pln"><td colspan="8">工作计划</td></tr>';
    h += '<tr class="wk-head">' + HEAD_PLN.map(function (t) { return '<th>' + esc(t) + '</th>'; }).join('') + '</tr>';
    if (!rep.plan.length) {
      h += '<tr class="wk-empty"><td colspan="8">暂无内容：按评估排班自动生成下周计划，或手动新增一行</td></tr>';
    }
    rep.plan.forEach(function (row, i) {
      h += '<tr class="wk-row" data-p="1" data-i="' + i + '">' +
        '<td class="wk-seq"><span>' + (i + 1) + '</span></td>' +
        PLAN_FIELDS.map(function (f) { return cellHtml(row, f, i, true); }).join('') + '</tr>';
    });
    h += '</table></div>';
    return h;
  }

  function pageHtml() {
    var e = PM().ui ? PM().ui().exp : {};
    var week = e.wkWeek || weeklyDefaultWeek();
    var reps = W.data.reports;
    var rep = reportOf(week);
    var types = [{ k: 'req', l: '需求清单' }, { k: 'workload', l: '工作量统计' }, { k: 'work', l: '工时日报' }, { k: 'weekly', l: '工作周报' }];
    var h = '';
    h += '<div class="card"><div class="card-head"><div class="card-title">导出条件</div><span class="card-sub">Excel / CSV</span></div><div class="card-body">';
    h += '<div class="form-grid">';
    h += '<div class="field span2"><label>导出内容</label><div class="seg" id="expType">' +
      types.map(function (t) { return '<button data-t="' + t.k + '" class="' + (e.type === t.k ? 'active' : '') + '">' + t.l + '</button>'; }).join('') + '</div></div>';
    h += '<div class="field"><label>周报周期（周一至周五）</label><select class="select" id="wkPeriod">' +
      weekList().map(function (x) {
        var saved = reportOf(x.v);
        return '<option value="' + x.v + '"' + (x.v === week ? ' selected' : '') + '>' + periodLabel(x.v) + (saved ? '（已保存）' : '') + '</option>';
      }).join('') + '</select></div>';
    h += '<div class="field"><label>部门名称</label><input class="input" id="wkDept" value="' + esc(rep ? rep.dept : '系统开发部门') + '"></div>';
    h += '<div class="field"><label>负责人</label><input class="input" id="wkOwner" value="' + esc(rep ? rep.owner : (PM().defaultReporter ? PM().defaultReporter() : '')) + '" readonly title="取「设置 → 默认填报人」，如需修改请到设置页调整"></div>';
    h += '<div class="field"><label>文件命名</label><input class="input" id="wkFileName" readonly value="' + esc(fileNameOf(rep || { weekStart: week, weekEnd: window.Store.addDays(week, 4), dept: '系统开发部门', owner: PM().defaultReporter ? PM().defaultReporter() : '' })) + '"></div>';
    h += '</div>';
    h += '<div class="hint" style="margin-top:12px;line-height:1.9">' +
      '<b>生成口径：</b>统计周一至周五的日报与排班，一个项目一行；「工作总结」的完成情况只写完成度（累计日报工时 ÷ 各阶段计划人天，按设计→编码→测试→部署→支持顺序推进）；「工作计划」才写「预计完成」。' +
      '周五无日报时按当周计划补一条并标注「（按计划）」。生成后可直接在下方表格内修改，改完自动保存。导出文件由你选择保存目录。' +
      '<br><b>维护性内容：</b>年度维护需求，以及名称含「维护 / 运维」的项目，本周没有实际日报工时的，总结和计划里都不体现。' +
      '<br><b>措施列：</b>按要做的事项罗列——拆了细项的写「需求名 细项名」，没拆分或年度维护只写需求名，A 项本周做、B 项下周做就各自出现在对应周里。</div>';
    h += '<div style="display:flex;gap:8px;margin-top:18px;flex-wrap:wrap">';
    h += '<button class="btn primary" data-wk="gen">' + (rep ? '生成本周周报（覆盖重算）' : '生成本周周报') + '</button>';
    h += '<button class="btn" data-wk="recalc">按最新数据重算（保留手改）</button>';
    h += '<button class="btn" data-wk="add-sum">+ 新增总结行</button>';
    h += '<button class="btn" data-wk="add-plan">+ 新增计划行</button>';
    h += '<div class="spacer" style="flex:1"></div>';
    h += '<button class="btn primary" data-wk="export">' + (PM().icon ? PM().icon('download', 15) : '') + ' 导出 Excel</button>';
    h += '</div></div></div>';

    h += '<div class="card section" style="margin-top:16px"><div class="card-head"><div class="card-title">周报预览（可直接编辑）</div>' +
      '<span class="card-sub" id="wkState">' + (rep ? ('已保存 · 更新于 ' + hhmm(rep.updatedAt)) : '未生成') + '</span></div>' +
      '<div class="card-body">';
    if (rep) {
      h += '<div class="wk-toolbar">' +
        '<button class="btn sm" data-wk="up">上移</button>' +
        '<button class="btn sm" data-wk="down">下移</button>' +
        '<button class="btn sm" data-wk="delrow">删除选中行</button>' +
        '<span class="wk-tip">点击行选中，再点上方按钮调整顺序；单元格可直接编辑，改过的单元格会浅色标记</span>' +
        '</div>';
    }
    h += rep ? sheetHtml(rep) : sheetHtml({ dept: '系统开发部门', summary: [], plan: [] });
    h += '</div></div>';

    /* 历史周报 */
    h += '<div class="card section" style="margin-top:16px"><div class="card-head"><div class="card-title">历史周报</div>' +
      '<span class="card-sub">共 ' + reps.length + ' 期 · 随数据目录一起备份到网盘</span></div><div class="card-body">';
    if (!reps.length) {
      h += '<div class="hint">还没有保存过周报，生成后会自动记录在这里，可随时回看和重新导出。</div>';
    } else {
      h += '<div class="table-wrap"><table class="tbl"><thead><tr><th style="width:200px">周期</th><th style="width:110px">负责人</th><th style="width:190px">最近更新</th><th style="width:90px">行数</th><th>操作</th></tr></thead><tbody>';
      reps.forEach(function (r) {
        h += '<tr><td style="white-space:nowrap">' + esc(periodLabel(r.weekStart)) + '</td>' +
          '<td>' + esc(r.owner || '—') + '</td>' +
          '<td style="white-space:nowrap;color:var(--sub)">' + esc(hhmm(r.updatedAt)) + '</td>' +
          '<td>' + (r.summary.length + r.plan.length) + '</td>' +
          '<td><button class="btn sm" data-wk="open" data-week="' + esc(r.weekStart) + '">查看</button> ' +
          '<button class="btn sm" data-wk="exp-one" data-week="' + esc(r.weekStart) + '">导出</button> ' +
          '<button class="btn sm" data-wk="del" data-week="' + esc(r.weekStart) + '">删除</button></td></tr>';
      });
      h += '</tbody></table></div>';
    }
    h += '</div></div>';
    return h;
  }

  function weeklyDefaultWeek() {
    return PM().weekStartOf ? PM().weekStartOf(PM().todayISO()) : '';
  }

  function fileNameOf(rep) {
    var dept = String(rep.dept || '系统开发部门').trim();
    var owner = String(rep.owner || (PM().defaultReporter ? PM().defaultReporter() : '') || '').trim();
    var end = rep.weekEnd || PM().todayISO();
    return dept + '例会总结与计划表' + ymd(end) + (owner ? '-' + owner : '') + '.xlsx';
  }

  /* ---------------- 事件绑定 ---------------- */
  function bind(root) {
    var e = PM().ui().exp;
    var box = root || document.querySelector('#page-export');
    if (!box) return;

    /* 类型切换由 app.js 统一处理；这里只接周报自己的按钮 */
    var sel = box.querySelector('#wkPeriod');
    if (sel) sel.onchange = function () {
      e.wkWeek = this.value; e.type = 'weekly';
      flush().then(function () { PM().rerenderExport(); });
    };
    var deptEl = box.querySelector('#wkDept');
    if (deptEl) deptEl.onchange = function () {
      var rep = reportOf(e.wkWeek || weeklyDefaultWeek());
      if (!rep) return;
      rep.dept = this.value.trim() || '系统开发部门';
      rep.updatedAt = new Date().toISOString();
      save(); PM().rerenderExport();
    };

    box.querySelectorAll('[data-wk]').forEach(function (b) {
      b.onclick = function () { act(this.getAttribute('data-wk'), this); };
    });

    /* 单元格编辑 */
    box.querySelectorAll('.wk-cell').forEach(function (cell) {
      cell.addEventListener('focus', function () { cell.dataset.orig = cell.textContent; });
      cell.addEventListener('input', function () {
        var rep = reportOf(e.wkWeek || weeklyDefaultWeek());
        if (!rep) return;
        var isPlan = cell.getAttribute('data-p') === '1';
        var rows = isPlan ? rep.plan : rep.summary;
        var row = rows[+cell.getAttribute('data-r')];
        if (!row) return;
        var f = cell.getAttribute('data-f');
        row[f] = cell.textContent;
        rep.edited[row.key + '|' + f] = 1;
        rep.updatedAt = new Date().toISOString();
        save();
        var st = box.querySelector('#wkState');
        if (st) st.textContent = '已修改 · 自动保存中';
      });
      cell.addEventListener('blur', function () {
        if (cell.dataset.orig === cell.textContent) return;
        cell.classList.add('edited');
        var rep = reportOf(e.wkWeek || weeklyDefaultWeek());
        if (rep) {
          rep.updatedAt = new Date().toISOString();
          save();
          var st = box.querySelector('#wkState');
          if (st) st.textContent = '已保存 · 更新于 ' + hhmm(rep.updatedAt);
        }
      });
      cell.addEventListener('keydown', function (ev) {
        if (ev.key === 'Escape') { cell.blur(); }
        if (ev.key === 'Tab') {
          ev.preventDefault();
          var cells = Array.prototype.slice.call(box.querySelectorAll('.wk-cell'));
          var i = cells.indexOf(cell);
          var next = cells[i + (ev.shiftKey ? -1 : 1)];
          if (next) next.focus();
        }
      });
    });

    /* 行选中 */
    box.querySelectorAll('.wk-row').forEach(function (tr) {
      tr.onclick = function (ev) {
        if (ev.target.classList.contains('wk-cell')) return;
        box.querySelectorAll('.wk-row.sel').forEach(function (x) { x.classList.remove('sel'); });
        tr.classList.add('sel');
      };
    });
  }

  function selectedRow(box) {
    var tr = box.querySelector('.wk-row.sel');
    if (!tr) { toast('先点击选中一行'); return null; }
    return { tr: tr, isPlan: tr.getAttribute('data-p') === '1', i: +tr.getAttribute('data-i') };
  }
  function toast(msg, type) { if (PM().toast) PM().toast(msg, type); }

  async function act(name, btn) {
    var e = PM().ui().exp;
    var week = e.wkWeek || weeklyDefaultWeek();
    var box = document.querySelector('#page-export');
    var rep = reportOf(week);

    if (name === 'open') {
      var w2 = btn.getAttribute('data-week');
      e.wkWeek = w2; e.type = 'weekly';
      PM().rerenderExport();
      return;
    }
    if (name === 'del') {
      var w3 = btn.getAttribute('data-week');
      var target = reportOf(w3);
      if (!target) return;
      PM().confirmModal('删除周报', '确定删除 ' + periodLabel(w3) + ' 的周报吗？删除后不可恢复（网盘备份里仍有历史快照）。', '确认删除', function () {
        removeReport(target.id);
        toast('已删除该期周报');
        PM().rerenderExport();
      }, true);
      return;
    }
    if (name === 'exp-one') {
      var w4 = btn.getAttribute('data-week');
      var t4 = reportOf(w4);
      if (!t4) return;
      await exportExcel(t4);
      return;
    }
    if (name === 'gen' || name === 'recalc') {
      if (name === 'gen' && rep) {
        PM().confirmModal('重新生成', '将按当前数据重新计算本周周报，已手工修改的单元格会保留。是否继续？', '重新生成', function () {
          doGen(week, rep, true);
        });
        return;
      }
      doGen(week, rep, name === 'recalc');
      return;
    }
    if (name === 'add-sum' || name === 'add-plan') {
      if (!rep) { toast('请先生成本周周报', 'warn'); return; }
      var isPlan = name === 'add-plan';
      var row = { key: 'manual:' + uid(), content: '', owner: rep.owner, plan: '', criteria: '', stage: '', remark: '' };
      if (isPlan) row.planEnd = ''; else row.detail = '';
      (isPlan ? rep.plan : rep.summary).push(row);
      rep.updatedAt = new Date().toISOString();
      save(); PM().rerenderExport();
      return;
    }
    if (name === 'up' || name === 'down' || name === 'delrow') {
      if (!rep) return;
      var sel = selectedRow(box);
      if (!sel) return;
      var arr = sel.isPlan ? rep.plan : rep.summary;
      var i = sel.i;
      if (name === 'delrow') {
        arr.splice(i, 1);
      } else if (name === 'up' && i > 0) {
        var t = arr[i - 1]; arr[i - 1] = arr[i]; arr[i] = t;
      } else if (name === 'down' && i < arr.length - 1) {
        var t2 = arr[i + 1]; arr[i + 1] = arr[i]; arr[i] = t2;
      }
      rep.updatedAt = new Date().toISOString();
      save(); PM().rerenderExport();
      return;
    }
    if (name === 'export') {
      if (!rep) { toast('请先生成本周周报', 'warn'); return; }
      await exportExcel(rep);
      return;
    }
  }

  function doGen(week, old, keepEdited) {
    var e = PM().ui().exp;
    var fresh = buildReport(week, { owner: PM().defaultReporter(), dept: old ? old.dept : '系统开发部门' });
    var rep = keepEdited && old ? regenerate(old, fresh) : fresh;
    if (!rep.summary.length && !rep.plan.length) {
      toast('本周没有可汇总的日报或排班数据', 'warn');
      return;
    }
    upsert(rep);
    W.data.skipped = (W.data.skipped || []).filter(function (x) { return x !== week; });
    save();
    PM().rerenderExport();
    toast('已生成 ' + periodLabel(week) + ' 周报，可直接编辑');
  }

  /* ---------------- 导出 Excel ---------------- */
  function estLines(text, width) {
    var per = Math.max(4, Math.floor(width / 2.05));
    return String(text == null ? '' : text).split('\n').reduce(function (s, line) {
      var w = 0;
      for (var i = 0; i < line.length; i++) w += (line.charCodeAt(i) > 255 ? 2 : 1);
      return s + Math.max(1, Math.ceil(w / per));
    }, 0);
  }

  function buildWorkbook(rep) {
    var ExcelJS = window.ExcelJS;
    if (!ExcelJS) throw new Error('缺少 Excel 生成组件（vendor/exceljs）');
    var wb = new ExcelJS.Workbook();
    wb.creator = 'WorkLedger';
    wb.created = new Date();
    var sheetName = ymd(rep.weekStart) + '-' + ymd(rep.weekEnd);
    var ws = wb.addWorksheet(sheetName, {
      views: [{ showGridLines: false }],
      pageSetup: {
        paperSize: 9, orientation: 'portrait',
        margins: { left: 0.7, right: 0.7, top: 0.75, bottom: 0.75, header: 0.3, footer: 0.3 }
      }
    });
    var widths = [9.25, 20.625, 10.625, 40.625, 16.75, 13.75, 40.25, 14.625];
    ws.columns = widths.map(function (w) { return { width: w }; });

    var FONT = '微软雅黑';
    var thin = { style: 'thin', color: { argb: 'FF000000' } };
    var border = { top: thin, left: thin, bottom: thin, right: thin };
    var ORANGE = 'FFFDE9DA', GREEN = 'FFEBF1DE';

    function put(r, c, val, opt) {
      opt = opt || {};
      var cell = ws.getCell(r, c);
      cell.value = val == null ? '' : val;
      cell.font = { name: FONT, size: opt.size || 10, bold: !!opt.bold };
      cell.alignment = { horizontal: opt.h || 'left', vertical: opt.v || 'middle', wrapText: true };
      cell.border = border;
      if (opt.fill) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: opt.fill } };
      cell.numFmt = '@';
      return cell;
    }

    var r = 1;
    /* 标题 */
    put(r, 1, (rep.dept || '系统开发部门') + '工作例会', { size: 16, bold: true, h: 'center', v: 'middle' });
    for (var c = 2; c <= 8; c++) put(r, c, '', { size: 16, bold: true, h: 'center' });
    ws.mergeCells(r, 1, r, 8);
    ws.getRow(r).height = 22.5;
    r++;

    /* 工作总结 */
    put(r, 1, '工作总结', { fill: ORANGE });
    for (var c2 = 2; c2 <= 8; c2++) put(r, c2, '', { fill: ORANGE });
    ws.mergeCells(r, 1, r, 8);
    ws.getRow(r).height = 16.5;
    r++;

    put(r, 1, '序号', { h: 'center' }); put(r, 2, '工作内容', { h: 'center' });
    put(r, 3, '负责人', { h: 'center' }); put(r, 4, '措施/计划分解', { h: 'center' });
    put(r, 5, '完成情况衡量标准', { h: 'center' }); put(r, 6, '工作状态', { h: 'center' });
    put(r, 7, '  ', { h: 'center' }); put(r, 8, '备注', { h: 'center' });
    ws.getRow(r).height = 16.5;
    r++;

    var sumRows = rep.summary.length ? rep.summary : [{}];
    sumRows.forEach(function (row, i) {
      put(r, 1, i + 1, { h: 'center' });
      put(r, 2, row.content || '');
      put(r, 3, row.owner || '', { h: 'center' });
      put(r, 4, row.plan || '');
      put(r, 5, row.criteria || '');
      put(r, 6, row.stage || '');
      put(r, 7, row.detail || '');
      put(r, 8, row.remark || '');
      var lines = Math.max(
        estLines(row.content, widths[1]), estLines(row.plan, widths[3]),
        estLines(row.criteria, widths[4]), estLines(row.stage, widths[5]), estLines(row.detail, widths[6])
      );
      ws.getRow(r).height = Math.max(30, Math.min(420, lines * 13.5 + 6));
      r++;
    });

    /* 工作计划 */
    put(r, 1, '工作计划', { fill: GREEN });
    for (var c3 = 2; c3 <= 8; c3++) put(r, c3, '', { fill: GREEN });
    ws.mergeCells(r, 1, r, 8);
    ws.getRow(r).height = 16.5;
    r++;

    put(r, 1, '序号', { h: 'center' }); put(r, 2, '工作内容', { h: 'center' });
    put(r, 3, '负责人', { h: 'center' }); put(r, 4, '措施/计划分解', { h: 'center' });
    put(r, 5, '完成情况衡量标准', { h: 'center' }); put(r, 6, '工作状态', { h: 'center' });
    put(r, 7, '计划结束时间', { h: 'center' }); put(r, 8, '备注', { h: 'center' });
    ws.getRow(r).height = 16.5;
    r++;

    var planRows = rep.plan.length ? rep.plan : [{}];
    planRows.forEach(function (row, i) {
      put(r, 1, i + 1, { h: 'center' });
      put(r, 2, row.content || '');
      put(r, 3, row.owner || '', { h: 'center' });
      put(r, 4, row.plan || '');
      put(r, 5, row.criteria || '');
      put(r, 6, row.stage || '');
      put(r, 7, row.planEnd || '', { h: 'center' });
      put(r, 8, row.remark || '');
      var lines = Math.max(
        estLines(row.content, widths[1]), estLines(row.plan, widths[3]),
        estLines(row.criteria, widths[4]), estLines(row.stage, widths[5])
      );
      ws.getRow(r).height = Math.max(30, Math.min(420, lines * 13.5 + 6));
      r++;
    });

    ws.pageSetup.printArea = 'A1:H' + (r - 1);
    return wb;
  }

  function blobToBase64(blob) {
    return new Promise(function (res, rej) {
      var fr = new FileReader();
      fr.onload = function () {
        var s = String(fr.result || '');
        res(s.slice(s.indexOf(',') + 1));
      };
      fr.onerror = function () { rej(new Error('读取文件失败')); };
      fr.readAsDataURL(blob);
    });
  }

  async function saveBuffer(buf, filename) {
    var blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    var S = (window.Store && window.Store.S) || {};
    if (S.native) {
      var b64 = await blobToBase64(blob);
      var r = await fetch('/api/weekly/export', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: filename,
          dataUrl: 'data:application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;base64,' + b64
        })
      });
      var j = await r.json();
      if (j.canceled) return '';
      if (!j.ok) throw new Error(j.error || '保存失败');
      return j.path;
    }
    if (window.showSaveFilePicker) {
      try {
        var handle = await window.showSaveFilePicker({
          suggestedName: filename,
          types: [{ description: 'Excel 工作簿', accept: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'] } }]
        });
        var w = await handle.createWritable();
        await w.write(blob);
        await w.close();
        return handle.name;
      } catch (err) {
        if (err && err.name === 'AbortError') return '';
        /* 不支持则走下载 */
      }
    }
    var a = document.createElement('a');
    var url = URL.createObjectURL(blob);
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 800);
    return '下载目录';
  }

  async function exportExcel(rep) {
    try {
      var wb = buildWorkbook(rep);
      var buf = await wb.xlsx.writeBuffer();
      var name = fileNameOf(rep);
      var where = await saveBuffer(buf, name);
      if (where) toast('已导出：' + name + (where && where !== '下载目录' ? '\n保存到 ' + where : '（已下载到默认下载目录）'));
      else toast('已取消保存', 'warn');
    } catch (e) {
      console.error(e);
      toast('导出失败：' + ((e && e.message) || '未知错误'), 'warn');
    }
  }

  /* ---------------- 对外 ---------------- */
  window.WeeklyStore = {
    load: load,
    isLoaded: function () { return !!W.loaded; },
    save: save,
    flush: flush,
    data: function () { return W.data; },
    reports: function () { return W.data.reports; },
    reportOf: reportOf,
    ensure: ensure,
    pageHtml: pageHtml,
    bind: bind,
    act: act,
    exportExcel: exportExcel,
    fileNameOf: fileNameOf,
    defaultWeek: weeklyDefaultWeek,
    buildReport: buildReport
  };
})();
