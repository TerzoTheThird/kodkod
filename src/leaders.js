/*
 * קודקוד: ציר הנהגה. נשיאים, ראשי ממשלה ורמטכ"לים (Maul, 21.12.2026).
 *   1. ציר זמן משותף: לכל תקופה מי כיהן בשלושת התפקידים, ומה קרה (מלחמות, הסכמים).
 *   2. רשימות פשוטות לפי הסדר.
 *   3. תרגול שליפה: "מי בא אחרי", "מי היה ה-N", "מי היה רמטכ"ל ב...", ו"סדר לפי הסדר".
 *      כל שאלה נכנסת לאותה חזרה יומית מרווחת של הוויקי (src/recall.js), בפעם הראשונה שעונים עליה.
 *
 * הנתונים כתובים ב-content/leaders.md (פורמט בראש הקובץ). כל השאלות נבנות מהם, כך שאין שאלה
 * "ידנית" שיכולה לסתור את הרשימה. רץ בדפדפן (window.KodKodLeaders) וב-Node (require).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.KodKodLeaders = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // תפקיד: שם בשאלה, שם ברבים, וכותרת בקובץ
  const ROLES = {
    pres: { one: 'נשיא', the: 'הנשיא', many: 'נשיאים', all: 'הנשיאים', head: 'נשיאים', folder: 'נשיאי המדינה' },
    pm: { one: 'ראש ממשלה', the: 'ראש הממשלה', many: 'ראשי ממשלה', all: 'ראשי הממשלה', head: 'ראשי ממשלה', folder: 'ראשי ממשלה' },
    cos: { one: 'רמטכ"ל', the: 'הרמטכ"ל', many: 'רמטכ"לים', all: 'הרמטכ"לים', head: 'רמטכ"לים', folder: 'ראשי המטה הכללי' }
  };
  const ORDER = ['pm', 'cos', 'pres'];
  const ORDER_N = 5; // כמה כרטיסים בתרגיל "סדר לפי הסדר"

  function hash(s) {
    let h = 5381;
    s = String(s).normalize('NFC');
    for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
    return h.toString(36);
  }

  function cells(line) { return line.replace(/^[-*]\s+/, '').split('|').map(function (x) { return x.trim(); }); }
  function day(s) { // 'YYYY-MM-DD' -> מספר ימים (UTC), או null
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
    return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86400000 : null;
  }
  function year(s) { return s ? +String(s).slice(0, 4) : null; }

  // leaders.md -> { terms: { pres: [...], pm: [...], cos: [...] }, eras: [...], events: [...], errors: [...] }
  function parse(md) {
    const out = { terms: { pres: [], pm: [], cos: [] }, eras: [], events: [], errors: [] };
    let sec = null;
    const heads = {};
    Object.keys(ROLES).forEach(function (k) { heads[ROLES[k].head] = k; });
    String(md || '').replace(/\r\n?/g, '\n').replace(/<!--[\s\S]*?-->/g, '').split('\n').forEach(function (line, n) {
      const h = /^##\s+(.+?)\s*$/.exec(line);
      if (h) { sec = heads[h[1]] || (h[1] === 'תקופות' ? 'eras' : h[1] === 'אירועים' ? 'events' : null); return; }
      if (!sec || !/^[-*]\s+/.test(line)) return;
      const c = cells(line);
      if (sec === 'eras') {
        if (day(c[0]) === null || !c[1]) { out.errors.push('שורה ' + (n + 1) + ': תקופה לא תקינה'); return; }
        out.eras.push({ from: year(c[0]), d: day(c[0]), name: c[1] });
      } else if (sec === 'events') {
        if (day(c[0]) === null || !c[1]) { out.errors.push('שורה ' + (n + 1) + ': אירוע לא תקין'); return; }
        const who = {};
        ['pm', 'cos', 'pres'].forEach(function (k, i) { const v = c[2 + i]; if (v && v !== '-') who[k] = v; });
        out.events.push({ date: c[0], d: day(c[0]), y: year(c[0]), name: c[1], who: who, note: c[5] || '' });
      } else {
        if (!/^\d+$/.test(c[0]) || !c[1] || day(c[2]) === null || (c[3] && day(c[3]) === null)) {
          out.errors.push('שורה ' + (n + 1) + ': שורה לא תקינה ב' + ROLES[sec].head); return;
        }
        out.terms[sec].push({ role: sec, n: +c[0], name: c[1], from: c[2], to: c[3] || '', note: c[4] || '',
          d0: day(c[2]), d1: c[3] ? day(c[3]) : null, y0: year(c[2]), y1: c[3] ? year(c[3]) : null });
      }
    });
    Object.keys(out.terms).forEach(function (k) {
      const t = out.terms[k];
      t.sort(function (a, b) { return a.d0 - b.d0; });
      t.forEach(function (x, i) { x.i = i; x.again = t.slice(0, i).some(function (y) { return y.n === x.n; }); });
    });
    out.eras.sort(function (a, b) { return a.d - b.d; });
    out.events.sort(function (a, b) { return a.d - b.d; });
    return out;
  }

  // מי כיהן ביום d (מספר ימים). ביום ההחלפה עצמו: מי שנכנס.
  function holder(data, role, d) {
    const t = data.terms[role];
    for (let i = t.length - 1; i >= 0; i--) if (t[i].d0 <= d && (t[i].d1 === null || d < t[i].d1)) return t[i];
    return null;
  }

  // אנשים לפי הסדר (בלי כפילויות): לפי המספר
  function people(data, role) {
    const seen = {}, out = [];
    data.terms[role].forEach(function (t) {
      if (seen[t.n]) { seen[t.n].terms.push(t); return; }
      seen[t.n] = { n: t.n, name: t.name, terms: [t] };
      out.push(seen[t.n]);
    });
    out.sort(function (a, b) { return a.n - b.n; });
    return out;
  }

  function years(t) { return t.y0 + '–' + (t.y1 === null ? 'היום' : t.y1); }
  function yearsOf(p) { return p.terms.map(years).join(', '); }
  function short(name) { return name.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim(); }

  // התקופות: לכל אחת, מי כיהן בה בכל תפקיד, ואילו אירועים היו בה
  function eras(data) {
    return data.eras.map(function (e, i) {
      const next = data.eras[i + 1];
      const d0 = e.d, d1 = next ? next.d : Infinity;
      const who = {};
      // מי כיהן בתקופה לפחות חודשיים (כדי שמי שסיים יום אחרי תחילת התקופה לא ייכנס)
      Object.keys(ROLES).forEach(function (k) {
        who[k] = data.terms[k].filter(function (t) {
          return Math.min(d1, t.d1 === null ? Infinity : t.d1) - Math.max(d0, t.d0) > 60;
        });
      });
      return { name: e.name, from: e.from, to: next ? next.from : null, who: who,
        events: data.events.filter(function (ev) { return ev.d >= d0 && ev.d < d1; }) };
    });
  }

  // בדיקה: כל שם באירוע מתאים לתאריכים ברשימות
  function check(data) {
    const bad = data.errors.slice();
    data.events.forEach(function (ev) {
      Object.keys(ev.who).forEach(function (k) {
        const h = holder(data, k, ev.d);
        if (!h || h.name !== ev.who[k]) bad.push(ev.name + ': ' + ROLES[k].the + ' לפי התאריכים הוא ' + (h ? h.name : 'אף אחד') + ', לא ' + ev.who[k]);
      });
    });
    Object.keys(data.terms).forEach(function (k) {
      const t = data.terms[k];
      t.forEach(function (x, i) {
        if (x.d1 !== null && x.d1 <= x.d0) bad.push(x.name + ': סוף לפני התחלה');
        if (i && t[i - 1].d1 !== null && t[i - 1].d1 > x.d0) bad.push(ROLES[k].head + ': ' + t[i - 1].name + ' ו-' + x.name + ' חופפים');
        if (i && t[i - 1].d1 === null) bad.push(ROLES[k].head + ': ' + t[i - 1].name + ' "מכהן היום" אבל יש אחריו עוד');
      });
    });
    return bad;
  }

  /* ---------- שאלות ----------
   * כל שאלה: { id, kind, role, q, a, approved: true, leaders: true }. id קבוע לפי התוכן,
   * כך שההתקדמות נשמרת גם כשמוסיפים שורות (שינוי בשם/תאריך מאפס רק את מה שהשתנה).
   * kind: next (מי בא אחרי), num (מי היה ה-N), event (מי היה X ב...), order (סדר לפי הסדר). */
  function questions(data) {
    const out = [];
    const add = function (o) { o.id = 'L' + hash(o.key); o.approved = true; o.leaders = true; out.push(o); };
    Object.keys(ROLES).forEach(function (k) {
      const R = ROLES[k], t = data.terms[k], ppl = people(data, k);
      // מי בא אחרי: לפי הקדנציות, כדי שגם "אחרי שמיר (1984)" ו"אחרי שמיר (1992)" יהיו שאלות נפרדות
      for (let i = 0; i + 1 < t.length; i++) {
        const a = t[i], b = t[i + 1];
        const twice = t.filter(function (x) { return x.n === a.n; }).length > 1;
        add({ kind: 'next', role: k, key: 'next|' + k + '|' + a.name + '|' + a.from + '|' + b.name,
          q: 'מי בא אחרי ' + short(a.name) + (twice ? ' (שסיים ב-' + a.y1 + ')' : '') + ' בתפקיד ' + R.one + '?',
          a: '**' + b.name + '** (' + years(b) + ')' + (b.again ? ', בקדנציה נוספת.' : '.') + (b.note ? '\n' + b.note : '') });
      }
      // מי היה ה-N
      ppl.forEach(function (p) {
        add({ kind: 'num', role: k, key: 'num|' + k + '|' + p.n + '|' + p.name,
          q: 'מי היה ' + R.the + ' ה-' + p.n + '?',
          a: '**' + p.name + '** (' + yearsOf(p) + ').' + (p.terms[0].note ? '\n' + p.terms[0].note : '') });
      });
      // סדר לפי הסדר: חלונות של ORDER_N אנשים רצופים (האחרון נצמד לסוף)
      for (let s = 0; s < ppl.length; s += ORDER_N) {
        const st = Math.max(0, Math.min(s, ppl.length - ORDER_N));
        const win = ppl.slice(st, st + ORDER_N);
        if (win.length < 3) break;
        add({ kind: 'order', role: k, key: 'order|' + k + '|' + win.map(function (p) { return p.name; }).join('|'),
          q: 'סדר לפי הסדר: ' + R.all + ', מספר ' + win[0].n + ' עד ' + win[win.length - 1].n,
          items: win.map(function (p) { return p.name; }),
          a: win.map(function (p) { return p.n + '. **' + p.name + '** (' + yearsOf(p) + ')'; }).join('\n') });
        if (st + ORDER_N >= ppl.length) break;
      }
    });
    // מי היה X באירוע
    data.events.forEach(function (ev) {
      Object.keys(ev.who).forEach(function (k) {
        const h = holder(data, k, ev.d), R = ROLES[k];
        add({ kind: 'event', role: k, key: 'event|' + k + '|' + ev.name + '|' + ev.who[k],
          q: 'מי היה ' + R.the + ' בזמן ' + ev.name + ' (' + ev.y + ')?',
          a: '**' + ev.who[k] + '**' + (h ? ' (' + years(h) + ')' : '') + '.' + (ev.note ? '\n' + ev.note : '') });
      });
    });
    return out;
  }

  // תרגיל סדר: האם הסדר שנבחר נכון
  function orderRight(q, picked) {
    return picked.length === q.items.length && picked.every(function (x, i) { return x === q.items[i]; });
  }

  return { ROLES: ROLES, ORDER: ORDER, parse: parse, holder: holder, people: people, eras: eras, check: check,
    questions: questions, orderRight: orderRight, years: years, yearsOf: yearsOf, short: short, day: day };
});
