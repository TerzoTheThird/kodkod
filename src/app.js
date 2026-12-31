/* קודקוד: ממשק. כל הלוגיקה של הקשר במנוע (engine.js).
 * מצבי פיתוח בכתובת: ?dev=1 (פאנל מפתח, תוצאות מוסתרות, טיוטות), ?fast=1 (בלי השהיות).
 */
(function () {
  'use strict';
  const K = window.KodKod;
  const S = window.KodKodSound;
  const VERSION = '1.9'; // מעלים כשמעדכנים את האתר עם שינוי שהשחקן רואה
  const BUILD = '31.12.26 · 4136092'; // tools/make_site.py מחליף את זה בתאריך וב-commit של הבנייה
  const DEV = /[?&]dev=1/.test(location.search);
  const FAST = /[?&]fast=1/.test(location.search);
  const appEl = document.getElementById('app');
  const navEl = document.getElementById('nav');

  let scn, session, screen = 'cases';
  let chips = [];
  let tab = 'procedure';
  let sheet = null; // 'card' | 'notes' | 'map' | 'help' | null
  let helpOpen = []; // בעזרה: אילו ספוילרים פתוחים (מפתח מ-helpFor, משתנה בכל תשדורת)
  let recording = false, lastParse = null, savedNow = false;
  let voiceMsg = '', netMsg = ''; // דיבור: מה קורה עכשיו, או למה זה לא עבד
  let ambientNow = null;
  let shown = 0, timer = null, notes = '';
  let drawnScreen = null;
  let net = null; // הרשת שהשחקן משדר בה עכשיו
  let relayTimer = null; // רעם שואל מעצמו אם לא העברת לו את הפקודה
  let waitTimer = null; // אחרי "המתן" של השחקן: התחנה קוראת לו כל 30 שניות
  let helpSeenAt = 0; // מקום ביומן הרשת כשהעזרה נפתחה לאחרונה (כדי להפסיק להבהב)
  let phase = null; // בזמן המתנה להודעה הבאה: 'gap' (שקט ברשת) או 'rx' (קולטים אותה)
  let msgsSeen = -1; // כמה רשומות היו בפעם הקודמת שצויר דף הקשר (כדי לגלול למטה רק כשיש חדשות)

  /* ---------- עזרים ---------- */

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function btn(cls, text, fn) {
    const b = el('button', cls, text);
    b.type = 'button';
    if (fn) b.addEventListener('click', fn);
    return b;
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  // ש׳ −0:40 (שעות:דקות, כמו בתסריט). המספר עטוף בבידוד כיווניות כדי שהמינוס יישאר לפני המספר.
  function fmtT(t) {
    const a = Math.abs(t), h = Math.floor(a / 60), m = a % 60;
    return 'ש׳ ⁦' + (t < 0 ? '−' : t > 0 ? '+' : '') + h + ':' + pad(m) + '⁩';
  }
  function svg(inner, vb) {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', vb || '0 0 24 24');
    s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '1.8');
    s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round');
    s.innerHTML = inner;
    return s;
  }

  const store = {
    get: function (k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) {
      if (k === RECALL_KEY) mirrorState(v); // ההתראה היומית קוראת את ההתקדמות משם
      try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; }
    },
    journal: function () { return store.get('kodkod.journal', []); }
  };

  function go(s) { screen = s; sheet = null; draw(); window.scrollTo(0, 0); }

  /* ---------- חשיפה וספוילרים ----------
   * תרחיש נחשף כשהשחקן מגיע למסך החשיפה. עד אז, דפי ויקי שהתרחיש מסמן כספוילר (spoilerPages)
   * נעולים, עם כפתור "לפתוח בכל זאת". במצב מפתח (?dev=1) הכול פתוח. */
  function revealed(id) {
    return store.get('kodkod.revealed', []).indexOf(id) !== -1 ||
      store.journal().some(function (e) { return e.id === id; });
  }
  function markRevealed(id) {
    const r = store.get('kodkod.revealed', []);
    if (r.indexOf(id) === -1) { r.push(id); store.set('kodkod.revealed', r); }
  }
  function spoilerLocked(path) {
    if (DEV) return false;
    if (store.get('kodkod.spoilerOpen', []).indexOf(path) !== -1) return false;
    return scenarios.some(function (s) { return (s.spoilerPages || []).indexOf(path) !== -1 && !revealed(s.id); });
  }

  /* ערך נעול מופיע בשמו (Asper 25.12). כמה ערכים נעולים וכמה תיקים, אז השם לא אומר איזה קרב מחכה באיזה תיק.
   * לכן אף טקסט ליד ערך נעול לא מציין מספר של תיק. */

  /* ---------- ניווט תחתון ---------- */

  // מסך הבית = עמוד השער (gateway/), בשורש האתר, מחוץ לקודקוד. במחשב של הפיתוח הוא יושב ב-/gateway/
  const HOME = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? '/gateway/' : '/';
  let homeSure = 0; // יש קרב שלא נשמר ביומן: הקרב חי רק בדף הזה, אז לחיצה שנייה מאשרת יציאה
  function goHome() {
    S.ui('click');
    if (session && !savedNow && !homeSure) {
      homeSure = setTimeout(function () { homeSure = 0; drawNav(); }, 3500);
      drawNav();
      return;
    }
    clearTimeout(homeSure); homeSure = 0;
    location.href = HOME;
  }
  // השער לא נשמר לשימוש בלי אינטרנט, אז בלי חיבור הכפתור כבוי
  window.addEventListener('online', drawNav);
  window.addEventListener('offline', drawNav);

  function drawNav() {
    const show = screen === 'cases' || screen === 'journal' || screen === 'wiki';
    navEl.hidden = !show;
    navEl.textContent = '';
    if (!show) return;
    const b1 = btn(screen === 'cases' ? 'on' : '', 'תיקים', function () { S.ui('click'); go('cases'); });
    b1.prepend(svg('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'));
    const b3 = btn(screen === 'wiki' ? 'on' : '', 'Vermilion', function () { S.ui('click'); openWiki(null); });
    b3.prepend(svg('<path d="M4 5a2 2 0 0 1 2-2h12v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5M9 7h6M9 11h6"/>'));
    const b2 = btn(screen === 'journal' ? 'on' : '', 'יומן מפקד', function () { S.ui('click'); go('journal'); });
    b2.prepend(svg('<path d="M6 3h9l4 4v14H6z"/><path d="M9 11h7M9 15h7"/>'));
    const b0 = btn(homeSure ? 'sure' : '', homeSure ? 'למחוק קרב?' : 'מסך הבית', goHome);
    b0.prepend(svg('<path d="M3 11l9-8 9 8"/><path d="M5.5 9.5V20h13V9.5"/><path d="M10 20v-6h4v6"/>'));
    b0.disabled = navigator.onLine === false;
    if (b0.disabled) b0.title = 'מסך הבית צריך אינטרנט';
    navEl.append(b0, b1, b3, b2);
  }

  /* ---------- פעם ראשונה ---------- */

  let welcomeHtml = null;

  function drawWelcome(root) {
    const wrap = el('div', 'screen welcome');
    wrap.append(el('div', 'eyebrow', 'קודקוד'), el('h2', null, 'לפני שמתחילים'));
    const body = el('div', 'panel prose');
    if (welcomeHtml === null) {
      body.textContent = 'טוען…';
      fetch('content/welcome.md', { cache: 'no-store' }).then(function (r) { return r.text(); }).then(function (t) {
        welcomeHtml = window.marked ? marked.parse(t, { gfm: true, breaks: true }) : '<pre>' + W.esc(t) + '</pre>';
        if (screen === 'welcome') draw();
      }).catch(function () { welcomeHtml = '<p>לא הצלחתי לטעון את הטקסט.</p>'; draw(); });
    } else {
      body.innerHTML = welcomeHtml;
      // "VERMILION" (קישור ל-#wiki) הוא כפתור גדול שפותח את הוויקי
      body.querySelectorAll('a[href="#wiki"]').forEach(function (a) {
        a.className = 'vermilion-link';
        a.addEventListener('click', function (ev) { ev.preventDefault(); store.set('kodkod.welcomed', true); openWiki(null); });
      });
    }
    wrap.appendChild(body);
    const cta = el('div', 'fixed-cta');
    cta.appendChild(btn('btn', 'הבנתי, לתיקים', function () { store.set('kodkod.welcomed', true); go('cases'); }));
    root.append(wrap, cta);
  }

  /* ---------- Vermilion ---------- */

  const W = window.KodKodWiki;
  let wiki = null;             // אינדקס (נטען בפעם הראשונה שנכנסים)
  let wikiPage = null;         // נתיב הדף הפתוח, או null לעמוד הבית
  let wikiAnchor = null;
  let wikiStack = [];          // היסטוריה ל"חזרה"
  let wikiQuery = '';
  const R = window.KodKodRecall;
  let recall = null;           // { [נתיב דף]: [שאלות] } מתוך content/recall.md
  let review = null;           // חזרה יומית פתוחה: { queue, i, shown, first: {id: ידע?}, again: {} }
  const L = window.KodKodLeaders;
  let leaders = null;          // ציר הנהגה: נתונים מ-content/leaders.md, ושאלות שנבנו מהם (21.12)
  let leadersTab = 'time';
  const N = window.KodKodNotify;
  let wikiReady = false;       // הוויקי וכל השאלות נטענו
  let dailyAsk = null;         // לחצו על ההתראה היומית: מזהה השאלה שהופיעה בה (או '' אם לא הייתה)

  function openWiki(path, anchor) {
    review = null;
    if (screen === 'wiki' && (path !== wikiPage)) wikiStack.push(wikiPage);
    if (screen !== 'wiki') wikiStack = [];
    wikiPage = path; wikiAnchor = anchor || null;
    go('wiki');
  }

  function loadWiki() {
    if (wiki) return;
    wiki = 'loading';
    fetch('wiki/index.json', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (d) {
      wiki = W.buildIndex(d);
      if (screen === 'wiki') draw();
      return fetch('content/recall.md', { cache: 'no-store' }).then(function (r) { return r.ok ? r.text() : ''; });
    }).then(function (md) {
      if (typeof md !== 'string') return;
      recall = {};
      R.parse(md).forEach(function (sec) {
        const p = W.resolve(wiki, sec.page);
        if (!p) { if (DEV) console.warn('recall.md: אין דף בשם', sec.page); return; }
        sec.questions.forEach(function (q) { q.path = p.path; });
        recall[p.path] = (recall[p.path] || []).concat(sec.questions);
      });
      if (screen === 'wiki') draw();
      return fetch('content/leaders.md', { cache: 'no-store' }).then(function (r) { return r.ok ? r.text() : ''; });
    }).then(function (md) {
      if (!md || !L) return;
      const data = L.parse(md);
      if (DEV) L.check(data).forEach(function (x) { console.warn('leaders.md:', x); });
      leaders = { data: data, qs: L.questions(data) };
    }).catch(function () { if (wiki === 'loading') wiki = 'error'; }).then(function () {
      wikiReady = wiki !== 'error';
      mirrorQuestions();
      if (screen === 'wiki') draw();
    });
  }

  /* עיצוב "חי" של Vermilion (13.12): בית עם כותרת, נתונים וחזרה יומית; תיקיות כאריחים;
   * מסך תיקייה עם כרטיסי ערכים; דף ערך עם זמן קריאה, פס התקדמות, תוכן עניינים, ושרשרת "ממשיכים".
   * "נקרא" נשמר במכשיר (kodkod.wiki.read), וגם הערכים האחרונים שנפתחו (kodkod.wiki.recent).
   * תיקייה נפתחת כ-wikiPage = 'dir:' + שם, כך שהיא נכנסת להיסטוריה של "חזרה" כמו דף. */

  const READ_KEY = 'kodkod.wiki.read', RECENT_KEY = 'kodkod.wiki.recent';
  let wikiMeta = null; // לכל דף: תקציר, דקות קריאה, קישורים יוצאים ונכנסים (מחושב פעם אחת)

  function meta() {
    if (wikiMeta) return wikiMeta;
    wikiMeta = new Map();
    const LINKS = /\[\[([^\]|#]*?)(?:#[^\]|]*?)?(?:\\?\|[^\]]*)?\]\]/g;
    wiki.pages.forEach(function (p) {
      const txt = W.plain(p.content).trim();
      const words = txt ? txt.split(' ').length : 0;
      let snip = txt.slice(0, 120);
      if (txt.length > 120) snip = snip.replace(/\s\S*$/, '') + '…';
      const out = new Set();
      let m; LINKS.lastIndex = 0;
      while ((m = LINKS.exec(p.content))) {
        const d = m[1] && W.resolve(wiki, m[1]);
        if (d && d.path !== p.path) out.add(d.path);
      }
      wikiMeta.set(p.path, { snip: snip, min: Math.max(1, Math.round(words / 180)), words: words, out: out, inn: new Set() });
    });
    wikiMeta.forEach(function (m, path) { m.out.forEach(function (o) { wikiMeta.get(o).inn.add(path); }); });
    return wikiMeta;
  }
  function readMap() { return store.get(READ_KEY, {}); }
  function markRead(path) {
    const r = readMap();
    if (r[path]) return;
    r[path] = Date.now(); store.set(READ_KEY, r);
  }
  function pushRecent(path) {
    const r = store.get(RECENT_KEY, []).filter(function (x) { return x !== path; });
    r.unshift(path); store.set(RECENT_KEY, r.slice(0, 8));
  }
  const byHe = function (a, b) { return a.localeCompare(b, 'he', { numeric: true }); };
  const byTitle = function (a, b) { return byHe(a.title, b.title); };
  function folderNode(path) {
    let node = W.tree(wiki);
    String(path).split('/').filter(Boolean).forEach(function (seg) { node = node && node.folders[seg]; });
    return node || null;
  }
  function allPagesIn(node) {
    let out = node.pages.slice();
    Object.keys(node.folders).forEach(function (k) { out = out.concat(allPagesIn(node.folders[k])); });
    return out;
  }
  // צבע וסימן קבוע לכל תיקייה בבית (לפי הסדר), כדי שכל אחת תהיה מוכרת לעין
  const TINTS = ['green', 'amber', 'cyan', 'red', 'violet'];
  function tintOf(name) {
    const names = Object.keys(W.tree(wiki).folders).sort(byHe);
    const i = Math.max(0, names.indexOf(String(name).split('/')[0]));
    return { tint: TINTS[i % TINTS.length], code: (i + 1 < 10 ? '0' : '') + (i + 1) };
  }

  function drawWiki(root) {
    const wrap = el('div', 'screen wiki');
    loadWiki();
    if (wiki === 'loading' || !wiki) { wrap.appendChild(el('p', 'muted', 'טוען את Vermilion…')); root.appendChild(wrap); return; }
    if (wiki === 'error') {
      wrap.appendChild(el('p', 'muted', 'לא הצלחתי לטעון את Vermilion. (בפיתוח: python tools/build.py)'));
      root.appendChild(wrap); return;
    }
    if (dailyAsk !== null) {
      if (!wikiReady) { wrap.appendChild(el('p', 'muted', 'טוען את השאלה…')); root.appendChild(wrap); return; }
      startReview(dailyAsk); dailyAsk = null;
    }
    if (review) drawReview(wrap);
    else if (wikiPage === 'practice') drawPractice(wrap);
    else if (wikiPage === 'leaders') drawLeaders(wrap);
    else if (wikiPage === 'notify') drawNotify(wrap);
    else if (wikiPage && wikiPage.indexOf('dir:') === 0) drawWikiFolder(wrap, wikiPage.slice(4));
    else if (wikiPage) drawWikiPage(wrap);
    else drawWikiHome(wrap);
    wrap.appendChild(reportLink());
    root.appendChild(wrap);
  }

  // כרטיס ערך: כותרת, תקציר, ומה כבר עשית איתו (נקרא, שאלות)
  function pageButton(p, snippet, locked) {
    const b = btn('wiki-item' + (readMap()[p.path] ? ' read' : ''), null, function () { openWiki(p.path); });
    const m = meta().get(p.path);
    b.appendChild(el('span', 'wiki-title', p.title + (locked ? ' (נעול)' : '')));
    const s = snippet != null ? snippet : (locked ? 'ספוילר לתיק שעוד לא שיחקת.' : m.snip);
    if (s) b.appendChild(el('span', 'wiki-snippet', s));
    const foot = el('span', 'wiki-foot');
    if (!locked && m.words) foot.appendChild(el('span', null, m.min + ' דק׳'));
    const nq = locked ? 0 : questionsFor(p.path).length;
    if (nq) foot.appendChild(el('span', 'q', nq + ' שאלות'));
    if (readMap()[p.path]) foot.appendChild(el('span', 'ok', 'נקרא'));
    if (foot.childNodes.length) b.appendChild(foot);
    return b;
  }

  function wikiBar(label) {
    const top = el('div', 'bar');
    top.append(
      btn('', '› ' + (wikiStack.length && wikiStack[wikiStack.length - 1] ? 'חזרה' : 'Vermilion'), function () {
        wikiPage = wikiStack.length ? wikiStack.pop() : null; wikiAnchor = null; draw(); window.scrollTo(0, 0);
      }),
      btn('tag-btn', label || 'VERMILION', function () { wikiStack = []; wikiPage = null; draw(); window.scrollTo(0, 0); })
    );
    return top;
  }

  function drawWikiHome(wrap) {
    const pages = wiki.pages, read = readMap();
    const nRead = pages.filter(function (p) { return read[p.path]; }).length;
    const nQ = allQuestions().length;

    const hero = el('header', 'vm-hero');
    hero.appendChild(el('div', 'scan'));
    const t = el('h2', 'vermilion', 'VERMILION');
    t.dataset.text = 'VERMILION';
    hero.append(el('div', 'vm-kicker', 'ארכיון ידע · קודקוד'), t, el('div', 'sub', 'העז לדעת'));
    hero.appendChild(quoteBox());
    const stats = el('div', 'vm-stats');
    [[pages.length, 'ערכים'], [nRead, 'קראת'], [nQ, 'שאלות תרגול']].forEach(function (x) {
      const s = el('div', 'vm-stat');
      s.append(el('b', null, String(x[0])), el('span', null, x[1]));
      stats.appendChild(s);
    });
    hero.appendChild(stats);
    const bar = el('div', 'vm-progress'); const fill = el('i');
    fill.style.width = (pages.length ? Math.round(100 * nRead / pages.length) : 0) + '%';
    bar.appendChild(fill); hero.appendChild(bar);
    wrap.appendChild(hero);

    const sw = el('div', 'wiki-searchwrap');
    const search = el('input', 'wiki-search');
    search.type = 'search';
    search.placeholder = 'חיפוש בכל הערכים…';
    search.value = wikiQuery;
    search.dataset.keep = 'wiki-search';
    search.addEventListener('input', function () { wikiQuery = search.value; draw(); });
    sw.appendChild(search);
    wrap.appendChild(sw);

    if (W.norm(wikiQuery).length >= 2) {
      const res = W.search(wiki, wikiQuery, function (p) { return spoilerLocked(p.path); });
      wrap.appendChild(el('div', 'vm-label', res.length ? res.length + ' תוצאות' : 'לא נמצא כלום'));
      const list = el('div', 'wiki-cards');
      res.slice(0, 40).forEach(function (r) { list.appendChild(pageButton(r.page, r.snippet || null, r.locked)); });
      wrap.appendChild(list);
      return;
    }

    // שורת פעולה: חזרה יומית, המשך קריאה, ערך אקראי
    const row = el('div', 'vm-row');
    drawReviewBox(row);
    const recent = store.get(RECENT_KEY, []).map(function (x) { return wiki.byPath.get(x); }).filter(Boolean);
    const last = recent[0];
    if (last) {
      const c = btn('panel vm-action', null, function () { openWiki(last.path); });
      c.append(el('h3', null, read[last.path] ? 'קראת לאחרונה' : 'להמשיך לקרוא'), el('div', 'vm-action-title', last.title),
        el('span', 'muted small', W.displayFolder(last.folder).join(' › ')));
      row.appendChild(c);
    }
    if (nQ) {
      const st = store.get(RECALL_KEY, {});
      const known = allQuestions().filter(function (q) { return st[q.id] && st[q.id].b >= 2; }).length;
      const c = btn('panel vm-action vm-practice', null, function () { openWiki('practice'); });
      c.append(el('h3', null, 'תרגול'), el('div', 'vm-action-title', nQ + ' שאלות, מתי שבא לך'),
        el('span', 'muted small', known ? 'אתה שולט ב-' + known + ' מהן' : 'לפי תיק, או הכול מעורבב'));
      row.appendChild(c);
    }
    if (leaders) row.appendChild(leadersTile());
    const unread = pages.filter(function (p) { return !read[p.path] && !spoilerLocked(p.path) && meta().get(p.path).words > 30; });
    const pool = unread.length ? unread : pages.filter(function (p) { return !spoilerLocked(p.path); });
    if (pool.length) {
      const c = btn('panel vm-action vm-random', null, function () { openWiki(pool[Math.floor(Math.random() * pool.length)].path); });
      c.append(el('h3', null, 'ערך אקראי'), el('div', 'vm-action-title', 'תפתיע אותי'),
        el('span', 'muted small', unread.length ? 'מתוך ' + unread.length + ' שעוד לא קראת' : 'קראת הכול. כל הכבוד.'));
      row.appendChild(c);
    }
    wrap.appendChild(row);

    wrap.appendChild(el('div', 'vm-label', 'תיקים'));
    const root = W.tree(wiki);
    const grid = el('div', 'vm-folders');
    Object.keys(root.folders).sort(byHe).forEach(function (name) {
      const all = allPagesIn(root.folders[name]);
      const done = all.filter(function (p) { return read[p.path]; }).length;
      const tt = tintOf(name);
      const tile = btn('vm-folder tint-' + tt.tint, null, function () { openWiki('dir:' + name); });
      const subs = Object.keys(root.folders[name].folders).sort(byHe);
      tile.append(el('span', 'vm-code', tt.code), el('span', 'vm-fname', name),
        el('span', 'vm-fsub', subs.length ? subs.slice(0, 3).join(' · ') + (subs.length > 3 ? ' …' : '') : all.slice(0, 3).map(function (p) { return p.title; }).join(' · ')));
      const pr = el('span', 'vm-fprog'); const pf = el('i');
      pf.style.width = Math.round(100 * done / all.length) + '%';
      pr.appendChild(pf);
      tile.append(pr, el('span', 'vm-fcount', all.length + ' ערכים' + (done ? ' · ' + done + ' נקראו' : '')));
      grid.appendChild(tile);
    });
    wrap.appendChild(grid);
    if (root.pages.length) {
      wrap.appendChild(el('div', 'vm-label', 'עוד'));
      const list = el('div', 'wiki-cards');
      root.pages.slice().sort(byTitle).forEach(function (p) { list.appendChild(pageButton(p, null, spoilerLocked(p.path))); });
      wrap.appendChild(list);
    }
    if (wiki.generated) wrap.appendChild(el('p', 'muted small', 'עודכן: ' + new Date(wiki.generated).toLocaleDateString('he-IL')));
    // ביצת פסחא (Maul 13.12): 10 לחיצות על המילה פותחות סרטון, בדיוק מדקה 2:00
    const motto = el('div', 'vm-motto', 'INFESTISSUMAM');
    let taps = 0, tapT = 0;
    motto.addEventListener('click', function () {
      const now = Date.now();
      taps = now - tapT < 1500 ? taps + 1 : 1; tapT = now;
      if (taps >= 10) { taps = 0; window.open('https://www.youtube.com/watch?v=FHL1606_TP4&t=120s', '_blank', 'noopener'); }
    });
    wrap.appendChild(motto);
  }

  /* משפט מתחלף בראש הבית, כמו במסך הפתיחה של ערפל (Maul 13.12). אותו מקור: "שונות/משפטים.md" בכספת,
   * שמועתק ל-arafel/lib/sentences.md (tools/sync_arafel.py, רץ גם ב-make_site). לחיצה = משפט אחר. */
  let QUOTES = null, quoteI = -1;
  function nextQuote() {
    if (!QUOTES || !QUOTES.length) return;
    let i = Math.floor(Math.random() * QUOTES.length);
    if (QUOTES.length > 1 && i === quoteI) i = (i + 1) % QUOTES.length;
    quoteI = i;
  }
  function quoteBox() {
    const f = el('figure', 'vm-quote');
    f.tabIndex = 0; f.setAttribute('role', 'button'); f.setAttribute('aria-label', 'משפט. לחיצה: משפט אחר');
    const bq = el('blockquote'); bq.dir = 'auto'; f.appendChild(bq);
    const show = function () {
      if (!QUOTES || !QUOTES.length) { f.hidden = true; return; }
      if (quoteI < 0) nextQuote();
      f.hidden = false; bq.textContent = QUOTES[quoteI];
      f.classList.remove('in'); void f.offsetWidth; f.classList.add('in');
    };
    const other = function () { nextQuote(); show(); };
    f.addEventListener('click', other);
    f.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); other(); } });
    if (QUOTES) show();
    else {
      f.hidden = true;
      QUOTES = [];
      fetch('arafel/lib/sentences.md', { cache: 'no-store' }).then(function (r) { return r.ok ? r.text() : ''; }).then(function (md) {
        QUOTES = md.replace(/\r/g, '').split('\n').map(function (l) { return l.trim().replace(/^[-*]\s+/, '').replace(/^["“”״]+|["“”״]+$/g, '').trim(); }).filter(Boolean);
        if (f.isConnected) show();
      }).catch(function () {});
    }
    return f;
  }

  function drawWikiFolder(wrap, path) {
    wrap.appendChild(wikiBar());
    const node = folderNode(path);
    if (!node) { wrap.appendChild(el('p', 'muted', 'התיקייה לא נמצאה.')); return; }
    const tt = tintOf(path), segs = path.split('/');
    const head = el('header', 'vm-fhead tint-' + tt.tint);
    head.append(el('span', 'vm-code', 'תיק ' + tt.code), el('h2', null, segs[segs.length - 1]));
    const all = allPagesIn(node), read = readMap();
    const done = all.filter(function (p) { return read[p.path]; }).length;
    head.appendChild(el('div', 'sub', all.length + ' ערכים · קראת ' + done));
    wrap.appendChild(head);
    function section(n, title) {
      if (n.pages.length) {
        if (title) wrap.appendChild(el('div', 'vm-label', title));
        const list = el('div', 'wiki-cards');
        n.pages.slice().sort(byTitle).forEach(function (p) { list.appendChild(pageButton(p, null, spoilerLocked(p.path))); });
        wrap.appendChild(list);
      }
      Object.keys(n.folders).sort(byHe).forEach(function (k) { section(n.folders[k], (title ? title + ' › ' : '') + k); });
    }
    section(node, '');
  }

  function drawWikiPage(wrap) {
    const p = wiki.byPath.get(wikiPage);
    wrap.appendChild(wikiBar());
    if (!p) { wrap.appendChild(el('p', 'muted', 'הדף לא נמצא. אולי הוא הוסר או שונה שמו בוויקי.')); return; }

    const segs = W.displayFolder(p.folder);
    const crumbs = el('div', 'crumbs');
    segs.forEach(function (s, i) {
      if (i) crumbs.appendChild(document.createTextNode(' › '));
      const full = segs.slice(0, i + 1).join('/');
      crumbs.appendChild(btn('crumb', s, function () { openWiki('dir:' + full); }));
    });
    const tt = tintOf(segs[0] || '');
    const head = el('header', 'vm-phead tint-' + tt.tint);
    head.append(crumbs, el('h2', null, p.title));
    wrap.appendChild(head);

    if (spoilerLocked(p.path)) {
      const box = el('div', 'panel warn spoiler');
      box.appendChild(el('h3', null, 'ספוילר'));
      box.appendChild(el('p', null, 'הדף הזה חושף קרב מתיק שעוד לא שיחקת. מומלץ לשחק קודם.'));
      box.appendChild(btn('btn ghost', 'לפתוח בכל זאת', function () {
        const open = store.get('kodkod.spoilerOpen', []);
        open.push(p.path); store.set('kodkod.spoilerOpen', open); mirrorQuestions(); draw();
      }));
      wrap.appendChild(box);
      return;
    }

    const art = el('article', 'prose wiki-content');
    art.innerHTML = W.render(p.content, wiki, p);
    if (!art.textContent.trim() && !art.querySelector('img')) {
      wrap.appendChild(el('p', 'muted', 'הדף הזה עוד ריק בוויקי. הוא יתמלא בעדכון הבא.'));
      return;
    }
    pushRecent(p.path);
    const m = meta().get(p.path), qs = questionsFor(p.path);
    const info = el('div', 'vm-meta');
    info.appendChild(el('span', null, m.min + ' דק׳ קריאה'));
    if (qs.length) info.appendChild(el('span', 'q', Math.min(4, qs.length) + ' שאלות בסוף'));
    if (readMap()[p.path]) info.appendChild(el('span', 'ok', 'נקרא'));
    head.appendChild(info);

    // קישורים פנימיים נשארים באפליקציה, חיצוניים נפתחים בלשונית חדשה
    art.addEventListener('click', function (ev) {
      const a = ev.target.closest('a');
      if (!a) return;
      if (a.dataset.wiki) { ev.preventDefault(); openWiki(a.dataset.wiki, a.dataset.anchor); }
    });
    art.querySelectorAll('a[href^="http"]').forEach(function (a) { a.target = '_blank'; a.rel = 'noopener'; });
    const hs = art.querySelectorAll('h1,h2,h3,h4,h5,h6');
    hs.forEach(function (h) { h.id = 'h-' + W.norm(h.textContent); });
    // הפסקה הראשונה גדולה קצת יותר, כמו פתיח של כתבה
    const first = art.querySelector(':scope > p');
    if (first && first === art.firstElementChild) first.classList.add('lead');

    const body = el('div', 'vm-body');
    const tocH = Array.prototype.filter.call(hs, function (h) { return /^H[1-3]$/.test(h.tagName) && h.textContent.trim(); });
    if (tocH.length >= 3) {
      const toc = el('nav', 'vm-toc');
      toc.appendChild(el('div', 'vm-label', 'בערך הזה'));
      tocH.forEach(function (h) {
        toc.appendChild(btn('toc-' + h.tagName.toLowerCase(), h.textContent, function () { h.scrollIntoView({ block: 'start', behavior: 'smooth' }); }));
      });
      body.appendChild(toc);
    }
    body.appendChild(art);
    wrap.appendChild(body);
    drawQuiz(wrap, p);
    drawNext(wrap, p);

    // פס התקדמות בראש המסך, ו"נקרא" כשמגיעים לסוף הערך
    const prog = el('div', 'read-progress'); const pi = el('i'); prog.appendChild(pi);
    wrap.appendChild(prog);
    const onScroll = function () {
      if (!art.isConnected) { window.removeEventListener('scroll', onScroll); return; }
      const r = art.getBoundingClientRect();
      const done = Math.min(1, Math.max(0, (window.innerHeight - r.top) / Math.max(1, r.height)));
      pi.style.width = (done * 100).toFixed(1) + '%';
      if (r.bottom < window.innerHeight + 40) markRead(p.path);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    setTimeout(onScroll, 0);

    if (wikiAnchor) {
      setTimeout(function () {
        const target = art.querySelector('[id="h-' + W.norm(wikiAnchor).replace(/"/g, '') + '"]');
        if (target) target.scrollIntoView({ block: 'start' });
      }, 0);
    }
  }

  // סוף ערך: הבא והקודם באותה תיקייה, וערכים שמקושרים אליו או ממנו
  function drawNext(wrap, p) {
    const sib = wiki.pages.filter(function (x) { return x.folder === p.folder; }).sort(byTitle);
    const i = sib.indexOf(p);
    const nav = el('div', 'vm-next');
    if (i > 0) {
      const b = btn('vm-sib', null, function () { openWiki(sib[i - 1].path); });
      b.append(el('span', 'muted small', '› הקודם'), el('span', null, sib[i - 1].title));
      nav.appendChild(b);
    } else nav.appendChild(el('span'));
    if (i < sib.length - 1) {
      const b = btn('vm-sib next', null, function () { openWiki(sib[i + 1].path); });
      b.append(el('span', 'muted small', 'הבא ‹'), el('span', null, sib[i + 1].title));
      nav.appendChild(b);
    }
    wrap.appendChild(nav);
    const m = meta().get(p.path);
    const rel = [];
    m.out.forEach(function (x) { rel.push(x); });
    m.inn.forEach(function (x) { if (rel.indexOf(x) === -1) rel.push(x); });
    const relPages = rel.map(function (x) { return wiki.byPath.get(x); }).filter(function (x) { return x && x !== sib[i - 1] && x !== sib[i + 1]; }).slice(0, 6);
    if (relPages.length) {
      wrap.appendChild(el('div', 'vm-label', 'קשור לזה'));
      const list = el('div', 'wiki-cards');
      relPages.forEach(function (x) { list.appendChild(pageButton(x, null, spoilerLocked(x.path))); });
      wrap.appendChild(list);
    }
  }

  /* ---------- זכירה: "בדוק את עצמך" בסוף ערך, וחזרה יומית ----------
   * src/recall.js (התזמון), content/recall.md (השאלות; Maul מאשר כל שאלה עם [x]).
   * שאלות שלא אושרו מופיעות רק ב-?dev=1, עם תג "טיוטה". ההתקדמות במכשיר: kodkod.recall.v1. */

  const RECALL_KEY = 'kodkod.recall.v1';
  function questionsFor(path) {
    return ((recall && recall[path]) || []).filter(function (q) { return q.approved || DEV; });
  }
  function allQuestions() {
    const out = [];
    if (!recall) return out;
    Object.keys(recall).forEach(function (path) {
      if (!spoilerLocked(path)) questionsFor(path).forEach(function (q) { out.push(q); });
    });
    return out;
  }

  // כרטיס אחד: שאלה, "הצג תשובה", ואז ידעתי / לא ידעתי
  function card(q, shown, onShow, onGrade, extra) {
    const c = el('div', 'recall-card');
    const qq = el('p', 'recall-q', q.q);
    if (!q.approved) qq.prepend(el('span', 'badge', 'טיוטה'), ' ');
    c.appendChild(qq);
    if (!shown) {
      c.appendChild(el('p', 'muted small', 'נסה לענות בראש, ורק אז תציג.'));
      c.appendChild(btn('btn ghost small', 'הצג תשובה', onShow));
      return c;
    }
    const a = el('div', 'recall-a prose');
    a.innerHTML = W.render(q.a, wiki, wiki.byPath.get(q.path));
    a.addEventListener('click', function (ev) {
      const l = ev.target.closest('a');
      if (l && l.dataset.wiki) { ev.preventDefault(); review = null; openWiki(l.dataset.wiki, l.dataset.anchor); }
    });
    c.appendChild(a);
    if (onGrade) {
      const row = el('div', 'recall-grade');
      row.append(btn('btn small', 'ידעתי', function () { onGrade(true); }),
        btn('btn ghost small', 'לא ידעתי', function () { onGrade(false); }));
      c.appendChild(row);
    }
    if (extra) c.appendChild(extra);
    return c;
  }

  const quizShown = {}, quizGraded = {};
  function drawQuiz(wrap, p) {
    const qs = questionsFor(p.path).slice(0, 4); // עד 4 (Maul ביקש עוד שאלות במלחמות, 13.12)
    if (!qs.length) return;
    const box = el('section', 'panel recall');
    box.appendChild(el('h3', null, 'בדוק את עצמך'));
    // כל שאלה מתעדכנת במקום, בלי לצייר את כל הדף מחדש (ציור מלא הקפיץ את המסך, Maul 13.12)
    function slot(q) {
      if (quizGraded[q.id] !== undefined) {
        const done = card(q, true, null, null);
        const c = store.get(RECALL_KEY, {})[q.id];
        const n = c ? c.due - R.today() : 1;
        done.appendChild(el('p', 'muted small', 'השאלה תחזור אליך ' + (n <= 1 ? 'מחר' : 'בעוד ' + n + ' ימים') + ' בחזרה היומית.'));
        return done;
      }
      const redo = function () { const old = node; node = slot(q); old.replaceWith(node); };
      let node = card(q, quizShown[q.id], function () { quizShown[q.id] = true; redo(); }, function (knew) {
        const st = store.get(RECALL_KEY, {});
        R.grade(st, q.id, knew, R.today(), true);
        store.set(RECALL_KEY, st);
        quizGraded[q.id] = knew;
        redo();
      });
      return node;
    }
    qs.forEach(function (q) { box.appendChild(slot(q)); });
    wrap.appendChild(box);
    // מי שהגיע לסוף הערך קרא אותו: השאלות נכנסות לחזרה היומית (מחר), גם אם לא ענה עליהן עכשיו
    const enroll = function () {
      const st = store.get(RECALL_KEY, {});
      R.enroll(st, qs.filter(function (q) { return q.approved || DEV; }).map(function (q) { return q.id; }), R.today());
      store.set(RECALL_KEY, st);
    };
    const seen = function () {
      if (!box.isConnected) { window.removeEventListener('scroll', seen); return; }
      if (box.getBoundingClientRect().top < window.innerHeight) { enroll(); window.removeEventListener('scroll', seen); }
    };
    window.addEventListener('scroll', seen, { passive: true });
    setTimeout(seen, 0);
  }

  function drawReviewBox(wrap) {
    const qs = allQuestions().concat(leaderQs());
    if (!qs.length) return;
    const st = store.get(RECALL_KEY, {});
    const ids = qs.map(function (q) { return q.id; });
    const day = R.today();
    const due = R.dueToday(st, ids, day);
    const box = el('div', 'panel recall-home');
    if (due.length) {
      box.appendChild(el('h3', null, 'חזרה יומית'));
      box.appendChild(el('span', 'big', String(due.length)));
      box.appendChild(el('p', null, due.length === 1 ? 'שאלה אחת מחכה לך, ממה שקראת ותרגלת.' : 'שאלות מחכות לך, ממה שקראת ותרגלת.'));
      box.appendChild(btn('btn small', 'להתחיל', function () { startReview(); draw(); window.scrollTo(0, 0); }));
    } else {
      box.appendChild(el('h3', null, 'חזרה יומית'));
      const n = R.nextIn(st, ids, day);
      if (n === null) {
        box.appendChild(el('p', 'muted small', 'בסוף חלק מהערכים יש שאלות קצרות. מה שתקרא יחזור אליך כאן לחזרה יומית, כדי שלא תשכח.'));
      } else {
        box.appendChild(el('p', 'muted small', 'אין חזרה היום. ' + (n <= 1 ? 'החזרה הבאה מחר.' : 'החזרה הבאה בעוד ' + n + ' ימים.')));
      }
    }
    if (N.SERVER || DEV) {
      const d = daily();
      box.appendChild(btn('daily-link', d ? 'התראה כל יום ב-' + hourText(d.hour) + ' ›' : 'לקבל שאלה בהתראה כל יום ›', function () { dailyMsg = ''; openWiki('notify'); }));
    }
    wrap.appendChild(box);
  }

  // פותח את החזרה של היום. firstId = השאלה שהופיעה בהתראה: היא ראשונה, גם אם היא אקראית ולא מחכה היום
  function startReview(firstId) {
    const byId = {};
    allQuestions().concat(leaderQs()).forEach(function (q) { byId[q.id] = q; });
    const ids = R.dueToday(store.get(RECALL_KEY, {}), Object.keys(byId), R.today()).filter(function (id) { return id !== firstId; });
    if (byId[firstId]) ids.unshift(firstId);
    review = ids.length ? { queue: ids.map(function (id) { return byId[id]; }), i: 0, shown: false, first: {}, again: {} } : null;
  }

  /* ---------- התראה יומית (23.12, Maul) ----------
   * src/notify.js (בחירת השאלה וההרשמה), sw.js (מציג את ההתראה), notify-server/ (שולח בשעה שנבחרה).
   * ההגדרה במכשיר: kodkod.daily = { hour, tz, endpoint, at }. אין = כבוי. */

  const DAILY_KEY = 'kodkod.daily';
  let dailyMsg = '', dailyBusy = false;
  function daily() { return store.get(DAILY_KEY, null); }
  function hourText(h) { return pad(h) + ':00'; }
  function quiet() { /* בלי העותק: ההתראה תציג נוסח כללי */ }
  function mirrorState(st) { if (daily()) N.put('state', st).catch(quiet); }
  function mirrorQuestions() {
    if (!wikiReady || DEV || !daily()) return;
    // "סדר לפי הסדר" לא מתאים להתראה: צריך לראות את השמות
    const qs = allQuestions().concat(leaderQs()).filter(function (q) { return q.kind !== 'order'; });
    N.put('questions', qs.map(function (q) { return { id: q.id, q: N.text(q.q) }; })).catch(quiet);
    mirrorState(store.get(RECALL_KEY, {}));
  }

  // 'ok' | 'install' (אייפון: רק מהאפליקציה במסך הבית) | 'none' (הדפדפן לא תומך) | 'blocked'
  function dailySupport() {
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
    const installed = navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
    if (ios && !installed) return 'install';
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window) || !window.indexedDB) return 'none';
    return Notification.permission === 'denied' ? 'blocked' : 'ok';
  }
  function swReady() {
    return Promise.race([navigator.serviceWorker.ready, new Promise(function (ok, no) { setTimeout(function () { no(new Error('sw')); }, 10000); })]);
  }
  function dailyDo(p, done) {
    dailyBusy = true; dailyMsg = ''; draw();
    p.then(function () { dailyMsg = done; }, function (e) {
      if (window.console) console.warn('daily', e);
      dailyMsg = e.message === 'denied' ? 'לא התקבל אישור להתראות, אז לא הופעל כלום.'
        : e.status === 429 ? 'אפשר לשלוח ניסיון פעם בדקה. חכה רגע ונסה שוב.'
        : e.where === 'server' && !navigator.onLine ? 'אין חיבור לאינטרנט. התחבר ונסה שוב.'
        : e.where === 'server' ? 'לא הצלחתי להגיע לשרת ההתראות. ייתכן שסינון תוכן ברשת הזאת חוסם אותו. נסה מרשת אחרת.'
        : e.where === 'push' ? 'הדפדפן לא הצליח להירשם להתראות. נסה שוב, או בדפדפן אחר.'
        : 'השרת ענה בשגיאה (' + (e.status || e.message) + '). נסה שוב עוד מעט.';
    }).then(function () { dailyBusy = false; if (screen === 'wiki') draw(); });
  }
  function dailyOn(hour) {
    // בקשת האישור חייבת להיות הדבר הראשון אחרי הלחיצה (אייפון)
    return Promise.resolve(Notification.requestPermission()).then(function (p) {
      if (p !== 'granted') throw new Error('denied');
      return swReady();
    }).then(function (reg) { return N.register(reg, hour, (daily() || {}).endpoint); })
      .then(function (s) { store.set(DAILY_KEY, s); mirrorQuestions(); });
  }
  function dailyOff() {
    const d = daily();
    store.set(DAILY_KEY, null);
    // ביטול במכשיר קודם: גם אם השרת לא זמין לא יגיעו עוד התראות, והוא ימחק את הכתובת כשינסה לשלוח
    return swReady().then(function (reg) { return reg.pushManager.getSubscription(); })
      .then(function (sub) { return sub && sub.unsubscribe(); })
      .then(function () { return N.api('/unsubscribe', { endpoint: d.endpoint }).catch(quiet); });
  }
  // בכל כניסה: אם הדפדפן החליף את הכתובת, או שהקורא עבר אזור זמן, מעדכנים את השרת
  function dailySync() {
    const d = daily();
    if (!d || !N.SERVER || dailySupport() !== 'ok' || Notification.permission !== 'granted') return;
    swReady().then(function (reg) {
      return reg.pushManager.getSubscription().then(function (sub) {
        if (sub && sub.endpoint === d.endpoint && d.tz === N.zone() && Date.now() - d.at < 7 * 86400000) return;
        return N.register(reg, d.hour, d.endpoint).then(function (s) { if (daily()) store.set(DAILY_KEY, s); });
      });
    }).catch(quiet);
  }
  // לחיצה על ההתראה נרשמת ע"י sw.js. קוראים אותה בכניסה, בחזרה לחלון, וכשה-sw מודיע
  function dailyTap() {
    if (!window.indexedDB || !('serviceWorker' in navigator)) return Promise.resolve(false);
    return N.take('tap').then(function (t) {
      if (!t || Date.now() - t.at > 120000) return false;
      review = null; wikiStack = []; wikiPage = null; wikiAnchor = null; dailyAsk = t.id || '';
      return true;
    }).catch(function () { return false; });
  }

  function drawNotify(wrap) {
    wrap.appendChild(wikiBar());
    const head = el('header', 'vm-fhead tint-amber');
    head.append(el('span', 'vm-code', 'תזכורת'), el('h2', null, 'שאלה יומית בהתראה'),
      el('div', 'sub', 'פעם ביום, בשעה שתבחר, תגיע שאלה אחת מהחזרה היומית שלך. לחיצה עליה פותחת את החזרה.'));
    if (dailyMsg || dailyBusy) head.style.animation = 'none'; // לא להבהב אחרי כל לחיצה
    wrap.appendChild(head);
    const box = el('section', 'panel daily'), can = dailySupport(), d = daily();
    if (can === 'install') {
      box.append(el('h3', null, 'באייפון צריך קודם להתקין'), el('p', null, 'אפל מרשה התראות רק לאתר שנמצא במסך הבית:'));
      const ol = el('ol');
      ['לחץ על כפתור השיתוף של הדפדפן (ריבוע עם חץ למעלה).', 'בחר "הוסף למסך הבית".', 'פתח את קודקוד מהאייקון החדש, ובבית של Vermilion הפעל את ההתראה.']
        .forEach(function (x) { ol.appendChild(el('li', null, x)); });
      box.append(ol, el('p', 'muted small', 'שים לב: ההתקדמות שצברת בדפדפן לא עוברת לאפליקציה המותקנת. צריך iOS 16.4 ומעלה.'));
      wrap.appendChild(box); return;
    }
    if (can === 'none') {
      box.appendChild(el('p', null, 'הדפדפן הזה לא תומך בהתראות. אם פתחת את קודקוד מתוך אפליקציה אחרת, כמו וואטסאפ, פתח אותו ב-Chrome.'));
      wrap.appendChild(box); return;
    }
    if (can === 'blocked') {
      box.append(el('h3', null, 'ההתראות חסומות'), el('p', null, 'חסמת התראות מקודקוד בעבר. אפשר לפתוח אותן בהגדרות של המכשיר או של הדפדפן, תחת "התראות", ואז לחזור לכאן.'));
      wrap.appendChild(box); return;
    }
    const lab = el('label', 'daily-hour', 'באיזו שעה?');
    const sel = el('select');
    for (let h = 0; h < 24; h++) { const o = el('option', null, hourText(h)); o.value = h; sel.appendChild(o); }
    sel.value = d ? d.hour : 20;
    sel.disabled = dailyBusy;
    lab.appendChild(sel);
    box.appendChild(lab);
    const row = el('div', 'recall-grade');
    const add = function (cls, text, fn) { const b = btn(cls, text, fn); b.disabled = dailyBusy; row.appendChild(b); };
    if (d) {
      sel.addEventListener('change', function () { const h = Number(sel.value); dailyDo(dailyOn(h), 'עודכן: כל יום ב-' + hourText(h) + '.'); });
      add('btn small', 'שלח לי אחת עכשיו', function () { dailyDo(N.api('/test', { endpoint: d.endpoint }), 'נשלחה. היא אמורה להגיע תוך כמה שניות.'); });
      add('btn ghost small', 'לכבות', function () { dailyDo(dailyOff(), 'כבוי. לא יגיעו עוד התראות.'); });
    } else {
      add('btn small', dailyBusy ? 'רגע…' : 'להפעיל', function () { const h = Number(sel.value); dailyDo(dailyOn(h), 'מופעל. השאלה הבאה ב-' + hourText(h) + '.'); });
    }
    box.appendChild(row);
    const msg = el('p', 'daily-msg', dailyMsg); msg.setAttribute('role', 'status');
    box.append(msg, el('p', 'muted small', 'השרת שומר רק את כתובת ההתראות של המכשיר, השעה ואזור הזמן. השאלה נבחרת אצלך במכשיר, ומה שלמדת לא נשלח לשום מקום.'));
    wrap.appendChild(box);
  }

  /* ---------- תרגול: מסך נפרד, מתי שרוצים (13.12, Maul: "תבנה להם ממשק") ----------
   * בוחרים תיק (או הכול, או "מה שלא ידעתי"), ומקבלים סבב של עד 10 שאלות:
   * קודם מה שלא ידעת, אחר כך שאלות שעוד לא ראית, ואז החלשות. הציון נשמר באותה התקדמות של החזרה היומית. */
  const PRACTICE_N = 10;
  function qFolder(q) { const p = wiki.byPath.get(q.path); return p ? (W.displayFolder(p.folder)[0] || 'עוד') : 'עוד'; }
  function qLevel(st, q) { const c = st[q.id]; return !c || !c.n ? 'new' : c.b === 0 ? 'weak' : c.b >= 2 ? 'known' : 'mid'; }
  function startPractice(pick, title, src) {
    const st = store.get(RECALL_KEY, {});
    const pool = (src ? src() : allQuestions()).filter(pick);
    const rank = { weak: 0, new: 1, mid: 2, known: 3 };
    pool.forEach(function (q) { q._r = rank[qLevel(st, q)] + Math.random() * 1.5; });
    pool.sort(function (a, b) { return a._r - b._r; });
    const queue = pool.slice(0, PRACTICE_N);
    for (let i = queue.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = queue[i]; queue[i] = queue[j]; queue[j] = t; }
    review = { queue: queue, i: 0, shown: false, first: {}, again: {}, practice: true, pick: pick, title: title, src: src };
    draw(); window.scrollTo(0, 0);
  }
  function drawPractice(wrap) {
    wrap.appendChild(wikiBar());
    const qs = allQuestions(), st = store.get(RECALL_KEY, {});
    const head = el('header', 'vm-fhead tint-amber');
    head.append(el('span', 'vm-code', 'מטווח'), el('h2', null, 'תרגול'),
      el('div', 'sub', 'שליפה מהראש היא מה שגורם לזכור. קודם עונים בראש, ורק אז מציגים את התשובה.'));
    wrap.appendChild(head);
    if (!qs.length) { wrap.appendChild(el('p', 'muted', 'עוד אין שאלות מאושרות.')); return; }
    const count = function (list) {
      const c = { new: 0, weak: 0, mid: 0, known: 0 };
      list.forEach(function (q) { c[qLevel(st, q)]++; });
      return c;
    };
    const all = count(qs);
    const stats = el('div', 'vm-stats practice-stats');
    [[all.known, 'שולט', 'ok'], [all.mid, 'בדרך', ''], [all.weak, 'לחזק', 'q'], [all.new, 'חדשות', '']].forEach(function (x) {
      const s = el('div', 'vm-stat ' + x[2]);
      s.append(el('b', null, String(x[0])), el('span', null, x[1]));
      stats.appendChild(s);
    });
    wrap.appendChild(stats);
    // פס צבעוני: כמה מכל רמה
    const mbar = el('div', 'mastery');
    ['known', 'mid', 'weak', 'new'].forEach(function (k) { const i = el('i', k); i.style.flex = all[k] || 0; mbar.appendChild(i); });
    wrap.appendChild(mbar);

    const row = el('div', 'vm-row');
    const mix = btn('panel vm-action', null, function () { startPractice(function () { return true; }, 'הכול'); });
    mix.append(el('h3', null, 'הכול מעורבב'), el('div', 'vm-action-title', 'סבב של ' + Math.min(PRACTICE_N, qs.length)),
      el('span', 'muted small', 'מכל התיקים, קודם מה שחלש'));
    row.appendChild(mix);
    if (all.weak) {
      const w = btn('panel vm-action vm-weak', null, function () { startPractice(function (q) { return qLevel(store.get(RECALL_KEY, {}), q) === 'weak'; }, 'מה שלא ידעתי'); });
      w.append(el('h3', null, 'מה שלא ידעתי'), el('div', 'vm-action-title', all.weak + ' שאלות'), el('span', 'muted small', 'רק מה שפספסת בפעם האחרונה'));
      row.appendChild(w);
    }
    if (leaders) row.appendChild(leadersTile());
    wrap.appendChild(row);

    wrap.appendChild(el('div', 'vm-label', 'לפי תיק'));
    const groups = {};
    qs.forEach(function (q) { const f = qFolder(q); (groups[f] = groups[f] || []).push(q); });
    const grid = el('div', 'vm-folders');
    Object.keys(groups).sort(byHe).forEach(function (name) {
      const list = groups[name], c = count(list), tt = tintOf(name);
      const tile = btn('vm-folder tint-' + tt.tint, null, function () { startPractice(function (q) { return qFolder(q) === name; }, name); });
      const pages = {}; list.forEach(function (q) { pages[q.path] = 1; });
      tile.append(el('span', 'vm-code', tt.code), el('span', 'vm-fname', name),
        el('span', 'vm-fsub', Object.keys(pages).map(function (x) { return wiki.byPath.get(x).title; }).slice(0, 3).join(' · ')));
      const pr = el('span', 'vm-fprog'); const pf = el('i');
      pf.style.width = Math.round(100 * c.known / list.length) + '%';
      pr.appendChild(pf);
      tile.append(pr, el('span', 'vm-fcount', list.length + ' שאלות · שולט ב-' + c.known));
      grid.appendChild(tile);
    });
    wrap.appendChild(grid);
  }

  function drawReview(wrap) {
    const top = el('div', 'bar');
    top.append(btn('', '› Vermilion', function () { review = null; draw(); window.scrollTo(0, 0); }),
      el('span', 'muted small', review.practice ? 'תרגול · ' + review.title : 'חזרה יומית'));
    wrap.appendChild(top);
    const r = review;
    if (r.i >= r.queue.length) {
      const ids = Object.keys(r.first);
      const knew = ids.filter(function (id) { return r.first[id]; }).length;
      const box = el('div', 'panel recall');
      box.appendChild(el('h3', null, r.practice ? 'סיימת סבב' : 'סיימת להיום'));
      box.appendChild(el('div', 'vm-score', knew + ' / ' + ids.length));
      box.appendChild(el('p', null, 'ידעת ' + knew + ' מתוך ' + ids.length + ' בפעם הראשונה. ' +
        (r.practice ? 'מה שלא ידעת יחזור אליך מחר בחזרה היומית.' : 'מה שידעת יחזור בעוד כמה ימים, ומה שלא, מחר.')));
      const row = el('div', 'recall-grade');
      if (r.practice) {
        row.append(btn('btn small', 'עוד סבב', function () { startPractice(r.pick, r.title, r.src); }),
          btn('btn ghost small', 'חזרה לתרגול', function () { review = null; draw(); window.scrollTo(0, 0); }));
      } else row.appendChild(btn('btn small', 'חזרה ל-Vermilion', function () { review = null; draw(); window.scrollTo(0, 0); }));
      box.appendChild(row);
      wrap.appendChild(box);
      return;
    }
    const q = r.queue[r.i];
    const p = q.path ? wiki.byPath.get(q.path) : null;
    const dots = el('div', 'review-count');
    r.queue.forEach(function (x, k) { dots.appendChild(el('i', k < r.i ? 'done' : k === r.i ? 'now' : null)); });
    wrap.append(dots, el('p', 'muted small', (r.i + 1) + ' / ' + r.queue.length + (p ? ' · ' + p.title : q.leaders ? ' · ציר הנהגה' : '')));
    const again = p ? btn('btn ghost small recall-reread', 'לקרוא שוב את "' + p.title + '"', function () { review = null; openWiki(p.path); })
      : q.leaders ? btn('btn ghost small recall-reread', 'לפתוח את ציר ההנהגה', function () { review = null; leadersTab = q.role; openWiki('leaders'); }) : null;
    wrap.appendChild((q.kind === 'order' ? orderCard : card)(q, r.shown, function () { r.shown = true; draw(); }, function (knew) {
      // רק הניסיון הראשון היום קובע מתי השאלה תחזור. מה שלא ידעת חוזר עוד פעם בסוף החזרה (פעם אחת).
      if (!(q.id in r.first)) {
        r.first[q.id] = knew;
        const st = store.get(RECALL_KEY, {}), day = R.today(), c = st[q.id];
        // בתרגול חופשי: "לא ידעתי" = חוזר מחר. "ידעתי" משנה את התזמון רק אם השאלה ממילא הגיעה לחזרה,
        // או שזו הפעם הראשונה (אז היא נכנסת לחזרה היומית). תרגול מוקדם לא מקפיץ שאלה ל-75 יום.
        // כך גם שאלה אקראית מההתראה היומית, שעוד לא הגיע זמנה.
        if (!knew || !c || c.due <= day) R.grade(st, q.id, knew, day, !c);
        else c.n = (c.n || 0) + 1;
        store.set(RECALL_KEY, st);
      }
      if (!knew && !r.again[q.id]) { r.again[q.id] = true; r.queue.push(q); }
      r.i++; r.shown = false; draw(); window.scrollTo(0, 0);
    }, r.shown ? again : null));
  }

  /* ---------- ציר הנהגה: נשיאים, ראשי ממשלה ורמטכ"לים (21.12, Maul) ----------
   * src/leaders.js (הנתונים והשאלות), content/leaders.md (הרשימות, התקופות והאירועים).
   * שלושה דברים במסך אחד: ציר זמן משותף לפי תקופות (כל רשימה עוזרת לזכור את השתיים האחרות),
   * רשימות פשוטות, ותרגול שליפה. שאלה שענית עליה פעם אחת נכנסת לחזרה היומית, כמו שאלות הוויקי. */

  function leaderQs() { return leaders ? leaders.qs : []; }
  // דף בוויקי לאדם: לפי מספר בתיקייה של התפקיד ("(5) יצחק רבין"), רק אם יש בו תוכן
  function leaderPage(role, n) {
    if (!wiki || !wiki.pages) return null;
    const f = L.ROLES[role].folder, pre = '(' + n + ')';
    return wiki.pages.find(function (p) {
      return String(p.folder).split('/').pop() === f && p.title.indexOf(pre) === 0 && meta().get(p.path).words > 20;
    }) || null;
  }
  function leaderName(role, t, cls) {
    const pg = leaderPage(role, t.n);
    const b = pg ? btn('ldr-name link ' + (cls || ''), t.name, function () { openWiki(pg.path); }) : el('span', 'ldr-name ' + (cls || ''), t.name);
    return b;
  }
  function leadersTile() {
    const qs = leaderQs(), st = store.get(RECALL_KEY, {});
    const known = qs.filter(function (q) { return st[q.id] && st[q.id].b >= 2; }).length;
    const c = btn('panel vm-action vm-leaders', null, function () { openWiki('leaders'); });
    c.append(el('h3', null, 'ציר הנהגה'), el('div', 'vm-action-title', 'נשיאים, ראשי ממשלה ורמטכ"לים'),
      el('span', 'muted small', known ? 'אתה שולט ב-' + known + ' מתוך ' + qs.length + ' שאלות' : 'ציר זמן, רשימות ו-' + qs.length + ' שאלות'));
    return c;
  }
  const LDR_KINDS = [
    ['all', 'הכול מעורבב', 'מכל הסוגים, קודם מה שחלש'],
    ['next', 'מי בא אחרי?', 'לפי הסדר, אחד אחרי השני'],
    ['event', 'מלחמות ואירועים', 'מי היה ראש הממשלה, הרמטכ"ל והנשיא'],
    ['order', 'סדר לפי הסדר', 'חמישה שמות, לסדר נכון'],
    ['num', 'לפי מספר', 'מי היה הנשיא השישי, וכדומה']
  ];

  function drawLeaders(wrap) {
    wrap.appendChild(wikiBar());
    const head = el('header', 'vm-fhead tint-cyan');
    head.append(el('span', 'vm-code', 'ציר'), el('h2', null, 'ציר הנהגה'),
      el('div', 'sub', 'נשיאים, ראשי ממשלה ורמטכ"לים. לא לשנן שמות: לחבר כל שם למה שקרה בזמנו, וכל רשימה תעזור לזכור את השתיים האחרות.'));
    wrap.appendChild(head);
    if (!leaders) { wrap.appendChild(el('p', 'muted', 'טוען…')); return; }
    const qs = leaderQs(), st = store.get(RECALL_KEY, {});

    wrap.appendChild(el('div', 'vm-label', 'תרגול'));
    const row = el('div', 'vm-row ldr-drills');
    LDR_KINDS.forEach(function (k) {
      const list = qs.filter(function (q) { return k[0] === 'all' || q.kind === k[0]; });
      const known = list.filter(function (q) { return st[q.id] && st[q.id].b >= 2; }).length;
      const c = btn('panel vm-action' + (k[0] === 'all' ? ' vm-practice' : ''), null, function () {
        startPractice(function (q) { return k[0] === 'all' || q.kind === k[0]; }, 'ציר הנהגה · ' + k[1], leaderQs);
      });
      c.append(el('h3', null, k[1]), el('span', 'muted small', k[2]),
        el('span', 'muted small', list.length + ' שאלות' + (known ? ' · שולט ב-' + known : '')));
      row.appendChild(c);
    });
    wrap.appendChild(row);
    wrap.appendChild(el('p', 'muted small', 'כל שאלה שענית עליה נכנסת לחזרה היומית: מחר, בעוד 3 ימים, בעוד שבוע, וכן הלאה.'));

    const tabs = el('div', 'ldr-tabs');
    [['time', 'ציר זמן'], ['pm', 'ראשי ממשלה'], ['cos', 'רמטכ"לים'], ['pres', 'נשיאים']].forEach(function (t) {
      tabs.appendChild(btn(leadersTab === t[0] ? 'on' : '', t[1], function () { leadersTab = t[0]; draw(); }));
    });
    wrap.appendChild(tabs);
    if (leadersTab === 'time') drawLeadersTimeline(wrap);
    else drawLeadersList(wrap, leadersTab);
  }

  function drawLeadersTimeline(wrap) {
    const d = leaders.data;
    const legend = el('div', 'ldr-legend');
    L.ORDER.forEach(function (k) { legend.appendChild(el('span', 'ldr-role r-' + k, L.ROLES[k].many)); });
    wrap.appendChild(legend);
    L.eras(d).forEach(function (e) {
      const box = el('section', 'panel ldr-era');
      const h = el('div', 'ldr-era-head');
      h.append(el('span', 'ldr-years', e.from + '–' + (e.to || 'היום')), el('h3', null, e.name));
      box.appendChild(h);
      L.ORDER.forEach(function (k) {
        const line = el('div', 'ldr-chain r-' + k);
        line.appendChild(el('span', 'ldr-role r-' + k, L.ROLES[k].many));
        const names = el('span', 'ldr-names');
        e.who[k].forEach(function (t, i) {
          const w = el('span', 'ldr-who');
          w.append(leaderName(k, t), el('small', null, L.years(t)));
          names.appendChild(w);
        });
        line.appendChild(names);
        box.appendChild(line);
      });
      if (e.events.length) {
        const evs = el('div', 'ldr-events');
        e.events.forEach(function (ev) {
          const r = el('div', 'ldr-ev');
          r.appendChild(el('span', 'ldr-ev-year', String(ev.y)));
          const body = el('div', 'ldr-ev-body');
          body.appendChild(el('b', null, ev.name));
          const who = el('div', 'ldr-ev-who');
          L.ORDER.forEach(function (k) {
            if (ev.who[k]) who.appendChild(el('span', 'ldr-chip r-' + k, L.short(ev.who[k])));
          });
          body.appendChild(who);
          if (ev.note) body.appendChild(el('div', 'muted small', ev.note));
          r.appendChild(body);
          evs.appendChild(r);
        });
        box.appendChild(evs);
      }
      wrap.appendChild(box);
    });
  }

  function drawLeadersList(wrap, role) {
    const ppl = L.people(leaders.data, role);
    const box = el('section', 'panel ldr-list');
    const tbl = el('table', 'ldr-table');
    ppl.forEach(function (p) {
      const tr = el('tr');
      const name = el('td', 'ldr-td-name');
      name.appendChild(leaderName(role, p.terms[0]));
      const note = p.terms.map(function (t) { return t.note; }).filter(Boolean).join(' ');
      if (note) name.appendChild(el('div', 'muted small', note));
      name.insertBefore(el('div', 'ldr-y', L.yearsOf(p)), name.childNodes[1] || null);
      tr.append(el('td', 'ldr-n', String(p.n)), name);
      tbl.appendChild(tr);
    });
    box.appendChild(tbl);
    wrap.appendChild(box);
    if (role === 'pm') wrap.appendChild(el('p', 'muted small', 'המספר הוא של האדם, לא של הקדנציה: מי שחזר לתפקיד שומר על המספר שלו. ממלאי מקום זמניים לא ברשימה.'));
  }

  // תרגיל "סדר לפי הסדר": לוחצים על השמות לפי הסדר. כשכולם נבחרו, בודקים: נכון = ידעתי.
  const orderState = {};
  function orderCard(q, shown, onShow, onGrade) {
    let s = orderState[q.id];
    if (!s || (!shown && s.done)) {
      const sh = q.items.slice();
      do { for (let i = sh.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = sh[i]; sh[i] = sh[j]; sh[j] = t; } }
      while (sh.every(function (x, i) { return x === q.items[i]; }));
      s = orderState[q.id] = { shuf: sh, picked: [], done: false };
    }
    const c = el('div', 'recall-card order-card');
    c.appendChild(el('p', 'recall-q', q.q));
    const picked = el('ol', 'order-picked');
    s.picked.forEach(function (x, i) {
      const li = el('li', s.done ? (x === q.items[i] ? 'ok' : 'bad') : null, x);
      picked.appendChild(li);
    });
    if (s.picked.length) c.appendChild(picked);
    if (!s.done) {
      c.appendChild(el('p', 'muted small', s.picked.length ? 'מי הבא?' : 'לחץ על השמות לפי הסדר, מהראשון לאחרון.'));
      const pool = el('div', 'order-pool');
      s.shuf.forEach(function (x) {
        if (s.picked.indexOf(x) !== -1) return;
        pool.appendChild(btn('btn ghost small', x, function () {
          s.picked.push(x);
          if (s.picked.length === q.items.length) { s.done = true; onShow(); } else draw();
        }));
      });
      c.appendChild(pool);
      if (s.picked.length) c.appendChild(btn('btn ghost small', 'בטל את האחרון', function () { s.picked.pop(); draw(); }));
      return c;
    }
    const right = L.orderRight(q, s.picked);
    c.appendChild(el('p', right ? 'order-verdict ok' : 'order-verdict bad', right ? 'נכון!' : 'לא בדיוק. הסדר הנכון:'));
    const a = el('div', 'recall-a prose');
    a.innerHTML = W.render(q.a, wiki, null);
    c.appendChild(a);
    const row = el('div', 'recall-grade');
    row.appendChild(btn('btn small', 'הבא', function () { delete orderState[q.id]; onGrade(right); }));
    c.appendChild(row);
    return c;
  }

  /* ---------- תיקים ---------- */

  // המסך הראשי "נדלק" כשנכנסים אליו: בפעם הראשונה מאז שהאפליקציה נפתחה במלואו (הכותרת מהבהבת, המוטו
  // נכתב אות אחרי אות), ובכניסות הבאות רק עלייה קצרה של הרכיבים. ציור מחדש באותו מסך לא מפעיל שוב.
  let booted = false;

  /* ---------- פס חמ"ל בראש מסך התיקים ----------
   * שעון (מקומי וזולו), תאריך לועזי ועברי, נורות מצב ומבזק רץ.
   * השעון מתעדכן כל שנייה בלי לצייר את המסך מחדש (tickHud). */

  // שורות המבזק (Maul אישר 2.12). אסור שירמזו על הקרב שבתיק.
  const TICKER = [
    'תיק 01 ממתין לקצין סיוע',
    'רשת פיקוד ורשת אש: פעילות',
    'כרטיס הקודים בתוקף',
    'מען, הזדהות, תוכן, עבור',
    'מילה לא מוכרת = אמור שנית',
    'Vermilion פתוח לעיון'
  ];

  // מספר באותיות (גימטריה): 22 → כ״ב, 787 → תשפ״ז. 15 ו-16 נכתבים ט״ו ו-ט״ז.
  function gematria(n) {
    const H = [[400, 'ת'], [300, 'ש'], [200, 'ר'], [100, 'ק'], [90, 'צ'], [80, 'פ'], [70, 'ע'], [60, 'ס'], [50, 'נ'],
      [40, 'מ'], [30, 'ל'], [20, 'כ'], [10, 'י'], [9, 'ט'], [8, 'ח'], [7, 'ז'], [6, 'ו'], [5, 'ה'], [4, 'ד'], [3, 'ג'], [2, 'ב'], [1, 'א']];
    let out = '';
    n = n % 1000;
    H.forEach(function (h) {
      while (n >= h[0]) {
        if (n === 15 || n === 16) { out += 'ט' + (n === 15 ? 'ו' : 'ז'); n = 0; break; }
        out += h[1]; n -= h[0];
      }
    });
    return out.length > 1 ? out.slice(0, -1) + '״' + out.slice(-1) : out + '׳';
  }
  // תאריך עברי מהלוח של הדפדפן (עובד בלי אינטרנט), עם המספרים באותיות
  let hebrewFmt = null;
  function hebrewDate(d) {
    try {
      if (!hebrewFmt) hebrewFmt = new Intl.DateTimeFormat('he-IL-u-ca-hebrew', { day: 'numeric', month: 'long', year: 'numeric' });
      return hebrewFmt.formatToParts(d).map(function (x) {
        return (x.type === 'day' || x.type === 'year') && /^\d+$/.test(x.value) ? gematria(+x.value) : x.value;
      }).join('');
    } catch (e) { return ''; }
  }
  function tickHud() {
    const box = document.querySelector('.hud');
    if (!box) return;
    const d = new Date();
    const set = function (k, v) { const n = box.querySelector('[data-hud="' + k + '"]'); if (n && n.textContent !== v) n.textContent = v; };
    set('local', pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()));
    set('zulu', pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()) + 'Z');
    set('date', pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '.' + d.getFullYear());
    set('hdate', hebrewDate(d));
  }
  setInterval(tickHud, 1000);
  window.addEventListener('online', function () { if (screen === 'cases') draw(); });
  window.addEventListener('offline', function () { if (screen === 'cases') draw(); });

  function drawHud(root) {
    const hud = el('div', 'hud');
    const row = el('div', 'hud-row');
    const clock = el('div', 'hud-clock');
    const t = function (k, label) { const w = el('span', 'hud-t'); const b = el('b'); b.dataset.hud = k; w.append(b, el('small', null, label)); return w; };
    clock.append(t('local', 'מקומי'), t('zulu', 'זולו'));
    const dates = el('div', 'hud-dates');
    const d1 = el('span'); d1.dataset.hud = 'date';
    const d2 = el('span'); d2.dataset.hud = 'hdate';
    dates.append(d1, el('i', null, '·'), d2);

    // השתקה, כמו 🔊 בדף הקשר (אותה הגדרה, נשמרת)
    const snd = btn('mini home-snd' + (S.enabled ? '' : ' off'), S.enabled ? '🔊' : '🔇', function () {
      S.setEnabled(!S.enabled); store.set('kodkod.sound', S.enabled); S.ui('click'); draw();
    });
    snd.setAttribute('aria-label', S.enabled ? 'להשתיק' : 'להפעיל קול');
    row.append(clock, dates, snd);

    const online = navigator.onLine !== false;
    const played = scenarios.filter(function (x) { return revealed(x.id); }).length;
    const stat = el('div', 'hud-status');
    [[online ? 'ok' : 'warn', online ? 'קשר: תקין' : 'קשר: בלי אינטרנט'],
     ['ok', 'כוננות: שגרה'],
     ['idle', 'תיקים: ' + scenarios.length + ' · שוחקו: ' + played]].forEach(function (x) {
      const sp = el('span', 'lamp ' + x[0]); sp.append(el('i'), document.createTextNode(x[1])); stat.appendChild(sp);
    });

    const tick = el('div', 'ticker');
    tick.setAttribute('aria-hidden', 'true');
    tick.appendChild(el('span', 'ticker-tag', 'מבזק'));
    const track = el('div', 'ticker-track');
    for (let k = 0; k < 2; k++) { // שני עותקים ברצף: כשהראשון יוצא, השני בדיוק במקומו (לולאה בלי קפיצה)
      const copy = el('span', 'ticker-copy');
      TICKER.forEach(function (line) { copy.append(el('span', null, line), el('i', null, '◆')); });
      track.appendChild(copy);
    }
    const win = el('div', 'ticker-win'); win.appendChild(track);
    tick.appendChild(win);

    hud.append(row, stat, tick);
    root.appendChild(hud);
    tickHud();
  }

  // הלוגו של וורמיליון, עם הכיתוב שזז. האנימציה בתוך הקובץ, אותו קובץ כמו בעמוד השער (logo/).
  // אותו אלמנט חוזר בכל ציור, כדי שהתנועה לא תתחיל מחדש.
  let logoImg = null;
  function homeLogo() {
    if (!logoImg) { logoImg = el('img', 'home-logo'); logoImg.src = 'icons/logo-animated.svg'; logoImg.alt = 'Project Vermilion'; }
    return logoImg;
  }

  // כרטיס של תיק אחד. שם הקרב מופיע רק אחרי שסיימו אותו.
  function caseCard(x) {
    const played = revealed(x.id);
    const c = el('div', 'case');
    const head = el('div', 'top');
    head.append(el('span', null, 'תיק ' + (x.number || '01')), el('span', 'badge' + (played ? ' done' : ''), played ? 'שוחק' : 'לא שוחק'));
    c.append(head, el('div', 'redact'));
    [['תפקיד', x.seat], ['הקרב', played ? x.reveal.title : 'נחשף בסיום']].forEach(function (kv) {
      const r = el('div', 'kv'); r.append(el('span', null, kv[0]), el('b', null, kv[1])); c.appendChild(r);
    });
    c.appendChild(btn('btn', 'פתח תיק ›', function () { S.ui('open'); openCase(x); go('briefing'); }));
    return c;
  }

  // מעבר בין תיקים: קרב שהתחילו בתיק אחד מחכה בזמן שפותחים תיק אחר
  const parked = {};
  function openCase(x) {
    if (x === scn) return;
    stopTimers();
    if (session) parked[scn.id] = { session: session, shown: shown, net: net, notes: notes, savedNow: savedNow };
    scn = x;
    const p = parked[x.id] || { session: null, shown: 0, net: null, notes: '', savedNow: false };
    session = p.session; shown = p.shown; net = p.net; notes = p.notes; savedNow = p.savedNow;
    resetComposer();
  }

  function drawCases(root) {
    const enter = drawnScreen !== 'cases';
    const anim = enter ? (booted ? ' home-in' : ' home-in home-boot') : '';
    if (enter) booted = true;
    // החלק העליון: מפה ברקע (רשת, קו גובה) שנמשכת מאחורי הכותרת ועד הכרטיס, כמו בעיצוב
    drawHud(root);
    const top = el('div', 'cases-top' + anim);
    top.appendChild(el('div', 'scan')); // קווי סריקה של צג ישן, ופס בהיר שעובר לאט מלמעלה למטה
    const map = svg(
      '<g stroke="#231a16" stroke-width="2"><path d="M20 0v460M120 0v460M320 0v460M0 60h420M0 160h420M0 360h420"/></g>' +
      '<path d="M0 258c30-12 60-16 90-8c40 12 70 60 130 85c60 22 130 35 200 57" stroke="#3a2720" stroke-width="3"/>',
      '0 0 420 460');
    map.setAttribute('class', 'map map-narrow');
    map.setAttribute('aria-hidden', 'true');
    top.appendChild(map);

    // מסך רחב (style.css): שתי שכבות. רשת וקווי גובה על כל רוחב המסך.
    const grid = svg(
      '<g stroke="#231a16" stroke-width="1.5" vector-effect="non-scaling-stroke">' +
      '<path vector-effect="non-scaling-stroke" d="M60 0v440M260 0v440M460 0v440M760 0v440M1000 0v440M1200 0v440M1400 0v440M0 60h1600M0 160h1600M0 360h1600"/></g>' +
      '<path vector-effect="non-scaling-stroke" d="M0 300C200 250 330 250 470 320S800 420 1000 380S1350 290 1600 330" stroke="#3a2720" stroke-width="2.5"/>' +
      '<path vector-effect="non-scaling-stroke" d="M0 385C260 335 420 365 600 400S1000 440 1200 420S1500 380 1600 400" stroke="#231a16" stroke-width="2"/>',
      '0 0 1600 440');
    grid.setAttribute('class', 'map map-grid');
    grid.setAttribute('preserveAspectRatio', 'none');
    grid.setAttribute('aria-hidden', 'true');
    top.appendChild(grid);

    const inner = el('div', 'cases-inner');
    const hero = el('div', 'hero');
    const motto = el('div', 'motto');
    motto.appendChild(el('span', null, 'AUT VIAM INVENIAM AUT FACIAM'));
    hero.append(el('h1', null, 'קודקוד'), motto, homeLogo()); // הלוגו משמאל לכותרת, במקום הכוונת (Maul 22.12)
    inner.appendChild(hero);

    const help = el('div', 'help-row');
    help.appendChild(btn('help', 'צריכים עזרה?', function () { S.ui('click'); go('welcome'); }));
    help.appendChild(btn('help', 'על המחבר(ים)', function () { S.ui('click'); go('author'); })); // גם למעלה: למטה צריך לגלול כדי לראות (Maul 22.12: "אני לא רואה את זה?")
    inner.appendChild(help);

    if (BARZELAN) inner.appendChild(barzelanStrip());

    const s = el('div', 'sect');
    s.append(el('span', null, 'מה כבר יכול להשתבש?'), el('span', 'num', '01'));
    inner.appendChild(s);
    top.appendChild(inner);
    root.appendChild(top);

    const list = el('div', 'cases-grid' + anim);
    scenarios.forEach(function (x) { list.appendChild(caseCard(x)); });
    list.append(el('div', 'next', 'התיק הבא יתווסף כאן')); // לערפל נכנסים ממסך הבית בלבד (Asper 25.12)
    root.appendChild(list);
    const news = btn('whatsnew', 'מה חדש ›', function () { S.ui('click'); go('changes'); }); // Maul 21.12
    if (newsWaiting()) news.appendChild(el('span', 'whatsnew-dot'));
    const links = el('div', 'home-links');
    links.append(news, btn('whatsnew', 'על המחבר(ים) ›', function () { S.ui('click'); go('author'); })); // Maul 22.12
    const insta = el('a', 'whatsnew', 'אינסטגרם ›'); // Asper 24.12
    insta.href = 'https://www.instagram.com/theprojectvermilion/'; insta.target = '_blank'; insta.rel = 'noopener';
    links.appendChild(insta);
    root.appendChild(links);
    root.appendChild(reportLink());
    root.appendChild(el('div', 'version', 'קודקוד ' + VERSION + ' · ' + BUILD));
    if (enter && newsWaiting()) newsPopup(anim.indexOf('home-boot') !== -1 ? 2200 : 500);
  }

  /* ---------- ברזלן (Asper 28.12) ----------
   * המשחק עצמו ב-src/barzelan.js. BARZELAN = false מסתיר את הכניסה מכולם. */
  const BARZELAN = true;
  function barzelanStrip() {
    const t = window.KodKodBarzelan.today(), done = t.state === 'done';
    const b = btn('bz-strip' + (done ? ' done' : ''), null, function () { S.ui('click'); go('barzelan'); });
    b.innerHTML = done ? t.badge : '';
    const text = el('span');
    text.append(el('b', null, t.shabbat ? 'ברזלן · שבת שלום' : 'ברזלן · היום'),
      el('small', null, !done ? (t.shabbat ? 'אפשר לשחק במשחק של שישי. הבא ביום ראשון' : 'חמש שאלות, 20 שניות לכל אחת') : (t.best ? 'הדרגה שלך: ' + t.best : 'הפעם בלי דרגה') + '. הבא ' + t.next));
    b.append(text, el('i', null, done ? 'לסיכום' : t.state === 'open' ? 'להמשיך' : 'לשחק'));
    return b;
  }
  function drawBarzelan(root) {
    window.KodKodBarzelan.mount(root, {
      sound: { on: function () { return S.enabled; }, toggle: function () { S.setEnabled(!S.enabled); store.set('kodkod.sound', S.enabled); } },
      exit: function () { S.ui('click'); go('cases'); }
    });
  }

  /* "מה חדש" קופץ פעם אחת לכל אדם אחרי כל עדכון (Asper 25.12), עם כל הגרסאות שעלו מאז הפעם הקודמת
   * שראה, כי לפעמים שני עדכונים יוצאים צמוד. לא אחורה מ-NEWS_FROM: עד אז לא היה חלון קופץ, והרשימה הייתה ארוכה מדי.
   * מי שנכנס לאתר בפעם הראשונה לא רואה אותו: הוא לא יודע מה היה קודם (skipNewsForNewcomer).
   * גרסה בלי קטע ב-changes.md, או טעינה שנכשלה: לא קופץ כלום, וינסה שוב בכניסה הבאה. */
  const NEWS_SEEN = 'kodkod.changes.seen';
  const NEWS_FROM = 1.86;
  function newsSections() {
    const since = Math.max(NEWS_FROM, parseFloat(store.get(NEWS_SEEN, '')) || 0);
    return changes.filter(function (s) { const v = parseFloat(s.title); return v > since && v <= parseFloat(VERSION); });
  }
  function newsWaiting() { return store.get(NEWS_SEEN, '') !== VERSION; }
  function skipNewsForNewcomer() {
    if (!store.get('kodkod.welcomed', false) && !store.get(NEWS_SEEN, '')) store.set(NEWS_SEEN, VERSION);
  }
  function newsPopup(delay) {
    const wait = new Promise(function (done) { setTimeout(done, delay); });
    Promise.all([loadChanges(), wait]).then(function () {
      const secs = Array.isArray(changes) ? newsSections() : [];
      if (!secs.some(function (s) { return s.title === VERSION; }) || screen !== 'cases' || !newsWaiting() || document.querySelector('.news')) return;
      store.set(NEWS_SEEN, VERSION);
      document.querySelectorAll('.whatsnew-dot').forEach(function (d) { d.remove(); });
      const box = el('div', 'news');
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');
      box.setAttribute('aria-label', 'מה חדש');
      const card = el('div', 'news-card');
      const head = el('div', 'news-head');
      head.append(el('h2', null, 'מה חדש'), el('span', null, 'גרסה ' + VERSION));
      const body = el('div', 'news-body');
      body.tabIndex = 0; // נגלל גם במקלדת
      secs.forEach(function (s) {
        if (secs.length > 1) body.appendChild(el('h3', null, s.title));
        body.appendChild(changeList(s, true));
      });
      const ok = btn('btn', 'הבנתי', close);
      const all = btn('whatsnew', 'כל העדכונים ›', function () { close(); go('changes'); });
      card.append(head, body, ok, all);
      box.appendChild(card);
      box.addEventListener('click', function (e) { if (e.target === box) close(); });
      function key(e) {
        if (e.key === 'Escape') close();
        else if (e.key === 'Tab') {
          e.preventDefault();
          const stops = [body, ok, all], i = stops.indexOf(document.activeElement);
          stops[(i + (e.shiftKey ? 2 : 1)) % 3].focus();
        } // נשארים בחלון
      }
      function close() {
        document.removeEventListener('keydown', key);
        S.ui('click');
        box.classList.add('out');
        setTimeout(function () { box.remove(); }, 250);
      }
      document.body.appendChild(box);
      document.addEventListener('keydown', key);
      ok.focus({ preventScroll: true });
    });
  }

  /* ---------- מה חדש (Maul 21.12) ----------
   * content/changes.md: "## גרסה · תאריך" ושורות "- ...". שורה שמתחילה ב"ערפל:" וקטע שהכותרת שלו כוללת "ערפל"
   * נצבעים בתכלת של ערפל (--ours ב-arafel/arafel.css).
   */
  let changes = null; // null = לא נטען, 'loading', 'error', או רשימת קטעים
  function parseChanges(text) {
    const out = [];
    text.replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/).forEach(function (line) {
      const h = line.match(/^##\s+(.+)$/), it = line.match(/^\s*[-*]\s+(.+)$/);
      if (h) {
        const parts = h[1].split('·').map(function (x) { return x.trim(); });
        out.push({ title: parts[0], date: parts[1] || '', arafel: /ערפל/.test(h[1]), items: [] });
      } else if (it && out.length) {
        const quiet = /^\(רק בעמוד\)\s*/.test(it[1]), text = it[1].replace(/^\(רק בעמוד\)\s*/, '');
        const m = text.match(/^(ערפל|Vermilion):\s*(.+)$/);
        out[out.length - 1].items.push({ text: m ? m[2] : text, tag: m ? m[1] : '', arafel: !!m && m[1] === 'ערפל', quiet: quiet });
      }
    });
    return out;
  }
  function loadChanges() {
    if (changes !== null) return Promise.resolve();
    changes = 'loading';
    return fetch('content/changes.md', { cache: 'no-store' }).then(function (r) { if (!r.ok) throw 0; return r.text(); })
      .then(function (t) { changes = parseChanges(t); }, function () { changes = screen === 'changes' ? 'error' : null; })
      .then(function () { if (screen === 'changes') draw(); });
  }
  function changeList(sec, popup) { // שורה שמתחילה ב"(רק בעמוד)" לא נכנסת לחלון הקופץ
    const ul = el('ul');
    sec.items.forEach(function (it) {
      if (popup && it.quiet) return;
      const li = el('li', it.arafel ? 'arafel' : null);
      if (it.tag) li.appendChild(el('span', 'chg-tag', it.tag));
      li.appendChild(document.createTextNode(it.text));
      ul.appendChild(li);
    });
    return ul;
  }
  function drawChanges(root) {
    store.set(NEWS_SEEN, VERSION);
    const wrap = el('div', 'screen changes');
    wrap.appendChild(bar('תיקים', 'cases', 'קודקוד ' + VERSION));
    wrap.appendChild(el('h2', null, 'מה חדש'));
    loadChanges();
    if (!Array.isArray(changes)) {
      wrap.appendChild(el('div', 'sub', changes === 'error' ? 'לא הצלחנו לטעון. נסו שוב כשיש חיבור.' : 'טוען...'));
      if (changes === 'error') changes = null;
      root.appendChild(wrap);
      return;
    }
    changes.forEach(function (sec) {
      const box = el('section', 'chg' + (sec.arafel ? ' chg-arafel' : '') + (sec.title === VERSION ? ' chg-now' : ''));
      const head = el('div', 'chg-head');
      head.append(el('b', null, sec.title), el('span', null, sec.date));
      box.appendChild(head);
      if (sec.arafel) {
        const flags = el('div', 'chg-flags');
        ['icons/arafel/concordia.svg', 'icons/arafel/marca.svg'].forEach(function (src) { const im = el('img'); im.src = src; im.alt = ''; flags.appendChild(im); });
        box.appendChild(flags);
      }
      box.appendChild(changeList(sec));
      wrap.appendChild(box);
    });
    root.appendChild(wrap);
  }

  /* ---------- על המחבר(ים) (Maul 22.12) ----------
   * הטקסט ב-content/author.md. מסביב מסגרת עם שבעה סמלים (icons/author/*.svg), לכל אחד הילה בצבע שלו.
   * איסטר אג: כל לחיצה על הציור מחליפה בין הגרסה בלי השפם לגרסה עם השפם. בכוונה אין לזה רמז בעמוד.
   */
  const EMBLEMS = [ // הסדר קובע את המקום במסגרת (.emblem:nth-child ב-style.css)
    ['vader', 'דארת׳ ויידר', '#ff2a2a'], ['maul', 'דארת׳ מול', '#ff5a1f'],
    ['papa2', 'פאפא אמריטוס השני', '#1fd66b'], ['papa3', 'פאפא אמריטוס השלישי', '#9a5cff'],
    ['doom', 'דוקטור דום', '#8dff3a'], ['punisher', 'המעניש', '#cfe4ff'],
    ['truth', 'Truth Enforcers', '#ffc23d']
  ];
  // עיניים שמסתכלות על העכבר (Maul 22.12). מידות ביחידות של ה-SVG (200 על 240): מרכז העין הימנית, כמה היא זזה, רדיוס.
  // לפאפא יש עין לבנה אחת, כמו בתמונה; השנייה נדלקת בצבע ההילה רק כשהעכבר מתקרב (dark).
  const EYES = {
    papa2: { x: 143, y: 79, rx: 14, ry: 9, r: 7, dark: true },
    papa3: { x: 145, y: 88, rx: 12, ry: 10, r: 7, dark: true },
    maul: { x: 133, y: 126.5, rx: 5, ry: 1.6, r: 3.2 }
  };
  const calm = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  // point = {x, y} של העכבר או האצבע, או null כשאין. האור מתחזק לפי הקרבה ונוטה לכיוון, והעיניים מסתכלות לשם.
  function emblemsLook(point) {
    appEl.querySelectorAll('.emblem').forEach(function (box) {
      const im = box.querySelector('img'), b = im.getBoundingClientRect();
      const dx = point ? point.x - (b.left + b.width / 2) : 0, dy = point ? point.y - (b.top + b.height / 2) : 0;
      const d = Math.hypot(dx, dy) || 1;
      const near = point ? Math.max(0, Math.min(1, 1 - (d - b.width / 2) / 300)) : 0;
      const lean = calm.matches ? 0 : near * Math.min(1, d / b.width) * 12;
      box.style.setProperty('--near', near.toFixed(3));
      box.style.setProperty('--lx', (dx / d * lean).toFixed(1) + 'px');
      box.style.setProperty('--ly', (dy / d * lean).toFixed(1) + 'px');
      const eye = EYES[box.dataset.name], k = calm.matches ? 0 : Math.min(1, d / (b.width * 1.2)), u = b.width / 200;
      if (eye) box.querySelectorAll('.pupil').forEach(function (p) {
        p.style.transform = 'translate(' + (dx / d * k * eye.rx * u).toFixed(1) + 'px,' + (dy / d * k * eye.ry * u).toFixed(1) + 'px)';
      });
    });
  }
  // התמונה של הסמל על כל המסך: icons/author/pics/<שם>-pc.webp לרוחב, <שם>-phone.webp לאורך. סוגרים ב-X, ב-Esc או בלחיצה.
  function openPicture(e) {
    if (document.querySelector('.viewer')) return;
    S.ui('open');
    const box = el('div', 'viewer'), pic = el('picture'), src = el('source'), im = el('img');
    box.style.setProperty('--glow', e[2]);
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', e[1]);
    src.media = '(orientation: portrait)'; src.srcset = 'icons/author/pics/' + e[0] + '-phone.webp';
    im.src = 'icons/author/pics/' + e[0] + '-pc.webp'; im.alt = e[1];
    pic.append(src, im);
    const x = btn('viewer-x', '✕', close); x.setAttribute('aria-label', 'סגור');
    im.addEventListener('error', function () { pic.replaceWith(el('div', 'viewer-err', 'התמונה לא נטענה.')); });
    function key(ev) { if (ev.key === 'Escape') close(); else if (ev.key === 'Tab') ev.preventDefault(); }
    function close() { document.removeEventListener('keydown', key); box.remove(); }
    box.append(pic, x);
    const opened = Date.now();
    box.addEventListener('click', function () { if (Date.now() - opened > 400) close(); }); // לחיצה שלישית מהירה לא סוגרת מיד
    document.addEventListener('keydown', key);
    document.body.appendChild(box);
    x.focus({ preventScroll: true });
  }
  let lookWait = 0, lookBack = 0;
  function onPoint(e) {
    if (screen !== 'author') return;
    const point = { x: e.clientX, y: e.clientY };
    clearTimeout(lookBack);
    if (!lookWait) lookWait = requestAnimationFrame(function () { lookWait = 0; emblemsLook(point); });
    if (e.pointerType === 'touch') lookBack = setTimeout(emblemsLook, 1400, null); // בטלפון אין עכבר: אחרי נגיעה חוזרים למנוחה
  }
  document.addEventListener('pointermove', onPoint, { passive: true });
  document.addEventListener('pointerdown', onPoint, { passive: true });
  document.documentElement.addEventListener('mouseleave', function () { if (screen === 'author') emblemsLook(null); });

  let authorText = null; // null = לא נטען, 'loading', 'error', או רשימת קטעים (כל קטע = רשימת שורות)
  let mustache = false;
  function parseAuthor(text) {
    return text.replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n\s*\r?\n/).map(function (part) {
      return part.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
    }).filter(function (part) { return part.length; });
  }
  function drawAuthor(root) {
    const wrap = el('div', 'screen author');
    wrap.appendChild(bar('תיקים', 'cases', 'קודקוד ' + VERSION));
    if (authorText === null) {
      authorText = 'loading';
      fetch('content/author.md', { cache: 'no-store' }).then(function (r) { if (!r.ok) throw 0; return r.text(); })
        .then(function (t) { authorText = parseAuthor(t); }, function () { authorText = 'error'; })
        .then(function () { if (screen === 'author') draw(); });
    }
    if (!Array.isArray(authorText)) {
      wrap.appendChild(el('div', 'sub', authorText === 'error' ? 'לא הצלחנו לטעון. נסו שוב כשיש חיבור.' : 'טוען...'));
      if (authorText === 'error') authorText = null;
      root.appendChild(wrap);
      return;
    }
    const frame = el('div', 'author-frame');
    const emblems = el('div', 'emblems');
    EMBLEMS.forEach(function (e) {
      const box = el('div', 'emblem'), im = el('img');
      box.style.setProperty('--glow', e[2]);
      im.src = 'icons/author/' + e[0] + '.svg'; im.alt = e[1];
      box.dataset.name = e[0];
      box.appendChild(im);
      const eye = EYES[e[0]];
      if (eye) [eye.x, 200 - eye.x].forEach(function (x, i) {
        const p = el('i', 'pupil' + (!eye.dark ? ' pupil-ink' : i ? ' pupil-dark' : ''));
        p.style.left = (x - eye.r) / 2 + '%'; p.style.top = (eye.y - eye.r) / 2.4 + '%'; p.style.width = eye.r + '%';
        box.appendChild(p);
      });
      let last = 0;
      box.addEventListener('click', function () { // לחיצה: הבזק בצבע של הסמל. שתי לחיצות: התמונה בגדול (Maul 22.12)
        const now = Date.now(), twice = now - last < 450; // לא dblclick: בטלפון הוא לא אמין
        last = twice ? 0 : now;
        if (twice) { openPicture(e); return; }
        S.ui('click');
        box.classList.remove('flare'); void box.offsetWidth; box.classList.add('flare');
      });
      box.addEventListener('animationend', function (ev) { if (ev.target === box) box.classList.remove('flare'); });
      emblems.appendChild(box);
    });
    // שתי הגרסאות נטענות יחד ומונחות זו על זו, כדי שההחלפה תהיה מיידית
    const pic = btn('author-pic' + (mustache ? ' on' : ''), '', function () { mustache = !mustache; pic.classList.toggle('on', mustache); });
    pic.setAttribute('aria-label', 'ציור: דמות מקל מצדיעה, ולידה קלוד הקטן מצדיע גם');
    ['drawing', 'drawing-mustache'].forEach(function (n) { const im = el('img'); im.src = 'icons/author/' + n + '.webp'; im.alt = ''; pic.appendChild(im); });
    const text = el('div', 'author-text');
    authorText.forEach(function (part) {
      const sec = el('div', 'author-part');
      part.forEach(function (l) {
        const h = l.match(/^##\s+(.+)$/);
        if (h) frame.appendChild(el('h2', null, h[1]));
        else sec.appendChild(el('p', null, l));
      });
      if (sec.childNodes.length) text.appendChild(sec);
    });
    frame.append(pic, text, emblems);
    wrap.appendChild(frame);
    root.appendChild(wrap);
  }

  /* ---------- מפה (חץ שחור, Asper 25.12) ----------
   * סקיצה מתוך התרחיש, SVG: scn.map = התוכנית (תדריך וכפתור "מפה"), scn.reveal.map = מה שקרה (רק בחשיפה).
   * שתיהן בתוך הקובץ הארוז, כדי ששמות המקומות לא יופיעו לפני הסוף. */
  function mapSketch(m) {
    const s = svg(m.svg, m.viewBox);
    s.setAttribute('class', 'map-sketch');
    s.setAttribute('role', 'img');
    s.setAttribute('aria-label', m.alt);
    return s;
  }

  function drawMapSheet() {
    const s = sheetShell(scn.map.title);
    s.box.appendChild(mapSketch(scn.map));
    s.box.appendChild(btn('btn ghost', 'סגור', function () { sheet = null; draw(); }));
    return s.sh;
  }

  /* ---------- תדריך ---------- */

  function bar(backText, backTo, tag) {
    const b = el('div', 'bar');
    b.append(btn('', backText + ' ›', function () { go(backTo); }), el('span', 'tag', tag));
    return b;
  }

  function drawBriefing(root) {
    const wrap = el('div', 'screen');
    wrap.appendChild(bar('תיקים', 'cases', 'תיק ' + (scn.number || '01')));
    wrap.append(el('h2', null, 'תדריך'), el('div', 'sub', 'תפקיד: ' + scn.seat));
    const cb = el('div', 'clockbox');
    const l = el('div', 'lbl'); l.append('שעון המשימה', document.createElement('br'), 'יחסי לשעת ש׳');
    cb.append(l, el('div', 'val', fmtT(scn.events[0].t)));
    wrap.appendChild(cb);
    const panels = el('div', 'panels');
    scn.briefing.sections.forEach(function (sec) {
      const p = el('div', 'panel' + (sec.tone === 'warn' ? ' warn' : ''));
      p.appendChild(el('h3', null, sec.title));
      if (sec.pills) { const d = el('div', 'pills'); sec.pills.forEach(function (i) { d.appendChild(el('span', 'pill', i)); }); p.appendChild(d); }
      if (sec.text) p.appendChild(el('p', null, sec.text));
      if (sec.items) { const ul = el('ul'); sec.items.forEach(function (i) { ul.appendChild(el('li', null, i)); }); p.appendChild(ul); }
      panels.appendChild(p);
    });
    wrap.appendChild(panels);
    if (scn.map) { const mp = el('div', 'panel map-panel'); mp.append(el('h3', null, scn.map.title), mapSketch(scn.map)); wrap.appendChild(mp); }
    const cta = el('div', 'fixed-cta');
    const resume = session && !session.finished;
    cta.appendChild(btn('btn', resume ? 'חזרה לתיבת הקשר' : 'לתיבת הקשר', function () {
      if (!resume) startSession();
      go('radio');
      pump();
    }));
    root.append(wrap, cta);
  }

  /* ---------- דף קשר: מצב ---------- */

  function stopTimers() {
    if (timer) { clearTimeout(timer); timer = null; }
    clearTimeout(relayTimer); relayTimer = null;
    clearTimeout(waitTimer); waitTimer = null;
    if (recording && rec) try { rec.abort(); } catch (e) { /* כבר נעצר */ }
  }
  function resetComposer() {
    phase = null; helpSeenAt = 0; vocab = null; helpOpen = [];
    chips = []; lastParse = null; tab = 'procedure'; netMsg = ''; voiceMsg = ''; voiceTrail = [];
  }

  function startSession() {
    stopTimers();
    session = K.createSession(scn);
    resetComposer();
    net = K.defaultNet(scn);
    savedNow = false; shown = 0;
    notes = '';
    store.set('kodkod.notes.' + scn.id, '');
  }

  // רשומה שמוצגת לשחקן? תוצאות החלטה מוסתרות עד החשיפה (חוץ ממצב מפתח)
  function visible(l) { return l.type !== 'outcome' || DEV; }

  function receiving() { return session && shown < session.log.length; }

  // מוסר את הרשומות הבאות בזו אחר זו, בקצב של רשת
  function pump() {
    if (timer || !session) return;
    // כשהפנקס פתוח לא מציירים מחדש, כדי לא להעיף את הסמן מהכתיבה. הסגירה מציירת.
    const redraw = function () { if (screen === 'radio' && sheet !== 'notes') draw(); };
    while (shown < session.log.length) {
      const d = FAST ? null : delayFor(session.log[shown], shown);
      if (!d) { shown++; continue; }
      if (session.log[shown].type === 'note') { // הערה, לא שידור: שקט ברשת, ואז היא מופיעה בלי "קולט"
        phase = 'gap';
        redraw();
        timer = setTimeout(function () { timer = null; phase = null; shown++; pump(); }, d.gap);
        return;
      }
      // קודם שקט קצר ברשת, אחר כך "קולט" כל עוד ההודעה נאמרת, ואז היא מופיעה
      phase = 'gap';
      redraw();
      timer = setTimeout(function () {
        phase = 'rx';
        S.rxStart(session.log[shown].loud);
        redraw();
        timer = setTimeout(arrive, d.rx);
      }, d.gap);
      return;
    }
    phase = null;
    redraw();
    armRelay();
    armWait();
  }

  // אמרת "המתן" ולא חזרת: אחרי 30 שניות התחנה קוראת לך (המנוע מחליט מתי זה נחשב שתיקה)
  const WAIT_MS = 30000;
  function armWait() {
    clearTimeout(waitTimer); waitTimer = null;
    if (!session || !session.waiting || FAST) return;
    const ms = scn.rules.askAgainAfter ? scn.rules.askAgainAfter * 1000 : WAIT_MS;
    const id = session.waiting.id, n = session.waiting.calls;
    waitTimer = setTimeout(function () {
      waitTimer = null;
      if (!session.waiting || session.waiting.id !== id || session.waiting.calls !== n) return;
      if (recording || chips.length || receiving()) { armWait(); return; } // השחקן באמצע: מחכים עוד
      if (K.waitCall(session)) pump();
    }, ms);
  }

  // הפקודה לא הועברה לרעם: אחרי זמן קצר הוא קורא לך מעצמו ("ממתין לפקודה")
  const RELAY_WAIT_MS = 15000;
  function armRelay() {
    clearTimeout(relayTimer); relayTimer = null;
    const p = session && session.pending;
    // rules.askAgainAfter (חץ שחור): כל מי שקרא פונה שוב לבד. ב"המתן" אחראי armWait.
    const ask = !p || p.relay || session.waiting ? 0 : (scn.rules.askAgainAfter || 0) * 1000;
    if (!p || !(p.relay || ask) || session.attempts > 0 || FAST) return;
    const id = p.id;
    relayTimer = setTimeout(function () {
      relayTimer = null;
      if (!session.pending || session.pending.id !== id || session.attempts > 0) return;
      // השחקן באמצע (מרכיב, קורא עזרה, או בכלל במסך אחר): מחכים עוד
      if (recording || chips.length || receiving() || (ask && (sheet || screen !== 'radio' || document.hidden))) { armRelay(); return; }
      if (K.skip(session, true)) pump();
    }, ask || RELAY_WAIT_MS);
  }

  // שידור שנקטע נגמר בלי ה"קשששש" הרגיל
  function arrive() { timer = null; phase = null; S.rxEnd(session.log[shown] && session.log[shown].cut); shown++; pump(); }

  // לחיצה על "קולט" מקצרת את ההמתנה להודעה הנוכחית
  function hurry() { if (!timer) return; clearTimeout(timer); arrive(); }

  // זמנים (מילישניות). השונות קבועה לפי מקום ההודעה, כדי שהקצב ירגיש טבעי ולא אקראי בכל משחק.
  function delayFor(l, i) {
    if (l.type === 'note') return { gap: l.slow ? 5000 : 900 };
    if (l.type !== 'msg') return null;
    const len = l.text.length;
    const vary = (i * 373) % 1200;
    // אחרי "סוף" השיחה נסגרה: הרשת שותקת עוד קצת לפני שמישהו פותח שיחה חדשה
    let afterOut = 0;
    for (let j = i - 1; j >= 0; j--) {
      const p = session.log[j];
      if (p.type !== 'msg') continue;
      if (/סוף[.\s]*$/.test(p.text)) afterOut = 2500;
      break;
    }
    if (l.again || l.offNet || l.wait) return { gap: 800 + afterOut, rx: Math.min(2400, 500 + len * 22) };
    if (l.quiet) return { gap: l.quiet * 1000, rx: l.cut ? 1300 : Math.min(4500, 800 + len * 40) };
    return { gap: 1800 + vary + afterOut, rx: Math.min(4500, 800 + len * 40) };
  }

  function clockT() {
    for (let i = shown - 1; i >= 0; i--) if (session.log[i].t !== undefined) return session.log[i].t;
    return scn.events[0].t;
  }

  // ההודעה האחרונה שמחכה לתשובה מהשחקן (מבין המוצגות)
  function awaitingIndex() {
    if (!session.pending || receiving()) return -1;
    for (let i = shown - 1; i >= 0; i--) {
      const l = session.log[i];
      if (l.type !== 'msg') continue;
      if (l.event === session.pending.id) return i;
      if (l.to === scn.seat && (l.repeat || l.again || l.retry || l.wait)) return i;
      if (session.pending.relay) return i; // העברה לאגד: התווית על ההודעה האחרונה (האישור של קודקוד)
    }
    return -1;
  }

  // תשדורת שלא התקבלה (ומישהו כבר ענה עליה): הכפתור "מה לומר?" מהבהב עד שפותחים אותו
  function helpNudge() {
    if (!session || session.finished) return false;
    for (let i = shown - 1; i >= helpSeenAt; i--) {
      const l = session.log[i];
      if (l.type === 'player') return !l.valid || !!l.offNet;
    }
    return false;
  }

  function pendingPoint() { return session ? K.currentPoint(session) : null; }
  // רק אחרי שההודעה כבר נשמעה: אחרת הלשונית "דיבור רגיל" מגלה מה עומדים לשאול
  function heardPoint() { return receiving() ? null : pendingPoint(); }

  /* ---------- דף קשר: ציור ---------- */

  function tabs() {
    const callsigns = Object.keys(scn.callsigns);
    const roles = callsigns.concat(scn.dictionary.roles.map(function (r) { return r.word; })
      .filter(function (w) { return callsigns.indexOf(w) === -1; }));
    const words = function (cat) { return scn.dictionary[cat].map(function (d) { return d.word; }); };
    const card = [].concat.apply([], ['actions', 'areas', 'reports', 'general'].map(function (k) { return (scn.card[k] || []).map(function (c) { return c.word; }); }));
    const nums = ['אפס', 'אחת', 'שתיים', 'שלוש', 'ארבע', 'חמש', 'שש', 'שבע', 'שמונה', 'תשע', 'עשר', 'עשרים', 'שלושים', 'ארבעים', 'חמישים', 'שישים'];
    // דיבור רגיל: הניסוחים של הרגע הזה, לפי הא"ב כדי שהסדר לא ירמוז. מילות קוד לא מופיעות כאן, הן בכרטיס.
    const say = !K.isPlain(scn) ? [] : [{ id: 'say', label: 'דיבור רגיל', words: K.sayPhrases(heardPoint())
      .filter(function (w) { return card.indexOf(w) === -1; }).sort(function (a, b) { return a.localeCompare(b, 'he'); }) }];
    return say.concat([
      { id: 'procedure', label: 'נוהל', words: ['כאן', 'עבור', 'סוף', 'רות', 'היישר', 'אומר שנית', 'אמור שנית', 'שלח', 'המתן', 'המשך', 'קבל', 'חיובי', 'שלילי', 'מוקי', 'היטב', 'בינוני', 'גרוע', 'הודעה', 'עד כאן', 'אשרו קבלה', 'הקרא', 'פקודות', 'אל"ף', 'לא בקשר'] },
      { id: 'card', label: 'כרטיס', words: card },
      { id: 'roles', label: 'תפקידים', words: roles },
      { id: 'people', label: 'אנשים', words: words('people') },
      { id: 'tools', label: 'כלים', words: words('tools') },
      { id: 'supply', label: 'אספקה', words: words('supply') },
      { id: 'time', label: 'זמן', words: ['ש׳', 'מינוס', 'פלוס', 'קטנות'].concat(nums) }
    ]);
  }

  // תווית רשת קטנה על הודעה (רק כשיש יותר מרשת אחת)
  function netTag(k) {
    const keys = Object.keys(scn.nets || {});
    if (keys.length < 2 || !k) return null;
    return el('span', 'nettag net-' + keys.indexOf(k), scn.nets[k].short || scn.nets[k].label);
  }

  function whoLabel(l) {
    if (l.type === 'note') return 'הערה';
    if (l.type === 'player') return 'יוצא · ' + scn.seat + (l.offNet ? ' ← ' + l.to : '');
    if (l.to === scn.seat) return 'נכנס · ' + l.from + (l.repeat ? ' (חוזר)' : '');
    if (l.to === 'כולם') return 'נכנס · ' + l.from + ' (לכל התחנות)';
    return 'נשמע · ' + l.from + ' ← ' + l.to;
  }

  /* פריסה (style.css):
   *   טלפון (עד 639):  סרגל עליון / הודעות / הרכבת תשדורת. כרטיס ופנקס נפתחים מהסרגל.
   *   טאבלט (640+):    הודעות מימין, תשדורת משמאל, כרטיס ופנקס קבועים מתחת להודעות.
   *   מחשב (960+):     הודעות / תשדורת / כרטיס ופנקס, שלוש עמודות.
   */
  function drawRadio(root) {
    appEl.classList.add('full');
    const wrap = el('div', 'radio');
    const rb = el('div', 'rbar');
    const tools = el('div', 'rtools');
    if (!session.finished) {
      tools.append(
        btn('mini help-btn' + (helpNudge() ? ' nudge' : ''), 'מה לומר?', function () { sheet = 'help'; helpSeenAt = session.log.length; draw(); }),
        btn('mini narrow-only', 'קודים', function () { sheet = 'card'; draw(); }),
        btn('mini narrow-only', 'פנקס', function () { sheet = 'notes'; draw(); })
      );
      if (scn.map) tools.append(btn('mini', 'מפה', function () { sheet = 'map'; draw(); }));
    }
    const snd = btn('mini snd' + (S.enabled ? '' : ' off'), S.enabled ? '🔊' : '🔇', function () {
      S.setEnabled(!S.enabled); store.set('kodkod.sound', S.enabled); draw();
    });
    snd.title = S.enabled ? 'להשתיק' : 'להפעיל קול';
    tools.appendChild(snd);
    const led = el('span', 'led' + (phase === 'rx' ? ' on' : ''));
    led.title = phase === 'rx' ? 'קולט' : 'רשת';
    rb.append(btn('back', 'תדריך ›', function () { go('briefing'); }), tools, led,
      el('span', 'clock', session.finished && !receiving() ? 'סוף' : fmtT(clockT())));
    wrap.appendChild(rb);

    const msgs = el('div', 'msgs');
    msgs.dataset.scroll = 'msgs';
    const wait = awaitingIndex();
    const hints = K.codeHints(session);
    // הודעות שעוד לא צוירו בדף הקשר נכנסות עם אנימציה (לא בכל ציור מחדש)
    const animFrom = drawnScreen === 'radio' && msgsSeen >= 0 ? msgsSeen : Infinity;
    for (let idx = 0; idx < shown; idx++) {
      const l = session.log[idx];
      if (!visible(l)) continue;
      if (l.type === 'outcome') {
        const n = el('div', 'note');
        n.append(el('span', 'k', '[מפתח] ' + (l.kind === 'historical' ? 'היסטורי · ' : 'הדמיה · ')), l.text);
        msgs.appendChild(n);
        continue;
      }
      if (l.type === 'note') { msgs.appendChild(el('div', 'quiet-note' + (idx >= animFrom ? ' enter' : ''), l.text)); continue; }
      const out = l.type === 'player';
      const heard = !out && l.to !== scn.seat && l.to !== 'כולם';
      const cls = ['msg'];
      if (out) cls.push('out', l.valid ? '' : 'bad', l.offNet ? 'off' : '');
      if (heard) cls.push('heard');
      if (l.again) cls.push('again');
      if (l.ack) cls.push('ack');
      if (idx >= animFrom) cls.push('enter');
      const m = el('div', cls.join(' '));
      const meta = el('div', 'meta');
      const nt = netTag(l.net);
      meta.append(el('span', 'who', whoLabel(l)), nt || '', el('span', 'ts', fmtT(l.t)));
      const txt = el('div', 'txt', l.text);
      if (l.cut) txt.append(' ', el('span', 'cut', '[נקטע]'));
      m.append(meta, txt);
      (hints[idx] || []).forEach(function (c) { m.appendChild(el('div', 'code-hint', c.word + ': ' + c.meaning)); });
      if (idx === wait) m.appendChild(el('span', 'flag', session.pending.relay ? 'להעביר ל' + session.pending.expect.replyTo
        : pendingPoint().reveal ? 'נדרשת החלטה' : 'נדרשת תשובה'));
      if (DEV && l.draft) m.appendChild(el('span', 'flag draft', 'טיוטה'));
      if (DEV && l.again && l.reasons) m.appendChild(el('div', 'why', l.reasons.map(function (r) { return r.message + (r.detail ? ' (' + (typeof r.detail === 'string' ? r.detail : JSON.stringify(r.detail)) + ')' : ''); }).join(' · ')));
      msgs.appendChild(m);
    }
    if (receiving() && phase === 'rx') {
      const nx = session.log[shown];
      const r = btn('rx', null, hurry);
      r.title = 'לחיצה מקצרת את ההמתנה';
      const bars = el('span', 'bars');
      for (let b = 0; b < 4; b++) bars.appendChild(el('i'));
      r.append(bars, el('span', null, 'קולט · ' + nx.from + (nx.to && nx.to !== scn.seat && nx.to !== 'כולם' ? ' ← ' + nx.to : '')), el('span', 'skip', 'דלג'));
      msgs.appendChild(r);
    } else if (receiving()) {
      const r = el('div', 'rx gap');
      r.append(el('span', 'static'));
      if (session.log[shown].quiet >= 4) { // שקט מתוכנן: רואים שהוא חלק מהסיפור ולא תקלה, ואפשר לקצר בלחיצה
        r.append(el('span', 'quiet', 'שקט ברשת'));
        r.onclick = hurry;
        r.title = 'לחיצה מקצרת את ההמתנה';
      }
      msgs.appendChild(r);
    }
    wrap.appendChild(msgs);

    if (session.finished && !receiving()) {
      const c = el('div', 'composer done');
      c.appendChild(el('p', 'muted', 'הרשת שקטה. הלילה נגמר.'));
      c.appendChild(btn('btn', 'לחשיפה', function () { go('end'); }));
      wrap.appendChild(c);
    } else {
      wrap.appendChild(drawComposer());
    }

    // צד שמאל במחשב: כרטיס ופנקס פתוחים תמיד
    const side = el('aside', 'side');
    const cardBox = el('div', 'side-card');
    cardBox.dataset.scroll = 'side-card';
    cardBox.appendChild(el('h3', null, 'כרטיס קודים'));
    cardTables(cardBox);
    const notesBox = el('div', 'side-notes');
    notesBox.appendChild(el('h3', null, 'פנקס'));
    notesBox.appendChild(notesArea('inline'));
    side.append(cardBox, notesBox);
    wrap.appendChild(side);

    root.appendChild(wrap);
    if (sheet === 'card') root.appendChild(drawCardSheet());
    if (sheet === 'notes') root.appendChild(drawNotesSheet());
    if (sheet === 'map') root.appendChild(drawMapSheet());
    if (sheet === 'help') root.appendChild(drawHelpSheet());
  }

  // כרטיס הקודים. לחיצה על קוד מוסיפה אותו לתשדורת (ובטלפון גם סוגרת את השכבה).
  function cardTables(box) {
    const names = { actions: 'פעולות', areas: 'אזורים', reports: 'דיווחים נכנסים', general: 'מילים כלליות' };
    const canAdd = session && !session.finished;
    Object.keys(scn.card).forEach(function (k) {
      box.appendChild(el('h4', null, (scn.cardNames || {})[k] || names[k]));
      const t = el('table', 'card');
      scn.card[k].forEach(function (c) {
        const tr = el('tr');
        const word = el('td');
        if (canAdd) {
          word.appendChild(btn('code', c.word, function () { chips.push(c.word); sheet = null; draw(); }));
        } else {
          word.textContent = c.word;
        }
        tr.append(word, el('td', null, c.meaning));
        t.appendChild(tr);
      });
      box.appendChild(t);
    });
    if (canAdd) box.appendChild(el('p', 'muted small', 'לחיצה על קוד מוסיפה אותו לתשדורת.'));
  }

  function notesArea(where) {
    const ta = el('textarea', 'notes');
    ta.dataset.keep = 'notes-' + where; // נשמר בפוקוס גם כשהמסך מצויר מחדש
    ta.placeholder = 'רשום לעצמך מה קלטת ברשת. הפנקס לא מתעדכן לבד.';
    ta.value = notes;
    ta.addEventListener('input', function () { notes = ta.value; store.set('kodkod.notes.' + scn.id, notes); });
    return ta;
  }

  function drawComposer() {
    const busy = receiving();
    const c = el('div', 'composer');
    const row = el('div', 'crow');
    const tools = el('div', 'tools');
    tools.append(
      btn('mini', '⌫', function () { chips.pop(); draw(); }),
      btn('mini', 'נקה', function () { chips = []; draw(); })
    );
    if (!busy && K.canSkip(session)) {
      tools.appendChild(btn('mini', 'לא משדר', function () {
        K.skip(session); chips = []; lastParse = null; pump();
      }));
    }
    row.append(el('span', null, 'תשדורת יוצאת'), tools);

    // בורר רשת: משדרים רק ברשת אחת. התחנות שבכל רשת כתובות על הכפתור.
    const netsEl = el('div', 'nets');
    Object.keys(scn.nets || {}).forEach(function (k, i) {
      const who = Object.keys(scn.callsigns).filter(function (c) { return c !== scn.seat && K.netOf(scn, c) === k; });
      const b = btn('net net-' + i + (k === net ? ' on' : ''), null, function () { net = k; netMsg = ''; draw(); });
      b.append(el('strong', null, scn.nets[k].label), el('span', null, who.join(' · ')));
      netsEl.appendChild(b);
    });

    const box = el('div', 'chipbox');
    chips.forEach(function (w, i) {
      box.appendChild(btn('chip sel', w, function () { chips.splice(i, 1); draw(); }));
    });

    const tb = el('div', 'tabs');
    const all = tabs();
    all.forEach(function (t) {
      tb.appendChild(btn(t.id === tab ? 'on' : '', t.label, function () { tab = t.id; draw(); }));
    });
    const grid = el('div', 'grid');
    grid.dataset.scroll = 'grid-' + tab; // לכל לשונית מקום גלילה משלה
    all.find(function (t) { return t.id === tab; }).words.forEach(function (w) {
      grid.appendChild(btn('chip', w, function () { chips.push(w); draw(); }));
    });
    if (tab === 'say' && !grid.childNodes.length) {
      grid.appendChild(el('p', 'muted small', heardPoint() ? 'לתשובה הזו יש מילת קוד או מילת נוהל. חפש בלשוניות "כרטיס" ו"נוהל".' : 'כשיפנו אליך, יופיעו כאן דרכים לענות.'));
    }

    const send = el('div', 'send');
    const go1 = btn('btn', 'שדר', submit);
    go1.disabled = !chips.length || busy;
    send.appendChild(go1);
    // דיבור: לחיצה מתחילה, לחיצה נוספת מסיימת
    const ptt = btn('btn ghost ptt' + (recording ? ' rec' : ''), recording ? 'סיים' : 'דבר', voiceToggle);
    ptt.disabled = busy && !recording;
    send.appendChild(ptt);

    c.append(row, Object.keys(scn.nets || {}).length > 1 ? netsEl : '', box, tb, grid, send);
    if (netMsg) c.appendChild(el('p', 'voice-msg', netMsg));
    if (voiceMsg) c.appendChild(el('p', 'voice-msg', voiceMsg));
    if (voiceTrail.length) c.appendChild(el('p', 'voice-trail', voiceTrail.join(' › ')));
    if (DEV && lastParse) {
      c.appendChild(el('pre', 'dev', JSON.stringify({
        ok: lastParse.ok,
        errors: lastParse.errors.map(function (x) { return x.code + ': ' + x.message + (x.detail ? ' ' + JSON.stringify(x.detail) : ''); }),
        warnings: (lastParse.warnings || []).map(function (x) { return x.code + ': ' + x.message; }),
        point: session.pending && session.pending.expect.point,
        codes: lastParse.codes, time: lastParse.time, words: lastParse.words, unknown: lastParse.unknown,
        answers: session.answers
      }, null, 1)));
    }
    return c;
  }

  function submit() {
    if (!chips.length || session.finished || receiving()) return;
    S.tx();
    voiceMsg = ''; voiceTrail = [];
    if (!net) net = K.defaultNet(scn);
    lastParse = K.submit(session, chips.join(' '), { net: net });
    const wn = lastParse.errors.find(function (x) { return x.code === 'WRONG_NET'; });
    netMsg = wn ? wn.detail.to + ' לא נמצא ב' + K.netLabel(scn, net) + ', אז הוא לא שמע אותך. הוא ב' + wn.detail.label + ': עבור רשת ושדר שוב.' : '';
    const clear = lastParse.errors.find(function (x) { return x.code === 'CLEAR_SPEECH'; });
    if (clear) netMsg = clear.message;
    chips = [];
    pump();
  }

  /* ---------- דיבור ----------
   * לוחצים "דבר" ומדברים. המילים נכנסות לתיבה תוך כדי (גם לפני שהדפדפן בטוח בהן).
   * לוחצים שוב לסיום (או שהדפדפן עוצר לבד אחרי שקט). מתחת לכפתור: מה קורה עכשיו, ושרשרת
   * האירועים מהדפדפן, כדי שיהיה אפשר להבין מה לא עובד. */
  const VOICE_ERRORS = {
    'not-allowed': 'אין גישה למיקרופון. צריך לאשר אותו בדפדפן (בסמל המנעול או המצלמה שליד הכתובת).',
    'service-not-allowed': 'הדפדפן חוסם את שירות זיהוי הדיבור. נסה בכרום או באדג׳ (לא בדפדפן מובנה של אפליקציה).',
    'audio-capture': 'לא נמצא מיקרופון, או שתוכנה אחרת תופסת אותו.',
    'network': 'זיהוי הדיבור צריך חיבור לאינטרנט (הדפדפן שולח את הקול לשרת שלו).',
    'no-speech': 'המיקרופון פתוח, אבל לא נשמע דיבור. בדוק שזה המיקרופון הנכון ושהוא לא מושתק.',
    'language-not-supported': 'הדפדפן לא מזהה דיבור בעברית.',
    'aborted': 'ההקלטה נעצרה לפני שהתחילה.'
  };
  let rec = null, voiceTrail = [], voiceLang = 'he-IL', vocab = null;
  // זמנים של הקשבה (מילישניות): כמה שקט אחרי הדיבור עד שמסיימים, כמה מחכים למילה הראשונה, ומקסימום
  const VOICE_QUIET_MS = 2500, VOICE_FIRST_MS = 7000, VOICE_MAX_MS = 25000;

  function browserName() {
    const ua = navigator.userAgent;
    if (/Firefox\//.test(ua)) return 'Firefox';
    if (/Edg\//.test(ua)) return 'Edge';
    if (/OPR\//.test(ua)) return 'Opera';
    if (/Claude\//.test(ua)) return 'Claude app';
    if (navigator.brave) return 'Brave';
    if (/Chrome\//.test(ua)) return 'Chrome';
    if (/Safari\//.test(ua)) return 'Safari';
    const brands = ((navigator.userAgentData && navigator.userAgentData.brands) || [])
      .map(function (b) { return b.brand; }).filter(function (b) { return !/Not.?A.?Brand|Chromium/i.test(b); });
    return brands.join('/') || ('other: ' + ua.slice(0, 60));
  }

  // דפדפנים שזיהוי הדיבור שלהם בעברית חלש
  function weakHint() {
    return browserName() === 'Firefox' ? ' בפיירפוקס זיהוי הדיבור בעברית חלש מאוד. בכרום או באדג׳ זה עובד הרבה יותר טוב.' : '';
  }

  function trail(x) { voiceTrail.push(x); if (voiceTrail.length > 14) voiceTrail.shift(); }

  function voiceToggle() {
    if (recording) { if (rec) try { rec.stop(); } catch (e) { /* כבר נעצר */ } return; }
    if (receiving()) return;
    voiceTrail = [];
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { voiceMsg = 'הדפדפן הזה לא יודע לזהות דיבור. נסה בכרום או באדג׳, או בחר מילים מהלשוניות.'; trail('אין SpeechRecognition'); draw(); return; }
    if (!window.isSecureContext) {
      voiceMsg = 'זיהוי דיבור עובד רק בכתובת מאובטחת (https) או ב-localhost. הכתובת עכשיו: ' + location.host + '.';
      trail('לא מאובטח'); draw(); return;
    }
    if (navigator.permissions && navigator.permissions.query) {
      navigator.permissions.query({ name: 'microphone' }).then(function (st) { trail('הרשאה: ' + st.state); draw(); }).catch(function () {});
    }
    const base = chips.slice();
    const r = new SR();
    r.lang = voiceLang;
    // מקשיבים ברציפות, ומסיימים בעצמנו אחרי שקט (הדפדפן לבד עוצר מהר מדי, באמצע משפט)
    r.continuous = true;
    r.interimResults = true;
    r.maxAlternatives = 5; // כמה ניחושים, ובוחרים את זה שהכי מתאים למילון של המשחק
    let gotWords = false, err = null, heardRaw = '', fixedText = '';
    if (!vocab) vocab = K.vocabulary(scn);
    const keep = K.knownWords(scn);
    // שעון שקט: מתחיל מחדש בכל פעם שנשמעות מילים. עד המילה הראשונה יש יותר זמן.
    let quiet = null;
    const stopNow = function (why) { trail(why); try { r.stop(); } catch (e) { /* כבר נעצר */ } };
    const arm = function (ms) { clearTimeout(quiet); quiet = setTimeout(function () { stopNow('שקט'); }, ms); };
    const cap = setTimeout(function () { stopNow('מקסימום'); }, VOICE_MAX_MS);
    r.onstart = function () {
      trail('start'); arm(VOICE_FIRST_MS);
      voiceMsg = 'מקשיב. דבר עכשיו. כשתפסיק לדבר, אסיים לבד אחרי ' + (VOICE_QUIET_MS / 1000) + ' שניות (או לחץ "סיים").';
      draw();
    };
    r.onaudiostart = function () { trail('audio'); };
    r.onsoundstart = function () { trail('sound'); };
    r.onspeechstart = function () { trail('speech'); arm(VOICE_QUIET_MS + 4000); voiceMsg = 'שומע דיבור…'; draw(); };
    r.onspeechend = function () { trail('speechend'); arm(VOICE_QUIET_MS); };
    r.onresult = function (ev) {
      // לכל קטע: הניחוש שהכי קרוב למילון, אחרי הצמדה למילים של המשחק ("פודקוד" -> "קודקוד")
      let raw = '';
      const words = [];
      for (let i = 0; i < ev.results.length; i++) {
        const res = ev.results[i];
        let best = null, bestRaw = '';
        for (let a = 0; a < res.length; a++) {
          const s = K.snapWords(K.tokenize(res[a].transcript), vocab, keep);
          if (!best || s.cost < best.cost) { best = s; bestRaw = res[a].transcript; }
        }
        if (best) { raw += ' ' + bestRaw; Array.prototype.push.apply(words, best.words); }
      }
      heardRaw = K.tokenize(raw).join(' ');
      fixedText = words.join(' ');
      gotWords = gotWords || words.length > 0;
      chips = base.concat(words); // המילים נכנסות מיד, ומתעדכנות כשהדפדפן מתקן את עצמו
      arm(VOICE_QUIET_MS);
      trail('result');
      draw();
    };
    let nomatch = false;
    r.onnomatch = function () { nomatch = true; trail('nomatch'); };
    r.onerror = function (ev) { err = ev.error; trail('error: ' + ev.error); };
    r.onend = function () {
      clearTimeout(quiet); clearTimeout(cap);
      trail('end');
      recording = false; rec = null;
      S.pttUp();
      if (err === 'language-not-supported' && voiceLang === 'he-IL') {
        voiceLang = 'iw-IL'; // שם ישן של עברית, יש דפדפנים שמכירים רק אותו
        voiceMsg = 'מנסה שוב עם קוד שפה אחר… לחץ "דבר" שוב.';
      } else if (err && err !== 'aborted') {
        voiceMsg = VOICE_ERRORS[err] || ('זיהוי הדיבור נכשל (' + err + ').');
      } else if (!gotWords && nomatch) {
        voiceMsg = 'המיקרופון שמע קול, אבל הדפדפן לא זיהה בו מילים בעברית. דבר ברור, קרוב למיקרופון, ובלי רעש ברקע.' + weakHint();
      } else if (!gotWords) {
        voiceMsg = 'לא נקלטו מילים. נסה שוב, קרוב יותר למיקרופון.' + weakHint();
      } else {
        voiceMsg = (heardRaw !== fixedText ? 'נשמע: "' + heardRaw + '". תוקן לפי המילון. ' : '') +
          'בדוק את המילים בתיבה (אפשר למחוק מילה בלחיצה), ואז "שדר".';
      }
      draw();
    };
    voiceMsg = 'מבקש את המיקרופון…'; recording = true; rec = r;
    S.pttDown();
    trail(browserName());
    try { r.start(); trail('lang ' + voiceLang); } catch (e) {
      // לא התחיל: מחזירים את הקול של המשחק (הושתק לקראת הדיבור) ומנקים את השעונים
      clearTimeout(quiet); clearTimeout(cap); S.pttUp();
      recording = false; rec = null; voiceMsg = 'זיהוי הדיבור לא הצליח להתחיל: ' + e.message; trail('throw');
    }
    draw();
  }

  function sheetShell(title) {
    const sh = el('div', 'sheet');
    sh.addEventListener('click', function (ev) { if (ev.target === sh) { sheet = null; draw(); } });
    const box = el('div');
    box.dataset.scroll = 'sheet-' + title;
    box.appendChild(el('h3', null, title));
    sh.appendChild(box);
    return { sh: sh, box: box };
  }

  function drawCardSheet() {
    const s = sheetShell('כרטיס קודים');
    cardTables(s.box);
    s.box.appendChild(btn('btn ghost', 'סגור', function () { sheet = null; draw(); }));
    return s.sh;
  }

  function drawNotesSheet() {
    const s = sheetShell('פנקס');
    const ta = notesArea('sheet');
    s.box.appendChild(ta);
    s.box.appendChild(btn('btn ghost', 'סגור', function () { sheet = null; draw(); }));
    setTimeout(function () { ta.focus(); }, 0);
    return s.sh;
  }

  // ספוילר: כותרת, ותוכן מטושטש עד שלוחצים עליו. נפתח רק לתשדורת הנוכחית (key).
  function spoiler(key, title, warn, lines, cls, note) {
    const open = helpOpen.indexOf(key) !== -1;
    const wrap = el('div');
    wrap.appendChild(el('h4', null, title));
    const sp = el('div', 'help-spoiler' + (open ? ' open' : ''));
    const inner = el('div', 'help-spoiler-inner');
    lines.forEach(function (x) { inner.appendChild(el('p', cls, x)); });
    if (note) inner.appendChild(el('p', 'muted small', note));
    sp.appendChild(inner);
    if (!open) {
      const cover = btn('help-spoiler-cover', null, function () { helpOpen.push(key); draw(); });
      cover.append(el('strong', null, warn), el('span', null, 'כדאי לנסות קודם לבד. לחיצה פותחת.'));
      sp.appendChild(cover);
    }
    wrap.appendChild(sp);
    return wrap;
  }

  // "מה לומר?": מה קורה, איך בונים תשובה, ודוגמאות רק אם מבקשים
  function drawHelpSheet() {
    const s = sheetShell('מה אני אמור לומר?');
    const b = s.box;
    const h = K.helpFor(session);
    if (!h.waiting || receiving()) {
      b.appendChild(el('p', null, 'עכשיו לא צריך לענות. מקשיבים לרשת, ורושמים בפנקס מה ששומעים.'));
      b.appendChild(el('p', 'muted small', 'כשמישהו יפנה אליך, תופיע על ההודעה שלו תווית "נדרשת תשובה".'));
    } else {
      b.appendChild(el('h4', null, 'מה קורה'));
      if (h.update) b.appendChild(el('p', 'help-update', h.update));
      b.appendChild(el('p', null, h.situation));
      if (h.why.length) {
        b.appendChild(el('h4', null, 'למה לא קיבלו את התשדורת שלך'));
        const ul = el('ul', 'help-why');
        h.why.forEach(function (w) { ul.appendChild(el('li', null, w)); });
        b.appendChild(ul);
      }
      b.appendChild(el('h4', null, 'איך בונים תשובה'));
      b.appendChild(el('p', 'help-pattern', h.pattern));
      const ul = el('ul', 'help-rules');
      const rules = ['קודם למי אתה פונה, אחר כך "כאן" והכינוי שלך (' + scn.seat + ').'];
      if (Object.keys(scn.nets || {}).length > 1) rules.push('משדרים ל' + h.caller + ' ב' + h.netLabel + ' (בוחרים רשת מעל התיבה).');
      rules.push(
        'מסיימים ב"עבור". "סוף" אומר רק מי שמנהל את הרשת (' + (scn.rules.mayEndWithOut || [scn.rules.commander]).join(', ') +
          (scn.rules.seatEndsNet ? ', ואתה ב' + K.netLabel(scn, scn.rules.seatEndsNet) : '') + ').',
        'קוד מהכרטיס אומרים פעמיים: קוד, "אומר שנית", קוד.',
        'לא הבנת? אומרים "אמור שנית".');
      if (h.canSkip) rules.push('אפשר גם לא לענות: כפתור "לא משדר".');
      rules.forEach(function (x) { ul.appendChild(el('li', null, x)); });
      b.appendChild(ul);
      b.appendChild(el('p', 'muted small', 'בוחרים מילים מהלשוניות למטה, ולוחצים "שדר".'));

      // שני ספוילרים, מטושטשים עד שלוחצים, ונסגרים מחדש בכל תשדורת:
      //   חצי: מה אפשר להגיד במילים פשוטות (את התרגום לנדב"ר עושים לבד). מלא: התשובה בנדב"ר.
      if (h.intents.length) {
        b.appendChild(spoiler(h.key + ':half', 'חצי ספוילר: ' + (h.decision ? 'מה האפשרויות שלי' : 'מה צריך להגיד'),
          'אומר מה להגיד, בלי הקודים', h.intents, 'help-intent',
          (K.isPlain(scn) ? 'תגיד את זה במילים שלך: מען, כאן, ' + scn.seat + ', ההודעה, עבור.'
            : 'תתרגם לנדב"ר: מען, כאן, ' + scn.seat + ', הקוד מהכרטיס פעמיים, עבור.') + (h.decision ? ' הסדר לא אומר כלום.' : '')));
      }
      b.appendChild(spoiler(h.key + ':full', 'ספוילר מלא: ' + (h.decision ? 'האפשרויות בנדב"ר' : 'התשובה בנדב"ר'),
        'זה מגלה את התשובה', h.examples, 'help-example',
        h.decision ? 'הסדר לא אומר כלום. אין כאן תשובה מסומנת.' : ''));
    }
    b.appendChild(btn('btn', 'סגור', function () { sheet = null; draw(); }));
    b.appendChild(reportLink());
    return s.sh;
  }

  /* ---------- חשיפה ---------- */

  // חשיפה: מה בחרת מול מה שהם עשו. ספירה, לא ציון (Asper אישר 25.12).
  function drawHistory(dp, hist) {
    dp.appendChild(el('div', 'hist-count', hist.same + ' מתוך ' + hist.total + ' החלטות כמו במציאות'));
    dp.appendChild(el('p', 'muted small', 'זה לא ציון. גם מי שהיה שם לא ידע איך זה ייגמר.'));
    const row = function (d, k, text) {
      const r = el('div', 'hist-row');
      r.append(el('span', 'k', k + ': '), text);
      d.appendChild(r);
    };
    hist.items.forEach(function (i) {
      const d = el('div', 'dec' + (i.same ? ' same' : ''));
      const head = el('div', 'hist-head');
      head.append(el('b', null, scn.points[i.line.point].title), el('span', 'hist-tag', i.same ? 'כמו במציאות' : i.real ? 'אחרת' : 'לא קרה במציאות'));
      d.appendChild(head);
      row(d, 'בחרת', i.chose || 'לא ענית');
      row(d, i.line.kind === 'historical' ? 'מה קרה' : 'מה קרה במשחק', i.line.text);
      if (!i.same && i.real) row(d, 'במציאות', i.real);
      row(d, i.real ? 'למה הם בחרו ככה' : 'למה זה לא נספר', i.why);
      if (i.line.meaning) d.appendChild(el('small', null, i.line.meaning));
      dp.appendChild(d);
    });
  }

  function drawEnd(root) {
    markRevealed(scn.id); // מכאן דפי הספוילר של התיק בוויקי פתוחים
    const wrap = el('div', 'screen reveal');
    wrap.appendChild(bar('קשר', 'radio', 'חשיפה'));
    wrap.append(el('h2', null, scn.reveal.title), el('div', 'when', scn.reveal.when), el('p', null, scn.reveal.text));
    if (scn.reveal.twist) wrap.appendChild(el('p', null, scn.reveal.twist));
    if (scn.reveal.wikiPage) {
      wrap.appendChild(btn('btn ghost small wiki-cta', 'לקרוא עוד ב-Vermilion ›', function () { openWiki(scn.reveal.wikiPage); }));
    }

    if (scn.reveal.map) { const mp = el('div', 'panel map-panel'); mp.append(el('h3', null, scn.reveal.map.title), mapSketch(scn.reveal.map)); wrap.appendChild(mp); }
    if (scn.reveal.unsure) {
      const up = el('div', 'panel');
      up.appendChild(el('h3', null, 'מה לא בטוח'));
      const ul = el('ul'); scn.reveal.unsure.forEach(function (x) { ul.appendChild(el('li', null, x)); });
      up.appendChild(ul); wrap.appendChild(up);
    }

    const dp = el('div', 'panel');
    dp.appendChild(el('h3', null, 'ההחלטות שלך'));
    const hist = K.historyOf(session);
    if (hist) drawHistory(dp, hist);
    else session.log.filter(function (l) { return l.type === 'outcome'; }).forEach(function (l) {
      const d = el('div', 'dec');
      d.appendChild(el('div', null, scn.points[l.point].title || l.point));
      d.appendChild(el('div', null, l.text));
      d.appendChild(el('small', null, (l.kind === 'historical' ? 'היסטורי' : 'הדמיה') + (l.meaning ? ' · ' + l.meaning : '')));
      dp.appendChild(d);
    });
    wrap.appendChild(dp);

    // הנוהל שלך: אזהרות שנאספו במהלך המשחק (הודעות שעברו, אבל לא לפי הנוהל המלא)
    const np = el('div', 'panel');
    np.appendChild(el('h3', null, 'הנוהל שלך'));
    const groups = {};
    session.warnings.forEach(function (w) {
      if (!groups[w.code]) groups[w.code] = { message: w.message, count: 0, example: w.text };
      groups[w.code].count++;
    });
    const codes = Object.keys(groups);
    if (!codes.length) {
      np.appendChild(el('p', null, 'כל התשדורות שלך היו לפי הנוהל.'));
    } else {
      codes.forEach(function (c) {
        const g = groups[c];
        const d = el('div', 'dec');
        d.appendChild(el('div', null, g.message + (g.count > 1 ? ' (' + g.count + ' פעמים)' : '')));
        d.appendChild(el('small', null, 'למשל: ' + g.example));
        np.appendChild(d);
      });
    }
    wrap.appendChild(np);

    const jp = el('div', 'panel');
    jp.appendChild(el('h3', null, 'יומן מפקד'));
    const areas = scn.journalQuestions.map(function (q) {
      jp.appendChild(el('div', null, q));
      const ta = el('textarea'); jp.appendChild(ta); return ta;
    });
    const save = btn('btn', savedNow ? 'נשמר ביומן' : 'שמור ביומן', function () {
      const j = store.journal();
      j.push({
        id: scn.id, title: scn.reveal.title, date: new Date().toISOString(), answers: session.answers,
        notes: notes,
        reflections: scn.journalQuestions.map(function (q, i) { return { q: q, a: areas[i].value }; })
      });
      savedNow = store.set('kodkod.journal', j);
      save.textContent = savedNow ? 'נשמר ביומן' : 'לא הצלחתי לשמור (אחסון חסום)';
      save.disabled = savedNow;
    });
    save.disabled = savedNow;
    jp.appendChild(save);
    wrap.appendChild(jp);
    const row = el('div', 'row');
    row.append(
      btn('btn ghost', 'שחק שוב', function () { startSession(); go('radio'); pump(); }),
      btn('btn ghost', 'לתיקים', function () { go('cases'); })
    );
    wrap.appendChild(row);
    root.appendChild(wrap);
  }

  /* ---------- יומן ---------- */

  function drawJournal(root) {
    const wrap = el('div', 'screen');
    wrap.append(el('h2', null, 'יומן מפקד'), el('div', 'sub', 'נשמר במכשיר הזה בלבד'));
    const j = store.journal();
    if (!j.length) wrap.appendChild(el('div', 'next', 'עוד אין רשומות. שחק תיק כדי להתחיל.'));
    const list = el('div', 'journal-grid');
    wrap.appendChild(list);
    j.slice().reverse().forEach(function (e) {
      const p = el('div', 'panel entry');
      p.appendChild(el('h3', null, e.title));
      p.appendChild(el('div', 'd', new Date(e.date).toLocaleString('he-IL')));
      (e.reflections || []).forEach(function (r) {
        p.appendChild(el('div', 'q', r.q));
        p.appendChild(el('div', null, r.a || '(ריק)'));
      });
      if (e.notes) { p.appendChild(el('div', 'q', 'פנקס')); p.appendChild(el('div', 'pre', e.notes)); }
      list.appendChild(p);
    });
    const row = el('div', 'row');
    row.appendChild(btn('btn ghost small', 'ייצוא', function () {
      const blob = new Blob([JSON.stringify(store.journal(), null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = 'kodkod-journal.json'; a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    }));
    const file = el('input'); file.type = 'file'; file.accept = 'application/json'; file.hidden = true;
    file.addEventListener('change', function () {
      const f = file.files[0]; if (!f) return;
      f.text().then(function (t) {
        try {
          const inc = JSON.parse(t);
          if (!Array.isArray(inc)) throw new Error('not array');
          store.set('kodkod.journal', store.journal().concat(inc)); draw();
        } catch (e) { alert('הקובץ לא נראה כמו יומן של קודקוד.'); }
      });
    });
    row.append(btn('btn ghost small', 'ייבוא', function () { file.click(); }), file);
    wrap.appendChild(row);
    root.appendChild(wrap);
  }

  /* ---------- "משהו לא עובד?" (Asper 23.12) ----------
   * החלון והיומן ב-src/log.js, המייל ב-src/mail.js. כאן: הקישור, והמצב שנכנס לדיווח.
   * תוצאות שעוד לא נחשפו לא נכנסות, כדי שהדיווח לא יגלה לשחקן את הקרב. */
  function reportLink() {
    return btn('report-link', 'משהו לא עובד?', function () { S.ui('click'); window.KodKodLog.open(); });
  }
  window.KodKodLog.context = function () {
    const L = ['גרסה: ' + VERSION + ' · ' + BUILD, 'איפה: ' + screen + (screen === 'wiki' && wikiPage ? ' › ' + wikiPage : '')];
    if (session) {
      L.push('', '=== הקרב הפתוח: ' + scn.id + ', ' + fmtT(clockT()) + ' ===');
      session.log.slice(0, shown).filter(function (l) { return l.type !== 'outcome'; }).slice(-20).forEach(function (l) {
        L.push(whoLabel(l) + ': ' + l.text + (l.type === 'player' && !l.valid ? ' (לא התקבלה)' : ''));
      });
      if (lastParse && lastParse.errors.length) L.push('למה לא התקבלה האחרונה: ' + lastParse.errors.map(function (e) { return e.code; }).join(', '));
    }
    if (voiceTrail.length) L.push('זיהוי דיבור: ' + voiceTrail.join(' > '));
    return L;
  };

  /* ---------- ציור ---------- */

  function draw() {
    // שדה שהשחקן כותב בו (פנקס) נשאר בפוקוס, עם הסמן באותו מקום, גם כשהמסך מצויר מחדש
    const ae = document.activeElement;
    const keep = ae && ae.dataset && ae.dataset.keep;
    const sel = keep ? [ae.selectionStart, ae.selectionEnd, ae.scrollTop] : null;

    // מקומות גלילה: כל ציור בונה את המסך מחדש, אז שומרים ומחזירים מיד (בלי קפיצה)
    const saved = {};
    appEl.querySelectorAll('[data-scroll]').forEach(function (n) {
      saved[n.dataset.scroll] = { top: n.scrollTop, bottom: n.scrollTop + n.clientHeight >= n.scrollHeight - 8 };
    });
    const winY = window.scrollY, sameScreen = drawnScreen === screen;

    window.KodKodBarzelan.unmount();
    appEl.textContent = '';
    appEl.classList.remove('full');
    if (screen === 'cases') drawCases(appEl);
    else if (screen === 'briefing') drawBriefing(appEl);
    else if (screen === 'radio') drawRadio(appEl);
    else if (screen === 'end') drawEnd(appEl);
    else if (screen === 'journal') drawJournal(appEl);
    else if (screen === 'welcome') drawWelcome(appEl);
    else if (screen === 'wiki') drawWiki(appEl);
    else if (screen === 'changes') drawChanges(appEl);
    else if (screen === 'author') drawAuthor(appEl);
    else if (screen === 'barzelan') drawBarzelan(appEl);
    drawNav();

    appEl.querySelectorAll('[data-scroll]').forEach(function (n) {
      const k = n.dataset.scroll, s = saved[k];
      if (k === 'msgs') {
        // הודעה חדשה, או שהשחקן היה למטה: לסוף. אם גלל למעלה לקרוא: נשאר שם.
        const fresh = session && shown !== msgsSeen;
        n.scrollTop = (!s || s.bottom || fresh) ? n.scrollHeight : s.top;
      } else if (s && sameScreen) {
        n.scrollTop = s.top;
      }
    });
    if (screen === 'radio' && session) msgsSeen = shown;
    if (sameScreen) window.scrollTo(0, winY);
    drawnScreen = screen;

    // רחש רקע רק בדף הקשר, כשהרשת חיה
    const amb = screen === 'radio' && !!session && !session.finished;
    if (amb !== ambientNow) { ambientNow = amb; S.setAmbient(amb); }

    if (keep) {
      const n = appEl.querySelector('[data-keep="' + keep + '"]');
      if (n && n.offsetParent !== null) {
        n.focus();
        try { n.setSelectionRange(sel[0], sel[1]); } catch (e) { /* לא שדה טקסט */ }
        n.scrollTop = sel[2];
      }
    }
  }

  /* ---------- טעינה ----------
   * התרחישים נטענים ארוזים (scenarios/<id>.dat, ראו tools/pack_scenarios.py).
   * no-store: כדי שתיקון ייראה מיד, בלי מטמון של הדפדפן. */
  function getJson(url) { return fetch(url, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error(url + ' ' + r.status); return r.json(); }); }
  function getText(url) { return fetch(url, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error(url + ' ' + r.status); return r.text(); }); }

  // צלילים: הדפדפן מרשה לנגן רק אחרי פעולה של המשתמש
  S.setEnabled(store.get('kodkod.sound', true));
  document.addEventListener('pointerdown', function () { S.unlock(); }, true);
  document.addEventListener('keydown', function () { S.unlock(); }, true);

  // קישור ישיר: ‎/#author. מנקים את הכתובת, כדי שרענון אחרי שיצאו מהעמוד לא יחזיר אליו ושאפשר יהיה ללחוץ שוב
  function authorHash() {
    if (location.hash !== '#author') return false;
    history.replaceState(null, '', location.pathname + location.search);
    return true;
  }
  window.addEventListener('hashchange', function () { if (scn && authorHash()) go('author'); });

  let scenarios = [];

  Promise.all([getJson('scenarios/index.json'), getJson('data/dictionary.json')]).then(function (res) {
    const dict = res[1];
    delete dict._note;
    return Promise.all(res[0].scenarios.map(function (id) {
      return getText('scenarios/' + id + '.dat').then(function (blob) { return K.unpack(blob, id); });
    })).then(function (list) {
      scenarios = list;
      scenarios.forEach(function (x) { x.dictionary = dict; });
      scn = scenarios[0];
    });
  }).then(dailyTap).then(function (tapped) {
    skipNewsForNewcomer();
    if (tapped) { screen = 'wiki'; }
    else if (location.hash === '#radio') { startSession(); screen = 'radio'; pump(); } // קיצור דרך לפיתוח
    else if (location.hash === '#wiki') { screen = 'wiki'; }
    else if (authorHash()) { screen = 'author'; }
    else if (!store.get('kodkod.welcomed', false)) { screen = 'welcome'; } // כניסה ראשונה
    draw();
  }).catch(function (e) {
    appEl.textContent = 'לא הצלחתי לטעון את המשחק. צריך להגיש את התיקייה דרך שרת (python serve.py), לא לפתוח כקובץ. ' + e;
    if (window.console) console.error(e);
  });

  // אפליקציה לטלפון: service worker שומר עותק לשימוש בלי אינטרנט (sw.js)
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () { /* לא קריטי */ }); dailySync(); });
    const back = function () { if (scn) dailyTap().then(function (t) { if (t) go('wiki'); }); };
    navigator.serviceWorker.addEventListener('message', function (e) { if (e.data === 'daily') back(); });
    document.addEventListener('visibilitychange', function () { if (!document.hidden) back(); });
  }
})();
