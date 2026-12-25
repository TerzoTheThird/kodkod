/*
 * קודקוד: מנוע. בודק תשדורות (נדב"ר) ומריץ תרחיש.
 * בלי תלויות ובלי בנייה. רץ בדפדפן (window.KodKod) וב-Node (require).
 *
 * שני שלבים לכל תשובה של השחקן:
 *   1. נוהל (parseMessage): "כאן" + הכינוי שלך, סיום ב"עבור", אין "עבור" ו"סוף" יחד.
 *      זהה בכל תרחיש. מילים לא מוכרות לא פוסלות, רק נרשמות (לפאנל המפתח).
 *   2. התאמה (matchOption): לכל רגע בתרחיש יש אפשרויות. כל אפשרות מגדירה
 *      מילים נדרשות (כולן, בכל סדר), מילים אסורות, ולפעמים זמן (ש׳ מינוס חמש).
 * המנוע לא יודע כלום על קרב מסוים. כל התוכן בקובץ התרחיש.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.KodKod = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const has = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };

  /* ---------- נרמול ופיצול ---------- */

  // ניקוד וטעמים (בלי מקף עברי 05BE, הוא הופך לרווח)
  const NIQQUD = /[֑-ׇֽֿׁׂׅׄ]/g;

  function normalize(text) {
    return String(text)
      .normalize('NFC')
      .replace(/[⁦-⁩‎‏‪-‮]/g, '') // תווי כיווניות
      .replace(/־/g, ' ')
      .replace(NIQQUD, '')
      .replace(/[״“”„‟]/g, '"') // ״ “ ” „ ‟
      .replace(/[׳‘’‚‛ʼ]/g, "'") // ׳ ‘ ’ ‚ ‛ ʼ
      .replace(/[,.;:!?()\[\]–—…\-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function tokenize(text) {
    return normalize(text)
      .split(' ')
      .map(function (t) { return t.replace(/^"+|"+$/g, '').toLowerCase(); })
      .filter(Boolean);
  }

  /* ---------- מילון ---------- */

  // מילות תהליך. כל ערך הוא צורה מפורשת (בלי הטיה אוטומטית). מקור: nadbar-for-claude.md
  const PROCESS_PHRASES = [
    'קבל', 'קבלו', 'רות', 'היישר', 'אמור שנית', 'אומר שנית', 'המתן', 'חיובי', 'שלילי', 'עד כאן',
    'אשרו קבלה', 'היטב', 'בינוני', 'גרוע', 'פקודות', 'הקרא', 'מוקי', 'אל"ף', 'הודעה',
    'שלח', 'המשך', 'איך נשמע', 'בודק',
    'לא בקשר' // תשובה למי ששואל בקשר על דבר סודי (nadbar-for-claude.md, סעיפים 0 ו-7)
  ];

  // מילים שאסור לומר בקשר, ומה אומרים במקומן
  const FORBIDDEN = { 'כן': 'חיובי', 'חזור': 'אמור שנית' };

  const END_WORDS = ['עבור', 'סוף'];
  const S_HOUR_WORDS = ["ש'", 'h', "בש'"]; // "שקט בש׳" כמו "שקט ש׳"
  const SIGN_WORDS = { 'מינוס': -1, 'פלוס': 1 };
  const UNIT_WORDS = ['קטנות', 'קטנה'];

  const NUMBER_WORDS = {
    'אפס': 0, 'אחת': 1, 'אחד': 1, 'שתיים': 2, 'שתי': 2, 'שלוש': 3, 'ארבע': 4,
    'חמש': 5, 'שש': 6, 'שבע': 7, 'שמונה': 8, 'תשע': 9, 'עשר': 10, 'עשרה': 10,
    'עשרים': 20, 'שלושים': 30, 'ארבעים': 40, 'חמישים': 50, 'שישים': 60
  };

  function numberValue(tok) {
    if (tok === undefined) return null;
    if (/^\d+$/.test(tok)) return parseInt(tok, 10);
    if (has(NUMBER_WORDS, tok)) return NUMBER_WORDS[tok];
    // "וחמש" (ו' החיבור): עשרים וחמש
    if (tok.length > 1 && tok[0] === 'ו' && has(NUMBER_WORDS, tok.slice(1))) return NUMBER_WORDS[tok.slice(1)];
    return null;
  }

  function buildLexicon(scn) {
    const codes = new Map(); // מילה -> 'actions' | 'areas' | 'reports'
    Object.keys(scn.card || {}).forEach(function (kind) {
      scn.card[kind].forEach(function (c) { codes.set(tokenize(c.word).join(' '), kind); });
    });
    const callsigns = new Set(Object.keys(scn.callsigns).map(function (c) { return tokenize(c).join(' '); }));
    // מילון נדב"ר (scn.dictionary, נטען מ-data/dictionary.json): מילים מוכרות שאינן קודים
    const extra = [];
    Object.keys(scn.dictionary || {}).forEach(function (cat) {
      if (Array.isArray(scn.dictionary[cat])) scn.dictionary[cat].forEach(function (d) { extra.push(d.word); });
    });
    const phrases = PROCESS_PHRASES.concat(extra).map(function (p) { return tokenize(p); })
      .sort(function (a, b) { return b.length - a.length; });
    return { codes: codes, callsigns: callsigns, phrases: phrases };
  }

  /* ---------- כיוון זיהוי דיבור למילון שלנו ----------
   * הדפדפן מזהה דיבור מול כל העברית ("פודקוד" במקום "קודקוד"). כאן כל מילה שנשמעה מוצמדת
   * למילה הקרובה ביותר מאוצר המילים של המשחק, אם היא מספיק קרובה. מילה רחוקה מכולן נשארת
   * כמו שהיא (והמנוע ידחה אותה כמילה לא מוכרת, כמו בקשר אמיתי). */

  // כל המילים שמותר (או שכדאי לזהות) לומר בתרחיש, מילה-מילה
  function vocabulary(scn) {
    // לפי סדר עדיפות: כשמילה שנשמעה קרובה באותה מידה לשתיים, הראשונה זוכה (קוד מהכרטיס לפני מספר)
    const lex = buildLexicon(scn);
    const out = new Set();
    const add = function (w) { String(w).split(' ').forEach(function (x) { if (x && x !== 'h') out.add(x); }); };
    lex.codes.forEach(function (kind, w) { add(w); });
    lex.callsigns.forEach(add);
    ['כאן'].concat(END_WORDS).forEach(add);
    if (isPlain(scn)) return Array.from(out); // בדיבור רגיל מתקנים רק את אלה: כל מילה אחרת היא סתם עברית
    lex.phrases.forEach(function (p) { p.forEach(add); });
    S_HOUR_WORDS.concat(Object.keys(SIGN_WORDS), UNIT_WORDS, Object.keys(NUMBER_WORDS), Object.keys(FORBIDDEN)).forEach(add);
    return Array.from(out);
  }

  // דיבור רגיל: מילים שמשאירים בדיוק כמו שנשמעו, ולא מצמידים אליהן כלום. מילה כמו "תראו" לא
  // הופכת ל"תירו". בתרחיש רגיל מחזיר null, והזיהוי עובד כמו תמיד.
  function knownWords(scn) {
    if (!isPlain(scn)) return null;
    const out = new Set(NEGATIONS.concat(Object.keys(NUMBER_WORDS), Object.keys(FORBIDDEN)));
    buildLexicon(scn).phrases.forEach(function (p) { p.forEach(function (w) { out.add(w); }); });
    Object.keys(scn.points || {}).forEach(function (k) {
      sayPhrases(scn.points[k]).forEach(function (p) { tokenize(p).forEach(function (w) { out.add(w); }); });
    });
    return Array.from(out);
  }

  const FINALS = { 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' };
  const SOUND_ALIKE = { 'ק': 'כ', 'ח': 'כ', 'ט': 'ת', 'ע': 'א', 'ס': 'ש' };

  function plain(w) { return w.replace(/[ךםןףץ]/g, function (c) { return FINALS[c]; }).replace(/['"]/g, ''); }

  // אותיות שנשמעות אותו דבר מאוחדות (ק=כ=ח, ט=ת, ע=א, ס=ש)
  function soundMap(w) { return plain(w).split('').map(function (c) { return SOUND_ALIKE[c] || c; }).join(''); }

  // "שלד" של מילה לפי הצליל: כמו soundMap, ובלי אותיות ניקוד (אהוי) חוץ מהראשונה
  function soundKey(w) {
    const p = soundMap(w);
    return p[0] + p.slice(1).replace(/[אהוי]/g, '');
  }

  function lev(a, b) {
    const m = a.length, n = b.length;
    let prev = []; for (let j = 0; j <= n; j++) prev[j] = j;
    for (let i = 1; i <= m; i++) {
      const cur = [i];
      for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[n];
  }

  // המילה הקרובה ביותר מהמילון, או null. מילים קצרות חייבות להתאים בדיוק לפי הצליל.
  // strict (דיבור רגיל): בלי השוואת שלד, ולכל היותר אות אחת שונה במילה של 4 אותיות ומעלה.
  // "עבור" ו"סוף" רק לפי הצליל, כדי ש"נעבור דרומה" לא יסיים את ההודעה באמצע.
  function nearest(word, vocab, strict) {
    let best = null, bestD = Infinity;
    const pw = plain(word), mw = soundMap(word), kw = soundKey(word);
    vocab.forEach(function (v) {
      // במילים קצרות השלד (בלי אותיות ניקוד) קצר מדי ומתאים להכול, אז רק אותיות דומות
      const d = Math.min(lev(mw, soundMap(v)), pw.length >= 4 && !strict ? lev(kw, soundKey(v)) : Infinity);
      // כמה טעויות מותר: לפי המילה הקצרה מבין השתיים. ניחוש שגוי גרוע יותר מלהשאיר מילה לא מוכרת.
      const len = Math.min(plain(v).length, pw.length);
      const max = strict ? (len >= 4 && END_WORDS.indexOf(v) === -1 ? 1 : 0) : len >= 5 ? 2 : len >= 3 ? 1 : 0;
      if (d <= max && (d < bestD || (d === bestD && Math.abs(v.length - word.length) < Math.abs(best.length - word.length)))) { best = v; bestD = d; }
      // שוויון גמור: נשארת הראשונה (המילון מסודר לפי עדיפות)
    });
    return best === null ? null : { word: best, dist: bestD };
  }

  /**
   * מצמיד מילים שנשמעו למילון. מחזיר { words, cost, changed }:
   *   cost: כמה רחוק המשפט מהמילון (0 = הכול מילים מוכרות), כדי לבחור בין כמה ניחושים של הדפדפן.
   * keep (רק בדיבור רגיל, ראו knownWords): מילים שלא נוגעים בהן. אז גם ההשוואה מחמירה (strict).
   */
  function snapWords(tokens, vocab, keep) {
    const set = new Set(vocab.concat(keep || []));
    let cost = 0, changed = false;
    // מילה שנשמעה כשתיים: "קוד קוד" -> "קודקוד". מחברים רק אם המילה המחוברת מתאימה יותר משתי המילים לחוד.
    const known = function (x) { return set.has(x) || /^\d+$/.test(x); };
    const one = function (x) { if (known(x)) return 0; const h = nearest(x, vocab, !!keep); return h ? h.dist : 3; };
    const merged = [];
    for (let i = 0; i < tokens.length; i++) {
      const a = tokens[i], b = tokens[i + 1];
      if (b !== undefined && !known(a) && !known(b) && !/\d/.test(a + b)) {
        const j = nearest(a + b, vocab, !!keep);
        if (j && j.dist <= 1 && j.dist < one(a) + one(b)) { merged.push(a + b); i++; continue; }
      }
      merged.push(a);
    }
    const words = merged.map(function (t) {
      if (set.has(t) || /^\d+$/.test(t)) return t;
      if (keep && 'בולמהש'.indexOf(t[0]) !== -1 && set.has(t.slice(1))) return t; // "לקודקוד" נשאר כמו שנשמע
      let hit = nearest(t, vocab, !!keep);
      let pre = '';
      // אות שימוש בהתחלה: "באשל", "ושלח"
      if (!hit && !keep && t.length > 2 && 'בולמה'.indexOf(t[0]) !== -1) {
        if (set.has(t.slice(1))) return t;
        hit = nearest(t.slice(1), vocab); pre = t[0];
      }
      if (!hit) { cost += 3; return t; }
      cost += hit.dist; changed = true;
      return pre + hit.word;
    });
    return { words: words, cost: cost, changed: changed };
  }

  /* ---------- שלב 1: נוהל ----------
   * שתי רמות חומרה (nadbar-for-claude.md, סעיף 9):
   *   errors   דחייה: קודקוד עונה "אמור שנית". סיום חסר או כפול, "סוף" מהכיסא, מילה אסורה,
   *            מילה לא מוכרת, הזדהות חסרה או שגויה.
   *   warnings אזהרה בלבד: ההודעה עוברת, וההערה נאספת לסיכום הנוהל בחשיפה.
   *            הזדהות מקוצרת (בלי מען), "כאן" חסר, קוד מהכרטיס שנאמר פעם אחת. */

  const MESSAGES = {
    NO_KAN: 'אין הזדהות: חסר "כאן" וחסר הכינוי שלך.',
    BAD_RECIPIENT: 'המען (לפני "כאן") אינו כינוי מוכר.',
    NO_SELF: 'אין הזדהות אחרי "כאן".',
    BAD_SELF: 'ההזדהות אינה הכינוי שלך.',
    NO_END: 'ההודעה לא נגמרת ב"עבור" או "סוף".',
    BOTH_ENDS: '"עבור" ו"סוף" באותה תשדורת.',
    END_NOT_LAST: 'מילת סיום באמצע ההודעה.',
    CANNOT_SAY_OUT: 'רק הדרג הגבוה סוגר ב"סוף". הכיסא שלך מסיים ב"עבור".',
    BAD_TIME: 'שעת ש׳ לא הובנה (למשל: ש׳ מינוס חמש).',
    FORBIDDEN_WORD: 'מילה שלא אומרים בקשר.',
    UNKNOWN_WORD: 'מילה שלא מוכרת (לא בכרטיס, לא בנוהל ולא במילון).',
    NO_OPTION_MATCH: 'ההודעה תקינה, אבל אינה אחת התשובות האפשריות ברגע הזה.',
    OFF_NET: 'פנית לתחנה אחרת ולא לזו שקראה לך.',
    WRONG_NET: 'התחנה הזו לא ברשת שבחרת, אז היא לא שמעה אותך. צריך לעבור רשת לפני שמשדרים.',
    // אזהרות
    SHORT_ID: 'הזדהות מקוצרת: בלי מען. בנוהל: "קודקוד כאן מעיל, …".',
    MISSING_KAN: 'חסר "כאן" בין המען להזדהות.',
    CODE_ONCE: 'מילת קוד קריטית נאמרת פעמיים: "…גרמניה, אומר שנית, גרמניה…".',
    AMBIGUOUS: 'אמרת שתי תשובות סותרות באותה תשדורת.',
    NOT_UNDERSTOOD: 'המבנה תקין, אבל לא היה ברור מה ההחלטה. נסה לומר אותה קצר וישיר.',
    WRONG_ACK: 'על פקודה עונים "היישר" (קיבלתי ואבצע), על מידע "רות" (קיבלתי).',
    CLEAR_SPEECH: 'אמרת בגלוי משהו שיש לו קוד. תוכניות ומיקומים של הכוח אומרים רק בקוד מהכרטיס.',
    EARLY_RELAY: 'פקודה לאגד לפני שקודקוד אישר. הסדר הוא קודם קודקוד, ואחר כך האגד.'
  };

  function err(code, detail) {
    return { code: code, message: MESSAGES[code] || code, detail: detail === undefined ? null : detail };
  }

  /**
   * בודק נוהל ומפרק את התשדורת.
   * opts: scenario (חובה), lexicon, speaker (ברירת מחדל: הכיסא), caller (מי שמחכה לתשובה, אם לא נאמר מען)
   * מחזיר: { ok, errors, warnings, tokens, to, from, end, body, codes, words, unknown, time }
   *   to = המען אם נאמר, אחרת null (עונה למי שקרא).
   */
  function parseMessage(text, opts) {
    const scn = opts.scenario;
    const lex = opts.lexicon || buildLexicon(scn);
    const speaker = opts.speaker || scn.seat;
    const mayEndWithOut = (scn.rules && scn.rules.mayEndWithOut) || [];
    const errors = [], warnings = [];
    const result = {
      ok: false, errors: errors, warnings: warnings, tokens: [], to: null, from: null, end: null,
      body: [], codes: [], words: [], unknown: [], time: null
    };

    const tokens = tokenize(text);
    result.tokens = tokens;

    // מען והזדהות. "כאן" חסר הוא רק אזהרה, אם ברור מי מדבר:
    //   "קודקוד מעיל …"  או  "מעיל …"
    let recipient, selfIdx;
    const kan = tokens.indexOf('כאן');
    if (kan !== -1) {
      recipient = tokens.slice(0, kan);
      selfIdx = kan + 1;
    } else if (tokens[0] === speaker) {
      recipient = []; selfIdx = 0;
      warnings.push(err('MISSING_KAN'));
    } else if (tokens[1] === speaker && lex.callsigns.has(tokens[0])) {
      recipient = [tokens[0]]; selfIdx = 1;
      warnings.push(err('MISSING_KAN'));
    } else {
      errors.push(err('NO_KAN'));
      return finish();
    }
    // מען שנאמר פעמיים ("קודקוד קודקוד כאן…") הוא מנהג מותר
    if (recipient.length === 2 && recipient[0] === recipient[1]) recipient = [recipient[0]];
    if (recipient.length) {
      result.to = recipient.join(' ');
      // מען חוקי: כינוי, או פנייה לכל הרשת: "תחנות <שם הרשת>"
      const allStations = recipient.length === 2 && recipient[0] === 'תחנות' && lex.callsigns.has(recipient[1]);
      if (!lex.callsigns.has(result.to) && !allStations) errors.push(err('BAD_RECIPIENT', result.to));
    } else {
      warnings.push(err('SHORT_ID'));
    }

    const self = tokens[selfIdx];
    if (!self) { errors.push(err('NO_SELF')); return finish(); }
    result.from = self;
    if (self !== speaker) errors.push(err('BAD_SELF', self));

    let bodyEnd = tokens.length;
    const last = tokens[tokens.length - 1];
    const ends = tokens.slice(selfIdx + 1).filter(function (t) { return END_WORDS.indexOf(t) !== -1; });
    if (END_WORDS.indexOf(last) === -1 || tokens.length === selfIdx + 1) {
      errors.push(err('NO_END'));
      if (ends.length) errors.push(err('END_NOT_LAST'));
    } else {
      result.end = last;
      bodyEnd = tokens.length - 1;
      if (ends.indexOf('עבור') !== -1 && ends.indexOf('סוף') !== -1) errors.push(err('BOTH_ENDS'));
      else if (ends.length > 1) errors.push(err('END_NOT_LAST'));
      // seatEndsNet: הרשת שהכיסא מנהל, ושם גם הוא סוגר ב"סוף"
      const ownNet = scn.rules && scn.rules.seatEndsNet;
      const owns = ownNet && speaker === scn.seat && netOf(scn, result.to || opts.caller) === ownNet;
      if (last === 'סוף' && !owns && mayEndWithOut.indexOf(speaker) === -1) errors.push(err('CANNOT_SAY_OUT'));
    }

    // הודעה ריקה מותרת (למשל תשובה לקריאה: "קודקוד כאן מעיל, עבור")
    // אות שימוש לפני קוד אזור ("באשל", "לאגם", "האלון") = הקוד עצמו. רק לקודי אזור (החלטה של Maul, 28.11)
    const area = function (t) {
      if (t.length > 2 && 'בלה'.indexOf(t[0]) !== -1 && lex.codes.get(t.slice(1)) === 'areas') return t.slice(1);
      return t;
    };
    const body = tokens.slice(selfIdx + 1, bodyEnd).filter(function (t) { return END_WORDS.indexOf(t) === -1; }).map(area);
    result.body = body;
    walk(body);

    // "לא" כתשובה שלמה: בנוהל אומרים "שלילי"
    if (body.length === 1 && body[0] === 'לא') errors.push(err('FORBIDDEN_WORD', { word: 'לא', use: 'שלילי' }));

    // מילת קוד שנאמרה פעם אחת: אזהרה (מילת קוד קריטית נאמרת פעמיים)
    const once = result.codes.filter(function (c) { return lex.codes.get(c) !== 'general' && countTerm(body, c) < 2; }); // מילים כלליות (מוקי, פרח) אינן קוד קריטי
    if (once.length) warnings.push(err('CODE_ONCE', once));
    return finish();

    function pushUnique(arr, v) { if (arr.indexOf(v) === -1) arr.push(v); }

    function walk(b) {
      let i = 0;
      while (i < b.length) {
        const tok = b[i];
        if (lex.codes.has(tok)) { pushUnique(result.codes, tok); i++; continue; }

        if (has(FORBIDDEN, tok)) {
          errors.push(err('FORBIDDEN_WORD', { word: tok, use: FORBIDDEN[tok] }));
          i++;
          continue;
        }

        // שעת ש׳ (או H): ש' [מינוס|פלוס] [מספר...] [קטנות]
        if (S_HOUR_WORDS.indexOf(tok) !== -1) {
          let j = i + 1, sign = 0, sum = 0, found = false, v;
          if (has(SIGN_WORDS, b[j] || '')) { sign = SIGN_WORDS[b[j]]; j++; }
          while ((v = numberValue(b[j])) !== null) { sum += v; found = true; j++; }
          if (found && UNIT_WORDS.indexOf(b[j]) !== -1) j++;
          if (sign !== 0 && !found) errors.push(err('BAD_TIME', b.slice(i, j).join(' ')));
          result.time = { offsetMin: sign * sum, text: b.slice(i, j).join(' ') };
          i = j;
          continue;
        }

        if (lex.callsigns.has(tok)) { pushUnique(result.words, tok); i++; continue; }

        // מספרים ומילות זמן הם מילים מוכרות (יש להן צ'יפים), גם מחוץ לשעת ש׳
        if (numberValue(tok) !== null || has(SIGN_WORDS, tok) || UNIT_WORDS.indexOf(tok) !== -1) {
          pushUnique(result.words, tok); i++; continue;
        }

        const hit = lex.phrases.find(function (p) {
          return p.every(function (w, k) { return b[i + k] === w; });
        });
        if (hit) { pushUnique(result.words, hit.join(' ')); i += hit.length; continue; }

        // מילה לא מוכרת: "אמור שנית" (kodkod-plan.md, היקף גרסה 1; nadbar-for-claude.md, סעיף 9)
        // בדיבור רגיל (rules.plainSpeech) היא לא פוסלת: pickOption מחפש את התשובה בין המילים
        pushUnique(result.unknown, tok);
        if (!isPlain(scn)) errors.push(err('UNKNOWN_WORD', tok));
        i++;
      }
    }

    function finish() {
      result.ok = errors.length === 0;
      return result;
    }
  }

  /* ---------- שלב 2: התאמה לאפשרות ---------- */

  // שתי מילים זהות. מספר זהה בכל צורה: "5" = "חמש".
  function sameWord(a, b) {
    if (a === b) return true;
    const x = numberValue(a), y = numberValue(b);
    return x !== null && x === y;
  }

  // האם term (מילה או צירוף) מופיע בגוף ההודעה, כרצף מילים שלמות ("אש" לא נתפסת בתוך "אשל")
  function hasTerm(body, term) {
    return countTerm(body, term) > 0;
  }

  function countTerm(body, term) {
    const t = tokenize(term);
    if (!t.length) return 0;
    let n = 0;
    for (let i = 0; i + t.length <= body.length; i++) {
      if (t.every(function (w, k) { return sameWord(body[i + k], w); })) n++;
    }
    return n;
  }

  /**
   * match: {
   *   require: ['קרח', 'אשל', ['היטב', 'בינוני']],  // כל פריט חייב להופיע. מערך = אחד מהם.
   *   forbid:  ['אש'],                               // אף אחד לא מופיע
   *   offsetMin: -5,                                 // ש׳ מינוס חמש (אם מוגדר)
   *   twice:   ['קרח']                               // חייב להיאמר פעמיים (אם מוגדר)
   * }
   * בלי require (או מערך ריק): כל תשובה תקינה מתאימה.
   */
  function matchOption(opt, parse) {
    const m = opt.match || {};
    const b = parse.body;
    const req = m.require || [];
    for (let i = 0; i < req.length; i++) {
      const r = req[i];
      if (Array.isArray(r) ? !r.some(function (x) { return hasTerm(b, x); }) : !hasTerm(b, r)) return false;
    }
    const forbid = m.forbid || [];
    for (let i = 0; i < forbid.length; i++) if (hasTerm(b, forbid[i])) return false;
    if (m.offsetMin !== undefined && (!parse.time || parse.time.offsetMin !== m.offsetMin)) return false;
    const twice = m.twice || [];
    for (let i = 0; i < twice.length; i++) if (countTerm(b, twice[i]) < 2) return false;
    return true;
  }

  /* ---------- דיבור רגיל ----------
   * תרחיש עם rules.plainSpeech: true (חץ שחור, Maul 25.12). לכל אפשרות יש say: רשימת ניסוחים
   * ("לא יורים", "אל תירו"). מחפשים את הניסוחים בתוך ההודעה ומתעלמים משאר המילים. שלושה כללים:
   *   1. ניסוח ארוך קודם: "לא לירות" הוא לא "לירות".
   *   2. ניסוח עם מילת שלילה עד שתי מילים לפניו לא נחשב: "לא כדאי להחזיר אש" הוא לא "להחזיר אש".
   *   3. לא מנחשים: אם נמצאו שתי אפשרויות שונות, או אף אחת, התשובה היא "אמור שנית".
   * תרחיש בלי plainSpeech (אום כתף) לא מגיע לכאן בכלל. */
  const NEGATIONS = ['לא', 'אל', 'בלי', 'אין', 'אסור', 'שלא', 'ולא', 'ואל', 'ובלי', 'ואין'];
  const NEGATION_REACH = 3; // כמה מקומות אחורה מחפשים מילת שלילה

  function isPlain(scn) { return !!(scn.rules && scn.rules.plainSpeech); }

  function sayPhrases(point) {
    const out = [];
    ((point && point.options) || []).forEach(function (o) {
      (o.say || []).forEach(function (p) { if (out.indexOf(p) === -1) out.push(p); });
    });
    return out;
  }

  // כמו sameWord, וגם עם ו' החיבור: "ותעקפו" = "תעקפו"
  function saidWord(heard, w) { return sameWord(heard, w) || heard === 'ו' + w; }

  /** מחזיר { opt } אם נמצאה אפשרות אחת בלבד, אחרת { opt: null, many: true/false }. */
  function pickOption(options, body) {
    const hits = [];
    options.forEach(function (o, oi) {
      (o.say || []).concat(o.sayClear || []).forEach(function (phrase) {
        const t = tokenize(phrase);
        if (!t.length) return;
        for (let i = 0; i + t.length <= body.length; i++) {
          if (t.every(function (w, k) { return saidWord(body[i + k], w); })) hits.push({ o: oi, from: i, to: i + t.length });
        }
      });
    });
    // כלל 1: ניסוח שנמצא כולו בתוך ניסוח ארוך ממנו נבלע בו
    const whole = hits.filter(function (h) {
      return !hits.some(function (g) { return g.from <= h.from && g.to >= h.to && g.to - g.from > h.to - h.from; });
    });
    // כלל 2: מילת שלילה שהיא חלק מניסוח מוכר ("לא יורים, תמשיכו לחכות") כבר נספרה ולא שוללת את הבא אחריו
    const inHit = function (i) { return whole.some(function (h) { return i >= h.from && i < h.to; }); };
    const said = whole.filter(function (h) {
      for (let i = Math.max(0, h.from - NEGATION_REACH); i < h.from; i++) {
        if (NEGATIONS.indexOf(body[i]) !== -1 && !inHit(i)) return false;
      }
      return true;
    });
    // כלל 3
    const found = [];
    said.forEach(function (h) { if (found.indexOf(h.o) === -1) found.push(h.o); });
    return { opt: found.length === 1 ? options[found[0]] : null, many: found.length > 1 };
  }

  /* ---------- שעון ---------- */

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function clockLabel(scn, t) {
    const abs = Math.abs(t);
    const rel = t === 0 ? "ש'" : "ש' " + (t < 0 ? 'מינוס' : 'פלוס') + ' ' + Math.floor(abs / 60) + ':' + pad(abs % 60);
    const m = /^(\d+):(\d+)$/.exec(scn.sHourClock || '');
    if (!m) return rel;
    const total = ((parseInt(m[1], 10) * 60 + parseInt(m[2], 10) + t) % 1440 + 1440) % 1440;
    return rel + ' (' + pad(Math.floor(total / 60)) + ':' + pad(total % 60) + ')';
  }

  /* ---------- ריצת תרחיש (לפי אירועים) ----------
   *
   * אירוע (scn.events):
   *   { id, t, from, to, text,
   *     expect?: { point: 'd1', replyTo?: 'קודקוד' },  // כאן המשחק מחכה לשחקן
   *     when?: { d3: 'fire_ashel' }, unless?: {...},     // תלוי בתשובות קודמות
   *     draft?: true }
   *
   * רגע תשובה (scn.points[id]):
   *   { title?, reveal?: true,                           // reveal = מופיע בחשיפה
   *     options: [{ id, match, then: [שורות], example, kind?, text?, meaning?, variants? }],
   *       say?: ['לא יורים', 'אל תירו']                  // במקום match, בתרחיש עם rules.plainSpeech
   *       sayClear?: ['לסגת']                             // עובר גם בגלוי, עם הערה בחשיפה שיש לזה קוד
   *     notInClear?: { say: ['הגענו'], text }             // נאמר בגלוי ולא עובר: התחנה עונה text
   *     redirect?: { 'משנה': 'טקסט' | null }              // פנה לתחנה הלא נכונה: היא מפנה אותו (null = אין תשובה)
   *     noResponse?: { retries: [{ lines: [שורות] }],    // שתיקה: קודם ניסיונות חוזרים
   *                    id?, then?, kind?, text?, meaning?, variants? },  // ואז תוצאה (אם יש id)
   *     fallback?: 'טקסט' }                               // תשובה תקינה שלא מתאימה
   *
   *   relay?: { to: 'רעם', from?: 'd1' }               // אחרי ההחלטה: להעביר את הפקודה לאגד (ברשת שלו)
   *     באפשרות: noRelay: true (אין מה להעביר), relayOrder: { match, example, intent } (פקודה אחרת לאגד)
   *                                                     // from: ההחלטה שאת הפקודה שלה מעבירים (ברירת מחדל: זו)
   *
   * רשתות (scn.nets, scn.stations[x].net): כל תחנה ברשת אחת. הכיסא שומע את כולן, ומשדר ברשת שבחר.
   *   ההודעות ביומן מסומנות ב-net. שידור לתחנה ברשת אחרת לא מגיע אליה (WRONG_NET).
   *
   * שורה: { from?, to?, text, dt? }  (ברירת מחדל: מהתחנה שקראה, אל הכיסא, באותה דקה)
   *   או { note: 'אין תשובה', slow? }  הערה על המסך, לא תשדורת. slow: אחרי שקט ארוך ברשת
   *
   * קצב ורעש, בשורה או באירוע: quiet (שניות של שקט לפני השידור), cut (השידור נקטע באמצע, בלי "עבור"),
   *   loud (רעש חזק). המנוע רק מעביר אותם ליומן, והממשק משמיע ומציג.
   *
   * כללים נוספים (scn.rules): askAgainAfter (שניות: מי שקרא פונה שוב לבד, והמשחק לא מחליט במקום השחקן),
   *   hintCodes (הסבר ליד קוד בפעם הראשונה שהוא נשמע), seatEndsNet (הרשת שבה גם הכיסא אומר "סוף").
   * variants: [{ if, text, kind?, meaning? }]. when ו-unless: תנאי, או רשימה (מספיק שאחד מתקיים).
   *
   * יומן הריצה (session.log):
   *   msg      הודעה ברשת. synthetic = נוצרה על ידי המנוע.
   *   player   מה שהשחקן שידר.
   *   note     הערה על המסך ("אין תשובה").
   *   outcome  תוצאת החלטה. מוסתרת בזמן המשחק ונחשפת בסוף.
   */

  function rules(scn) { return scn.rules || {}; }

  function condMatch(answers, cond) {
    return Object.keys(cond).every(function (k) {
      const v = cond[k];
      return Array.isArray(v) ? v.indexOf(answers[k]) !== -1 : answers[k] === v;
    });
  }

  function eventActive(s, e) {
    const any = function (conds) { return [].concat(conds).some(function (c) { return condMatch(s.answers, c); }); };
    if (e.when && !any(e.when)) return false;
    if (e.unless && any(e.unless)) return false;
    return true;
  }

  function createSession(scn) {
    const s = {
      scn: scn, lexicon: buildLexicon(scn), i: 0, log: [], answers: {},
      pending: null, attempts: 0, t: scn.events.length ? scn.events[0].t : 0, warnings: [],
      finished: false, lastParse: null
    };
    advance(s);
    return s;
  }

  function replyTo(e) { return e.expect.replyTo || e.from; }
  // רגע התשובה: מהתרחיש, או רגע שהמנוע יצר (העברת פקודה לאגד)
  function pointOf(s, e) { return e.point || s.scn.points[e.expect.point]; }
  function currentPoint(s) { return s.pending ? pointOf(s, s.pending) : null; }

  // באיזו רשת תחנה נמצאת (ברירת מחדל: הרשת הראשונה ב-scn.nets)
  function defaultNet(scn) { const n = Object.keys(scn.nets || {}); return n.length ? n[0] : null; }
  function netOf(scn, station) {
    const st = (scn.stations || {})[station];
    return (st && st.net) || defaultNet(scn);
  }
  // הרשת של הודעה: של מי שמדבר, ואם הכיסא מדבר, של מי שהוא פונה אליו
  function msgNet(scn, from, to) { return netOf(scn, from === scn.seat ? to : from); }

  function addAir(m, src) {
    ['quiet', 'cut', 'loud'].forEach(function (k) { if (src[k]) m[k] = src[k]; });
    return m;
  }

  function pushLine(s, line, defFrom, extra) {
    s.t += line.dt || 0;
    if (line.note) { s.log.push({ type: 'note', t: s.t, text: line.note, slow: !!line.slow }); return; }
    const m = { type: 'msg', synthetic: true, t: s.t, from: line.from || defFrom, to: line.to || s.scn.seat, text: line.text };
    m.net = msgNet(s.scn, m.from, m.to);
    Object.keys(extra || {}).forEach(function (k) { m[k] = extra[k]; });
    s.log.push(addAir(m, line));
  }

  function advance(s) {
    const events = s.scn.events;
    while (s.i < events.length) {
      const e = events[s.i++];
      if (!eventActive(s, e)) continue;
      s.t = e.t;
      s.log.push(addAir({ type: 'msg', event: e.id, t: e.t, from: e.from, to: e.to, text: e.text, draft: !!e.draft, net: msgNet(s.scn, e.from, e.to) }, e));
      if (e.expect) { s.pending = e; s.attempts = 0; s.waiting = null; return; }
    }
    s.pending = null;
    s.finished = true;
    // בסוף: טקסט החשיפה לפי כל התשובות (variant יכול לתלות בהחלטה שבאה אחר כך, למשל דנמרק + "שקט בש׳")
    s.log.forEach(function (l) {
      if (l.type === 'outcome' && l.src && l.src.variants) fillOutcome(s, l, l.src);
    });
  }

  function variantOf(s, o) { return (o.variants || []).find(function (x) { return condMatch(s.answers, x.if); }); }
  function outcomeText(s, o) { const v = variantOf(s, o); return v ? v.text : o.text; }

  // הטקסט של התוצאה, ואם לווריאציה יש סוג או משמעות משלה, גם הם
  function fillOutcome(s, l, o) {
    const v = variantOf(s, o) || {};
    l.text = outcomeText(s, o) || l.text;
    if (v.kind) l.kind = v.kind;
    if (v.meaning) l.meaning = v.meaning;
  }

  function resolve(s, e, result) {
    const pid = e.expect.point;
    const point = pointOf(s, e);
    const text = result.text ? outcomeText(s, result) : null; // לפני הרישום, כדי שווריאציה תתייחס לעבר
    s.answers[pid] = result.id;
    (result.then || []).forEach(function (l) { pushLine(s, l, replyTo(e)); });
    if (text) {
      s.log.push({
        type: 'outcome', t: s.t, point: pid, option: result.id, // s.t: אחרי קריאות חוזרות, לא זמן השאלה
        kind: result.kind, text: text, meaning: result.meaning, src: result
      });
      fillOutcome(s, s.log[s.log.length - 1], result);
    }
    // הפקודה לא הועברה לאגד: התוצאה כאילו לא החלטת (מחליפה את התוצאה שנרשמה)
    if (result.override) overrideOutcome(s, result.override);
    s.pending = null;
    // החלטה על האש: לפני שהרשת ממשיכה, צריך להעביר את הפקודה לאגד
    const pre = s.earlyRelay && s.earlyRelay.point === pid ? s.earlyRelay : null;
    s.earlyRelay = null;
    // כבר הועברה לאגד מראש, ואותה פקודה: אין צורך להעביר שוב. פקודה אחרת: מעבירים את הנכונה.
    const already = pre && (point.relay && (point.relay.from || pre.option === result.id));
    if (point.relay && !already && !result.relayed && point.options.indexOf(result) !== -1) {
      const r = relayStep(s, pid, point);
      if (r) { s.pending = r; s.attempts = 0; return; }
    }
    advance(s);
  }

  /* כמה מההחלטות היו כמו במציאות (חשיפה, חץ שחור). פועל רק כשלהחלטות יש history: { real?, why }.
   * נספרת ההחלטה עצמה ולא מה שיצא ממנה. שתיקה, ורגע שלא קרה במציאות (בלי real), אף פעם לא נספרים כמו במציאות. */
  function historyOf(s) {
    const items = s.log.filter(function (l) { return l.type === 'outcome' && s.scn.points[l.point].history; }).map(function (l) {
      const p = s.scn.points[l.point];
      const o = p.options.find(function (x) { return x.id === l.option; });
      return { line: l, chose: o ? o.chose : null, same: !!(p.history.real && o && o.kind === 'historical'), real: p.history.real, why: p.history.why };
    });
    return items.length ? { same: items.filter(function (i) { return i.same; }).length, total: items.length, items: items } : null;
  }

  function overrideOutcome(s, o) {
    s.answers[o.point] = o.id;
    const text = o.text ? outcomeText(s, o) : null;
    s.log.forEach(function (l) {
      if (l.type === 'outcome' && l.point === o.point) { l.option = o.id; l.kind = o.kind; l.text = text || l.text; l.meaning = o.meaning; l.notRelayed = true; l.src = o; }
    });
  }

  // הגוף של הודעה לדוגמה: "קודקוד כאן מעיל, קרח אשל, אומר שנית, קרח אשל, עבור." -> "קרח אשל"
  function exampleBody(ex) { const parts = String(ex || '').split(', '); return parts.length > 2 ? parts[1] : ''; }

  // האם התשדורת לאגד מתאימה לפקודה שאפשר לתת ברגע הזה (לפני שקודקוד אישר)
  function earlyRelayMatch(s, e, point, parse) {
    const scn = s.scn;
    let cands;
    if (point.relay.from) {
      const pid = point.relay.from;
      cands = (scn.points[pid].options || []).filter(function (o) { return o.id === s.answers[pid]; });
    } else {
      cands = point.options.filter(function (o) { return !o.noRelay; });
    }
    for (let i = 0; i < cands.length; i++) {
      const order = cands[i].relayOrder || cands[i];
      if (matchOption(order, parse)) return { option: cands[i].id, order: order };
    }
    return null;
  }

  // רגע תשובה שהמנוע יוצר: להעביר לאגד את הפקודה שנבחרה
  function relayStep(s, pid, point) {
    const scn = s.scn;
    const to = point.relay.to;
    const srcPid = point.relay.from || pid;
    const chosen = (scn.points[srcPid].options || []).find(function (o) { return o.id === s.answers[srcPid]; });
    if (!chosen || chosen.noRelay) return null; // למשל "שלילי": אין פקודת אש להעביר
    const src = chosen.relayOrder || chosen;    // פקודה לרעם ששונה ממה שנאמר לקודקוד ("חיובי" -> "בלגיה")
    const body = exampleBody(src.example);
    const cmd = rules(scn).commander || 'קודקוד';
    const nr = point.noResponse || {};
    const missed = nr.id ? {
      point: pid, id: nr.id, kind: nr.kind, text: nr.text, variants: nr.variants,
      meaning: 'הפקודה לא הועברה ל' + to + '.' + (nr.meaning ? ' ' + nr.meaning : '')
    } : null;
    const rp = {
      relayOf: pid, title: point.title,
      help: cmd + ' אישר. עכשיו צריך להעביר את הפקודה לאגד שלך, ' + to + ', כדי שהתותחים יבצעו. ' + to +
        ' נמצא ב' + netLabel(scn, netOf(scn, to)) + ': עבור לרשת הזו, ושדר לו את אותה פקודה.',
      options: [{
        id: 'relayed', relayed: true, match: src.match,
        example: String(src.example || '').replace(new RegExp('^' + cmd), to),
        intent: 'להעביר לאגד את הפקודה: ' + (src.intent || body),
        then: [{ from: to, text: scn.seat + ' כאן ' + to + ', היישר, ' + body + ', סוף.' }] // פקודה מקבלת "היישר", לא "רות"
      }],
      noResponse: {
        retries: [{ lines: [{ from: to, text: scn.seat + ' כאן ' + to + ', ממתין לפקודה, עבור.' }] }],
        id: missed ? 'missed' : undefined, relayed: true, override: missed
      }
    };
    return { id: pid + ':relay', t: s.t, from: to, relay: true, point: rp, expect: { point: pid + ':relay', replyTo: to } };
  }

  function netLabel(scn, net) { return ((scn.nets || {})[net] || {}).label || ('רשת ' + net); }

  function say(s, from, text, extra) {
    pushLine(s, { from: from, text: text }, from, extra);
  }

  // חזרה על ההודעה האחרונה שנשלחה לשחקן, עם "אומר שנית"
  function repeatLast(s, e) {
    let last = null;
    for (let i = s.log.length - 1; i >= 0; i--) {
      const l = s.log[i];
      if (l.type === 'msg' && !l.again && !l.repeat && (l.to === s.scn.seat || l.event === e.id)) { last = l; break; }
    }
    if (!last) return;
    const head = s.scn.seat + ' כאן ' + last.from + ', ';
    const text = last.text.indexOf(head) === 0
      ? head + 'אומר שנית, ' + last.text.slice(head.length)
      : 'כאן ' + last.from + ', אומר שנית: ' + last.text;
    say(s, last.from, text, { repeat: true });
  }

  // opts.net: הרשת שהשחקן משדר בה (בלי: לא בודקים רשת)
  function submit(s, text, opts) {
    const e = s.pending;
    if (!e) return null;
    s.waiting = null; // השחקן חזר לרשת
    const scn = s.scn;
    const point = pointOf(s, e);
    const caller = replyTo(e);
    const parse = parseMessage(text, { scenario: scn, lexicon: s.lexicon, caller: caller });
    s.lastParse = parse;
    // אזהרות נוהל נאספות לסיכום בחשיפה (ההודעה עצמה עוברת)
    if (parse.ok) parse.warnings.forEach(function (w) { s.warnings.push({ point: e.expect.point, text: text, code: w.code, message: w.message }); });
    const entry = { type: 'player', t: s.t, text: text, valid: parse.ok, to: parse.to || caller };
    if (opts && opts.net) entry.net = opts.net;
    s.log.push(entry);

    // שידור ברשת שהתחנה לא נמצאת בה: אף אחד לא עונה
    if (parse.ok && opts && opts.net && netOf(scn, entry.to) !== opts.net) {
      entry.valid = false; entry.wrongNet = true; parse.ok = false;
      parse.errors = [err('WRONG_NET', { to: entry.to, net: netOf(scn, entry.to), label: netLabel(scn, netOf(scn, entry.to)) })];
      return parse;
    }

    // פקודה לאגד לפני שקודקוד אישר: מתקבלת עם הערה (החלטה של Maul, 28.11). ההחלטה עדיין מחכה לקודקוד.
    if (parse.ok && point.relay && !e.relay && parse.to === point.relay.to) {
      const early = earlyRelayMatch(s, e, point, parse);
      if (early) {
        entry.early = true;
        const w = err('EARLY_RELAY');
        parse.warnings.push(w);
        s.warnings.push({ point: e.expect.point, text: text, code: w.code, message: w.message });
        s.earlyRelay = { point: e.expect.point, option: early.option };
        say(s, parse.to, scn.seat + ' כאן ' + parse.to + ', היישר, ' + exampleBody(early.order.example) + ', סוף.');
        return parse;
      }
    }

    // פנייה לתחנה אחרת
    if (parse.ok && parse.to && parse.to !== caller && parse.to !== scn.seat) {
      entry.offNet = true;
      parse.errors = [err('OFF_NET', parse.to)];
      const st = (scn.stations || {})[parse.to];
      if (has(point.redirect || {}, parse.to)) {
        if (point.redirect[parse.to]) say(s, parse.to, point.redirect[parse.to], { offNet: true });
        else pushLine(s, { note: 'אין תשובה', slow: true });
      } else if (st && st.offNetReply) say(s, parse.to, st.offNetReply.replace('{caller}', caller), { offNet: true });
      else say(s, rules(scn).commander || caller, rules(scn).offNetReply || (scn.seat + ' כאן ' + caller + ', חדל קשקשת ברשת, סוף.'), { offNet: true });
      return parse;
    }

    if (!parse.ok) {
      say(s, caller, scn.seat + ' כאן ' + caller + ', אמור שנית, עבור.', { again: true, reasons: parse.errors });
      return parse;
    }

    // "אמור שנית" מהשחקן: התחנה חוזרת על ההודעה
    if (hasTerm(parse.body, 'אמור שנית')) { repeatLast(s, e); return parse; }

    // דיבור רגיל: לפי הניסוחים (say). אחרת: לפי המילים הנדרשות (match), כמו תמיד.
    const plain = isPlain(scn) && sayPhrases(point).length > 0;
    let many = false;
    const find = function (p) {
      if (!plain) return point.options.find(function (o) { return matchOption(o, p); });
      const r = pickOption(point.options, p.body);
      many = many || r.many;
      return r.opt;
    };
    let opt = find(parse);
    // "רות" במקום "היישר" (או הפוך): עובר, עם הערה בסוף (nadbar-for-claude.md סעיף 9: אישור סביר = אזהרה)
    if (!opt) {
      const swap = { 'רות': 'היישר', 'היישר': 'רות' };
      if (parse.body.some(function (w) { return has(swap, w); })) {
        const alt = Object.assign({}, parse, { body: parse.body.map(function (w) { return has(swap, w) ? swap[w] : w; }) });
        opt = find(alt);
        if (opt) {
          const w = err('WRONG_ACK');
          parse.warnings.push(w);
          s.warnings.push({ point: e.expect.point, text: text, code: w.code, message: w.message });
        }
      }
    }
    if (!opt) {
      if (hasTerm(parse.body, 'המתן')) {
        say(s, caller, scn.seat + ' כאן ' + caller + ', רות, עבור.', { wait: true }); // מי שאמר המתן חוזר לרשת
        s.waiting = { id: e.id, calls: 0 }; // השעון של "המתן" (waitCall)
        return parse;
      }
      // נכון, אבל נאמר בגלוי ("הגענו"): התחנה לא עונה על זה בקשר
      if (point.notInClear && pickOption([point.notInClear], parse.body).opt) {
        parse.errors.push(err('CLEAR_SPEECH'));
        parse.ok = false; entry.valid = false;
        say(s, caller, point.notInClear.text, { again: true, reasons: parse.errors });
        return parse;
      }
      parse.errors.push(err(!plain ? 'NO_OPTION_MATCH' : many ? 'AMBIGUOUS' : 'NOT_UNDERSTOOD', { point: e.expect.point, body: parse.body }));
      parse.ok = false;
      entry.valid = false;
      say(s, caller, point.fallback || (scn.seat + ' כאן ' + caller + ', אמור שנית, עבור.'), { again: true, reasons: parse.errors });
      return parse;
    }
    if (opt.sayClear && !pickOption([{ say: opt.say }], parse.body).opt) {
      const w = err('CLEAR_SPEECH');
      parse.warnings.push(w);
      s.warnings.push({ point: e.expect.point, text: text, code: w.code, message: w.message });
    }
    resolve(s, e, opt);
    return parse;
  }

  /* "המתן" מהשחקן: מי שאמר המתן חייב לחזור לרשת. אם לא חזר (הממשק קורא לזה כל 30 שניות),
   * התחנה קוראת לו: "מעיל מעיל כאן קודקוד, עבור." אחרי שתי קריאות, בהחלטה שיש בה שתיקה
   * (noResponse.id) זה נחשב שתיקה. בהחלטה בלי שתיקה התחנה ממשיכה לקרוא. (החלטה של Maul, 28.11)
   * מחזיר: 'call' (קראה), 'silence' (נחשב שתיקה), או null (אין המתנה פתוחה). */
  const WAIT_CALLS = 2;
  function waitCall(s) {
    const e = s.pending;
    if (!e || !s.waiting || s.waiting.id !== e.id) return null;
    const nr = pointOf(s, e).noResponse || {};
    if (s.waiting.calls >= WAIT_CALLS && nr.id && !rules(s.scn).askAgainAfter) {
      s.waiting = null;
      s.log.push({ type: 'player', t: s.t, text: '(לא חזר לרשת)', valid: true, skipped: true });
      resolve(s, e, nr);
      return 'silence';
    }
    const caller = replyTo(e);
    say(s, caller, s.scn.seat + ' ' + s.scn.seat + ' כאן ' + caller + ', עבור.', { retry: true, waitCall: true });
    s.waiting.calls++;
    return 'call';
  }

  function canSkip(s) {
    if (!s.pending) return false;
    const nr = pointOf(s, s.pending).noResponse;
    if (!nr) return false;
    return s.attempts < (nr.retries || []).length || !!nr.id;
  }

  // "לא משדר": קודם ניסיונות חוזרים של התחנה, אחר כך התוצאה של שתיקה
  // auto: התחנה קוראת שוב מעצמה (השחקן לא לחץ "לא משדר"), בלי רשומה של השחקן
  function skip(s, auto) {
    if (!canSkip(s)) return false;
    const e = s.pending;
    const nr = pointOf(s, e).noResponse;
    if (auto && s.attempts >= (nr.retries || []).length) return false; // לבד רק קוראים שוב, לא מוותרים
    if (!auto) s.log.push({ type: 'player', t: s.t, text: '(לא משדר)', valid: true, skipped: true });
    const retries = nr.retries || [];
    if (s.attempts < retries.length) {
      retries[s.attempts].lines.forEach(function (l) { pushLine(s, l, replyTo(e), { retry: true }); });
      s.attempts++;
      return true;
    }
    resolve(s, e, nr);
    return true;
  }

  /* הסבר ליד קוד בפעם הראשונה שהוא נשמע (rules.hintCodes): { מקום ביומן: [{ word, meaning }] } */
  function codeHints(s) {
    const out = {};
    if (!rules(s.scn).hintCodes) return out;
    const left = [].concat.apply([], Object.keys(s.scn.card || {}).map(function (k) { return s.scn.card[k]; }));
    s.log.forEach(function (l, i) {
      if (l.type !== 'msg') return;
      const body = tokenize(l.text);
      for (let k = left.length - 1; k >= 0; k--) if (hasTerm(body, left[k].word)) (out[i] = out[i] || []).push(left.splice(k, 1)[0]);
    });
    return out;
  }

  /* ---------- עזרה: "מה אני אמור לומר?" ----------
   * מחזיר מה צריך לדעת עכשיו, בעברית פשוטה:
   *   waiting: האם מחכים לתשובה מהשחקן
   *   caller: למי עונים · situation: מה קורה (point.help, או משפט כללי)
   *   decision: האם זו החלטה (יש כמה תשובות אפשריות)
   *   pattern: תבנית התשובה · why: למה התשדורת האחרונה לא התקבלה (אם לא)
   *   examples: דוגמאות לתשובה, ממוינות לפי הטקסט כדי שהסדר לא ירמוז מה היה בהיסטוריה
   *   intents: מה כל תשובה אומרת במילים פשוטות (option.intent), לחצי ספוילר */
  function helpFor(s) {
    const scn = s.scn;
    const e = s.pending;
    if (!e || s.finished) return { waiting: false };
    const point = pointOf(s, e);
    const caller = replyTo(e);
    const examples = [];
    point.options.forEach(function (o) { if (o.example && examples.indexOf(o.example) === -1) examples.push(o.example); });
    examples.sort(function (a, b) { return a.localeCompare(b, 'he'); });
    // חצי ספוילר: מה אפשר להגיד, במילים פשוטות (בלי קודים). גם כאן הסדר לא רומז.
    const intents = [];
    point.options.forEach(function (o) { if (o.intent && intents.indexOf(o.intent) === -1) intents.push(o.intent); });
    intents.sort(function (a, b) { return a.localeCompare(b, 'he'); });
    let why = [];
    for (let i = s.log.length - 1; i >= 0; i--) {
      const l = s.log[i];
      if (l.type !== 'player') continue;
      if ((!l.valid || l.offNet) && s.lastParse) why = s.lastParse.errors.map(function (x) { return x.message; });
      break;
    }
    // מה השתנה מאז שקראו לך: ההודעה האחרונה ברשת (בתוך אותו רגע בתסריט)
    let update = null;
    for (let j = s.log.length - 1; j >= 0; j--) {
      const m = s.log[j];
      if (m.type !== 'msg') continue;
      if (m.offNet) update = 'פנית לתחנה אחרת. צריך לענות ל' + caller + ', כי הוא זה שקרא לך.';
      else if (m.again) update = caller + ' לא קיבל את התשדורת שלך וביקש שתשדר אותה שוב.';
      else if (m.retry) update = caller + ' קורא לך שוב, כי עוד לא ענית.';
      else if (m.repeat) update = caller + ' חזר על ההודעה שלו, כמו שביקשת.';
      else if (m.wait) update = 'אמרת "המתן". ' + caller + ' מחכה שתחזור אליו עם תשובה.';
      break;
    }
    return {
      waiting: true,
      key: e.id + ':' + s.log.length,
      update: update,
      caller: caller,
      situation: point.help || (caller + ' קורא לך ומחכה לתשובה.'),
      decision: !!point.reveal && point.options.length > 1,
      pattern: caller + ' כאן ' + scn.seat + ', [מה שאתה רוצה להגיד], עבור.',
      why: why,
      examples: examples,
      intents: intents,
      net: netOf(scn, caller), netLabel: netLabel(scn, netOf(scn, caller)),
      relay: !!e.relay,
      canSkip: canSkip(s)
    };
  }

  /* ---------- פענוח תרחיש ארוז ----------
   * tools/pack_scenarios.py מערבב את קובץ התרחיש כדי שהתשובות לא יהיו קריאות כטקסט.
   * זה לא הצפנה, רק הסתרה מעין סקרנית. האלגוריתם חייב להיות זהה בשני הצדדים. */
  function unpack(blob, id) {
    const b64 = String(blob).trim().replace(/^KK1:/, '');
    const bin = atob(b64);
    const key = new TextEncoder().encode('kodkod:' + id);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i) ^ key[i % key.length] ^ ((i * 31) & 255);
    return JSON.parse(new TextDecoder().decode(out));
  }

  return {
    unpack: unpack,
    normalize: normalize, tokenize: tokenize, buildLexicon: buildLexicon,
    parseMessage: parseMessage, matchOption: matchOption, hasTerm: hasTerm, clockLabel: clockLabel,
    createSession: createSession, historyOf: historyOf, submit: submit, skip: skip, canSkip: canSkip, helpFor: helpFor, waitCall: waitCall,
    codeHints: codeHints, isPlain: isPlain, sayPhrases: sayPhrases, pickOption: pickOption, knownWords: knownWords,
    vocabulary: vocabulary, snapWords: snapWords, soundKey: soundKey,
    currentPoint: currentPoint, netOf: netOf, netLabel: netLabel, defaultNet: defaultNet,
    MESSAGES: MESSAGES, PROCESS_PHRASES: PROCESS_PHRASES, NUMBER_WORDS: NUMBER_WORDS
  };
});
