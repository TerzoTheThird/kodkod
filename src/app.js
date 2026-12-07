/* קודקוד: ממשק. כל הלוגיקה של הקשר במנוע (engine.js).
 * מצבי פיתוח בכתובת: ?dev=1 (פאנל מפתח, תוצאות מוסתרות, טיוטות), ?fast=1 (בלי השהיות).
 */
(function () {
  'use strict';
  const K = window.KodKod;
  const S = window.KodKodSound;
  const VERSION = '1.5'; // מעלים כשמעדכנים את האתר עם שינוי שהשחקן רואה
  const BUILD = '07.12.26 · ce0c22f'; // tools/make_site.py מחליף את זה בתאריך וב-commit של הבנייה
  const DEV = /[?&]dev=1/.test(location.search);
  const FAST = /[?&]fast=1/.test(location.search);
  const appEl = document.getElementById('app');
  const navEl = document.getElementById('nav');

  let scn, session, screen = 'cases';
  let chips = [];
  let tab = 'procedure';
  let sheet = null; // 'card' | 'notes' | 'help' | null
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
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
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

  /* ---------- ניווט תחתון ---------- */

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
    navEl.append(b1, b3, b2);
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
  const wikiOpenFolders = new Set();

  function openWiki(path, anchor) {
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
    }).catch(function () { wiki = 'error'; if (screen === 'wiki') draw(); });
  }

  function drawWiki(root) {
    const wrap = el('div', 'screen wiki');
    loadWiki();
    if (wiki === 'loading' || !wiki) { wrap.appendChild(el('p', 'muted', 'טוען את Vermilion…')); root.appendChild(wrap); return; }
    if (wiki === 'error') {
      wrap.appendChild(el('p', 'muted', 'לא הצלחתי לטעון את Vermilion. (בפיתוח: python tools/build.py)'));
      root.appendChild(wrap); return;
    }
    if (wikiPage) drawWikiPage(wrap); else drawWikiHome(wrap);
    root.appendChild(wrap);
  }

  function pageButton(p, snippet, locked) {
    const b = btn('wiki-item', null, function () { openWiki(p.path); });
    b.appendChild(el('span', 'wiki-title', (locked ? '🔒 ' : '') + p.title));
    if (snippet) b.appendChild(el('span', 'wiki-snippet', snippet));
    return b;
  }

  function drawWikiHome(wrap) {
    wrap.append(el('h2', 'vermilion', 'VERMILION'),
      el('div', 'sub', 'העז לדעת'));
    const search = el('input', 'wiki-search');
    search.type = 'search';
    search.placeholder = 'חיפוש בוויקי…';
    search.value = wikiQuery;
    search.dataset.keep = 'wiki-search';
    search.addEventListener('input', function () { wikiQuery = search.value; draw(); });
    wrap.appendChild(search);

    if (W.norm(wikiQuery).length >= 2) {
      const res = W.search(wiki, wikiQuery, function (p) { return spoilerLocked(p.path); });
      const list = el('div', 'wiki-list');
      if (!res.length) list.appendChild(el('p', 'muted', 'לא נמצא כלום.'));
      res.slice(0, 40).forEach(function (r) { list.appendChild(pageButton(r.page, r.snippet, r.locked)); });
      wrap.appendChild(list);
      return;
    }

    // עץ תיקיות: כל תיקייה נפתחת ונסגרת, וזוכרת את המצב כשהמסך מצויר מחדש
    const byHe = function (a, b) { return a.localeCompare(b, 'he'); };
    function folderInto(node, path, target) {
      Object.keys(node.folders).sort(byHe).forEach(function (name) {
        const sub = node.folders[name];
        const full = path ? path + '/' + name : name;
        const d = el('details', 'wiki-folder');
        d.open = wikiOpenFolders.has(full);
        d.addEventListener('toggle', function () { if (d.open) wikiOpenFolders.add(full); else wikiOpenFolders.delete(full); });
        d.appendChild(el('summary', null, name));
        const inner = el('div', 'wiki-folder-body');
        folderInto(sub, full, inner); // תת-תיקיות קודם, ואז הדפים
        sub.pages.slice().sort(function (a, b) { return byHe(a.title, b.title); }).forEach(function (p) {
          inner.appendChild(pageButton(p, null, spoilerLocked(p.path)));
        });
        d.appendChild(inner);
        target.appendChild(d);
      });
    }
    const box = el('div', 'wiki-tree');
    const root = W.tree(wiki);
    folderInto(root, '', box);
    // דפים שיושבים ישר בראש הוויקי (למשל אחרי שתיקיית "מערך למידה" הוצאה החוצה)
    root.pages.slice().sort(function (a, b) { return byHe(a.title, b.title); }).forEach(function (p) {
      box.appendChild(pageButton(p, null, spoilerLocked(p.path)));
    });
    wrap.appendChild(box);
    if (wiki.generated) wrap.appendChild(el('p', 'muted small', 'עודכן: ' + new Date(wiki.generated).toLocaleDateString('he-IL')));
  }

  function drawWikiPage(wrap) {
    const p = wiki.byPath.get(wikiPage);
    const top = el('div', 'bar');
    top.append(
      btn('', '› ' + (wikiStack.length && wikiStack[wikiStack.length - 1] ? 'חזרה' : 'Vermilion'), function () {
        wikiPage = wikiStack.length ? wikiStack.pop() : null; wikiAnchor = null; draw(); window.scrollTo(0, 0);
      }),
      btn('tag-btn', 'VERMILION', function () { wikiStack = []; wikiPage = null; draw(); window.scrollTo(0, 0); })
    );
    wrap.appendChild(top);
    if (!p) { wrap.appendChild(el('p', 'muted', 'הדף לא נמצא. אולי הוא הוסר או שונה שמו בוויקי.')); return; }

    wrap.append(el('div', 'crumbs', W.displayFolder(p.folder).join(' › ')), el('h2', null, p.title));

    if (spoilerLocked(p.path)) {
      const box = el('div', 'panel warn spoiler');
      box.appendChild(el('h3', null, '⚠️ ספוילר'));
      box.appendChild(el('p', null, 'הדף הזה חושף קרב מתיק שעוד לא שיחקת. מומלץ לשחק קודם.'));
      box.appendChild(btn('btn ghost', 'לפתוח בכל זאת', function () {
        const open = store.get('kodkod.spoilerOpen', []);
        open.push(p.path); store.set('kodkod.spoilerOpen', open); draw();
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
    // קישורים פנימיים נשארים באפליקציה, חיצוניים נפתחים בלשונית חדשה
    art.addEventListener('click', function (ev) {
      const a = ev.target.closest('a');
      if (!a) return;
      if (a.dataset.wiki) { ev.preventDefault(); openWiki(a.dataset.wiki, a.dataset.anchor); }
    });
    art.querySelectorAll('a[href^="http"]').forEach(function (a) { a.target = '_blank'; a.rel = 'noopener'; });
    art.querySelectorAll('h1,h2,h3,h4,h5,h6').forEach(function (h) { h.id = 'h-' + W.norm(h.textContent); });
    wrap.appendChild(art);
    if (wikiAnchor) {
      setTimeout(function () {
        const target = art.querySelector('[id="h-' + W.norm(wikiAnchor).replace(/"/g, '') + '"]');
        if (target) target.scrollIntoView({ block: 'start' });
      }, 0);
    }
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

  function drawCases(root) {
    const enter = drawnScreen !== 'cases';
    const anim = enter ? (booted ? ' home-in' : ' home-in home-boot') : '';
    if (enter) booted = true;
    // החלק העליון: מפה ברקע (רשת, טבעות, כוונת, קו גובה) שנמשכת מאחורי הכותרת ועד הכרטיס, כמו בעיצוב
    drawHud(root);
    const top = el('div', 'cases-top' + anim);
    top.appendChild(el('div', 'scan')); // קווי סריקה של צג ישן, ופס בהיר שעובר לאט מלמעלה למטה
    const map = svg(
      '<g stroke="#16241b" stroke-width="2"><path d="M20 0v460M120 0v460M320 0v460M0 60h420M0 160h420M0 360h420"/></g>' +
      '<circle cx="200" cy="70" r="140" stroke="#1f3328" stroke-width="3"/>' +
      '<circle cx="200" cy="68" r="90" stroke="#1f3328" stroke-width="2.5"/>' +
      '<circle cx="196" cy="60" r="46" stroke="#24402f" stroke-width="2"/>' +
      '<circle class="spin" cx="196" cy="60" r="33" stroke="#7de3a1" stroke-width="3" stroke-dasharray="10 8"/>' +
      '<circle class="dot" cx="196" cy="60" r="7" fill="#7de3a1" stroke="none"/>' +
      '<path d="M196 8v34M196 78v34M144 60h34M214 60h34" stroke="#7de3a1" stroke-width="3"/>' +
      '<path d="M0 258c30-12 60-16 90-8c40 12 70 60 130 85c60 22 130 35 200 57" stroke="#1f3328" stroke-width="3"/>',
      '0 0 420 460');
    map.setAttribute('class', 'map map-narrow');
    map.setAttribute('aria-hidden', 'true');
    top.appendChild(map);

    // מסך רחב (style.css): שתי שכבות. רשת וקווי גובה על כל רוחב המסך, וכוונת גדולה צמודה לכותרת.
    const grid = svg(
      '<g stroke="#16241b" stroke-width="1.5" vector-effect="non-scaling-stroke">' +
      '<path vector-effect="non-scaling-stroke" d="M60 0v440M260 0v440M460 0v440M760 0v440M1000 0v440M1200 0v440M1400 0v440M0 60h1600M0 160h1600M0 360h1600"/></g>' +
      '<path vector-effect="non-scaling-stroke" d="M0 300C200 250 330 250 470 320S800 420 1000 380S1350 290 1600 330" stroke="#1f3328" stroke-width="2.5"/>' +
      '<path vector-effect="non-scaling-stroke" d="M0 385C260 335 420 365 600 400S1000 440 1200 420S1500 380 1600 400" stroke="#18281e" stroke-width="2"/>',
      '0 0 1600 440');
    grid.setAttribute('class', 'map map-grid');
    grid.setAttribute('preserveAspectRatio', 'none');
    grid.setAttribute('aria-hidden', 'true');
    top.appendChild(grid);

    const inner = el('div', 'cases-inner');
    const rings = svg(
      '<circle cx="180" cy="180" r="170" stroke="#1f3328" stroke-width="3"/>' +
      '<circle cx="180" cy="180" r="110" stroke="#1f3328" stroke-width="2.5"/>' +
      '<circle cx="180" cy="180" r="56" stroke="#24402f" stroke-width="2"/>' +
      '<circle class="spin" cx="180" cy="180" r="40" stroke="#7de3a1" stroke-width="3" stroke-dasharray="12 9"/>' +
      '<circle class="dot" cx="180" cy="180" r="8" fill="#7de3a1" stroke="none"/>' +
      '<path d="M180 118v40M180 202v40M118 180h40M202 180h40" stroke="#7de3a1" stroke-width="3"/>',
      '0 0 360 360');
    rings.setAttribute('class', 'map map-rings');
    rings.setAttribute('aria-hidden', 'true');

    const hero = el('div', 'hero');
    const motto = el('div', 'motto');
    motto.appendChild(el('span', null, 'AUT VIAM INVENIAM AUT FACIAM'));
    hero.append(el('h1', null, 'קודקוד'), motto, rings); // הכוונת הגדולה (מחשב) צמודה לכותרת משמאל, לא עליה
    inner.appendChild(hero);

    const help = el('div', 'help-row');
    help.appendChild(btn('help', 'צריכים עזרה?', function () { S.ui('click'); go('welcome'); }));
    inner.appendChild(help);

    const s = el('div', 'sect');
    s.append(el('span', null, 'מה כבר יכול להשתבש?'), el('span', 'num', '01'));
    inner.appendChild(s);
    top.appendChild(inner);
    root.appendChild(top);

    const played = revealed(scn.id);
    const c = el('div', 'case');
    const head = el('div', 'top');
    head.append(el('span', null, 'תיק ' + (scn.number || '01')), el('span', 'badge' + (played ? ' done' : ''), played ? 'שוחק' : 'לא שוחק'));
    c.append(head, el('div', 'redact'));
    [['תפקיד', scn.seat], ['הקרב', played ? scn.reveal.title : 'נחשף בסיום']].forEach(function (kv) {
      const r = el('div', 'kv'); r.append(el('span', null, kv[0]), el('b', null, kv[1])); c.appendChild(r);
    });
    c.appendChild(btn('btn', 'פתח תיק ›', function () { S.ui('open'); go('briefing'); }));
    const list = el('div', 'cases-grid' + anim);
    const arafel = el('a', 'next soon arafel-link', 'ערפל ›'); // ערפל פתוח (5.12): אגף בתוך קודקוד
    arafel.href = 'arafel/';
    list.append(c, el('div', 'next', 'התיק הבא יתווסף כאן'), arafel);
    root.appendChild(list);
    root.appendChild(el('div', 'version', 'קודקוד ' + VERSION + ' · ' + BUILD));
    if (enter && !store.get('kodkod.teaser.arafel2', false)) teaser(anim.indexOf('home-boot') !== -1 ? 2200 : 500);
  }

  // הודעה חד פעמית על ערפל (Maul, 4.12): קופצת פעם אחת, נסגרת באיקס, ומשם נשארת רק בכרטיס ברשימת התיקים
  function teaser(delay) {
    if (document.querySelector('.teaser')) return;
    const box = el('div', 'teaser');
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'בקרוב');
    const card = el('div', 'teaser-card');
    const x = btn('teaser-x', '✕', close);
    x.setAttribute('aria-label', 'סגור');
    const go = el('a', 'teaser-go', 'להיכנס לערפל ›'); go.href = 'arafel/'; // 5.12: ערפל פתוח
    card.append(x, el('div', 'teaser-text', 'ערפל.'), go);
    box.appendChild(card);
    box.addEventListener('click', function (e) { if (e.target === box) close(); });
    function key(e) { if (e.key === 'Escape') close(); }
    function close() {
      store.set('kodkod.teaser.arafel2', true);
      document.removeEventListener('keydown', key);
      S.ui('click');
      box.classList.add('out');
      setTimeout(function () { box.remove(); }, 250);
    }
    setTimeout(function () {
      if (screen !== 'cases' || store.get('kodkod.teaser.arafel2', false)) return;
      document.body.appendChild(box);
      document.addEventListener('keydown', key);
      x.focus();
    }, delay);
  }

  /* ---------- תדריך ---------- */

  function bar(backText, backTo, tag) {
    const b = el('div', 'bar');
    b.append(btn('', backText + ' ›', function () { go(backTo); }), el('span', 'tag', tag));
    return b;
  }

  function drawBriefing(root) {
    const wrap = el('div', 'screen');
    wrap.appendChild(bar('תיקים', 'cases', 'תיק 01'));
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

  function startSession() {
    if (timer) { clearTimeout(timer); timer = null; }
    session = K.createSession(scn);
    phase = null; helpSeenAt = 0; vocab = null; helpOpen = [];
    net = K.defaultNet(scn);
    clearTimeout(relayTimer); relayTimer = null;
    clearTimeout(waitTimer); waitTimer = null;
    chips = []; lastParse = null; tab = 'procedure'; savedNow = false; shown = 0;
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
      // קודם שקט קצר ברשת, אחר כך "קולט" כל עוד ההודעה נאמרת, ואז היא מופיעה
      phase = 'gap';
      redraw();
      timer = setTimeout(function () {
        phase = 'rx';
        S.rxStart();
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
    const id = session.waiting.id, n = session.waiting.calls;
    waitTimer = setTimeout(function () {
      waitTimer = null;
      if (!session.waiting || session.waiting.id !== id || session.waiting.calls !== n) return;
      if (recording || chips.length || receiving()) { armWait(); return; } // השחקן באמצע: מחכים עוד
      if (K.waitCall(session)) pump();
    }, WAIT_MS);
  }

  // הפקודה לא הועברה לרעם: אחרי זמן קצר הוא קורא לך מעצמו ("ממתין לפקודה")
  const RELAY_WAIT_MS = 15000;
  function armRelay() {
    clearTimeout(relayTimer); relayTimer = null;
    const p = session && session.pending;
    if (!p || !p.relay || session.attempts > 0 || FAST) return;
    const id = p.id;
    relayTimer = setTimeout(function () {
      relayTimer = null;
      if (!session.pending || session.pending.id !== id || session.attempts > 0) return;
      if (recording || chips.length || receiving()) { armRelay(); return; } // השחקן באמצע: מחכים עוד
      if (K.skip(session, true)) pump();
    }, RELAY_WAIT_MS);
  }

  function arrive() { timer = null; phase = null; S.rxEnd(); shown++; pump(); }

  // לחיצה על "קולט" מקצרת את ההמתנה להודעה הנוכחית
  function hurry() { if (!timer) return; clearTimeout(timer); arrive(); }

  // זמנים (מילישניות). השונות קבועה לפי מקום ההודעה, כדי שהקצב ירגיש טבעי ולא אקראי בכל משחק.
  function delayFor(l, i) {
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

  /* ---------- דף קשר: ציור ---------- */

  function tabs() {
    const callsigns = Object.keys(scn.callsigns);
    const roles = callsigns.concat(scn.dictionary.roles.map(function (r) { return r.word; })
      .filter(function (w) { return callsigns.indexOf(w) === -1; }));
    const words = function (cat) { return scn.dictionary[cat].map(function (d) { return d.word; }); };
    const card = [].concat.apply([], ['actions', 'areas', 'reports', 'general'].map(function (k) { return (scn.card[k] || []).map(function (c) { return c.word; }); }));
    const nums = ['אפס', 'אחת', 'שתיים', 'שלוש', 'ארבע', 'חמש', 'שש', 'שבע', 'שמונה', 'תשע', 'עשר', 'עשרים', 'שלושים', 'ארבעים', 'חמישים', 'שישים'];
    return [
      { id: 'procedure', label: 'נוהל', words: ['כאן', 'עבור', 'סוף', 'רות', 'היישר', 'אומר שנית', 'אמור שנית', 'שלח', 'המתן', 'המשך', 'קבל', 'חיובי', 'שלילי', 'מוקי', 'היטב', 'בינוני', 'גרוע', 'הודעה', 'עד כאן', 'אשרו קבלה', 'הקרא', 'פקודות', 'אל"ף', 'לא בקשר'] },
      { id: 'card', label: 'כרטיס', words: card },
      { id: 'roles', label: 'תפקידים', words: roles },
      { id: 'people', label: 'אנשים', words: words('people') },
      { id: 'tools', label: 'כלים', words: words('tools') },
      { id: 'supply', label: 'אספקה', words: words('supply') },
      { id: 'time', label: 'זמן', words: ['ש׳', 'מינוס', 'פלוס', 'קטנות'].concat(nums) }
    ];
  }

  // תווית רשת קטנה על הודעה (רק כשיש יותר מרשת אחת)
  function netTag(k) {
    const keys = Object.keys(scn.nets || {});
    if (keys.length < 2 || !k) return null;
    return el('span', 'nettag net-' + keys.indexOf(k), scn.nets[k].short || scn.nets[k].label);
  }

  function whoLabel(l) {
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
      m.append(meta, el('div', 'txt', l.text));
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
    if (sheet === 'help') root.appendChild(drawHelpSheet());
  }

  // כרטיס הקודים. לחיצה על קוד מוסיפה אותו לתשדורת (ובטלפון גם סוגרת את השכבה).
  function cardTables(box) {
    const names = { actions: 'פעולות', areas: 'אזורים', reports: 'דיווחים נכנסים', general: 'מילים כלליות' };
    const canAdd = session && !session.finished;
    Object.keys(scn.card).forEach(function (k) {
      box.appendChild(el('h4', null, names[k]));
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
          const s = K.snapWords(K.tokenize(res[a].transcript), vocab);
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
        'מסיימים ב"עבור". "סוף" אומר רק מי שמנהל את הרשת (' + (scn.rules.mayEndWithOut || [scn.rules.commander]).join(', ') + ').',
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
          'תתרגם לנדב"ר: מען, כאן, מעיל, הקוד מהכרטיס פעמיים, עבור.' + (h.decision ? ' הסדר לא אומר כלום.' : '')));
      }
      b.appendChild(spoiler(h.key + ':full', 'ספוילר מלא: ' + (h.decision ? 'האפשרויות בנדב"ר' : 'התשובה בנדב"ר'),
        'זה מגלה את התשובה', h.examples, 'help-example',
        h.decision ? 'הסדר לא אומר כלום. אין כאן תשובה מסומנת.' : ''));
    }
    b.appendChild(btn('btn', 'סגור', function () { sheet = null; draw(); }));
    return s.sh;
  }

  /* ---------- חשיפה ---------- */

  function drawEnd(root) {
    markRevealed(scn.id); // מכאן דפי הספוילר של התיק בוויקי פתוחים
    const wrap = el('div', 'screen reveal');
    wrap.appendChild(bar('קשר', 'radio', 'חשיפה'));
    wrap.append(el('h2', null, scn.reveal.title), el('div', 'when', scn.reveal.when), el('p', null, scn.reveal.text));
    if (scn.reveal.twist) wrap.appendChild(el('p', null, scn.reveal.twist));
    if (scn.reveal.wikiPage) {
      wrap.appendChild(btn('btn ghost small wiki-cta', 'לקרוא עוד ב-Vermilion ›', function () { openWiki(scn.reveal.wikiPage); }));
    }

    const dp = el('div', 'panel');
    dp.appendChild(el('h3', null, 'ההחלטות שלך'));
    session.log.filter(function (l) { return l.type === 'outcome'; }).forEach(function (l) {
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

    appEl.textContent = '';
    appEl.classList.remove('full');
    if (screen === 'cases') drawCases(appEl);
    else if (screen === 'briefing') drawBriefing(appEl);
    else if (screen === 'radio') drawRadio(appEl);
    else if (screen === 'end') drawEnd(appEl);
    else if (screen === 'journal') drawJournal(appEl);
    else if (screen === 'welcome') drawWelcome(appEl);
    else if (screen === 'wiki') drawWiki(appEl);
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

  let scenarios = [];

  Promise.all([getJson('scenarios/index.json'), getJson('data/dictionary.json')]).then(function (res) {
    const dict = res[1];
    delete dict._note;
    return Promise.all(res[0].scenarios.map(function (id) {
      return getText('scenarios/' + id + '.dat').then(function (blob) { return K.unpack(blob, id); });
    })).then(function (list) {
      scenarios = list;
      scn = scenarios[0];
      scn.dictionary = dict;
    });
  }).then(function () {
    if (location.hash === '#radio') { startSession(); screen = 'radio'; pump(); } // קיצור דרך לפיתוח
    else if (location.hash === '#wiki') { screen = 'wiki'; }
    else if (!store.get('kodkod.welcomed', false)) { screen = 'welcome'; } // כניסה ראשונה
    draw();
  }).catch(function (e) {
    appEl.textContent = 'לא הצלחתי לטעון את המשחק. צריך להגיש את התיקייה דרך שרת (python serve.py), לא לפתוח כקובץ. ' + e;
    if (window.console) console.error(e);
  });

  // אפליקציה לטלפון: service worker שומר עותק לשימוש בלי אינטרנט (sw.js)
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () { /* לא קריטי */ }); });
  }
})();
