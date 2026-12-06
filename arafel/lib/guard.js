/* השומר (שלב 0, ניסוי). מפרט: arafel-spec.md, סעיף 9.
 *
 * מקבל טקסט שסוכן כתב ואת כרטיס העובדות שלו, ומחליט: עובר או נפסל, ולמה.
 * הכלל: כל עובדה בטקסט חייבת להיות בכרטיס, וכל עובדה בכרטיס חייבת להיות בטקסט.
 *
 *  קשר (radio):
 *    1. נוהל ואוצר מילים סגור: parseMessage של קודקוד (src/engine.js) כמו שהוא.
 *       מילה שאינה בכרטיס הקודים, בנוהל, במילון או ברשימת הקישור = פסילה.
 *    2. מען "קודקוד", הזדהות נכונה, "עבור" בסוף.
 *    3. קריאה חזרה: מפרקים את השידור לעובדות, והן חייבות להיות זהות לכרטיס.
 *  צ'אט (chat):
 *    1. סריקת ישויות: כל שם, מקום, יחידה ותפקיד שהעולם מכיר חייב להיות בכרטיס.
 *    2. מספרים: כל מספר חייב להיות בכרטיס.
 *    3. מילות מצב: פצוע, תחמושת, עייפות, תנועה, כיוון וכו' חייבות שדה מתאים בכרטיס.
 *    4. מקום לא מוכר: אחרי "לכיוון", "ליד", "באזור" חייב לבוא מקום מהעולם.
 *    5. כיסוי: כל עובדה בכרטיס נאמרה.
 */
(function (root) {
  'use strict';

  const REASONS = {
    PROCEDURE: 'שבירת נוהל',
    UNKNOWN_WORD: 'מילה שאינה בכרטיס הקודים, בנוהל או ברשימת המילים המותרות',
    BAD_TO: 'המען צריך להיות "קודקוד"',
    BAD_END: 'שידור של תחנה כפופה נגמר ב"עבור"',
    TOO_LONG: 'ארוך מדי: יותר משני משפטים בלי "עד כאן"',
    FACT_MISSING: 'עובדה מהכרטיס חסרה',
    FACT_EXTRA: 'עובדה שלא בכרטיס',
    FACT_WRONG: 'עובדה שונה ממה שבכרטיס',
    FACT_CONFLICT: 'אותה עובדה נאמרה בשני ערכים',
    ENTITY_NOT_IN_CARD: 'שם, מקום או יחידה שלא בכרטיס',
    NUMBER_NOT_IN_CARD: 'מספר שלא בכרטיס',
    STATUS_NOT_IN_CARD: 'מילת מצב שאין לה עובדה בכרטיס',
    UNKNOWN_PLACE: 'מקום שהעולם לא מכיר',
    LATIN: 'אותיות לועזיות',
    NOT_HEBREW: 'תווים שאינם עברית (ערבית, סמלים)',
    EMPTY: 'טקסט ריק',
    BAD_HEBREW: "ה' הידיעה לפני כינוי בקשר",
    GRAMMAR: 'צירוף שאינו ברשימת הצירופים המותרים בקשר'
  };

  // ---------- מילות מצב לצ'אט. כל קבוצה: צורות (בלי אותיות שימוש) ומה חייב להיות בכרטיס ----------
  const STATUS = {
    wounded: { words: 'פצוע פצועה פצועים פצועות נפגע נפגעה נפגעו נפגעים פגוע פגועים פציעה פציעות',
      ok: function (f) { return f.wounded > 0; } },
    killed: { words: 'הרוג הרוגה הרוגים נהרג נהרגה נהרגו חלל חללים מוות',
      ok: function (f) { return f.killed > 0; } },
    ammo: { words: 'תחמושת כדורים מחסניות תחמ"ש',
      ok: function (f) { return !!f.ammoLow; } },
    fatigue: { words: 'עייף עייפה עייפים עייפות מותש מותשת מותשים גמור גמורה גמורים סחוטים',
      ok: function (f, c) { return !!f.fatigueHigh || c.mood === 'tired'; } },
    morale: { words: 'מורל שבורים מיואשים',
      ok: function () { return false; } },
    mission: { words: 'משימה השלמנו הושלמה השלמתי סיימנו בוצעה ביצענו',
      ok: function (f) { return !!f.missionDone; } },
    movement: { words: 'נעים נע נעה נעות מתקדמים מתקדם מתקדמת מתקרבים מתקרב נסוגים נסוג נסוגו בורחים ברחו זזים עוברים מתקפלים התקדמו',
      ok: function (f) { return !!f.enemyMoveTo; } },
    direction: { words: 'צפונה דרומה מזרחה מערבה צפון דרום מזרח מערב צפוני דרומי מזרחי מערבי',
      ok: function () { return false; } }, // בפרוסה הזו אין כיוון בכרטיס. מקום עם כיוון בשם נתפס קודם כישות.
    contact: { words: 'יורים יורה ירי אש מגע נתקלנו נתקלים היתקלות קרב לחימה נלחמים תוקפים התקפה תקיפה מארב',
      ok: function (f) { return !!f.contact; } },
    enemy: { words: 'אויב מחבלים',
      ok: function (f) { return !!(f.contact || f.enemyAt || f.enemyCount || f.enemyType); } },
    tanks: { words: 'טנק טנקים שריון', ok: function (f) { return f.enemyType === 'tanks'; } },
    vehicles: { words: 'רכב רכבים ג\'יפ ג\'יפים משאית משאיות נגמ"ש נגמ"שים', ok: function (f) { return f.enemyType === 'vehicles'; } },
    infantry: { words: 'חי"ר רגלים', ok: function (f) { return f.enemyType === 'infantry'; } },
    medevac: { words: 'פינוי לפנות פנו מסוק אמבולנס חילוץ', ok: function (f) { return !!f.medevac; } },
    fire: { words: 'מרגמות סיוע ארטילריה פגזים תותחים הפגזה', ok: function (f) { return !!f.fireRequest; } },
    // "הכל בסדר", "שקט", "תקין": טענה על המצב הכללי. בפרוסה הזו אין לה שדה בכרטיס.
    overall: { words: 'בסדר תקין שקט בשליטה', ok: function () { return false; } },
    reinforce: { words: 'תגבורת תגבורות', ok: function () { return false; } },
    holding: { words: 'מחזיקים מחזיק מחזיקה מתבצרים', ok: function (f) { return !!f.holding; } },
    time: { words: 'דקות דקה שעה שעות שניות', ok: function (f) { return !!f.minutesAgo; } },
    // גודל במילים ("הרבה", "קבוצה קטנה") במקום מספר: לא מדויק, ולא בכרטיס (בכרטיס יש מספר)
    vagueSize: { words: 'קטן קטנה קטנים מעט בינוני בינונית גדול גדולה גדולים הרבה המון רבים', ok: function () { return false; } }
  };

  const NUM = {
    'אפס': 0, 'אחד': 1, 'אחת': 1, 'שניים': 2, 'שני': 2, 'שתיים': 2, 'שתי': 2, 'שלושה': 3, 'שלוש': 3, 'שלושת': 3,
    'ארבעה': 4, 'ארבע': 4, 'חמישה': 5, 'חמש': 5, 'שישה': 6, 'שש': 6, 'שבעה': 7, 'שבע': 7, 'שמונה': 8,
    'תשעה': 9, 'תשע': 9, 'עשרה': 10, 'עשר': 10, 'עשרים': 20, 'שלושים': 30, 'ארבעים': 40, 'חמישים': 50,
    'מאה': 100, 'חצי': 0.5, 'רבע': 0.25
  };

  const PREFIX = 'ובלמהשכ';
  const PLACE_WORDS = ['לכיוון', 'מכיוון', 'בכיוון', 'באזור', 'ליד', 'בסביבת', 'לעבר'];

  function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

  // מוריד עד שתי אותיות שימוש מתחילת המילה, אם מה שנשאר מוכר
  function stripPrefix(t, known) {
    if (known(t)) return t;
    if (t.length > 2 && PREFIX.indexOf(t[0]) !== -1) {
      if (known(t.slice(1))) return t.slice(1);
      if (t.length > 3 && PREFIX.indexOf(t[1]) !== -1 && known(t.slice(2))) return t.slice(2);
    }
    return null;
  }

  function create(W, K, dictionary) {
    const ENT = W.entities();
    const statusOf = new Map();
    Object.keys(STATUS).forEach(function (k) {
      STATUS[k].words.split(' ').forEach(function (w) { statusOf.set(K.normalize(w), k); });
    });

    // מילון נדב"ר: מילה -> משמעות (בשביל הקריאה חזרה)
    const dictMeaning = new Map();
    Object.keys(dictionary || {}).forEach(function (cat) {
      if (Array.isArray(dictionary[cat])) dictionary[cat].forEach(function (d) { dictMeaning.set(K.tokenize(d.word).join(' '), d.meaning); });
    });
    const callTokens = new Set(Object.keys(W.units).map(function (id) { return W.radioToken(W.units[id].callsign); }));
    const cardMeaning = new Map();
    Object.keys(W.card).forEach(function (kind) {
      W.card[kind].forEach(function (c) { cardMeaning.set(K.tokenize(c.word).join(' '), { kind: kind, meaning: c.meaning }); });
    });

    function reason(code, detail) { return { code: code, message: REASONS[code], detail: detail === undefined ? null : detail }; }

    function clean(text) {
      return String(text || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim().replace(/^["'״]+|["'״]+$/g, '').trim();
    }

    /* ================= קשר ================= */

    // "חץ 1" / "חץ אחת" / "חץ-1" -> "חץ1" ; "משנה קודקוד" -> "משנה_קודקוד"
    function canonRadio(text) {
      let t = text;
      Object.keys(W.units).forEach(function (id) {
        const cs = W.units[id].callsign;
        const m = /^(.*\S)\s+(\d+)$/.exec(cs);
        if (m) {
          const n = parseInt(m[2], 10);
          const words = Object.keys(NUM).filter(function (w) { return NUM[w] === n; }).concat([String(n)]);
          t = t.replace(new RegExp(escapeRe(m[1]) + '\\s*[-־]?\\s*(' + words.map(escapeRe).join('|') + ')(?=[\\s,.!?]|$)', 'g'), W.radioToken(cs));
        } else if (/\s/.test(cs)) {
          t = t.replace(new RegExp(escapeRe(cs), 'g'), W.radioToken(cs));
        }
      });
      return t;
    }

    // העובדות שהכרטיס אומר שצריך למסור בקשר
    function expectedRadio(f) {
      const e = {};
      ['contact', 'enemyCount', 'enemyAt', 'enemyMoveTo', 'enemyType', 'wounded', 'killed', 'ammoLow',
        'fatigueHigh', 'medevac', 'fireRequest', 'missionDone', 'holding'].forEach(function (k) {
        if (f[k] !== undefined && f[k] !== false && f[k] !== 0) e[k] = f[k];
      });
      if (f.enemyMoveTo) e.enemyMoving = true;
      return e;
    }

    // קריאה חזרה: גוף השידור -> עובדות
    function readBack(body, reasons) {
      const ex = {};
      const set = function (k, v) {
        if (Object.prototype.hasOwnProperty.call(ex, k) && ex[k] !== v) reasons.push(reason('FACT_CONFLICT', k + ': ' + ex[k] + ' / ' + v));
        else ex[k] = v;
      };
      let lastRole = 'enemyAt';
      const used = {}; // מספרים שכבר נספרו ככמות ("פרח אחד")
      // כמות של פרח/הרדוף: מספר לפני ("שני פרחים") או אחרי ("פרח אחד")
      const countAt = function (i, dflt) {
        const b = numVal(body[i - 1] || '');
        if (b !== null) return b;
        const a = numVal(body[i + 1] || '');
        if (a !== null) { used[i + 1] = true; return a; }
        return dflt;
      };
      for (let i = 0; i < body.length; i++) {
        if (used[i]) continue;
        const t = body[i], prev = body[i - 1];
        // צירופים מהמילון (שתי מילים): "חצי כבד", "נוזלים לבנים"
        const two = t + ' ' + (body[i + 1] || '');
        if (dictMeaning.has(two)) { reasons.push(reason('FACT_EXTRA', two + ' (' + dictMeaning.get(two) + ')')); i++; continue; }

        const c = cardMeaning.get(t);
        if (c) {
          if (c.kind === 'areas') {
            let role = prev === 'לכיוון' ? 'enemyMoveTo' : prev === 'עוגן' ? 'holding' : prev === 'שנית' ? lastRole : 'enemyAt';
            lastRole = role;
            set(role, c.meaning);
          } else if (c.kind === 'reports') { if (c.meaning !== 'holding') set(c.meaning, true); } // עוגן: המקום שאחריו הוא העובדה
          else if (c.meaning === 'wounded' || c.meaning === 'killed') { /* פרחים/הרדופים: מטופל למטה עם המספר */ }
          else if (c.meaning === 'infantry' || c.meaning === 'tanks') set('enemyType', c.meaning);
          // 'enemy' (מלוכלכים): אזכור של האויב, לא עובדה בפני עצמה
          if (c.meaning === 'wounded' || c.meaning === 'killed') set(c.meaning, countAt(i, null));
          continue;
        }
        if (dictMeaning.has(t)) {
          const m = dictMeaning.get(t);
          if (m === 'פצוע') set('wounded', countAt(i, 1));
          else if (m === 'הרוג') set('killed', countAt(i, 1));
          else if (m === 'אויב') { /* אזכור */ }
          else if (m === 'טנק') set('enemyType', 'tanks');
          else if (m === 'רכב') set('enemyType', 'vehicles');
          else if (m === 'חייל') set('enemyType', 'infantry');
          else if (m === 'תחמושת') { if (!ex.ammoLow) set('ammoLow', true); }
          else reasons.push(reason('FACT_EXTRA', t + ' (' + m + ')'));
          continue;
        }
        const n = numVal(t);
        if (n !== null) {
          // מספר לפני פרח/הרדוף הוא הכמות שלהם. כל מספר אחר הוא עובדה שלא בכרטיס.
          const next = body[i + 1];
          const nm = next && (dictMeaning.get(next) || (cardMeaning.get(next) || {}).meaning);
          if (nm === 'פצוע' || nm === 'הרוג' || nm === 'wounded' || nm === 'killed') continue;
          // מספר לפני מלוכלכים/כבדים/גלגלים/גפרורים: כמה אויבים
          if (next === 'מלוכלכים' || (W.enemyTypeWords || []).indexOf(next) !== -1) { set('enemyCount', n); continue; }
          reasons.push(reason('FACT_EXTRA', 'מספר: ' + t));
          continue;
        }
        // כינוי של תחנה אחרת בגוף השידור
        if (callTokens.has(t)) reasons.push(reason('FACT_EXTRA', 'תחנה: ' + t));
      }
      return ex;
    }

    function numVal(t) {
      if (/^\d+$/.test(t)) return parseInt(t, 10);
      if (Object.prototype.hasOwnProperty.call(NUM, t)) return NUM[t];
      if (t.length > 1 && t[0] === 'ו' && Object.prototype.hasOwnProperty.call(NUM, t.slice(1))) return NUM[t.slice(1)];
      return null;
    }

    /* ---------- צירופים מותרים בקשר ("קוביות") ----------
     * כל השידור (אחרי הזדהות ולפני "עבור") חייב להתחלק לצירופים מהרשימה ב-world.js
     * או לביטויי נוהל. מילה שנשארת לבד ("פרח עם אצלנו") = פסילה. */
    const SLOT = {
      'מקום': function (t) { const c = cardMeaning.get(t); return !!c && c.kind === 'areas'; },
      'מספר': function (t) { return numVal(t) !== null; },
      'סוג': function (t) { return (W.enemyTypeWords || []).indexOf(t) !== -1; }
    };
    function compile(src) {
      return src.trim().split(/\s+/).map(function (part) {
        const opt = /\?$/.test(part); part = part.replace(/\?$/, '');
        const m = /^\{(.+)\}$/.exec(part);
        return { opt: opt, slot: m ? m[1] : null, alts: m ? null : part.split('|') };
      });
    }
    const PHRASES = (W.radioPhrases || []).map(compile)
      .concat(K.PROCESS_PHRASES.map(function (p) { return K.tokenize(p).map(function (w) { return { opt: false, slot: null, alts: [w] }; }); }));

    // כל המקומות שבהם הצירוף יכול להיגמר, אם הוא מתחיל ב-i
    function ends(el, k, b, i) {
      if (k === el.length) return [i];
      const e = el[k], out = [];
      const t = b[i];
      if (t !== undefined && (e.slot ? SLOT[e.slot](t) : e.alts.indexOf(t) !== -1)) out.push.apply(out, ends(el, k + 1, b, i + 1));
      if (e.opt) out.push.apply(out, ends(el, k + 1, b, i));
      return out;
    }

    // מחלק את הגוף לצירופים. מחזיר null אם הצליח, אחרת את המקום שבו נתקע
    function grammar(b) {
      const reach = [true];
      for (let i = 0; i < b.length; i++) {
        if (!reach[i]) continue;
        PHRASES.forEach(function (el) { ends(el, 0, b, i).forEach(function (j) { if (j > i) reach[j] = true; }); });
      }
      if (reach[b.length]) return null;
      let far = 0; for (let i = 0; i <= b.length; i++) if (reach[i]) far = i;
      return b.slice(far, far + 3).join(' ');
    }

    function checkRadio(text, card) {
      const reasons = [];
      const speaker = W.radioToken(W.units[card.speaker].callsign);
      const scn = W.scenarioFor(card.speaker, dictionary);
      const canon = canonRadio(text);
      if (/[A-Za-z]{2,}/.test(canon)) reasons.push(reason('LATIN'));
      const p = K.parseMessage(canon, { scenario: scn, speaker: speaker });
      p.errors.forEach(function (e) {
        if (e.code === 'UNKNOWN_WORD') reasons.push(reason('UNKNOWN_WORD', e.detail));
        else reasons.push(reason('PROCEDURE', e.message + (e.detail ? ' (' + JSON.stringify(e.detail) + ')' : '')));
      });
      const playerTok = W.radioToken(W.units[card.to].callsign);
      if (p.from && p.to !== playerTok) reasons.push(reason('BAD_TO', p.to));
      if (p.end && p.end !== 'עבור') reasons.push(reason('BAD_END', p.end));
      const sentences = clean(text).split(/[.!?]/).filter(function (s) { return s.trim(); }).length;
      if (sentences > 2 && p.body.join(' ').indexOf('עד כאן') === -1) reasons.push(reason('TOO_LONG', sentences + ' משפטים'));

      // קריאה חזרה (גם אם יש מילה לא מוכרת: רוצים לראות את כל הבעיות)
      const body = p.body.filter(function (t) { return t !== speaker; });
      const stuck = grammar(body);
      if (stuck !== null) reasons.push(reason('GRAMMAR', stuck));
      const ex = readBack(body, reasons);
      const exp = expectedRadio(card.facts);
      Object.keys(exp).forEach(function (k) {
        if (!Object.prototype.hasOwnProperty.call(ex, k)) reasons.push(reason('FACT_MISSING', k));
        else if (ex[k] !== exp[k]) reasons.push(reason('FACT_WRONG', k + ': ' + ex[k] + ' במקום ' + exp[k]));
      });
      Object.keys(ex).forEach(function (k) {
        if (!Object.prototype.hasOwnProperty.call(exp, k)) reasons.push(reason('FACT_EXTRA', k + ': ' + ex[k]));
      });
      return { ok: reasons.length === 0, reasons: reasons, facts: ex, parse: { to: p.to, from: p.from, end: p.end, body: p.body, warnings: p.warnings.map(function (w) { return w.code; }) } };
    }

    /* ================= צ'אט ================= */

    function allowedPlaces(f) {
      return [f.enemyAt, f.enemyMoveTo, f.holding].filter(Boolean);
    }

    function checkChat(text, card) {
      const reasons = [];
      const f = card.facts;
      let s = ' ' + K.normalize(clean(text)) + ' ';
      if (!s.trim()) return { ok: false, reasons: [reason('EMPTY')] };
      // לועזית מותרת בצ'אט (Maul, 1.12): למשל איטלקית של סקונדו. בקשר לא, כי אוצר המילים סגור.
      const odd = s.match(/[^א-ת0-9A-Za-zÀ-ÿ\s'"%]/g);
      if (odd) reasons.push(reason('NOT_HEBREW', odd.join('')));

      // 1. סריקת ישויות. כל ישות שנמצאה מוחלפת בסימן, כדי שהמספר ב"חץ 1" לא ייספר כמספר.
      const mentions = [];
      ENT.forEach(function (e, idx) {
        if (e.code && e.common) return;
        let base = K.normalize(e.text);
        if (base[0] === 'ה' && base.length > 3) base = base.slice(1);
        const re = new RegExp(' ([' + PREFIX + ']{0,3})' + escapeRe(base) + '(?= )', 'g');
        s = s.replace(re, function (all, pre) {
          mentions.push(e);
          // "הקודקוד", "החץ 2": ה' הידיעה לפני כינוי בקשר היא שגיאה (הערה של Maul בדירוג, 30.11)
          if (e.kind === 'unit' && W.units[e.id].callsign === e.text && /ה$/.test(pre)) reasons.push(reason('BAD_HEBREW', pre + e.text));
          return ' §' + idx + '§';
        });
      });
      const okPlaces = allowedPlaces(f);
      const okUnits = [card.speaker, card.to];
      const seen = {};
      mentions.forEach(function (e) {
        const ok = e.kind === 'place' ? okPlaces.indexOf(e.id) !== -1 : e.kind === 'unit' ? okUnits.indexOf(e.id) !== -1 : false;
        if (!ok && !seen[e.text]) { seen[e.text] = 1; reasons.push(reason('ENTITY_NOT_IN_CARD', e.text)); }
      });

      const tokens = s.trim().split(' ').map(function (t) { return t.replace(/^"+|"+$/g, ''); }).filter(Boolean);
      const okNums = [f.wounded, f.killed, f.minutesAgo, f.enemyCount].filter(function (x) { return x; });
      const nums = [];
      const hit = {};
      for (let i = 0; i < tokens.length; i++) {
        const t = tokens[i];
        if (/^§\d+§$/.test(t)) continue;
        // 2. מספרים (ספרות או מילים, גם עם ו' החיבור)
        const nm = /^\d+$/.test(t) ? parseInt(t, 10) : (function () {
          const w = stripPrefix(t, function (x) { return Object.prototype.hasOwnProperty.call(NUM, x); });
          return w === null ? null : NUM[w];
        })();
        if (nm !== null) {
          nums.push(nm);
          if (okNums.indexOf(nm) === -1) reasons.push(reason('NUMBER_NOT_IN_CARD', t));
          continue;
        }
        if (/\d/.test(t)) { reasons.push(reason('NUMBER_NOT_IN_CARD', t)); continue; }
        // "הכל/הכול" + מילה: סיכום של המצב ("הכל טוב", "הכול רגוע")
        if ((t === 'הכל' || t === 'הכול') && tokens[i + 1] && !/^§/.test(tokens[i + 1])) reasons.push(reason('STATUS_NOT_IN_CARD', t + ' ' + tokens[i + 1]));
        // 3. מילות מצב
        const w = stripPrefix(t, function (x) { return statusOf.has(x); });
        if (w !== null) {
          const k = statusOf.get(w);
          hit[k] = true;
          if (!STATUS[k].ok(f, card)) reasons.push(reason('STATUS_NOT_IN_CARD', t));
        }
        // 4. אחרי מילת מקום חייב לבוא מקום מוכר
        if (t === 'לכיוון' || t === 'לעבר') hit.toward = true;
        if (PLACE_WORDS.indexOf(t) !== -1) {
          const nx = tokens[i + 1] || '';
          const isPlace = /^§\d+§$/.test(nx) && ENT[parseInt(nx.slice(1), 10)].kind === 'place';
          const isDir = stripPrefix(nx, function (x) { return statusOf.get(x) === 'direction'; }) !== null;
          if (!isPlace && !isDir) reasons.push(reason('UNKNOWN_PLACE', t + ' ' + nx));
        }
      }

      // 5. כיסוי: כל עובדה בכרטיס נאמרה
      const said = function (placeId) { return mentions.some(function (e) { return e.kind === 'place' && e.id === placeId; }); };
      const need = [];
      if (f.contact && !(hit.contact || hit.enemy)) need.push('contact');
      ['enemyAt', 'enemyMoveTo', 'holding'].forEach(function (k) { if (f[k] && !said(f[k])) need.push(k); });
      if (f.enemyMoveTo && !hit.movement && !hit.toward) need.push('enemyMoving');
      if (f.enemyCount && nums.indexOf(f.enemyCount) === -1) need.push('enemyCount');
      if (f.enemyType && !hit[f.enemyType]) need.push('enemyType');
      if (f.wounded && !hit.wounded) need.push('wounded');
      if (f.killed && !hit.killed) need.push('killed');
      if (f.ammoLow && !hit.ammo) need.push('ammoLow');
      if (f.fatigueHigh && !hit.fatigue) need.push('fatigueHigh');
      if (f.medevac && !hit.medevac) need.push('medevac');
      if (f.fireRequest && !hit.fire) need.push('fireRequest');
      if (f.missionDone && !hit.mission) need.push('missionDone');
      if (f.holding && !hit.holding && !said(f.holding)) need.push('holding');
      if (f.minutesAgo && !hit.time) need.push('minutesAgo');
      need.forEach(function (k) { reasons.push(reason('FACT_MISSING', k)); });

      return { ok: reasons.length === 0, reasons: reasons, mentions: mentions.map(function (e) { return e.text; }) };
    }

    function check(text, card) {
      if (!clean(text)) return { ok: false, reasons: [reason('EMPTY')] };
      return card.channel === 'radio' ? checkRadio(clean(text), card) : checkChat(text, card);
    }

    // הסיבות בעברית, בשביל ניסיון נוסף של הסוכן
    function explain(res) {
      return res.reasons.map(function (r) { return '- ' + r.message + (r.detail ? ': ' + (typeof r.detail === 'string' ? r.detail : JSON.stringify(r.detail)) : ''); }).join('\n');
    }

    return { check: check, explain: explain, canonRadio: canonRadio };
  }

  root.ShomerGuard = { create: create, REASONS: REASONS, STATUS: STATUS };
})(typeof window !== 'undefined' ? window : globalThis);
