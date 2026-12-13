/*
 * קודקוד: זכירה בוויקי.
 *   1. שאלות שליפה בסוף ערך ("בדוק את עצמך").
 *   2. חזרה יומית מרווחת על שאלות מערכים שנקראו.
 * למה ככה: ראה את מסמך המחקר (HANDOFF, 11.12.2026). בקצרה: שליפה מהראש + מרווחים שמתארכים.
 *
 * השאלות כתובות ב-content/recall.md (קובץ עריכה):
 *   ## שם הדף בוויקי            (כמו קישור [[...]]: לפי שם הקובץ, או נתיב)
 *   - [x] השאלה?                [x] = מאושרת ומוצגת לקוראים. [ ] = טיוטה (רק ב-?dev=1)
 *     - התשובה.
 * ההתקדמות נשמרת רק במכשיר. רץ בדפדפן (window.KodKodRecall) וב-Node (require).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.KodKodRecall = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // כמה ימים עד הפעם הבאה, לפי כמה פעמים ברצף ידעת. לא ידעת = חוזרים להתחלה (מחר).
  const INTERVALS = [1, 3, 7, 16, 35, 75];
  const DAILY_MAX = 15;

  function hash(s) {
    let h = 5381;
    s = String(s).normalize('NFC');
    for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
    return h.toString(36);
  }

  // recall.md -> [{ page, questions: [{ id, q, a, approved }] }]
  function parse(md) {
    const out = [];
    let cur = null, last = null;
    String(md || '').replace(/\r\n?/g, '\n').replace(/<!--[\s\S]*?-->/g, '').split('\n').forEach(function (line) {
      let m = /^##\s+(.+?)\s*$/.exec(line);
      if (m) { cur = { page: m[1].replace(/^\[\[|\]\]$/g, '').trim(), questions: [] }; out.push(cur); last = null; return; }
      if (!cur) return;
      m = /^[-*]\s+\[\s*([xX]?)\s*\]\s+(.+?)\s*$/.exec(line); // גם [ X] או [X ] (כמו שנוח להקליד)
      if (m) {
        last = { q: m[2], a: '', approved: m[1] !== '' };
        last.id = hash(cur.page + '\u0000' + last.q);
        cur.questions.push(last);
        return;
      }
      m = /^\s+[-*]\s+(.+?)\s*$/.exec(line);
      if (m && last) { last.a = last.a ? last.a + '\n' + m[1] : m[1]; return; }
      if (/^\S/.test(line)) last = null;
    });
    out.forEach(function (p) { p.questions = p.questions.filter(function (q) { return q.a; }); });
    return out.filter(function (p) { return p.questions.length; });
  }

  // יום מקומי כמספר (כדי ש"מחר" יתחיל בחצות של הקורא, לא של גריניץ')
  function today(now) {
    const d = now ? new Date(now) : new Date();
    return Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 86400000);
  }

  // state: { [id]: { b: שלב (כמה פעמים ברצף ידע), due: יום, n: כמה פעמים נשאל } }
  // קריאת הערך = שלב 1: הפעם הראשונה מחר, ואם ידעת אז, אחרי 3 ימים, 7, 16...
  function enroll(state, ids, day) {
    ids.forEach(function (id) { if (!state[id]) state[id] = { b: 1, due: day + 1, n: 0 }; });
    return state;
  }

  // fresh = מיד אחרי הקריאה (בסוף הערך): קל לזכור עכשיו, אז תמיד חוזרים מחר.
  function grade(state, id, knew, day, fresh) {
    const c = state[id] || { b: 0, due: day, n: 0 };
    if (fresh) { c.b = knew ? 1 : 0; c.due = day + 1; }
    else if (knew) { c.due = day + INTERVALS[Math.min(c.b, INTERVALS.length - 1)]; c.b++; }
    else { c.b = 0; c.due = day + 1; }
    c.n = (c.n || 0) + 1;
    c.last = day;
    state[id] = c;
    return c;
  }

  // מה מחכה היום, מעורבב (לא ערך אחרי ערך), עד DAILY_MAX. הכי מאחרים קודם, ואז ערבוב.
  function dueToday(state, ids, day, rnd) {
    rnd = rnd || Math.random;
    const due = ids.filter(function (id) { return state[id] && state[id].due <= day; });
    due.sort(function (a, b) { return state[a].due - state[b].due; });
    const pick = due.slice(0, DAILY_MAX);
    for (let i = pick.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      const t = pick[i]; pick[i] = pick[j]; pick[j] = t;
    }
    return pick;
  }

  // הפעם הבאה שמשהו מחכה (מספר ימים מהיום), או null אם החפיסה ריקה
  function nextIn(state, ids, day) {
    let best = null;
    ids.forEach(function (id) { const c = state[id]; if (c && (best === null || c.due < best)) best = c.due; });
    return best === null ? null : Math.max(0, best - day);
  }

  return { parse: parse, hash: hash, today: today, enroll: enroll, grade: grade, dueToday: dueToday,
    nextIn: nextIn, INTERVALS: INTERVALS, DAILY_MAX: DAILY_MAX };
});
