/* קודקוד ו-Vermilion: "משהו לא עובד?", יומן תקלות ודיווח (23.12.2026, Asper). האח של arafel/logs.js, קטן יותר.
 *
 * נטען ראשון ב-index.html, כדי לתפוס גם תקלות בטעינה של שאר הקבצים.
 * מה נרשם: תקלות קוד, קבצים שלא נטענו, בקשות שנכשלו, ועל מה לחצו. נשמר במכשיר (kodkod.log.v1, 3 כניסות אחרונות).
 * מה לא נכנס לעולם: היומן, הפנקס, מה שמקלידים (גם בחיפוש), ההתקדמות בשאלות, וההרשמה להתראה היומית.
 * שום דבר לא נשלח לבד. הקורא רואה בדיוק מה יש בדיווח, ושולח במייל מוכן (src/mail.js), בשיתוף, בהעתקה או בקובץ.
 * app.js מוסיף את המצב (גרסה, מסך, הקרב הפתוח) דרך KodKodLog.context.
 */
(function () {
  'use strict';
  const KEY = 'kodkod.log.v1', SESSIONS = 3, EVENTS = 60, ERRORS = 20;
  const $ = function (id) { return document.getElementById(id); };
  const cut = function (s, n) { s = String(s == null ? '' : s); return s.length > n ? s.slice(0, n) + '…' : s; };
  const pad = function (n) { return ('0' + n).slice(-2); };
  function when(iso) { const d = new Date(iso); return pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()); }

  /* ---------- היומן ---------- */

  const me = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), at: new Date().toISOString(), errors: [], events: [] };
  function load() { try { const a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function store() {
    // קוראים שוב לפני כתיבה: אולי קודקוד פתוח בשתי לשוניות
    try { localStorage.setItem(KEY, JSON.stringify(load().filter(function (s) { return s.id !== me.id; }).concat(me).slice(-SESSIONS))); } catch (e) { /* אין מקום: הדיווח מהכניסה הזאת עדיין עובד */ }
  }
  let timer = null;
  function storeSoon() { if (!timer) timer = setTimeout(function () { timer = null; store(); }, 1000); }

  function event(what) {
    me.events.push({ at: new Date().toISOString(), what: cut(what, 200) });
    if (me.events.length > EVENTS) me.events.shift();
    storeSoon();
  }
  function error(kind, message, stack, quiet) {
    message = cut(message, 500); stack = cut(stack, 2500);
    const same = me.errors.find(function (e) { return e.message === message && e.stack === stack; });
    if (same) { same.n++; storeSoon(); return; }
    if (me.errors.length >= ERRORS) return;
    me.errors.push({ at: new Date().toISOString(), kind: kind, message: message, stack: stack, n: 1 });
    store();
    if (!quiet) showBar();
  }

  const ours = function (s) { return String(s || '').indexOf(location.origin) !== -1; };
  window.addEventListener('error', function (e) {
    const t = e.target;
    if (t && t !== window && (t.src || t.href)) { // קובץ שלא נטען. תמונה חסרה נרשמת בלי להקפיץ
      const url = t.src || t.href;
      if (ours(url)) error('קובץ לא נטען', url.replace(location.origin, ''), '', t.tagName !== 'SCRIPT');
      else event('קובץ חיצוני לא נטען: ' + url.split('?')[0]);
      return;
    }
    if (/ResizeObserver loop/.test(e.message || '')) return; // אזהרה של הדפדפן, לא תקלה
    const stack = e.error && e.error.stack || '';
    error('תקלה', (e.message || 'שגיאה') + ' (' + String(e.filename || '').replace(location.origin, '') + ':' + e.lineno + ':' + e.colno + ')', stack, !ours(e.filename) && !ours(stack)); // תוסף של הדפדפן: בלי להקפיץ
  }, true);
  window.addEventListener('unhandledrejection', function (e) {
    const r = e.reason, stack = r && r.stack || '';
    error('תקלה', r && r.message || r || 'הבטחה נכשלה', stack, !ours(stack));
  });
  const conErr = console.error;
  console.error = function () {
    conErr.apply(console, arguments);
    const a = Array.from(arguments), er = a.find(function (x) { return x instanceof Error; });
    error('תקלה', a.map(function (x) { return x instanceof Error ? x.message : typeof x === 'string' ? x : ''; }).filter(Boolean).join(' · ') || 'console.error', er && er.stack);
  };
  const rawFetch = window.fetch.bind(window);
  window.fetch = function (u) {
    const name = cut(String(u && u.url || u).split('?')[0], 120);
    return rawFetch.apply(null, arguments).then(function (r) { if (!r.ok) event('בקשה נכשלה: ' + name + ' (' + r.status + ')'); return r; },
      function (err) { event('בקשה נכשלה: ' + name + ' (אין חיבור)'); throw err; });
  };
  document.addEventListener('click', function (e) {
    const b = e.target.closest && e.target.closest('button, a');
    if (!b || b.closest('.logm, .logbar')) return;
    event('לחיצה: ' + cut((b.getAttribute('aria-label') || b.textContent || '').replace(/\s+/g, ' ').trim(), 50));
  }, true);
  document.addEventListener('visibilitychange', function () { event(document.hidden ? 'הדף עבר לרקע' : 'הדף חזר'); if (document.hidden) store(); });

  /* ---------- הדיווח ---------- */

  function build() {
    let context = [];
    try { if (window.KodKodLog.context) context = window.KodKodLog.context(); } catch (e) { context = ['(לא הצלחתי לקרוא את המצב: ' + e.message + ')']; }
    return { at: new Date().toISOString(), context: context, errors: me.errors.slice(), events: me.events.slice(-40),
      earlier: load().filter(function (s) { return s.id !== me.id && s.errors && s.errors.length; }),
      device: navigator.userAgent, screen: innerWidth + 'x' + innerHeight + ' @' + (window.devicePixelRatio || 1) + (navigator.onLine ? '' : ', בלי אינטרנט') };
  }
  function render(d, note) {
    const L = ['דיווח תקלה מקודקוד', '', 'מה קרה: ' + (note || '(לא נכתב)'), 'מתי: ' + when(d.at), 'מכשיר: ' + d.device, 'מסך: ' + d.screen];
    const errs = function (list) { list.forEach(function (e) { L.push('[' + when(e.at) + '] ' + e.kind + ': ' + e.message + (e.n > 1 ? ' (קרה ' + e.n + ' פעמים)' : '')); if (e.stack) L.push(e.stack); }); };
    L.push.apply(L, d.context);
    L.push('', '=== תקלות ==='); if (d.errors.length) errs(d.errors); else L.push('לא נרשמו');
    d.earlier.forEach(function (s) { L.push('', '=== תקלות מכניסה קודמת, ' + when(s.at) + ' ==='); errs(s.errors); });
    L.push('', '=== מה קרה לפני כן ==='); d.events.forEach(function (e) { L.push('[' + when(e.at) + '] ' + e.what); });
    return L.join('\n');
  }
  // למייל שהדיווח לא נכנס בו: מהחשוב לפחות חשוב (src/mail.js ממלא עד שנגמר המקום)
  function short(d, note) {
    return ['מה קרה: ' + (note || '(לא נכתב)')].concat(d.errors.map(function (e) { return 'תקלה: ' + e.message; }),
      'מתי: ' + when(d.at), 'מכשיר: ' + d.device, d.context, d.events.slice().reverse().map(function (e) { return '[' + when(e.at) + '] ' + e.what; }));
  }

  /* ---------- החלון ---------- */

  let cur = null, opener = null; // cur: תמונת מצב מרגע הפתיחה. מה שמוצג הוא מה שנשלח
  const note = function () { return $('lgT').value.trim(); };
  const text = function () { return render(cur, note()); };
  const say = function (t) { $('lgS').textContent = t; };
  function modal() {
    let m = $('logModal'); if (m) return m;
    m = document.createElement('div'); m.id = 'logModal'; m.className = 'logm'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-labelledby', 'lgQ');
    m.innerHTML = '<div class="card"><h3 id="lgQ">מה לא עובד?</h3>' +
      '<textarea id="lgT" rows="3" aria-labelledby="lgQ" placeholder="במילים שלך: מה קרה, ומה ציפית שיקרה"></textarea>' +
      '<p class="lg-p">הדיווח כולל על מה לחצת, תקלות שנרשמו, הקרב הפתוח אם יש, וסוג המכשיר. היומן והפנקס לא נכנסים. שום דבר לא נשלח לבד.</p>' +
      '<details id="lgD"><summary>מה בדיוק יש בדיווח</summary><pre id="lgPre" tabindex="0"></pre></details>' +
      '<div class="row"><button type="button" class="ok" id="lgMail">שלח במייל</button><button type="button" id="lgShare">שתף</button><button type="button" id="lgCopy">העתק</button><button type="button" id="lgFile">הורד קובץ</button><button type="button" id="lgNo">ביטול</button></div>' +
      '<div class="lg-s" id="lgS" role="status"></div><div id="lgBox"></div></div>';
    document.body.appendChild(m);
    const show = function () { if ($('lgD').open) $('lgPre').textContent = text(); };
    $('lgT').oninput = function () { $('lgBox').textContent = ''; $('lgBox').className = ''; show(); };
    $('lgD').ontoggle = show;
    $('lgNo').onclick = close;
    m.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Escape') close(); });
    $('lgMail').onclick = function () {
      say('');
      window.KodKodMail.start({ box: $('lgBox'), download: save, report: function () { return { subject: 'דיווח תקלה מקודקוד', full: text(), short: short(cur, note()), file: fileName() }; } });
    };
    $('lgShare').onclick = share;
    $('lgCopy').onclick = copy;
    $('lgFile').onclick = function () { save(); say('הקובץ ירד.'); };
    return m;
  }
  function close() { $('logModal').classList.remove('on'); cur = null; if (opener && opener.isConnected) opener.focus({ preventScroll: true }); }
  function fileName() { const d = new Date(cur.at); return 'kodkod-report-' + d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + '-' + pad(d.getHours()) + pad(d.getMinutes()) + '.txt'; }
  function file() { return new File([text()], fileName(), { type: 'text/plain' }); }
  function save() {
    const url = URL.createObjectURL(file()), a = document.createElement('a');
    a.href = url; a.download = fileName(); document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  }
  function canShare() { try { return !!(navigator.share && navigator.canShare && navigator.canShare({ files: [new File(['x'], 'x.txt', { type: 'text/plain' })] })); } catch (e) { return false; } }
  function share() {
    navigator.share({ files: [file()], title: 'דיווח תקלה מקודקוד' }).then(function () { say('הדיווח הועבר לאפליקציה שבחרת. תודה!'); })
      .catch(function (e) { say(e && e.name === 'AbortError' ? 'לא נשלח. אפשר לנסות שוב.' : 'השיתוף לא עבד. אפשר להעתיק או להוריד קובץ.'); });
  }
  function copy() {
    const t = text();
    const byHand = function () { $('lgD').open = true; $('lgPre').textContent = t; const r = document.createRange(); r.selectNodeContents($('lgPre')); const s = getSelection(); s.removeAllRanges(); s.addRange(r); say('ההעתקה נחסמה. הטקסט מסומן: אפשר להעתיק ידנית.'); };
    if (!navigator.clipboard) return byHand();
    navigator.clipboard.writeText(t).then(function () { say('הועתק. אפשר להדביק במייל.'); }, byHand);
  }
  function open() {
    hideBar();
    opener = document.activeElement;
    const m = modal();
    cur = build();
    $('lgT').value = ''; $('lgD').open = false; $('lgPre').textContent = ''; $('lgBox').textContent = ''; $('lgBox').className = ''; say('');
    $('lgMail').hidden = !window.KodKodMail;
    $('lgShare').hidden = !canShare();
    m.classList.add('on'); setTimeout(function () { $('lgT').focus(); }, 30);
  }

  // פס קטן כשמשהו נשבר, פעם אחת לכל כניסה
  let shown = false;
  function showBar() {
    if (shown) return;
    if (!document.body) { document.addEventListener('DOMContentLoaded', showBar); return; }
    shown = true;
    const b = document.createElement('div'); b.id = 'logBar'; b.className = 'logbar'; b.setAttribute('role', 'alert');
    b.innerHTML = '<span>משהו השתבש.</span><button type="button" class="go">דיווח</button><button type="button" class="x" aria-label="סגור">✕</button>';
    b.querySelector('.go').onclick = open;
    b.querySelector('.x').onclick = hideBar;
    document.body.appendChild(b);
  }
  function hideBar() { const b = $('logBar'); if (b) b.remove(); }

  window.KodKodLog = { event: event, open: open, context: null };
})();
