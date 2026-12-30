/* ברזלן: ההשוואה בין מה שהשחקן כתב לבין רשימת התשובות.
 * answer(list, text, q) מחזיר אחד מאלה:
 *   { hit }    התשובה ברשימה.
 *   { ask }    "התכוונת ל...?", מחכה ללחיצה. הצעה אחת לכל היותר, ואף פעם לא נדירה יותר ממה שהמילה עצמה מראה.
 *   { vague }  מתאים ליותר מתשובה אחת, צריך לדייק.
 *   {}         לא ברשימה.
 * תשובה: { n: השם, r: דרגה 1 עד 9, a: כינויים }. שאלה: g = מילים כלליות שלא נספרות, same / hint = מילים קשורות,
 * strict = רק התאמה מלאה.
 */
(function (root) {
  'use strict';
  const GENERAL = new Set('של את על ב ה'.split(' '));
  const VAGUE = new Set('שחור מרכז דרום קטן הקטן עיט סימן מסוג'.split(' '));
  let general = new Set(); // המילים הכלליות של השאלה הנוכחית

  function norm(s) {
    return s.normalize('NFKD').replace(/[\u0591-\u05c7\u0300-\u036f]/g, '').toLowerCase()
      .replace(/\([^)]*\)/g, ' ').replace(/["'`״׳.,]/g, '').replace(/[-–־/]/g, ' ').replace(/\s+/g, ' ').trim()
      .replace(/(^| )טי? ?(?=\d)/g, '$1t').replace(/(^| )אם ?(?=\d)/g, '$1m') // "טי 55" = T-55
      .replace(/(^| )([a-z]{1,3}) (?=\d)/g, '$1$2');
  }
  function words(s) {
    const all = norm(s).replace(/יי/g, 'י').replace(/וו/g, 'ו').split(' ').filter(Boolean);
    const own = all.filter(function (w) { return !GENERAL.has(w) && !general.has(w); });
    return own.length ? own : all;
  }
  function names(x) { return [x.n].concat(x.a); }
  function numbers(s) { return norm(s).match(/\d+/g) || []; }

  // טעות הקלדה אחת: אות חסרה, מיותרת, מוחלפת, או שתיים שהתחלפו
  function near(a, b) {
    if (Math.abs(a.length - b.length) > 1) return false;
    let i = 0;
    while (i < a.length && a[i] === b[i]) i++;
    const x = a.slice(i), y = b.slice(i);
    return x.slice(1) === y || x === y.slice(1) || x.slice(1) === y.slice(1) ||
      (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
  }

  // כמה טעויות מפרידות בין שתי מילים, עד 2. יותר מזה = 3
  function typos(a, b) {
    if (Math.abs(a.length - b.length) > 2) return 3;
    let p2 = null, p = Array.from({ length: b.length + 1 }, function (x, i) { return i; });
    for (let i = 1; i <= a.length; i++) {
      const row = [i];
      for (let j = 1; j <= b.length; j++) {
        row[j] = Math.min(p[j] + 1, row[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (p2 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], p2[j - 2] + 1);
      }
      p2 = p; p = row;
    }
    return Math.min(3, p[b.length]);
  }
  // שתי טעויות בסך הכול (Asper 30.12: "אפאטשי" = אפאצ'י). שתיהן באותה מילה רק אם היא ארוכה, והאות הראשונה נכונה
  function near2(a, b) {
    if (a.length !== b.length) return false;
    let sum = 0;
    for (let i = 0; i < a.length; i++) {
      if (a[i] === b[i]) continue;
      const d = /\d/.test(a[i] + b[i]) ? 3 : typos(a[i], b[i]), size = Math.max(a[i].length, b[i].length);
      if (d > 2 || a[i][0] !== b[i][0] || size < (d === 2 ? 6 : 4)) return false;
      sum += d;
    }
    return sum <= 2;
  }

  function bare(w) { return w.length > 3 ? w.replace(/^[הב]/, '') : w; }
  function same(a, b) { return a === b || bare(a) === b || bare(b) === a; }
  function covers(name, typed) { return typed.every(function (w) { return words(name).some(function (y) { return same(w, y); }); }); }

  function find(list, text) {
    const n = norm(text);
    if (!n) return [];
    const exact = list.filter(function (x) { return names(x).some(function (k) { return norm(k) === n; }); });
    if (exact.length) return exact.slice(0, 1);
    const t = words(text);
    const whole = list.filter(function (x) { return names(x).some(function (k) { return words(k).length === t.length && covers(k, t); }); });
    if (whole.length) return whole;
    return list.filter(function (x) { return names(x).some(function (k) { return covers(k, t); }); });
  }

  function stem(w) {
    const cut = function (x, re) { const y = x.replace(re, ''); return y.length > 2 ? y : x; };
    const base = cut(w, /^ה(?=.{3})/).replace(/ם$/, 'מ').replace(/ן$/, 'נ');
    return cut(cut(base, /(ימ|ות|ית|ה|ת)$/), /י$/);
  }
  function flat(s) { return words(s).map(stem).join(' '); }
  function common(l) { return l.length ? l.reduce(function (a, b) { return b.r < a.r ? b : a; }) : null; }

  // תשובה אחת להציע, או null
  function offer(list, text, q) {
    const n = norm(text), f = flat(text);
    const related = function (map, max) {
      for (const pair of [[norm, n], [flat, f]]) {
        for (const w in map || {}) {
          if (pair[0](w) !== pair[1]) continue;
          const x = list.find(function (y) { return y.n === map[w]; });
          if (x && x.r <= max) return x;
        }
      }
      return null;
    };
    let x = related(q.same, 9) || related(q.hint, 3);
    if (x) return x;
    if (f.replace(/ /g, '').length > 2) {
      x = common(list.filter(function (y) { return names(y).some(function (k) { return flat(k) === f; }); }));
      if (x) return x;
    }
    if (n.length > 3) {
      x = common(list.filter(function (y) {
        return names(y).some(function (k) { const m = norm(k); return m.length > 3 && !/\d/.test(m) && near(m, n); });
      }));
      if (x) return x;
    }
    // כל התשובה נמצאת בתוך טקסט ארוך יותר: "חטיבת גולני המפוארת"
    const t = words(text);
    let best = 0, hit = [];
    if (t.length > 1) {
      list.forEach(function (y) {
        names(y).forEach(function (k) {
          const h = words(k), size = h.join('').length;
          if (size < 3 || h.length >= t.length || size < best) return;
          if (!h.every(function (w) { return t.some(function (z) { return stem(z) === stem(w); }); })) return;
          if (size > best) { best = size; hit = []; }
          if (hit.indexOf(y) === -1) hit.push(y);
        });
      });
      if (hit.length) return common(hit);
    }
    // נכתב רוב המילה, ורק תשובה אחת מתאימה
    if (n.length > 3) {
      hit = list.filter(function (y) {
        return names(y).some(function (k) {
          return [norm(k)].concat(norm(k).split(' ')).some(function (w) { return w.startsWith(n) && n.length >= w.length * 0.6; });
        });
      });
      if (hit.length === 1) return hit[0];
    }
    // שתי טעויות: רק כשיש תשובה אחת כזאת, כדי לא לנחש במקום השחקן
    hit = list.filter(function (y) { return names(y).some(function (k) { return near2(t, words(k)); }); });
    return hit.length === 1 ? hit[0] : null;
  }

  function answer(list, text, q) {
    general = new Set(q.g || []);
    const n = norm(text), found = find(list, text), size = words(text).length;
    const full = found.filter(function (x) {
      return names(x).some(function (k) { return norm(k) === n || (words(k).length === size && find([{ n: k, a: [] }], text).length); });
    });
    if (full.length === 1) return { hit: full[0] };
    if (full.length > 1) return { vague: true };
    if (found.length === 1 && !q.strict && !VAGUE.has(n)) return { hit: found[0] };
    let o = offer(list, text, q);
    // מספר לא נכון לא מוביל לתשובה עם מספר אחר: "חטיבה 99" היא לא 990
    const nums = numbers(text);
    if (o && nums.length && numbers(o.n).length &&
      !nums.every(function (d) { return names(o).some(function (k) { return numbers(k).indexOf(d) !== -1; }); })) o = null;
    if (o && !(found.length && o.r > 3)) return { ask: o };
    return found.length ? { vague: true } : {};
  }

  root.KodKodBarzelanMatch = { answer: answer, norm: norm };
})(typeof self !== 'undefined' ? self : this);
