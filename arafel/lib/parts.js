/* מחולל צ'אט מחלקים (הדגמה, 30.11). שאלה של Maul: האם ניסוחים מתבניות יתחילו להישמע אותו דבר?
 * שלושה דברים נגד חזרה:
 *   1. חלקים: לכל עובדה כמה ניסוחים, ובנוסף פתיחה וסגירה. הקוד מרכיב.
 *   2. סגנון לכל דמות: פתיחות, סגירות וניסוחים מועדפים משלה.
 *   3. זיכרון: הדמות לא חוזרת על ניסוח שאמרה בהודעות האחרונות.
 * ===== כל הניסוחים כאן זמניים (Claude). את הנוסח האמיתי כותב Maul. =====
 * {P} = מקום, {N} = מספר, {X} = שם עצם לאויב, {M} = דקות. [ז/נ] = זכר/נקבה לפי הדמות.
 */
(function (root) {
  'use strict';

  const MASC = { 1: 'אחד', 2: 'שני', 3: 'שלושה', 4: 'ארבעה', 5: 'חמישה' };

  const PARTS = {
    contact: ['יש מגע עם האויב ב{P}', 'נתקלנו באויב ב{P}', 'יורים עלינו מ{P}', 'פתחו עלינו באש מ{P}', 'אנחנו בקרב ב{P}', 'יש לנו מגע ב{P}', 'האויב ב{P}, יש מגע'],
    enemyAt: ['האויב ב{P}', 'יש אויב ב{P}', 'זיהינו אויב ב{P}', 'יש להם כוח ב{P}'],
    count: ['אני [רואה/רואה] {N} {X}', 'הם {N} {X}', '[סופר/סופרת] {N} {X}', 'זיהיתי {N} {X}', 'יש שם {N} {X}', '{N} {X}'],
    noun: { none: ['מחבלים', 'אויבים', 'חמושים'], tanks: ['טנקים'], vehicles: ['רכבים'], infantry: ['מחבלים', 'חמושים'] },
    time: ['זה התחיל לפני {M} דקות', 'כבר {M} דקות', 'התחיל לפני {M} דקות', 'מלפני {M} דקות'],
    wounded1: ['יש לנו פצוע אחד', 'פצוע אחד אצלנו', 'יש פצוע אחד', 'נפגע אחד אצלנו'],
    woundedN: ['יש לנו {N} פצועים', '{N} פצועים אצלנו', 'יש {N} פצועים'],
    ammo: ['התחמושת נמוכה', 'אנחנו נמוכים בתחמושת', 'התחמושת מתחילה להיגמר'],
    fatigue: ["החבר'ה עייפים מאוד", 'הכוח מותש', "החבר'ה גמורים"],
    mission: ['המשימה הושלמה', 'השלמנו את המשימה', 'סיימנו את המשימה', 'המשימה בוצעה'],
    holding: ['מחזיקים ב{P}', 'אנחנו מחזיקים ב{P}', 'מתבצרים ב{P}']
  };

  // סגנון לכל דמות (זמני): פתיחות, סגירות, ואיך מחברים משפטים
  const VOICE = {
    p1: { open: ['המפקד,', 'קודקוד,', 'עדכון:', ''], close: ['מחכה להנחיות.', 'אעדכן.', 'ממשיך לעקוב.', ''], join: '. ' },
    p2: { open: ['קודקוד.', '', 'עדכון.'], close: ['', 'מעדכנת.', 'ממתינה.'], join: '. ' },
    p3: { open: ['המפקד!', 'קודקוד, דחוף!', 'המפקד, תקשיב,', ''], close: ['מה עושים?', 'תגיד לי מה לעשות.', 'מחכה לך.', ''], join: ', ' },
    deputy: { open: ['קודקוד,', 'עדכון:', ''], close: ['', 'מחכה להנחיות.'], join: '. ' }
  };

  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  // זיכרון לכל דמות: אילו ניסוחים נאמרו לאחרונה
  function Memory(size) { this.size = size || 3; this.used = {}; }
  Memory.prototype.pick = function (who, part, list, r) {
    const key = who + ':' + part;
    const recent = this.used[key] || (this.used[key] = []);
    const keep = Math.min(this.size, list.length - 1); // לא חוסמים את כולם
    const blocked = keep > 0 ? recent.slice(-keep) : []; // slice(-0) מחזיר הכל: ברשימה של אחד לא חוסמים
    const fresh = list.map(function (_, i) { return i; }).filter(function (i) { return blocked.indexOf(i) === -1; });
    const i = fresh[Math.floor(r() * fresh.length)];
    recent.push(i);
    return list[i];
  };

  function fill(s, gen, vars) {
    // ב/ל/כ לפני מקום שמתחיל ב-ה': "במוצב", לא "בהמוצב" (4.12)
    if (vars.P && vars.P.charAt(0) === 'ה') s = s.replace(/([בלכ])\{P\}/g, '$1' + vars.P.slice(1));
    return s.replace(/\[([^/\]]*)\/([^\]]*)\]/g, function (_, m, f) { return gen === 'f' ? f : m; })
      .replace(/\{(\w)\}/g, function (_, k) { return vars[k]; });
  }

  // voice (לא חובה): קול מבחוץ, למשל מ-ghouls.js. who (לא חובה): מפתח לזיכרון.
  function compose(W, card, mem, seed, voice, who) { return composeFull(W, card, mem, seed, voice, who).text; }

  // text = ההודעה המלאה. facts = רק משפטי העובדות: את זה השומר בודק (Maul, 1.12).
  // segs = ההודעה בחלקים (פתיחה, כל משפט עובדה, סגירה), כדי ש-Maul יסמן כל חלק טוב / לא טוב.
  // skip (לא חובה): תבניות עובדה שסומנו "לא טוב" (מפתח: 'part|tpl'). אם כולן סומנו, משתמשים בכולן.
  // ביטויים: הוסרו מההודעות (Maul, 2.12). נשארים בקובץ הדמויות.
  function composeFull(W, card, mem, seed, voice, who, skip) {
    const r = rng(seed), f = card.facts;
    who = who || card.speaker;
    const v = voice || VOICE[who] || VOICE.p1;
    const gen = v.gender || (W.units[card.speaker] || {}).gender || 'm';
    const P = function (id) { return W.places[id].name; };
    const pick = function (part, list) {
      const ok = skip ? list.filter(function (t) { return !skip.has(part + '|' + t); }) : list;
      return mem.pick(who, part, ok.length ? ok : list, r);
    };
    const fact = function (part, list, vars) {
      const tpl = pick(part, list);
      return { kind: 'fact', part: part, tpl: tpl, text: fill(tpl, gen, vars || {}) };
    };
    const S = [];
    if (f.contact) S.push(fact('contact', PARTS.contact, { P: P(f.enemyAt) }));
    else if (f.enemyAt) S.push(fact('enemyAt', PARTS.enemyAt, { P: P(f.enemyAt) })); // בלי מגע (קצין מודיעין). נוסף 4.12
    const rest = [];
    if (f.enemyCount) rest.push(fact('count', PARTS.count, { N: f.enemyCount, X: pick('noun', PARTS.noun[f.enemyType || 'none']) }));
    if (f.minutesAgo) rest.push(fact('time', PARTS.time, { M: f.minutesAgo }));
    if (f.wounded) rest.push(f.wounded === 1 ? fact('wounded1', PARTS.wounded1) : fact('woundedN', PARTS.woundedN, { N: MASC[f.wounded] || f.wounded }));
    if (f.ammoLow) rest.push(fact('ammo', PARTS.ammo));
    if (f.fatigueHigh) rest.push(fact('fatigue', PARTS.fatigue));
    if (f.missionDone) rest.push(fact('mission', PARTS.mission));
    if (f.holding) rest.push(fact('holding', PARTS.holding, { P: P(f.holding) }));
    // הסדר של השאר משתנה
    for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = rest[i]; rest[i] = rest[j]; rest[j] = t; }
    const body = S.concat(rest);
    const end = card.mood === 'panic' ? '!' : '.';
    const open = pick('open', v.open);
    const close = pick('close', v.close);
    const segs = [];
    if (open) segs.push({ kind: 'open', text: open }, ' ');
    body.forEach(function (x, i) { if (i) segs.push(v.join); segs.push(x); });
    segs.push(end);
    if (close) segs.push(' ', { kind: 'close', text: close });
    const str = function (x) { return typeof x === 'string' ? x : x.text; };
    return {
      text: segs.map(str).join(''),
      facts: body.map(str).join(v.join) + end,
      segs: segs
    };
  }

  // כמה הודעות שונות אפשר לקבל לכרטיס הזה (בערך: מכפלת האפשרויות)
  function combos(card, voice) {
    const f = card.facts, v = voice || VOICE[card.speaker] || VOICE.p1;
    let n = v.open.length * v.close.length, k = 0;
    if (f.contact) n *= PARTS.contact.length;
    if (f.enemyCount) { n *= PARTS.count.length * PARTS.noun[f.enemyType || 'none'].length; k++; }
    if (f.minutesAgo) { n *= PARTS.time.length; k++; }
    if (f.wounded) { n *= (f.wounded === 1 ? PARTS.wounded1 : PARTS.woundedN).length; k++; }
    if (f.ammoLow) { n *= PARTS.ammo.length; k++; }
    if (f.fatigueHigh) { n *= PARTS.fatigue.length; k++; }
    if (f.missionDone) { n *= PARTS.mission.length; k++; }
    if (f.holding) { n *= PARTS.holding.length; k++; }
    for (let i = 2; i <= k; i++) n *= i; // סדרים
    return n;
  }

  root.ShomerParts = { compose: compose, composeFull: composeFull, combos: combos, Memory: Memory, PARTS: PARTS, VOICE: VOICE };
})(typeof window !== 'undefined' ? window : globalThis);
