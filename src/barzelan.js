/* ברזלן: משחק יומי של תשובות נדירות. חמש שאלות ביום, 20 שניות לכל אחת, ולכל תשובה דרגה שנקבעה מראש.
 * השאלות והדרגות: content/barzelan.json. ההשוואה: src/barzelan-match.js. העיצוב: src/barzelan.css.
 *
 * app.js משתמש ב:
 *   mount(root, { sound, exit })  מצייר את המסך. sound = { on(), toggle() } של קודקוד.
 *   unmount()                     עוצר שעון, ציור וצליל. נקרא בכל ציור של app.js.
 *   shareText(done, number)       הטקסט לשיתוף (גם לבדיקות).
 *   dayOf(days, date)             השאלות והמספר של תאריך (גם לבדיקות).
 *   today()                       מה להראות במסך הבית: { state: 'new' | 'open' | 'done', best, badge }.
 *
 * במכשיר נשמרים kodkod.barzelan.day (המשחק של היום) ו-kodkod.barzelan.misses (תשובות שלא ברשימה).
 */
(function () {
  'use strict';
  const RANKS = ['', 'סג"מ', 'סגן', 'סרן', 'רס"ן', 'סא"ל', 'אל"ם', 'תא"ל', 'אלוף', 'רא"ל'];
  const LINES = ['אין דרגה על השאלה הזאת.', 'התשובה שכולם אומרים.', 'עדיין די צפוי.', 'לא רע.', 'כבר לא מובן מאליו.',
    'לא רבים היו כותבים את זה.', 'יפה. זה כבר לא נפוץ.', 'נדיר.', 'נדיר מאוד.', 'חזק וברור. אין נדיר מזה.'];
  const LIMIT = 20000;
  const DAY_KEY = 'kodkod.barzelan.day', MISS_KEY = 'kodkod.barzelan.misses', MISS_MAX = 500;
  const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const M = window.KodKodBarzelanMatch;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function read(k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }
  function write(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }

  /* ---------- היום ---------- */

  function dateKey() {
    const d = new Date(), two = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate());
  }
  // done = התשובות עד עכשיו, { n, r } או r: 0 כשנגמר הזמן. at = מתי נפתחה השאלה הנוכחית, או null בין שאלות
  function load() {
    const s = read(DAY_KEY, null);
    return s && s.date === dateKey() && Array.isArray(s.done) ? s : { date: dateKey(), size: 0, done: [], at: null };
  }
  function best(done) { return done.reduce(function (m, d) { return Math.max(m, d.r); }, 0); }
  function today() {
    const s = load(), b = best(s.done), over = s.size > 0 && s.done.length >= s.size;
    return { state: over ? 'done' : s.done.length || s.at ? 'open' : 'new', best: RANKS[b], badge: b ? badge(b) : '' };
  }

  // היום של התאריך הזה: { number: "ברזלן 1", questions }. היום הראשון בקובץ הוא יום ההשקה, ואחריו לפי הסדר.
  // כשנגמרים הימים חוזרים להתחלה, והמספר ממשיך לעלות. לפני ההשקה מופיע היום הראשון.
  function dayOf(list, date) {
    const i = Math.max(0, Math.round((Date.parse(date) - Date.parse(list[0].id)) / 864e5));
    return { number: i + 1, questions: list[i % list.length].questions };
  }
  let days = null;
  function loadDay(date) {
    const got = days ? Promise.resolve(days) : fetch('content/barzelan.json', { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('barzelan ' + r.status); return r.json(); })
      .then(function (d) { days = d.days; return days; });
    return got.then(function (list) { return dayOf(list, date); });
  }

  /* ---------- שיתוף (Asper 28.12) ----------
   * ריבוע לכל שאלה, לפי הסדר, בלי התשובות. אותם צבעים מקיפים את הדרגה במשחק (TINTS). */

  const LINK = 'terzothethird.github.io/kodkod';
  const SQUARES = ['⬛', '⬜', '🟦', '🟨', '🟥'], TINTS = ['#443630', '#f4ebdd', '#4f9dff', '#ffce3a', '#ff5a40'];
  function tier(r) { return !r ? 0 : r < 4 ? 1 : r < 7 ? 2 : r < 9 ? 3 : 4; } // בלי, פסים, עלים, אלופים, רא"ל
  function squares(done) { return done.map(function (d) { return SQUARES[tier(d.r)]; }).join(''); }
  function shareText(done, number) {
    // לריבועים אין כיוון משלהם. סימן ימין-לשמאל משני הצדדים שומר שהשאלה הראשונה תהיה מימין בכל אפליקציה
    const rtl = function (s) { return '\u200f' + s + '\u200f'; };
    const ranked = done.filter(function (d) { return d.r; }).length;
    return [rtl('ברזלן ' + number + ' · ' + ranked + '/' + done.length), rtl('הכי גבוה: ' + (RANKS[best(done)] || 'בלי דרגה')), '',
      rtl(squares(done)), '', LINK].join('\n');
  }

  /* ---------- דרגות (מדי עבודה, ירוק על חאקי, נבנות מלמטה) ---------- */

  const LEAF = 'M0-13.5C2.3-11.5 3.8-7.5 3.4-3.7 5.8-5.9 9-6 13.4-5.4 12-2 10.2.6 7.4 1.8 9.2 3.6 10.2 6 11.2 8.1 7.6 9.7 4 9 1 6.2 1 9 1.2 11 1.8 13H-1.8C-1.2 11-1 9-1 6.2-4 9-7.6 9.7-11.2 8.1-10.2 6-9.2 3.6-7.4 1.8-10.2.6-12-2-13.4-5.4-9-6-5.8-5.9-3.4-3.7-3.8-7.5-2.3-11.5 0-13.5Z';
  const PAIR = 'M0 0C-.6 2.6-3.8 4.1-9.6 3.3-7.4 2.6-5.6 1.2-4.6 0-5.6-1.2-7.4-2.6-9.6-3.3-3.8-4.1-.6-2.6 0 0Z';
  const SWORD = '<g transform="translate(25 86.4)"><path transform="rotate(-30.5)" d="M-17-3.1C-15.6-1.9-14.4-1.7-13-1.7H12.5C14.4-1.7 16-.9 17.4.4 15.8 1.5 14.2 1.8 12.5 1.8H-13C-14.4 1.8-15.6 2-17 3.1Z"/>' +
    '<g transform="rotate(30.5)" class="ol"><path d="M-18.3-.6C-14.6-2.4-11-1.8-7.6.2-11 1.8-14.6 1.6-18.3-.6Z"/>' +
    [-3, 1.7, 6.4, 11.6].map(function (x) { return '<path transform="translate(' + x + ' 0)" d="' + PAIR + '"/>'; }).join('') +
    '<path d="M10.8-.7H14L17.4-1.5V1.5L14 .7H10.8Z"/></g></g>';
  function leaf(y) { return '<g transform="translate(25 ' + y + ')"><path d="' + LEAF + '"/></g>'; }
  function badge(r, fresh) {
    const parts = [];
    let i;
    if (r < 4) for (i = 0; i < r; i++) parts.push('<rect x="6" y="' + (79 - i * 16.5) + '" width="38" height="14"/>');
    else if (r < 7) for (i = 0; i < r - 3; i++) parts.push(leaf(83.5 - i * 28.8));
    else { parts.push(SWORD); for (i = 0; i < r - 7; i++) parts.push(leaf(63.3 - i * 28.8)); }
    if (fresh) parts.push('<g class="new">' + parts.pop() + '</g>');
    return '<svg class="bz-slide" viewBox="0 0 50 103" aria-hidden="true">' + parts.join('') + '</svg>';
  }

  /* ---------- צליל: רחש קשר שמתנקה ככל שהדרגה עולה ---------- */

  const NOTES = [0, 262, 294, 330, 349, 392, 440, 494, 523, 659];
  let ac = null, hissGain = null, sound = null;
  function audio() {
    if (!sound.on()) return;
    try {
      if (!ac) {
        ac = new (window.AudioContext || window.webkitAudioContext)();
        const buf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), d = buf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        const src = ac.createBufferSource(), band = ac.createBiquadFilter();
        src.buffer = buf; src.loop = true;
        band.type = 'bandpass'; band.frequency.value = 1500; band.Q.value = 0.6;
        hissGain = ac.createGain(); hissGain.gain.value = 0;
        src.connect(band).connect(hissGain).connect(ac.destination);
        src.start();
      }
      ac.resume();
    } catch (e) { ac = null; }
  }
  function hiss(v) { if (ac && hissGain) hissGain.gain.setTargetAtTime(sound.on() ? v : 0, ac.currentTime, 0.07); }
  function tone(f, len, vol, at, type) {
    if (!ac || !sound.on()) return;
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + (at || 0);
    o.type = type || 'triangle'; o.frequency.value = f;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(ac.destination);
    o.start(t); o.stop(t + len + 0.02);
  }

  /* ---------- תשובות שלא ברשימה ----------
   * נשמרות במכשיר. בשרת המקומי (serve.py) הן נכתבות גם ל-ניסויים/shomer/results/barzelan-misses.json. */

  function keepMiss(q, text) {
    const all = read(MISS_KEY, []);
    if (all.some(function (m) { return m.q === q && M.norm(m.t) === M.norm(text); })) return;
    all.push({ q: q, t: text.slice(0, 80), at: new Date().toISOString() });
    write(MISS_KEY, all.slice(-MISS_MAX));
    if (LOCAL) fetch('/barzelan-misses', { method: 'POST', body: JSON.stringify(all.slice(-MISS_MAX)) }).catch(function () { /* שרת אחר, נשאר במכשיר */ });
  }

  /* ---------- המסך ---------- */

  let stop = null; // מפרק את המסך הפתוח
  function unmount() { if (stop) { stop(); stop = null; } }

  function mount(root, opts) {
    unmount();
    sound = opts.sound;
    const box = document.createElement('div');
    box.className = 'bz';
    box.innerHTML =
      '<div class="bz-rays"></div><canvas class="bz-wave" aria-hidden="true"></canvas>' +
      '<div class="bz-bar"><button type="button" class="bz-back" data-do="exit">תיקים ›</button><div class="bz-dots" aria-hidden="true"></div>' +
      '<button type="button" class="bz-mute" data-do="mute"></button></div>' +
      '<div class="bz-mid"><p class="bz-load">טוען…</p></div><div class="bz-sr" aria-live="assertive"></div>';
    root.appendChild(box);
    const $ = function (c) { return box.querySelector('.bz-' + c); };
    const mid = $('mid'), sr = $('sr');
    let alive = true, S = load(), Q = [], number = 1, view = '', run = 0, skip = false, climbing = false, ticker = 0, lastSec = 20;

    function save() { S.size = Q.length; write(DAY_KEY, S); }
    function show(name, html) { view = name; mid.className = 'bz-mid bz-is-' + name; mid.innerHTML = html; }
    function focus(c) { const n = $(c); if (n) n.focus({ preventScroll: true }); }
    function qi() { return S.done.length; } // השאלה הפתוחה

    /* רקע: גלי קשר רועשים שנרגעים לקו נקי, וניצוצות */
    const cv = $('wave'), cx = cv.getContext('2d');
    let W = 0, H = 0, noise = 0.55, goal = 0.55, kick = 0, sparks = [], raf = 0, last = 0, tint = TINTS[4];
    function paint(t) {
      cx.clearRect(0, 0, W, H);
      const top = box.classList.contains('bz-top'), mean = H * 0.46;
      for (let k = 0; k < 5; k++) {
        cx.beginPath();
        cx.strokeStyle = top ? '#140705' : k ? tint : '#ffc2b0';
        cx.globalAlpha = (k ? 0.13 + 0.05 * k : 0.4) * (k ? 0.35 + noise : 1) * (top ? 0.35 : 1);
        cx.lineWidth = k ? 1.5 : 2;
        const amp = H * (0.045 + 0.035 * k) * (noise + kick * 0.7);
        for (let x = 0; x <= W; x += 5) {
          const wave = Math.sin(x * 0.012 * (1 + k * 0.22) + t * 0.0011 * (k % 2 ? -1 : 1) + k) * (H * 0.03 + amp);
          const y = mean + Math.sin(Math.PI * x / W) * (wave + (Math.random() - 0.5) * amp * 2.2);
          if (x) cx.lineTo(x, y); else cx.moveTo(x, y);
        }
        cx.stroke();
      }
      sparks.forEach(function (p) {
        cx.save(); cx.translate(p.x, p.y); cx.rotate(p.a);
        cx.globalAlpha = Math.min(1, p.l * 1.6); cx.fillStyle = p.c;
        cx.fillRect(-p.s, -p.s * 0.35, p.s * 2, p.s * 0.7);
        cx.restore();
      });
      cx.globalAlpha = 1;
    }
    function frame(t) {
      raf = 0;
      const dt = Math.min(0.05, (t - last) / 1000);
      last = t;
      noise += (goal - noise) * dt * 4; kick *= Math.pow(0.02, dt);
      sparks.forEach(function (p) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 520 * dt; p.vx *= 0.985; p.a += p.w * dt; p.l -= dt * 0.55; });
      sparks = sparks.filter(function (p) { return p.l > 0 && p.y < H + 30; });
      paint(t); animate();
    }
    function animate() { if (alive && !raf && !calm.matches && !document.hidden) raf = requestAnimationFrame(frame); }
    function size() {
      const d = Math.min(2, window.devicePixelRatio || 1);
      W = cv.clientWidth; H = cv.clientHeight; cv.width = W * d; cv.height = H * d;
      cx.setTransform(d, 0, 0, d, 0, 0); paint(0);
    }
    function burst(n, top) {
      if (calm.matches) return;
      const c = top ? ['#140705', '#fff', '#ffc2b0'] : [tint, tint, '#f4ebdd'];
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.283, v = 140 + Math.random() * (top ? 760 : 430);
        sparks.push({ x: W / 2, y: H * 0.4, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 160, a: a, w: (Math.random() - 0.5) * 14,
          s: 3 + Math.random() * (top ? 7 : 4), l: 0.7 + Math.random() * 0.7, c: c[i % 3] });
      }
    }
    const watch = new ResizeObserver(size);
    watch.observe(cv);
    function onHide() { if (document.hidden) hiss(0); animate(); }
    document.addEventListener('visibilitychange', onHide);

    function mood(r) {
      goal = r ? Math.max(0, 0.62 - r * 0.068) : 0.55;
      tint = TINTS[r ? tier(r) : 4]; // בלי דרגה הרקע נשאר וורמיליון
      box.style.setProperty('--tint', tint);
      box.style.setProperty('--glow', r ? 0.1 + r * 0.05 : 0.12);
      box.classList.toggle('bz-top', r === 9);
      if (calm.matches) { noise = goal; paint(0); }
    }
    function drawBar() {
      const wait = climbing ? S.done.length - 1 : S.done.length; // הדרגה נכנסת לשורה רק בסוף הטיפוס
      $('dots').innerHTML = Q.map(function (q, i) {
        const d = i < wait ? S.done[i] : null;
        return '<i class="' + (d ? 'full' : i === wait ? 'now' : '') + '"' + (d ? ' style="--tint:' + TINTS[tier(d.r)] + '"' : '') + '>' + (d ? badge(d.r) : '') + '</i>';
      }).join('');
      const b = $('mute');
      b.setAttribute('aria-label', 'צליל');
      b.setAttribute('aria-pressed', String(sound.on()));
      b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9Z"/>' +
        (sound.on() ? '<path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a9 9 0 0 1 0 12"/>' : '<path d="m17 9 5 6M22 9l-5 6"/>') + '</svg>';
    }

    /* פתיחה, שאלה */
    function intro() {
      mood(0); drawBar();
      show('start', '<h2>ברזלן</h2><p>' + (Q.length === 5 ? 'חמש' : Q.length) + ' שאלות, 20 שניות לכל אחת. ככל שהתשובה שלך נדירה יותר, הדרגה גבוהה יותר.</p>' +
        '<button type="button" class="btn" data-do="ask">התחל</button>');
    }
    // השעון רץ מהרגע שהשאלה נפתחה ועד תשובה סופית: גם בזמן "התכוונת ל...", וגם אם יצאו מהמסך או רעננו
    function ask() {
      run++;
      if (!S.at) { S.at = Date.now(); save(); }
      const q = Q[qi()];
      mood(0); drawBar(); lastSec = 20;
      show('ask', '<h2>' + q.q.split(' ').map(function (w, i) { return '<span style="--i:' + i + '">' + esc(w) + '</span>'; }).join(' ') + '</h2>' +
        '<p class="bz-more">' + esc(q.d) + '</p>' +
        '<div class="bz-clock" aria-hidden="true"><b></b><span><i></i></span></div>' +
        '<form><input class="bz-in" autocomplete="off" enterkeyhint="send" maxlength="80" aria-label="התשובה שלך" placeholder="התשובה שלך"><button class="btn">שלח</button></form>' +
        '<div class="bz-say" aria-live="polite"></div>');
      tick(); focus('in');
    }
    function tick() {
      if (view !== 'ask') return;
      const left = Math.max(0, LIMIT - (Date.now() - S.at)), sec = Math.ceil(left / 1000), c = $('clock');
      c.querySelector('b').textContent = sec;
      c.querySelector('i').style.transform = 'scaleX(' + left / LIMIT + ')';
      c.classList.toggle('hot', sec <= 5);
      goal = 0.9 - 0.5 * left / LIMIT;
      if (sec !== lastSec) {
        lastSec = sec;
        if (sec <= 5 && sec > 0) { tone(sec % 2 ? 880 : 740, 0.08, 0.1, 0, 'square'); kick = 0.6; }
        if (sec === 5) sr.textContent = 'נשארו 5 שניות';
      }
      if (!left) late();
    }
    ticker = setInterval(tick, 100);

    function finishQuestion(d) { S.done.push(d); S.at = null; save(); }
    function late() {
      const t = $('in').value.trim(), q = Q[qi()], r = t ? M.answer(q.items, t, q) : {};
      if (r.hit) return climb(r.hit); // תשובה שנכתבה ולא נשלחה עדיין נחשבת
      run++;
      finishQuestion({ n: '', r: 0 });
      kick = 1.4;
      tone(196, 0.35, 0.14, 0, 'sawtooth'); tone(131, 0.6, 0.14, 0.2, 'sawtooth');
      stage(); face(0); drawBar(); result();
    }
    function say(html, soft) {
      $('say').innerHTML = html; kick = 1; audio();
      if (soft) { tone(392, 0.14, 0.09); tone(523, 0.2, 0.09, 0.1); $('say').querySelector('.btn').focus({ preventScroll: true }); return; }
      const f = mid.querySelector('form');
      f.classList.remove('shake'); void f.offsetWidth; f.classList.add('shake');
      tone(150, 0.18, 0.12, 0, 'square');
    }
    function unlisted(t) {
      keepMiss(Q[qi()].k, t);
      say('<p><b>"' + esc(t) + '" עוד לא ברשימה שלנו.</b><br>זה לא אומר שטעית. אפשר לנסות תשובה אחרת.</p>');
      $('in').select();
    }
    function submit() {
      const t = $('in').value.trim();
      if (!t) return;
      const q = Q[qi()], r = M.answer(q.items, t, q);
      if (r.hit) climb(r.hit);
      else if (r.ask) {
        say('<p>התכוונת ל...<b class="bz-mean">' + esc(r.ask.n) + '?</b></p><div class="bz-row"><button type="button" class="btn" data-pick="' + esc(r.ask.n) + '">כן</button>' +
          '<button type="button" class="btn ghost" data-do="no">לא</button></div>', true);
      } else if (r.vague) say('<p><b>צריך לדייק.</b> זה מתאים ליותר מתשובה אחת, או רק לחלק ממנה.</p>');
      else unlisted(t);
    }

    /* הדרגה מטפסת */
    function stage() { show('stage', '<div class="bz-ins"></div><div class="bz-rank" aria-hidden="true"></div><div class="bz-res"></div>'); }
    function face(r, fresh) {
      $('ins').innerHTML = badge(r, fresh);
      const old = $('rank'), n = old.cloneNode();
      n.textContent = RANKS[r];
      old.replaceWith(n);
    }
    function pause(ms, id) {
      return new Promise(function (ok) {
        const t0 = performance.now();
        (function check() { if (id !== run || skip || performance.now() - t0 >= ms) ok(); else setTimeout(check, 30); })();
      });
    }
    async function climb(x) {
      const id = ++run, top = x.r === 9;
      finishQuestion({ n: x.n, r: x.r });
      skip = calm.matches; climbing = true;
      stage(); drawBar(); audio();
      mid.classList.add('wait');
      for (let r = skip ? x.r : 1; r <= x.r; r++) {
        if (skip) r = x.r;
        face(r, true); mood(r); kick = 1;
        hiss(0.075 * (1 - r / 10)); tone(NOTES[r], 0.2, 0.13);
        if (navigator.vibrate) navigator.vibrate(12);
        await pause(230 + r * r * 12, id);
        if (id !== run) return;
      }
      climbing = false;
      mid.classList.remove('wait'); void mid.offsetWidth; mid.classList.add('land');
      kick = top ? 1.6 : 0.6; hiss(0); burst(top ? 150 : x.r * 9, top); drawBar();
      if (top) [523, 659, 784, 1047].forEach(function (f, i) { tone(f, 1.5, 0.1, i * 0.09); });
      else if (x.r > 5) [NOTES[x.r], NOTES[x.r] * 1.5].forEach(function (f) { tone(f, 0.6, 0.09); });
      else tone(NOTES[x.r] / 2, 0.4, 0.16);
      result();
    }
    function result() {
      const d = S.done[S.done.length - 1];
      mood(d.r);
      sr.textContent = d.r ? d.n + ': ' + RANKS[d.r] : 'נגמר הזמן';
      $('res').innerHTML = '<b>' + (d.r ? esc(d.n) : 'נגמר הזמן') + '</b><p>' + LINES[d.r] + '</p>' +
        '<button type="button" class="btn" data-do="next">' + (S.done.length === Q.length ? 'לסיכום' : 'לשאלה הבאה') + '</button>';
      $('res').querySelector('.btn').focus({ preventScroll: true });
    }

    /* סיכום, והרשימה המלאה של היום */
    function end(fresh) {
      run++;
      const m = best(S.done);
      mood(0); drawBar();
      show('end', '<h2>' + (m ? 'הדרגה הגבוהה שלך: ' + RANKS[m] : 'הפעם נשארת בלי דרגה') + '</h2><ol>' +
        S.done.map(function (d, i) {
          return '<li class="' + (m && d.r === m ? 'best' : '') + '" style="--i:' + i + ';--tint:' + TINTS[tier(d.r)] + '">' + badge(d.r) + '<span>' + (d.r ? esc(d.n) : 'נגמר הזמן') +
            '<small>' + esc(Q[i].s) + '</small></span><strong>' + (RANKS[d.r] || 'בלי דרגה') + '</strong></li>';
        }).join('') + '</ol><div class="bz-squares" dir="rtl" aria-hidden="true">' + S.done.map(function (d) { return '<i style="--tint:' + TINTS[tier(d.r)] + '"></i>'; }).join('') + '</div>' +
        '<button type="button" class="btn bz-share" data-do="share">לשתף את התוצאה</button><p class="bz-shared" aria-live="polite">בלי התשובות עצמן. השאלות הבאות מגיעות מחר.</p>' +
        '<div class="bz-row"><button type="button" class="btn ghost" data-do="exit">חזרה לתיקים</button>' +
        '<button type="button" class="btn ghost" data-do="all" aria-expanded="false">הרשימה המלאה של היום</button></div>' +
        (LOCAL ? '<button type="button" class="bz-again" data-do="again">לשחק שוב (רק במחשב הזה, לבדיקה)</button>' : '') +
        '<div class="bz-all" hidden></div>');
      if (!fresh) return;
      S.done.forEach(function (d, i) { if (d.r) tone(NOTES[d.r], 0.3, 0.1, i * 0.16); });
      burst(m * 8);
    }
    function full(i) {
      const q = Q[i], d = S.done[i];
      const mine = function (x) { return d.r > 0 && x.n === d.n; };
      let h = '<div class="bz-tabs">' + Q.map(function (x, j) { return '<button type="button" data-q="' + j + '" aria-pressed="' + (j === i) + '">' + esc(x.s) + '</button>'; }).join('') + '</div>';
      for (let r = 9; r; r--) {
        const l = q.items.filter(function (x) { return x.r === r; }).sort(function (a, b) { return mine(b) - mine(a); });
        if (l.length) {
          h += '<section>' + badge(r) + '<div><h3>' + RANKS[r] + ' <small>' + l.length + '</small></h3><p>' + l.map(function (x) {
            return mine(x) ? '<mark>' + esc(x.n) + ' (התשובה שלך)</mark>' : '<span>' + esc(x.n) + '</span>';
          }).join('') + '</p></div></section>';
        }
      }
      $('all').innerHTML = h;
    }

    // בטלפון נפתח חלון השיתוף. במחשב, או אם החלון לא נפתח, הטקסט מועתק
    async function share() {
      const text = shareText(S.done, number), note = $('shared');
      if (navigator.share && matchMedia('(pointer: coarse)').matches) {
        try { await navigator.share({ text: text }); return; } catch (e) { if (e.name === 'AbortError') return; }
      }
      try {
        await navigator.clipboard.writeText(text);
        note.textContent = 'הועתק. אפשר להדביק בכל צ\'אט.';
      } catch (e) {
        note.innerHTML = 'ההעתקה חסומה בדפדפן הזה. אפשר לסמן ולהעתיק מכאן:<textarea readonly rows="6" dir="rtl"></textarea>';
        const box2 = note.querySelector('textarea');
        box2.value = text; box2.select();
      }
    }

    const ACT = {
      share: share,
      exit: function () { opts.exit(); },
      mute: function () { sound.toggle(); hiss(0); audio(); tone(523, 0.16, 0.12); drawBar(); },
      ask: function () { audio(); [262, 330, 392].forEach(function (f, i) { tone(f, 0.2, 0.1, i * 0.08); }); ask(); },
      no: function () { unlisted($('in').value.trim()); },
      next: function () { audio(); if (S.done.length === Q.length) end(true); else ask(); },
      again: function () { S = { date: dateKey(), size: 0, done: [], at: null }; save(); intro(); window.scrollTo(0, 0); },
      all: function (b) {
        const open = $('all').hidden;
        $('all').hidden = !open;
        b.setAttribute('aria-expanded', String(open));
        b.textContent = open ? 'הסתרת הרשימה' : 'הרשימה המלאה של היום';
        if (open) { full(0); $('all').scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth', block: 'start' }); }
      }
    };
    box.addEventListener('click', function (e) {
      const b = e.target.closest('button');
      if (!b) { if (climbing) skip = true; return; } // נגיעה מקצרת את הטיפוס
      if (b.dataset.do) ACT[b.dataset.do](b);
      else if (b.dataset.q) { full(+b.dataset.q); $('all').querySelector('[aria-pressed=true]').focus({ preventScroll: true }); }
      else if (b.dataset.pick) climb(Q[qi()].items.find(function (x) { return x.n === b.dataset.pick; }));
    });
    box.addEventListener('submit', function (e) { e.preventDefault(); submit(); });
    box.addEventListener('input', function () { $('say').innerHTML = ''; kick = Math.min(1, kick + 0.45); });

    stop = function () {
      alive = false; run++;
      clearInterval(ticker); cancelAnimationFrame(raf); watch.disconnect();
      document.removeEventListener('visibilitychange', onHide);
      hiss(0);
    };

    loadDay(S.date).then(function (day) {
      if (!alive) return;
      Q = day.questions; number = day.number; animate();
      if (S.size && S.size !== Q.length) S = { date: S.date, size: 0, done: [], at: null }; // השאלות של היום הוחלפו באמצע היום
      if (S.done.length >= Q.length) end(false);
      else if (S.at) ask();
      else if (S.done.length) { stage(); face(S.done[S.done.length - 1].r); drawBar(); result(); }
      else intro();
    }).catch(function (e) {
      if (alive) mid.innerHTML = '<p>לא הצלחנו לטעון את השאלות. נסו שוב כשיש חיבור.</p>';
      if (window.console) console.error(e);
    });
  }

  window.KodKodBarzelan = { mount: mount, unmount: unmount, today: today, shareText: shareText, dayOf: dayOf };
})();
