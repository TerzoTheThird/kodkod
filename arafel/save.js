/* ערפל: שמירה והמשך, ו-🚩 "משהו השתבש" (5.12.2026, Maul ביקש).
 *
 * שמירה: לא שומרים את מצב המשחק עצמו, אלא את מה שצריך כדי לשחק אותו מחדש:
 *   הזרע (seed) + כל הודעה שלך עם הזמן שבו נשלחה ומה הובן ממנה + השעה שאליה הגעת.
 * המנוע דטרמיניסטי (כל אקראיות מהזרע), אז "לשחק מחדש" מחזיר בדיוק לאותו מקום. זה גם מה שהמפרט אומר (10.1: המצב = תוצאה של היומן).
 * שומרים את מה שהובן (ולא רק את הטקסט), כדי ששינוי ב"מבין הקלט" לא ישנה משחק שמור.
 * שינוי במנוע עצמו (play.js) כן יכול לשנות את ההמשך. אם השחזור נכשל, מתחילים משחק חדש ומודיעים.
 * הסימונים במפה (גם אלה ששינית) נשמרים כמו שהם.
 * הזמן במשחק לא רץ כשהדף סגור.
 *
 * 🚩: על הודעה או כללי. נשמר במכשיר (10 משחקים אחרונים), נשלח לשרת המקומי אם יש (serve.py, POST /arafel-issues),
 * ואפשר להוריד קובץ. בקובץ יש גם הזרע וההודעות שלך, כך שאפשר לשחזר את המשחק בדיוק.
 */
(function () {
  'use strict';
  const KEY = 'arafel.save.v1', ISSUES = 'arafel.issues.v1', VER = 1;
  const $ = function (id) { return document.getElementById(id); };
  let A = null;            // window.ArafelApp
  let rec = null;          // { seed, inputs: [{ t, text, chat, u }] }
  let issues = [];         // הבעיות במשחק הזה
  let restoring = false;

  const load = function (k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
  const put = function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
  const clone = function (x) { return x == null ? x : JSON.parse(JSON.stringify(x)); };

  // ---------- שמירה ----------
  // נקרא מ-start() של arafel.js בכל משחק חדש (גם בשחזור)
  function onStart(G) {
    issues = [];
    rec = { seed: G.seed, inputs: [] };
    const orig = G.player;
    G.player = function (text, chat, u) {
      rec.inputs.push({ t: G.t, text: text, chat: chat, u: clone(u) });
      const r = orig.apply(this, arguments);
      save();
      return r;
    };
    if (!restoring) save();
  }

  function save() {
    if (!A || !A.G || !rec || restoring) return;
    put(KEY, { v: VER, seed: rec.seed, inputs: rec.inputs, t: A.G.t, clock: A.G.clock(), marks: A.MARKS, markSeq: A.markSeq, won: A.won, speed: A.S.speed, issues: issues, savedAt: new Date().toISOString() });
  }

  // משחקים מחדש את המשחק השמור, בשקט (בלי לצייר כל הודעה)
  function restore(s) {
    restoring = true;
    try {
      A.quiet(true);
      A.start(s.seed);                    // begin + step, וקורא ל-onStart
      const G = A.G;
      s.inputs.forEach(function (i) {
        while (G.t < i.t) G.step();
        G.player(i.text, i.chat, clone(i.u));
      });
      while (G.t < s.t) G.step();
      A.MARKS = s.marks || [];
      A.markSeq = s.markSeq || 1;
      A.won = !!s.won;
      issues = s.issues || [];
      A.quiet(false);
      restoring = false;
      if (s.speed != null) A.setSpeed(s.speed);
      A.refresh();
      return true;
    } catch (err) {
      console.error('arafel restore failed', err);
      A.quiet(false); restoring = false;
      A.start();
      A.toast('לא הצלחתי לטעון את המשחק השמור (הקוד של המשחק השתנה). התחיל משחק חדש.');
      return false;
    }
  }

  // נקרא מ-boot() אחרי שהכל נטען: אם יש משחק שמור, ממשיכים ממנו.
  // הכפתורים "המשך" / "משחק חדש" עברו למסך הפתיחה (title.js, 10.12), שקורא ל-saved()
  function onBoot() {
    const s = load(KEY, null);
    if (!s || s.v !== VER || !s.seed || !(s.inputs && s.inputs.length) && !(s.t > 1)) return;
    restore(s);
  }

  // יש משחק ששווה להמשיך? (שלחת משהו, או שהזמן זז). מחזיר את השעה, או null
  function saved() {
    const s = load(KEY, null);
    if (!s || s.v !== VER || !s.seed || !(s.inputs && s.inputs.length) && !(s.t > 1)) return null;
    return { clock: s.clock || '', won: !!s.won };
  }

  setInterval(save, 5000);
  window.addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', function () { if (document.hidden) save(); });

  // ---------- 🚩 משהו השתבש ----------
  function modal(title, onOk) {
    let m = $('flagModal');
    if (!m) {
      m = document.createElement('div'); m.id = 'flagModal'; m.className = 'fmodal';
      m.innerHTML = '<div class="card"><div class="q" id="fq"></div><textarea id="ft" rows="4" placeholder="במילים שלך: מה קרה, ומה ציפית שיקרה"></textarea>' +
        '<div class="row"><button type="button" class="ok" id="fok">שמור</button><button type="button" id="fno">ביטול</button></div>' +
        '<div class="row sub"><span id="fcount"></span><button type="button" class="dl" id="fdl">הורד קובץ דיווח</button></div></div>';
      $('phone').appendChild(m);
      $('fdl').onclick = download;
    }
    $('fq').textContent = title; $('ft').value = '';
    $('fcount').textContent = countTxt();
    m.classList.add('on'); setTimeout(function () { $('ft').focus(); }, 30);
    const close = function () { m.classList.remove('on'); $('fok').onclick = $('fno').onclick = null; };
    $('fok').onclick = function () { const v = $('ft').value.trim(); if (!v) return $('ft').focus(); close(); onOk(v); };
    $('fno').onclick = close;
  }
  function countTxt() {
    const all = load(ISSUES, []), n = all.reduce(function (s, r) { return s + (r.issues ? r.issues.length : 0); }, 0);
    return n ? 'שמורים במכשיר: ' + n + ' דיווחים' : '';
  }

  function flag(msgId) {
    if (!A || !A.G) return;
    const G = A.G, m = msgId && G.msgs.find(function (x) { return x.id === msgId; });
    modal(m ? 'מה השתבש בהודעה: "' + m.text + '"?' : 'מה השתבש?', function (note) {
      issues.push({ clock: G.clock(), t: G.t, msg: msgId || null, from: m ? m.from : null, chat: m ? m.chat : A.S.chat, text: m ? m.text : null, note: note });
      const run = { v: VER, seed: G.seed, at: new Date().toISOString(), clock: G.clock(), t: G.t, inputs: rec ? rec.inputs : [], issues: issues, msgs: G.msgs, log: G.log, units: G.units, enemy: G.enemy, marks: A.MARKS };
      const all = load(ISSUES, []);
      const i = all.findIndex(function (x) { return x.seed === G.seed; });
      if (i === -1) all.push(run); else all[i] = run;
      let kept = all.slice(-10);
      while (!put(ISSUES, kept) && kept.length > 1) kept = kept.slice(1); // המקום במכשיר נגמר: מוותרים על הישנים
      save();
      A.redraw();
      send(kept).then(function (ok) { A.toast(ok ? 'הדיווח נשמר. תודה!' : 'הדיווח נשמר במכשיר. כדי לשלוח: כפתור הדיווח בכותרת ← "הורד קובץ דיווח".'); });
    });
  }

  // בשרת המקומי (python serve.py) הדיווח נכתב ישר לקובץ בתיקייה. באתר החי אין שרת, אז רק במכשיר
  function send(all) {
    if (!/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return Promise.resolve(false);
    return fetch('/arafel-issues', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(all) })
      .then(function (r) { return r.ok; }).catch(function () { return false; });
  }

  function download() {
    const all = load(ISSUES, []);
    if (!all.length) { $('fcount').textContent = 'אין עדיין דיווחים'; return; }
    const d = new Date(), p = function (n) { return ('0' + n).slice(-2); };
    const name = 'arafel-issues-' + d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + '.json';
    const url = URL.createObjectURL(new Blob([JSON.stringify(all, null, 1)], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  }

  // מה כבר סומן (כדי לצבוע את ה-🚩 של ההודעה)
  function flagged(msgId) { return issues.some(function (i) { return i.msg === msgId; }); }

  function init() {
    A = window.ArafelApp;
    const hb = $('flagBtn'); if (hb) hb.onclick = function () { flag(null); };
    $('msgs').addEventListener('click', function (e) { const f = e.target.closest && e.target.closest('[data-flag]'); if (f) { e.stopPropagation(); flag(f.dataset.flag); } });
  }

  window.ArafelSave = { onStart: onStart, onBoot: onBoot, saved: saved, init: init, flag: flag, flagged: flagged, save: save, download: download };
})();
