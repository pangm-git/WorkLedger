/* ============================================================
 * WorkLedger · 个人笔记工具
 * Markdown 渲染、目录树组装、搜索与高亮
 * ============================================================ */
window.NoteUtils = (function () {
  'use strict';

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function escapeReg(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

  /* ---------------- Markdown ---------------- */
  var mdReady = false;
  function initMarkdown() {
    if (mdReady || !window.marked) return;
    try {
      marked.setOptions({ gfm: true, breaks: true, headerIds: false, mangle: false });
    } catch (e) { console.warn('marked 配置失败', e); }
    mdReady = true;
  }

  function renderMarkdown(md) {
    initMarkdown();
    var raw = '';
    if (window.marked) {
      try { raw = marked.parse(String(md || '')); } catch (e) { raw = '<p>' + escapeHtml(md) + '</p>'; }
    } else {
      raw = '<p>' + escapeHtml(md).replace(/\n/g, '<br>') + '</p>';
    }
    if (window.DOMPurify) {
      raw = DOMPurify.sanitize(raw, {
        ADD_DATA_URI_TAGS: ['img'],
        FORBID_TAGS: ['style', 'iframe', 'script', 'object', 'embed'],
        FORBID_ATTR: ['onerror', 'onload', 'onclick']
      });
    }
    return raw;
  }

  /* 去掉图片数据、链接地址，避免搜索撞上 base64 */
  function plainMarkdown(md) {
    var s = String(md || '');
    s = s.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1');
    s = s.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
    s = s.replace(/```[^\n]*\n([\s\S]*?)```/g, ' $1 ');
    s = s.replace(/```/g, ' ');
    s = s.replace(/`([^`]*)`/g, '$1');
    s = s.replace(/^[ \t]{0,3}(#{1,6}|>|[-+*]|\d+\.)\s+/gm, '');
    s = s.replace(/^[ \t]*[-*_]{3,}[ \t]*$/gm, ' ');
    s = s.replace(/[|]/g, ' ');
    s = s.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/\*([^*\n]+)\*/g, '$1');
    s = s.replace(/__([^_]+)__/g, '$1').replace(/_([^_\n]+)_/g, '$1');
    s = s.replace(/~~([^~]+)~~/g, '$1');
    s = s.replace(/<[^>]+>/g, ' ');
    return s.replace(/\s+/g, ' ').trim();
  }

  function countWords(md) {
    var text = plainMarkdown(md);
    var cjk = (text.match(/[\u3400-\u9fff]/g) || []).length;
    var words = (text.replace(/[\u3400-\u9fff]/g, ' ').match(/[A-Za-z0-9_]+/g) || []).length;
    return cjk + words;
  }
  function excerpt(md, len) {
    var t = plainMarkdown(md);
    return t.length > (len || 72) ? t.slice(0, len || 72) + '…' : t;
  }

  /* ---------------- 目录树 ---------------- */
  function sortNodes(a, b) {
    if (a.sort !== b.sort) return (+a.sort || 0) - (+b.sort || 0);
    return String(a.name || a.title || '').localeCompare(String(b.name || b.title || ''), 'zh-CN');
  }

  function buildTree(folders, notes) {
    var byParent = {};
    (folders || []).forEach(function (f) {
      var key = f.parentId || 'root';
      (byParent[key] = byParent[key] || []).push({
        type: 'folder', id: f.id, parentId: f.parentId || null,
        name: f.name || '未命名目录', sort: +f.sort || 0, raw: f
      });
    });
    (notes || []).forEach(function (n) {
      var key = n.parentId || 'root';
      (byParent[key] = byParent[key] || []).push({
        type: 'note', id: n.id, parentId: n.parentId || null,
        name: n.title || '未命名笔记', sort: +n.sort || 0, raw: n
      });
    });
    Object.keys(byParent).forEach(function (key) {
      byParent[key].sort(function (a, b) {
        if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
        return sortNodes(a, b);
      });
    });

    function children(parentId) {
      return (byParent[parentId || 'root'] || []).map(function (node) {
        if (node.type === 'folder') {
          var copy = Object.assign({}, node);
          copy.children = children(node.id);
          return copy;
        }
        return node;
      });
    }
    return { type: 'root', id: null, name: '我的笔记', children: children(null) };
  }

  function flattenFolders(folders) {
    var byId = {}, roots = [];
    (folders || []).forEach(function (f) { byId[f.id] = f; });
    (folders || []).forEach(function (f) {
      if (!f.parentId || !byId[f.parentId]) roots.push(f);
    });
    var out = [];
    function walk(list, prefix, depth) {
      list.sort(sortNodes).forEach(function (f) {
        out.push({ folder: f, path: prefix.concat(f.name), depth: depth });
        var kids = (folders || []).filter(function (x) { return x.parentId === f.id; });
        walk(kids, prefix.concat(f.name), depth + 1);
      });
    }
    walk(roots, [], 0);
    return out;
  }

  function folderPath(folderId, folders) {
    var byId = {}, cur = null;
    (folders || []).forEach(function (f) { byId[f.id] = f; });
    if (folderId) cur = byId[folderId];
    var names = [], guard = 0;
    while (cur && guard++ < 500) {
      names.unshift(cur.name || '未命名目录');
      cur = cur.parentId ? byId[cur.parentId] : null;
    }
    return names;
  }

  function descendantFolderIds(folderId, folders) {
    var ids = {};
    if (!folderId) return ids;
    ids[folderId] = true;
    var guard = 0;
    while (guard++ < 500) {
      var added = false;
      (folders || []).forEach(function (f) {
        if (f.parentId && ids[f.parentId] && !ids[f.id]) { ids[f.id] = true; added = true; }
      });
      if (!added) break;
    }
    return ids;
  }

  function folderStats(folderId, folders, notes) {
    var foldersIn = folderId ? descendantFolderIds(folderId, folders) : {};
    if (!folderId) (folders || []).forEach(function (f) { foldersIn[f.id] = true; });
    var notesIn = (notes || []).filter(function (n) {
      if (folderId === null) return true;
      return n.parentId && foldersIn[n.parentId];
    });
    var direct = (notes || []).filter(function (n) { return (n.parentId || null) === (folderId || null); });
    var sub = (folders || []).filter(function (f) { return (f.parentId || null) === (folderId || null); });
    return { folders: Object.keys(foldersIn).length, notes: notesIn.length, directNotes: direct.length, subFolders: sub.length, noteList: notesIn };
  }

  function noteMatches(note, query) {
    var q = String(query || '').trim().toLowerCase();
    if (!q) return { hit: true, count: 0 };
    var title = String(note.title || '').toLowerCase();
    var body = plainMarkdown(note.content || '').toLowerCase();
    var count = 0;
    if (title.indexOf(q) >= 0) count += 1;
    var idx = 0;
    while (q && (idx = body.indexOf(q, idx)) >= 0) { count++; idx += q.length; }
    return { hit: count > 0, count: count };
  }

  /* ---------------- 高亮 ---------------- */
  function highlight(root, query) {
    var q = String(query || '').trim();
    if (!root || !q) return 0;
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: function (node) {
        if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
        var p = node.parentElement;
        if (p && p.closest('script,style,mark,.no-kw-highlight')) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    var nodes = [], n;
    while ((n = walker.nextNode())) nodes.push(n);
    var re = new RegExp(escapeReg(q), 'gi');
    var hits = 0;
    nodes.forEach(function (node) {
      var text = node.nodeValue;
      re.lastIndex = 0;
      if (!re.test(text)) return;
      re.lastIndex = 0;
      var frag = document.createDocumentFragment(), last = 0, m;
      while ((m = re.exec(text))) {
        if (m.index > last) frag.appendChild(document.createTextNode(text.slice(last, m.index)));
        var mark = document.createElement('mark');
        mark.className = 'kw-hit';
        mark.textContent = m[0];
        frag.appendChild(mark);
        last = m.index + m[0].length;
        hits++;
        if (m[0].length === 0) re.lastIndex++;
      }
      if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
      node.parentNode.replaceChild(frag, node);
    });
    return hits;
  }

  return {
    escapeHtml: escapeHtml,
    renderMarkdown: renderMarkdown,
    plainMarkdown: plainMarkdown,
    countWords: countWords,
    excerpt: excerpt,
    buildTree: buildTree,
    flattenFolders: flattenFolders,
    folderPath: folderPath,
    descendantFolderIds: descendantFolderIds,
    folderStats: folderStats,
    noteMatches: noteMatches,
    highlight: highlight
  };
})();
