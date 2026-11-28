/*
 * קודקוד: Vermilion בתוך האפליקציה.
 * מתרגם את התחביר של אובסידיאן ל-markdown רגיל, פותר קישורים בין דפים ומחפש.
 * הציור עצמו נעשה על ידי marked (vendor/marked.min.js). בלי תלויות אחרות.
 * רץ בדפדפן (window.KodKodWiki) וב-Node (require).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.KodKodWiki = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function norm(s) { return String(s).normalize('NFC').trim().toLowerCase(); }

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  /* ---------- אינדקס וקישורים ---------- */

  // data: wiki/index.json (נבנה על ידי tools/sync_wiki.py)
  function buildIndex(data) {
    const byPath = new Map(), byName = new Map();
    data.pages.forEach(function (p) {
      byPath.set(p.path, p);
      const k = norm(p.title);
      if (!byName.has(k)) byName.set(k, p);
    });
    return { pages: data.pages, byPath: byPath, byName: byName, assets: data.assets || {}, generated: data.generated };
  }

  // כמו באובסידיאן: [[שם]] מוצא דף לפי שם הקובץ בכל מקום. [[תיקייה/שם]] מצמצם.
  function resolve(idx, target) {
    let t = String(target || '').trim().replace(/\\$/, '').trim();
    if (!t) return null;
    if (/\.md$/i.test(t)) t = t.slice(0, -3);
    if (idx.byPath.has(t + '.md')) return idx.byPath.get(t + '.md');
    if (t.indexOf('/') !== -1) {
      const hit = idx.pages.find(function (p) { return p.path.slice(0, -3).endsWith(t); });
      if (hit) return hit;
    }
    const name = t.split('/').pop();
    const hit = idx.byName.get(norm(name));
    if (hit) return hit;
    // "נדב"ר" מול "נדבר": שמות קבצים לא תמיד כוללים מרכאות וגרשיים
    const loose = function (s) { return norm(s).replace(/["'״׳]/g, ''); };
    return idx.pages.find(function (p) { return loose(p.title) === loose(name); }) || null;
  }

  function assetFor(idx, name) {
    const n = String(name).trim().split('/').pop();
    return idx.assets[n] || null;
  }

  /* ---------- תרגום אובסידיאן ל-markdown ---------- */

  const CALLOUT_NAMES = {
    note: 'הערה', info: 'מידע', tip: 'טיפ', warning: 'אזהרה', caution: 'זהירות', danger: 'סכנה',
    question: 'שאלה', faq: 'שאלה', quote: 'ציטוט', example: 'דוגמה', abstract: 'תקציר', summary: 'תקציר',
    todo: 'לעשות', success: 'הצלחה', failure: 'כישלון', bug: 'באג', important: 'חשוב'
  };

  function stripFrontmatter(md) {
    if (md.indexOf('---\n') !== 0) return md;
    const end = md.indexOf('\n---', 4);
    if (end === -1) return md;
    const after = md.indexOf('\n', end + 4);
    return after === -1 ? '' : md.slice(after + 1);
  }

  // [[יעד#כותרת|כינוי]]  (בטבלה: [[יעד\|כינוי]])
  const LINK = /(!?)\[\[([^\]|#]*?)(?:#([^\]|]*?))?(?:\\?\|([^\]]*))?\]\]/g;

  function inline(text, idx, page) {
    return text
      .replace(LINK, function (all, bang, target, anchor, alias) {
        target = (target || '').replace(/\\$/, '').trim();
        anchor = (anchor || '').trim();
        if (bang) {
          const img = assetFor(idx, target);
          if (img) {
            const w = alias && /^\d+$/.test(alias.trim()) ? ' width="' + alias.trim() + '"' : '';
            return '<img src="' + esc(img) + '" alt="' + esc(target) + '"' + w + ' loading="lazy">';
          }
        }
        const dest = target ? resolve(idx, target) : page;
        const label = (alias && !/^\d+$/.test(alias.trim()) ? alias : '') ||
          (target ? (anchor ? target + ' › ' + anchor : target) : anchor);
        if (!dest) return '<span class="wl-missing" title="הדף לא נמצא באפליקציה">' + esc(label) + '</span>';
        return '<a class="wl" href="#" data-wiki="' + esc(dest.path) + '"' +
          (anchor ? ' data-anchor="' + esc(anchor) + '"' : '') + '>' + (bang ? '↪ ' : '') + esc(label) + '</a>';
      })
      .replace(/==([^=\n]+?)==/g, '<mark>$1</mark>');
  }

  // הערות בסגנון אובסידיאן:  > [!warning] כותרת
  function callouts(lines) {
    const out = [];
    for (let i = 0; i < lines.length; i++) {
      const m = /^>\s*\[!(\w+)\]([+-]?)\s*(.*)$/.exec(lines[i]);
      if (!m) { out.push(lines[i]); continue; }
      const type = m[1].toLowerCase();
      const body = [];
      while (i + 1 < lines.length && /^>/.test(lines[i + 1])) body.push(lines[++i].replace(/^>\s?/, ''));
      out.push('<div class="callout callout-' + esc(type) + '">',
        '<div class="callout-title">' + esc(m[3] || CALLOUT_NAMES[type] || type) + '</div>',
        '', body.join('\n'), '', '</div>', '');
    }
    return out;
  }

  function preprocess(md, idx, page) {
    md = String(md).replace(/\r\n?/g, '\n');
    md = stripFrontmatter(md);
    md = md.replace(/%%[\s\S]*?%%/g, '');
    // לא נוגעים בתוך בלוקים של קוד
    const parts = md.split(/(^```[\s\S]*?^```)/m);
    return parts.map(function (part) {
      if (/^```/.test(part)) return part;
      return callouts(part.split('\n')).map(function (l) { return inline(l, idx, page); }).join('\n');
    }).join('');
  }

  function render(md, idx, page, markedLib) {
    const m = markedLib || (typeof marked !== 'undefined' ? marked : null);
    const src = preprocess(md, idx, page);
    // breaks: כמו באובסידיאן, ירידת שורה אחת היא ירידת שורה
    return m ? m.parse(src, { gfm: true, breaks: true }) : '<pre>' + esc(src) + '</pre>';
  }

  /* ---------- חיפוש ---------- */

  function plain(md) {
    return stripFrontmatter(String(md))
      .replace(/!?\[\[([^\]|#]*)(?:#[^\]|]*)?(?:\\?\|([^\]]*))?\]\]/g, function (a, t, alias) { return alias || t; })
      .replace(/[#>*_`|=\[\]()-]+/g, ' ')
      .replace(/\s+/g, ' ');
  }

  // isLocked(page): דף נעול נמצא רק לפי הכותרת, בלי קטע מהתוכן (כדי לא לחשוף ספוילר)
  function search(idx, query, isLocked) {
    const q = norm(query);
    if (q.length < 2) return [];
    const res = [];
    idx.pages.forEach(function (p) {
      const locked = isLocked && isLocked(p);
      const inTitle = norm(p.title).indexOf(q) !== -1;
      let snippet = '', inBody = false;
      if (!locked) {
        const txt = plain(p.content);
        const at = norm(txt).indexOf(q);
        if (at !== -1) {
          inBody = true;
          const s = Math.max(0, at - 40);
          snippet = (s > 0 ? '…' : '') + txt.slice(s, at + q.length + 60).trim() + '…';
        }
      }
      if (inTitle || inBody) res.push({ page: p, score: inTitle ? 0 : 1, snippet: snippet, locked: locked });
    });
    return res.sort(function (a, b) { return a.score - b.score || a.page.title.localeCompare(b.page.title, 'he'); });
  }

  /* ---------- עץ תיקיות ---------- */

  // תיקיות שלא מוצגות כתיקייה באפליקציה: מה שבתוכן עולה רמה אחת למעלה.
  // "מערך למידה" הוא כל הוויקי, אז תתי-התיקיות שלו מוצגות ישר בעמוד הבית.
  const HOIST = ['מערך למידה'];

  function displayFolder(folder) {
    const segs = String(folder).split('/').filter(Boolean);
    if (segs.length && HOIST.indexOf(segs[0]) !== -1) segs.shift();
    return segs;
  }

  function tree(idx) {
    const root = { name: '', folders: {}, pages: [] };
    idx.pages.forEach(function (p) {
      let node = root;
      displayFolder(p.folder).forEach(function (seg) {
        if (!node.folders[seg]) node.folders[seg] = { name: seg, folders: {}, pages: [] };
        node = node.folders[seg];
      });
      node.pages.push(p);
    });
    return root;
  }

  return {
    buildIndex: buildIndex, resolve: resolve, preprocess: preprocess, render: render,
    search: search, tree: tree, displayFolder: displayFolder, plain: plain, esc: esc, norm: norm
  };
});
