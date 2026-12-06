/* הדמויות של Maul, נקראות ישר מ-arafel-characters.md (1.12).
 * Maul משנה את הקובץ, מרענן את הדף, ושומע את השינוי.
 * מה הקוד קובע (מכני, אפשר לשנות):
 *   - פסיק אחרי פתיחה בלי סימן פיסוק, ונקודה אחרי סגירה בלי סימן פיסוק.
 *   - ביטויים לא נכנסים להודעות (Maul, 2.12). הם נשארים בקובץ ונקראים, למקרה שיחזרו.
 *   - PLURAL: מה שפונה לרבים. בצ'אט אישי מוחלף בגרסת היחיד (SINGULAR).
 */
(function (root) {
  'use strict';

  const SECTION_ID = { 1: 'deputy', 2: 'p1', 3: 'p2', 4: 'p3', 5: 'p4', 6: 'bn', 7: 'intel' };
  const FIELDS = [
    ['פתיחות כשפונה ראשון', 'open'], ['פתיחות כשעונה לך', 'openReply'], ['סגירות', 'close'],
    ['ביטויים, התחלה', 'start'], ['ביטויים, באמצע', 'mid'], ['ביטויים, סוף', 'end'], ['ביטויים, רק כשעונה', 'reply'], ['כשלא מבין', 'confused']
  ];
  const MOODS = { 'מצב רוח טוב': 'good', 'רגיל': 'good', 'עייף': 'tired', 'בוסי': 'bossy', 'עצבני': 'angry', 'מעוצבן': 'angry', 'לחוץ': 'stressed' };
  const TEND = { 'איחור': 'late', 'פאניקה': 'panic', 'טעויות': 'errors', 'יוזמה': 'initiative', 'צייתנות': 'obedience',
    'נכונות לאשר': 'approve', 'סבלנות': 'patience', 'זהירות': 'caution' };
  const MOOD_NAME = { good: 'רגיל', stressed: 'לחוץ', tired: 'עייף', angry: 'עצבני', bossy: 'בוסי' };
  // מצבים (סיטואציות) שאפשר לתייג אליהם ניסוח. ניסוח בלי תגית = מתאים לכל מצב.
  const SITS = { contact: 'מגע', casualties: 'נפגעים / מצוקה', done: 'משימה הושלמה' };

  // "a / b / c" -> ['a','b','c']. פריט שכולו בסוגריים = הערה, לא ניסוח.
  function items(s) {
    // "a / b / " (לוכסן בסוף, 4.12): הלוכסן לא נכנס לניסוח
    return s.replace(/\s*\/\s*$/, '').split(/\s+\/\s+/).map(function (x) { return x.trim().replace(/^"|"$/g, '').replace(/(^|[^.])\.$/, '$1').trim(); })
      .filter(function (x) { return x && !/^\(.*\)$/.test(x); });
  }

  // ערך עם מצבי רוח ("מצב רוח טוב: a / b. בוסי: c") -> {good:[..], bossy:[..]}; בלי -> מערך
  function value(s) {
    const re = new RegExp('(' + Object.keys(MOODS).join('|') + '):', 'g');
    const marks = [];
    let m;
    while ((m = re.exec(s))) marks.push({ mood: MOODS[m[1]], from: m.index, to: re.lastIndex });
    if (!marks.length) return items(s);
    const out = {};
    marks.forEach(function (mk, i) {
      const seg = s.slice(mk.to, i + 1 < marks.length ? marks[i + 1].from : s.length);
      out[mk.mood] = (out[mk.mood] || []).concat(items(seg));
    });
    return out;
  }

  function parse(md) {
    const G = {};
    let cur = null;
    md.split(/\r?\n/).forEach(function (line) {
      const h = line.match(/^## (\d+)\.\s*(.*)$/);
      if (h) { const id = SECTION_ID[h[1]]; cur = id ? (G[id] = { role: h[2].replace(/\s*\(.*\)$/, '') }) : null; return; }
      if (!cur) return;
      const nm = line.match(/^- \*\*שם:\*\*\s*(.*)$/);
      if (nm) { cur.name = nm[1].split(/[(.]/)[0].trim(); return; }
      const gd = line.match(/^- \*\*מין[^:]*:\*\*\s*(.*)$/);
      if (gd) { cur.gender = /נקבה/.test(gd[1]) ? 'f' : 'm'; return; }
      const it = line.match(/^\s+- (.*)$/);
      if (!it) return;
      const t = it[1];
      // נטיות: "איחור בדיווח: 2". מה שלא כתוב = לא קיים (הקוד משתמש ב-3, ניטרלי, ומסמן את זה)
      const td = t.match(/^(.+?):\s*([1-5])\s*$/);
      if (td) {
        const tk = Object.keys(TEND).find(function (w) { return td[1].indexOf(w) === 0; });
        if (tk) { (cur.tend = cur.tend || {})[TEND[tk]] = +td[2]; return; }
      }
      FIELDS.forEach(function (f) {
        if (t.indexOf(f[0]) !== 0) return;
        let rest = t.slice(f[0].length).replace(/^\s*\([^)]*\)/, ''); // "(כשהוא במצב רוח רציני...)" = הערה
        if (rest.charAt(0) !== ':') return;
        cur[f[1]] = value(rest.slice(1).trim());
      });
    });
    Object.keys(G).forEach(function (id) {
      const g = G[id], moods = {};
      FIELDS.forEach(function (f) {
        const x = g[f[1]];
        if (!x) g[f[1]] = [];
        else if (!Array.isArray(x)) Object.keys(x).forEach(function (k) { moods[k] = MOOD_NAME[k]; });
      });
      if (Object.keys(moods).length) g.moods = moods;
    });
    return G;
  }

  // פונה לרבים: רק בצ'אט קבוצתי
  const PLURAL = new Set(['בנים', 'היי אנשים', 'תקשיבו שנייה', 'אחים שלי', 'תקשיבו קטע', 'מה קורה תותחים',
    'שומעים?', 'מי פה?', 'יושבים?', 'נחשו מה', 'אוהב אתכם', "צ'או בייבז",
    "בונז'ור ילדים", 'הקשיבו הקשיבו', 'אוקיי תקשיבו טוב', 'תשומת לב כולם', 'עצרו הכל', 'תגידו שזה לא אמיתי',
    'נמאס לי מכולכם', 'אל תאכזבו את הפרטר', 'תסבירו לי מיד',
    'בוקר טוב כוכבי על קטנים שלי', 'נחשו למי יש הרפתקה חדשה?', 'תזכורת קטנה לכולם',
    'יום פנטסטי לכולם!', 'ביי ביי ילדים', 'לכו תעשו משהו']);

  // גרסת יחיד לצ'אט אישי, פונה אליך בזכר. Claude הציע (1.12), Maul אישר (2.12).
  const SINGULAR = {
    'בנים': 'אחי', 'היי אנשים': 'היי', 'תקשיבו שנייה': 'תקשיב שנייה',
    'אחים שלי': 'אח שלי', 'תקשיבו קטע': 'תקשיב קטע', 'מה קורה תותחים': 'מה קורה תותח',
    'שומעים?': 'שומע?', 'מי פה?': 'אתה פה?', 'יושבים?': 'יושב?', 'נחשו מה': 'נחש מה',
    'אוהב אתכם': 'אוהב אותך', "צ'או בייבז": "צ'או בייבי",
    "בונז'ור ילדים": "בונז'ור ילד", 'הקשיבו הקשיבו': 'תקשיב תקשיב', 'אוקיי תקשיבו טוב': 'אוקיי תקשיב טוב',
    'תשומת לב כולם': 'תשומת לב', 'עצרו הכל': 'עצור הכל', 'תגידו שזה לא אמיתי': 'תגיד שזה לא אמיתי',
    'נמאס לי מכולכם': 'נמאס לי ממך', 'אל תאכזבו את הפרטר': 'אל תאכזב את הפרטר', 'תסבירו לי מיד': 'תסביר לי מיד',
    'בוקר טוב כוכבי על קטנים שלי': 'בוקר טוב כוכב על קטן שלי', 'נחשו למי יש הרפתקה חדשה?': 'נחש למי יש הרפתקה חדשה?',
    'תזכורת קטנה לכולם': 'תזכורת קטנה', 'יום פנטסטי לכולם!': 'יום פנטסטי!', 'ביי ביי ילדים': 'ביי ביי ילד',
    'לכו תעשו משהו': 'לך תעשה משהו'
  };

  function punct(s, mark) { return /[.,!?:]$/.test(s) ? s : s + mark; }

  // כל הניסוחים בשדה, עם מצב הרוח שכתוב בקובץ (אם השדה מחולק למצבי רוח)
  function entries(x) {
    if (Array.isArray(x)) return x.map(function (o) { return { orig: o, mood: '' }; });
    return [].concat.apply([], Object.keys(x).map(function (m) { return x[m].map(function (o) { return { orig: o, mood: m }; }); }));
  }

  const api = { CHARS: null, PLURAL: PLURAL, SINGULAR: SINGULAR, SITS: SITS, MOOD_NAME: MOOD_NAME, parse: parse, entries: entries };

  // מצבי הרוח שאפשר לבחור לדמות: הבסיסיים, ועוד מה שכתוב לה בקובץ (למשל "בוסי" לפרטר)
  api.moodsOf = function (id) {
    const out = ['good', 'stressed', 'tired', 'angry'];
    Object.keys(api.CHARS[id].moods || {}).forEach(function (m) { if (out.indexOf(m) === -1) out.push(m); });
    return out;
  };

  api.load = async function () {
    const md = await (await fetch('/arafel-characters.md', { cache: 'no-store' })).text();
    api.CHARS = parse(md);
    return api.CHARS;
  };

  // מפתח של ניסוח לסימון טוב / לא טוב: דמות|סוג|הניסוח המקורי (|יחיד אם זו גרסת היחיד)
  api.key = function (id, kind, orig, singular) { return id + '|' + kind + '|' + orig + (singular ? '|יחיד' : ''); };

  // הקול לשימוש ב-parts.js.
  // o.chat = 'group' / 'single' (אישי, עם גרסאות היחיד). o.mood = מצב הרוח עכשיו. o.sits = המצבים עכשיו.
  // o.skip = מפתחות שסומנו "לא טוב". o.tags(key) = {moods:[], sits:[]} שסימן Maul בדף.
  // ניסוח מתאים אם: מצב הרוח שלו (מהקובץ או מהדף) כולל את מצב הרוח עכשיו, או שאין לו; וכנ"ל למצבים.
  // "בלי סגירה" תמיד אפשרי (Maul, 2.12). ביטויים לא נכנסים (Maul, 2.12).
  api.voice = function (id, o) {
    o = o || {};
    const g = api.CHARS[id], meta = {};
    const tags = o.tags || function () { return {}; };
    const list = function (x, kind, mark) {
      const all = [];
      entries(x).forEach(function (e) {
        let s = e.orig, sg = false;
        if (o.chat !== 'group' && PLURAL.has(e.orig)) { if (!SINGULAR[e.orig]) return; s = SINGULAR[e.orig]; sg = true; }
        const key = api.key(id, kind, e.orig, sg), t = tags(key) || {};
        if (o.skip && o.skip.has(key)) return;
        const moods = (t.moods || []).concat(e.mood ? [e.mood] : []);
        if (o.mood && moods.length && moods.indexOf(o.mood) === -1) return;
        if (o.sits && t.sits && t.sits.length && !t.sits.some(function (x) { return o.sits.indexOf(x) !== -1; })) return;
        s = punct(s, mark);
        meta[s] = { kind: kind, orig: e.orig, singular: sg, key: key };
        all.push(s);
      });
      return all;
    };
    const open = list(g.open, 'open', ','), close = list(g.close, 'close', '.');
    close.push('');
    return { open: open.length ? open : [''], close: close, gender: g.gender, join: '. ', meta: meta };
  };

  root.ShomerGhouls = api;
})(typeof window !== 'undefined' ? window : globalThis);
