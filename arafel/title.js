/* ערפל: מסך הפתיחה (Maul, 10.12: "מסך פתיחה אחרי הלחיצה על ערפל בקודקוד").
 *
 * מופיע לפני הכל, מעל המפה. ערפל זז ברקע (canvas, בלי ספריות), ודרכו רואים את המפה האמיתית של המשחק.
 * תפריט: המשך (רק כשיש משחק שמור), התחל קמפיין, עזרה למתחילים, הדמויות, הגדרות, חזרה לקודקוד.
 * הטקסטים לעריכה: עזרה = help.md, הדמויות = arafel-characters.md, המשפט בתחתית = "משפטים" מהוויקי (lib/sentences.md).
 * הגדרות נשמרות במכשיר (arafel.settings.v1) ו-arafel.js קורא אותן דרך window.ArafelSettings.
 * בזמן שהמסך פתוח הזמן במשחק לא רץ (arafel.js בודק את #title).
 */
(function () {
  'use strict';
  const $ = function (id) { return document.getElementById(id); };
  const esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  const rich = function (s) { return esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>'); };
  const pick = function (a) { return a[Math.floor(Math.random() * a.length)]; };
  const T = $('title'), phone = $('phone');

  // ---------- הגדרות ----------
  const SKEY = 'arafel.settings.v1', NKEY = 'arafel.notify.v1';
  const sysStill = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const DEF = { sound: true, vol: 0.5, speed: 0.1667, big: false, still: sysStill };
  let set = (function () { try { return Object.assign({}, DEF, JSON.parse(localStorage.getItem(SKEY)) || {}); } catch (e) { return Object.assign({}, DEF); } })();
  function saveSet() { try { localStorage.setItem(SKEY, JSON.stringify(set)); } catch (e) { /* */ } apply(); }
  function apply() {
    document.documentElement.classList.toggle('still', !!set.still);
    phone.classList.toggle('big', !!set.big);
    if (set.still) fogStatic(); else fogGo();
  }
  // צליל: "קשששש" של קשר כשמגיעה הודעה (sounds/squelch.mp3, כמו בקודקוד)
  let sq = null, lastBlip = 0;
  function blip() {
    if (!set.sound || !set.vol) return;
    const now = Date.now(); if (now - lastBlip < 1500) return; // בזמן מואץ מגיעות כמה הודעות יחד: צליל אחד
    lastBlip = now;
    try {
      if (!sq) sq = new Audio('../sounds/squelch.mp3');
      sq.volume = Math.max(0, Math.min(1, set.vol)); sq.currentTime = 0;
      const p = sq.play(); if (p && p.catch) p.catch(function () { /* הדפדפן חוסם צליל לפני לחיצה ראשונה */ });
    } catch (e) { /* */ }
  }
  window.ArafelSettings = { get: function () { return set; }, blip: blip };

  // ---------- ערפל (canvas) ----------
  // מרקם רעש אחד שחוזר על עצמו (נבנה פעם אחת), מצויר בשלוש שכבות בגדלים ובמהירויות שונים. הסמן מפזר את הערפל סביבו
  const cv = $('fog'), cx = cv.getContext('2d');
  let tex = null, pats = null, raf = 0, t0 = 0, W = 0, H = 0, ptr = null, ptrA = 0;
  function makeTex() {
    const N = 128, L = 8, c = document.createElement('canvas'); c.width = c.height = N;
    const g = c.getContext('2d'), img = g.createImageData(N, N);
    // רעש ערכים שחוזר על עצמו (tileable), 4 אוקטבות
    let seed = 7; const rnd = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const grids = [L, L * 2, L * 4, L * 8].map(function (n) { const a = []; for (let i = 0; i < n * n; i++) a.push(rnd()); return { n: n, a: a }; });
    const sm = function (t) { return t * t * (3 - 2 * t); };
    const val = function (gr, x, y) {
      const n = gr.n, fx = x / N * n, fy = y / N * n, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = sm(fx - x0), ty = sm(fy - y0);
      const at = function (i, j) { return gr.a[((j % n + n) % n) * n + ((i % n + n) % n)]; };
      const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * tx, b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * tx;
      return a + (b - a) * ty;
    };
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let v = 0, amp = 0.55;
      grids.forEach(function (gr) { v += val(gr, x, y) * amp; amp *= 0.5; });
      v = Math.max(0, Math.min(1, (v - 0.38) / 0.5)); v = v * v * (3 - 2 * v);
      const k = (y * N + x) * 4;
      img.data[k] = 150; img.data[k + 1] = 172; img.data[k + 2] = 192; img.data[k + 3] = Math.round(v * 255);
    }
    g.putImageData(img, 0, 0);
    return c;
  }
  function size() {
    const r = T.getBoundingClientRect(), s = 0.5; // חצי רזולוציה: ערפל רך בכל מקרה, וחוסך סוללה
    W = Math.max(1, Math.round(r.width * s)); H = Math.max(1, Math.round(r.height * s));
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  }
  const LAYERS = [ // קנה מידה, מהירות (פיקסלים לשנייה), שקיפות
    { s: 5.2, vx: -5.5, vy: 1.2, a: 0.26 },
    { s: 3.1, vx: -9, vy: -1.6, a: 0.18 },
    { s: 1.9, vx: -15, vy: 2.4, a: 0.12 }
  ];
  function draw(now) {
    if (!tex) { tex = makeTex(); pats = LAYERS.map(function () { return cx.createPattern(tex, 'repeat'); }); }
    size();
    const t = (now - t0) / 1000, thick = set.still ? 1 : 1 + 0.9 * Math.max(0, 1 - t / 3.2); // בהתחלה סמיך, ונפתח לאט
    cx.setTransform(1, 0, 0, 1, 0, 0);
    cx.clearRect(0, 0, W, H);
    cx.globalCompositeOperation = 'source-over';
    LAYERS.forEach(function (l, i) {
      const sc = l.s * (H / 420), p = pats[i];
      const ox = set.still ? i * 37 : t * l.vx * (H / 420), oy = set.still ? i * 19 : t * l.vy * (H / 420) + Math.sin(t / 7 + i) * 6;
      if (p.setTransform && window.DOMMatrix) p.setTransform(new DOMMatrix([sc, 0, 0, sc, ox, oy]));
      cx.globalAlpha = Math.min(1, l.a * thick);
      cx.fillStyle = p; cx.fillRect(0, 0, W, H);
    });
    // הסמן "מפזר" את הערפל סביבו
    if (ptr && !set.still) {
      ptrA = Math.min(1, ptrA + 0.06);
      const rr = Math.max(W, H) * 0.16, gr = cx.createRadialGradient(ptr.x * W, ptr.y * H, 0, ptr.x * W, ptr.y * H, rr);
      gr.addColorStop(0, 'rgba(0,0,0,' + (0.75 * ptrA) + ')'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      cx.globalCompositeOperation = 'destination-out'; cx.globalAlpha = 1; cx.fillStyle = gr;
      cx.fillRect(0, 0, W, H);
      cx.globalCompositeOperation = 'source-over';
    }
    cx.globalAlpha = 1;
    if (!set.still && !T.hidden) raf = requestAnimationFrame(draw); else raf = 0;
  }
  function fogGo() { if (!raf && !T.hidden) { if (!t0) t0 = performance.now(); raf = requestAnimationFrame(draw); } }
  function fogStatic() { if (raf) { cancelAnimationFrame(raf); raf = 0; } if (!T.hidden) draw(performance.now()); }
  T.addEventListener('pointermove', function (e) { const r = T.getBoundingClientRect(); ptr = { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }; });
  T.addEventListener('pointerleave', function () { ptr = null; ptrA = 0; });
  window.addEventListener('resize', function () { if (set.still && !T.hidden) draw(performance.now()); });

  // ---------- פתיחה וסגירה ----------
  // כשהמסך פתוח, המשחק שמאחוריו "אינרטי": Tab וקורא מסך לא נכנסים למפה ולכפתורים שמתחת
  function back(on) { Array.prototype.forEach.call(phone.children, function (el) { if (el !== T && el.id !== 'loading') el.inert = on; }); }
  let hideT = 0;
  function show() {
    clearTimeout(hideT);
    T.hidden = false; T.classList.remove('gone'); back(true);
    pane(null); refreshMenu();
    if (set.still) draw(performance.now()); else fogGo();
    setTimeout(function () { const f = T.querySelector('.t-menu button:not([hidden]):not([disabled])'); if (f) f.focus({ preventScroll: true }); }, 50);
  }
  function hide(then) {
    back(false);
    if (set.still) { T.hidden = true; if (then) then(); return; }
    T.classList.add('gone');
    hideT = setTimeout(function () { T.hidden = true; T.classList.remove('gone'); if (raf) { cancelAnimationFrame(raf); raf = 0; } }, 650);
    if (then) then();
  }

  // ---------- התפריט ----------
  let ready = false, sure = null;
  const A = function () { return window.ArafelApp; };
  function saved() { return window.ArafelSave && window.ArafelSave.saved ? window.ArafelSave.saved() : null; }
  function refreshMenu() {
    if (!ready) return;
    if (window.ArafelSave && window.ArafelSave.save) window.ArafelSave.save();
    const s = saved(), c = $('tCont');
    c.hidden = !s;
    if (s) c.querySelector('small').textContent = s.clock + (s.won ? ' · נכבש' : '');
    $('tHud').textContent = s ? s.clock : '06:00';
    $('tNew').classList.toggle('primary', !s);
    c.classList.toggle('primary', !!s);
    resetSure();
  }
  function resetSure() { clearTimeout(sure); sure = null; const b = $('tNew'); b.classList.remove('sure'); b.querySelector('span').textContent = 'התחל קמפיין'; }
  $('tCont').onclick = function () {
    hide(function () { $('brief').hidden = true; });
  };
  $('tNew').onclick = function () {
    const b = $('tNew');
    if (saved() && !sure) { // יש משחק שמור: לחיצה שנייה מאשרת
      b.classList.add('sure'); b.querySelector('span').textContent = 'המשחק השמור יימחק. לחץ שוב';
      sure = setTimeout(resetSure, 3500); return;
    }
    resetSure();
    const app = A(); if (!app) return;
    app.start();                                   // משחק חדש (גם דורס את השמירה)
    app.setSpeed(set.speed);                       // מהירות הזמן מההגדרות
    $('go').textContent = 'התחל';
    hide(function () { $('brief').hidden = false; setTimeout(function () { $('go').focus(); }, 60); });
  };
  T.querySelectorAll('[data-pane]').forEach(function (b) { b.onclick = function () { pane(b.dataset.pane); }; });
  T.querySelectorAll('.t-back').forEach(function (b) { b.onclick = function () { pane(null); }; });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !T.hidden && T.dataset.pane) pane(null); });

  function pane(id) {
    T.querySelectorAll('.t-pane').forEach(function (p) { p.hidden = p.dataset.id !== id; });
    $('tMain').hidden = !!id;
    if (id) T.dataset.pane = id; else delete T.dataset.pane;
    if (id === 'help') drawHelp();
    if (id === 'chars') drawChars();
    if (id === 'set') drawSet();
    const p = id && T.querySelector('.t-pane[data-id="' + id + '"]');
    if (p) { p.scrollTop = 0; const h = p.querySelector('h2'); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); } }
    else { const f = T.querySelector('[data-pane].was'); if (f) { f.classList.remove('was'); f.focus({ preventScroll: true }); } }
    if (id) { const b = T.querySelector('[data-pane="' + id + '"]'); if (b) b.classList.add('was'); }
  }

  // ---------- טקסטים מקבצים ----------
  const fetchText = function (u) { return fetch(u, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.text(); }); };
  function sections(md) { // "## כותרת" -> [{h, lines}]
    const out = []; let cur = null;
    md.replace(/\r/g, '').split('\n').forEach(function (line) {
      const h = line.match(/^##\s+(.+?)\s*$/);
      if (h) { cur = { h: h[1], lines: [] }; out.push(cur); } else if (cur && line.trim()) cur.lines.push(line.trim());
    });
    return out;
  }
  function block(lines) { // פסקאות ונקודות
    let html = '', ul = false;
    lines.forEach(function (l) {
      const li = l.match(/^[-*•]\s+(.*)$/);
      if (li && !ul) { html += '<ul>'; ul = true; }
      if (!li && ul) { html += '</ul>'; ul = false; }
      html += li ? '<li>' + rich(li[1]) + '</li>' : '<p>' + rich(l) + '</p>';
    });
    return html + (ul ? '</ul>' : '');
  }

  // משפט מהוויקי
  let QUOTES = [], qi = -1;
  fetchText('lib/sentences.md').then(function (md) {
    QUOTES = md.replace(/\r/g, '').split('\n').map(function (l) { return l.trim().replace(/^[-*]\s+/, '').replace(/^["“”״]+|["“”״]+$/g, '').trim(); }).filter(Boolean);
    nextQuote();
  }).catch(function () { $('tQuote').hidden = true; });
  function nextQuote() {
    if (!QUOTES.length) { $('tQuote').hidden = true; return; }
    let i = Math.floor(Math.random() * QUOTES.length);
    if (QUOTES.length > 1 && i === qi) i = (i + 1) % QUOTES.length;
    qi = i;
    const q = $('tQuote'), bq = q.querySelector('blockquote');
    q.hidden = false; q.classList.remove('in'); void q.offsetWidth; q.classList.add('in');
    bq.textContent = QUOTES[i];
  }
  $('tQuote').onclick = nextQuote;
  $('tQuote').onkeydown = function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); nextQuote(); } };

  // ---------- עזרה למתחילים (help.md) ----------
  let HELP = null, hp = 0;
  function drawHelp() {
    const box = $('helpBody');
    if (!HELP) {
      box.innerHTML = '<p class="t-dim">טוען…</p>';
      fetchText('help.md').then(function (md) { HELP = sections(md); drawHelp(); }).catch(function () { box.innerHTML = '<p class="t-dim">לא הצלחתי לטעון את העזרה.</p>'; });
      return;
    }
    hp = Math.max(0, Math.min(HELP.length - 1, hp));
    const s = HELP[hp];
    box.innerHTML = '<div class="t-step mono">' + String(hp + 1).padStart(2, '0') + ' / ' + String(HELP.length).padStart(2, '0') + '</div><h3>' + rich(s.h) + '</h3>' + block(s.lines);
    $('helpDots').innerHTML = HELP.map(function (x, i) { return '<button type="button" class="' + (i === hp ? 'on' : '') + '" data-i="' + i + '" aria-label="' + esc(x.h) + '"></button>'; }).join('');
    $('helpPrev').disabled = hp === 0;
    $('helpNext').textContent = hp === HELP.length - 1 ? 'סיימתי' : 'הבא ›';
  }
  $('helpPrev').onclick = function () { hp--; drawHelp(); };
  $('helpNext').onclick = function () { if (HELP && hp === HELP.length - 1) { hp = 0; pane(null); return; } hp++; drawHelp(); };
  $('helpDots').onclick = function (e) { const b = e.target.closest('[data-i]'); if (b) { hp = +b.dataset.i; drawHelp(); } };

  // ---------- הדמויות (arafel-characters.md) ----------
  const ORDER = ['1', '6', '7', '2', '3', '4', '5']; // הסגן, המג"ד, המודיעין, ואז המחלקות
  const TEND = [['איחור', 'איחור בדיווח'], ['פאניקה', 'פאניקה'], ['טעויות', 'טעויות בדיווח'], ['יוזמה', 'יוזמה'], ['צייתנות', 'צייתנות'], ['סבלנות', 'סבלנות'], ['נכונות לאשר', 'מאשר יוזמות'], ['זהירות', 'זהירות בסימון']];
  const MOODW = /(מצב רוח טוב|בוסי|לחוץ|מעוצבן|עצבני)\s*:/g;
  let CHARS = null;
  function parseChars(md) {
    const out = {}; let cur = null;
    md.replace(/\r/g, '').split('\n').forEach(function (line) {
      const h = line.match(/^## (\d+)\.\s*(.*)$/);
      if (h) { cur = out[h[1]] = { n: h[1], role: h[2].replace(/\s*\(.*\)$/, ''), tend: [], open: [], close: [] }; return; }
      if (!cur) return;
      let m;
      if ((m = line.match(/^- \*\*שם:\*\*\s*(.*)$/))) { cur.name = m[1].split(/[(.]/)[0].trim(); const nick = m[1].match(/\(([^)]+)\)/); if (nick) cur.nick = nick[1]; return; }
      if ((m = line.match(/^- \*\*מין[^:]*:\*\*\s*(.*)$/))) { cur.f = /נקבה/.test(m[1]); return; }
      if ((m = line.match(/^- \*\*רקע[^:]*:\*\*\s*(.*)$/))) { cur.bg = m[1].trim(); return; }
      const it = line.match(/^\s+- (.*)$/); if (!it) return;
      const t = it[1];
      const td = t.match(/^(.+?):\s*([1-5])\s*$/);
      if (td) { const k = TEND.find(function (x) { return td[1].indexOf(x[0]) === 0; }); if (k) cur.tend.push([k[1], +td[2]]); return; }
      const list = function (s) { return s.replace(MOODW, ' / ').split(/\s*\/\s*/).map(function (x) { return x.trim().replace(/\.$/, ''); }).filter(function (x) { return x && x !== '-' && !/^\(.*\)$/.test(x) && !/^\/\//.test(x); }); };
      if ((m = t.match(/^פתיחות כשפונה ראשון[^:]*:\s*(.*)$/))) cur.open = list(m[1]);
      else if ((m = t.match(/^סגירות[^:]*:\s*(.*)$/))) cur.close = list(m[1]);
      else if ((m = t.match(/^איך נשמע בלחץ[^:]*:\s*(.*)$/)) || (m = t.match(/^איך נשמע כשהוא כועס[^:]*:\s*(.*)$/))) cur.stress = m[1].trim();
    });
    return ORDER.map(function (n) { return out[n]; }).filter(function (c) { return c && c.name; });
  }
  function drawChars() {
    const box = $('charsBody');
    if (!CHARS) {
      box.innerHTML = '<p class="t-dim">טוען…</p>';
      fetchText('lib/arafel-characters.md').then(function (md) { CHARS = parseChars(md); drawChars(); }).catch(function () { box.innerHTML = '<p class="t-dim">לא הצלחתי לטעון את הדמויות.</p>'; });
      return;
    }
    box.innerHTML = CHARS.map(function (c) {
      const line = (c.open.length ? pick(c.open) : '') + (c.close.length ? (c.open.length ? ' … ' : '') + pick(c.close) : '');
      const staff = /סגן|מג"ד|מודיעין/.test(c.role);
      return '<article class="t-char' + (staff ? ' hq' : '') + '">' +
        '<div class="t-ch-h"><span class="t-badge" aria-hidden="true">' + esc(c.name.charAt(0)) + '</span><div><b>' + esc(c.name) + (c.nick ? ' <small>(' + esc(c.nick) + ')</small>' : '') + '</b><span>' + esc(c.role) + '</span></div></div>' +
        (c.bg ? '<p>' + esc(c.bg) + '</p>' : '') +
        (line ? '<q dir="auto">' + esc(line) + '</q>' : '') +
        (c.stress ? '<p class="t-dim"><b>בלחץ:</b> ' + esc(c.stress) + '</p>' : '') +
        (c.tend.length ? '<dl class="t-tend">' + c.tend.map(function (x) { return '<div><dt>' + esc(x[0]) + '</dt><dd aria-label="' + x[1] + ' מתוך 5">' + [1, 2, 3, 4, 5].map(function (i) { return '<i class="' + (i <= x[1] ? 'on' : '') + '"></i>'; }).join('') + '</dd></div>'; }).join('') + '</dl>' : '') +
        '</article>';
    }).join('');
  }

  // ---------- הגדרות ----------
  function notifyOn() { try { return localStorage.getItem(NKEY) !== 'off'; } catch (e) { return true; } }
  const SPEEDS = [[0.0166667, '1:1'], [0.1667, '×10'], [1, '×60']];
  function drawSet() {
    $('setBody').innerHTML =
      row('צלילים', 'רחש קשר קצר כשמגיעה הודעה', tog('sound', set.sound)) +
      '<div class="t-row' + (set.sound ? '' : ' off') + '"><div><b>עוצמה</b></div><input type="range" id="sVol" min="0" max="100" step="5" value="' + Math.round(set.vol * 100) + '" aria-label="עוצמה"' + (set.sound ? '' : ' disabled') + '><span class="mono" id="sVolV">' + Math.round(set.vol * 100) + '%</span></div>' +
      row('התראות', 'כוח שהגיע, הודעה חדשה (כמו כפתור הקשר בכותרת)', tog('notify', notifyOn())) +
      row('מהירות הזמן בהתחלה', 'במשחק חדש. אפשר לשנות גם תוך כדי', '<div class="t-seg" role="radiogroup">' + SPEEDS.map(function (s) { return '<button type="button" role="radio" class="mono" data-speed="' + s[0] + '" aria-checked="' + (Math.abs(set.speed - s[0]) < 1e-4) + '">' + s[1] + '</button>'; }).join('') + '</div>') +
      row('טקסט גדול', 'הודעות ושורות מידע גדולות יותר', tog('big', set.big)) +
      row('פחות אנימציות', 'ערפל עומד ובלי מעברים' + (sysStill ? ' (המכשיר שלך מבקש את זה)' : ''), tog('still', set.still));
  }
  function row(h, sub, ctl) { return '<div class="t-row"><div><b>' + h + '</b><small>' + sub + '</small></div>' + ctl + '</div>'; }
  function tog(k, on) { return '<button type="button" class="t-tog" role="switch" data-k="' + k + '" aria-checked="' + !!on + '"><i></i></button>'; }
  $('setBody').addEventListener('click', function (e) {
    const t = e.target.closest('.t-tog'), s = e.target.closest('[data-speed]');
    if (t) {
      const k = t.dataset.k, on = t.getAttribute('aria-checked') !== 'true';
      if (k === 'notify') {
        try { localStorage.setItem(NKEY, on ? 'on' : 'off'); } catch (err) { /* */ }
        if (window.ArafelApp && window.ArafelApp.setNotify) window.ArafelApp.setNotify(on);
      } else { set[k] = on; saveSet(); }
      if (k === 'sound' && on) blip();
      drawSet();
    }
    if (s) { set.speed = +s.dataset.speed; saveSet(); drawSet(); }
  });
  $('setBody').addEventListener('input', function (e) {
    if (e.target.id !== 'sVol') return;
    set.vol = +e.target.value / 100; $('sVolV').textContent = e.target.value + '%';
    try { localStorage.setItem(SKEY, JSON.stringify(set)); } catch (err) { /* */ }
  });
  $('setBody').addEventListener('change', function (e) { if (e.target.id === 'sVol') blip(); });

  // ---------- חיבור למשחק ----------
  // arafel.js שולח 'arafel:ready' כשהכל נטען (ומשחק שמור, אם יש, כבר שוחזר)
  window.addEventListener('arafel:ready', function () {
    ready = true;
    T.querySelectorAll('.t-menu [disabled]').forEach(function (b) { b.disabled = false; });
    $('tStatus').hidden = true;
    refreshMenu();
    const f = T.querySelector('.t-menu .primary'); if (f && !T.dataset.pane) f.focus({ preventScroll: true });
  });
  window.addEventListener('arafel:error', function (e) { $('tStatus').textContent = 'לא הצלחתי לטעון את ערפל: ' + (e.detail || ''); $('tStatus').classList.add('err'); });
  // כפתור התפריט בכותרת של המשחק
  $('menuBtn').onclick = function () { const app = A(); if (app && app.closeChat) app.closeChat(); show(); };
  window.ArafelTitle = { show: show };

  apply();
  show();
})();
