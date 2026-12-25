/* קודקוד: צלילי קשר.
 * הקלטות אמיתיות של ווקי-טוקי (sounds/, רישיון CC0, ראו sounds/README.md):
 *   static.mp3  רחש של מכשיר קשר. רץ בלולאה: חלש ברקע כל עוד דף הקשר פתוח, חזק בזמן קליטה.
 *   squelch.mp3 "קשששש" של סוף שידור: בסוף כל הודעה נכנסת ובסוף כל שידור שלך.
 * אם הקבצים לא נטענו (למשל בפעם הראשונה בלי אינטרנט), יש רעש מסונתז במקומם.
 * הדפדפן מרשה לנגן רק אחרי לחיצה של המשתמש, לכן unlock() נקרא מכל לחיצה.
 */
(function (root) {
  'use strict';
  const LEVEL = { bed: 0.16, rx: 1.0, squelch: 1.0, click: 0.08 }; // ההקלטות שקטות (בערך -12dB), לכן הגברה

  let ctx = null, master = null, meter = null;
  let staticBuf = null, squelchBuf = null, real = false;
  let bed = null, rx = null;          // { src, gain }
  let crackleTimer = null;
  let enabled = true, ambientOn = false;

  function now() { return ctx.currentTime; }

  // רעש לבן מסונן, למקרה שההקלטות לא נטענו
  function synthStatic() {
    const len = ctx.sampleRate * 3;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let b = 0;
    for (let i = 0; i < len; i++) { b = 0.85 * b + 0.15 * (Math.random() * 2 - 1); d[i] = b * 2.2; }
    return buf;
  }

  // [התחלה, סוף] בשניות של החלק שיש בו קול, בלי 0.1 שנייה בכל קצה (שם הקול עוד נכנס או נגמר)
  function audible(buf) {
    const d = buf.getChannelData(0), sr = buf.sampleRate, w = Math.floor(sr * 0.05);
    const loud = function (i) { let s = 0; for (let j = i; j < i + w; j++) s += d[j] * d[j]; return Math.sqrt(s / w) > 0.005; };
    let a = 0, b = d.length - w;
    while (a < b && !loud(a)) a += w;
    while (b > a && !loud(b)) b -= w;
    const start = a / sr + 0.1, end = (b + w) / sr - 0.1;
    return end - start > 0.5 ? [start, end] : [0, buf.duration];
  }

  // לולאה של רחש עם עוצמה משלה. מתחילים כל לולאה ממקום אחר, כדי ששתיים לא יישמעו זהות.
  function loop(buf, offset) {
    const src = ctx.createBufferSource();
    src.buffer = buf; src.loop = true;
    // בלי השקט שבקצוות ההקלטה (בסוף static.mp3 יש כמעט שנייה של שקט), אחרת יש "חור" בכל סיבוב
    const span = audible(buf);
    src.loopStart = span[0]; src.loopEnd = span[1];
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 250;
    const g = ctx.createGain(); g.gain.value = 0;
    src.connect(hp); hp.connect(g); g.connect(master);
    src.start(0, span[0] + (offset % (span[1] - span[0])));
    return { src: src, gain: g };
  }

  function startLoops() {
    [bed, rx].forEach(function (l) { if (l) try { l.src.stop(); } catch (e) { /* כבר נעצר */ } });
    bed = loop(staticBuf, 0.4);
    rx = loop(staticBuf, 2.9);
    // הלולאות החדשות ממשיכות מאיפה שהישנות היו (למשל אם ההקלטה נטענה באמצע קליטה)
    bed.gain.gain.value = ambientOn ? LEVEL.bed : 0;
    rx.gain.gain.value = crackleTimer ? LEVEL.rx : 0;
  }

  function load(url) {
    return fetch(url).then(function (r) { if (!r.ok) throw new Error(url); return r.arrayBuffer(); })
      .then(function (ab) { return new Promise(function (ok, bad) { ctx.decodeAudioData(ab, ok, bad); }); });
  }

  function init() {
    if (ctx) return true;
    const AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = enabled ? 1 : 0;
    master.connect(ctx.destination);
    meter = ctx.createAnalyser(); meter.fftSize = 2048; master.connect(meter); // לבדיקות: כמה חזק יוצא עכשיו
    staticBuf = synthStatic();
    startLoops();
    Promise.all([load('sounds/static.mp3'), load('sounds/squelch.mp3')]).then(function (b) {
      staticBuf = b[0]; squelchBuf = b[1]; real = true;
      startLoops();
    }).catch(function () { /* נשארים עם הרעש המסונתז */ });
    return true;
  }

  function unlock() {
    if (!init()) return;
    if (ctx.state === 'suspended') ctx.resume().then(function () { if (ambientOn) setAmbient(true); });
    else if (ambientOn && bed.gain.gain.value === 0) setAmbient(true);
  }

  function live() { return ctx && ctx.state === 'running'; }

  function ramp(l, v, t) {
    const g = l.gain.gain, n = now();
    g.cancelScheduledValues(n);
    g.setValueAtTime(g.value, n);
    g.linearRampToValueAtTime(v, n + t);
  }

  // קליק קטן של מתג / פתיחת משתיק
  function click(level) {
    const n = now();
    const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = 1100;
    const g = ctx.createGain();
    g.gain.setValueAtTime(level, n);
    g.gain.exponentialRampToValueAtTime(0.0001, n + 0.03);
    o.connect(g); g.connect(master);
    o.start(n); o.stop(n + 0.04);
  }

  // "קשששש" של סוף שידור
  function squelch(level) {
    const n = now();
    const g = ctx.createGain(); g.connect(master);
    const src = ctx.createBufferSource();
    if (squelchBuf) {
      src.buffer = squelchBuf;
      g.gain.value = level;
    } else {
      src.buffer = staticBuf;
      g.gain.setValueAtTime(level * 0.6, n);
      g.gain.exponentialRampToValueAtTime(0.0001, n + 0.3);
    }
    src.connect(g);
    src.start(n, squelchBuf ? 0 : Math.random());
    if (!squelchBuf) src.stop(n + 0.32);
  }

  // אות שמתנדנד קצת בזמן קליטה
  function crackle() {
    if (!rx) return;
    rx.gain.gain.setTargetAtTime(rxLevel * (0.7 + Math.random() * 0.5), now(), 0.04);
    crackleTimer = setTimeout(crackle, 90 + Math.random() * 180);
  }

  function setAmbient(on) {
    ambientOn = on;
    if (!live()) return;
    ramp(bed, on ? LEVEL.bed : 0, on ? 1 : 0.3);
    if (!on) rxEnd(true);
  }

  // loud: רעש חזק ברשת (ירי, קליטה גרועה)
  let rxLevel = LEVEL.rx;
  function rxStart(loud) {
    rxLevel = LEVEL.rx * (loud ? 1.8 : 1);
    if (!live() || !enabled) return;
    click(LEVEL.click);
    ramp(rx, rxLevel, 0.04);
    if (!crackleTimer) crackleTimer = setTimeout(crackle, 120);
  }

  function rxEnd(silent) {
    if (crackleTimer) { clearTimeout(crackleTimer); crackleTimer = null; }
    if (!live()) return;
    ramp(rx, 0, 0.06);
    if (!silent && enabled) squelch(LEVEL.squelch);
  }

  // השחקן משדר: קליק של המתג, ובסוף "קשששש"
  function tx() {
    if (!live() || !enabled) return;
    click(LEVEL.click * 1.3);
    setTimeout(function () { squelch(LEVEL.squelch); }, 220);
  }

  // בזמן שהשחקן מדבר למיקרופון: רחש חלש, ובסוף "קשששש"
  // בזמן שהשחקן מדבר למיקרופון: שקט מוחלט. כל רחש מהרמקולים נקלט במיקרופון ומבלבל את זיהוי הדיבור.
  let hushed = false;
  function pttDown() {
    if (!live()) return;
    if (enabled) click(LEVEL.click * 1.3);
    hushed = true;
    master.gain.setTargetAtTime(0, now() + 0.04, 0.02);
  }
  function pttUp() {
    hushed = false;
    if (!live()) return;
    master.gain.setTargetAtTime(enabled ? 1 : 0, now(), 0.05);
    if (enabled) squelch(LEVEL.squelch);
  }

  // צלילים קטנים של המסך הראשי: 'click' = קליק של מתג, 'open' = קליק ו"קשששש" קצר (פתיחת תיק).
  // רק כשהקול פועל. בלחיצה הראשונה הדפדפן עוד "מתעורר", אז מנגנים אחרי שהוא מוכן.
  function ui(kind) {
    if (!enabled || hushed || !init()) return;
    const play = function () {
      if (!enabled || !live()) return;
      if (kind === 'open') {
        click(LEVEL.click * 1.3);
        setTimeout(function () { if (enabled) squelch(LEVEL.squelch * 0.45); }, 90);
      } else {
        click(LEVEL.click * 0.8);
      }
    };
    if (ctx.state === 'suspended') ctx.resume().then(play); else play();
  }

  function setEnabled(on) {
    enabled = on;
    if (master && !hushed) master.gain.setTargetAtTime(on ? 1 : 0, now(), 0.05);
  }

  root.KodKodSound = {
    unlock: unlock, setAmbient: setAmbient, rxStart: rxStart, rxEnd: rxEnd, tx: tx,
    pttDown: pttDown, pttUp: pttUp, setEnabled: setEnabled, ui: ui,
    get enabled() { return enabled; },
    get state() { return ctx ? ctx.state : 'none'; },
    get real() { return real; },
    level: function () { // עוצמה ממוצעת (RMS) של מה שיוצא, לבדיקות
      if (!meter) return 0;
      const d = new Float32Array(meter.fftSize); meter.getFloatTimeDomainData(d);
      let s = 0; for (let i = 0; i < d.length; i++) s += d[i] * d[i];
      return Math.sqrt(s / d.length);
    }
  };
})(typeof self !== 'undefined' ? self : this);
