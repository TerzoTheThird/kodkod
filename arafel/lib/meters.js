/* מדים נסתרים ומצב רוח (ניסוי, 3.12). מפרט סעיף 5, "מדים ונטיות"; המספרים מ-arafel-meters-questions.md (Maul אישר, סבבים 1-4).
 * קוד מחשב, לא AI. אותו זרע = אותה תוצאה.
 * מה כאן הצעה של Claude (לא נשאל עדיין): הספים של המצבים הכלליים (לחוץ / עייף / עצבני) בפונקציה mood,
 * וזה שכל אירוע בהדגמה חל על הדמות שנבחרה בערך המלא (בלי "חצי לשאר").
 */
(function (root) {
  'use strict';

  const NAMES = { stress: 'לחץ', fatigue: 'עייפות', relation: 'יחס אליך', confidence: 'ביטחון', morale: 'מורל מחלקה' };
  const REST = { stress: 20, fatigue: 10, relation: 60, confidence: 50, morale: 60 };
  const PLATOONS = ['p1', 'p2', 'p3', 'p4']; // רק למחלקות יש מורל

  // סבב 3: [לחץ, עייפות, יחס, ביטחון, מורל]
  const EVENTS = {
    contact:    { name: 'מגע עם האויב',              d: [15, 5, 0, 0, -3] },
    wounded:    { name: 'נפגע במחלקה (פצוע)',          d: [20, 0, 0, -5, -10] },
    killed:     { name: 'הרוג במחלקה',                 d: [35, 0, -5, -10, -20] },
    success:    { name: 'הצלחה',                       d: [-10, 0, 3, 10, 10] },
    failure:    { name: 'כישלון',                      d: [10, 0, -3, -10, -10] },
    meal:       { name: 'ארוחה / מנוחה מסודרת',        d: [-5, 0, 0, 0, 5] },
    clearOrder: { name: 'פקודה ברורה ובזמן',           d: [-5, 0, 3, 2, 0] },
    contradict: { name: 'פקודה שסותרת פקודה קודמת',    d: [5, 0, -5, 0, -3] },
    praise:     { name: 'שבח ממך',                     d: [-5, 0, 8, 5, 0] },
    scold:      { name: 'נזיפה ממך',                   d: [5, 0, -8, -5, 0] },
    ignored:    { name: 'התעלמת מהודעה שלו מעל שעה',  d: [5, 0, -5, 0, 0] },
    initYes:    { name: 'אישרת יוזמה שלו',             d: [0, 0, 10, 8, 0] },
    initNo:     { name: 'דחית יוזמה שלו',              d: [0, 0, -5, -3, 0] },
    risky:      { name: 'פקודה שהוא חושב שמסוכנת',     d: [10, 0, -5, 0, -5] },
    cmdrHit:    { name: 'מפקד המחלקה נפגע',            d: [30, 0, 0, 0, -25] },
    // נוסף 4.12 (פינוי פצועים, הצעה של Claude)
    medevacDone:    { name: 'הפצועים פונו',              d: [-5, 0, 2, 0, 5] },
    woundedWaiting: { name: 'פצועים מחכים לפינוי (חצי שעה)', d: [3, 0, -1, 0, -3] },
    // נוסף 6.12 (עזרה ראשונה ופינוי, הצעה של Claude): פצוע שמת כי לא טופל / לא פונה. היחס אליך יורד: הם יודעים שזה עליך
    diedOfWounds:   { name: 'פצוע מת מפצעיו בלי פינוי', d: [25, 0, -10, -10, -20] }
  };
  // שעה במשחק: [לחץ, עייפות, יחס, ביטחון, מורל]
  const HOURS = {
    moving: { name: 'שעה של תנועה / לחימה', d: [2, 6, 0, 0, -1] },
    awake:  { name: 'שעה ערה בלי לחימה',    d: [0, 2, 0, 0, 0] }
  };
  const KEYS = ['stress', 'fatigue', 'relation', 'confidence', 'morale'];
  // סבב 2: כל מד מתקרב חצי מהדרך למנוחה כל 6 שעות. בשעה: 1 - 0.5^(1/6)
  const PULL = 1 - Math.pow(0.5, 1 / 6);
  const LUCK = 0.1; // סבב 2: בערך הודעה 1 מ-10 במצב רוח אחר

  const clamp = function (x) { return Math.max(0, Math.min(100, x)); };

  function Meters(id, saved) {
    this.id = id;
    this.hasMorale = PLATOONS.indexOf(id) !== -1;
    this.m = Object.assign({}, REST);
    this.hour = 0;
    this.praises = []; // שעות של שבחים, לשבח שחוק
    this.log = [];
    if (saved) Object.assign(this, saved);
  }

  Meters.prototype.keys = function () { const h = this.hasMorale; return KEYS.filter(function (k) { return k !== 'morale' || h; }); };

  Meters.prototype._add = function (d, mult, label) {
    const self = this, ch = {};
    KEYS.forEach(function (k, i) {
      if (!d[i] || (k === 'morale' && !self.hasMorale)) return;
      const before = self.m[k];
      self.m[k] = clamp(before + d[i] * mult);
      const diff = Math.round(self.m[k] - before);
      if (diff) ch[k] = diff;
    });
    this.log.push({ hour: this.hour, what: label, ch: ch });
    return ch;
  };

  // אירוע מסבב 3. שבח שחוק (Maul, 3.12): שני לאותו אדם תוך 6 שעות = חצי, שלישי ואילך = אפס.
  Meters.prototype.event = function (key) {
    const e = EVENTS[key];
    let mult = 1, label = e.name;
    if (key === 'praise') {
      const h = this.hour;
      const recent = this.praises.filter(function (t) { return h - t < 6; }).length;
      mult = recent === 0 ? 1 : recent === 1 ? 0.5 : 0;
      this.praises.push(h);
      if (mult < 1) label += mult ? ' (שבח שני: חצי)' : ' (שבח שחוק: כלום)';
    }
    return this._add(e.d, mult, label);
  };

  // שעה עוברת: קודם חוזרים לאט למנוחה, ואז מה שקרה בשעה הזאת
  Meters.prototype.pass = function (kind) {
    this._drift(1);
    this.hour++;
    return this._add(HOURS[kind].d, 1, HOURS[kind].name);
  };

  Meters.prototype._drift = function (hours) {
    const self = this, f = 1 - Math.pow(1 - PULL, hours);
    this.keys().forEach(function (k) { self.m[k] += (REST[k] - self.m[k]) * f; });
  };

  // סבב 2: 6 שעות שינה = עייפות 20
  Meters.prototype.sleep = function () {
    this._drift(6);
    this.hour += 6;
    const before = Math.round(this.m.fatigue);
    this.m.fatigue = Math.min(this.m.fatigue, 20);
    this.log.push({ hour: this.hour, what: '6 שעות שינה', ch: { fatigue: Math.round(this.m.fatigue) - before } });
  };

  // בין קמפיינים (Maul): יחס ממשיך; לחץ ועייפות מתאפסים; ביטחון ומורל חוזרים חצי דרך
  Meters.prototype.newCampaign = function () {
    const m = this.m;
    m.stress = REST.stress; m.fatigue = REST.fatigue;
    m.confidence += (REST.confidence - m.confidence) / 2;
    m.morale += (REST.morale - m.morale) / 2;
    this.hour = 0; this.praises = [];
    this.log.push({ hour: 0, what: 'קמפיין חדש', ch: {} });
  };

  // מצב הרוח מהמדים, בלי מזל.
  // פרטר ("bn") וקיין ("intel"): לפי סבב 3 (Maul, 3.12).
  // לשאר: הצעה של Claude. עצבני = יחס מתחת ל-35; לחוץ = לחץ מעל 60; עייף = עייפות מעל 60; אחרת רגיל.
  Meters.prototype.mood = function () {
    const m = this.m;
    if (this.id === 'bn') {
      if (m.relation < 35) return 'angry';
      if (m.stress >= 40) return 'bossy'; // מעל 70 לא הוגדר; בינתיים נשאר בוסי
      return 'good';
    }
    if (this.id === 'intel') {
      if (m.relation < 35) return 'angry';
      if (m.stress > 60) return 'stressed';
      return 'good';
    }
    if (m.relation < 35) return 'angry';
    if (m.stress > 60) return 'stressed';
    if (m.fatigue > 60) return 'tired';
    return 'good';
  };

  // מצב הרוח של הודעה אחת: בערך 1 מ-10 יוצא מצב רוח אחר מתוך options (המצבים של הדמות)
  Meters.prototype.moodFor = function (r, options) {
    const base = this.mood();
    if (r() >= LUCK) return { mood: base, luck: false };
    const others = (options || []).filter(function (x) { return x !== base; });
    if (!others.length) return { mood: base, luck: false };
    return { mood: others[Math.floor(r() * others.length)], luck: true };
  };

  // ===== התנהגויות (סבב 4, Maul אישר 3.12) =====
  // נטייה (סבב 2): 1 = ×0.5, 3 = ×1, 5 = ×1.5. "inv" = הנטייה מקטינה (צייתנות: 5 = ×0.5).
  // מד: הצעה של Claude (לא נשאל): ×(1 + (מד − מנוחה) / 50), בין ×0.5 ל-×2. dir −1 = נמוך מגדיל.
  // הכל נחתך ל-5%-95% (סבב 2).
  const BEHAVIORS = {
    late:       { name: 'איחור בדיווח (10-30 דק\', רק כשלא במגע)', base: 0.15, tend: 'late', meters: [['fatigue', 1]] },
    exaggerate: { name: 'הגזמה בכמות האויב', base: 0.10, tend: 'panic', meters: [['stress', 1], ['morale', -1]] },
    location:   { name: 'טעות במיקום', base: 0.08, tend: 'errors', meters: [['fatigue', 1], ['stress', 1]] },
    count:      { name: 'טעות בספירה (±1-2)', base: 0.10, tend: 'errors', meters: [['stress', 1], ['fatigue', 1], ['morale', -1]] },
    initiative: { name: 'יוזמה (בכל שעה רגילה)', base: 0.05, tend: 'initiative', meters: [['relation', 1], ['confidence', 1], ['fatigue', -1]] },
    comment:    { name: 'מעיר לפני ביצוע (פקודה שנראית לו גרועה)', base: 0.60, meters: [['relation', -1], ['fatigue', 1], ['confidence', 1]] },
    refuse:     { name: 'מסרב ומעלה למג"ד (פקודה מסוכנת מדי)', base: 0.30, tend: 'obedience', inv: true, meters: [['stress', 1]], only: ['deputy'] },
    approve:    { name: 'מאשר יוזמה שלך', base: 0.50, tend: 'approve', meters: [['relation', 1]], only: ['bn'] },
    retreat:    { name: 'המחלקה נסוגה בלי פקודה (כל 10 דק\' במגע)', base: 0.10, tend: 'obedience', inv: true, meters: [['stress', 1]], only: PLATOONS, needLowMorale: true }
  };
  const TEND_NAME = { late: 'איחור', panic: 'פאניקה', errors: 'טעויות', initiative: 'יוזמה', obedience: 'צייתנות', approve: 'נכונות לאשר' };
  const QUALITY = { good: 1.3, plain: 1, vague: 0.7 }; // איכות ההצעה למג"ד: הצעה של Claude (Maul אישר את הרעיון)

  const tendMult = function (t, inv) { const x = 0.5 + (t - 1) * 0.25; return inv ? 2 - x : x; };
  const meterMult = function (v, k, dir) { return Math.max(0.5, Math.min(2, 1 + dir * (v - REST[k]) / 50)); };
  const r2 = function (x) { return Math.round(x * 100) / 100; };

  Meters.prototype.applies = function (key) {
    const b = BEHAVIORS[key];
    return !b.only || b.only.indexOf(this.id) !== -1;
  };

  // הסיכוי עכשיו + ממה הוא מורכב (להסבר בדף). tend = הנטיות של הדמות מהקובץ.
  Meters.prototype.chance = function (key, tend, o) {
    const b = BEHAVIORS[key], self = this, parts = [];
    o = o || {};
    if (b.needLowMorale && this.m.morale >= 20) return { p: 0, parts: [{ label: 'מורל ' + Math.round(this.m.morale) + ' (נבדק רק מתחת ל-20)', x: 0 }] };
    let p = b.base;
    if (b.tend) {
      const has = tend && tend[b.tend] != null, t = has ? tend[b.tend] : 3, x = tendMult(t, b.inv);
      parts.push({ label: TEND_NAME[b.tend] + ' ' + t + (has ? '' : ' (לא כתוב)'), x: r2(x) });
      p *= x;
    }
    b.meters.forEach(function (km) {
      const k = km[0];
      if (k === 'morale' && !self.hasMorale) return;
      const x = meterMult(self.m[k], k, km[1]);
      if (Math.abs(x - 1) > 0.01) parts.push({ label: NAMES[k] + ' ' + Math.round(self.m[k]), x: r2(x) });
      p *= x;
    });
    if (key === 'approve' && o.quality) { p *= QUALITY[o.quality]; if (o.quality !== 'plain') parts.push({ label: 'איכות ההצעה', x: QUALITY[o.quality] }); }
    return { p: Math.max(0.05, Math.min(0.95, p)), parts: parts };
  };

  // דיווח על אויב: הקוד מגריל טעויות ומשנה את הכרטיס **לפני** הכתיבה. הדמות לא ממציאה, היא טועה;
  // השומר בודק מול מה שהיא חושבת (הכרטיס החדש), והאמת נשמרת לתחקיר.
  // places = מקומות שאפשר להתבלבל איתם. (בעולם הזמני אין "משבצת סמוכה", אז כל מקום אחר.)
  Meters.prototype.distort = function (card, tend, r, places) {
    const f = Object.assign({}, card.facts), notes = [];
    const roll = function (key) { const c = this.chance(key, tend); return { hit: r() < c.p, c: c }; }.bind(this);
    const why = function (c) { return c.parts.filter(function (x) { return x.x !== 1; }).map(function (x) { return x.label; }).join(', '); };
    // במגע מדווחים מיד, אין איחור (Maul, 3.12). איחור רק בדיווח שלא במגע.
    let x = f.contact ? { hit: false } : roll('late');
    if (x.hit) {
      const d = 10 + Math.floor(r() * 21);
      if (f.minutesAgo) f.minutesAgo += d;
      notes.push({ key: 'late', text: 'הגיע באיחור של ' + d + ' דק\'', why: why(x.c) });
    }
    if (f.enemyCount) {
      x = roll('exaggerate');
      if (x.hit) {
        const before = f.enemyCount;
        f.enemyCount = Math.max(before + 1, Math.round(before * (1.5 + r() * 0.5)));
        notes.push({ key: 'exaggerate', text: 'הגזים: ' + before + ' → ' + f.enemyCount, why: why(x.c) });
      }
      x = roll('count');
      if (x.hit) {
        const before = f.enemyCount, d = (1 + Math.floor(r() * 2)) * (r() < 0.5 ? -1 : 1);
        f.enemyCount = Math.max(1, before + d);
        if (f.enemyCount !== before) notes.push({ key: 'count', text: 'טעה בספירה: ' + before + ' → ' + f.enemyCount, why: why(x.c) });
      }
    }
    if (f.enemyAt && places && places.length > 1) {
      x = roll('location');
      if (x.hit) {
        const others = places.filter(function (p) { return p !== f.enemyAt; });
        const before = f.enemyAt;
        f.enemyAt = others[Math.floor(r() * others.length)];
        notes.push({ key: 'location', text: 'טעה במיקום', from: before, to: f.enemyAt, why: why(x.c) });
      }
    }
    return { card: Object.assign({}, card, { facts: f }), notes: notes };
  };

  Meters.prototype.save = function () {
    return { m: this.m, hour: this.hour, praises: this.praises, log: this.log.slice(-60) };
  };

  root.ShomerMeters = { Meters: Meters, EVENTS: EVENTS, HOURS: HOURS, NAMES: NAMES, REST: REST, LUCK: LUCK, BEHAVIORS: BEHAVIORS, QUALITY: QUALITY };
})(typeof window !== 'undefined' ? window : globalThis);
