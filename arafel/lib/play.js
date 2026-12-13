/* תרחיש בדיקה קצר: "לכבוש את כפר נטע" (ניסוי, 4.12). Maul ביקש: לשחק עם כל המ"מים וכל הדמויות, ולראות איפה דברים משתבשים.
 * מחבר את כל מה שנבנה: מבין הקלט, המדים, ההתנהגויות, הקולות של הדמויות, השומר.
 *
 * ===== זמני (Claude), לא תוכן של Maul =====
 *   המפה (זמני תנועה), האויב (כמה ואיפה), חוקי הקרב, וכל הטקסטים ב-TXT (אישורים, הערות, הודעות מג"ד).
 *   המטרה היא למצוא תקלות, לא לאזן משחק.
 * קוד מחשב, לא AI (חוץ ממבין הקלט, ורק אם מסמנים).
 */
(function (root) {
  'use strict';

  // ===== מפה: דקות הליכה בין מקומות (זמני) =====
  const EDGES = [['bayit', 'rimon', 20], ['rimon', 'tapuach', 25], ['rimon', 'agas', 30], ['tapuach', 'shazif', 20], ['agas', 'shazif', 20], ['tapuach', 'agas', 25]];
  const GRAPH = {};
  EDGES.forEach(function (e) { (GRAPH[e[0]] = GRAPH[e[0]] || {})[e[1]] = e[2]; (GRAPH[e[1]] = GRAPH[e[1]] || {})[e[0]] = e[2]; });
  // avoid = מקום לא לעבור בו ("תעקוף את הוואדי"). אין דרך = null
  function path(from, to, avoid) { // דייקסטרה קטן
    const d = {}, prev = {}, q = Object.keys(GRAPH).filter(function (n) { return n !== avoid || n === to || n === from; });
    q.forEach(function (n) { d[n] = Infinity; }); d[from] = 0;
    while (q.length) {
      q.sort(function (a, b) { return d[a] - d[b]; });
      const n = q.shift();
      if (d[n] === Infinity) break;
      Object.keys(GRAPH[n]).forEach(function (m) { if (m === avoid && m !== to) return; if (d[n] + GRAPH[n][m] < d[m]) { d[m] = d[n] + GRAPH[n][m]; prev[m] = n; } });
    }
    if (from !== to && !(d[to] < Infinity)) return null;
    const p = [];
    for (let n = to; n && n !== from; n = prev[n]) p.unshift(n);
    return p;
  }

  // ===== טקסטים זמניים =====
  const TXT = {
    mission: 'המשימה שלכם: לכבוש את כפר נטע. לפי המודיעין יש אויב בכפר וגם בואדי סלע. תעדכנו.',
    ack: {
      move: ['זזים ל{P}.', 'יוצאים ל{P}.', 'בדרך ל{P}.'],
      attack: ['מתחילים התקפה על {P}.', 'יוצאים להתקפה על {P}.'],
      hold: ['מחזיקים ב{P}.', 'נשארים ב{P}.'],
      withdraw: ['נסוגים ל{P}.', 'חוזרים ל{P}.'],
      fire: ['אש על {P}.', 'יורים על {P}.'],
      rest: ['נחים.', 'מתארגנים ונחים.'],
      cancel: ['עוצרים.', 'עצרנו.'],
      praise: ['תודה.', '🙏'],
      scold: ['מובן.', 'הבנתי.'],
      report: []
    },
    arrived: 'הגענו ל{P}.',
    comment: 'הם יותר מאיתנו שם. אתה בטוח? מבצע.',
    commentRisky: 'זה מסוכן. מבצע, אבל שתדע.',
    retreat: 'אנחנו לא מחזיקים מעמד, נסוגים למוצב!',
    // האויב (11.12, זמני, Claude)
    attacked: 'מתקיפים אותנו ב{P}! מחזיקים.', attackedP4: 'מתקיפים אותנו ב{P}! אנחנו לא כוח לוחם, נסוגים למוצב.',
    repelled: 'הדפנו את ההתקפה על {P}. מחזיקים.', approach: 'רואים כוח אויב מתקרב אלינו, בערך {N}. כמה דקות והם פה.',
    reinf: 'האויב מקבל תגבורת ב{P}. בערך {N} נוספים.', foeMortar: 'נופלות עלינו פצצות מרגמה!',
    lost: '{P} חזר לידי האויב. תחזירו אותו.',
    friendly: 'אש עלינו! לעצור את המרגמות!',
    relayed: 'העברתי.',
    notOrder: '?',
    busyFire: 'אנחנו לא ב{P}, אנחנו ב{AT}.',
    deputyNudge: 'קום כבר',
    bnApprove: 'מאושר.',
    bnDeny: 'לא מאושר. תמשיכו במשימה.',
    bnWin: 'כל הכבוד. הכפר שלנו.',
    win: 'כפר נטע נכבש.',
    // שאלות מידע (זמני)
    missionAll: 'המשימה: לכבוש את כפר נטע.',
    task: { cover: 'אנחנו מחפים על {P}.', observe: 'אנחנו בתצפית על {P}.', none: 'אין לנו משימה כרגע. אנחנו ב{AT}.', move: 'אנחנו בדרך ל{P}.', attack: 'אנחנו תוקפים את {P}.', hold: 'אנחנו מחזיקים ב{P}.', withdraw: 'אנחנו נסוגים ל{P}.', rest: 'אנחנו נחים ב{AT}.', fight: 'אנחנו בקרב ב{P}.', contact: 'אנחנו במגע מול {P}, מחכים לפקודה.' },
    noEnemySeen: 'לא רואים אויב מכאן.',
    called: 'כן?',
    // פקודות חדשות (זמני, 4.12)
    faster: 'מגבירים קצב.', slower: 'מאטים, מתקדמים בזהירות.', notMoving: 'אנחנו לא בתנועה כרגע.',
    coverGo: 'זזים ל{POS} לחפות על {P}.', coverHere: 'מחפים על {P}.', coverWho: '{T} לא בקרב. לחפות על איפה?',
    observeGo: 'יוצאים לתצפית על {P}, מ{POS}.', observeHere: 'מתצפתים על {P}.', observeNone: 'מתצפית: אין אויב ב{P}.',
    medevac: 'מפנים את הפצועים.', medevacNone: 'אין לנו פצועים.', medevacDone: 'הפצועים פונו.',
    // עזרה ראשונה ופינוי (6.12, זמני Claude)
    care: {
      aidGo: 'החובש מטפל בפצועים.', aidFight: 'החובש מטפל תחת אש. שני לוחמים יורדים מהקו עד שיסיים.', aidDone: 'החובש סיים: כל הפצועים הקשים קיבלו טיפול. הם עדיין צריכים פינוי.',
      aidNone: 'אין לנו פצועים קשה. הקלים חבושים.', aidAll: 'החובש כבר טיפל בכל הפצועים הקשים. צריך לפנות אותם.',
      severe: 'יש לנו {N} פצועים קשה. צריך פינוי.', severe1: 'יש לנו פצוע קשה. צריך פינוי.',
      worse: 'פצוע קשה מידרדר. צריך פינוי עכשיו!', worseNoAid: 'פצוע קשה מידרדר, החובש עוד לא הגיע אליו. צריך טיפול ופינוי!',
      died: 'איבדנו פצוע. לא הספקנו לפנות אותו.', bnDied: 'שמעתי שאיבדתם פצוע בלי פינוי. אני לא רוצה לשמוע את זה שוב.',
      carry: 'מפנים {N} פצועים למוצב. {C} לוחמים סוחבים אלונקות, יחזרו בעוד {M} דקות.', walk: 'הפצועים הקלים הולכים למוצב לבד.', noCarriers: 'אין לנו מספיק אנשים לסחוב אלונקות. צריך רכב פינוי.',
      atBase: 'הפצועים כבר במוצב, מטופלים.', already: 'כבר מפנים.', arrivedAid: 'הפצועים הגיעו לתאג"ד במוצב.', carriersBack: 'הסוחבים חזרו. כולם בקו.', diedOnWay: 'פצוע מת בדרך למוצב.',
      evacOk: 'מאושר. רכב פינוי יוצא ל{U}, יגיע בעוד {M} דקות. צריך שטח בלי אש באיסוף.', evacLight: 'יש לכם רק פצועים קל. תפנו ברגל.', evacNone: 'אין דיווח על פצועים.', evacAlready: 'רכב פינוי כבר בדרך ל{U}.',
      evacWait: 'רכב הפינוי מחכה מאחור, לא נכנס לשטח באש. תנתקו מגע או תחפו.', evacPicked: 'רכב הפינוי אסף את הפצועים. תודה.',
      // רכב או מסוק (Maul, 7.12). רכב = על הדרכים, מסוק = מהיר, אחד בלבד, לא נוחת באש. זמני, Claude
      evacRoute: ' נוסע דרך {R}.', evacHint: ' אם צריך מהר יותר, תבקש מסוק.',
      heliOk: 'מאושר. מסוק יוצא ל{U}, נוחת בעוד {M} דקות. צריך שטח פתוח בלי אש לנחיתה.', heliBusy: 'המסוק בגיחה אחרת, יתפנה ב-{T}. שולח רכב במקום.',
      heliWait: 'המסוק מעל, לא נוחת באש. תנתקו מגע ואז הוא נוחת.', heliPicked: 'המסוק אסף את הפצועים, בדרך לבית חולים.',
      // הצעות (6.12): סקונדו שם לב לפצועים קשה, פרטר כשפצוע מידרדר. "כן" = מזמינים רכב פינוי
      offerEvac: '{U}: {N}. להזמין רכב פינוי מפרטר? או שיפנו ברגל.', bnOffer: '{U}, שמעתי שיש לכם פצוע קשה שמידרדר. אני שולח רכב פינוי?',
      noMed: 'נגמר הציוד הרפואי. החובש לא יכול לטפל. צריך אספקה או פינוי.', stretchBack: 'הסוחבים חזרו מהמוצב, והביאו איתם קצת מים ותחמושת.'
    },
    // אספקה (Maul, 6.12: "דרך להעביר אספקה"). זמני, Claude
    sup: {
      go: 'סגור. משאית אספקה יוצאת מהמוצב ל{U}: תחמושת, מים וציוד רפואי. תגיע בעוד {M} דקות. לא פורקים תחת אש.',
      base: 'אנחנו במוצב. מתחמשים וממלאים מים, {M} דקות.', full: '{U} מלאים. אין צורך באספקה כרגע.', fullAll: 'כולם מלאים. אין צורך באספקה כרגע.',
      already: 'משאית אספקה כבר בדרך ל{U}.', wait: 'משאית האספקה מחכה מאחור, לא נכנסת לשטח באש.', arrived: 'הגיעה אספקה: תחמושת, מים וציוד רפואי. אנחנו מלאים.',
      carryGo: 'שולחים {C} לוחמים להביא תחמושת ומים מהמוצב. יחזרו בעוד {M} דקות.', carryNo: 'אין לנו מספיק אנשים לשלוח. צריך משאית.',
      carryBack: 'הנושאים חזרו מהמוצב עם תחמושת, מים וציוד רפואי.', carryAlready: 'כבר שלחנו אנשים להביא.',
      lowAmmo: 'התחמושת נמוכה, נשאר {N}%.', lowWater: 'המים אוזלים, נשאר רבע.', noWater: 'נגמרו המים. החבר\'ה מתייבשים, זה יאט אותנו.',
      offer: '{U} {W}. לשלוח להם משאית אספקה?'
    },
    noRoute: 'אין דרך להגיע ל{P} בלי לעבור ב{A}.', viaAck: ' דרך {V}.',
    check: { faster: 'לזרז?', slower: 'להאט?', cover: 'לחפות על {P}?', observe: 'תצפית על {P}?', medevac: 'לפנות פצועים?', move: 'לזוז ל{P}?', attack: 'לתקוף את {P}?', hold: 'להחזיק ב{P}?', holdHere: 'להישאר איפה שאנחנו?', withdraw: 'לסגת ל{P}?', fire: 'לירות על {P}?', rest: 'לנוח?', cancel: 'לעצור?' }
  };

  const INF = ['p1', 'p2', 'p3'];
  // ===== ייעוד למחלקות (Maul, 5.12): כל תג = יתרון קטן + מחיר. מספרים התחלתיים (Claude), לכיול =====
  // atk = כוח בהתקפה, move = זמן תנועה, errors = טעויות בדיווח על אויב, retreat = סיכוי לסגת בלי פקודה,
  // cov = כוח החיפוי, fatigue = עייפות נוספת בקרב (לכל 5 דק'), hold = כוח כשמחזיקים (ייכנס לתוקף כשהאויב יתקוף)
  const TAGS = {
    assault: { name: 'מסתערת', full: 'מחלקה מסתערת', atk: 1.15, fatigue: 1 },
    recon:   { name: 'סיור', full: 'מחלקת סיור', move: 0.85, errors: true, atk: 0.85 },
    defense: { name: 'בולמת', full: 'מחלקה בולמת', hold: 1.15, retreat: 0.6, move: 1.15 },
    cover:   { name: 'מחפה', full: 'מחלקה מחפה', cov: 1.5, atk: 0.8 }
  };
  // ===== האויב (11.12, Maul: צבא סדיר, מגיב; כשנשבר הוא נעלם; בהמשך AI בוחר מתוך האפשרויות שהקוד נותן). מספרים זמניים (Claude), לכיול =====
  const FOE = {
    defend: 1.3,      // כוח שלנו כשמתגוננים בעמדה (במקום ייעוד ההתקפה: hold של הייעוד)
    dugIn: 0.6,       // נפגעים שלנו כשמתגוננים
    reinf: { min: 0.4, share: 0.5, least: 3 },        // תגבורת: רק ממקום שנשאר בו 40%+, חצי מהכוח, לפחות 3
    counter: { after: [20, 40], str: 20, walk: 30, breakAt: 0.4 },  // התקפת נגד: 20-40 דק' אחרי כיבוש, כוח מבחוץ שהולך 30 דק'
    raid: { from: 90, to: 240, until: 360, str: 8, walk: 25, breakAt: 0.5, prey: 30 },  // פשיטה אחת: בין 07:30 ל-10:00, על כוח שהאויב ראה ושעומד לבד (עד 30 לוחמים במקום)
    harass: 0.012,    // אש על מי שבמגע ולא תוקף: סיכוי לנפגע לכל לוחם אויב, כל 5 דק'
    mortar: { ammo: 4, first: 20, every: 30, range: 4.5 }, // מרגמות האויב בכפר: 4 מטחים, אחד לחצי שעה לכל היותר, עד 4.5 ק"מ
    seenFor: 30,      // כמה דקות האויב "זוכר" כוח שראה
    spot: 8           // כמה דקות לפני שכוח מבחוץ מגיע אפשר לראות אותו
  };
  const TAG_TIME = 60; // החלפת ייעוד = שעה של היערכות
  const tagF = function (u, k) { const t = u && u.tag && TAGS[u.tag]; return t && typeof t[k] === 'number' ? t[k] : 1; };
  // ציוד וטווחים (זמני, Claude, 4.12). ק"מ = משבצת במפה (100 יחידות)
  const INFO = {
    p1: { weapons: 'רובים, 2 מקלעים ו-2 מטולים', range: 0.5 },
    p2: { weapons: 'רובים, 2 מקלעים ו-2 מטולים', range: 0.5 },
    p3: { weapons: 'רובים, 2 מקלעים ו-2 מטולים', range: 0.5 },
    p4: { weapons: '3 מרגמות 81 מ"מ', range: 5 }
  };
  // ציוד רפואי: כמה טיפולים של חובש יש לכל כוח (6.12, זמני)
  const MED = { p1: 6, p2: 6, p3: 6, p4: 2 };
  const FORCE = ['move', 'attack', 'hold', 'withdraw', 'fire', 'rest', 'cancel', 'faster', 'slower', 'cover', 'observe', 'medevac', 'firstaid'];
  const CHARS = ['deputy', 'p1', 'p2', 'p3', 'p4', 'bn', 'intel'];
  const GUARD_AS = { intel: 'p1', bn: 'deputy' };

  function rng(seed) {
    let a = seed >>> 0;
    return function () { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }

  function Game(o) {
    const g = this;
    g.W = o.W; g.CH = o.CH; g.GH = o.GH; g.PT = o.PT; g.MT = o.MT; g.guard = o.guard; g.R = o.ratings || {};
    g.seed = o.seed || 1; g.r = rng(g.seed);
    g.t = 0; // דקות משחק מההתחלה
    g.start = 6 * 60; // 06:00
    g.msgs = []; g.queue = []; g.log = []; g.done = false;
    g.lastPlayer = 0; g.nudged = false;
    g.pending = []; // שאלות פתוחות (זיכרון, 4.12)
    g.sched = []; // פקודות עם שעה ("בעוד 20 דקות", "ב0730"): { t, uid, a, chat }. קודם השעה נשמרה ולא השפיעה (5.12)
    g.meters = {}; g.mem = {};
    CHARS.forEach(function (id) { g.meters[id] = new g.MT.Meters(id); g.mem[id] = new g.PT.Memory(3); });
    g.units = {};
    INF.forEach(function (id) { g.units[id] = { id: id, at: 'bayit', str: 30, max: 30, wounded: 0, killed: 0, order: null, leg: null, fighting: null, contact: null, ammo: 100, water: 100, med: MED[id] }; });
    g.units.p4 = { id: 'p4', at: 'bayit', str: 12, max: 12, wounded: 0, killed: 0, order: null, leg: null, fireAt: null, fireUntil: 0, ammo: 100, water: 100, med: MED.p4 };
    g.convoys = []; g.vehicles = []; g.trips = [];  // משאיות אספקה, רכבי פינוי, ונסיעות חזרה (רק בשביל המפה)
    // האויב (זמני): בכפר 24, בואדי 8
    g.enemy = { shazif: { str: 24, max: 24 }, agas: { str: 8, max: 8 } };
    g.captured = {}; g.capturedAt = {};  // מתי נכבש (6.12: שטח שבידינו על המפה)
    // מפקד האויב (11.12): זרע משלו, כדי שההחלטות שלו לא יזיזו את ההגרלות של הכוחות שלנו
    g.fr = rng((g.seed * 7919 + 13) >>> 0);
    g.foe = { groups: [], seen: {}, done: {}, raidAt: FOE.raid.from + Math.floor(g.fr() * (FOE.raid.to - FOE.raid.from)), counterAt: null, mortar: { at: 'shazif', ammo: FOE.mortar.ammo, next: FOE.mortar.first }, lostUnseen: {}, seq: 0, home: Object.keys(g.enemy) };  // home = המקומות שהיו שלו בהתחלה (רק עליהם התקפת נגד)
    g.skip = new Set(Object.keys(g.R).filter(function (k) { return g.R[k].r === 'bad'; }));
    g.skipFacts = new Set(Object.keys(g.R).filter(function (k) { return g.R[k].r === 'bad' && k.indexOf('fact|') === 0; }).map(function (k) { return k.slice(5); }));
    g.onMsg = o.onMsg || function () {};
    g.marks = [];  // סימונים על המפה: { id, kind: enemy|goal|note|intel, x, y, text, place }
    g.understandFn = o.understand; // לקריאה בשם: ההודעה הבאה מופנית למי שנקרא
  }
  const P = Game.prototype;

  P.clock = function (t) { const m = g0(this.start + (t == null ? this.t : t)); return m; function g0(x) { x = Math.floor(x); return ('0' + Math.floor(x / 60) % 24).slice(-2) + ':' + ('0' + x % 60).slice(-2); } };
  P.note = function (kind, text, data) { this.log.push({ t: this.t, kind: kind, text: text, data: data }); };
  // {AT} = איפה הכוח עכשיו, עם אותו כלל ה' ("במוצב", לא "בהמוצב". 4.12)
  P.fillAT = function (s, pid) { const n = this.place(pid); return (n.charAt(0) === 'ה' ? s.replace(/([בלכ])\{AT\}/g, '$1' + n.slice(1)) : s).replace(/\{AT\}/g, n); };
  P.fillP = function (s, pid) { const n = this.place(pid); return (n.charAt(0) === 'ה' ? s.replace(/([בלכ])\{P\}/g, '$1' + n.slice(1)) : s).replace(/\{P\}/g, n); };
  P.pick = function (a) { return a[Math.floor(this.r() * a.length)]; };
  P.place = function (id) { return !id ? '' : id === '@last' ? 'המקום הקודם' : this.W.places[id] ? this.W.places[id].name : id; };
  P.name = function (id) { return this.CH[id] ? this.CH[id].name : id; };
  P.chatOf = function (id, where) { return where && (where === 'group' || where === id) ? where : 'group'; };

  // ===== הודעות =====
  P.deliver = function (m, delay) {
    m.due = this.t + (delay == null ? 1 + Math.floor(this.r() * 2) : delay);
    // הודעות של אותה דמות מגיעות לפי הסדר שבו נאמרו (4.12)
    this.lastDue = this.lastDue || {};
    const k = m.from + '|' + m.chat;
    if (delay == null || delay < 10) { m.due = Math.max(m.due, this.lastDue[k] || 0); this.lastDue[k] = m.due; }  // דיווח מאחר לא חוסם את מה שאחריו
    m.id = 'm' + (this.msgs.length + this.queue.length + 1) + '_' + Math.floor(this.r() * 1e6);
    this.queue.push(m);
  };
  P.tick1 = function () {
    const g = this, now = [];
    g.queue = g.queue.filter(function (m) { if (m.due <= g.t) { now.push(m); return false; } return true; });
    now.forEach(function (m) { m.time = g.clock(); g.msgs.push(m); g.onMsg(m); });
  };

  // קול הדמות עכשיו
  P.voiceOf = function (id, chat, sits) {
    const M = this.meters[id], pm = M.moodFor(this.r, this.GH.moodsOf(id)), R = this.R;
    const v = this.GH.voice(id, { chat: chat === 'group' ? 'group' : 'single', mood: pm.mood, sits: sits, skip: this.skip, tags: function (k) { return R[k] || {}; } });
    v.moodNow = pm;
    return v;
  };

  // דיווח עובדות: טעויות לפי מדים ונטיות, ניסוח מחלקים, שומר
  P.report = function (id, facts, o) {
    o = o || {};
    const g = this, chat = o.chat || 'group';
    const sits = facts.contact ? ['contact'] : facts.wounded ? ['casualties'] : facts.missionDone ? ['done'] : [];
    const v = g.voiceOf(id, chat, sits);
    if (o.reply) { const reps = g.replyOpeners(id); if (reps.length) v.open = reps.concat(['', '']); }
    const card = { channel: 'chat', speaker: GUARD_AS[id] || id, to: 'player', facts: facts, mood: v.moodNow.mood === 'stressed' ? 'panic' : 'calm' };
    // טעות במיקום = מקום סמוך למקום האמיתי (לא "מאחורינו". 4.12)
    const near = facts.enemyAt && GRAPH[facts.enemyAt] ? Object.keys(GRAPH[facts.enemyAt]).filter(function (p) { return p !== 'bayit'; }).concat([facts.enemyAt]) : [];
    const tend = g.units[id] && g.units[id].tag === 'recon' ? Object.assign({}, g.CH[id].tend, { errors: 1, panic: Math.max(1, ((g.CH[id].tend || {}).panic || 3) - 2) }) : g.CH[id].tend;  // ייעוד סיור: דיווח מדויק יותר
    const d = o.noErrors ? { card: card, notes: [] } : g.meters[id].distort(card, tend, g.r, near);
    // מה קיין "יודע" = מה שהוא דיווח (כולל הטעויות שלו). כך הוא לא סותר את עצמו (4.12)
    if (id !== 'intel' && facts.contact && facts.enemyAt) { g.seen = g.seen || {}; if (!g.seen[facts.enemyAt] && !(g.belief || {})[facts.enemyAt]) g.kaneLater(3, 'confirm', facts.enemyAt); g.seen[facts.enemyAt] = true; }  // קיין מגיב לדיווח מהשטח (6.12)
    if (id === 'intel' && d.card.facts.enemyAt) { (g.kaneLast = g.kaneLast || {})[facts.enemyAt] = facts.enemyCount || 0; g.belief = g.belief || {}; if (facts.enemyAt !== d.card.facts.enemyAt) delete g.belief[facts.enemyAt]; g.belief[d.card.facts.enemyAt] = d.card.facts.enemyCount || true; }
    const m = g.PT.composeFull(g.W, d.card, g.mem[id], Math.floor(g.r() * 1e9), v, id, g.skipFacts);
    const res = g.guard.check(m.facts, d.card);
    let delay = null;
    d.notes.forEach(function (n) { if (n.key === 'late') delay = parseInt(n.text.match(/\d+/)[0], 10); });
    // שאלת ישירות והדיווח יתאחר: קודם "רגע", שלא יהיה שקט (4.12)
    if (delay && o.reply) g.say(id, 'רגע, בודקים.', { chat: chat, kind: 'wait', noClose: true });
    g.deliver({ from: id, chat: chat, text: m.text, debug: { kind: 'report', truth: facts, told: d.card.facts, errors: d.notes, mood: v.moodNow, guard: res.ok ? 'עבר' : g.guard.explain(res) } }, delay);
  };

  // "פתיחות כשעונה לך" של הדמות (לתשובות), בלי מה שסומן "לא טוב"
  P.replyOpeners = function (id) {
    const g = this, ch = g.CH[id];
    return g.GH.entries(ch.openReply || []).map(function (e) { return e.orig; }).filter(function (s) { return !g.skip.has(g.GH.key(id, 'openReply', s)); })
      .map(function (s) { return /[.,!?]$/.test(s) ? s : s + ','; });
  };

  // הודעה קצרה בקול הדמות (פתיחה כשעונה + גוף זמני + סגירה)
  P.say = function (id, body, o) {
    o = o || {};
    const g = this, chat = o.chat || 'group', v = g.voiceOf(id, chat, o.sits);
    const ch = g.CH[id];
    const reps = g.replyOpeners(id);
    const open = o.reply && reps.length && g.r() < 0.4 ? g.pick(reps) + ' ' : '';
    const close = !o.noClose && g.r() < 0.3 ? g.pick(v.close) : '';
    g.deliver({ from: id, chat: chat, text: (open + body + (close ? ' ' + close : '')).trim(), debug: Object.assign({ kind: o.kind || 'say', mood: v.moodNow, temp: true }, o.debug || {}) }, o.delay);
  };

  // ===== פקודות שהובנו =====
  P.player = function (text, chat, understood) {
    const g = this;
    g.lastPlayer = g.t; g.nudged = false;
    g.msgs.push({ from: 'player', chat: chat, text: text, time: g.clock(), id: 'p' + g.msgs.length, debug: { kind: 'player', understood: understood } });
    g.onMsg(g.msgs[g.msgs.length - 1]);
    g.note('player', text, understood);
    let u = understood;
    // "מה?" / "לא שמעתי" / "תחזור": הדמות חוזרת על ההודעה האחרונה שלה. לפני הזיכרון, כדי ששאלה פתוחה תישאר פתוחה (Maul שיחק, 6.12)
    if (u.status !== 'ok' && root.MevinActions && root.MevinActions.socialOf && root.MevinActions.socialOf(root.Mevin ? root.Mevin.norm(text) : text) === 'repeat') {
      g.msgs[g.msgs.length - 1].debug.memory = 'חזור שוב';
      return g.repeatLast(chat, (u.found && u.found.units) || []);
    }
    // זיכרון: קודם בודקים אם זו תשובה לשאלה פתוחה באותו צ'אט
    let ans = g.answer(text, chat, u);
    g.msgs[g.msgs.length - 1].debug.memory = ans.note;
    if (ans.handled) return;
    if (ans.replace) { u = ans.replace; g.msgs[g.msgs.length - 1].debug.understood = u; }
    if (u.status === 'call') { u.calls.forEach(function (id) {
      const reps = g.replyOpeners(id);
      g.say(id, reps.length ? g.pick(reps).replace(/,$/, '') : TXT.called, { chat: g.chatOf(id, chat), kind: 'call', noClose: true });
      g.open(chat, id, { action: 'listen', units: [id] }, 'listen', '(קראת לו בשם)');
    }); return; }
    // "תמשיך" / "המשך" / "קדימה" אחרי "עצור" = ממשיכים את מה שנעצר, לא "לאן?" (Maul: "הם פשוט רשמו שהם עצרו", סבב 3, 5.12)
    const bare = root.Mevin ? root.Mevin.norm(text) : text;
    if (/(^| )ו?(תמשיך|תמשיכו|תמשיכי|המשך|המשיכו|להמשיך|קדימה|סע|סעו|צאו|תזוזו)( (הלאה|בתנועה|לזוז|בדרך|כמו קודם|במשימה|קדימה))?$/.test(bare) && !(u.actions || []).some(function (a) { return a.place; })) {
      const named = (u.found && u.found.units || []).filter(function (x) { return g.units[x]; });
      const ids = (named.length ? named : chat !== 'group' && g.units[chat] ? [chat] : Object.keys(g.units)).filter(function (x) { return g.units[x].stopped; });
      if (ids.length) { ids.forEach(function (id) { g.order(id, Object.assign({}, g.units[id].stopped, { resume: true }), g.chatOf(id, chat)); }); return; }
    }
    // חסרים רק פרטים ("מהר, תדחפו קדימה" → לאן?): מה שהובן עד הסוף מתבצע, ועל השאר שואלים (4.12)
    const SLOT = ['noPlace', 'noUnit', 'vagueUnit', 'wrongUnit', 'there'];
    if (u.status === 'ask' && u.partial && u.partial.length && u.asks.every(function (q) { return SLOT.indexOf(q.why) !== -1; }))
      u.partial.forEach(function (a) { if (!a.request) a.units.forEach(function (uid) { g.order(uid, a, g.chatOf(uid, chat)); }); });
    if (u.status === 'ask') { u.asks.forEach(function (q) {
      const who = q.to === 'group' || !g.CH[q.to] ? 'deputy' : q.to, where = g.chatOf(who, chat);
      if (q.why === 'request') { const c = g.meters.bn.chance('approve', g.CH.bn.tend, { quality: 'vague' }); const yes = g.r() < c.p; g.note('roll', 'פרטר מאשר בקשה עמומה? ' + Math.round(c.p * 100) + '% → ' + (yes ? 'כן' : 'לא')); return g.say('bn', yes ? 'אני אבדוק מה אפשר.' : 'אין לי מה לתת לך כרגע. תמשיכו במשימה.', { chat: g.chatOf('bn', chat), kind: 'request', reply: true, noClose: true }); }  // "פרטר, אני מבקש תגבורת" (זמני. 4.12)
      const confused = ['unknownVerb', 'noVerb', 'twoMeanings', 'request', 'extraPlace'].indexOf(q.why) !== -1;
      g.say(who, confused ? g.confused(who) : q.text, { chat: where, kind: 'ask', reply: !confused, noClose: true, debug: { why: q.why } });
      if (q.act && q.slot) g.open(chat, who, q.act, q.slot, q.text);
    }); return; }
    // לא הובן כפקודה: בצ'אט אישי הדמות עונה "?", בקבוצה הסגן (כדי שלא יהיה שקט. 4.12)
    // לא הובן: עונה מי שפנית אליו בשם ("קיין יש אויבים...?" = קיין, לא סקונדו. Maul שיחק, 4.12)
    const named0 = (u.found && u.found.units || []).filter(function (x) { return x !== 'all' && g.CH[x]; });
    // שיחת קשר וחולין ("שומע?", "קיבלת?", "מה נשמע") כשאין פקודה: עונים בקול הדמות, לא "לא הבנתי" (Maul, 5.12)
    const soc = (u.status === 'none' || u.status === 'call' || (u.status === 'ask' && !(u.partial || []).length && u.asks.every(function (q) { return ['noVerb', 'unknownVerb', 'there', 'noUnit'].indexOf(q.why) !== -1; }))) && root.MevinActions && root.MevinActions.socialOf && root.MevinActions.socialOf(root.Mevin ? root.Mevin.norm(text) : text);
    if (soc) { g.social(soc, u.ctxWith ? [u.ctxWith] : u.status === 'call' ? u.calls : named0, chat); return; }
    if (u.status === 'none') { const who = chat === 'group' ? (named0.length === 1 ? named0[0] : 'deputy') : chat; g.say(who, g.confused(who), { chat: chat, kind: 'none', noClose: true }); return; }
    // "תעלה לגבעה ותחזיק שם" = תזוזה ואז להחזיק: פקודה אחת, אישור אחד
    const acts = u.actions.filter(function (a, i) {
      const prev = u.actions[i - 1];
      if (a.action === 'hold' && prev && (prev.action === 'move' || prev.action === 'withdraw') && prev.place === a.place && prev.units.join() === a.units.join()) { prev.then = 'hold'; return false; }
      return true;
    });
    let relayed = false;  // "העברתי." פעם אחת להודעה, לא פעם לכל מחלקה (13.12)
    acts.forEach(function (a) {
      if (a.request) return g.request(a, chat);
      // פקודה שה-AI הבין (לא הקוד) ומזיזה כוח: הדמות מוודאת קודם, ורק "כן" מבצע (4.12). כמה פעולות לאותה דמות = שאלה אחת
      if (u.source === 'ai' && FORCE.indexOf(a.action) !== -1) { const same = acts.filter(function (b) { return FORCE.indexOf(b.action) !== -1 && b.units[0] === a.units[0]; }); if (same[0] === a) g.confirmAI(same, chat); return; }
      a.units.forEach(function (uid) {
        if (chat !== 'group' && chat !== uid && chat === 'deputy' && !relayed) { relayed = true; g.say('deputy', TXT.relayed, { chat: 'deputy', kind: 'relay' }); }
        g.order(uid, a, g.chatOf(uid, chat));
      });
    });
  };

  P.request = function (a, chat) {
    if (a.action === 'medevac' || a.action === 'evac') { const t = (a.units || []).filter(function (x) { return this.units[x]; }, this); return this.callEvac(t.length === 1 ? t[0] : a.target && this.units[a.target] ? a.target : null, chat, a.mode); }  // "פרטר, מבקש פינוי" (6.12)
    if (a.action === 'supply') { const t = (a.units || []).concat(a.target ? [a.target] : []).filter(function (x) { return this.units[x]; }, this); return this.callSupply(t.length ? t : null, chat, 'bn', a.mode); }  // פרטר, מבקש אספקה לאלפא (6.12)
    const g = this, c = g.meters.bn.chance('approve', g.CH.bn.tend, { quality: 'plain' });
    const yes = g.r() < c.p;
    g.note('roll', 'פרטר מאשר? ' + Math.round(c.p * 100) + '% → ' + (yes ? 'כן' : 'לא'));
    g.say('bn', yes ? TXT.bnApprove : TXT.bnDeny, { chat: g.chatOf('bn', chat), kind: 'request', reply: true, delay: 3 });
  };

  // פקודה חדשה באמצע קטע דרך (5.12): קודם הקטע נמחק והכוח "קפץ" חזרה לנקודה שממנה יצא. עכשיו: ממשיכים קדימה או חוזרים אחורה, מה שקצר יותר
  P.keepLeg = function (u, dest, avoid) {
    const g = this, L = u.leg; if (!L) return;
    const cost = function (from) { if (from === dest) return 0; const p = path(from, dest, avoid); if (!p) return Infinity; let s = 0, c = from; p.forEach(function (n) { s += GRAPH[c][n]; c = n; }); return s; };
    const enemyAhead = L.to !== dest && g.enemy[L.to] && g.enemy[L.to].str > 0 && !g.captured[L.to];
    const fwd = enemyAhead ? Infinity : L.left + cost(L.to), back = (L.total - L.left) + cost(L.from);
    if (fwd <= back) return;  // ממשיכים בקטע הנוכחי
    u.leg = { from: L.to, to: L.from, left: Math.max(1, L.total - L.left), total: L.total };  // חוזרים על אותה דרך
  };
  P.nearNode = function (u) { const L = u.leg; return !L ? u.at : L.left <= L.total / 2 ? L.to : L.from; };

  // פקודות שאפשר לתזמן, ומה אומרים כשמתזמנים (זמני, Claude 5.12)
  const SCHED = ['move', 'attack', 'withdraw', 'fire', 'hold', 'cover', 'observe', 'rest'];
  const SCHED_TXT = { move: 'זזים ל{P}', attack: 'תוקפים את {P}', withdraw: 'נסוגים ל{P}', fire: 'יורים על {P}', hold: 'מחזיקים ב{P}', cover: 'מחפים על {P}', observe: 'תצפית על {P}' };
  // מילות שעה מהמבין ("בעוד 20 דקות", "בשעה 7", "ב 0730", "עם חשיכה") → דקת משחק. null = עכשיו ("עד הערב" = עד מתי, לא מתי). 'bad' = לא שעה ("ב2500")
  P.whenAt = function (w) {
    const g = this, s = String(w).replace(/[-–]/g, ' ').replace(/\s+/g, ' ').trim(), now = (g.start + g.t) % 1440;
    let m = s.match(/בעוד (\d+) (דקות|דקה|שעות|שעה)/);
    if (m) return g.t + (+m[1]) * (/שע/.test(m[2]) ? 60 : 1);
    if (/בעוד חצי שעה/.test(s)) return g.t + 30;
    if (/בעוד רבע שעה/.test(s)) return g.t + 15;
    if (/בעוד שעה/.test(s)) return g.t + 60;
    const clockAt = function (min, nextDay) { let d = min - now; if (d <= 0 && nextDay) d += 1440; return d > 0 ? g.t + d : null; };  // שעה שעברה = עכשיו
    if (/עם (ה)?(חשיכה|שקיעה)/.test(s)) return clockAt(18 * 60);
    if (/עם (ה)?אור ראשון/.test(s)) return clockAt(5 * 60 + 30, true);
    m = s.match(/^(בשעה|ב) ?(\d{1,2})( ?(\d{2}))?$/);
    if (m) {
      const hh = +m[2], mm = m[4] ? +m[4] : 0;
      if (hh > 23 || mm > 59) return 'bad';
      return clockAt(hh * 60 + mm);
    }
    return null;
  };

  P.order = function (uid, a, chat) {
    const g = this, u = g.units[uid], M = g.meters[uid];
    if (u && a.action !== 'cancel' && FORCE.indexOf(a.action) !== -1 && !a.resume) u.stopped = null;  // פקודה חדשה: אין יותר "להמשיך" את הישנה
    // פקודת כוח לסגן ("סקונדו תוביל את כולם ותכבשו", גם כשה-AI הבין): הסגן מעביר לכוחות. התקפה = כולל המרגמות, תזוזה = החי"ר (Maul שיחק, 5.12)
    if (uid === 'deputy' && ['move', 'attack', 'withdraw', 'hold', 'cover', 'observe', 'rest', 'medevac', 'firstaid', 'faster', 'slower', 'fire', 'cancel'].indexOf(a.action) !== -1) {
      let to = a.action === 'fire' ? ['p4'] : a.action === 'attack' || a.action === 'cancel' ? INF.concat(['p4']) : INF;
      if (a.action === 'medevac' || a.action === 'firstaid') { to = INF.concat(['p4']).filter(function (id) { return g.units[id].wounded; }); if (!to.length) return g.say('deputy', 'אין פצועים כרגע.', { chat: chat, reply: true, noClose: true }); }  // "סקונדו, תפנה את הפצועים" = מי שיש לו
      to.forEach(function (id) { g.order(id, Object.assign({}, a, { units: [id] }), g.chatOf(id, chat)); });
      return;
    }
    // פקודה עם שעה (5.12): "בעוד 20 דקות תתקפו" / "ב0730 אלפא לכפר" מחכה לשעה. קודם בוצעה מיד והשעה נשכחה
    if (u && SCHED.indexOf(a.action) !== -1) {
      const at = a.when && !a.sched ? g.whenAt(a.when) : null;
      if (at === 'bad') return g.say(uid, '"' + a.when + '"? זו לא שעה. מתי?', { chat: chat, kind: 'ask', reply: true, noClose: true });
      g.sched = g.sched.filter(function (s) { return s.uid !== uid; }); // פקודה חדשה ליחידה מחליפה פקודה שחיכתה לשעה
      if (at != null && at > g.t) {
        g.sched.push({ t: at, uid: uid, a: Object.assign({}, a, { sched: true }), chat: chat });
        g.note('sched', g.name(uid) + ': ' + a.action + ' ב-' + g.clock(at));
        const pl = a.place && a.place.charAt(0) !== '@' ? a.place : null, W_ = SCHED_TXT[a.action];
        return g.say(uid, 'סגור. ב-' + g.clock(at) + ' ' + (pl && W_ ? g.fillP(W_, pl) : 'מבצעים') + '.', { chat: chat, reply: true });
      }
    } else if (u && a.action === 'cancel') g.sched = g.sched.filter(function (s) { return s.uid !== uid; });
    if (a.action === 'evac') return g.callEvac(u ? uid : a.target && g.units[a.target] ? a.target : null, chat, a.mode);  // "צריך מסוק" (6.12)
    if (a.action === 'supply') return g.callSupply(u ? [uid] : a.target && g.units[a.target] ? [a.target] : null, chat, u ? null : uid, a.mode);  // אספקה (6.12)
    if (a.action === 'askMission') return g.tellTask(uid, chat);
    if (a.action === 'askEnemy') return g.tellEnemy(uid, chat, a.place);
    if (['askStrength', 'askAmmo', 'askRange', 'askDistance', 'askWeapons'].indexOf(a.action) !== -1) return g.tellKnow(a.action, uid, chat, a.place);
    if (a.action === 'thanks') return g.say(uid, g.pick(['בכיף.', 'אין בעד מה.', '👍']), { chat: chat, reply: true, noClose: true });  // זמני (4.12)
    // "סקונדו, מה המצב הכללי?": הסגן מסכם את כל המחלקות (זמני, מהמצב בקוד. 4.12)
    if (a.action === 'report' && (uid === 'deputy' || uid === 'bn')) {
      const by = {};
      INF.concat(['p4']).forEach(function (id) { const x = g.units[id], o = x.order, T = TXT.task;
        const t = x.fighting ? g.fillP(T.fight, x.fighting) : x.contact ? g.fillP(T.contact, x.contact) : o && T[o.action] ? g.fillP(T[o.action], o.place || x.at) : T.none;
        const line = g.fillAT(t, x.at).replace(/^אנחנו /, '').replace(/^אין לנו משימה כרגע\. אנחנו /, 'בלי משימה, ') + (x.wounded ? ' (' + x.wounded + ' פצועים' + ((x.sev || []).length ? ', ' + x.sev.length + ' קשה' : '') + ')' : '');
        (by[line] = by[line] || []).push(g.name(id)); });
      // מי שבאותו מצב = שורה אחת ("אלפא, קמולוס ואומגה: בלי משימה, במוצב.")
      const lines = Object.keys(by).map(function (line) { const n = by[line]; return (n.length > 1 ? n.slice(0, -1).join(', ') + ' ו' + n[n.length - 1] : n[0]) + ': ' + line; });
      return g.say(uid, lines.join(' '), { chat: chat, reply: true, kind: 'answer', noClose: true });
    }
    if (!u) { // סגן, מג"ד, קיין: אין להם כוח בתרחיש הזה
      if (a.action === 'praise' || a.action === 'scold') { M.event(a.action); return g.say(uid, g.pick(TXT.ack[a.action]), { chat: chat, reply: true }); }
      if (a.action === 'report' && a.every === -1) return g.say(uid, 'סגור.', { chat: chat, reply: true, noClose: true });
      if (a.action === 'report' && uid === 'intel') return g.intelReport(chat, true);
      return g.say(uid, 'לא אצלי.', { chat: chat, reply: true, kind: 'noForce' });
    }
    if (a.action === 'ready') return g.say(uid, a.place && a.place.charAt(0) !== '@' ? g.fillP(g.pick(['מוכנים על {P}. תגיד מתי.', 'ערוכים על {P}, מחכים למילה שלך.']), a.place) : g.pick(['מוכנים. תגיד מתי.', 'ערוכים, מחכים לפקודה.']), { chat: chat, reply: true });  // כוננות (5.12)
    if (a.action === 'ack') return g.say(uid, 'סגור.', { chat: chat, reply: true, noClose: true });
    if (a.action === 'tag') return g.setTag(uid, a.tag, chat);
    // "תתקפו אותם" / "תירו עליהם": האויב שמולם; למרגמות: האויב שמישהו במגע איתו (אם יש רק אחד)
    if (a.place === '@enemy') {
      let e = u && (u.fighting || u.contact || (u.order && u.order.action === 'attack' && u.order.place));  // כבר בדרך לתקוף = זה ה"אותם"
      // "סוויס אש" בזמן הקרב בכפר ענה "אנחנו לא רואים אויב" (Maul שיחק, 6.12): קודם מקום שיש בו קרב, אחר כך מגע, יעד התקפה, ואז אויב ידוע (קיין או דיווח מהשטח)
      if (!e) {
        const opts = g.enemyTargets();
        if (opts.length === 1) e = opts[0];
        else if (opts.length > 1) { const q = 'על איפה? ' + opts.map(function (p) { return g.place(p); }).join(' או ') + '?'; g.open(chat, uid, { action: a.action, units: [uid], place: null }, 'place', q); return g.say(uid, q, { chat: chat, kind: 'ask', reply: true, noClose: true }); }
      }
      if (!e) { g.open(chat, uid, { action: a.action, units: [uid], place: null }, 'place', 'על מי?'); return g.say(uid, 'על מי? אין אויב ידוע.', { chat: chat, kind: 'ask', reply: true, noClose: true }); }
      a = Object.assign({}, a, { place: e });
    }
    // "גם אתם תתקפו": המקום מהפקודה הקודמת
    if (a.place === '@last') {
      if (g.lastForce && g.lastForce.place) a = Object.assign({}, a, { place: g.lastForce.place });
      else { const d0 = { action: a.action, units: [uid], place: null }; g.open(chat, uid, d0, 'place', 'לאן?'); return g.say(uid, 'לאן?', { chat: chat, kind: 'ask', reply: true, noClose: true }); }
    }
    // פקודה שצריכה מקום והגיעה בלי (למשל "למי זה?" → "כולם"): התקפה = האויב שמולם, אחרת שואלים. לא תוקפים את המקום שבו עומדים ולא קורסים (5.12)
    if (['move', 'attack', 'withdraw', 'fire'].indexOf(a.action) !== -1 && !a.place) {
      if (a.action === 'attack' || a.action === 'fire') return g.order(uid, Object.assign({}, a, { place: '@enemy' }), chat);
      g.open(chat, uid, { action: a.action, units: [uid], place: null }, 'place', 'לאן?');
      return g.say(uid, a.action === 'withdraw' ? 'לסגת לאן?' : 'לאן?', { chat: chat, kind: 'ask', reply: true, noClose: true });
    }
    const P_ = function (s) { return g.fillAT(g.fillP(s, a.place || u.at), u.at); };
    // "גם אתה" / "אותו דבר": הפקודה האחרונה, למי שפנית אליו
    if (a.action === 'same') {
      // "כמו אלפא": הפקודה של אלפא עכשיו; אחרת הפקודה האחרונה שנתת (4.12)
      const t = a.target && g.units[a.target];
      const src = t && t.order ? { action: t.order.action === 'hold' || t.order.action === 'cover' || t.order.action === 'observe' ? t.order.action : t.order.then === 'hold' ? 'move' : t.order.action, place: t.order.thenPlace || t.order.place, via: t.order.via, avoid: t.order.avoid, then: t.order.then === 'hold' ? 'hold' : undefined } : a.target ? null : g.lastForce;
      if (!src) return g.say(uid, a.target ? g.name(a.target) + ' לא עושה כלום כרגע.' : g.confused(uid), { chat: chat, kind: 'none', noClose: true });
      if (src.target === uid) return g.say(uid, 'לחפות על עצמנו?', { chat: chat, kind: 'none', noClose: true });  // "גם את" אחרי "תחפה על קמולוס", לקמולוס (4.12)
      return g.order(uid, Object.assign({}, src, { units: [uid], target: src.target && src.target !== uid ? src.target : null }), chat);
    }
    if (FORCE.indexOf(a.action) !== -1 && ['faster', 'slower', 'medevac'].indexOf(a.action) === -1) g.lastForce = Object.assign({}, a);
    switch (a.action) {
      case 'faster': case 'slower': {
        const moving = u.order && ['move', 'attack', 'withdraw'].indexOf(u.order.action) !== -1;
        if (moving) u.pace = a.action; // לא בתנועה: לא נשמר לתזוזה הבאה (4.12)
        if (u.leg) { const f = a.action === 'faster' ? 0.7 : 1.4; u.leg.left = Math.max(1, Math.round(u.leg.left * f)); u.leg.total = Math.max(u.leg.left, Math.round(u.leg.total * f)); }
        return g.say(uid, moving ? TXT[a.action] : TXT.notMoving, { chat: chat, reply: true, noClose: !moving });
      }
      case 'medevac': return g.carryOut(uid, chat);
      case 'firstaid': {
        const C = TXT.care, sev = u.sev || [];
        if (!u.wounded) return g.say(uid, TXT.medevacNone, { chat: chat, reply: true, noClose: true });
        if (!sev.length) return g.say(uid, C.aidNone, { chat: chat, reply: true, noClose: true });
        if (!sev.some(function (x) { return !x.aid; })) return g.say(uid, C.aidAll, { chat: chat, reply: true, noClose: true });
        if (u.med != null && u.med <= 0) return g.say(uid, C.noMed, { chat: chat, reply: true, noClose: true });
        u.aidOrder = true; u.aidClock = Math.max(u.aidClock || 0, 3);
        g.note('aid', g.name(uid) + ': החובש מטפל (פקודה)' + (u.fighting ? ' תחת אש' : ''));
        return g.say(uid, u.fighting ? C.aidFight : C.aidGo, { chat: chat, reply: true });
      }
      case 'cover': case 'observe': {
        let pl = a.place;
        if (!pl && a.target) {
          const t = g.units[a.target];
          pl = t && (t.fighting || t.contact || (t.order && ['move', 'attack'].indexOf(t.order.action) !== -1 && t.order.place));
          if (!pl) { g.open(chat, uid, { action: a.action, units: [uid], place: null }, 'place', 'לחפות על איפה?'); return g.say(uid, TXT.coverWho.replace('{T}', g.name(a.target)), { chat: chat, reply: true, kind: 'ask', noClose: true }); }
        }
        if (!pl) { g.open(chat, uid, { action: a.action, units: [uid], place: null }, 'place', 'על מי?'); return g.say(uid, a.action === 'cover' ? 'לחפות על מי?' : 'תצפית על מה?', { chat: chat, kind: 'ask', reply: true, noClose: true }); }  // לא קורס (4.12)
        if (uid === 'p4' && a.action === 'cover') { if (g.dist(u, pl) > INFO.p4.range) return g.order(uid, { action: 'fire', units: [uid], place: pl }, chat); u.fireAt = pl; u.fireUntil = g.t + 30; g.note('fire', 'מרגמות מחפות על ' + g.place(pl)); return g.say(uid, g.fillP(TXT.coverHere, pl), { chat: chat, reply: true }); }
        const pos = g.standoff(u.at, pl);
        if (!pos) return g.say(uid, g.confused(uid), { chat: chat, kind: 'none', noClose: true });
        u.fighting = null; u.contact = null; g.keepLeg(u, pos);
        const T = a.action === 'cover' ? [TXT.coverHere, TXT.coverGo] : [TXT.observeHere, TXT.observeGo];
        if (pos === u.at && !u.leg) { u.order = { action: a.action, place: pl, since: g.t }; return g.say(uid, g.fillP(T[0], pl), { chat: chat, reply: true }); }
        u.order = { action: 'move', place: pos, then: a.action, thenPlace: pl };
        return g.say(uid, g.fillP(T[1], pl).replace('{POS}', g.place(pos)), { chat: chat, reply: true });
      }
      case 'praise': case 'scold': M.event(a.action); return g.say(uid, g.pick(TXT.ack[a.action]), { chat: chat, reply: true });
      case 'report':
        if (a.every === -1) { u.every = null; return g.say(uid, 'סגור.', { chat: chat, reply: true, noClose: true }); }  // "תפסיקו לדווח"
        if (a.every) { u.every = a.every; g.note('report', g.name(uid) + ': דיווח כל ' + a.every + ' דקות'); return g.say(uid, 'סגור, נדווח כל ' + a.every + ' דקות.', { chat: chat, reply: true, noClose: true }); }
        return g.statusReport(uid, chat);
      case 'rest':
        if (u.fighting || u.contact) return g.say(uid, 'אי אפשר, אנחנו במגע.', { chat: chat, reply: true, kind: 'refuse' });
        u.order = { action: 'rest', since: g.t }; u.leg = null;
        return g.say(uid, g.pick(TXT.ack.rest), { chat: chat, reply: true });
      case 'cancel':
        // "עצור" ואז "תמשיך": זוכרים מה הם עשו כדי שאפשר יהיה להמשיך (סבב 3, 5.12)
        u.stopped = u.order && ['move', 'attack', 'withdraw', 'observe'].indexOf(u.order.action) !== -1 && (u.order.thenPlace || u.order.place) && (u.order.thenPlace || u.order.place) !== u.at
          ? { action: u.order.then === 'hold' ? 'hold' : u.order.action, place: u.order.thenPlace || u.order.place, via: u.order.via || null, avoid: u.order.avoid || null, units: [uid] } : null;
        u.order = null; u.fighting = null;
        if (u.leg) { const nb = g.nearNode(u); u.order = { action: 'move', place: nb }; g.keepLeg(u, nb); }  // באמצע הדרך: עוצרים בנקודה הקרובה, לא קופצים אחורה (5.12)
        if (uid === 'p4') u.fireAt = null;
        return g.say(uid, g.pick(TXT.ack.cancel), { chat: chat, reply: true });
      case 'hold':
        u.order = { action: 'hold', place: a.place || u.at, when: a.when };
        if (!a.place && u.leg) { const nb = g.nearNode(u); u.order = { action: 'move', place: nb, then: 'hold' }; g.keepLeg(u, nb); }  // "אל תזוזו" באמצע הדרך (5.12)
        else if (a.place && (a.place !== u.at || u.leg)) { u.order = { action: 'move', place: a.place, then: 'hold' }; g.keepLeg(u, a.place);
          return g.say(uid, P_(g.pick(TXT.ack.move)).replace(/\.$/, g.pick([' ועוצרים שם.', ', שם עוצרים.', ' ונחזיק שם.'])), { chat: chat, reply: true }); }  // עוד לא שם: "נשארים בואדי" כשהם במוצב הטעה (5.12)
        return g.say(uid, P_(g.pick(TXT.ack.hold)), { chat: chat, reply: true });
      case 'fire': {
        if (uid !== 'p4') return g.say(uid, 'אין לנו מרגמות. אש זה סוויס.', { chat: chat, reply: true, noClose: true, kind: 'refuse' });  // "גם את" אחרי פקודת אש העביר אש לחי"ר (5.12)
        // טווח (4.12): מחוץ לטווח = המרגמות מציעות לזוז למקום שממנו כן
        const d = g.dist(u, a.place), R = INFO.p4.range;
        if (d > R) {
          const near = g.inRangeSpot(u, a.place);
          if (!near) return g.say(uid, g.fillP('{P} מחוץ לטווח (' + d.toFixed(1) + ' ק"מ, הטווח שלנו ' + R + ').', a.place), { chat: chat, reply: true, noClose: true });
          g.open(chat, uid, { action: 'move', units: [uid], place: near, then: 'fire', thenPlace: a.place }, 'confirm', 'לזוז?');
          return g.say(uid, g.fillP('{P} מחוץ לטווח: ' + d.toFixed(1) + ' ק"מ, הטווח שלנו ' + R + '. לזוז ל' + g.place(near) + ' ולירות משם?', a.place), { chat: chat, kind: 'ask', reply: true, noClose: true });
        }
        if (u.ammo <= 0) return g.say(uid, 'אין לנו תחמושת.', { chat: chat, reply: true, noClose: true });
        // אש על מקום שיש בו כוחותינו (או על המוצב): המרגמות שואלות קודם (5.12. קודם ירו בלי לשאול)
        const ours = INF.filter(function (id) { return g.units[id].at === a.place && !g.units[id].leg; }).map(function (id) { return g.name(id); });
        if ((ours.length || a.place === 'bayit') && !a.sure) {
          g.open(chat, uid, { action: 'fire', units: [uid], place: a.place, sure: true }, 'confirm', 'לירות על כוחותינו?');
          return g.say(uid, g.fillP('ב{P} יש כוחותינו' + (ours.length ? ' (' + ours.join(', ') + ')' : '') + '. לירות בכל זאת?', a.place), { chat: chat, kind: 'ask', reply: true, noClose: true });
        }
        u.fireAt = a.place; u.fireUntil = g.t + 20; (g.firedAt = g.firedAt || {})[a.place] = g.t;
        g.note('fire', 'מרגמות על ' + g.place(a.place) + ' עד ' + g.clock(u.fireUntil));
        return g.say(uid, P_(g.pick(TXT.ack.fire)), { chat: chat, reply: true });
      }
      case 'move': case 'attack': case 'withdraw': {
        if (uid === 'p4' && a.action === 'attack') { g.open(chat, 'p4', { action: 'fire', units: ['p4'], place: a.place }, 'confirm', 'לירות?'); return g.say(uid, g.fillP('אנחנו מרגמות. לירות על {P}?', a.place), { chat: chat, reply: true, kind: 'ask' }); }
        // הערה לפני ביצוע: התקפה של מחלקה אחת על כוח גדול ממנה (לפי האמת) = "פקודה גרועה"
        const e = g.enemy[a.place];
        const bad = a.action === 'attack' && e && e.str > 0 && e.str > u.str * 0.8;
        if (bad) {
          const c = M.chance('comment', g.CH[uid].tend);
          const hit = g.r() < c.p;
          g.note('roll', g.name(uid) + ' מעיר על פקודה גרועה? ' + Math.round(c.p * 100) + '% → ' + (hit ? 'כן' : 'לא'));
          M.event('risky');
          if (hit) { u.order = { action: a.action, place: a.place, when: a.when }; g.keepLeg(u, a.place); u.fighting = null; return g.say(uid, TXT.comment, { chat: chat, reply: true, kind: 'comment' }); }
        }
        if (a.avoid && !path(u.at, a.place, a.avoid)) return g.say(uid, g.fillP(TXT.noRoute, a.place).replace('{A}', g.place(a.avoid)), { chat: chat, reply: true, noClose: true });
        u.order = { action: a.action, place: a.place, when: a.when, then: a.then, thenPlace: a.thenPlace, via: a.via || null, avoid: a.avoid || null }; g.keepLeg(u, a.via || a.place, a.avoid); u.fighting = null; u.contact = null;
        if (u.at === a.place && !u.leg && !u.halt && a.action !== 'attack') return g.say(uid, g.fillP('אנחנו כבר ב{P}.', a.place), { chat: chat, reply: true });
        M.event('clearOrder');
        g.kaneOnOrder(uid, a);
        // הדרך עוברת במקום עם אויב (לא היעד): המפקד מזהיר ומבצע (4.12)
        const route = path(u.at, a.place, a.avoid) || [];
        const danger = route.slice(0, -1).find(function (n) { return g.enemy[n] && g.enemy[n].str > 0 && !g.captured[n]; });
        if (danger && (a.avoid || a.via)) g.say(uid, 'שים לב, הדרך עוברת ב' + g.place(danger) + ' ושם יש אויב.', { chat: chat, kind: 'comment', noClose: true });
        // עקיפה: אומרים דרך איפה (שתדע אם הדרך השנייה עוברת באויב. 4.12)
        let way = a.via;
        if (!way && a.avoid) { const pp = path(u.at, a.place, a.avoid) || []; way = pp.length > 1 ? pp[pp.length - 2] : null; }
        return g.say(uid, P_(g.pick(TXT.ack[a.action])).replace(/\.$/, (way ? TXT.viaAck.replace('{V}', g.place(way)).replace(/\.$/, '') : '') + (a.then === 'hold' ? g.pick([' ועוצרים שם.', ', שם עוצרים.', ' ונחזיק שם.']) : '.')), { chat: chat, reply: true });  // "ותעצרו" אחרי תזוזה: שיגידו שעוצרים שם (Maul, 5.12)
      }
    }
  };

  // עמדה ליד מקום (לחיפוי / תצפית): המקום הסמוך הכי קרוב אליך, בלי אויב בו
  P.standoff = function (from, pl) {
    const g = this;
    if (GRAPH[from][pl] && !(g.enemy[from] && g.enemy[from].str > 0 && !g.captured[from])) return from;
    let best = null, bd = Infinity;
    Object.keys(GRAPH[pl]).forEach(function (n) {
      if (g.enemy[n] && g.enemy[n].str > 0 && !g.captured[n]) return;
      const p = path(from, n, pl); if (!p) return;
      let d = 0, at = from; p.forEach(function (x) { d += GRAPH[at][x]; at = x; });
      if (d < bd) { bd = d; best = n; }
    });
    return best;
  };

  // "לא הבנתי" / "?": מהקובץ של Maul ("כשלא מבין", לפי מצב רוח), ואם ריק: לחוץ / עצבני = "?", אחרת "לא הבנתי." (Maul, 4.12)
  // ===== שיחת קשר וחולין (Maul, 5.12) =====
  // radio = בדיקת קשר, confirm = "קיבלת?", greet = שלום, howru = מה נשמע. לכל דמות בסגנון שלה (arafel-characters.md).
  const SOCIAL_TXT = {
    radio: { deputy: ['שומע. מה רצית?', 'שומע, ילד. דבר.', 'כן כן, שומע.'], p1: ['שומע אחי, חזק וברור.', 'שומע, עבור.', 'פה, שומע.'], p2: ['שומעת, חזק וברור.', 'כאן, שומעת.', 'שומעת אותך. מה צריך?'],
      p3: ['שומע! חזק וברור!', 'פה! שומע אותך.', 'שומע, שומע.'], p4: ['שומע אותך חזק וברור.', 'כאן כאן, שומע.', 'שומע. בום.'], bn: ['שומע. מה יש?', 'שומע, דבר מהר.', 'כן, שומע.'], intel: ['שומע אותך, כוכב.', 'חזק וברור, כמו תמיד.', 'שומע. דבר.'] },
    confirm: { deputy: ['קיבלתי.', 'קיבלתי. אני לא חירש.', 'רשמתי.'], p1: ['קיבלתי אחי.', 'סגור, קיבלתי.', 'קיבלתי, עבור.'], p2: ['קיבלתי.', 'רשמתי. הכל ברור.', 'קיבלתי, מעדכנת.'],
      p3: ['קיבלתי! הכל ברור.', 'כן כן, קיבלתי.', 'קיבלתי, אני על זה.'], p4: ['קיבלתי.', 'רשום אצלי.', 'קיבלתי, בייבי.'], bn: ['קיבלתי.', 'רשמתי.', 'כן, קיבלתי.'], intel: ['קיבלתי ורשמתי.', 'הכל אצלי.', 'קיבלתי, כוכב.'] },
    greet: { deputy: ['בוקר. מה צריך?', 'שלום שלום. יש עבודה.'], p1: ['אהלן אחי.', 'מה קורה אחי.'], p2: ['היי.', 'שלום. אנחנו פה.'], p3: ['היי! מה קורה?', 'אהלן!'], p4: ['אהלן בייבז.', 'מה קורה מה קורה.'], bn: ['שלום. מה יש?', 'כן, שלום.'], intel: ['שלום שלום, כוכב.', 'בוקר פנטסטי לך.'] },
    howru: {
      good: { deputy: ['בסדר. יש עבודה, לא?', 'חי. תתרכז במשימה.'], p1: ['סבבה אחי, הכל טוב.', 'טוב אחי, החבר\'ה בסדר.'], p2: ['אנחנו בסדר.', 'הכל טוב פה.'], p3: ['מעולה! החבר\'ה במצב רוח.', 'אחלה! מוכנים לכל דבר.'], p4: ['מצוין, הקנים חמים.', 'אחלה, מחכים לעבודה.'], bn: ['עסוק. מה צריך?', 'בסדר. תתמקד בכפר.'], intel: ['פנטסטי, כרגיל.', 'מצוין. יש לי מלא מידע.'] },
      tired: { p1: ['עייפים אחי, אבל מחזיקים.', 'גמורים, אבל בסדר.'], p2: ['עייפים. צריך מנוחה בקרוב.', 'מחזיקים, אבל עייפים.'], p3: ['קצת גמורים, אבל עוד יש כוח!', 'עייפים... אבל בסדר.'], p4: ['עייפים, אבל הקנים עוד עובדים.'] },
      stressed: { p1: ['לחוץ פה אחי.', 'לא משהו. חם פה.'], p2: ['לחוץ. אנחנו מחזיקים.', 'לא פשוט פה.'], p3: ['לחוץ! אבל מחזיקים.', 'אממ... לא טוב פה.'], p4: ['לחוץ פה.'], deputy: ['אין זמן לזה עכשיו.'], bn: ['אין זמן לשיחות.'], intel: ['אין זמן, הכל קורה.'] },
      angry: { deputy: ['אל תשאל.'], p1: ['עזוב.'], p2: ['היה יותר טוב.'], p3: ['לא משהו.'], p4: ['אל תשאל.'], bn: ['אל תתחיל איתי.'], intel: ['גרוע, תודה ששאלת.'] }
    }
  };
  P.social = function (kind, named, chat) {
    const g = this, ALLU = INF.concat(['p4']);
    let who = chat !== 'group' ? [chat] : named && named.length ? named.filter(function (x) { return g.CH[x]; }) : kind === 'radio' || kind === 'greet' ? ALLU : ['deputy'];
    if (!who.length) who = ['deputy'];
    who.forEach(function (id) {
      let list;
      if (kind === 'howru') { const mood = g.meters[id].mood(), H = SOCIAL_TXT.howru; list = (H[mood] && H[mood][id]) || H.good[id]; }
      else list = SOCIAL_TXT[kind][id];
      g.say(id, g.pick(list || ['כן.']), { chat: g.chatOf(id, chat), kind: 'social', noClose: kind !== 'greet', reply: false });
    });
    g.note('social', kind + ': ' + who.map(function (x) { return g.name(x); }).join(', '));
  };

  P.confused = function (id) {
    const g = this, mood = g.meters[id].mood(), x = g.CH[id].confused;
    let list = [];
    if (Array.isArray(x)) list = x; else if (x) list = x[mood] || [];
    if (list.length) return g.pick(list);
    return mood === 'stressed' || mood === 'angry' ? '?' : 'לא הבנתי.';
  };

  // ===== שאלות ידע (4.12): רק ממה שהקוד יודע =====
  P.pos = function (u) {
    const P = MAP.places;
    if (!u.leg && u.halt && P[u.at] && P[u.halt.to]) { const f = 1 - u.halt.left / (u.halt.total || 1); return [P[u.at][0] + (P[u.halt.to][0] - P[u.at][0]) * f, P[u.at][1] + (P[u.halt.to][1] - P[u.at][1]) * f]; }  // עצרו באמצע קטע (13.12)
    if (u.leg && P[u.leg.from] && P[u.leg.to]) { const f = Math.min(1, Math.max(0, 1 - u.leg.left / (u.leg.total || 1))); return [P[u.leg.from][0] + (P[u.leg.to][0] - P[u.leg.from][0]) * f, P[u.leg.from][1] + (P[u.leg.to][1] - P[u.leg.from][1]) * f]; }
    return P[u.at];
  };
  P.dist = function (u, pl) { const a = this.pos(u), b = MAP.places[pl]; return Math.hypot(a[0] - b[0], a[1] - b[1]) / 100; };
  P.minutes = function (u, pl) { const g = this; const from = u.leg ? u.leg.to : u.at; const p = path(from, pl) || []; let m = u.leg ? u.leg.left : 0, at = from; p.forEach(function (x) { m += GRAPH[at][x]; at = x; }); return m; };
  // מקום בטווח ממנו אפשר לירות על pl, הכי קרוב לך, בלי אויב
  P.inRangeSpot = function (u, pl) {
    const g = this, R = INFO.p4.range;
    let best = null, bd = Infinity;
    Object.keys(MAP.places).forEach(function (n) {
      const b = MAP.places[n], t = MAP.places[pl];
      if (n === pl || Math.hypot(b[0] - t[0], b[1] - t[1]) / 100 > R) return;
      if (g.enemy[n] && g.enemy[n].str > 0 && !g.captured[n]) return;
      const m = g.minutes(u, n); if (m < bd) { bd = m; best = n; }
    });
    return best;
  };
  P.tellKnow = function (kind, uid, chat, pl) {
    const g = this, u = g.units[uid], say = function (t) { g.say(uid, t, { chat: chat, reply: true, kind: 'answer', noClose: true }); };
    const ALLU = INF.concat(['p4']);
    if (!u) {  // סגן / מג"ד / קיין: מסכמים את כולם
      if (kind === 'askStrength') return say(ALLU.map(function (id) { const x = g.units[id]; return g.name(id) + ' ' + x.str + (x.wounded ? ' (' + x.wounded + ' פצועים' + ((x.sev || []).length ? ', ' + x.sev.length + ' קשה' : '') + ')' : ''); }).join(', ') + '.');
      if (kind === 'askAmmo') return say('תחמושת: ' + ALLU.map(function (id) { return g.name(id) + ' ' + Math.round(g.units[id].ammo) + '%'; }).join(', ') + '. מים: ' + ALLU.map(function (id) { return g.name(id) + ' ' + Math.round(g.units[id].water) + '%'; }).join(', ') + '.');
      if (kind === 'askWeapons') return say(ALLU.map(function (id) { return g.name(id) + ': ' + INFO[id].weapons; }).join('. ') + '.');
      if (kind === 'askRange') return say('המרגמות של סוויס: עד ' + INFO.p4.range + ' ק"מ.' + (pl ? ' ' + g.place(pl) + ' במרחק ' + g.dist(g.units.p4, pl).toFixed(1) + ' ק"מ מהן.' : ''));
      if (kind === 'askDistance' && pl) { const b = { at: 'bayit' }; return say(g.place(pl) + ': ' + g.dist(b, pl).toFixed(1) + ' ק"מ מהמוצב, בערך ' + g.minutes(b, pl) + ' דקות הליכה.'); }
      return say(g.confused(uid));
    }
    if (kind === 'askStrength') return say('יש לנו ' + u.str + ' לוחמים' + (u.wounded ? ', ' + u.wounded + ' פצועים' + ((u.sev || []).length ? ' (' + u.sev.length + ' קשה)' : '') : '') + (u.killed ? ', ' + u.killed + ' הרוגים' : '') + '.');
    if (kind === 'askAmmo') return say('תחמושת: ' + Math.round(u.ammo) + '%. מים: ' + Math.round(u.water) + '%. ציוד רפואי: ' + u.med + ' טיפולים.' + (u.ammo < 30 || u.water < 25 || u.med <= 0 ? ' צריך אספקה.' : ''));
    if (kind === 'askWeapons') return say('יש לנו ' + INFO[uid].weapons + '.');
    if (kind === 'askRange') {
      const R = INFO[uid].range, t = uid === 'p4' ? 'הטווח שלנו עד ' + R + ' ק"מ.' : 'הנשק שלנו אפקטיבי עד ' + (R * 1000) + ' מטר.';
      if (!pl) return say(t);
      const d = g.dist(u, pl);
      return say(t + ' ' + g.place(pl) + ' במרחק ' + d.toFixed(1) + ' ק"מ, ' + (d <= R ? 'בטווח.' : 'מחוץ לטווח.'));
    }
    if (kind === 'askDistance') {
      if (!pl && u.leg && u.order) { const dest = u.order.via && !u.order.viaDone ? u.order.via : u.order.place; return say('עוד בערך ' + g.minutes(u, dest) + ' דקות ל' + g.place(dest) + '.'); }
      if (!pl) return say(u.leg ? 'אנחנו בדרך.' : 'אנחנו לא זזים כרגע.');
      return say(g.place(pl) + ': ' + g.dist(u, pl).toFixed(1) + ' ק"מ מאיתנו, בערך ' + g.minutes(u, pl) + ' דקות הליכה.');
    }
  };

  // "מה המשימה?" / "מה אתם עושים?": מחלקה עונה מה היא עושה עכשיו; סגן, קיין, פרטר: המשימה של הפלוגה
  P.tellTask = function (uid, chat) {
    const g = this, u = g.units[uid];
    if (!u) return g.say(uid, g.done ? TXT.bnWin : TXT.missionAll, { chat: chat, reply: true, kind: 'answer' });
    const T = TXT.task, o = u.order;
    const s = u.fighting ? g.fillP(T.fight, u.fighting) : u.contact ? g.fillP(T.contact, u.contact) :
      o && T[o.action] ? g.fillP(T[o.action], o.place || u.at) : T.none;
    g.say(uid, g.fillAT(s, u.at), { chat: chat, reply: true, kind: 'answer' });
  };
  // "איפה האויב?": קיין מדווח (עם הטעויות שלו); מחלקה: רק מה שהיא רואה
  P.tellEnemy = function (uid, chat, pl) {
    const g = this, u = g.units[uid];
    // "קיין, יש אויבים בצומת?": על המקום הזה בלבד (4.12)
    if (pl) {
      const e = g.enemy[pl], has = e && e.str > 0 && !g.captured[pl];
      const sees = uid === 'intel' || (u && (u.fighting === pl || u.contact === pl || (u.order && u.order.action === 'observe' && u.order.place === pl) || u.at === pl));
      if (!sees) return g.say(uid, 'לא רואים את ' + g.place(pl) + ' מכאן. תשאל את קיין.', { chat: chat, reply: true, kind: 'answer', noClose: true });
      if (uid === 'intel') {
        const b = (g.belief || {})[pl];
        if (!has && !b) return g.say(uid, g.fillP('לא ידוע לי על אויב ב{P}.', pl), { chat: chat, reply: true, kind: 'answer', noClose: true });
        if (b && !has) return g.say(uid, g.fillP('לפי מה שיש לי: ' + (b === true ? '' : b + ' ') + 'אויבים ב{P}.', pl), { chat: chat, reply: true, kind: 'answer', noClose: true });  // הטעות שלו נשארת עד שמישהו בשטח רואה אחרת
      }
      if (!has) return g.say(uid, g.fillP(uid === 'intel' ? 'לא ידוע לי על אויב ב{P}.' : 'אין אויב ב{P}.', pl), { chat: chat, reply: true, kind: 'answer', noClose: true });
      return g.report(uid, { enemyAt: pl, enemyCount: Math.max(1, Math.round(e.str)) }, { chat: chat, reply: true });
    }
    if (uid === 'intel' || !u) return uid === 'intel' ? g.intelReport(chat, true) : g.say(uid, 'תשאל את קיין.', { chat: chat, reply: true, kind: 'answer' });
    const e = u.fighting || u.contact;
    if (e && g.enemy[e].str > 0) return g.report(uid, { contact: true, enemyAt: e, enemyCount: Math.max(1, Math.round(g.enemy[e].str)) }, { chat: chat, reply: true });
    g.say(uid, TXT.noEnemySeen, { chat: chat, reply: true, kind: 'answer' });
  };

  P.confirmAI = function (list, chat) {
    const g = this, who = list[0].units[0], T = TXT.check;
    const qs = list.map(function (a) { const key = a.action === 'hold' && !a.place ? 'holdHere' : a.action; return (a.place ? g.fillP(T[key], a.place) : T[key]).replace(/\?$/, ''); });
    const q = qs.join(', ואז ') + '?';
    g.open(chat, who, { action: list[0].action, units: list[0].units, place: list[0].place, when: list[0].when, more: list.slice(1) }, 'confirm', q);
    g.say(who, q, { chat: g.chatOf(who, chat), kind: 'ask', reply: true, noClose: true, debug: { why: 'AI הבין, הדמות מוודאת' } });
  };

  P.statusReport = function (uid, chat) {
    // תשובה לשאלה שלך
    const g = this, u = g.units[uid], f = {};
    // בתנועה: אין עובדה "בדרך ל" בחלקים, אז אומרים מה עושים (לא "מחזיקים ב" המקום שיצאו ממנו. 4.12)
    if (!u.contact && !u.fighting && u.order && ['move', 'attack', 'withdraw', 'cover', 'observe'].indexOf(u.order.action) !== -1) return g.tellTask(uid, chat);
    if (u.contact || u.fighting) { const e = u.fighting || u.contact; f.contact = true; f.enemyAt = e; f.enemyCount = Math.max(1, Math.round(g.enemy[e].str)); }
    else f.holding = u.at;
    if (u.wounded) f.wounded = u.wounded;
    if (g.meters[uid].m.fatigue > 60) f.fatigueHigh = true;
    if (u.ammo < 30) f.ammoLow = true;
    if (!f.holding && !f.contact) f.holding = u.at;
    g.report(uid, f, { chat: chat, reply: true });
  };

  P.intelReport = function (chat, asked) {
    const g = this;
    if (!Object.keys(g.enemy).some(function (p) { return g.enemy[p].str > 0 && !g.captured[p]; })) return g.say('intel', 'אין אויב ידוע כרגע.', { chat: chat || 'group', kind: 'answer', noClose: true });  // לא שקט (4.12)
    Object.keys(g.enemy).forEach(function (p) {
      if (g.enemy[p].str > 0 && !g.captured[p]) g.report('intel', { enemyAt: p, enemyCount: Math.max(1, Math.round(g.enemy[p].str)) }, { chat: chat || 'group', reply: !!asked });
    });
  };

  // ===== זמן עובר: דקה אחת =====
  P.step = function () {
    const g = this;
    g.t++;
    INF.forEach(function (uid) { const u = g.units[uid]; if (u.tagPending && g.t >= u.tagPending.at) { u.tag = u.tagPending.tag; u.tagPending = null; g.note('tag', g.name(uid) + ': ייעוד ' + (u.tag ? TAGS[u.tag].name : 'אין')); g.say(uid, u.tag ? 'נערכנו. מעכשיו אנחנו ' + TAGS[u.tag].full + '.' : 'נערכנו. בלי ייעוד מיוחד.', { chat: 'group', kind: 'tag', noClose: true }); } });
    // פקודות שהגיע זמנן (5.12)
    if (g.sched && g.sched.length) { const due = g.sched.filter(function (s) { return s.t <= g.t; }); if (due.length) { g.sched = g.sched.filter(function (s) { return s.t > g.t; }); due.forEach(function (s) { g.order(s.uid, s.a, s.chat); }); } }
    // תנועה
    INF.concat(['p4']).forEach(function (uid) {
      const u = g.units[uid];
      if (!u.order || ['move', 'attack', 'withdraw'].indexOf(u.order.action) === -1 || u.fighting) return;
      if (!u.leg) {
        const o = u.order;
        if (o.via && u.at === o.via) o.viaDone = true;
        const dest = o.via && !o.viaDone ? o.via : o.place;
        const p = path(u.at, dest, o.avoid) || [];
        if (!p.length && u.at !== dest) { g.say(uid, g.fillP(TXT.noRoute, o.place).replace('{A}', g.place(o.avoid)), { chat: 'group', kind: 'stuck' }); u.order = null; return; }
        // עצרו באמצע קטע לפני אויב (u.halt): ממשיכים משם, לא מ-u.at. קודם הכוח "קפץ" חזרה למקום הקודם והתחיל את כל הקטע מחדש (חבר של Maul שיחק, 13.12: אומגה עצר ליד כפר נטע, "תסתערו", ונראה פתאום בואדי סלע)
        if (u.halt) {
          const h = u.halt; u.halt = null;
          if (p.length && p[0] === h.to) u.leg = { from: u.at, to: h.to, left: h.left, total: h.total };  // קדימה: רק מה שנשאר
          else u.leg = { from: h.to, to: u.at, left: Math.max(1, h.total - h.left), total: h.total };  // לכל כיוון אחר: קודם חוזרים על אותה דרך
        }
        if (!u.leg && !p.length && dest !== o.place) return;
        if (!u.leg && !p.length) { // הגיע
          if (u.order.action === 'attack' && g.enemy[u.at] && g.enemy[u.at].str > 0 && !g.captured[u.at]) { u.fighting = u.at; u.entered = { t: g.t, pace: u.pace }; u.pace = null; return; }
          return g.arrive(u);
        }
        if (!u.leg) u.leg = { from: u.at, to: p[0], left: Math.max(1, Math.round(GRAPH[u.at][p[0]] * (u.pace === 'faster' ? 0.7 : u.pace === 'slower' ? 1.4 : 1) * tagF(u, 'move') * (u.water <= 0 ? 1.2 : 1))) };  // בלי מים = לאט יותר (6.12)
        if (u.leg.total == null) u.leg.total = u.leg.left;  // למפה: כמה מהדרך עברו
      }
      u.leg.left--;
      if (u.pace === 'faster') g.meters[uid].m.fatigue = Math.min(100, g.meters[uid].m.fatigue + 0.1); // מהר = עוד עייפות (6 בשעה)
      if (u.leg.left > 0) return;
      const to = u.leg.to, L = u.leg; u.leg = null;
      const e = g.enemy[to];
      if (e && e.str > 0 && !g.captured[to]) {
        if (u.order.action === 'attack' && u.order.place === to) { u.at = to; u.fighting = to; u.entered = { t: g.t, pace: u.pace }; u.pace = null; g.meters[uid].event('contact');
          g.report(uid, { contact: true, enemyAt: to, enemyCount: Math.round(e.str) }, { chat: 'group' }); return; }
        // נתקלו באויב בדרך: עוצרים לפני, מדווחים, מחכים לפקודה
        u.contact = to; u.order = null; g.meters[uid].event('contact');
        // עומדים בערך 80% מהדרך, לא במקום שיצאו ממנו. קטע שחוזר אל u.at (keepLeg / חזרה מעצירה) = עומדים ליד u.at, בצד של L.from
        u.halt = to !== u.at ? { to: to, left: Math.max(1, Math.round(L.total * 0.2)), total: L.total } : { to: L.from, left: Math.max(1, Math.round(L.total * 0.8)), total: L.total };
        g.note('contact', g.name(uid) + ' נתקל באויב ב' + g.place(to) + ' ועצר ב' + g.place(u.at));
        g.report(uid, { contact: true, enemyAt: to, enemyCount: Math.round(e.str) }, { chat: 'group' }); // בלי "לפני 1 דקות" (4.12)
        g.say(uid, 'עצרנו לפני ' + g.place(to) + '. מחכים לפקודה.', { chat: 'group', kind: 'wait', noClose: true, delay: 0 });  // נתקלו בדרך ולא תוקפים: שיהיה ברור שמחכים (5.12)
        return;
      }
      u.at = to;
      if (u.order.via === to) u.order.viaDone = true;
      if (u.at === u.order.place) g.arrive(u);
    });
    g.checkPending();
    INF.concat(['p4']).forEach(function (uid) {
      const u = g.units[uid];
      if (u.every && g.t % u.every === 0) g.statusReport(uid, 'group');  // "דיווח כל 10 דקות" (4.12)
      g.careStep(u);
      g.supplyStep(u);
      if (u.wounded && g.t % 30 === 0) { g.meters[uid].event('woundedWaiting'); g.note('medevac', g.name(uid) + ': ' + u.wounded + ' פצועים מחכים לפינוי'); }
      if (u.order && u.order.action === 'observe' && !u.order.told && g.t - u.order.since >= 5) {
        u.order.told = true; const pl = u.order.place, e = g.enemy[pl];
        if (e && e.str > 0 && !g.captured[pl]) g.report(uid, { enemyAt: pl, enemyCount: Math.max(1, Math.round(e.str)) }, { chat: 'group', noErrors: true });
        else g.say(uid, g.fillP(TXT.observeNone, pl), { chat: 'group', kind: 'observe' });
      }
    });
    g.vehicleStep();
    g.convoyStep();
    if (g.trips.length) g.trips = g.trips.filter(function (x) { return x.t1 > g.t; });
    g.kaneStep();
    g.foeStep();
    // קרב: כל 5 דקות
    if (g.t % 5 === 0) g.combat();
    // מדים: כל שעה
    if (g.t % 60 === 0) INF.concat(['p4']).forEach(function (uid) { const u = g.units[uid]; g.meters[uid].pass(u.fighting || u.leg ? 'moving' : 'awake'); if (u.order && u.order.action === 'rest' && g.t - u.order.since >= 60) { g.meters[uid].event('meal'); u.order = null; if (u.at === 'bayit') { g.refill(u); g.say(uid, 'התחמשנו מחדש.', { chat: 'group', kind: 'ammo', noClose: true }); } } });
    // הסגן: מגע ואתה שותק 10 דקות
    const inContact = INF.some(function (id) { return g.units[id].contact || g.units[id].fighting; });
    if (!inContact) g.contactSince = null; else if (g.contactSince == null) g.contactSince = g.t;
    if (inContact && g.t - Math.max(g.lastPlayer, g.contactSince, g.nudgedAt || 0) >= (g.nudgedAt && g.nudgedAt > g.lastPlayer ? 20 : 10)) { g.nudged = true; g.nudgedAt = g.t; g.say('deputy', TXT.deputyNudge, { chat: 'deputy', kind: 'nudge' }); }
    g.tick1();
  };

  // ===== זיכרון: שאלות פתוחות (Maul, 4.12) =====
  // שאלה נשארת פתוחה עד שעונים עליה, או עד שכותבים באותו צ'אט משהו אחר, או שהמצב השתנה (ואז היא כבר לא רלוונטית).
  P.sigOf = function (act) {
    const g = this;
    return JSON.stringify([(act.units || []).map(function (id) { const u = g.units[id]; return u ? [u.order && u.order.action, u.order && u.order.place, u.fighting, u.contact] : null; }), act.place ? !!g.captured[act.place] : null]);
  };
  P.open = function (chat, from, act, slot, text) {
    this.pending = this.pending.filter(function (p) { return !(p.chat === chat && p.from === from); });
    this.pending.push({ chat: chat, from: from, act: act, slot: slot, text: text, t: this.t, sig: this.sigOf(act) });
    this.note('memory', 'שאלה פתוחה: ' + this.name(from) + ' (' + slot + ')');
  };
  P.checkPending = function () {
    const g = this;
    g.pending = g.pending.filter(function (p) {
      if (g.sigOf(p.act) === p.sig) return true;
      g.note('memory', 'השאלה של ' + g.name(p.from) + ' נסגרה: המצב השתנה');
      return false;
    });
  };
  const YES = /^(כן|חיובי|בטח|נכון|סבבה|אוקיי|אוקי|יאללה|בצע|תבצע|קדימה|מאשר|אישור|תעשה את זה)( (כן|בבקשה|תבצע|קדימה|אחי))?$/;
  const NO = /^(לא|שלילי|עזוב|בטל|תבטל|אל תבצע|לא לא|לא צריך)$/;
  P.answer = function (text, chat, u) {
    const g = this, list = g.pending.filter(function (p) { return p.chat === chat; });
    if (!list.length) return { handled: false };
    const t = text.replace(/[.,!?]/g, ' ').replace(/\s+/g, ' ').trim();
    const yes = YES.test(t), no = NO.test(t);
    const named = (u.found.units || []).reduce(function (a, id) { return a.concat(id === 'all' ? INF.concat(['p4']) : [id]); }, []);
    let p = list.length === 1 ? list[0] : list.find(function (x) { return named.indexOf(x.from) !== -1; });
    const drop = function (x) { g.pending = g.pending.filter(function (y) { return y !== x; }); };
    const fillable = u.status !== 'ok';
    if (!p) {
      if ((yes || no) && list.length > 1) { g.say('deputy', 'על מה?', { chat: chat, kind: 'ask', reply: true }); return { handled: true, note: 'כמה שאלות פתוחות, לא ברור למה התשובה' }; }
      list.forEach(drop); return { handled: false, note: 'שאלות נסגרו: כתבת משהו אחר' };
    }
    const run = function (act, why) {
      drop(p);
      const a = { action: act.action, units: act.units, place: act.place, when: act.when, via: act.via, avoid: act.avoid, target: act.target, then: act.then, thenPlace: act.thenPlace, sure: act.sure, mode: act.mode };
      a.units.forEach(function (uid) { g.order(uid, a, g.chatOf(uid, chat)); });
      (act.more || []).forEach(function (b) { b.units.forEach(function (uid) { g.order(uid, b, g.chatOf(uid, chat)); }); });
      return { handled: true, note: 'תשובה לשאלה של ' + g.name(p.from) + ' ("' + p.text + '"): ' + why };
    };
    if (p.slot === 'listen') {
      drop(p);
      if (u.ctxWith === p.from) return { handled: false, note: 'קראת ל' + g.name(p.from) + ' בשם: ההודעה מופנית אליו' };
      if (named.length || !g.understandFn) return { handled: false, note: 'קראת ל' + g.name(p.from) + ', וההודעה הזאת לאחרים' };
      const u2 = g.understandFn(text, { chat: 'single', with: p.from });
      return { handled: false, replace: u2, note: 'קראת ל' + g.name(p.from) + ' בשם: ההודעה מופנית אליו' };
    }
    if (no) { drop(p); g.say(p.from, 'הבנתי.', { chat: chat, reply: true }); return { handled: true, note: 'ביטלת את השאלה של ' + g.name(p.from) }; }
    if (p.slot === 'confirm' && yes) return run(p.act, 'כן');
    if (p.slot === 'tag') { const tg = root.MevinActions && root.MevinActions.tagOf(t); if (tg) { drop(p); g.setTag(p.from, tg, chat); return { handled: true, note: 'ייעוד = ' + tg }; } }
    if (p.slot === 'place' && fillable && u.found.places.length) return run(Object.assign({}, p.act, { place: u.found.places[0], units: p.act.units || [p.from] }), 'מקום = ' + g.place(u.found.places[0]));
    if (p.slot === 'unit' && fillable && named.length) return run(Object.assign({}, p.act, { units: named }), 'מי = ' + named.map(function (x) { return g.name(x); }).join(' + '));
    list.forEach(drop);
    return { handled: false, note: 'השאלה של ' + g.name(p.from) + ' נסגרה: כתבת משהו אחר' };
  };

  // ייעוד למחלקה (Maul, 5.12): נקבע במילים, נכנס לתוקף אחרי שעה של היערכות
  P.setTag = function (uid, tag, chat) {
    const g = this, u = g.units[uid];
    if (uid === 'p4') return g.say(uid, 'אנחנו מרגמות. זה הייעוד שלנו.', { chat: chat, reply: true, noClose: true });
    if (!tag) { g.open(chat, uid, { action: 'tag', units: [uid] }, 'tag', 'איזה ייעוד?'); return g.say(uid, 'איזה ייעוד? מסתערת, סיור, בולמת או מחפה?', { chat: chat, kind: 'ask', reply: true, noClose: true }); }
    const want = tag === 'none' ? null : tag, now = u.tagPending ? u.tagPending.tag : u.tag || null;
    if (want === now) return g.say(uid, want ? 'אנחנו כבר ' + TAGS[want].full + '.' : 'אין לנו ייעוד מיוחד.', { chat: chat, reply: true, noClose: true });
    if (u.fighting || u.contact) return g.say(uid, 'לא באמצע מגע. אחרי.', { chat: chat, reply: true, kind: 'refuse' });
    u.tagPending = { tag: want, at: g.t + TAG_TIME };
    g.note('tag', g.name(uid) + ': מתארגנים לייעוד ' + (want ? TAGS[want].name : 'בלי') + ' עד ' + g.clock(u.tagPending.at));
    return g.say(uid, want ? 'סגור. נערכים כ' + TAGS[want].full + ', ייקח בערך שעה.' : 'סגור. מורידים את הייעוד, ייקח בערך שעה.', { chat: chat, reply: true });
  };

  P.arrive = function (u) {
    const g = this, then = u.order.then;
    g.note('arrive', g.name(u.id) + ' הגיע ל' + g.place(u.at));
    const tp = u.order.thenPlace;
    if (then === 'fire') { u.order = null; u.pace = null; return g.order(u.id, { action: 'fire', units: [u.id], place: tp }, 'group'); }
    u.order = then === 'hold' ? { action: 'hold', place: u.at } : (then === 'cover' || then === 'observe') ? { action: then, place: tp, since: g.t } : null;
    u.pace = null;
    if (then === 'cover' || then === 'observe') { g.say(u.id, g.fillP(then === 'cover' ? TXT.coverHere : TXT.observeHere, tp), { chat: 'group', kind: 'arrived' }); return; }
    if (u.id !== 'p4') g.say(u.id, g.fillP(TXT.arrived, u.at), { chat: 'group', kind: 'arrived' });
  };

  P.combat = function () {
    const g = this;
    // מרגמות
    const m = g.units.p4;
    if (m.fireAt && g.t <= m.fireUntil) {
      const e = g.enemy[m.fireAt];
      if (m.ammo <= 0) { m.fireAt = null; if (!m.dry) { m.dry = true; g.say('p4', 'נגמרה לנו התחמושת. אין אש.', { chat: 'group', kind: 'ammo', noClose: true }); } return g.combatInf(); }
      m.ammo = Math.max(0, m.ammo - 5);  // אש של 5 דק' = 5% תחמושת (זמני)
      if (e && e.str > 0) { const loss = 0.5 + g.r() * 1.5; e.str = Math.max(0, e.str - loss); g.note('combat', 'מרגמות: אויב ב' + g.place(m.fireAt) + ' −' + loss.toFixed(1)); }
      INF.forEach(function (id) {
        const u = g.units[id];
        if (u.at === m.fireAt && (u.fighting === m.fireAt || !u.leg)) { g.casualty(u, 1); g.note('combat', 'אש על כוחותינו: ' + g.name(id)); g.say(id, TXT.friendly, { chat: 'group', kind: 'friendly', delay: 0, sits: ['casualties'] }); g.tellSevere(u); }
      });
    } else if (m.fireAt) { g.kaneLater(5, 'bda', m.fireAt); m.fireAt = null; }  // קיין: הערכת נזק אחרי האש (6.12)
    g.combatInf();
  };
  P.combatInf = function () {
    const g = this;
    // התקפות
    Object.keys(g.enemy).forEach(function (pl) {
      const e = g.enemy[pl];
      const att = INF.map(function (id) { return g.units[id]; }).filter(function (u) { return u.fighting === pl; });
      if (!att.length || e.str <= 0) return;
      // תחמושת: כל 5 דק' קרב = 3% (זמני). בלי תחמושת = לא פוגעים באויב
      att.forEach(function (u) { u.ammo = Math.max(0, u.ammo - 3); if (u.ammo <= 0 && !u.dry) { u.dry = true; g.say(u.id, 'נגמרה לנו התחמושת!', { chat: 'group', kind: 'ammo', noClose: true, delay: 0 }); } });
      const def = !!e.assault;  // האויב תוקף אותנו (11.12): מתגוננים, עם יתרון של מי שבעמדה
      const ours = att.reduce(function (s, u) { return s + (u.ammo > 0 ? Math.max(0, u.str - (u.aidOrder ? 2 : 0)) * (def ? tagF(u, 'hold') * FOE.defend : tagF(u, 'atk')) * (u.ammo < 30 ? 0.6 : 1) * (u.water <= 0 ? 0.8 : 1) : 0); }, 0);  // תחמושת נמוכה = חוסכים באש; בלי מים = חלשים (6.12)  // חובש מטפל תחת אש = 2 לוחמים פחות (6.12)  // ייעוד: מסתערת חזקה יותר, סיור ומחפה חלשות יותר
      att.forEach(function (u) { if (u.tag === 'assault') g.meters[u.id].m.fatigue = Math.min(100, g.meters[u.id].m.fatigue + TAGS.assault.fatigue); });  // מסתערת מתעייפת מהר יותר
      // חיפוי: מחלקה בעמדה סמוכה עם פקודת חיפוי על המקום (זמני: +3% מהכוח שלה לפגיעה באויב, נפגעים שלנו ×0.6)
      const cov = INF.map(function (id) { return g.units[id]; }).filter(function (c) { return c.order && c.order.action === 'cover' && c.order.place === pl && !c.leg; });
      const covStr = cov.reduce(function (s, c) { return s + c.str * tagF(c, 'cov'); }, 0);
      // קצב בכניסה לקרב (10 דק' ראשונות): מהר ×1.3 נפגעים, בזהירות ×0.5 (זמני)
      const paceM = att.reduce(function (m, u) { return u.entered && g.t - u.entered.t <= 10 ? (u.entered.pace === 'faster' ? Math.max(m, 1.3) : u.entered.pace === 'slower' ? Math.min(m, 0.5) : m) : m; }, 1);
      const eLoss = ours * 0.05 * (0.5 + g.r()) + covStr * 0.03 * (0.5 + g.r());
      const oLoss = e.str * 0.04 * (0.5 + g.r()) * (cov.length ? 0.6 : 1) * paceM * (def ? FOE.dugIn : 1);
      if (cov.length) g.note('combat', 'חיפוי על ' + g.place(pl) + ': ' + cov.map(function (c) { return g.name(c.id); }).join(', '));
      e.str = Math.max(0, e.str - eLoss);
      let n = Math.floor(oLoss + g.r());
      g.note('combat', g.place(pl) + ': שלנו ' + ours + ' מול ' + e.str.toFixed(1) + ' (אויב −' + eLoss.toFixed(1) + ', אצלנו ' + n + ' נפגעים)');
      const hit = {};
      while (n-- > 0) { const u = g.pick(att); g.casualty(u, 1); hit[u.id] = (hit[u.id] || 0) + 1; }
      Object.keys(hit).forEach(function (id) { g.report(id, { contact: true, enemyAt: pl, wounded: g.units[id].wounded }, { chat: 'group' }); g.tellSevere(g.units[id]); });
      // נסיגה בלי פקודה כשהמורל נמוך
      att.forEach(function (u) {
        const c = g.meters[u.id].chance('retreat', g.CH[u.id].tend);
        if (c.p > 0 && g.t % 10 === 0) {
          c.p *= tagF(u, 'retreat');  // ייעוד: בולמת נשברת מאוחר יותר
          const go = g.r() < c.p;
          g.note('roll', g.name(u.id) + ' נסוג לבד? ' + Math.round(c.p * 100) + '% → ' + (go ? 'כן' : 'לא'));
          if (go) { u.fighting = null; u.order = { action: 'withdraw', place: 'bayit' }; u.leg = null; g.meters[u.id].event('failure'); g.say(u.id, TXT.retreat, { chat: 'group', kind: 'retreat', delay: 0 }); }
        }
      });
      // האויב תוקף ונשבר (11.12): ההתקפה נהדפה, הכוח שלו נעלם (Maul: כמו היום)
      if (def && e.str <= e.max * (e.breakAt || 0.25)) {
        e.str = 0; e.assault = false; if (g.capturedAt[pl] != null) g.captured[pl] = true;  // מקום שלא היה של האויב לא נהיה "נכבש"
        INF.concat(['p4']).forEach(function (id) { if (g.units[id].contact === pl) g.units[id].contact = null; });
        g.note('foe', 'ההתקפה על ' + g.place(pl) + ' נהדפה');
        att.forEach(function (u) { u.fighting = null; u.order = { action: 'hold', place: pl }; g.meters[u.id].event('success'); });
        g.say(att[0].id, g.fillP(TXT.repelled, pl), { chat: 'group', kind: 'repelled' });
        if (pl === 'shazif' && !g.done) { g.done = true; g.say('bn', TXT.bnWin, { chat: 'group', kind: 'win', delay: 3 }); }
        return;
      }
      // האויב נשבר
      if (e.str <= e.max * 0.25) {
        g.captured[pl] = true; e.str = 0; (g.capturedAt = g.capturedAt || {})[pl] = g.t;
        INF.concat(['p4']).forEach(function (id) { if (g.units[id].contact === pl) g.units[id].contact = null; }); // מגע עם מקום שנכבש נגמר (4.12)
        g.note('capture', g.place(pl) + ' נכבש');
        att.forEach(function (u) { u.fighting = null; u.order = { action: 'hold', place: pl }; g.meters[u.id].event('success'); });
        g.report(att[0].id, pl === 'shazif' ? { missionDone: true, holding: pl } : { holding: pl }, { chat: 'group', noErrors: true }); // רק הכפר = המשימה
        if (pl === 'shazif' && !g.done) { g.done = true; g.say('bn', TXT.bnWin, { chat: 'group', kind: 'win', delay: 3 }); }
      }
    });
  };

  P.casualty = function (u, n) {
    const g = this;
    for (let i = 0; i < n; i++) {
      if (u.str <= 0) return;
      u.str--;
      // 6.12: הרוג 25%, פצוע קשה 30% (צריך טיפול ופינוי, אחרת מת), פצוע קל 45% (זמני, Claude)
      const x = g.r();
      if (x < 0.25) { u.killed++; g.meters[u.id].event('killed'); }
      else { u.wounded++; g.meters[u.id].event('wounded'); if (x < 0.55) (u.sev = u.sev || []).push({ t: g.t, dl: g.t + 45 + Math.floor(g.r() * 45), aid: false, warned: false }); }
    }
  };

  // ===== "מה?" (6.12): חוזרים על ההודעה האחרונה של הדמות בצ'אט הזה =====
  P.repeatLast = function (chat, named) {
    const g = this, who = (named || []).filter(function (x) { return g.CH[x]; });
    for (let i = g.msgs.length - 1; i >= 0; i--) {
      const m = g.msgs[i];
      // בצ'אט אישי: ההודעה האחרונה שלו כאן, ואם אין, האחרונה שלו בקבוצה ("מה" לסוויס אחרי שדיבר בקבוצה)
      const mine = m.chat === chat || (chat !== 'group' && m.chat === 'group' && m.from === chat);
      if (!mine || m.from === 'player' || !g.CH[m.from]) continue;
      if (who.length && who.indexOf(m.from) === -1) continue;
      const body = (m.debug && m.debug.orig) || m.text;
      g.note('repeat', g.name(m.from) + ' חוזר על ההודעה');
      return g.deliver({ from: m.from, chat: chat, text: g.pick(['אמרתי: ', 'שוב: ', 'חוזר: ']) + body, debug: { kind: 'repeat', orig: body, temp: true } }, 1);
    }
    const w = chat === 'group' ? (who[0] || 'deputy') : chat;
    g.say(w, 'לא אמרתי כלום. מה צריך?', { chat: chat, kind: 'repeat', reply: true, noClose: true });
  };

  // "אש" / "תתקפו" בלי מקום: על מה אפשר (6.12). קרב > מגע > יעד התקפה > אויב ידוע (מה שקיין דיווח, או מה שראו בשטח)
  P.enemyTargets = function () {
    const g = this, live = function (p) { return p && !g.captured[p]; }, uniq = function (a) { return a.filter(function (v, i) { return v && a.indexOf(v) === i; }); };
    const fight = uniq(INF.map(function (id) { return g.units[id].fighting; })).filter(live);
    if (fight.length) {  // כמה קרבות: זה שיש בו יותר כוחות שלנו
      if (fight.length === 1) return fight;
      const n = function (p) { return INF.filter(function (id) { return g.units[id].fighting === p; }).length; };
      const top = fight.slice().sort(function (a, b) { return n(b) - n(a); });
      return n(top[0]) > n(top[1]) ? [top[0]] : top;
    }
    const cont = uniq(INF.map(function (id) { return g.units[id].contact; })).filter(live);
    if (cont.length) return cont;
    const att = uniq(INF.map(function (id) { const o = g.units[id].order; return o && o.action === 'attack' && o.place !== '@enemy' ? o.place : null; })).filter(live);
    if (att.length) return att;
    return uniq(Object.keys(g.belief || {}).concat(Object.keys(g.seen || {}))).filter(live);
  };

  // ===== עזרה ראשונה ופינוי (Maul ביקש, 6.12. מספרים זמניים, Claude) =====
  // פצוע קשה (u.sev) מת אם לא פונה עד dl. החובש מטפל באחד כל 10 דק' (dl +90), אבל בקרב רק בפקודה ("תטפלו בפצועים"): אז אחד כל 5 דק', ו-2 לוחמים יורדים מהקו.
  // פינוי ברגל (medevac): 2 סוחבים לכל אלונקה, יורדים מהכוח עד שחוזרים. רכב פינוי (evac): מהגדוד, רק לפצועים קשה, 25 דק', לא אוסף בשטח באש.
  P.tellSevere = function (u) {
    const g = this, n = (u.sev || []).length;
    if (n > (u.sevTold || 0)) { g.say(u.id, n === 1 ? TXT.care.severe1 : TXT.care.severe.replace('{N}', n), { chat: 'group', kind: 'casualty', sits: ['casualties'], noClose: true, delay: 0 }); u.sevTold = n; g.offerEvac(u, 'deputy'); }
    u.sevTold = n;
  };
  P.dieOfWounds = function (u, x, where) {
    const g = this;
    u.killed++; g.diedOfWounds = (g.diedOfWounds || 0) + 1; g.meters[u.id].event('diedOfWounds');
    g.note('casualty', g.name(u.id) + ': פצוע מת מפצעיו (' + where + ')');
    if (g.diedOfWounds === 1) g.say('bn', TXT.care.bnDied, { chat: 'group', kind: 'casualty', delay: 3 });
  };
  P.careStep = function (u) {
    const g = this, C = TXT.care, sev = u.sev || [];
    if (sev.length) {
      const fighting = !!u.fighting, untreated = sev.filter(function (x) { return !x.aid; });
      if (untreated.length && (!fighting || u.aidOrder) && u.str > 0) {
        u.aidClock = (u.aidClock || 0) + 1;
        if (u.med != null && u.med <= 0) { u.aidClock = 0; if (!u.medTold) { u.medTold = true; u.aidOrder = false; g.say(u.id, C.noMed, { chat: 'group', kind: 'casualty', noClose: true, delay: 0 }); g.offerSupply(u.id, 'med'); } }
        else if (u.aidClock >= (fighting ? 5 : 10)) {
          u.aidClock = 0; untreated[0].aid = true; untreated[0].dl += 90; if (u.med != null) u.med--;
          g.note('aid', g.name(u.id) + ': החובש טיפל בפצוע קשה');
          if (untreated.length === 1 && u.aidOrder) { u.aidOrder = false; g.say(u.id, C.aidDone, { chat: 'group', kind: 'aid', noClose: true }); }
        }
      } else if (!untreated.length) u.aidOrder = false;
      for (let i = sev.length - 1; i >= 0; i--) {
        const x = sev[i];
        if (!x.warned && g.t >= x.dl - 15) { x.warned = true; g.say(u.id, x.aid ? C.worse : C.worseNoAid, { chat: 'group', kind: 'casualty', sits: ['casualties'], noClose: true, delay: 0 }); g.offerEvac(u, 'bn'); }
        if (g.t >= x.dl) { sev.splice(i, 1); u.wounded = Math.max(0, u.wounded - 1); g.dieOfWounds(u, x, 'בשטח'); g.say(u.id, C.died, { chat: 'group', kind: 'casualty', sits: ['casualties'], noClose: true, delay: 0 }); }
      }
      u.sevTold = Math.min(u.sevTold || 0, sev.length);
    }
    const E = u.evac;
    if (!E) return;
    for (let i = E.sev.length - 1; i >= 0 && !E.arrived; i--) if (g.t >= E.sev[i].dl) { E.sev.splice(i, 1); g.dieOfWounds(u, null, 'בדרך'); g.say(u.id, C.diedOnWay, { chat: 'group', kind: 'casualty', noClose: true, delay: 0 }); }
    if (!E.arrived && g.t >= E.until) { E.arrived = true; u.evacuated = (u.evacuated || 0) + E.light + E.sev.length; g.meters[u.id].event('medevacDone'); g.say(u.id, C.arrivedAid, { chat: 'group', kind: 'medevac', noClose: true }); }
    if (g.t >= E.back) { u.str += E.carriers; u.evac = null; if (E.carriers) { g.refill(u, { ammo: 10, water: 25, med: 1 }); g.say(u.id, C.stretchBack, { chat: 'group', kind: 'medevac', noClose: true }); } }
  };
  // פינוי ברגל למוצב
  P.carryOut = function (uid, chat) {
    const g = this, u = g.units[uid], C = TXT.care, sev = u.sev || [];
    const say = function (t) { return g.say(uid, t, { chat: chat, reply: true, noClose: true }); };
    if (!u.wounded) return say(TXT.medevacNone);
    if (u.evac) return say(C.already);
    if (u.at === 'bayit' && !u.leg) { u.evacuated = (u.evacuated || 0) + u.wounded; u.wounded = 0; u.sev = []; u.sevTold = 0; g.meters[uid].event('medevacDone'); return say(C.atBase); }
    const can = Math.min(sev.length, Math.floor(Math.max(0, u.str - 2) / 2));  // משאירים לפחות 2 בקו
    if (sev.length && !can) return say(C.noCarriers);
    const walk = Math.max(10, g.minutes(u, 'bayit'));
    const light = u.wounded - sev.length, took = sev.splice(0, can);
    u.wounded -= light + took.length; u.sevTold = sev.length;
    u.evac = { light: light, sev: took, carriers: took.length * 2, until: g.t + walk, back: g.t + walk * 2, from: g.t, fromPl: g.nearNode(u) };
    u.evac.route = [u.evac.fromPl].concat(path(u.evac.fromPl, 'bayit') || []);  // על הדרכים (7.12)
    u.str -= u.evac.carriers;
    g.note('medevac', g.name(uid) + ': מפנה ' + (light + took.length) + ' פצועים ברגל (' + u.evac.carriers + ' סוחבים) עד ' + g.clock(u.evac.until));
    say(took.length ? C.carry.replace('{N}', light + took.length).replace('{C}', u.evac.carriers).replace('{M}', walk * 2) : C.walk);
    if (sev.length) g.say(uid, 'נשארו ' + sev.length + ' פצועים קשה שאין מי שיסחוב. צריך רכב פינוי.', { chat: chat, kind: 'casualty', noClose: true });
  };
  // רכב פינוי מהגדוד
  P.callEvac = function (target, chat, mode) {
    const g = this, C = TXT.care, bc = g.chatOf('bn', chat), say = function (t) { g.say('bn', t, { chat: bc, reply: true, noClose: true, kind: 'evac' }); };
    g.vehicles = g.vehicles || [];
    const ids = (target ? [target] : INF.concat(['p4'])).filter(function (id) { return g.units[id] && g.units[id].wounded; });
    if (!ids.length) return say(C.evacNone);
    const sevIds = ids.filter(function (id) { return (g.units[id].sev || []).length; });
    if (!sevIds.length) return say(C.evacLight);
    const go = sevIds.filter(function (id) { return !g.vehicles.some(function (v) { return v.uid === id; }); });
    const names = function (a) { return a.map(function (x) { return g.name(x); }).join(' ו'); };
    if (!go.length) return say(C.evacAlready.replace('{U}', names(sevIds)));
    let heli = mode === 'heli';
    if (heli && g.heliUntil > g.t) { heli = false; say(C.heliBusy.replace('{T}', g.clock(g.heliUntil))); }
    let M = 0, via = [];
    go.forEach(function (id) {
      const node = g.nearNode(g.units[id]), road = ['bayit'].concat(path('bayit', node) || []);
      const eta = heli ? 15 : Math.max(12, 8 + Math.round(g.minutes({ at: 'bayit' }, node) * 0.4));  // רכב = פי 2.5 מהליכה, על הדרכים
      M = Math.max(M, eta); road.slice(1, -1).forEach(function (x) { if (via.indexOf(x) === -1) via.push(x); });
      g.vehicles.push({ uid: id, eta: g.t + eta, told: false, from: g.t, mode: heli ? 'heli' : 'car', route: heli ? ['bayit', node] : road });
    });
    if (heli) g.heliUntil = g.t + 60;
    g.note('evac', (heli ? 'מסוק' : 'רכב פינוי') + ' ל' + names(go) + ' עד ' + g.clock(g.t + M));
    say(heli ? C.heliOk.replace('{U}', names(go)).replace('{M}', M) : C.evacOk.replace('{U}', names(go)).replace('{M}', M) + (via.length ? C.evacRoute.replace('{R}', via.map(function (x) { return g.place(x); }).join(' ו')) : '') + (mode ? '' : C.evacHint));
  };
  P.vehicleStep = function () {
    const g = this, C = TXT.care;
    if (!g.vehicles || !g.vehicles.length) return;
    let told = false;  // כמה רכבים מחכים = הודעה אחת
    g.vehicles = g.vehicles.filter(function (v) {
      if (g.t < v.eta) return true;
      const u = g.units[v.uid];
      const H = v.mode === 'heli';
      if (u.fighting || u.contact) { if (!v.told) { v.told = true; if (!told) g.say('bn', H ? C.heliWait : C.evacWait, { chat: 'group', kind: 'evac', noClose: true }); told = true; } v.eta = g.t + 5; return true; }
      const n = u.wounded;
      g.trips.push({ k: H ? 'heli' : 'evac', uid: u.id, pl: g.nearNode(u), route: (v.route || ['bayit', g.nearNode(u)]).slice().reverse(), t0: g.t, t1: g.t + (H ? 10 : Math.max(10, v.eta - v.from - 5)) });  // בדרך חזרה (למפה)
      if (H) g.heliUntil = Math.max(g.heliUntil || 0, g.t + 30);
      if (n) { u.evacuated = (u.evacuated || 0) + n; u.wounded = 0; u.sev = []; u.sevTold = 0; g.meters[u.id].event('medevacDone'); g.note('evac', (H ? 'המסוק' : 'רכב הפינוי') + ' אסף ' + n + ' פצועים מ' + g.name(u.id)); g.say(u.id, H ? C.heliPicked : C.evacPicked, { chat: 'group', kind: 'evac', noClose: true }); }
      return false;
    });
  };

  // ===== הצעות (Maul, 6.12: "תוסיף פינוי" = שיהיה ברור שאפשר). שאלה פתוחה בקבוצה: "כן" מבצע, "לא" / הודעה אחרת סוגרים =====
  P.offerEvac = function (u, who) {
    const g = this, C = TXT.care, n = (u.sev || []).length;
    if (!n || u.evac || g.vehicles.some(function (v) { return v.uid === u.id; })) return;
    const k = who === 'bn' ? 'bnOfferT' : 'evacOfferT';
    if (u[k] != null && g.t - u[k] < 30) return;  // לא מציעים שוב כל דקה
    u[k] = g.t;
    const q = who === 'bn' ? C.bnOffer.replace('{U}', g.name(u.id)) : C.offerEvac.replace('{U}', g.name(u.id)).replace('{N}', n === 1 ? 'פצוע קשה' : n + ' פצועים קשה');
    g.say(who, q, { chat: 'group', kind: 'offer', noClose: true, delay: 1 });
    g.open('group', who, { action: 'evac', units: [who], target: u.id }, 'confirm', q);
  };
  P.offerSupply = function (uid, why) {
    const g = this, u = g.units[uid];
    if (u.carry || g.convoys.some(function (c) { return c.uid === uid; })) return;
    if (u.supOfferT != null && g.t - u.supOfferT < 30) return;
    u.supOfferT = g.t;
    const W = why === 'water' ? 'כמעט בלי מים' : why === 'med' ? 'בלי ציוד רפואי' : 'על ' + Math.round(u.ammo) + '% תחמושת';
    const q = TXT.sup.offer.replace('{U}', g.name(uid)).replace('{W}', W);
    g.say('deputy', q, { chat: 'group', kind: 'offer', noClose: true, delay: 1 });
    g.open('group', 'deputy', { action: 'supply', units: ['deputy'], target: uid }, 'confirm', q);
  };

  // ===== אספקה (Maul, 6.12: "דרך להעביר אספקה"). מספרים זמניים, Claude =====
  // תחמושת (כבר הייתה), מים (יורדים עם הזמן, מהר יותר בתנועה ובקרב), ציוד רפואי (טיפול של חובש = 1).
  // משאית מהמוצב (סקונדו או פרטר): 10 דק' העמסה + נסיעה, לא פורקת באש, ממלאת הכל. ברגל: 4 לוחמים הולכים למוצב וחוזרים עם חלק.
  P.refill = function (u, part) {
    if (part) { u.ammo = Math.min(100, u.ammo + part.ammo); u.water = Math.min(100, u.water + part.water); u.med = Math.min(MED[u.id], u.med + part.med); }
    else { u.ammo = 100; u.water = 100; u.med = MED[u.id]; }
    if (u.ammo > 0) u.dry = false;
    if (u.ammo >= 50) u.ammoTold = false;
    if (u.water >= 50) { u.waterTold = false; u.thirstTold = false; }
    if (u.med > 0) u.medTold = false;
  };
  P.needsSupply = function (u) { return u.ammo < 90 || u.water < 80 || u.med < MED[u.id]; };
  P.callSupply = function (targets, chat, resp, mode) {
    const g = this, S = TXT.sup, who = resp === 'bn' ? 'bn' : 'deputy', wc = g.chatOf(who, chat);
    const say = function (t) { g.say(who, t, { chat: wc, reply: true, noClose: true, kind: 'supply' }); };
    const names = function (a) { return a.map(function (x) { return g.name(x); }).join(' ו'); };
    if (mode === 'carry' && targets && targets.length === 1) return g.carrySupply(targets[0], g.chatOf(targets[0], chat));
    const all = targets || INF.concat(['p4']);
    const need = all.filter(function (id) { return g.needsSupply(g.units[id]); });
    const unitAsked = targets && targets.length === 1 && !resp;  // "אלפא, צריכים תחמושת?" ביחידה: היחידה עונה
    if (!need.length) return unitAsked ? g.say(targets[0], S.full.replace('{U}', 'אנחנו'), { chat: chat, reply: true, noClose: true }) : say(targets ? S.full.replace('{U}', names(targets)) : S.fullAll);
    const go = need.filter(function (id) { return !g.convoys.some(function (c) { return c.uid === id; }); });
    if (!go.length) return say(S.already.replace('{U}', names(need)));
    const road = [], base = [];
    go.forEach(function (id) {
      const u = g.units[id], atBase = u.at === 'bayit' && !u.leg;
      const trip = atBase ? 10 : Math.max(15, 10 + Math.round(g.minutes(u, 'bayit') * 0.4));  // משאית = פי 2.5 מהר מהליכה
      g.convoys.push({ uid: id, from: g.t, eta: g.t + trip, trip: trip, base: atBase, told: false, route: ['bayit'].concat(path('bayit', g.nearNode(u)) || []) });
      (atBase ? base : road).push({ id: id, m: trip });
    });
    g.note('supply', 'אספקה ל' + names(go.map(function (x) { return x; })) + ' (' + go.map(function (id) { return g.clock(g.convoys.find(function (c) { return c.uid === id; }).eta); }).join(', ') + ')');
    if (road.length) say(S.go.replace('{U}', names(road.map(function (x) { return x.id; }))).replace('{M}', Math.max.apply(null, road.map(function (x) { return x.m; }))));
    base.forEach(function (x) { g.say(x.id, S.base.replace('{M}', x.m), { chat: g.chatOf(x.id, chat), reply: true, noClose: true, kind: 'supply' }); });
  };
  P.carrySupply = function (uid, chat) {
    const g = this, u = g.units[uid], S = TXT.sup, say = function (t) { g.say(uid, t, { chat: chat, reply: true, noClose: true, kind: 'supply' }); };
    if (u.at === 'bayit' && !u.leg) return g.callSupply([uid], chat);
    if (u.carry) return say(S.carryAlready);
    if (g.convoys.some(function (c) { return c.uid === uid; })) return say('משאית אספקה כבר בדרך אלינו.');
    if (!g.needsSupply(u)) return say(S.full.replace('{U}', 'אנחנו'));
    const n = 4;
    if (u.str - n < 4) return say(S.carryNo);
    const walk = Math.max(10, g.minutes(u, 'bayit'));
    u.carry = { n: n, from: g.t, until: g.t + walk, back: g.t + walk * 2, fromPl: g.nearNode(u) };
    u.str -= n;
    g.note('supply', g.name(uid) + ': ' + n + ' נושאים למוצב, חוזרים ב-' + g.clock(u.carry.back));
    say(S.carryGo.replace('{C}', n).replace('{M}', walk * 2));
  };
  P.convoyStep = function () {
    const g = this, S = TXT.sup;
    if (!g.convoys.length) return;
    let told = false;
    g.convoys = g.convoys.filter(function (c) {
      if (g.t < c.eta) return true;
      const u = g.units[c.uid];
      if (!c.base && (u.fighting || u.contact)) { if (!c.told) { c.told = true; if (!told) g.say('deputy', S.wait, { chat: 'group', kind: 'supply', noClose: true }); told = true; } c.eta = g.t + 5; return true; }
      g.refill(u);
      g.note('supply', 'אספקה הגיעה ל' + g.name(u.id));
      g.say(u.id, c.base ? 'התחמשנו מחדש. מלאים.' : S.arrived, { chat: 'group', kind: 'supply', noClose: true });
      if (!c.base) g.trips.push({ k: 'supply', uid: u.id, pl: g.nearNode(u), route: (c.route || ['bayit', g.nearNode(u)]).slice().reverse(), t0: g.t, t1: g.t + c.trip - 10 });
      return false;
    });
  };
  P.supplyStep = function (u) {
    const g = this, S = TXT.sup;
    // מים: לדקה. בקרב 15 בשעה, בתנועה 6 (מהר 9), אחרת 2.4 (זמני)
    const w = u.fighting ? 0.25 : u.leg ? (u.pace === 'faster' ? 0.15 : 0.1) : 0.04;
    u.water = Math.max(0, u.water - w);
    if (u.water <= 0) g.meters[u.id].m.fatigue = Math.min(100, g.meters[u.id].m.fatigue + 0.2);
    if (u.water < 25 && !u.waterTold) { u.waterTold = true; g.say(u.id, S.lowWater, { chat: 'group', kind: 'ammo', noClose: true, delay: 0 }); g.offerSupply(u.id, 'water'); }
    if (u.water <= 0 && !u.thirstTold) { u.thirstTold = true; g.say(u.id, S.noWater, { chat: 'group', kind: 'ammo', noClose: true, delay: 0 }); }
    if (u.ammo < 30 && u.ammo > 0 && !u.ammoTold) { u.ammoTold = true; g.say(u.id, S.lowAmmo.replace('{N}', Math.round(u.ammo)), { chat: 'group', kind: 'ammo', noClose: true, delay: 0 }); g.offerSupply(u.id, 'ammo'); }
    const K = u.carry;
    if (K && g.t >= K.back) { u.str += K.n; u.carry = null; g.refill(u, { ammo: 40, water: 50, med: 3 }); g.say(u.id, S.carryBack, { chat: 'group', kind: 'supply', noClose: true }); }
  };

  // ===== קיין פעיל (Maul, 6.12: "קיין כמעט לא מעורב"). זמני, Claude =====
  // מגיב לדיווח מהשטח, הערכת נזק אחרי אש, עדכון כל חצי שעה כשמשהו השתנה, אזהרה כשכוח הולך למקום עם אויב, הצעה להכין אש לפני הסתערות
  P.kaneLater = function (min, kind, pl) { const q = { t: this.t + min, kind: kind, pl: pl }; (this.kaneQ = this.kaneQ || []).push(q); return q; };
  P.kaneStep = function () {
    const g = this, live = function (p) { return g.enemy[p] && g.enemy[p].str > 0 && !g.captured[p]; };
    const now = (g.kaneQ || []).filter(function (q) { return q.t <= g.t; });
    if (now.length) g.kaneQ = g.kaneQ.filter(function (q) { return q.t > g.t; });
    now.forEach(function (q) {
      if (q.kind === 'warn' && !g.captured[q.pl]) { const n = q.units.map(function (x) { return g.name(x); }); g.say('intel', 'רגע רגע רגע. ' + (n.length > 1 ? n.slice(0, -1).join(', ') + ' ו' + n[n.length - 1] : n[0]) + ' בדרך ל' + g.place(q.dest) + (q.pl === q.dest ? '' : ' דרך ' + g.place(q.pl)) + ', ולפי המודיעין יש שם אויב.', { chat: 'group', kind: 'intel', noClose: true }); }
      if (q.kind === 'confirm' && live(q.pl)) g.report('intel', { enemyAt: q.pl, enemyCount: Math.max(1, Math.round(g.enemy[q.pl].str)) }, { chat: 'group' });
      if (q.kind === 'bda') {
        if (live(q.pl)) g.report('intel', { enemyAt: q.pl, enemyCount: Math.max(1, Math.round(g.enemy[q.pl].str)) }, { chat: 'group' });
        else if (!g.captured[q.pl] && (g.belief || {})[q.pl]) { delete g.belief[q.pl]; g.say('intel', g.fillP('אחרי האש של סוויס: לפי מה שיש לי, ב{P} לא נשאר אויב. בוינג!', q.pl), { chat: 'group', kind: 'intel', noClose: true }); }
      }
    });
    if (g.t % 30 !== 0 || g.t === 0) return;
    Object.keys(g.belief || {}).forEach(function (pl) {
      if (g.captured[pl]) { delete g.belief[pl]; return g.say('intel', g.fillP('{P} נקי. מוחק מהמפה.', pl), { chat: 'group', kind: 'intel', noClose: true }); }
      if (!live(pl)) return;
      const last = (g.kaneLast || {})[pl] || 0, now = g.enemy[pl].str;
      if (!last || Math.abs(now - last) / Math.max(last, 1) >= 0.25) g.report('intel', { enemyAt: pl, enemyCount: Math.max(1, Math.round(now)) }, { chat: 'group' });
    });
  };
  P.kaneOnOrder = function (uid, a) {
    const g = this, K = g.kaneSaid = g.kaneSaid || {}, b = g.belief || {};
    if (!a.place || a.place.charAt(0) === '@' || uid === 'p4' && a.action !== 'move') return;
    if (a.action === 'attack') {
      const f = (g.firedAt || {})[a.place];
      if (!K['prep|' + a.place] && b[a.place] && !(f != null && g.t - f <= 40) && g.dist(g.units.p4, a.place) <= INFO.p4.range) {
        K['prep|' + a.place] = true;
        g.say('intel', g.fillP('הצעה קטנה: אש של סוויס על {P} לפני ההסתערות. תודו לי אחר כך.', a.place), { chat: 'group', kind: 'intel', noClose: true, delay: 2 });
      }
      return;
    }
    const route = path(g.nearNode(g.units[uid]), a.place, a.avoid) || [];
    const bad = route.find(function (n) { return b[n] && !g.captured[n]; });
    if (bad && !K[uid + '|' + bad]) {
      K[uid + '|' + bad] = true;
      // כמה כוחות באותה פקודה = אזהרה אחת ("אלפא וקמולוס בדרך ל...")
      const same = (g.kaneQ || []).find(function (q) { return q.kind === 'warn' && q.t === g.t + 1 && q.pl === bad && q.dest === a.place; });
      if (same) same.units.push(uid); else { const q = g.kaneLater(1, 'warn', bad); q.dest = a.place; q.units = [uid]; }
    }
  };

  // ===== מפקד האויב (11.12) =====
  // מכונת מצבים: מחזיק (יורה על מי שבמגע, מרגמות על מי שהוא רואה) → מתגבר (כשתוקפים מקום) → התקפת נגד (אחרי כיבוש) → פשיטה (פעם אחת).
  // הוא יודע רק מה שהוא ראה (foe.seen), לא את האמת של המנוע. כל החלטה = רשימת אפשרויות מהקוד, ו-foeDecide בוחר.
  // בהמשך (מפרט 8.1): g.foeAI(kind, opts, card) יבחר מתוכן. אז צריך לשמור את הבחירות ב-save.js, כי השחזור הוא לפי הזרע.
  P.foeLive = function (p) { const e = this.enemy[p]; return !!(e && e.str > 0 && !this.captured[p]); };
  P.foeCard = function () {
    const g = this, own = {};
    Object.keys(g.enemy).forEach(function (p) { if (g.foeLive(p)) own[p] = Math.round(g.enemy[p].str); });
    return { t: g.t, own: own, seen: JSON.parse(JSON.stringify(g.foe.seen)), groups: g.foe.groups.length };
  };
  P.foeDecide = function (kind, opts) {
    const g = this;
    if (!opts.length) return null;
    let pick = opts[0];  // הקוד ממיין: הראשונה = הבחירה שלו
    if (g.foeAI) { const id = g.foeAI(kind, opts.map(function (o) { return o.id; }), g.foeCard()); const o = opts.find(function (x) { return x.id === id; }); if (o) pick = o; }
    g.note('foe', 'האויב (' + kind + '): ' + pick.id + ' מתוך ' + opts.map(function (o) { return o.id; }).join(', '));
    return pick.id === 'none' ? null : pick;
  };
  // מה האויב רואה: כוח שלנו במקום שלו, בקרב איתו, או במקום סמוך לו
  P.foeLook = function () {
    const g = this, live = Object.keys(g.enemy).filter(function (p) { return g.foeLive(p) || (g.enemy[p] && g.enemy[p].assault); });
    INF.concat(['p4']).forEach(function (id) {
      const u = g.units[id]; if (u.str <= 0) return;
      const n = u.leg ? g.nearNode(u) : u.at;
      if (u.fighting || u.contact || live.some(function (p) { return p === n || (GRAPH[p] && GRAPH[p][n] != null); })) g.foe.seen[id] = { t: g.t, at: n, still: !u.leg };
    });
    Object.keys(g.foe.seen).forEach(function (id) { if (g.t - g.foe.seen[id].t > FOE.seenFor * 3) delete g.foe.seen[id]; });
  };
  // כוח אויב יוצא: ממקום (תגבורת) או מבחוץ (התקפת נגד / פשיטה). xy = מאיפה, לציור בלבד
  P.foeSend = function (kind, to, str, walk, from, breakAt) {
    const g = this, b = MAP.places.bayit, q = MAP.places[to];
    let xy;
    if (from) xy = MAP.places[from].slice();
    else { const dx = q[0] - b[0], dy = q[1] - b[1], l = Math.hypot(dx, dy) || 1; xy = [q[0] + dx / l * 350, q[1] + dy / l * 350]; }  // 3.5 ק"מ מאחורי היעד, בכיוון מאיתנו והלאה
    const grp = { id: 'f' + (++g.foe.seq), kind: kind, to: to, from: from || null, xy: xy, str: str, t0: g.t, t1: g.t + walk, breakAt: breakAt || 0.25 };
    g.foe.groups.push(grp);
    g.note('foe', kind + ': ' + str + ' לוחמים ל' + g.place(to) + ' (מגיעים ' + g.clock(grp.t1) + ')');
    return grp;
  };
  P.foeArrive = function (grp) {
    const g = this, pl = grp.to, e = g.enemy[pl];
    if (g.foeLive(pl) && !e.assault) {  // תגבורת למקום שעוד בידיהם
      e.str += grp.str; e.max += grp.str;
      g.note('foe', 'תגבורת נכנסה ל' + g.place(pl) + ': +' + grp.str);
      INF.forEach(function (id) { const u = g.units[id]; if (u.fighting === pl || u.contact === pl) g.say(id, g.fillP(TXT.reinf, pl).replace('{N}', String(Math.max(2, Math.round(grp.str / 2) * 2))), { chat: 'group', kind: 'contact', noClose: true }); });
      return;
    }
    if (e && e.assault) { e.str += grp.str; e.max += grp.str; return; }  // מצטרף להתקפה שכבר רצה
    // תגבורת שהיעד שלה נפל בדרך: חוזרת למקום שממנו יצאה (אם עוד בידיהם), אחרת מתפזרת
    if (grp.kind === 'reinforce') {
      if (grp.from && g.foeLive(grp.from)) g.enemy[grp.from].str += grp.str;
      g.note('foe', 'התגבורת ל' + g.place(pl) + ' חזרה (המקום נפל)');
      return;
    }
    // התקפה על מקום שאינו בידיהם
    const def = INF.filter(function (id) { const u = g.units[id]; return u.at === pl && !u.leg && u.str > 0; });
    g.enemy[pl] = { str: grp.str, max: grp.str, assault: def.length > 0, breakAt: grp.breakAt, kind: grp.kind };
    g.captured[pl] = false;
    const p4 = g.units.p4;
    if (p4.at === pl && !p4.leg && !def.length) { g.casualty(p4, 1); p4.fireAt = null; p4.order = { action: 'withdraw', place: 'bayit' }; g.say('p4', g.fillP(TXT.attackedP4, pl), { chat: 'group', kind: 'attack', delay: 0 }); g.tellSevere(p4); }
    if (!def.length) {  // אף אחד שלנו לא שם: תופסים בשקט. במפה נשאר "בידינו" עד שמישהו רואה (ערפל)
      if (g.capturedAt[pl] != null) g.foe.lostUnseen[pl] = true;
      if (pl === 'shazif') g.done = false;
      g.note('foe', g.place(pl) + ' נתפס על ידי האויב (אף אחד שלנו לא שם)');
      return;
    }
    g.note('foe', 'האויב תוקף את ' + g.place(pl) + ': ' + grp.str + ' מול ' + def.map(function (id) { return g.name(id); }).join(', '));
    def.forEach(function (id, i) {
      const u = g.units[id];
      u.fighting = pl; u.contact = null; u.halt = null; u.entered = { t: g.t, pace: null }; u.pace = null; g.meters[id].event('contact');
      if (!i) g.say(id, g.fillP(TXT.attacked, pl), { chat: 'group', kind: 'attack', delay: 0 });
      g.report(id, { contact: true, enemyAt: pl, enemyCount: grp.str }, { chat: 'group' });
    });
  };
  P.foeStep = function () {
    const g = this, F = g.foe;
    g.foeLook();
    // כוחות בדרך: מגיעים, ומי שעומד ביעד אולי רואה אותם לפני
    F.groups = F.groups.filter(function (grp) {
      if (!grp.from && !grp.spotted && g.t >= grp.t1 - FOE.spot) {
        grp.spotted = true;
        const w = INF.filter(function (id) { const u = g.units[id]; return u.at === grp.to && !u.leg && u.str > 0; });
        if (w.length) {
          const u = g.units[w[0]], p = u.tag === 'recon' ? 0.85 : u.order && u.order.action === 'observe' ? 0.9 : 0.5, see = g.fr() < p;
          g.note('roll', g.name(u.id) + ' רואה את הכוח שמתקרב? ' + Math.round(p * 100) + '% → ' + (see ? 'כן' : 'לא'));
          if (see) { grp.seenBy = u.id; g.say(u.id, TXT.approach.replace('{N}', String(Math.max(2, Math.round(grp.str / 2) * 2))), { chat: 'group', kind: 'attack', noClose: true }); }
        }
      }
      if (g.t < grp.t1) return true;
      g.foeArrive(grp); return false;
    });
    // התקפה שאיבדה את כל המגינים: המקום בידי האויב
    Object.keys(g.enemy).forEach(function (pl) {
      const e = g.enemy[pl];
      if (!e.assault || e.str <= 0 || INF.some(function (id) { return g.units[id].fighting === pl; })) return;
      e.assault = false;
      g.note('foe', g.place(pl) + ' חזר לאויב');
      if (pl === 'shazif' && g.done) { g.done = false; g.say('bn', g.fillP(TXT.lost, pl), { chat: 'group', kind: 'lost', delay: 5 }); }
    });
    // מי שבמגע איתנו ראה ש"נתפס בשקט"
    Object.keys(F.lostUnseen).forEach(function (pl) { if (INF.some(function (id) { const u = g.units[id]; return u.contact === pl || u.fighting === pl; })) delete F.lostUnseen[pl]; });
    if (g.t % 5) return;
    // אש על מי שעומד מולם במגע ולא תוקף
    Object.keys(g.enemy).forEach(function (pl) {
      if (!g.foeLive(pl) || g.enemy[pl].assault) return;
      INF.forEach(function (id) {
        const u = g.units[id];
        if (u.contact !== pl || u.fighting || u.leg || u.str <= 0) return;
        if (g.fr() < Math.min(0.5, g.enemy[pl].str * FOE.harass)) { g.casualty(u, 1); g.note('foe', 'אש אויב על ' + g.name(id)); g.report(id, { contact: true, enemyAt: pl, wounded: u.wounded }, { chat: 'group' }); g.tellSevere(u); }
      });
    });
    // מרגמות האויב
    const Mo = F.mortar;
    if (Mo.ammo > 0 && g.t >= Mo.next && g.foeLive(Mo.at)) {
      const opts = Object.keys(F.seen).filter(function (id) { const s = F.seen[id], u = g.units[id]; return g.t - s.t <= FOE.seenFor && s.still && !u.leg && u.str > 0 && u.fighting !== Mo.at && s.at !== Mo.at && g.dist(u, Mo.at) <= FOE.mortar.range; })
        .sort(function (a, b) { return g.dist(g.units[a], Mo.at) - g.dist(g.units[b], Mo.at); }).map(function (id) { return { id: id }; });
      const c = opts.length ? g.foeDecide('mortar', opts.concat([{ id: 'none' }])) : null;
      if (c) {
        Mo.ammo--; Mo.next = g.t + FOE.mortar.every;
        const u = g.units[c.id], x = g.fr(), n = x < 0.15 ? 2 : x < 0.55 ? 1 : 0;
        g.note('foe', 'מרגמות אויב על ' + g.name(u.id) + ': ' + n + ' נפגעים');
        g.say(u.id, TXT.foeMortar, { chat: 'group', kind: 'casualty', delay: 0, noClose: true });
        if (n) { g.casualty(u, n); g.report(u.id, { contact: true, enemyAt: Mo.at, wounded: u.wounded }, { chat: 'group' }); g.tellSevere(u); }
      }
    }
    // תגבורת למקום שתוקפים
    Object.keys(g.enemy).forEach(function (pl) {
      if (!g.foeLive(pl) || g.enemy[pl].assault || F.done['rf|' + pl] || !INF.some(function (id) { return g.units[id].fighting === pl; })) return;
      F.done['rf|' + pl] = true;
      const opts = Object.keys(g.enemy).filter(function (s) { const e = g.enemy[s]; return s !== pl && g.foeLive(s) && !e.assault && e.str >= e.max * FOE.reinf.min && Math.round(e.str * FOE.reinf.share) >= FOE.reinf.least && path(s, pl); })
        .sort(function (a, b) { return g.enemy[b].str - g.enemy[a].str; }).map(function (s) { return { id: s }; });
      const c = opts.length ? g.foeDecide('reinforce', opts.concat([{ id: 'none' }])) : null;
      if (!c) return;
      const src = g.enemy[c.id], n = Math.round(src.str * FOE.reinf.share), p = path(c.id, pl);
      let m = 0, at = c.id; p.forEach(function (x) { m += GRAPH[at][x]; at = x; });
      src.str -= n;
      g.foeSend('reinforce', pl, n, m, c.id);
    });
    // התקפת נגד: פעם אחת, אחרי הכיבוש הראשון
    const caps = Object.keys(g.capturedAt).filter(function (p) { return g.captured[p] && F.home.indexOf(p) !== -1; });
    if (!F.done.counter && F.counterAt == null && caps.length) F.counterAt = g.t + FOE.counter.after[0] + Math.floor(g.fr() * (FOE.counter.after[1] - FOE.counter.after[0]));
    if (!F.done.counter && F.counterAt != null && g.t >= F.counterAt) {
      F.done.counter = true;
      const opts = caps.sort(function (a, b) { return (b === 'shazif') - (a === 'shazif'); }).map(function (p) { return { id: p }; });
      const c = g.foeDecide('counter', opts.concat([{ id: 'none' }]));
      if (c) g.foeSend('counter', c.id, FOE.counter.str, FOE.counter.walk, null, FOE.counter.breakAt);
    }
    // פשיטה: פעם אחת, על כוח שעומד במקום שהאויב ראה (לא במוצב, לא בקרב)
    if (!F.done.raid && g.t >= F.raidAt) {
      const busy = function (p) { return F.groups.some(function (x) { return x.to === p; }); };
      const here = function (p) { return INF.reduce(function (s, id) { const v = g.units[id]; return s + (v.at === p && !v.leg ? v.str : 0); }, 0); };
      const opts = Object.keys(F.seen).filter(function (id) { const s = F.seen[id], u = g.units[id]; return INF.indexOf(id) !== -1 && g.t - s.t <= FOE.seenFor * 3 && !u.leg && !u.fighting && u.str > 0 && u.at !== 'bayit' && !g.foeLive(u.at) && !busy(u.at) && here(u.at) <= FOE.raid.prey; })
        .sort(function (a, b) { return g.units[a].str - g.units[b].str; }).map(function (id) { return { id: id, place: g.units[id].at }; });
      if (!opts.length) { F.raidAt += 30; if (F.raidAt > FOE.raid.until) F.done.raid = true; }
      else {
        F.done.raid = true;
        const c = g.foeDecide('raid', opts.concat([{ id: 'none' }]));
        if (c) g.foeSend('raid', c.place, FOE.raid.str, FOE.raid.walk, null, FOE.raid.breakAt);
      }
    }
  };

  P.begin = function () {
    const g = this;
    g.say('bn', TXT.mission, { chat: 'group', kind: 'mission', delay: 0 });
    g.intelReport('group');
  };

  // ===== המפה (זמני, Claude, 4.12): איפה כל מקום על המפה (0-1000 רוחב, 0-640 גובה). נ"צ = 4 ספרות לפי משבצות של 100 =====
  const MAP = {
    W: 1000, H: 640,
    places: { bayit: [130, 540], rimon: [360, 420], tapuach: [470, 180], agas: [690, 470], shazif: [800, 220] },
    // נ"צ: עמודה (מערב→מזרח) 10..19, שורה (צפון→דרום) 30..36
    grid: function (x, y) { return String(10 + Math.floor(x / 100)) + String(30 + Math.floor(y / 100)); }
  };

  root.MevinPlay = { MAP: MAP, Game: Game, TXT: TXT, path: path, GRAPH: GRAPH, CHARS: CHARS, INF: INF, TAGS: TAGS, FOE: FOE };
})(typeof window !== 'undefined' ? window : globalThis);
