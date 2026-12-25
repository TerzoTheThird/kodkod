/*
 * קודקוד: התראה יומית (23.12.2026).
 * פעם ביום, בשעה שהקורא בחר, מגיעה התראה עם שאלה אחת מהחזרה היומית שלו. לחיצה פותחת את החזרה.
 *
 * השרת (notify-server/worker.js) שולח "צלצול" ריק. הוא יודע רק לאיזה מכשיר ובאיזו שעה.
 * את השאלה בוחר ה-service worker במכשיר עצמו, מתוך עותק של השאלות וההתקדמות שנשמר ב-IndexedDB
 * (service worker לא יכול לקרוא localStorage, ולכן צריך עותק).
 *
 * נטען גם בדף (window.KodKodNotify), גם ב-sw.js, וגם ב-Node (require, לבדיקות).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.KodKodNotify = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // כתובת השרת, בלי / בסוף. ריק = השרת עוד לא הוקם, והכפתור לא מוצג לקוראים.
  const SERVER = 'https://kodkod-daily.project-vermilion.workers.dev';
  const RECENT_MAX = 10; // שאלה אקראית לא חוזרת על עשר האחרונות

  /* ---------- מחסן קטן שגם הדף וגם ה-service worker רואים ---------- */

  function db() {
    return new Promise(function (ok, no) {
      const r = indexedDB.open('kodkod-daily', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('kv'); };
      r.onsuccess = function () { ok(r.result); };
      r.onerror = function () { no(r.error); };
    });
  }
  function tx(mode, fn) {
    return db().then(function (d) {
      return new Promise(function (ok, no) {
        const t = d.transaction('kv', mode), req = fn(t.objectStore('kv'));
        t.oncomplete = function () { d.close(); ok(req && req.result); };
        t.onabort = t.onerror = function () { d.close(); no(t.error); };
      });
    });
  }
  function get(k) { return tx('readonly', function (s) { return s.get(k); }); }
  function put(k, v) { return tx('readwrite', function (s) { return s.put(v, k); }); }
  // קורא ומוחק באותה פעולה, כדי ששני חלונות לא יקבלו את אותה לחיצה
  function take(k) { return tx('readwrite', function (s) { const r = s.get(k); s.delete(k); return r; }); }

  /* ---------- בחירת השאלה ---------- */

  // טקסט נקי להתראה: בלי [[קישורים]] ובלי הדגשות
  function text(md) {
    return String(md)
      .replace(/!?\[\[([^\]|#]*)(?:#[^\]|]*)?(?:\\?\|([^\]]*))?\]\]/g, function (a, t, alias) { return alias || t; })
      .replace(/\*\*|__|`/g, '').replace(/\s+/g, ' ').trim();
  }

  // questions: [{id, q}], state: כמו ב-recall.js, recent: מזהים שכבר הוצגו. R = KodKodRecall.
  // קודם מה שמחכה היום בחזרה היומית. אין כזה = שאלה אקראית. אין שאלות בכלל = null.
  function choose(questions, state, recent, day, R, rnd) {
    rnd = rnd || Math.random;
    if (!questions || !questions.length) return null;
    const byId = {};
    questions.forEach(function (q) { byId[q.id] = q; });
    const due = R.dueToday(state || {}, Object.keys(byId), day, rnd);
    if (due.length) return byId[due[0]];
    const fresh = questions.filter(function (q) { return (recent || []).indexOf(q.id) === -1; });
    const pool = fresh.length ? fresh : questions;
    return pool[Math.floor(rnd() * pool.length)];
  }

  function pick(R) {
    return Promise.all([get('questions'), get('state'), get('recent')]).then(function (x) {
      const q = choose(x[0], x[1], x[2], R.today(), R);
      if (!q) return null;
      const recent = [q.id].concat((x[2] || []).filter(function (id) { return id !== q.id; })).slice(0, RECENT_MAX);
      return put('recent', recent).then(function () { return q; });
    });
  }

  /* ---------- הרשמה ---------- */

  function zone() { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Jerusalem'; } catch (e) { return 'Asia/Jerusalem'; } }

  function api(path, body) {
    return fetch(SERVER + path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { cache: 'no-store' })
      .catch(function (e) { e.where = 'server'; throw e; }) // לא הגענו לשרת בכלל: אין רשת, או סינון שחוסם אותו
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (!r.ok) { const e = new Error(j.error || 'http ' + r.status); e.status = r.status; throw e; }
          return j;
        });
      });
  }

  function bytes(b64) {
    const s = atob(b64.replace(/-/g, '+').replace(/_/g, '/'));
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }
  function sameKey(sub, key) {
    const k = sub.options && sub.options.applicationServerKey;
    if (!k) return true; // דפדפן שלא מגלה את המפתח
    const a = new Uint8Array(k);
    return a.length === key.length && a.every(function (x, i) { return x === key[i]; });
  }

  // מוודא שיש מנוי תקין ושהשרת מכיר אותו. old = הכתובת הקודמת, כדי שהשרת ימחק אותה.
  function register(reg, hour, old) {
    return api('/key').then(function (j) {
      const key = bytes(j.key);
      return reg.pushManager.getSubscription().then(function (sub) {
        if (sub && sameKey(sub, key)) return sub;
        return (sub ? sub.unsubscribe() : Promise.resolve()).then(function () {
          return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
            .catch(function (e) { const x = new Error(String(e)); x.where = 'push'; throw x; });
        });
      });
    }).then(function (sub) {
      const s = { hour: hour, tz: zone(), endpoint: sub.endpoint, at: Date.now() };
      return api('/subscribe', { endpoint: s.endpoint, hour: s.hour, tz: s.tz, old: old && old !== s.endpoint ? old : undefined })
        .then(function () { return put('settings', s); }).then(function () { return s; });
    });
  }

  return { SERVER: SERVER, get: get, put: put, take: take, text: text, choose: choose, pick: pick,
    zone: zone, api: api, register: register };
});
