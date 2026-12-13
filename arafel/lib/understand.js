/* מבין הקלט (ניסוי, 3.12). מפרט: "אין כפתורים לפקודות. סוכן מבין קלט הופך טקסט חופשי לפעולה מרשימה סגורה;
 * לא בטוח = שואל חזרה, אף פעם לא מנחש."
 *
 * שתי שכבות:
 *   1. קוד (understand): מזהה יחידות, מקומות, פעלים ושעה, ומרכיב פעולות. עובד בלי רשת.
 *   2. AI (withAI, לא חובה): רק כשהקוד לא בטוח. ה-AI בוחר מהרשימה הסגורה, והקוד בודק אותו:
 *      כל יחידה וכל מקום חייבים להופיע בטקסט (או להיות מי שאתה מדבר איתו). מה שלא עובר = שואלים.
 *
 * ctx: { chat: 'single' | 'group', with: id של מי שאתה מדבר איתו בצ'אט אישי }
 * תוצאה: { status: 'ok' | 'ask' | 'none', actions: [...], asks: [{ to, text, why }], found: {...} }
 *   פעולה: { action, units: [ids], place, when, request }
 */
(function (root) {
  'use strict';

  const A = root.MevinActions;

  // ===== מי ומה (זמני: העולם של השומר + השמות של Maul) =====
  function unitAliases(W, CH) {
    const al = {}; // id -> [כינויים]
    const add = function (id, xs) { al[id] = (al[id] || []).concat(xs.filter(Boolean)); };
    Object.keys(W.units).forEach(function (id) {
      if (id === 'player') return;
      const u = W.units[id];
      add(id, [u.callsign, u.unit]);
      if (CH && CH[id]) add(id, [CH[id].name]);
      if (u.name && u.name !== 'גיל') add(id, [u.name]);  // "איתי תזוז" (שבירה, 5.12). "גיל" = מילה רגילה
    });
    add('deputy', ['הסגן', 'סגן', 'סמ"פ', 'הסמ"פ']);
    add('bn', ['פרטר אימפרטור', 'פרטר', 'קארדי', 'המג"ד', 'מג"ד', 'המגד']);
    add('p4', ['המרגמות', 'מרגמות', 'מחלקת המרגמות']);
    add('intel', ['קיין', 'קצין המודיעין', 'המודיעין']);
    return al;
  }
  const ALL = ['p1', 'p2', 'p3', 'p4'];
  const FORCE_PL = ['move', 'attack', 'withdraw', 'hold', 'cover', 'observe', 'rest', 'medevac', 'firstaid', 'faster', 'slower'];
  const GROUP_WORDS = ['אף אחד', 'כל המחלקות', 'כל הכוחות', 'כל הפלוגה', 'את הפלוגה', 'הפלוגה', 'כולם', 'כולכם'];  // "קח את הפלוגה" = כולם (4.12)
  const VAGUE_UNIT = ['המחלקה', 'מחלקה', 'הכוח'];
  // מילים נוספות למקומות (זמני, לא בעולם של השומר כדי לא לשנות את הבדיקות שלו)
  const EXTRA_PLACE = { tapuach: ['הגבעה'], agas: ['הואדי'], rimon: ['צומת'], bayit: ['הביתה', 'הבסיס', 'בסיס', 'אחורה'] };  // "תחזרו הביתה" (4.12)

  // מילים שמתחילות ב-ת' ואינן פקודה
  const NOT_ORDER = /^(תקופה|תוצאה|תודה|תותח|תותחים|תותחית|תפוח|תצפית|תחמושת|תנועה|תקלה|תשובה|תמונה|תכלס|תכף|תמיד|תוך|תחת|תקשורת|תדריך|תוכנית|תפקיד|תגבורת|תקשיב|תקשיבו|תקשיבי|תשמע|תשמעו|תשמעי|תוכל|תוכלו|תוכלי)/;
  const esc = function (s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); };

  function norm(t) {
    return String(t).replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '')  // סימני כיוון נסתרים (RLM וכו', 5.12): שברו זיהוי שמות
      .replace(/[֑-ׇ]/g, '')       // ניקוד
      .replace(/[\u{1F000}-\u{1FFFF}\u2600-\u27BF\uFE0F]/gu, ' ')  // אימוג'י (שבירה, 5.12): "לגבעה😡" לא זוהה
      .replace(/גיבע/g, 'גבע').replace(/ווואדי/g, 'וואדי')  // שגיאות כתיב נפוצות
      .replace(/(^|\s)ת['׳](?=[א-ת])/g, '$1את ה')          // "ת'כפר" = את הכפר (4.12)
      .replace(/([א-ת])\1{2,}/g, '$1')                      // "תתקוףףף" = תתקוף
      .replace(/[״"]/g, '"').replace(/[׳`]/g, "'")
      .replace(/(\S)"(\S)/g, '$1\u0001$2')                  // מג"ד: הגרשיים נשארים בתוך מילה
      .replace(/[.,!?;:()\[\]"\-–—\/]/g, ' ')
      .replace(/\u0001/g, '"')
      .replace(/\s+/g, ' ').trim();
  }

  // כל המופעים של ביטוי בטקסט (עם אותיות שימוש לפני: ו, ש, ל, ב, מ, ה)
  function findAll(text, phrase, prefix) {
    const re = new RegExp('(^| )(' + prefix + ')(' + esc(phrase) + ')(?= |$)', 'g');
    const out = [];
    let m;
    while ((m = re.exec(text))) out.push({ at: m.index + m[1].length, len: m[2].length + m[3].length, raw: m[2] + m[3], pre: m[2] });
    return out;
  }

  function scan(text, W, CH) {
    const ev = [];
    const al = unitAliases(W, CH);
    Object.keys(al).forEach(function (id) {
      al[id].forEach(function (a) { findAll(text, a, 'ו?ש?[למ]?').forEach(function (h) { ev.push(Object.assign(h, { kind: 'unit', id: id })); }); });
    });
    GROUP_WORDS.forEach(function (g) { findAll(text, g, 'ו?ל?').forEach(function (h) { ev.push(Object.assign(h, { kind: 'unit', id: 'all' })); }); });
    VAGUE_UNIT.forEach(function (g) { findAll(text, g, 'ו?ל?').forEach(function (h) { ev.push(Object.assign(h, { kind: 'vague' })); }); });
    Object.keys(W.places).forEach(function (id) {
      const p = W.places[id];
      [p.name, p.code].concat(p.alt, EXTRA_PLACE[id] || []).forEach(function (n) {
        if (p.codeCommon && n === p.code) return;
        // "מהכפר" = מאיפה, לא לאן
        const push = function (h) { ev.push(Object.assign(h, { kind: /מ/.test(h.pre) ? 'from' : 'place', id: id })); };
        findAll(text, n, 'ו?[בלמה]?ה?').forEach(push);
        // "לגבעה" = ל + הגבעה (ה' נבלעת)
        if (n.charAt(0) === 'ה' && n.length > 3) findAll(text, n.slice(1), 'ו?[בלכ]').forEach(push);
      });
    });
    findAll(text, 'שם', 'ו?מ?').forEach(function (h) { ev.push(Object.assign(h, { kind: 'there' })); });
    // שעה
    [/עד ה?(בוקר|ערב|לילה|צהריים|חושך|אור ראשון|הודעה חדשה)/g, /בעוד \d+ (דקות|שעות|דקה|שעה)/g, /בעוד (חצי שעה|שעה|רבע שעה)/g,
      /בשעה \d{1,2}( ?\d{2})?/g, /עד (ה)?שעה \d{1,2}( ?\d{2})?/g, /עד \d{4}(?= |$)/g, /(^| )ב ?\d{4}(?= |$)/g, /(^| )(עכשיו|מיד|מייד|כבר עכשיו)(?= |$)/g, /עם (ה)?(חשיכה|אור ראשון|שקיעה)/g].forEach(function (re) {
      let m;
      while ((m = re.exec(text))) { const s = m[0].trim(); ev.push({ kind: 'when', at: m.index + m[0].indexOf(s), len: s.length, raw: s }); }
    });
    // ביטויים של כמה מילים
    Object.keys(A.ACTIONS).forEach(function (k) {
      (A.ACTIONS[k].phrases || []).forEach(function (re) {
        const g = new RegExp(re.source, 'g');
        let m;
        while ((m = g.exec(text))) ev.push({ kind: 'verb', action: k, at: m.index, len: m[0].length, raw: m[0] });
      });
    });
    // מילים בודדות: פעלים, שלילה, בקשה
    let pos = 0;
    text.split(' ').forEach(function (tok) {
      const at = text.indexOf(tok, pos); pos = at + tok.length;
      const t = tok.replace(/^[וש](?=.{2})/, '');
      // אותיות סופיות: "תתקוף" ייבדק גם כ"תתקופ"
      const tf = t.replace(/ך/g, 'כ').replace(/ם/g, 'מ').replace(/ן/g, 'נ').replace(/ף/g, 'פ').replace(/ץ/g, 'צ');
      if (/^ת(גיד|עביר|מסור)[יו]?$/.test(t) || /^(תגידו|תעבירו|תמסרו)$/.test(t)) { ev.push({ kind: 'relay', at: at, len: tok.length, raw: tok }); return; } // "סקונדו, תגיד לקמולוס..." (4.12)
      if (/^(חוץ|בלי|למעט)$/.test(tok)) { ev.push({ kind: 'except', at: at, len: tok.length, raw: tok }); return; }  // "כולם חוץ מאלפא" (4.12)
      const lookIf = tok === 'אם' && /(^| )ו?(תראה|תראו|תראי|לראות|תבדוק|תבדקו|תבדקי|לבדוק|תגלה|לגלות)$/.test(text.slice(0, at).trim());  // "תראה אם יש שם אויבים" = לבדוק, לא תנאי (5.12)
      if (!lookIf && /^(ו?אם|ברגע)$/.test(tok) || (tok === 'אחרי' && /^ש/.test(text.slice(at + 5)))) { ev.push({ kind: 'if', at: at, len: tok.length, raw: tok }); return; }                    // "אם יש אויב..." = תנאי
      if (/^כש(אתם|אתה|את|הם|הוא|היא|תהיו|תהיה)$/.test(tok)) { ev.push({ kind: 'condw', at: at, len: tok.length, raw: tok }); return; }  // "תדווחו כשאתם שם"
      if (/^כש.{3,}/.test(tok)) {   // "כשתגיעו לגבעה ..." = כשתגיעו (תנאי של זמן)
        const c = tok.slice(2), cf = c.replace(/ך/g, 'כ').replace(/ם/g, 'מ').replace(/ן/g, 'נ').replace(/ף/g, 'פ').replace(/ץ/g, 'צ');
        const k = Object.keys(A.ACTIONS).find(function (k) { return (A.ACTIONS[k].verbs || []).some(function (re) { return re.test(c) || re.test(cf); }); });
        if (k) { ev.push({ kind: 'verb', action: k, cond: true, at: at, len: tok.length, raw: tok }); return; }
        ev.push({ kind: 'if', at: at, len: tok.length, raw: tok }); return;  // "תפסיק אש כשאלפא בכפר" = תנאי, לא עכשיו (סבב 3)
      }
      if (/^(אותם|בהם|להם|לו|לה)$/.test(tok)) { ev.push({ kind: 'pron', at: at, len: tok.length, raw: tok }); return; }
      if (/^(מאחורי|ליד|אחרי|לפני|עם|בשביל)$/.test(tok)) { ev.push({ kind: 'prep', at: at, len: tok.length, raw: tok }); return; }  // "מאחורי אלפא": אלפא לא מבצע (4.12)
      if (/^(עליו|עליה|עליהם|עליהן|אותו|אותה)$/.test(tok)) { ev.push({ kind: 'pron', at: at, len: tok.length, raw: tok }); return; }
      if (A.VIA.test(t) || /^מכיוון$/.test(t)) { ev.push({ kind: 'via', at: at, len: tok.length, raw: tok }); return; }
      if (A.AVOID.test(t) || A.AVOID.test(tf)) { ev.push({ kind: 'verb', action: 'move', avoid: true, at: at, len: tok.length, raw: tok }); return; }
      if (/^ו?(אל|לא|אסור)$/.test(tok)) ev.push({ kind: 'neg', at: at, len: tok.length, raw: tok });
      if (A.REQUEST.some(function (re) { return re.test(t); })) ev.push({ kind: 'request', at: at, len: tok.length, raw: tok });
      Object.keys(A.ACTIONS).forEach(function (k) {
        if ((A.ACTIONS[k].verbs || []).some(function (re) { return re.test(t) || re.test(tf) || re.test(tok); })) ev.push({ kind: 'verb', action: k, at: at, len: tok.length, raw: tok });
      });
    });
    [/(^| )ו?(לא|בלי) (דרך|לעבור דרך|לעבור את|לעבור|לחצות את|לחצות|להיכנס|להתקרב)(?= )/g].forEach(function (re) { let m; while ((m = re.exec(text))) { const s0 = m[0].replace(/^ /, ''); ev.push({ kind: 'notvia', at: m.index + m[0].indexOf(s0), len: s0.length, raw: s0 }); } });  // "בלי לעבור בוואדי" / "ולא דרך הוואדי" = לעקוף (סבב 3)
    [/מהצד של(?= )/g].forEach(function (re) { let m; while ((m = re.exec(text))) ev.push({ kind: 'via', at: m.index, len: m[0].length, raw: m[0] }); });  // "מהצד של הגבעה" = דרך
    // "אבל לא קמולוס" / "לא כולל"
    [/אבל לא(?= )/g, /לא כולל(?= )/g].forEach(function (re) { let m; while ((m = re.exec(text))) ev.push({ kind: 'except', at: m.index, len: m[0].length, raw: m[0] }); });
    // חפיפות: הארוך מנצח (למשל "מחלקה 1" ולא "מחלקה"; "לא מקובל" ולא "לא")
    ev.sort(function (a, b) { return a.at - b.at || b.len - a.len; });
    const keep = [];
    ev.forEach(function (e) {
      const clash = keep.find(function (k) { return e.at < k.at + k.len && k.at < e.at + e.len; });
      if (!clash) keep.push(e);
      else if (e.kind === 'verb' && clash.kind === 'verb' && e.at === clash.at && e.len === clash.len && e.action !== clash.action) clash.also = (clash.also || []).concat(e.action);
    });
    // שם עם שגיאת כתיב ("אלפה", "קמולס", "אומגא"): מרחק אות אחת משם של דמות (4.12)
    const names = [];
    Object.keys(al).forEach(function (id) { al[id].forEach(function (a) { if (a.indexOf(' ') === -1 && a.length >= 4) names.push({ id: id, a: a }); }); });
    let p2 = 0;
    text.split(' ').forEach(function (tok) {
      const at = text.indexOf(tok, p2); p2 = at + tok.length;
      if (keep.some(function (e) { return at < e.at + e.len && e.at < at + tok.length; })) return;
      const bare = tok.replace(/^ו?[של]?/, '');
      if (bare.length < 4) return;
      const hit = names.filter(function (n) { return n.a !== bare && lev(n.a, bare) === 1; });
      const ids = hit.map(function (h) { return h.id; }).filter(function (v, i, a) { return a.indexOf(v) === i; });
      if (ids.length === 1) keep.push({ kind: 'unit', id: ids[0], at: at, len: tok.length, raw: tok, fuzzy: true });
    });
    return keep.sort(function (a, b) { return a.at - b.at; });
  }
  function lev(a, b) {
    const d = [];
    for (let i = 0; i <= a.length; i++) { d[i] = [i]; for (let j = 1; j <= b.length; j++) d[i][j] = i === 0 ? j : Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); }
    return d[a.length][b.length];
  }


  // ===== תיקונים לפני הסריקה (שבירה, 5.12) =====
  const isVerbTok = function (tok) {
    const t = tok.replace(/^[וש](?=.{2})/, ''), tf = t.replace(/ך/g, 'כ').replace(/ם/g, 'מ').replace(/ן/g, 'נ').replace(/ף/g, 'פ').replace(/ץ/g, 'צ');
    return Object.keys(A.ACTIONS).some(function (k) { return (A.ACTIONS[k].verbs || []).some(function (re) { return re.test(t) || re.test(tf); }); });
  };
  function fixText(text, W, CH) {
    // תיקון עצמי: "חץ 3, אש... סליחה, תתקוף את הכפר" = מה שאחרי "סליחה" (השמות בהתחלה נשארים)
    const cor = text.match(/^(.*?)(?:^| )(סליחה|תיקון|טעות שלי|טעות|לא רגע|רגע לא|לא לא)(?= )(.*)$/);
    if (cor && cor[3].trim()) {
      const al = unitAliases(W, CH), names = [];
      Object.keys(al).forEach(function (id) { al[id].forEach(function (a) { names.push(a); }); });
      names.push('כולם');
      let lead = '', rest = cor[1].trim();
      for (let found = true; found;) { found = false; names.forEach(function (n) { if (!found && (rest === n || rest.indexOf(n + ' ') === 0)) { lead += n + ' '; rest = rest.slice(n.length).trim(); found = true; } }); }
      text = (lead + cor[3].trim()).trim();
    }
    // "ואחר כך לגבעה" / "ואז על הכפר": בלי פועל אחרי המחבר = אותו פועל כמו קודם
    const CONN = /(^| )(ו?אחר כך|ואז|ואחרי זה|אחרי זה|ואחריו|ואחר-כך)(?= )/g;
    let m, out = '', last = 0;
    while ((m = CONN.exec(text))) {
      const after = text.slice(m.index + m[0].length).trim().split(' ');
      if (!after[0] || isVerbTok(after[0]) || /^(תמשיכו?|תמשיכי)$/.test(after[0])) { continue; }
      if (!/^(ל|על$|אל$|ב|את$)/.test(after[0])) continue;
      const before = text.slice(0, m.index).split(' ').filter(Boolean);
      let verb = null;
      for (let k = before.length - 1; k >= 0 && !verb; k--) if (isVerbTok(before[k])) verb = before[k].replace(/^ו(?=.{2})/, '');
      if (!verb) continue;
      out += text.slice(last, m.index + m[0].length) + ' ' + verb;
      last = m.index + m[0].length;
    }
    text = (out + text.slice(last)).replace(/\s+/g, ' ').trim();
    // "אומגה עד הצומת" = "אומגה לצומת" (בלי פועל, "עד" במקום "ל")
    Object.keys(W.places).forEach(function (id) {
      const p = W.places[id];
      [p.name].concat(p.alt || [], EXTRA_PLACE[id] || []).forEach(function (n) {
        const bare = n.charAt(0) === 'ה' && n.length > 3 ? n.slice(1) : n;
        text = text.replace(new RegExp('(^| )עד (ל)?(ה)?' + esc(bare) + '(?= |$)', 'g'), '$1עד ל' + bare);
      });
    });
    // "תשלח לאלפא תחמושת" = "תשלח תחמושת לאלפא" (אספקה, 6.12)
    text = text.replace(/(^| )(ו?(?:תשלח|תשלחו|תשלחי|שלח|שלחו|תביא|תביאו|תביאי|תקפיץ|תקפיצו|תעביר|תעבירו)) (ל[^ ]+) ((?:עוד |קצת )?(?:ה)?(?:תחמושת|מים|אספקה|ציוד רפואי|משאית אספקה|משאית))(?= |$)/, '$1$2 $4 $3');
    // לסגן (חבר של Maul שיחק, 13.12: "סקונדו לא עושה כלום"): "תשלח את אלפא לכפר", "תדאג שאומגה יתקוף", "קח את אלפא וקמולוס לכפר" = הכוח הזה מבצע.
    // קודם: "לא הבנתי" (תשלח = אספקה, ש+שם = על מי, לא מי), ו"קח את אלפא..." נקרא כהתקפה ("קח את הגבעה")
    {
      const al = unitAliases(W, CH), names = [];
      Object.keys(al).forEach(function (id) { al[id].forEach(function (n) { names.push(esc(n)); }); });
      names.sort(function (x, y) { return y.length - x.length; });
      const U = '(?:' + names.join('|') + ')(?= |,|$)';
      text = text.replace(new RegExp('(^| )ו?(?:תשלח|תשלחו|תשלחי|שלח|שלחו|לשלוח|תקח|תיקח|תקחו|תיקחו|קח|קחו|קחי|לקחת) את (?=' + U + ')', 'g'), '$1');
      text = text.replace(new RegExp('(^| )ו?(?:תדאג|תדאגו|תדאגי|דאג|לדאוג|תוודא|תוודאו|תוודאי|תבדוק|תבדקו) ש(?=' + U + ')', 'g'), '$1');
      text = text.replace(new RegExp('(^| )ו?(תגיד|תגידו|תגידי|תעביר|תעבירו|תעבירי|תמסור|תמסרו) ש(?=' + U + ')', 'g'), '$1$2 ל');  // "תגיד שאומגה יתקוף" = "תגיד לאומגה..."
      text = text.replace(new RegExp('^ש(?=' + U + ')'), '');  // "שאומגה יתקוף את הוואדי" (בתחילת הודעה) = אומגה מבצע
    }
    // "ומשם תתקוף" = "ואז תתקוף" ("שם" כאן הוא לא מקום)
    return text;
  }

  function understand(input, W, CH, ctx) {
    ctx = ctx || {};
    input = String(input).replace(/^\s*(לא|אל)\s*[,.!]+\s*(?=\S)/, '').replace(/(^|\s)(לא|אל)\s*[.!]+(?=\s)/g, '$1');  // "רגע, לא. תעצרו"  // "לא, תחזיק": ה"לא" הוא תשובה, לא שלילה (4.12)
    // "הייעוד של קמולוס: סיור" = "קמולוס אתם סיור" (ייעוד, 5.12): אחרת "סיור" נקרא כתצפית והשם נשאר בלי פועל
    let text = norm(input).replace(/(^| )ה?(ייעוד|יעוד) של ([^ ]+( [0-9])?) (הוא |היא |זה |יהיה )?(?=ה?(מסתער|מסתערת|מסתערים|הסתערות|סיור|סייר|סיירת|סיירים|בולם|בולמת|בולמים|בלימה|מחפה|מחפים|חיפוי)( |$))/, '$1$3 אתם ');
    text = fixText(text, W, CH);
    const ev = scan(text, W, CH);
    const asks = [];
    // act + slot (לא חובה): הפקודה החלקית ומה חסר בה, כדי שהתשובה הבאה תשלים אותה (זיכרון, 4.12)
    const ask = function (to, why, t, act, slot) { if (!asks.some(function (a) { return a.text === t && a.to === to; })) asks.push({ to: to, why: why, text: t, act: act || null, slot: slot || null }); };

    // קבוצות: יחידות שנאמרו ברצף + הפעלים שאחריהן
    const groups = [];
    let cur = null, lastWasUnit = false;
    ev.forEach(function (e) {
      // "תכסה את אלפא": השם אחרי "לחפות" הוא על מי מחפים, לא מי שמבצע
      if (e.kind === 'unit' && e.id !== 'all' && /ש/.test(e.pre || '')) { (cur = cur || (groups.push({ units: null, items: [] }), groups[groups.length - 1])).items.push({ kind: 'ref', id: e.id, at: e.at, len: e.len }); lastWasUnit = false; return; }  // "שהמרגמות מסיימות" (4.12)
      if (e.kind === 'unit' && e.id !== 'all' && /ל/.test(e.pre || '') && cur && cur.items.some(function (x) { return x.kind === 'verb' && !(A.ACTIONS[x.action] || {}).target; }) && !cur.items.some(function (x) { return x.kind === 'relay'; }) && !lastWasUnit) { cur.items.push({ kind: 'ref', id: e.id, at: e.at, len: e.len }); return; }  // "תחכה שם לקמולוס"
      if (e.kind === 'unit' && e.id !== 'all' && cur && cur.items.length && cur.items[cur.items.length - 1].kind === 'except') { (cur.exclude = cur.exclude || []).push(e.id); return; }
      if (e.kind === 'unit' && cur && cur.items.length && cur.items[cur.items.length - 1].kind === 'prep' && e.id !== 'all') { cur.items.push({ kind: 'ref', id: e.id, at: e.at, len: e.len }); lastWasUnit = false; return; }
      if (e.kind === 'unit' && cur && cur.items.length && ((A.ACTIONS[cur.items[cur.items.length - 1].action] || {}).target || cur.items[cur.items.length - 1].kind === 'tunit') && e.id !== 'all') { cur.items.push({ kind: 'tunit', id: e.id, at: e.at, len: e.len }); lastWasUnit = false; return; }
      // "סקונדו תתקדמו כולכם ל...": "כולם" אחרי הפועל = מי שמבצע, לא פנייה חדשה (Maul שיחק, 4.12)
      if (e.kind === 'unit' && e.id === 'all' && cur && !lastWasUnit && cur.items.length && cur.items[cur.items.length - 1].kind === 'verb') { cur.units = ALL.slice(); return; }
      if (e.kind === 'unit') {
        const ids = e.id === 'all' ? ALL.slice() : [e.id];
        if (cur && lastWasUnit) ids.forEach(function (i) { if (cur.units.indexOf(i) === -1) cur.units.push(i); });
        else { cur = { units: ids, items: [] }; groups.push(cur); }
        lastWasUnit = true;
        return;
      }
      if (!cur) { cur = { units: null, items: [] }; groups.push(cur); }
      cur.items.push(e);
      lastWasUnit = false;
    });
    // פועל לפני השם ("תתקוף את הכפר, אלפא"): קבוצה בלי יחידה + קבוצה עם יחידה ובלי פועל = אחת
    for (let i = 0; i < groups.length - 1; i++) {
      const a = groups[i], b = groups[i + 1];
      const hasVerb = function (g) { return g.items.some(function (x) { return x.kind === 'verb'; }); };
      if (!a.units && hasVerb(a) && b.units && !hasVerb(b)) { b.items = a.items.concat(b.items); groups.splice(i, 1); i--; }
    }
    // "חוץ מסוויס כולם לגבעה": ה"חוץ מ" לפני מי שמבצע (סבב 3)
    for (let i = 0; i < groups.length - 1; i++) { const a = groups[i], b = groups[i + 1]; if (!a.units && a.exclude && !a.items.some(function (x) { return x.kind !== 'except'; }) && b.units) { b.exclude = (b.exclude || []).concat(a.exclude); groups.splice(i, 1); i--; } }
    const requested = ev.some(function (e) { return e.kind === 'request'; });

    // פעולות
    const actions = [];
    let lastPlace = null;
    const isIf = ev.some(function (e) { return e.kind === 'if'; });
    groups.forEach(function (g) {
      let units = g.units;
      if (Array.isArray(units) && g.exclude) units = units.filter(function (u) { return g.exclude.indexOf(u) === -1; });  // "חוץ מאלפא" (4.12)
      const vague = g.items.some(function (x) { return x.kind === 'vague'; });
      if (!units) {
        if (ctx.chat === 'single' && ctx.with) units = [ctx.with];
        else if (vague) units = 'vague';
      }
      const acts = [];
      let pendingPlace = null, pendingWhen = null, pendingFrom = null, pendingVia = null, neg = false, mark = null, lastRef = null, toPlace = null, extra = null, placePrep = null, pendingAvoid = null;
      const MOVES = ['move', 'attack', 'withdraw'];
      const takesPlace = function (a) { const d = A.ACTIONS[a.action]; return d.needs.indexOf('place') !== -1 || (d.opt || []).indexOf('place') !== -1 || d.target || a.action === 'withdraw'; };
      g.items.forEach(function (x, i) {
        if (x.kind === 'neg') { neg = true; return; }
        if (x.kind === 'via') { mark = 'via'; return; }
        if (x.kind === 'notvia') { mark = 'avoid'; return; }
        if (x.kind === 'ref') { lastRef = x.id; const la = acts[acts.length - 1]; if (la && A.ACTIONS[la.action].target && !la.target) la.target = x.id; return; }
        if (x.kind === 'pron') {
          // "תגן עליו": על מי שהוזכר אחרון ואינו מי שמבצע
          const mentioned = ev.filter(function (e) { return (e.kind === 'unit' || e.kind === 'ref' || e.kind === 'tunit') && e.at < x.at && e.id !== 'all' && (!Array.isArray(units) || units.indexOf(e.id) === -1); });
          const who = lastRef || (mentioned.length ? mentioned[mentioned.length - 1].id : null);
          const la = acts[acts.length - 1];
          if (la && (la.action === 'attack' || la.action === 'fire') && !la.place && /^(אותם|בהם|עליהם)$/.test(x.raw)) { la.place = '@enemy'; return; }  // "תתקפו אותם" = האויב שמולם (המשחק ממלא)
          if (who && la && A.ACTIONS[la.action].target && !la.target) la.target = who;
          return;
        }
        if (x.kind === 'tunit') { const last = acts[acts.length - 1]; if (last && !last.target) last.target = x.id; return; }  // יותר ממטרה אחת: בינתיים הראשונה
        if (x.kind === 'verb') {
          // "תעקוף את הוואדי ותגיע לכפר" = תזוזה אחת
          const prev = acts[acts.length - 1];
          if (x.action === 'move' && prev && prev.action === 'move' && (prev.avoidNext || prev.avoidPlace) && !prev.place) { neg = false; return; }
          const a = { action: x.action, units: units, place: pendingPlace, from: pendingFrom, when: pendingWhen, raw: x.raw, neg: neg, also: x.also, cond: !!x.cond };
          pendingPlace = null; pendingWhen = null; pendingFrom = null; neg = false;
          if (x.avoid) { a.avoidNext = true; a.place = null; }
          if (pendingVia && MOVES.indexOf(a.action) !== -1) { a.via = pendingVia; pendingVia = null; }
          if (pendingAvoid && MOVES.indexOf(a.action) !== -1) { a.avoidPlace = pendingAvoid; pendingAvoid = null; }
          acts.push(a);
          return;
        }
        neg = false;
        if (x.kind === 'from') { const last = acts[acts.length - 1]; if (last && !last.from) last.from = x.id; else pendingFrom = x.id; return; }
        if (x.kind === 'there' && /מ/.test(x.pre || '')) return;  // "ותמשיך משם לוואדי": משם = מאיפה, לא לאן (סבב 3)
        if (x.kind === 'place' || x.kind === 'there') {
          const pid = x.kind === 'place' ? x.id : (acts.length && acts[acts.length - 1].place) || lastPlace;
          if (x.kind === 'place') { lastPlace = x.id; if (!toPlace && (/ל/.test(x.pre || '') || / עד $/.test(' ' + text.slice(0, x.at)))) toPlace = x.id; }  // "אלפא עד הוואדי" (סבב 3)
          if (x.kind === 'place' && g.items[i - 1] && g.items[i - 1].kind === 'prep') placePrep = { place: x.id, raw: g.items[i - 1].raw };  // "לפני הוואדי"
          if (x.kind === 'there' && !pid) { const la = acts[acts.length - 1]; ask(Array.isArray(units) ? units[0] : (ctx.with || 'group'), 'there', A.ASK.there, la ? { action: la.action, units: Array.isArray(units) ? units : null, place: null } : null, 'place'); return; }
          const last = acts[acts.length - 1];
          if (mark === 'avoid') { mark = null; const mv = acts.slice().reverse().find(function (a) { return a.action === 'move' || a.action === 'attack' || a.action === 'withdraw'; }); if (mv) mv.avoidPlace = pid; else pendingAvoid = pid; return; }
          if (mark === 'via') { mark = null; const mv = acts.slice().reverse().find(function (a) { return MOVES.indexOf(a.action) !== -1; }); if (mv) mv.via = pid; else pendingVia = pid; return; }
          if (last && last.place === '@enemy' && x.kind === 'place' && /ב/.test(x.pre || '')) { last.place = pid; return; }  // "תתקוף אותם בכפר" = הכפר (שבירה, 5.12)
          if (last && last.avoidNext) { last.avoidNext = false; last.avoidPlace = pid; return; }
          // מקום שייך לפעולה האחרונה שלוקחת מקום ("תתקדמו בזהירות לכפר": התזוזה, לא ההאטה)
          const taker = acts.slice().reverse().find(function (a) { return takesPlace(a) && !a.place; });
          if (taker && taker === acts[acts.length - 1] || (taker && !takesPlace(acts[acts.length - 1]))) taker.place = pid; else { if (pendingPlace && pendingPlace !== pid) extra = pid; else pendingPlace = pid; }
          if (last && last.place && last.place !== pid && !taker && takesPlace(last) && MOVES.indexOf(last.action) !== -1) extra = pid;  // "תתקפו את הכפר ואת הוואדי"
          return;
        }
        if (x.kind === 'when') {
          const last = acts[acts.length - 1];
          if (last && !last.when) last.when = x.raw; else pendingWhen = x.raw;
        }
      });
      // מקום או שעה שנאמרו בסוף אחרי כל הפעלים כבר הוצמדו; מה שנשאר תלוי = לפעולה האחרונה
      if (acts.length && pendingPlace) { const tk = acts.slice().reverse().find(function (a) { return takesPlace(a) && !a.place; }); if (tk) tk.place = pendingPlace; }
      // "דרך הגבעה לכפר" בלי פועל = תזוזה
      if (!acts.length && pendingVia && pendingPlace) acts.push({ action: 'move', units: units, place: pendingPlace, via: pendingVia, raw: '(דרך)' });
      else if (pendingVia) { const mv = acts.slice().reverse().find(function (a) { return MOVES.indexOf(a.action) !== -1; }); if (mv) mv.via = pendingVia; }
      if (acts.length && pendingWhen && !acts[acts.length - 1].when) acts[acts.length - 1].when = pendingWhen;
      if (pendingAvoid && !acts.length) { acts.push({ action: 'hold', units: units, place: null, raw: '(לא)' }); g.implicit = true; }  // "אלפא, לא להיכנס לכפר" לבד = להישאר
      // "תעצרו בוואדי" / "תעצרו כשאתם מגיעים לוואדי" / "לוואדי ולעצור שם" = להגיע לשם ולהחזיק, לא לעצור עכשיו (סבב 3, 5.12).
      // רק "לעצור" (לא "תפסיקו" / "חדל"), ובלי מושא ("תעצרו את ההתקפה על הכפר" = ביטול). "לעצור לפני / ליד X" = שואלים
      acts.forEach(function (a) {
        if (a.action !== 'cancel' || !/^ו?ש?(ת?עצור|ת?עצרו|ת?עצרי|לעצור)$/.test(a.raw || '')) return;
        const at = text.indexOf(a.raw);
        if (at !== -1 && /^ את /.test(text.slice(at + a.raw.length))) return;
        if (acts.some(function (b) { return b !== a && MOVES.indexOf(b.action) !== -1 && b.place; })) return;  // יש תזוזה עם מקום: המיזוג למטה מטפל
        const pl = a.place || pendingPlace;
        if (!pl || pl === 'bayit') return;
        const ia = input.indexOf(a.raw);
        if (!a.place && (ia === -1 || /[.!?;]/.test(input.slice(ia + a.raw.length).replace(/[.!?;\s]+$/, '')))) return;  // "תעצרו. אחר כך לוואדי" = לעצור עכשיו
        if (placePrep && placePrep.place === pl) { ask(Array.isArray(units) ? units[0] : (ctx.with || 'group'), 'stopNear', 'לעצור עכשיו, או להתקדם ולעצור ' + placePrep.raw + ' ' + W.places[pl].name + '?'); a.dropped = true; return; }
        a.action = 'hold'; a.place = pl; a.moveHold = true; if (pl === pendingPlace) pendingPlace = null;
      });
      for (let i = acts.length - 1; i >= 0; i--) if (acts[i].dropped) acts.splice(i, 1);
      // "אלפא לכפר" בלי פועל = תזוזה (4.12)
      if (!acts.length && Array.isArray(g.units) && Array.isArray(units) && units.length && toPlace && !/\?/.test(input) && !g.items.some(function (x) { return x.kind === 'verb'; })) { acts.push({ action: 'move', units: units, place: toPlace, raw: '(ל)' }); g.implicit = true; }
      // "כשתגיעו לגבעה תעצרו" = תזוזה לגבעה ושם להחזיק; "כשתגיעו לגבעה תתקפו את הכפר" = התקפה דרך הגבעה (4.12)
      for (let i = 0; i < acts.length - 1; i++) {
        const c = acts[i];
        let j = i + 1; while (j < acts.length - 1 && (acts[j].action === 'faster' || acts[j].action === 'slower')) j++;  // "תתקדמו לאט לוואדי ותעצרו"
        const nx = acts[j];
        // "תתקדמו 2 קמ עד לוואדי סלע ותעצרו" (בלי "כש"): גם זו תזוזה ושם לעצור, לא ביטול של התזוזה (Maul שיחק, 5.12).
        // רק כשהעצירה באותו משפט ("ותעצרו" / "ושם תעצרו"); "תתקדמו לוואדי. רגע, תעצרו!" = ביטול
        const sameSent = function () { const a = input.indexOf(c.raw), b = a === -1 ? -1 : input.indexOf(nx.raw, a + c.raw.length); return b !== -1 && !/[.!?;\n]|רגע|לא,|בעצם|עזבו|תשכחו/.test(input.slice(a + c.raw.length, b)); };
        if (!c.cond && c.action === 'move' && c.place && (nx.action === 'cancel' || (nx.action === 'hold' && !nx.place)) && sameSent()) { acts.splice(j, 1); acts.splice(i, 1, { action: 'hold', units: c.units, place: c.place, raw: c.raw, moveHold: true, when: c.when || nx.when }); continue; }
        if (!c.cond || c.action !== 'move' || !c.place) continue;
        if (nx.action === 'cancel' || (nx.action === 'hold' && !nx.place)) { acts.splice(j, 1); acts.splice(i, 1, { action: 'hold', units: c.units, place: c.place, raw: c.raw }); i--; }
        else if (MOVES.indexOf(nx.action) !== -1 && nx.place) { nx.via = nx.via || c.place; acts.splice(i, 1); i--; }
      }
      // "תפסיקו לתקוף את הכפר" / "תעצרו להתקדם": הפועל שאחרי "להפסיק / לעצור" מבוטל, לא מבוצע (סבב 3, 5.12)
      for (let i = acts.length - 2; i >= 0; i--) { const c = acts[i], nx = acts[i + 1]; if (c.action === 'cancel' && /^ו?(ת?פסיק|ת?עצור|ת?עצר|להפסיק|לעצור|הפסיק|תפסיק)/.test(c.raw || '') && /^ל/.test(nx.raw || '') && nx.action !== 'cancel' && nx.action !== 'report' && text.indexOf(c.raw + ' ' + nx.raw) !== -1) acts.splice(i + 1, 1); }
      const SEQ = /(^| )(ו?אחר כך|ו?אחרי זה|ו?אחרי כן|ו?אז|ו?משם|ו?ממנה|ו?ממנו|ו?בהמשך)(?= |$)/;
      // "קמולוס תזוזי לצומת ואז תמשיכי לכפר" / "ותמשיך משם לוואדי": תזוזה אחת לכפר דרך הצומת (סבב 3, 5.12)
      for (let i = 0; i < acts.length - 1; i++) {
        const c = acts[i], nx = acts[i + 1];
        if (c.action !== 'move' || !c.place || c.via || MOVES.indexOf(nx.action) === -1 || !nx.place || nx.place === c.place || nx.via) continue;
        const a = text.indexOf(c.raw), b = a === -1 ? -1 : text.indexOf(nx.raw, a + c.raw.length);
        if (b === -1 || !(SEQ.test(text.slice(a, b + nx.raw.length)) || /^ו?ת?משיכ|^ו?ת?משיך|^ו?להמשיך/.test(nx.raw))) continue;
        nx.via = c.place; if (!nx.units) nx.units = c.units; acts.splice(i, 1); i--;
      }
      // "קמולוס תזוזי לצומת, ואחרי זה לכפר" / "אלפא קודם לגבעה ואחר כך לוואדי": מקום שני אחרי מילת רצף = היעד, הראשון = דרך
      if (extra && SEQ.test(text)) { const mv = acts.filter(function (a) { return a.action === 'move' && a.place && !a.via; }); if (mv.length === 1 && mv[0].place !== extra) { mv[0].via = mv[0].place; mv[0].place = extra; extra = null; } }
      // "תתקדמו לוואדי ותישארו שם" בקבוצה: מי שזז הוא מי שנשאר (לא גם המרגמות, סבב 3)
      acts.forEach(function (a, k) { if (a.action === 'hold' && !Array.isArray(a.units) && acts.slice(0, k).some(function (b) { return MOVES.indexOf(b.action) !== -1; })) a.moveHold = true; });
      g.items.forEach(function (x, i) { if (x.kind === 'condw') { const v = g.items.slice(0, i).reverse().find(function (y) { return y.kind === 'verb'; }); const a = v && acts.find(function (b) { return b.raw === v.raw && b.action === 'report'; }); if (a) a.cond = true; } });
      acts.forEach(function (a) { if (a.cond && a.action === 'report') { a.action = 'ack'; a.cond = false; } });  // "תעדכנו כשאתם מגיעים" = סגור (דיווח בהגעה כבר אוטומטי)
      if (extra && acts.length) ask(Array.isArray(units) ? units[0] : (ctx.with || 'group'), 'extraPlace', A.ASK.verb);  // מקום נוסף שלא ברור מה עושים בו: לא מפילים בשקט
      Array.prototype.push.apply(actions, acts);
    });

    // בדיקות: כל מה שלא ברור = שאלה, לא ניחוש
    const toOf = function (units) { return Array.isArray(units) ? units[0] : (ctx.with || 'group'); };
    const out = [];
    // "גם אתם תתקפו": "גם" + פקודה בלי מקום = המקום מהפקודה הקודמת (המשחק ממלא, '@last'. 4.12)
    if (actions.length > 1 && actions.some(function (a) { return a.action === 'same' && !a.target; })) {
      for (let i = actions.length - 1; i >= 0; i--) if (actions[i].action === 'same' && !actions[i].target) actions.splice(i, 1);
      actions.forEach(function (a) { const d = A.ACTIONS[a.action]; if (d.needs.indexOf('place') !== -1 && !a.place) a.place = '@last'; });
    }
    // "קמולוס תעזרי לאומגה לחפות": "לעזור ל..." כבר אומר מה לעשות; הפועל השני בלי יעד מיותר (4.12)
    // "תצאו לכבוש את הכפר" / "קדימה לתקוף": תזוזה בלי מקום ואחריה פקודה עם מקום = רק הפקודה (5.12)
    for (let i = actions.length - 2; i >= 0; i--) { const m = actions[i], n = actions[i + 1]; if (m.action === 'move' && !m.place && !m.via && !m.avoidPlace && ['attack', 'cover', 'observe', 'fire'].indexOf(n.action) !== -1) { if (!n.units) n.units = m.units; actions.splice(i, 1); } }
    for (let i = actions.length - 1; i > 0; i--) { const n = actions[i], m = actions[i - 1]; if (n.action === 'move' && !n.place && !n.via && !n.avoidPlace && ['attack', 'cover', 'observe', 'fire'].indexOf(m.action) !== -1) actions.splice(i, 1); }  // "לכבוש את הכפר. צאו"
    const helper = actions.find(function (a) { return a.action === 'same' && a.target; });
    if (helper) for (let i = actions.length - 1; i >= 0; i--) { const b = actions[i]; if (b !== helper && b.units === helper.units && !b.place && !b.target && b.action !== 'same') actions.splice(i, 1); }
    actions.forEach(function (a) {
      let def = A.ACTIONS[a.action];
      if (a.also && a.also.length) return ask(toOf(a.units), 'twoMeanings', A.ASK.verb);
      // "אל תזוזו" / "לא לתקוף" = להישאר במקום; "אל תירו" = לעצור אש. אחרת שואלים (4.12)
      // "אלפא תתקדם עד הוואדי, לא להיכנס לכפר": שלילה עם מקום אחר כשיש תזוזה = לעקוף, לא לעצור (סבב 3, 5.12)
      if (a.neg && a.place && ['move', 'attack'].indexOf(a.action) !== -1) { const mv = actions.find(function (b) { return b !== a && !b.neg && b.action === 'move' && b.place && b.place !== a.place; }); if (mv) { if (!mv.avoidPlace) mv.avoidPlace = a.place; a.dropped = true; return; } }
      if (a.neg && ['move', 'attack', 'withdraw', 'faster'].indexOf(a.action) !== -1) { a.action = 'hold'; a.place = null; a.neg = false; }
      else if (a.neg && a.action === 'fire') { a.action = 'cancel'; a.place = null; a.neg = false; }
      if (def !== A.ACTIONS[a.action]) { def = A.ACTIONS[a.action]; a.fromNeg = true; }
      if (a.neg) return ask(toOf(a.units), 'negation', A.ASK.negation);
      // "פרטר, מבקש פינוי" = הזמנת פינוי מהגדוד, לא פינוי ברגל של המג"ד (6.12)
      if (a.action === 'medevac' && Array.isArray(a.units) && a.units.indexOf('bn') !== -1) { a.action = 'evac'; def = A.ACTIONS.evac; }
      // בקשה מהמג"ד: הפעולה שבפנים שייכת לכוח שלך
      const toBn = Array.isArray(a.units) && a.units.indexOf('bn') !== -1;
      if (requested && toBn) {
        a.request = true;
        const others = a.units.filter(function (u) { return u !== 'bn'; });
        a.units = others.length ? others : ['player'];
      }
      // "סקונדו, קח את הפלוגה ותזוז": הסגן / המג"ד / קיין בלי כוח הם מי שפונים אליו, הכוחות מבצעים (4.12)
      if (Array.isArray(a.units) && !def.question && ['praise', 'scold', 'report'].indexOf(a.action) === -1) {
        const force = a.units.filter(function (x) { return ALL.indexOf(x) !== -1; });
        if (force.length && force.length < a.units.length) a.units = force;
      }
      if (a.action === 'withdraw' && a.place === 'bayit' && / אחורה( |$)/.test(' ' + text) && /\d+ ?(מטר|מ'|קמ|קילומטר|ק"מ)/.test(text)) return ask(toOf(a.units), 'distance', A.ACTIONS.withdraw.ask.place);  // "תחזור אחורה 500 מטר" ≠ עד הבסיס (סבב 3)
      const part = { action: a.action, units: Array.isArray(a.units) ? a.units : null, place: a.place || null, when: a.when || null };
      if (a.units === 'vague') return ask('group', 'vagueUnit', A.ASK.ambiguousUnit, part, 'unit');
      // "תנו לי דיווח מצב" בקבוצה בלי שם = כולם מדווחים (בטוח: דיווח לא מזיז כוחות. 4.12)
      if (a.action === 'report' && a.target) { a.units = [a.target]; a.target = null; }  // "איפה קמולוס?"
      if (!a.units && a.action === 'report' && ctx.chat !== 'single') a.units = ALL.slice();
      if (!a.units && a.action === 'evac') a.units = ctx.chat === 'single' && ctx.with ? [ctx.with] : ['bn'];  // "צריך מסוק" בקבוצה = לגדוד; המשחק בוחר את מי לפנות
      if (!a.units && a.action === 'supply') a.units = ctx.chat === 'single' && ctx.with ? [ctx.with] : ['deputy'];  // "צריך תחמושת לאלפא" בקבוצה = הסגן מארגן (6.12)
      if (!a.units && a.action === 'thanks') a.units = ctx.chat === 'single' && ctx.with ? [ctx.with] : ['deputy'];
      // "דיווח כל 10 דקות" (4.12)
      if (a.action === 'report' && /(תפסיקו?|תפסיקי|מספיק|די|בלי) (לדווח|עם הדיווחים|דיווחים)/.test(text)) a.every = -1;  // "תפסיקו לדווח" (4.12)
      else if (a.action === 'report') { const m = text.match(/כל (\d+) (דקות|דקה)/), h = text.match(/כל (רבע שעה|חצי שעה|שעה)/); if (m) a.every = +m[1]; else if (h) a.every = { 'רבע שעה': 15, 'חצי שעה': 30, 'שעה': 60 }[h[1]]; }
      // שאלה בקבוצה בלי שם: עונה מי שזה התחום שלו (Maul, 4.12)
      if (!a.units && def.group && ctx.chat !== 'single') a.units = def.group.slice();
      if (!a.units && (a.action === 'praise' || a.action === 'scold') && ctx.chat !== 'single') a.units = ALL.slice();
      if (!a.units && !a.moveHold && (a.fromNeg || a.action === 'cancel' || a.action === 'hold') && ctx.chat !== 'single') a.units = ALL.slice();  // "תעצרו" / "תחזיקו" בקבוצה = כולם (בטוח)
      if (!a.units && a.action === 'ack' && ctx.chat !== 'single') a.units = ALL.slice();  // "אל תזוזו" בקבוצה = כולם נשארים  // "אני גאה בכם" בקבוצה = כולם
      // "אומגה תחפה מהגבעה" כשבאותה הודעה תוקפים את הכפר = חיפוי על הכפר
      if (a.action === 'cover' && !a.place && !a.target) { const at = actions.find(function (b) { return b.action === 'attack' && b.place && b.place !== '@enemy'; }); if (at) a.place = at.place; }
      // "סקונדו, שיתקפו" / "סקונדו, תוביל את כולם להתקפה": הסגן לבד עם פקודת כוח = הוא מעביר לכולם (5.12)
      if (Array.isArray(a.units) && a.units.length === 1 && a.units[0] === 'deputy' && FORCE_PL.concat(['fire']).indexOf(a.action) !== -1) a.units = a.action === 'attack' ? ALL.slice() : a.action === 'fire' ? ['p4'] : ALL.filter(function (x) { return x !== 'p4'; });
      // "לכו לכפר ותתקפו": פועל שני בלי שם ובלי מקום = אותם כוחות ואותו מקום כמו הפועל הקודם באותה הודעה (5.12)
      const prevA = actions[actions.indexOf(a) - 1];
      if (prevA && FORCE_PL.concat(['fire']).indexOf(a.action) !== -1 && FORCE_PL.indexOf(prevA.action) !== -1) { if (!a.units && Array.isArray(prevA.units)) a.units = prevA.units; if (!a.place && prevA.place && def.needs.indexOf('place') !== -1) a.place = prevA.place; part.units = a.units; part.place = a.place || null; }
      // "תוריד להם על הראש" בקבוצה בלי שם = המרגמות (רק הן יורות. 5.12)
      if (!a.units && a.action === 'fire' && ctx.chat !== 'single') { a.units = ['p4']; part.units = a.units; }
      // פועל ברבים או בשם פועל בקבוצה בלי שם ("תתקפו", "לכבוש את הכפר") = כולם. תזוזה = רק החי"ר (5.12)
      if (!a.units && ctx.chat !== 'single' && FORCE_PL.indexOf(a.action) !== -1 && /^(ו|ש)?(ת[א-ת]+ו|[א-ת]+ו|ל[א-ת]{2,})$/.test(a.raw || '') && !/^(תגידו|תעבירו|תמסרו)$/.test(a.raw)) { a.units = a.action === 'attack' || a.action === 'fire' ? ALL.slice() : ALL.filter(function (x) { return x !== 'p4'; }); part.units = a.units; }
      // "תתקפו" / "תתקפו את האויב" בלי מקום = האויב שמולם (המשחק ממלא; אין מגע = "על מי?". 5.12)
      if ((a.action === 'attack' || a.action === 'fire') && !a.place && !a.from && a.units && ev.filter(function (e) { return e.kind === 'place'; }).length === 0) a.place = '@enemy';
      if (!a.units) return ask('group', 'noUnit', A.ASK.unit, part, 'unit');
      if (def.onlyUnits && !a.request && a.units.some(function (u) { return def.onlyUnits.indexOf(u) === -1; }))
        return ask(toOf(a.units), 'wrongUnit', def.ask.unit || A.ASK.unit, Object.assign({}, part, { units: null }), 'unit');
      if (a.action === 'fire' && !a.place && /(להם|עליהם)/.test(a.raw || '')) a.place = '@enemy';  // "תוריד להם על הראש"
      if (def.question && !a.place && a.from) a.place = a.from;  // "כמה רחוק אתם מהגבעה?"
      // "תעיפו אותם מהכפר": בהתקפה, ה"מ" הוא היעד
      if ((a.action === 'attack' || a.action === 'fire') && !a.place && a.from) a.place = a.from;  // "אש... מואדי סלע" (5.12)
      if (def.target && !def.targetOptional && !a.place && !a.target) return ask(toOf(a.units), 'noPlace', def.ask.place, part, 'place');
      // "אש על הכפר. אלפא, אחרי האש תתקוף" = תתקוף את הכפר (מקום אחד בכל ההודעה. 4.12)
      if (!a.place && ['attack', 'fire', 'observe'].indexOf(a.action) !== -1) { const pl = ev.filter(function (e) { return e.kind === 'place'; }).map(function (e) { return e.id; }).filter(function (v, i, arr) { return arr.indexOf(v) === i; }); if (pl.length === 1) a.place = pl[0]; }
      if (a.request && !a.place && def.needs.indexOf('place') !== -1) a.place = null; else
      if (def.needs.indexOf('place') !== -1 && !a.place) return ask(toOf(a.units), 'noPlace', def.ask.place || A.ASK.verb, part, 'place');
      // "אם ..." = תנאי שהקוד לא בודק: הדמות מוודאת "לבצע כבר עכשיו?" (4.12)
      if (isIf && ['report', 'praise', 'scold', 'ack', 'medevac'].indexOf(a.action) === -1 && !def.question) return ask(toOf(a.units), 'condition', 'לבצע כבר עכשיו?', Object.assign({}, part, { place: a.place || null, via: a.via || null }), 'confirm');
      if (a.action === 'tag') a.tag = A.tagOf(text);  // ייעוד (5.12): איזה תג; חסר = הדמות שואלת
      out.push({ action: a.action, units: a.units, place: a.place || null, when: a.when || null, request: !!a.request, raw: a.raw, via: a.via || null, avoid: a.avoidPlace || null, target: a.target || null, every: a.every || null, tag: a.tag || null, mode: a.action === 'evac' ? (/מסוק|מוסק|מוטס|באוויר/.test(text) ? 'heli' : /רכב|אמבולנס|נט"ן|נטן|ברכב/.test(text) ? 'car' : null) : a.action === 'supply' && /(^| )(ברגל|לסחוב|בעצמכם|תסחבו)(?= |$)|(תשלחו?|תשלחי|לשלוח|שלחו) (אנשים|לוחמים|חוליה|צוות|נושאים|חבר'ה)/.test(text) ? 'carry' : null });
    });
    // "אלפא אומגה וסוויס תתקדמו לואדי. אלפא צא לסיור שם": מי שקיבל אחר כך פקודה משלו לאותו מקום יוצא מהתזוזה הכללית (פקודה אחת, אישור אחד. 5.12)
    for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) {
      const a = out[i], b = out[j];
      if (a.action === 'move' && Array.isArray(a.units) && Array.isArray(b.units) && b.action !== 'move' && b.place && b.place === a.place && a.units.length > b.units.length && ['attack', 'observe', 'cover', 'hold'].indexOf(b.action) !== -1)
        a.units = a.units.filter(function (x) { return b.units.indexOf(x) === -1; });
    }
    for (let i = out.length - 1; i >= 0; i--) if (Array.isArray(out[i].units) && !out[i].units.length) out.splice(i, 1);
    if (out.some(function (a) { return a.action === 'evac'; })) for (let i = out.length - 1; i >= 0; i--) if (out[i].action === 'medevac') out.splice(i, 1);  // "צריך פינוי מוסק" = הזמנת פינוי, לא פינוי ברגל (6.12)
    // שעה בתחילת ההודעה, לפני השם ("בעוד 20 דקות אלפא תתקוף", "ב-0730 קמולוס לגבעה") נפלה (5.12): שעה אחת בהודעה = לכל הפקודות שבלי שעה
    const whens = ev.filter(function (e) { return e.kind === 'when'; });
    if (whens.length === 1) out.forEach(function (a) { if (!a.when) a.when = whens[0].raw; });
    // "תתקדמו עד ואדי סלע ותעצרו" / "ותחזיק" / "ותתמקמו" = לזוז לשם ולעצור שם, לא לעצור עכשיו (Maul, 5.12: "הם פשוט רשמו שהם עצרו")
    for (let i = 1; i < out.length; i++) {
      const c = out[i], m = out[i - 1];
      const ia = input.indexOf(m.raw), ib = ia === -1 ? -1 : input.indexOf(c.raw, ia + (m.raw || '').length);
      if (ib !== -1 && /[.!?;\n]|רגע|לא,|בעצם|עזבו|תשכחו/.test(input.slice(ia + m.raw.length, ib))) continue;  // "תתקדמו לוואדי. רגע, תעצרו" = ביטול
      if (['cancel', 'hold'].indexOf(c.action) === -1 || c.when || ['move', 'attack', 'withdraw'].indexOf(m.action) === -1 || !m.place || m.place.charAt(0) === '@' || !m.units || !m.units.length) continue;
      if (c.place && c.place !== m.place) continue;
      if (!c.units || !m.units.every(function (x) { return c.units.indexOf(x) !== -1; })) continue;
      if (m.action === 'attack') { out.splice(i, 1); i--; continue; }  // "תכבוש ותחזיק" = אחרי הכיבוש נשארים שם ממילא
      c.action = 'hold'; c.place = m.place; c.units = m.units.slice(); c.when = m.when; c.after = true;
    }
    // "תתקדמו קילומטר לכיוון הכפר": מרחק לכיוון מקום = נקודה באמצע. אין כזו במפה, אז שואלים (לא שולחים עד הכפר)
    if (/(\d+ ?(מטר|מ'|קמ|ק"מ|קילומטר|קילומטרים)|(^| )(קילומטר|חצי קילומטר|קילומטר וחצי))(?= )/.test(text) && /(^| )(לכיוון|בכיוון|לעבר)(?= )/.test(text) && !/(^| )עד(?= )/.test(text))
      out.filter(function (a) { return a.action === 'move' || a.action === 'withdraw' || (a.action === 'hold' && a.place); }).forEach(function (a) { ask(a.units && a.units.length === 1 ? a.units[0] : 'group', 'distance', 'עד איפה בדיוק? תן לי נקודה במפה או נ"צ.'); });
    // יחידה שפנו אליה בלי פועל שהבנו, כשבאותה הודעה יש פקודות אחרות ("אלפא תעלה לגבעה, קמולוס תכסה אותו"): לא מפילים בשקט
    groups.forEach(function (g) {
      if (g.units && !g.implicit && !g.items.some(function (x) { return x.kind === 'verb' || x.kind === 'relay'; }) && actions.length) ask(g.units[0], 'noVerb', A.ASK.verb);
    });
    // מילה שנראית כמו פקודה ("תעקבי", "שתכסה") ולא מוכרת: שואלים, לא אומרים "לא פקודה"
    // מילה שחלק ממנה כבר הובן ("ותתחיל" בתוך "תתחיל תנועה") = בשימוש
    const used = function (at, len) { return ev.some(function (e) { return at < e.at + e.len && e.at < at + (len || 1); }); };
    let p2 = 0;
    const odd = text.split(' ').filter(function (tok) {
      const at = text.indexOf(tok, p2); p2 = at + tok.length;
      // "שתוקף" = משפט זיקה, לא פקודה (4.12)
      return !used(at, tok.length) && /^ו?ת[א-ת]{2,}$/.test(tok) && !NOT_ORDER.test(tok.replace(/^[וש]/, ''));
    });
    if (odd.length && !isIf) ask(toOf(groups.length && groups[groups.length - 1].units ? groups[groups.length - 1].units : null), 'unknownVerb', A.ASK.verb);
    // בקשה מהמג"ד בלי פעולה שהבנו: לא מנחשים
    if (requested && !actions.length && groups.some(function (g) { return g.units && g.units.indexOf('bn') !== -1; })) ask('bn', 'request', A.ASK.verb);
    // שאלה (יש "?") לא מזיזה כוח: "למה אתם כל כך לאט?", "יש לכם תצפית על הכפר?" = מה אתם עושים (4.12)
    if (/\?/.test(input)) {
      const FORCE = ['move', 'attack', 'hold', 'withdraw', 'fire', 'rest', 'cancel', 'faster', 'slower', 'cover', 'observe', 'medevac', 'firstaid', 'same'];
      for (let i = 0; i < out.length; i++) if (FORCE.indexOf(out[i].action) !== -1) out[i] = { action: out[i].action === 'medevac' ? 'report' : 'askMission', units: out[i].units, place: null, when: null, request: false, raw: out[i].raw, asked: out[i].action };
      // "כמה זמן לוקח להגיע לכפר?": כבר יש שאלה בהודעה. הפועל שהפך ל"מה המשימה" נופל, והמקום שלו עובר לשאלה (שבירה, 5.12)
      for (let i = 0; i < out.length; i++) if (out[i].action === 'supply' && /^ו?(צריך|צריכים|צריכה|חסר|חסרה|חסרים|נגמר|נגמרה|נגמרו) /.test((out[i].raw || '').trim())) out[i] = { action: 'askAmmo', units: out[i].target ? [out[i].target] : out[i].units, place: null, when: null, request: false, raw: out[i].raw };  // "צריכים תחמושת?" = שאלה (6.12)
      const realQ = out.find(function (o) { return A.ACTIONS[o.action].question && !o.asked; });
      if (realQ) for (let i = out.length - 1; i >= 0; i--) if (out[i].asked) { if (!realQ.place && out[i].asked !== 'medevac') { const orig = actions.find(function (a) { return a.raw === out[i].raw; }); if (orig && orig.place) realQ.place = orig.place; } out.splice(i, 1); }
      // שאלה עם פועל של תנועה בלי שם ("כמה זמן עד שתגיעו?" בקבוצה): השאלה עצמה כבר נענית, בלי "למי זה?"
      if (out.some(function (o) { return A.ACTIONS[o.action].question; })) for (let i = asks.length - 1; i >= 0; i--) if (asks[i].act && FORCE.indexOf(asks[i].act.action) !== -1 && (asks[i].why === 'noUnit' || asks[i].why === 'noPlace')) asks.splice(i, 1);
      for (let i = asks.length - 1; i >= 0; i--) if (asks[i].act && FORCE.indexOf(asks[i].act.action) !== -1 && asks[i].why === 'noPlace') { const q = asks.splice(i, 1)[0]; if (q.act.units && !out.some(function (o) { return A.ACTIONS[o.action].question && o.units.join() === q.act.units.join(); })) out.push({ action: 'askMission', units: q.act.units, place: null, when: null, request: false, raw: '(?)' }); }  // "כמה זמן עד שתגיעו?" (4.12)
    }
    // אותה פעולה פעמיים ("כל הכבוד, עבודה טובה") = פעם אחת
    const sig = function (a) { return [a.action, a.units.join(','), a.place, a.request].join('|'); };
    for (let i = out.length - 1; i > 0; i--) if (sig(out[i]) === sig(out[i - 1])) { if (!out[i - 1].when) out[i - 1].when = out[i].when; out.splice(i, 1); }
    // קריאה בשם בלבד ("קיין?", "אלפא"): פנייה. הדמות עונה ומחכה (Maul, 4.12)
    const onlyNames = !out.length && !asks.length && ev.length && ev.every(function (e) { return e.kind === 'unit'; }) &&
      text.replace(/\?/g, '').split(' ').every(function (tok, i, arr) { let at = 0; for (let j = 0; j < i; j++) at += arr[j].length + 1; return ev.some(function (e) { return at >= e.at && at < e.at + e.len; }); });
    if (onlyNames) {
      const ids = [];
      ev.forEach(function (e) { (e.id === 'all' ? ALL : [e.id]).forEach(function (i) { if (ids.indexOf(i) === -1) ids.push(i); }); });
      return { status: 'call', calls: ids, actions: [], partial: [], asks: [], text: text, found: { units: ids, places: [], there: false }, source: 'code' };
    }
    const status = asks.length ? 'ask' : out.length ? 'ok' : 'none';
    return {
      status: status, actions: status === 'ok' ? out : [], partial: out, asks: asks, text: text,
      found: {
        units: ev.filter(function (e) { return e.kind === 'unit'; }).map(function (e) { return e.id; }),
        places: ev.filter(function (e) { return e.kind === 'place' || e.kind === 'from'; }).map(function (e) { return e.id; }),
        there: ev.some(function (e) { return e.kind === 'there'; })
      },
      source: 'code'
    };
  }

  // ===== AI: רק כשהקוד לא בטוח. הקוד בודק כל מה שה-AI אמר. =====
  function prompt(W, CH, ctx) {
    const units = Object.keys(unitAliases(W, CH)).map(function (id) { return id + ' = ' + unitAliases(W, CH)[id].join(' / '); }).join('\n');
    const places = Object.keys(W.places).map(function (id) { const p = W.places[id]; return id + ' = ' + [p.name, p.code].concat(p.alt, EXTRA_PLACE[id] || []).join(' / '); }).join('\n');
    const acts = Object.keys(A.ACTIONS).map(function (k) { return k + ' = ' + A.ACTIONS[k].name + ' (חובה: ' + A.ACTIONS[k].needs.join(', ') + ')'; }).join('\n');
    return 'אתה מתרגם הודעת צ\'אט של מפקד פלוגה לפעולות מרשימה סגורה. אסור להמציא.\n' +
      'פעולות:\n' + acts + '\n\nיחידות (id = שמות):\n' + units + '\n\nמקומות (id = שמות):\n' + places + '\n\n' +
      'הצ\'אט: ' + (ctx.chat === 'single' && ctx.with ? 'אישי עם ' + ctx.with + ' (אם לא נאמר שם, הפקודה אליו)' : 'קבוצתי') + '.\n' +
      'החזר רק JSON, בלי טקסט נוסף: {"actions":[{"action":"...","units":["..."],"place":"... או null","when":"מילים מההודעה או null"}],"unsure":"סיבה או null"}\n' +
      'אם ההודעה לא פקודה: {"actions":[],"unsure":null}. אם לא בטוח במשהו: כתוב ב-unsure מה, ואל תנחש.';
  }

  async function withAI(input, W, CH, ctx, llm) {
    const code = understand(input, W, CH, ctx);
    if (code.status === 'ok') return code;
    let r;
    try { r = await llm(prompt(W, CH, ctx || {}), input); } catch (e) { r = { error: String(e) }; }
    const base = Object.assign({}, code, { ai: { raw: r && (r.text || r.error), model: r && r.model, ms: r && r.ms } });
    if (!r || r.error || !r.text) return Object.assign(base, { aiVerdict: 'AI לא זמין, נשאר מה שהקוד הבין' });
    let j;
    try { j = JSON.parse(r.text.replace(/^[\s\S]*?(\{[\s\S]*\})[\s\S]*$/, '$1')); } catch (e) { return Object.assign(base, { aiVerdict: 'AI החזיר משהו שהוא לא JSON' }); }
    if (j.unsure) return Object.assign(base, { aiVerdict: 'AI לא בטוח: ' + j.unsure });
    if (!j.actions || !j.actions.length) return Object.assign(base, { aiVerdict: 'AI: זו לא פקודה' });
    // בדיקה: מה שה-AI אמר חייב להיות בטקסט
    const mentioned = new Set(code.found.units);
    if (mentioned.has('all')) ALL.forEach(function (u) { mentioned.add(u); });
    if (ctx && ctx.chat === 'single' && ctx.with) mentioned.add(ctx.with);
    const places = new Set(code.found.places);
    const bad = [];
    const acts = j.actions.map(function (a) {
      const def = A.ACTIONS[a.action];
      if (!def) { bad.push('פעולה שלא ברשימה: ' + a.action); return null; }
      const units = (a.units || []).filter(Boolean);
      units.forEach(function (u) { if (!mentioned.has(u)) bad.push('יחידה שלא נאמרה: ' + u); });
      if (!units.length) bad.push('אין יחידה');
      if (a.place && !places.has(a.place)) bad.push('מקום שלא נאמר: ' + a.place);
      if (def.needs.indexOf('place') !== -1 && !a.place) bad.push('חסר מקום ל-' + a.action);
      if (def.target && !a.place) bad.push('חיפוי בלי מקום (AI לא נותן "על מי")');
      if (def.onlyUnits && units.some(function (u) { return def.onlyUnits.indexOf(u) === -1; })) bad.push(a.action + ' רק ל-' + def.onlyUnits.join(','));
      if (a.when && code.text.indexOf(norm(a.when)) === -1) bad.push('שעה שלא נאמרה: ' + a.when);
      return { action: a.action, units: units, place: a.place || null, when: a.when || null, request: false, raw: '(AI)' };
    });
    // ביטול יחד עם פקודה אחרת לאותה יחידה ("תשבי על הצומת ואל תזוזי" ≠ ביטול): סותר, שואלים
    acts.forEach(function (x) {
      if (x && x.action === 'cancel' && acts.some(function (y) { return y && y !== x && y.action !== 'cancel' && y.units.some(function (u) { return x.units.indexOf(u) !== -1; }); }))
        bad.push('ביטול ופקודה לאותה יחידה');
    });
    // שאלה (יש "?") לא הופכת לפקודה: "איך העייפות אצלכם?" ≠ מנוחה (Maul שיחק, 4.12)
    if (/\?/.test(input)) acts.forEach(function (x) {
      if (x && !(A.ACTIONS[x.action] || {}).question && x.action !== 'report') bad.push('שאלה הפכה לפקודה: ' + x.action);
    });
    if (bad.length) return Object.assign(base, { aiVerdict: 'הקוד פסל את ה-AI: ' + bad.join('; ') });
    return Object.assign(base, { status: 'ok', actions: acts, asks: [], source: 'ai', aiVerdict: 'AI הבין, והקוד אישר' });
  }

  root.Mevin = { understand: understand, withAI: withAI, norm: norm, unitAliases: unitAliases, prompt: prompt };
})(typeof window !== 'undefined' ? window : globalThis);
