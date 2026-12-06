/* עולם בדיקה זמני לשלב 0 (השומר).
 * ===================== זמני, להחלפה =====================
 * כל השמות, המקומות, הקודים והדמויות כאן הומצאו ע"י Claude רק כדי לבדוק את השומר.
 * הם לא תוכן של ערפל. כש-Maul יכתוב את העולם האמיתי, מחליפים את הקובץ הזה.
 * ========================================================
 */
(function (root) {
  'use strict';

  const W = {
    TEMPORARY: true,

    // המקומות. name = השם בגלוי (צ'אט), code = מילת הקוד בקשר.
    places: {
      tapuach: { name: 'גבעת הזית', code: 'תפוח', alt: ['הגבעה הצפונית'] },
      agas:    { name: 'ואדי סלע', code: 'אגס', alt: ['הוואדי המזרחי', 'הוואדי'] },
      shazif:  { name: 'כפר נטע', code: 'שזיף', alt: ['הכפר'] },
      rimon:   { name: 'צומת הברושים', code: 'רימון', alt: ['הצומת'] },
      bayit:   { name: 'המוצב', code: 'בית', alt: [], codeCommon: true } // "בית" מילה רגילה: בצ'אט לא סורקים את הקוד
    },

    // הכוחות שלנו. callsign = כינוי בקשר. gender של המפקד (לניסוח בצ'אט).
    units: {
      player: { callsign: 'קודקוד', role: 'מ"פ', name: null },
      p1: { callsign: 'חץ 1', unit: 'מחלקה 1', name: 'איתי', gender: 'm' },
      p2: { callsign: 'חץ 2', unit: 'מחלקה 2', name: 'נועה', gender: 'f' },
      p3: { callsign: 'חץ 3', unit: 'מחלקה 3', name: 'רועי', gender: 'm' },
      p4: { callsign: 'חץ 4', unit: 'מחלקת המרגמות', name: 'גיל', gender: 'm' },
      deputy: { callsign: 'משנה קודקוד', role: 'סמ"פ', name: 'עומר', gender: 'm' },
      bn: { callsign: 'נשר', role: 'מג"ד', name: 'אבנר', gender: 'm' }
    },

    // שמות של האויב (כדי שהשומר יכיר אותם ויתפוס אותם אם הומצאו)
    enemyNames: ['גדוד הנמר', 'הנמרים'],

    // כרטיס הקודים של הקשר (מבנה כמו scn.card בקודקוד)
    card: {
      areas: [
        { word: 'תפוח', meaning: 'tapuach' }, { word: 'אגס', meaning: 'agas' }, { word: 'שזיף', meaning: 'shazif' },
        { word: 'רימון', meaning: 'rimon' }, { word: 'בית', meaning: 'bayit' }
      ],
      reports: [
        { word: 'ענבים', meaning: 'contact', text: 'מגע עם אויב' },
        { word: 'מלח', meaning: 'ammoLow', text: 'תחמושת נמוכה' },
        { word: 'עננים', meaning: 'medevac', text: 'מבקש פינוי' },
        { word: 'שמיכה', meaning: 'fatigueHigh', text: 'הכוח עייף מאוד' },
        { word: 'גשר', meaning: 'missionDone', text: 'המשימה הושלמה' },
        { word: 'עוגן', meaning: 'holding', text: 'מחזיקים במקום (ואחריו המקום)' },
        { word: 'גלים', meaning: 'enemyMoving', text: 'האויב בתנועה (ואחריו "לכיוון" והמקום)' },
        { word: 'ברד', meaning: 'fireRequest', text: 'מבקש אש מרגמות' }
      ],
      // מילים כלליות מהמילון של נדב"ר (data/dictionary.json) וצורות רבים שלהן
      general: [
        { word: 'פרחים', meaning: 'wounded' }, { word: 'הרדופים', meaning: 'killed' },
        { word: 'מלוכלכים', meaning: 'enemy' }, { word: 'גפרורים', meaning: 'infantry' },
        { word: 'כבדים', meaning: 'tanks' }
      ]
    },

    // מילות קישור שמותרות בקשר (רשימה קצרה וסגורה)
    // (צורות זכר של מספרים: המנוע של קודקוד מכיר רק "שתיים/שלוש...", ובקשר אומרים "שני פרחים")
    connectors: ['לכיוון', 'אצלנו', 'שני', 'שלושה', 'ארבעה', 'חמישה'],

    // הצירופים המותרים בקשר ("קוביות"). שידור בנוי רק מהם (ומביטויי נוהל), בכל סדר.
    // סימון: "?" = לא חובה, "|" = אחד מהם, {מקום} {מספר} {סוג} = מילה מהכרטיס.
    // ב/ל/ה לפני קוד מקום ("באגס") מותרות, כמו בקודקוד.
    radioPhrases: [
      'אצלנו? ענבים {מקום}?',
      'מלוכלכים {מקום}',
      '{מספר} מלוכלכים|כבד|כבדים|גלגלים|גפרורים {מקום}?',
      'אצלנו? {מספר}? פרח|פרחים {מספר}? אצלנו?',
      'אצלנו? {מספר}? הרדוף|הרדופים {מספר}? אצלנו?',
      'גלים לכיוון {מקום}',
      'עוגן {מקום}',
      'מלח', 'עננים', 'שמיכה', 'גשר', 'ברד'
    ],
    // מילים לסוג האויב (מהמילון של נדב"ר)
    enemyTypeWords: ['כבד', 'כבדים', 'גלגלים', 'גפרורים'],

    directions: { north: 'צפונה', south: 'דרומה', east: 'מזרחה', west: 'מערבה' }
  };

  // כל הישויות שהעולם מכיר, לסריקה: { text, kind, id }
  W.entities = function () {
    const out = [];
    Object.keys(W.places).forEach(function (id) {
      const p = W.places[id];
      out.push({ text: p.name, kind: 'place', id: id });
      out.push({ text: p.code, kind: 'place', id: id, code: true, common: !!p.codeCommon });
      p.alt.forEach(function (a) { out.push({ text: a, kind: 'place', id: id }); });
    });
    Object.keys(W.units).forEach(function (id) {
      const u = W.units[id];
      out.push({ text: u.callsign, kind: 'unit', id: id });
      if (u.name) out.push({ text: u.name, kind: 'unit', id: id });
      if (u.unit) out.push({ text: u.unit, kind: 'unit', id: id });
      if (u.role) out.push({ text: u.role, kind: 'unit', id: id });
    });
    W.enemyNames.forEach(function (n) { out.push({ text: n, kind: 'enemyName', id: n }); });
    // ארוכים קודם, כדי ש"מחלקה 1" לא ייתפס כ"מחלקה"
    return out.sort(function (a, b) { return b.text.length - a.text.length; });
  };

  // תרחיש מדומה בפורמט של קודקוד, כדי להשתמש ב-parseMessage של המנוע כמו שהוא
  W.scenarioFor = function (speakerId, dictionary) {
    const callsigns = {};
    Object.keys(W.units).forEach(function (id) { callsigns[W.radioToken(W.units[id].callsign)] = id; });
    const dict = Object.assign({}, dictionary || {});
    dict.connectors = W.connectors.map(function (w) { return { word: w }; });
    return {
      seat: W.radioToken(W.units[speakerId].callsign),
      callsigns: callsigns,
      card: { areas: W.card.areas, reports: W.card.reports, general: W.card.general },
      dictionary: dict,
      rules: { mayEndWithOut: [W.radioToken(W.units.player.callsign), W.radioToken(W.units.bn.callsign)] }
    };
  };

  // המנוע של קודקוד מצפה לכינוי במילה אחת: "חץ 1" -> "חץ1", "משנה קודקוד" -> "משנה_קודקוד"
  W.radioToken = function (callsign) { return callsign.replace(/\s+(\d)$/, '$1').replace(/\s+/g, '_'); };

  root.ShomerWorld = W;
})(typeof window !== 'undefined' ? window : globalThis);
