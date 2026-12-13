/* ערפל: אגף בתוך קודקוד (5.12.2026).
 * המשחק = התרחיש "לכבוש את כפר נטע" מהניסוי (ניסויים/shomer/mevin/play.js), בלי שינוי בקוד שלו.
 * הקבצים של הניסוי מועתקים ל-arafel/lib/ ב-tools/sync_arafel.py (גם make_site.py מריץ אותו), כך שתיקונים בניסוי נכנסים לכאן.
 * מה שכאן: המפה (מ-map-data.js), הצ'אטים על המפה, השעון, והחיבור בין המפה למנוע.
 * המנוע עובד עם גרף של מקומות; כאן מחליפים לו את הגרף ואת המיקומים בנתונים של מפת המשבצות (adaptWorld).
 * בלי AI בגרסה הזו (Maul, 5.12): הקוד מבין, וכשהוא לא בטוח הדמות שואלת חזרה.
 */
(function () {
  'use strict';
  const $ = function (id) { return document.getElementById(id); };
  const esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  const M = window.ARAFEL_MAP, U = 100, NS = 'http://www.w3.org/2000/svg';
  const W_ = M.cols * U, H_ = M.rows * U;
  const pad = function (n) { return ('0' + n).slice(-2); };
  const nc = function (s) { return { c: +s.slice(0, 2), r: +s.slice(2) }; };
  const ctrNc = function (s) { const p = nc(s); return [p.c * U + U / 2, p.r * U + U / 2]; };

  // ghouls.js קורא את קובץ הדמויות מהשורש של שרת הניסוי. כאן הוא ב-lib/
  const realFetch = window.fetch.bind(window);
  window.fetch = function (u, o) { if (u === '/arafel-characters.md') u = 'lib/arafel-characters.md'; return realFetch(u, o); };

  // ---------- חיבור המנוע למפה ----------
  const EDGE = {}; // "a|b" -> משבצות מ-a ל-b
  function adaptWorld() {
    const MP = window.MevinPlay, G0 = MP.GRAPH, MAP = MP.MAP;
    Object.keys(G0).forEach(function (k) { delete G0[k]; });
    M.edges.forEach(function (e) {
      (G0[e[0]] = G0[e[0]] || {})[e[1]] = e[2]; (G0[e[1]] = G0[e[1]] || {})[e[0]] = e[2];
      EDGE[e[0] + '|' + e[1]] = e[3]; EDGE[e[1] + '|' + e[0]] = e[3].slice().reverse();
    });
    // המנוע מודד מרחק ביחידות של 100 = 1 ק"מ. משבצת = 500 מ' = 50 יחידות
    const k = M.cellMeters / 10;
    MAP.W = M.cols * k; MAP.H = M.rows * k;
    Object.keys(MAP.places).forEach(function (id) { delete MAP.places[id]; });
    Object.keys(M.places).forEach(function (id) { const p = nc(M.places[id]); MAP.places[id] = [(p.c + 0.5) * k, (p.r + 0.5) * k]; });
    MAP.grid = function (x, y) { return pad(Math.floor(x / k)) + pad(Math.floor(y / k)); };
  }

  // ---------- מצב ----------
  const S = { contours: true, range: true, night: false, truth: false, sel: null, chat: null, speed: 0.1667 };
  let G, CH, W, guard, R = {}, unread = {}, MARKS = [], markSeq = 1, acc = 0, won = false, quiet = false; // quiet = שחזור משחק שמור (save.js): בלי ציור
  const STAFF = ['bn', 'intel', 'deputy', 'group'];
  const WIDE = '(min-width: 900px), (orientation: landscape) and (max-height: 520px)'; // כמו ב-arafel.css: השיחה בצד
  const UNIT_IDS = ['p1', 'p2', 'p3', 'p4'], INF_IDS = ['p1', 'p2', 'p3'];
  const SCR = {}; // איפה כל יחידה צוירה (לאפקטים)
  const INIT = { p1: 'א', p2: 'ק', p3: 'ע', p4: 'ס' }; // כמו בניסוי: אלפא, קמולוס, אומגה, סוויס

  // הזמן רץ רק כשאין מסך מעל המפה: התדריך, או מסך הפתיחה (title.js, 10.12)
  const running = function () { return $('brief').hidden && $('title').hidden; };
  const nameOf = function (id) { return id === 'group' ? 'קבוצתי' : id === 'player' ? 'אתה' : (CH[id] ? CH[id].name : id); };
  const roleOf = function (id) { return id === 'group' ? 'כל המפקדים' : (CH[id] ? CH[id].role : ''); };
  const shortRole = function (id) { return { bn: 'מג"ד', intel: 'מודיעין', deputy: 'סגן', group: 'כולם' }[id] || roleOf(id); };

  // איפה יחידה עכשיו (משבצת, עם חלקי משבצת בתנועה)
  // ---------- תנועה טבעית (5.12, Maul: "הם לא הולכים בשביל") ----------
  // קודם: קו שבור בין מרכזי משבצות, מהירות קבועה, קפיצה פעם בדקת משחק, וחזרה לנקודת היציאה כשנתקלו באויב.
  // עכשיו: מסלול מוחלק (כמו הדרכים בציור), מהירות לפי השטח (דרך מהר, גבעה לאט), תנועה רציפה בין דקות, ועצירה לפני המקום.
  const ROUTE = {}; // "a|b" -> { pts, cum }
  function smoothRoute(cells) {
    let pts = cells.map(ctrNc);
    for (let it = 0; it < 3 && pts.length > 2; it++) {
      const q = [pts[0]];
      for (let i = 0; i < pts.length - 1; i++) { const A = pts[i], B = pts[i + 1]; q.push([A[0] * .75 + B[0] * .25, A[1] * .75 + B[1] * .25], [A[0] * .25 + B[0] * .75, A[1] * .25 + B[1] * .75]); }
      q.push(pts[pts.length - 1]); pts = q;
    }
    const cum = [0];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      const t = (M.terrain[Math.floor(my / U)] || '')[Math.floor(mx / U)] || 'o';
      cum.push(cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]) / ((M.speedKmh && M.speedKmh[t]) || 4.5));
    }
    const tot = cum[cum.length - 1] || 1;
    return { pts: pts, cum: cum.map(function (c) { return c / tot; }) };
  }
  function along(r, f) {
    f = Math.min(1, Math.max(0, f));
    let i = 0; while (i < r.cum.length - 2 && r.cum[i + 1] < f) i++;
    const a = r.pts[i], b = r.pts[i + 1] || a, d = (r.cum[i + 1] - r.cum[i]) || 1, t = Math.min(1, Math.max(0, (f - r.cum[i]) / d));
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  }
  const routeOf = function (a, b) { const k = a + '|' + b; if (!ROUTE[k] && EDGE[k]) ROUTE[k] = smoothRoute(EDGE[k]); return ROUTE[k]; };
  function legF(u) { // כמה מהקטע עברו, כולל חלק הדקה שכבר עבר בשעון (acc)
    const tot = u.leg.total || 1, part = S.speed && running() ? Math.min(.999, acc) : 0;
    return Math.min(1, Math.max(0, (tot - u.leg.left + part) / tot));
  }
  function unitXY(u) {
    if (u.leg) { const r = routeOf(u.leg.from, u.leg.to); if (r) return along(r, legF(u)); }
    // נתקלו באויב בדרך: עצרו לפני המקום (u.halt במנוע, 13.12: גם כשהמגע נגמר, עד שזזים משם)
    if (u.halt && !u.fighting) { const r = routeOf(u.at, u.halt.to); if (r) return along(r, 1 - u.halt.left / (u.halt.total || 1)); }
    return ctrNc(M.places[u.at]);
  }
  // המסלול שנשאר (לקו מקווקו לפני יחידה בתנועה)
  function routeAhead(u) {
    const o = u.order; if (!o || ['move', 'attack', 'withdraw'].indexOf(o.action) === -1 || u.fighting) return null;
    const out = [], P = window.MevinPlay.path;
    let from = u.at;
    let L = u.leg;
    if (!L && u.halt) { // עצרו באמצע קטע: ממשיכים קדימה, או חוזרים על אותה דרך (כמו במנוע)
      const d0 = o.via && !o.viaDone ? o.via : o.place, p0 = P(u.at, d0, o.avoid) || [], h = u.halt;
      L = p0[0] === h.to ? { from: u.at, to: h.to, left: h.left, total: h.total } : { from: h.to, to: u.at, left: h.total - h.left, total: h.total };
    }
    if (L) { const r = routeOf(L.from, L.to), f = L === u.leg ? legF(u) : 1 - L.left / (L.total || 1); if (r) { out.push(along(r, f)); r.pts.forEach(function (p, i) { if (r.cum[i] > f) out.push(p); }); } from = L.to; }
    const stops = (o.via && !o.viaDone ? [o.via] : []).concat([o.place]);
    stops.forEach(function (dest) {
      const nodes = [from].concat(P(from, dest, o.avoid) || []);
      for (let i = 0; i < nodes.length - 1; i++) { const r = routeOf(nodes[i], nodes[i + 1]); if (r) r.pts.forEach(function (p) { out.push(p); }); }
      from = dest;
    });
    return out.length > 1 ? out : null;
  }
  const xyNc = function (p) { return pad(Math.floor(p[0] / U)) + pad(Math.floor(p[1] / U)); };
  const firing = function (u) { return !!(u && u.fireAt && G.t <= u.fireUntil && u.ammo > 0); };
  function unitState(u) {
    if (firing(u)) return { st: 'fire', text: 'יורה על ' + G.place(u.fireAt) + ' עד ' + G.clock(u.fireUntil) };
    if (u.fighting) return { st: 'contact', text: 'בקרב ב' + G.place(u.fighting) };
    if (u.contact) return { st: 'contact', text: 'במגע מול ' + G.place(u.contact) };
    if (u.leg) return { st: 'move', text: 'בדרך ל' + G.place(u.order && u.order.place ? u.order.place : u.leg.to) };
    if (u.halt) return { st: 'ok', text: 'בין ' + G.place(u.at) + ' ל' + G.place(u.halt.to) };
    if (u.ammo != null && u.ammo < 35) return { st: 'ammo', text: 'ב' + G.place(u.at) + ' · תחמושת נמוכה' };
    return { st: 'ok', text: 'ב' + G.place(u.at) };
  }

  // ---------- קווי גובה מטבלת הגבהים ----------
  function buildContours() {
    const F = 4, gw = M.cols * F, gh = M.rows * F, g = new Float32Array(gw * gh);
    const hv = function (c, r) { c = Math.max(0, Math.min(M.cols - 1, c)); r = Math.max(0, Math.min(M.rows - 1, r)); return M.height[r][c]; };
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
      const x = (i + .5) / F - .5, y = (j + .5) / F - .5, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
      g[j * gw + i] = hv(x0, y0) * (1 - fx) * (1 - fy) + hv(x0 + 1, y0) * fx * (1 - fy) + hv(x0, y0 + 1) * (1 - fx) * fy + hv(x0 + 1, y0 + 1) * fx * fy;
    }
    for (let pass = 0; pass < 2; pass++) {
      const t = g.slice();
      for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
        let s = 0, n = 0;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const a = i + di, b = j + dj; if (a >= 0 && b >= 0 && a < gw && b < gh) { s += t[b * gw + a]; n++; } }
        g[j * gw + i] = s / n;
      }
    }
    let lo = Infinity, hi = -Infinity; g.forEach(function (v) { lo = Math.min(lo, v); hi = Math.max(hi, v); });
    const minor = [], index = [], k = U / F, px = function (i) { return ((i + .5) * k).toFixed(1); };
    const T = { 1: [[2, 3]], 2: [[1, 2]], 3: [[1, 3]], 4: [[0, 1]], 5: [[0, 3], [1, 2]], 6: [[0, 2]], 7: [[0, 3]], 8: [[0, 3]], 9: [[0, 2]], 10: [[0, 1], [2, 3]], 11: [[0, 1]], 12: [[1, 3]], 13: [[1, 2]], 14: [[2, 3]] };
    for (let lv = Math.ceil(lo / 10) * 10; lv <= hi; lv += 10) {
      const out = lv % 50 === 0 ? index : minor;
      for (let j = 0; j < gh - 1; j++) for (let i = 0; i < gw - 1; i++) {
        const a = g[j * gw + i], b = g[j * gw + i + 1], c = g[(j + 1) * gw + i + 1], d = g[(j + 1) * gw + i];
        const code = (a > lv ? 8 : 0) | (b > lv ? 4 : 0) | (c > lv ? 2 : 0) | (d > lv ? 1 : 0);
        if (code === 0 || code === 15) continue;
        const e = function (e) {
          if (e === 0) return [px(i + (lv - a) / (b - a)), px(j)];
          if (e === 1) return [px(i + 1), px(j + (lv - b) / (c - b))];
          if (e === 2) return [px(i + (lv - d) / (c - d)), px(j + 1)];
          return [px(i), px(j + (lv - a) / (d - a))];
        };
        T[code].forEach(function (s) { const p = e(s[0]), q = e(s[1]); out.push('M' + p[0] + ' ' + p[1] + 'L' + q[0] + ' ' + q[1]); });
      }
    }
    return { minor: minor.join(''), index: index.join('') };
  }

  // ---------- שכבות סטטיות ----------
  const svg = $('map'), edge = $('edge'), wrap = $('wrap');
  function el(tag, attrs, parent, text) {
    const n = document.createElementNS(NS, tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (text != null) n.textContent = text;
    if (parent) parent.appendChild(n);
    return n;
  }
  const ext = function (o) { return Object.assign({ 'vector-effect': 'non-scaling-stroke' }, o); };
  let mask, pMinor, pIndex, gContour, gDyn, gFx;

  // הצללת תבליט (6.12, Maul: "שהמפה תיראה הרבה יותר טוב"): אור מצפון-מערב על טבלת הגבהים, בגווני הכחול-לילה של העיצוב.
  // תמונה קטנה (4 פיקסלים למשבצת) שהדפדפן מחליק. רק ציור: לא משנה כלום במשחק
  function hillshade() {
    const F = 4, w = M.cols * F, h = M.rows * F, cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const cx = cv.getContext('2d'), img = cx.createImageData(w, h);
    const hv = function (x, y) { // גובה בנקודה (ביחידות משבצת), אינטרפולציה בין מרכזים
      x = Math.max(0, Math.min(M.cols - 1, x - .5)); y = Math.max(0, Math.min(M.rows - 1, y - .5));
      const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(M.cols - 1, x0 + 1), y1 = Math.min(M.rows - 1, y0 + 1), fx = x - x0, fy = y - y0;
      return M.height[y0][x0] * (1 - fx) * (1 - fy) + M.height[y0][x1] * fx * (1 - fy) + M.height[y1][x0] * (1 - fx) * fy + M.height[y1][x1] * fx * fy;
    };
    let lo = Infinity, hi = -Infinity;
    M.height.forEach(function (row) { row.forEach(function (v) { lo = Math.min(lo, v); hi = Math.max(hi, v); }); });
    const L = [-0.55, -0.6, 0.58]; // אור מצפון-מערב, מלמעלה
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const x = (i + .5) / F, y = (j + .5) / F, e = .25;
      const dx = (hv(x + e, y) - hv(x - e, y)) / (2 * e * M.cellMeters), dy = (hv(x, y + e) - hv(x, y - e)) / (2 * e * M.cellMeters);
      const n = [-dx * 6, -dy * 6, 1], nl = Math.hypot(n[0], n[1], n[2]);
      const lit = Math.max(-1, Math.min(1, (n[0] * L[0] + n[1] * L[1] + n[2] * L[2]) / nl / 0.58 - 1)); // 0 = שטוח
      const el_ = (hv(x, y) - lo) / ((hi - lo) || 1);
      const o = (j * w + i) * 4;
      // בסיס #0a1018, גבוה = כחול-אפור בהיר יותר, מדרון מואר = בהיר, מדרון בצל = כהה
      img.data[o] = 13 + el_ * 14 + lit * 34; img.data[o + 1] = 21 + el_ * 22 + lit * 48; img.data[o + 2] = 31 + el_ * 30 + lit * 62; img.data[o + 3] = 255;
    }
    cx.putImageData(img, 0, 0);
    return cv.toDataURL();
  }

  function buildStatic() {
    const C = buildContours();
    const defs = el('defs', {}, svg);
    // חור בערפל = עיגול עם מעבר רך (גרדיאנט, לא filter: טשטוש בתוך mask לא עובד בכל דפדפן)
    const hole = el('radialGradient', { id: 'hole' }, defs);
    el('stop', { offset: '0', 'stop-color': '#000', 'stop-opacity': 1 }, hole);
    el('stop', { offset: '.55', 'stop-color': '#000', 'stop-opacity': 1 }, hole);
    el('stop', { offset: '1', 'stop-color': '#000', 'stop-opacity': 0 }, hole);
    mask = el('mask', { id: 'fog', maskUnits: 'userSpaceOnUse', x: -500, y: -500, width: W_ + 1000, height: H_ + 1000 }, defs);
    const pat = el('pattern', { id: 'hatch', width: 14, height: 14, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, defs);
    el('line', { x1: 0, y1: 0, x2: 0, y2: 14, stroke: '#1a2b3b', 'stroke-width': 3 }, pat);
    el('rect', { x: -3000, y: -3000, width: W_ + 6000, height: H_ + 6000, fill: '#070c12' }, svg);
    el('rect', { width: W_, height: H_, fill: '#0a1018' }, svg);
    el('image', { href: hillshade(), x: 0, y: 0, width: W_, height: H_, preserveAspectRatio: 'none', opacity: .9 }, svg);
    gContour =el('g', { fill: 'none', 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, svg);
    pMinor = el('path', ext({ d: C.minor, stroke: '#2f5a78', 'stroke-width': .8 }), gContour);
    pIndex = el('path', ext({ d: C.index, stroke: '#5b95bd', 'stroke-width': 1.4 }), gContour);
    const gFeat = el('g', { fill: 'none' }, svg);
    el('rect', { x: -500, y: -500, width: W_ + 1000, height: H_ + 1000, fill: '#0a1018', 'fill-opacity': .6, mask: 'url(#fog)' }, svg);
    el('rect', { x: -500, y: -500, width: W_ + 1000, height: H_ + 1000, fill: 'url(#hatch)', mask: 'url(#fog)' }, svg);
    const gDim = el('g', { fill: 'none', mask: 'url(#fog)' }, svg);
    el('path', ext({ d: C.minor, stroke: '#16293a', 'stroke-width': .8 }), gDim);
    el('path', ext({ d: C.index, stroke: '#223a4f', 'stroke-width': 1.2 }), gDim);
    const gGrid = el('g', ext({ stroke: '#1f3447', 'stroke-width': 1 }), svg);
    for (let c = 0; c <= M.cols; c++) el('line', ext({ x1: c * U, y1: 0, x2: c * U, y2: H_, 'stroke-opacity': c % 2 ? .45 : 1 }), gGrid);
    for (let r = 0; r <= M.rows; r++) el('line', ext({ x1: 0, y1: r * U, x2: W_, y2: r * U, 'stroke-opacity': r % 2 ? .45 : 1 }), gGrid);
    gFx = el('g', { 'pointer-events': 'none' }, svg);
    gDyn = el('g', {}, svg);

    // דרך, ואדי וכפר: רק מטבלת השטח
    const T = function (c, r) { return M.terrain[r] && M.terrain[r][c]; };
    const links = function (code) {
      const isC = function (c, r) { const t = T(c, r); return t === code || (code === 'r' && t === 'b'); };
      const left = new Set(); for (let r = 0; r < M.rows; r++) for (let c = 0; c < M.cols; c++) if (isC(c, r)) left.add(c + ',' + r);
      const P = function (k) { return k.split(',').map(Number); };
      const nb = function (k) { const a = P(k), o = []; for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) if ((dr || dc) && left.has((a[0] + dc) + ',' + (a[1] + dr))) o.push((a[0] + dc) + ',' + (a[1] + dr)); return o; };
      const onEdge = function (k) { const a = P(k); return a[0] === 0 || a[1] === 0 || a[0] === M.cols - 1 || a[1] === M.rows - 1; };
      let d = '';
      while (left.size) {
        let cur = Array.from(left).find(onEdge) || Array.from(left).sort(function (a, b) { return nb(a).length - nb(b).length; })[0];
        const chain = [cur]; left.delete(cur); let dir = null;
        for (;;) {
          const n = nb(cur); if (!n.length) break;
          const a = P(cur);
          n.sort(function (x, y) {
            const sc = function (k) { const b = P(k), v = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(v[0], v[1]); return (dir ? (v[0] * dir[0] + v[1] * dir[1]) / l : 0) - nb(k).length * 0.01; };
            return sc(y) - sc(x);
          });
          const nx = n[0], b = P(nx);
          dir = [b[0] - a[0], b[1] - a[1]];
          n.forEach(function (k) { if (k !== nx) { const c = P(k); if (Math.abs(c[0] - b[0]) <= 1 && Math.abs(c[1] - b[1]) <= 1) left.delete(k); } });
          left.delete(nx); chain.push(nx); cur = nx;
        }
        if (chain.length < 2) continue;
        let pts = chain.map(function (k) { const a = P(k); return [a[0] * U + 50, a[1] * U + 50]; });
        if (onEdge(chain[0])) { const a = P(chain[0]); pts[0] = [a[0] === 0 ? 0 : a[0] === M.cols - 1 ? W_ : pts[0][0], a[1] === 0 ? 0 : a[1] === M.rows - 1 ? H_ : pts[0][1]]; }
        for (let it = 0; it < 3; it++) {
          const q = [pts[0]];
          for (let i = 0; i < pts.length - 1; i++) { const A = pts[i], B = pts[i + 1]; q.push([A[0] * .75 + B[0] * .25, A[1] * .75 + B[1] * .25], [A[0] * .25 + B[0] * .75, A[1] * .25 + B[1] * .75]); }
          q.push(pts[pts.length - 1]); pts = q;
        }
        d += 'M' + pts.map(function (p) { return p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join('L');
      }
      return d;
    };
    const dW = links('w'), dR = links('r');
    el('path', ext({ d: dW, stroke: '#5cc8ff', 'stroke-opacity': .7, 'stroke-width': 1.3, 'stroke-dasharray': '6 3 1 3', 'stroke-linecap': 'round' }), gFeat);
    el('path', ext({ d: dR, stroke: '#c9b58a', 'stroke-opacity': .55, 'stroke-width': 2.2, 'stroke-linecap': 'round' }), gFeat);
    el('path', ext({ d: dW, stroke: '#223a4f', 'stroke-width': 1.1, 'stroke-dasharray': '6 3 1 3' }), gDim);
    el('path', ext({ d: dR, stroke: '#2b3a44', 'stroke-width': 1.8 }), gDim);
    for (let r = 0; r < M.rows; r++) for (let c = 0; c < M.cols; c++) if (T(c, r) === 'b') {
      [[22, 24, 18], [56, 20, 22], [30, 58, 24], [62, 60, 16], [44, 40, 12]].forEach(function (h, i) {
        el('rect', ext({ x: c * U + h[0], y: r * U + h[1], width: h[2], height: h[2] * .8, fill: '#1b3247', stroke: '#5b95bd', 'stroke-width': .8, transform: 'rotate(' + (i * 7 - 10) + ' ' + (c * U + h[0]) + ' ' + (r * U + h[1]) + ')' }), gFeat);
      });
    }
  }

  // ---------- תצוגה: זום וגרירה ----------
  const V = { x: 0, y: 0, s: 0.3 };
  function clampV() {
    const vw = wrap.clientWidth / V.s, vh = wrap.clientHeight / V.s;
    // 6.12 (Maul: "אני לא יכול להזיז לצדדים"): קודם, כשהמפה כמעט נכנסה במסך, היה מרווח הזזה של 200 יחידות בלבד (פחות מ-150 פיקסלים),
    // וכשהיא נכנסה כולה היא ננעלה באמצע. עכשיו תמיד אפשר לגרור, עד שקצה המפה מגיע לאמצע המסך
    const mx = Math.max(200, vw / 2), my = Math.max(200, vh / 2);
    V.x = Math.max(-mx, Math.min(W_ + mx - vw, V.x));
    V.y = Math.max(-my, Math.min(H_ + my - vh, V.y));
  }
  function centerOn(p, fy) { V.x = p[0] - wrap.clientWidth / 2 / V.s; V.y = p[1] - wrap.clientHeight * (fy || .5) / V.s; clampV(); }
  function zoomAt(f, sx, sy) {
    const wx = V.x + sx / V.s, wy = V.y + sy / V.s;
    V.s = Math.max(0.12, Math.min(2.5, V.s * f)); V.x = wx - sx / V.s; V.y = wy - sy / V.s; clampV(); render();
  }

  // ---------- ציור דינמי ----------
  function ageTxt(min) {
    if (min < 1) return 'עכשיו';
    if (min < 60) return 'לפני ' + Math.round(min) + ' דק\'';
    const h = Math.floor(min / 60), m = Math.round(min % 60);
    return 'לפני ' + (h === 1 ? 'שעה' : h === 2 ? 'שעתיים' : h + ' שעות') + (m ? ' ו-' + m + ' דק\'' : '');
  }
  const fade = function (age) { return Math.max(0.28, 1 - age / 200); };
  const placeAtNc = function (code) { return Object.keys(M.places).find(function (id) { return M.places[id] === code; }); };

  function render() {
    if (!G) return;
    svg.setAttribute('viewBox', V.x + ' ' + V.y + ' ' + wrap.clientWidth / V.s + ' ' + wrap.clientHeight / V.s);
    const k = 1 / V.s, now = G.t;
    if (!quiet) watch();
    gContour.style.display = S.contours ? '' : 'none';
    pMinor.style.display = S.night ? 'none' : '';
    pIndex.setAttribute('stroke', S.night ? '#3f6f92' : '#5b95bd');

    const units = UNIT_IDS.map(function (id) { return { id: id, u: G.units[id], xy: unitXY(G.units[id]) }; });
    const hq = ctrNc(M.places.bayit);

    // ערפל: חורים סביב הכוחות שלנו ומסביב לדיווחים. דיווח ישן = חור קטן יותר
    while (mask.firstChild) mask.removeChild(mask.firstChild);
    el('rect', { x: -500, y: -500, width: W_ + 1000, height: H_ + 1000, fill: '#fff' }, mask);
    const holes = [];
    units.map(function (x) { return x.xy; }).concat([hq]).forEach(function (p) { const r = S.night ? 170 : 270; holes.push([p[0], p[1], r]); el('circle', { cx: p[0], cy: p[1], r: r, fill: 'url(#hole)' }, mask); });
    MARKS.forEach(function (m) {
      const p = ctrNc(m.nc), age = now - m.t, r = Math.max(0, 170 * (1 - age / 240));
      if (r > 10) { holes.push([p[0], p[1], r * 1.4]); el('circle', { cx: p[0], cy: p[1], r: r * 1.4, fill: 'url(#hole)', opacity: fade(age) }, mask); }
    });

    while (gDyn.firstChild) gDyn.removeChild(gDyn.firstChild);
    const at = function (x, y) { return el('g', { transform: 'translate(' + x + ' ' + y + ') scale(' + k + ')' }, gDyn); };
    const txt = function (g, x, y, s, o) { return el('text', Object.assign({ x: x, y: y, 'font-size': 10, 'text-anchor': 'middle', 'font-family': 'Heebo, sans-serif', 'paint-order': 'stroke', stroke: '#0a1018', 'stroke-width': 3 }, o || {}), g, s); };

    // "אין דיווח" בשטחים שאיש מאיתנו לא רואה (כמו בעיצוב של Maul). כל 6 משבצות, רק רחוק מכל חור בערפל
    const st = Math.max(4, Math.round(230 / (U * V.s))); // בערך כל 230 פיקסלים על המסך, בכל זום
    if (!S.truth) for (let r = 2; r < M.rows; r += st) for (let c = (Math.floor(r / st) % 2 ? Math.floor(st / 2) + 1 : 1); c < M.cols; c += st) {
      const x = c * U + U / 2, y = r * U + U / 2;
      if (holes.every(function (h) { return Math.hypot(h[0] - x, h[1] - y) > h[2] + 90; })) txt(at(x, y), 0, 0, 'אין דיווח', { fill: '#5d7a92', 'font-size': 11, stroke: 'none' });
    }

    // גבהים בולטים
    for (let r = 1; r < M.rows - 1; r++) for (let c = 1; c < M.cols - 1; c++) {
      const h = M.height[r][c]; let top = true;
      for (let dr = -1; dr <= 1 && top; dr++) for (let dc = -1; dc <= 1; dc++) if ((dr || dc) && M.height[r + dr][c + dc] >= h) { top = false; break; }
      if (top && h > 210) { const g = at(c * U + 50, r * U + 50); el('path', { d: 'M-3 2L0 -3L3 2', fill: 'none', stroke: '#7f9ab0' }, g); txt(g, 0, 14, h, { 'font-family': 'IBM Plex Mono, monospace', 'font-size': 9, fill: '#7f9ab0' }); }
    }
    drawHeld(at, txt);
    // מקומות
    M.points.forEach(function (p) {
      if (p.kind === 'enemyArea') {
        const a = nc(p.from), b = nc(p.to);
        el('rect', ext({ x: a.c * U, y: a.r * U, width: (b.c - a.c + 1) * U, height: (b.r - a.r + 1) * U, fill: '#ff7a68', 'fill-opacity': .04, stroke: '#ff7a68', 'stroke-opacity': .45, 'stroke-dasharray': '6 5' }), gDyn);
        txt(at((a.c + b.c + 1) / 2 * U, (b.r + 1) * U), 0, 14, p.name, { fill: '#ff9b8c' });
        return;
      }
      const q = ctrNc(M.places[p.id]), g = at(q[0], q[1]), nm = G.place(p.id) + ' · ' + M.places[p.id];
      if (p.kind === 'objective') {
        el('path', { d: 'M-10 -10L10 10M10 -10L-10 10', stroke: '#e4eef6', 'stroke-width': 1.6 }, g); el('circle', { r: 15, fill: 'none', stroke: '#e4eef6', 'stroke-width': 1 }, g);
        txt(g, 0, -22, 'יעד · ' + nm, { fill: '#e4eef6', 'font-weight': 700, 'font-size': 11 });
      } else if (p.kind === 'start') {
        el('path', { d: 'M-9 7L0 -9L9 7Z', fill: 'none', stroke: '#5cc8ff', 'stroke-width': 1.3 }, g);
        txt(g, 0, -16, nm, { fill: '#9fd8f5', 'font-size': 11 });
      } else txt(g, 0, -16, nm, { fill: '#9fb4c6', 'font-size': 11, 'font-weight': 500 });
    });
    // טווח מרגמות (המרגמות = p4)
    if (S.range && G.units.p4) {
      const p = unitXY(G.units.p4), rr = 5 * 1000 / M.cellMeters * U;
      el('circle', ext({ cx: p[0], cy: p[1], r: rr, fill: '#5cc8ff', 'fill-opacity': .025, stroke: '#5cc8ff', 'stroke-opacity': .5, 'stroke-dasharray': '2 5' }), gDyn);
      txt(at(p[0], p[1] - rr), 0, -6, 'טווח מרגמות 5 ק"מ', { fill: '#9fd8f5' });
    }
    // מאחורי הקלעים: האויב האמיתי
    if (S.truth) Object.keys(G.enemy).forEach(function (pl) {
      const e = G.enemy[pl]; if (!e || e.str <= 0 || (G.captured && G.captured[pl])) return;
      const q = ctrNc(M.places[pl]), g = at(q[0], q[1]);
      el('circle', { r: 26, fill: 'none', stroke: '#ff7a68', 'stroke-width': 1.5, 'stroke-dasharray': '4 3' }, g);
      txt(g, 0, 42, 'אמת: ' + Math.round(e.str) + ' לוחמים', { fill: '#ff7a68', 'font-weight': 700 });
    });
    // כוחות אויב בדרך (11.12): תגבורת, התקפת נגד, פשיטה. במצב "מאחורי הקלעים" רואים הכל;
    // בלי זה רק כוח שמישהו שלנו ראה מתקרב, כסימון לא מאומת. המיקום מחושב מהזמנים שהמנוע שומר (רק ציור)
    const FK = U / (M.cellMeters / 10), FNAME = { reinforce: 'תגבורת', counter: 'התקפת נגד', raid: 'פשיטה' };
    ((G.foe && G.foe.groups) || []).forEach(function (grp) {
      if (!S.truth && !grp.seenBy) return;
      const b = ctrNc(M.places[grp.to]), a = [grp.xy[0] * FK, grp.xy[1] * FK];
      const f = Math.max(0, Math.min(1, ((G.t + (S.speed && running() ? Math.min(.999, acc) : 0)) - grp.t0) / Math.max(1, grp.t1 - grp.t0)));
      const g = at(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f);
      el('path', { d: 'M0 -10L10 0L0 10L-10 0Z', fill: '#ff7a68', 'fill-opacity': S.truth ? .35 : .14, stroke: '#ff7a68', 'stroke-width': 1.5, 'stroke-dasharray': S.truth ? '' : '3 2' }, g);
      txt(g, 0, 22, S.truth ? 'אמת: ' + FNAME[grp.kind] + ' · ' + grp.str : 'כוח מתקרב · לא מאומת', { fill: '#ff9b8c', 'font-weight': 700 });
    });
    // סימוני אויב
    MARKS.forEach(function (m) {
      const p = ctrNc(m.nc), age = now - m.t, g = at(p[0] + 14 / k * 0, p[1]);
      g.setAttribute('opacity', fade(age));
      const col = m.conf ? '#ff7a68' : '#ffb84d', tc = m.conf ? '#ff9b8c' : '#ffb84d';
      const inner = el('g', { transform: 'translate(22 18)' }, g); // ליד המקום, לא עליו
      if (S.sel && S.sel.mark === m.id) el('circle', { r: 17, fill: 'none', stroke: '#e4eef6', 'stroke-width': 1 }, inner);
      el('path', m.conf ? { d: 'M0 -10L10 0L0 10L-10 0Z', fill: col, stroke: col, 'stroke-width': 1.5 } : { d: 'M0 -10L10 0L0 10L-10 0Z', fill: col, 'fill-opacity': .14, stroke: col, 'stroke-width': 1.5, 'stroke-dasharray': '3 2' }, inner);
      if (!m.size && !m.conf) el('text', { y: 3.5, 'text-anchor': 'middle', fill: col, 'font-size': 10, 'font-weight': 700, 'font-family': 'IBM Plex Mono, monospace' }, inner, '?');
      txt(inner, 0, 24, (m.conf ? 'מאומת' : 'לא מאומת') + (m.size ? ' · ~' + m.size : ''), { fill: tc });
      txt(inner, 0, 36, ageTxt(age) + (m.by === 'קיין' ? ' · קיין' : ''), { fill: '#7f9ab0', 'font-size': 9 });
    });
    // כוחותינו: מטה + 4 מחלקות. כמה במקום אחד = מסודרים סביבו
    const hg = at(hq[0], hq[1]);
    el('circle', { r: 9, fill: 'none', stroke: '#5cc8ff', 'stroke-width': 1.5 }, hg); el('circle', { r: 2.5, fill: '#5cc8ff' }, hg);
    el('path', { d: 'M0 -9V-16M0 9V16M-9 0H-16M9 0H16', stroke: '#5cc8ff', 'stroke-width': 1.5 }, hg);
    txt(hg, 0, 30, 'חפ"ק', { fill: '#5cc8ff', 'font-size': 11, 'font-weight': 500 });
    if (unread.deputy) badge(hg, -12, -12, unread.deputy);
    units.forEach(function (x) {
      const pts = routeAhead(x.u); if (!pts) return;
      // הקו "צועד" לכיוון היעד (CSS, עם השהיה שלילית כדי שהציור מחדש כל רבע שנייה לא יאפס אותו)
      const r = el('path', ext({ d: 'M' + pts.map(function (p) { return p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join('L'), fill: 'none', stroke: x.u.order && x.u.order.action === 'withdraw' ? '#ffb84d' : '#5cc8ff', 'stroke-width': S.chat === x.id ? 1.6 : 1.1, 'stroke-opacity': S.chat === x.id ? .85 : .5, 'stroke-dasharray': '5 4', class: 'march' }), gDyn);
      r.style.animationDelay = -(performance.now() % 900) + 'ms';
    });
    // מגע: האויב שהכוחות שלנו רואים עכשיו (רק במקום שיש בו מגע, בלי מספר אמיתי)
    const seen = {};
    INF_IDS.forEach(function (id) { const u = G.units[id], pl = u.fighting || u.contact; if (pl && M.places[pl] && !(G.captured && G.captured[pl])) (seen[pl] = seen[pl] || []).push(id); });
    Object.keys(seen).forEach(function (pl) {
      const q = ctrNc(M.places[pl]), g = at(q[0], q[1]);
      el('path', { d: 'M0 -13L13 0L0 13L-13 0Z', fill: '#ff7a68', 'fill-opacity': .9, stroke: '#ffd2c9', 'stroke-width': 1 }, g);
      el('path', { d: 'M-5 -5L5 5M5 -5L-5 5', stroke: '#2a0d08', 'stroke-width': 1.8 }, g);
      txt(g, 0, -20, seen[pl].some(function (id) { return G.units[id].fighting; }) ? 'קרב' : 'מגע', { fill: '#ff9b8c', 'font-weight': 700, 'font-size': 11 });
    });
    const spots = {};
    units.forEach(function (x) { const key = Math.round(x.xy[0] / 20) + ',' + Math.round(x.xy[1] / 20); (spots[key] = spots[key] || []).push(x); });
    // כמה יחידות שזזות יחד באותו קטע: בטור לאורך הדרך, לא עיגול שקופץ (5.12)
    Object.keys(spots).forEach(function (key) {
      const list = spots[key];
      if (list.length < 2 || !list.every(function (x) { return x.u.leg; })) return;
      delete spots[key];
      list.forEach(function (x, i) {
        const r = routeOf(x.u.leg.from, x.u.leg.to), f = legF(x.u), a = along(r, f - .02), b = along(r, f + .02), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        x.xy = [x.xy[0] - (b[0] - a[0]) / l * i * 24 * k, x.xy[1] - (b[1] - a[1]) / l * i * 24 * k];
        x.label = i ? '' : list.map(function (y) { return nameOf(y.id); }).join(' · '); // שמות בטור חפפו זה את זה
        spots['col' + key + i] = [x];
      });
    });
    Object.keys(spots).forEach(function (key) {
      const list = spots[key];
      list.forEach(function (x, i) {
        const ang = list.length > 1 ? (i / list.length) * Math.PI * 2 - Math.PI / 2 : 0, rad = list.length > 1 ? 34 : 0;
        const sameHq = Math.hypot(x.xy[0] - hq[0], x.xy[1] - hq[1]) < 30;
        const ox = Math.cos(ang) * rad + (sameHq ? 34 : 0), oy = Math.sin(ang) * rad + (sameHq ? 10 : 0);
        x.screen = [x.xy[0] + ox * k, x.xy[1] + oy * k];
        const g = at(x.screen[0], x.screen[1]), st = unitState(x.u), hot = st.st === 'contact' || st.st === 'fire';
        const ring = st.st === 'contact' ? '#ff7a68' : st.st === 'fire' ? '#ffb84d' : '#5cc8ff';
        // סמל יחידה: מסגרת מלבנית (כמו סמל של כוח ידידותי), אות קריאה בפנים, פס כוח מתחת
        el('rect', { x: -11, y: -8, width: 22, height: 16, rx: 2, fill: '#0a1622', stroke: ring, 'stroke-width': hot ? 2 : 1.5 }, g);
        if (x.id === 'p4') { el('circle', { cy: 2, r: 2.2, fill: '#5cc8ff' }, g); el('path', { d: 'M0 1V-5M-3 -2L0 -5L3 -2', stroke: '#5cc8ff', 'stroke-width': 1.3, fill: 'none' }, g); }
        else el('text', { y: 4, 'text-anchor': 'middle', 'font-size': 10, 'font-weight': 700, fill: '#5cc8ff', 'font-family': 'Heebo, sans-serif' }, g, INIT[x.id]);
        const f = Math.max(0, x.u.str / (x.u.max || 1));
        el('rect', { x: -11, y: 10, width: 22, height: 3, fill: '#1d2e3f' }, g);
        el('rect', { x: 11 - 22 * f, y: 10, width: 22 * f, height: 3, fill: f > .6 ? '#5cc8ff' : f > .35 ? '#ffb84d' : '#ff7a68' }, g);
        if (S.chat === x.id) el('rect', { x: -15, y: -12, width: 30, height: 28, rx: 3, fill: 'none', stroke: '#e4eef6', 'stroke-width': 1 }, g);
        if (x.label !== '') txt(g, 0, 26, x.label || nameOf(x.id), { fill: '#5cc8ff', 'font-size': 11, 'font-weight': 500 });
        const sl = statusLine(x.u); if (sl && x.label !== '') txt(g, 0, 38, sl[0], { fill: sl[1], 'font-size': 9.5, 'font-weight': 500 });
        if (unread[x.id]) badge(g, -13, -10, unread[x.id]);
        const tg = tagOf(x.u); if (tg) txt(g, -22, 4, tg.short, { fill: '#9fd8ff', 'font-size': 9, 'font-weight': 700, opacity: tg.pending ? 0.45 : 1 }); // ייעוד (5.12)
        SCR[x.id] = x.screen;
      });
    });
    drawLogistics(at, txt, hq);
    renderUnits = units;
    if (S.sel && S.sel.cell) { const p = nc(S.sel.cell); el('rect', ext({ x: p.c * U, y: p.r * U, width: U, height: U, fill: 'none', stroke: '#e4eef6', 'stroke-width': 1.5 }), gDyn); }
    buildFx(); drawFeed();
    drawEdge();
  }
  // שטח שבידינו (Maul, 6.12: "לסמן שטח שנכבש"): מקום שנכבש = ירוק, עם השעה ומי מחזיק בו. מקום שכוח שלנו עומד בו בלי אויב = כחול, "מוחזק".
  // רק ציור ממצב המנוע (captured, capturedAt, מיקום הכוחות)
  function holdersAt(pl) { return INF_IDS.filter(function (id) { const u = G.units[id]; return u.at === pl && !u.leg && !u.halt && !u.fighting && !u.contact && u.str > 0; }); }
  function drawHeld(at, txt) {
    const cap = G.captured || {}, when = G.capturedAt || {};
    Object.keys(M.places).forEach(function (pl) {
      if (pl === 'bayit') return;
      const who = holdersAt(pl), won = !!cap[pl] || !!(G.foe && G.foe.lostUnseen[pl]);  // נתפס בלי שאיש ראה: נשאר "בידינו" במפה (ערפל)
      if (!won && !who.length) return;
      const q = ctrNc(M.places[pl]), col = won ? '#7de3a1' : '#5cc8ff', r = U * 1.35;
      el('circle', ext({ cx: q[0], cy: q[1], r: r, fill: col, 'fill-opacity': won ? .1 : .06, stroke: col, 'stroke-opacity': won ? .75 : .5, 'stroke-width': won ? 1.6 : 1.1, 'stroke-dasharray': won ? '' : '6 4' }), gDyn);
      const g = at(q[0], q[1] + r);
      const names = who.map(nameOf).join(', ');
      txt(g, 0, 14, won ? 'בידינו' + (when[pl] != null ? ' · נכבש ' + G.clock(when[pl]) : '') : 'מוחזק', { fill: col, 'font-weight': 700, 'font-size': 11 });
      txt(g, 0, 27, names ? 'מחזיקים: ' + names : 'אין כוח במקום', { fill: won && !names ? '#ffb84d' : '#9fb4c6', 'font-size': 9.5 });
    });
  }
  // פינוי ואספקה על המפה (Maul, 6.12: "תוסיף פינוי", "דרך להעביר אספקה"): רכב פינוי, משאית אספקה, אלונקות ונושאים בדרך.
  // רק ציור: המיקום מחושב מהזמנים שהמנוע שומר (from / eta / until / back), לאורך הדרכים (route). מסוק בקו ישר
  function drawLogistics(at, txt, hq) {
    const T = G.t + (S.speed && running() ? Math.min(.999, acc) : 0), k = 1 / V.s;
    const cl = function (x) { return Math.max(0, Math.min(1, x)); };
    const mid = function (a, b, f) { return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; };
    const pl = function (id) { return M.places[id] ? ctrNc(M.places[id]) : hq; };
    const ICON = {
      evac: { col: '#ff7a68', label: 'רכב פינוי', glyph: '✚', box: true },
      supply: { col: '#ffb84d', label: 'משאית אספקה', glyph: '▤', box: true },
      stretcher: { col: '#ff9b8c', label: 'אלונקות', glyph: '✚', box: false },
      carry: { col: '#ffcf87', label: 'נושאים', glyph: '▤', box: false },
      heli: { col: '#ff7a68', label: 'מסוק', glyph: '✈', box: true }
    };
    // על הדרכים (Maul, 7.12: "לעדכן את מסלול הפינוי"): נקודה לאורך קו שבור, והחלק שנשאר מקווקו
    const ptsOf = function (route, end) { const a = (route || []).map(pl); if (end) a.push(end); return a.length > 1 ? a : [hq, end || hq]; };
    const along = function (pts, f) {
      let L = 0; const seg = []; for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push(d); L += d; }
      let want = L * cl(f);
      for (let i = 0; i < seg.length; i++) { if (want <= seg[i] || i === seg.length - 1) { const q = mid(pts[i], pts[i + 1], seg[i] ? cl(want / seg[i]) : 1); return { p: q, rest: [q].concat(pts.slice(i + 1)) }; } want -= seg[i]; }
      return { p: pts[0], rest: pts };
    };
    const go = function (kind, pts, f, note, wait) { const A = along(pts, wait ? .9 : f); mover(kind, A.p, wait ? null : A.rest, note); };
    const placed = [];
    const mover = function (kind, p, dest, note) {
      const I = ICON[kind];
      p = p.slice();
      for (let n = 0; n < 6 && placed.some(function (q) { return Math.abs(q[0] - p[0]) < 70 * k && Math.abs(q[1] - p[1]) < 30 * k; }); n++) p[1] += 30 * k;  // כמה באותו מקום: אחד מתחת לשני
      placed.push(p);
      if (dest && dest.length > 1) el('polyline', { points: dest.map(function (q) { return q[0] + ',' + q[1]; }).join(' '), fill: 'none', stroke: I.col, 'stroke-opacity': .45, 'stroke-width': 1.2 * k, 'stroke-dasharray': (4 * k) + ' ' + (4 * k) }, gDyn);
      const g = at(p[0], p[1]);
      if (I.box) el('rect', { x: -10, y: -7, width: 20, height: 14, rx: 3, fill: '#0a1622', stroke: I.col, 'stroke-width': 1.6 }, g);
      else el('circle', { r: 7.5, fill: '#0a1622', stroke: I.col, 'stroke-width': 1.4 }, g);
      el('text', { y: 4, 'text-anchor': 'middle', 'font-size': 10, 'font-weight': 700, fill: I.col, 'font-family': 'Heebo, sans-serif' }, g, I.glyph);
      txt(g, 0, I.box ? 19 : 18, I.label + (note ? ' · ' + note : ''), { fill: I.col, 'font-size': 9.5, 'font-weight': 500 });
    };
    (G.vehicles || []).forEach(function (v) {
      const u = G.units[v.uid]; if (!u || v.from == null) return;
      const wait = T >= v.eta, H = v.mode === 'heli', to = unitXY(u);
      go(H ? 'heli' : 'evac', H ? [hq, to] : ptsOf(v.route, to), (T - v.from) / Math.max(1, v.eta - v.from), wait ? (H ? 'מחכה באוויר, יש אש' : 'מחכה, יש אש') : 'ל' + nameOf(v.uid) + ' · ' + G.clock(v.eta), wait);
    });
    (G.convoys || []).forEach(function (c) {
      const u = G.units[c.uid]; if (!u || c.base) return;
      const wait = T >= c.eta, to = unitXY(u);
      go('supply', ptsOf(c.route, to), (T - c.from) / Math.max(1, c.trip), wait ? 'מחכה, יש אש' : 'ל' + nameOf(c.uid) + ' · ' + G.clock(c.eta), wait);
    });
    (G.trips || []).forEach(function (x) { go(x.k, x.k === 'heli' ? [pl(x.pl), hq] : ptsOf(x.route || [x.pl, 'bayit']), (T - x.t0) / Math.max(1, x.t1 - x.t0), 'חוזר'); });
    UNIT_IDS.forEach(function (id) {
      const u = G.units[id];
      [['stretcher', u.evac], ['carry', u.carry]].forEach(function (z) {
        const E = z[1]; if (!E || E.from == null) return;
        const out = T < E.until, road = ptsOf(E.route || [E.fromPl, 'bayit']);
        const pts = out ? road : road.slice().reverse().slice(0, -1).concat([unitXY(u)]);
        const f = out ? (T - E.from) / Math.max(1, E.until - E.from) : (T - E.until) / Math.max(1, E.back - E.until);
        go(z[0], pts, f, nameOf(id) + (out ? ' · למוצב' : ' · חוזרים'));
      });
    });
  }
  let renderUnits = [];
  function badge(g, x, y, n) {
    el('circle', { cx: x, cy: y, r: 7, fill: '#5cc8ff', stroke: '#0a1018', 'stroke-width': 1.5 }, g);
    el('text', { x: x, y: y + 3.5, 'text-anchor': 'middle', 'font-size': 9, 'font-weight': 700, 'font-family': 'IBM Plex Mono, monospace', fill: '#06121c' }, g, n > 9 ? '9+' : n);
  }

  // ---------- אירועים חיים על המפה (6.12, Maul: "לראות אם סוויס יורה או לא, אויב, ועוד") ----------
  // רק ציור: קורא את מצב המנוע ולא משנה אותו, ולכן לא נוגע בשמירה ובשחזור (save.js). Math.random כאן מותר כי זה לא המנוע,
  // אבל נוח יותר "רעש" קבוע (hr) כדי שהפגזים לא יקפצו בין פריימים.
  // ערפל קרב: אש ומגע מצוירים רק איפה שכוח שלנו יורה או רואה. אויב שאף אחד לא רואה = רק הסימונים של קיין.
  const RM = window.matchMedia('(prefers-reduced-motion: reduce)');
  const hr = function (n) { const s = Math.sin(n * 12.9898 + 78.233) * 43758.5453; return s - Math.floor(s); };
  let FX = [], PINGS = [], fxOn = false, PREV = null, EVENTS = [];
  function buildFx() {
    FX = [];
    const m = G.units.p4;
    if (firing(m) && M.places[m.fireAt] && SCR.p4) FX.push({ k: 'mortar', a: SCR.p4, b: ctrNc(M.places[m.fireAt]) });
    INF_IDS.forEach(function (id) {
      const u = G.units[id], pl = u.fighting || u.contact;
      if (pl && SCR[id] && M.places[pl] && !(G.captured && G.captured[pl])) FX.push({ k: u.fighting ? 'fight' : 'contact', a: SCR[id], b: ctrNc(M.places[pl]), s: +id.slice(1) });
      const o = u.order;
      if (o && o.action === 'cover' && !u.leg && SCR[id] && M.places[o.place] && INF_IDS.some(function (j) { return G.units[j].fighting === o.place; })) FX.push({ k: 'cover', a: SCR[id], b: ctrNc(M.places[o.place]), s: +id.slice(1) + 5 });
    });
    if ((FX.length || PINGS.length) && !fxOn) { fxOn = true; requestAnimationFrame(fxFrame); }
  }
  function fxFrame(now) {
    while (gFx.firstChild) gFx.removeChild(gFx.firstChild);
    PINGS = PINGS.filter(function (p) { return now - p.born < 2600; });
    if (!G || (!FX.length && !PINGS.length)) { fxOn = false; return; }
    const k = 1 / V.s, still = RM.matches;
    FX.forEach(function (f) { drawFx(f, now, k, still); });
    PINGS.forEach(function (p) { drawPing(p, now, k); });
    requestAnimationFrame(fxFrame);
  }
  const lerp = function (a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
  function drawFx(f, now, k, still) {
    const a = f.a, b = f.b, d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    if (f.k === 'mortar') {
      // מסלול קשתי (למעלה על המסך), אזור הפגיעה, ופגזים בדרך
      const c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - d * .45];
      const bz = function (t) { const u = 1 - t; return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]; };
      el('path', { d: 'M' + a[0] + ' ' + a[1] + 'Q' + c[0] + ' ' + c[1] + ' ' + b[0] + ' ' + b[1], fill: 'none', stroke: '#ffb84d', 'stroke-opacity': .35, 'stroke-width': 1.2 * k, 'stroke-dasharray': (3 * k) + ' ' + (5 * k) }, gFx);
      el('circle', { cx: b[0], cy: b[1], r: 95, fill: '#ffb84d', 'fill-opacity': .06, stroke: '#ffb84d', 'stroke-opacity': .55, 'stroke-width': 1.2 * k, 'stroke-dasharray': (6 * k) + ' ' + (4 * k) }, gFx);
      if (still) return;
      const P = 1500, N = 3;
      for (let i = 0; i < N; i++) {
        const cyc = (now + i * P / N) / P, n = Math.floor(cyc), ph = cyc - n;
        if (ph < .75) {
          const s = ph / .75;
          for (let j = 0; j < 4; j++) { const p = bz(Math.max(0, s - j * .025)); el('circle', { cx: p[0], cy: p[1], r: (2.6 - j * .5) * k, fill: '#ffe6b3', opacity: 1 - j * .25 }, gFx); }
          if (s < .1) el('circle', { cx: a[0], cy: a[1], r: 13 * (1 - s / .1) * k, fill: '#fff1c9', opacity: .85 }, gFx); // הבזק יציאה
        } else {
          const q = (ph - .75) / .25, p = [b[0] + (hr(n * 3 + i) - .5) * 120, b[1] + (hr(n * 7 + i) - .5) * 120];
          el('circle', { cx: p[0], cy: p[1], r: (8 + 30 * q) * k, fill: '#8a8f96', 'fill-opacity': .18 * (1 - q) }, gFx); // עשן
          el('circle', { cx: p[0], cy: p[1], r: (5 + 24 * q) * k, fill: 'none', stroke: '#ffb84d', 'stroke-width': 1.6 * k, opacity: 1 - q }, gFx);
          if (q < .35) el('circle', { cx: p[0], cy: p[1], r: 9 * (1 - q / .35) * k, fill: '#fff1c9' }, gFx);
        }
      }
      return;
    }
    // קרב / מגע / חיפוי: נותבים הלוך (שלנו, כחול-לבן) וחזור (אויב, כתום-אדום), ודופק סביב מקום המגע
    const ours = f.k === 'contact' ? 2 : f.k === 'cover' ? 3 : 4, theirs = f.k === 'cover' ? 0 : f.k === 'contact' ? 2 : 4;
    const nx = -(b[1] - a[1]) / d, ny = (b[0] - a[0]) / d;
    if (f.k !== 'cover') {
      const ph = (now % 1400) / 1400;
      el('circle', { cx: b[0], cy: b[1], r: (14 + 22 * ph) * k, fill: 'none', stroke: '#ff7a68', 'stroke-width': 1.5 * k, opacity: still ? .6 : 1 - ph }, gFx);
    }
    if (still) { el('line', { x1: a[0], y1: a[1], x2: b[0], y2: b[1], stroke: '#ff7a68', 'stroke-opacity': .5, 'stroke-width': 1.2 * k, 'stroke-dasharray': (2 * k) + ' ' + (4 * k) }, gFx); return; }
    const shot = function (from, to, j, col, w) {
      const per = 650 + hr(f.s * 31 + j) * 500, ph = ((now + hr(f.s * 17 + j) * 5000) % per) / per;
      if (f.k === 'contact' && Math.floor((now + j * 900) / 2100) % 2) return; // במגע: אש לסירוגין
      const off = (hr(f.s * 13 + j) - .5) * 60, A = [from[0] + nx * off, from[1] + ny * off], B = [to[0] + nx * off * 1.6, to[1] + ny * off * 1.6];
      const p = lerp(A, B, ph), q = lerp(A, B, Math.min(1, ph + 22 * k / d));
      el('line', { x1: p[0], y1: p[1], x2: q[0], y2: q[1], stroke: col, 'stroke-width': w * k, 'stroke-linecap': 'round', opacity: .95 }, gFx);
      if (ph < .08) el('circle', { cx: A[0], cy: A[1], r: 5 * k, fill: col, opacity: .8 }, gFx);
    };
    for (let j = 0; j < ours; j++) shot(a, b, j, f.k === 'cover' ? '#9fe0ff' : '#d8f2ff', 1.6);
    for (let j = 0; j < theirs; j++) shot(b, a, j + 10, '#ff8a70', 1.6);
  }
  function drawPing(p, now, k) {
    const q = (now - p.born) / 2600;
    if (p.k === 'hit') {
      const s = SCR[p.id]; if (!s) return;
      el('circle', { cx: s[0], cy: s[1], r: (12 + 34 * q) * k, fill: 'none', stroke: '#ff7a68', 'stroke-width': 2 * k, opacity: 1 - q }, gFx);
      el('text', { x: s[0] + 16 * k, y: s[1] - (14 + 26 * q) * k, 'font-size': 13 * k, 'font-weight': 700, 'font-family': 'IBM Plex Mono, monospace', fill: '#ff9b8c', opacity: 1 - q, 'paint-order': 'stroke', stroke: '#0a1018', 'stroke-width': 3 * k }, gFx, '−' + p.n);
    } else if (p.k === 'cap') {
      const b = ctrNc(M.places[p.pl]);
      [0, .25].forEach(function (o) { const r = Math.max(0, q - o); if (r > 0) el('circle', { cx: b[0], cy: b[1], r: (16 + 70 * r) * k, fill: 'none', stroke: '#7de3a1', 'stroke-width': 2 * k, opacity: 1 - r }, gFx); });
    }
  }
  // מה השתנה מאז הציור הקודם: נפגעים, מגע, אש, הגעה, כיבוש. נכנס ליומן האירועים שעל המפה
  function snap() {
    const s = { u: {}, cap: Object.assign({}, G.captured) };
    UNIT_IDS.forEach(function (id) { const u = G.units[id]; s.u[id] = { str: u.str, fight: u.fighting, contact: u.contact, fire: firing(u) ? u.fireAt : null, moving: !!u.leg, dry: !!u.dry, at: u.at, act: u.order && u.order.action }; });
    return s;
  }
  function watch() {
    const s = snap(); if (!PREV) { PREV = s; return; }
    const ev = function (text, kind) { EVENTS.push({ t: G.t, text: text, kind: kind }); };
    UNIT_IDS.forEach(function (id) {
      const a = PREV.u[id], b = s.u[id], n = nameOf(id);
      if (b.str < a.str) { PINGS.push({ k: 'hit', id: id, n: a.str - b.str, born: performance.now() }); ev(n + ': ' + (a.str - b.str === 1 ? 'נפגע אחד' : (a.str - b.str) + ' נפגעים'), 'hit'); }
      if (b.fight && b.fight !== a.fight) ev(n + ' בקרב ב' + G.place(b.fight), 'hit');
      else if (b.contact && b.contact !== a.contact) ev(n + ' במגע מול ' + G.place(b.contact), 'hit');
      if (b.fire && b.fire !== a.fire) ev(n + ' יורה על ' + G.place(b.fire), 'fire');
      if (!b.fire && a.fire) ev(n + ' הפסיק לירות', 'calm');
      if (a.moving && !b.moving && !b.contact && !b.fight && ['move', 'attack', 'withdraw'].indexOf(b.act) === -1) ev(n + ' הגיע ל' + G.place(b.at), 'ours');
      if (b.act === 'withdraw' && a.act !== 'withdraw') ev(n + ' נסוג', 'fire');
      if (b.dry && !a.dry) ev(n + ': נגמרה התחמושת', 'fire');
    });
    Object.keys(s.cap).forEach(function (pl) { if (!PREV.cap[pl]) { PINGS.push({ k: 'cap', pl: pl, born: performance.now() }); ev(G.place(pl) + ' נכבש', 'win'); } });
    PREV = s; if (EVENTS.length > 30) EVENTS = EVENTS.slice(-30);
  }
  function drawFeed() {
    const box = $('feed'), list = EVENTS.slice(-4).reverse();
    const html = list.map(function (e) { const age = G.t - e.t; return '<li class="' + e.kind + '" style="opacity:' + Math.max(.35, 1 - age / 90).toFixed(2) + '"><span class="mono">' + G.clock(e.t) + '</span>' + esc(e.text) + '</li>'; }).join('');
    if (box.innerHTML !== html) box.innerHTML = html;
    box.hidden = !list.length;
  }
  // שורת מצב קצרה מתחת לשם היחידה
  function statusLine(u) {
    const b = statusBase(u), sev = (u.sev || []).length;  // פצועים קשה (6.12): ✚ ליד המצב
    if (sev) return [(b ? b[0] + ' · ' : '') + '✚' + sev + ' קשה', '#ff9b8c'];
    if (u.evac && !b) return ['מפנים פצועים', '#ffb84d'];
    if (!b && (G.vehicles || []).some(function (v) { return v.uid === u.id; })) return ['רכב פינוי בדרך', '#ff9b8c'];
    if (!b && (G.convoys || []).some(function (c) { return c.uid === u.id; })) return ['אספקה בדרך', '#ffcf87'];
    if (!b && u.carry) return ['נושאים הלכו למוצב', '#ffcf87'];
    return b;
  }
  function statusBase(u) {
    if (firing(u)) return ['יורה · עד ' + G.clock(u.fireUntil), '#ffb84d'];
    if (u.fighting) return ['בקרב', '#ff9b8c'];
    if (u.contact) return ['במגע', '#ff9b8c'];
    if (u.order && u.order.action === 'withdraw' && u.leg) return ['נסוג', '#ffb84d'];
    if (u.ammo != null && u.ammo <= 0) return ['אין תחמושת', '#ffb84d'];
    if (u.ammo != null && u.ammo < 35) return ['תחמושת נמוכה', '#ffb84d'];
    if (u.water != null && u.water <= 0) return ['אין מים', '#ffb84d'];
    if (u.water != null && u.water < 25) return ['מים נמוכים', '#ffb84d'];
    if (u.med === 0 && u.wounded) return ['אין ציוד רפואי', '#ffb84d'];
    if (u.order && u.order.action === 'cover' && !u.leg) return ['מחפה', '#9fb4c6'];
    if (u.order && u.order.action === 'observe' && !u.leg) return ['בתצפית', '#9fb4c6'];
    return null;
  }

  function drawEdge() {
    while (edge.firstChild) edge.removeChild(edge.firstChild);
    const w = wrap.clientWidth, h = wrap.clientHeight, cs = U * V.s, step = cs < 22 ? 5 : cs < 40 ? 2 : 1;
    el('rect', { width: w, height: 16, fill: '#0a1018', 'fill-opacity': .85 }, edge);
    el('rect', { x: w - 22, width: 22, height: h, fill: '#0a1018', 'fill-opacity': .85 }, edge);
    const mono = { 'font-size': 9, 'font-family': 'IBM Plex Mono, monospace', fill: '#7f9ab0', 'text-anchor': 'middle' };
    for (let c = 0; c < M.cols; c += step) { const x = (c * U + U / 2 - V.x) * V.s; if (x > 0 && x < w - 22) el('text', Object.assign({ x: x, y: 11 }, mono), edge, pad(c)); }
    for (let r = 0; r < M.rows; r += step) { const y = (r * U + U / 2 - V.y) * V.s; if (y > 16 && y < h) el('text', Object.assign({ x: w - 11, y: y + 3 }, mono), edge, pad(r)); }
    // סרגל קנה מידה: באורך שנכנס למסך (בזום מלא "1 KM" יצא מהמסך. 5.12)
    const meters = [5000, 2000, 1000, 500, 200, 100].find(function (m) { return m / M.cellMeters * U * V.s <= 140; }) || 100;
    const km = meters / M.cellMeters * U * V.s, x0 = 60, y0 = h - 12;
    el('path', { d: 'M' + x0 + ' ' + y0 + 'H' + (x0 + km) + 'M' + x0 + ' ' + (y0 - 4) + 'V' + (y0 + 4) + 'M' + (x0 + km) + ' ' + (y0 - 4) + 'V' + (y0 + 4), stroke: '#9fb4c6', fill: 'none' }, edge);
    el('text', { x: x0, y: y0 - 7, 'font-size': 9, 'font-family': 'IBM Plex Mono, monospace', fill: '#9fb4c6', direction: 'ltr' }, edge, meters >= 1000 ? meters / 1000 + ' KM' : meters + ' M');
  }

  // ---------- משבצות וסימונים ----------
  const info = $('info');
  function showCell(c, r) {
    const code = pad(c) + pad(r), t = M.terrain[r][c], pl = placeAtNc(code);
    S.sel = { cell: code };
    info.innerHTML = 'נ"צ <b class="mono">' + code + '</b>' + (pl ? ' · <b>' + esc(G.place(pl)) + '</b>' : '') + ' · ' + esc(M.terrainCodes[t]) + ' · ' + M.height[r][c] + ' מ\'' +
      '<div class="acts"><button data-a="add">סמן אויב כאן</button></div>';
    render();
  }
  function showMark(id) {
    const m = MARKS.find(function (x) { return x.id === id; }); if (!m) return;
    S.sel = { mark: id };
    const pl = placeAtNc(m.nc);
    info.innerHTML = '<b class="mono">' + m.nc + '</b>' + (pl ? ' · ' + esc(G.place(pl)) : '') + ' · ' + (m.conf ? 'מאומת' : 'לא מאומת') + ' · ' + (m.size ? 'כ-' + m.size + ' לוחמים' : 'גודל לא ידוע') +
      ' · סימן: ' + esc(m.by) + ' · ' + ageTxt(G.t - m.t) +
      '<div class="acts"><button data-a="conf">' + (m.conf ? 'לא מאומת' : 'מאומת') + '</button><button data-a="size">גודל</button><button data-a="del">מחק</button></div>';
    render();
  }
  info.addEventListener('click', function (e) {
    const a = e.target.dataset && e.target.dataset.a; if (!a) return;
    if (a === 'add') { const id = markSeq++; MARKS.push({ id: id, nc: S.sel.cell, size: 0, conf: false, t: G.t, by: 'אתה' }); return showMark(id); }
    const m = MARKS.find(function (x) { return S.sel && x.id === S.sel.mark; }); if (!m) return;
    if (a === 'conf') m.conf = !m.conf;
    if (a === 'size') { const v = [0, 4, 8, 12, 20, 30]; m.size = v[(v.indexOf(m.size) + 1) % v.length]; }
    if (a === 'del') { MARKS = MARKS.filter(function (x) { return x !== m; }); S.sel = null; info.textContent = 'הסימון נמחק.'; return render(); }
    m.by = 'אתה'; showMark(m.id);
  });
  // קיין מסמן את מה שדיווח (כולל הטעויות שלו): סימון אחד לכל מקום, והסימון שלו מחליף סימון קודם שלו
  // מחלקה שמדווחת על מגע = אויב שראו בעיניים: סימון מאומת בשם המחלקה, עם המספר שהיא דיווחה (גם אם טעתה). 6.12
  function intelMark(m) {
    const f = m.debug && m.debug.told;
    if (!f || !f.enemyAt || !M.places[f.enemyAt]) return;
    const code = M.places[f.enemyAt];
    if (m.from === 'intel') {
      if (MARKS.some(function (x) { return x.conf && x.nc === code && x.by !== 'אתה' && G.t - x.t < 60; })) return; // יש דיווח מהשטח טרי יותר
      MARKS = MARKS.filter(function (x) { return !(x.by === 'קיין' && x.nc === code); });
      MARKS.push({ id: markSeq++, nc: code, size: f.enemyCount || 0, conf: false, t: G.t, by: 'קיין' });
    } else if (INF_IDS.indexOf(m.from) !== -1 && f.contact) {
      const old = MARKS.find(function (x) { return x.nc === code && x.by !== 'אתה'; });
      MARKS = MARKS.filter(function (x) { return !(x.nc === code && x.by !== 'אתה'); });
      MARKS.push({ id: markSeq++, nc: code, size: f.enemyCount || (old && old.size) || 0, conf: true, t: G.t, by: nameOf(m.from) });
    }
  }

  // ---------- צ'אטים ----------
  function drawStaff() {
    $('staff').innerHTML = STAFF.map(function (id) {
      const n = unread[id];
      return '<button class="who' + (S.chat === id ? ' on' : '') + '" data-c="' + id + '">' + esc(nameOf(id)) + ' <small>' + esc(shortRole(id)) + '</small>' + (n ? '<span class="badge">' + n + '</span>' : '') + '</button>';
    }).join('');
  }
  $('staff').addEventListener('click', function (e) { const b = e.target.closest('[data-c]'); if (b) openChat(b.dataset.c); });
  function drawMsgs() {
    if (!S.chat) return;
    const box = $('msgs'), atEnd = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
    const list = G.msgs.filter(function (m) { return m.chat === S.chat; });
    box.innerHTML = list.map(function (m) {
      const me = m.from === 'player';
      const body = esc(m.text).replace(/\b(\d{4})\b/g, function (s) { return nc(s).c < M.cols && nc(s).r < M.rows ? '<span class="nc" data-nc="' + s + '">' + s + '</span>' : s; });
      return '<div class="m ' + (me ? 'me' : 'them') + '">' + (S.chat === 'group' && !me ? '<span class="w">' + esc(nameOf(m.from)) + '</span>' : '') + body + '<span class="t">' + esc(m.time) + (me ? '' : '<span class="fl' + (window.ArafelSave && window.ArafelSave.flagged(m.id) ? ' on' : '') + '" data-flag="' + esc(m.id) + '" title="משהו השתבש בהודעה הזאת" role="button"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5L21.5 20h-19z"/><path d="M12 9.5v5M12 17.2v.3"/></svg></span>') + '</span></div>';
    }).join('') || '<div class="empty">אין עדיין הודעות כאן. אפשר לכתוב.</div>';
    if (atEnd || list.length && list[list.length - 1].from === 'player') box.scrollTop = box.scrollHeight;
  }
  // ייעוד המחלקה (5.12): קיצור למפה, שם מלא לכותרת השיחה. בהיערכות = עמום
  const TAG_SHORT = { assault: 'מס', recon: 'סי', defense: 'בל', cover: 'חפ' };
  function tagOf(u) {
    const T = window.MevinPlay.TAGS || {}, p = u && u.tagPending, k = p ? p.tag : u && u.tag;
    if (!k || !T[k]) return null;
    return { short: TAG_SHORT[k] || '', full: T[k].full || T[k].name, pending: !!p };
  }
  function chatSub(id) {
    if (G.units[id]) { const u = G.units[id], st = unitState(u), tg = tagOf(u); return st.text + (u.wounded ? ' · ' + u.wounded + ' פצועים' + ((u.sev || []).length ? ' (' + u.sev.length + ' קשה)' : '') : '') + ' · נ"צ ' + xyNc(unitXY(u)) + (u.water != null ? ' · תחמושת ' + Math.round(u.ammo) + '% · מים ' + Math.round(u.water) + '% · ציוד רפואי ' + u.med : '') + (tg ? ' · ' + tg.full + (tg.pending ? ' (בהיערכות)' : '') : ''); }
    if (id === 'deputy') return 'איתך בחפ"ק · נ"צ ' + M.places.bayit;
    if (id === 'group') return 'אלפא, קמולוס, אומגה, סוויס והסגן';
    return 'במטה';
  }
  function openChat(id) {
    S.chat = id; delete unread[id];
    $('shName').textContent = nameOf(id) + ' · ' + roleOf(id);
    $('shSub').textContent = chatSub(id);
    drawTags(); drawCare();
    $('sheet').classList.add('on'); $('phone').classList.add('chatting'); drawStaff(); drawMsgs();
    const u = G.units[id];
    const wide = window.matchMedia(WIDE).matches;
    const focus = u ? unitXY(u) : id === 'deputy' ? ctrNc(M.places.bayit) : null;
    if (focus && wide) { centerOn(focus); V.x += 200 / V.s; clampV(); } // השיחה בצד ימין: מזיזים את המפה כדי שהיחידה תישאר גלויה
    else if (focus) centerOn(focus, .26);
    render();
    if (window.matchMedia('(pointer: fine)').matches) $('sendI').focus();
  }
  // ייעוד בלחיצה (Maul, 5.12): כפתורים בשיחה עם מפקד מחלקה. הלחיצה שולחת הודעה רגילה ("אתם הכוח המסתער"),
  // כך שהיא עוברת דרך המבין ו-G.player כמו כל פקודה: המפקד מאשר בקולו, ההיערכות לוקחת שעה, והשמירה רושמת אותה
  const TAG_BTN = [['assault', 'מסתערת', 'אתם הכוח המסתער'], ['recon', 'סיור', 'אתם מחלקת סיור'], ['defense', 'בולמת', 'אתם הכוח הבולם'], ['cover', 'מחפה', 'אתם הכוח המחפה'], ['none', 'בלי', 'בלי ייעוד']];
  function drawTags() {
    const box = $('shTags'), u = S.chat && G && G.units[S.chat];
    if (!u || S.chat === 'p4') { box.hidden = true; return; }
    const cur = u.tagPending ? u.tagPending.tag || 'none' : u.tag || 'none', wait = !!u.tagPending;
    const html = '<span>ייעוד:</span>' + TAG_BTN.map(function (b) { return '<button type="button" data-tag="' + b[0] + '" class="' + (b[0] === cur ? (wait ? 'on wait' : 'on') : '') + '">' + b[1] + '</button>'; }).join('');
    if (box.innerHTML !== html) box.innerHTML = html;
    box.hidden = false;
  }
  $('shTags').addEventListener('click', function (e) {
    const b = e.target.closest('[data-tag]'); if (!b || !S.chat) return;
    const t = TAG_BTN.find(function (x) { return x[0] === b.dataset.tag; });
    $('sendI').value = t[2]; $('sendF').requestSubmit(); drawTags();
  });
  // פינוי ואספקה בלחיצה (6.12, כמו כפתורי הייעוד): הלחיצה שולחת הודעה רגילה דרך המבין, כך שהמפקד עונה והשמירה רושמת
  function careBtns(u) {
    const sev = u.sev || [], b = [];
    if (sev.some(function (x) { return !x.aid; })) b.push(['✚ טיפול', 'תטפלו בפצועים']);
    if (u.wounded && !u.evac) b.push(['פינוי ברגל', 'תפנו את הפצועים']);
    if (sev.length && !(G.vehicles || []).some(function (v) { return v.uid === u.id; })) { b.push(['רכב פינוי', 'צריך רכב פינוי']); b.push(['מסוק', 'צריך מסוק']); }  // רכב או מסוק (7.12)
    if (!(G.convoys || []).some(function (c) { return c.uid === u.id; })) b.push(['משאית אספקה', 'צריך משאית אספקה']);
    if (u.id !== 'p4' && !u.carry) b.push(['אספקה ברגל', 'תשלחו אנשים להביא אספקה']);
    return b;
  }
  function drawCare() {
    const box = $('shCare'), u = S.chat && G && G.units[S.chat];
    const bs = u ? careBtns(u) : [];
    if (!bs.length) { box.hidden = true; return; }
    const html = '<span>פינוי ואספקה:</span>' + bs.map(function (b, i) { return '<button type="button" data-care="' + i + '">' + esc(b[0]) + '</button>'; }).join('');
    if (box.innerHTML !== html) box.innerHTML = html;
    box.hidden = false;
  }
  $('shCare').addEventListener('click', function (e) {
    const b = e.target.closest('[data-care]'), u = S.chat && G.units[S.chat]; if (!b || !u) return;
    const t = careBtns(u)[+b.dataset.care]; if (!t) return;
    $('sendI').value = t[1]; $('sendF').requestSubmit(); drawCare();
  });
  function closeChat() { S.chat = null; $('sheet').classList.remove('on'); $('sendI').blur(); $('phone').scrollTop = 0; // חלון צר עם עכבר: הפוקוס בתיבת הכתיבה גלל את כל המסך למטה, והמפה נשארה חתוכה (6.12)
    $('phone').classList.remove('chatting'); drawStaff(); render(); }
  $('shX').onclick = closeChat;
  $('msgs').addEventListener('click', function (e) {
    const n = e.target.dataset && e.target.dataset.nc; if (!n) return;
    closeChat(); centerOn(ctrNc(n)); showCell(nc(n).c, nc(n).r);
  });
  // נ"צ בפקודה ("אלפא תתקדם ל-1316", "לנ"צ 1917"): המנוע מכיר רק מקומות, אז נ"צ של מקום או צמוד לו (עד משבצת) = שם המקום.
  // נ"צ בלי מקום לידו נשאר כמו שהוא, והדמות שואלת "לאן?" (5.12. קודם כל נ"צ = "לאן?")
  function ncToPlace(t) {
    return t.replace(/(^|[\s,(])([ובלמ]{0,2})[-־\s]?(?:נ["״׳']?צ\s*)?(\d{4})(?=$|[\s,.!?)])/g, function (all, pre, pfx, code) {
      const p = nc(code); if (p.c >= M.cols || p.r >= M.rows) return all;
      let best = null, bd = 2;
      Object.keys(M.places).forEach(function (id) { const q = nc(M.places[id]), d = Math.max(Math.abs(q.c - p.c), Math.abs(q.r - p.r)); if (d < bd) { bd = d; best = id; } });
      if (!best) return all;
      let n = G.place(best);
      if (n.charAt(0) === 'ה' && /[בלכ]$/.test(pfx)) n = n.slice(1);
      return pre + pfx + n;
    });
  }
  $('sendF').addEventListener('submit', function (e) {
    e.preventDefault();
    const t = $('sendI').value.trim(), cur = S.chat; if (!t || !cur) return;
    $('sendI').value = '';
    // כמו ב-play.html, בלי AI: קראת לדמות בשם = ההודעה מופנית אליה
    const listen = G.pending.find(function (p) { return p.chat === cur && p.slot === 'listen'; });
    const ctx = listen ? { chat: 'single', with: listen.from } : cur === 'group' ? { chat: 'group' } : { chat: 'single', with: cur };
    const u = window.Mevin.understand(ncToPlace(t), W, CH, ctx);
    if (listen) u.ctxWith = listen.from;
    G.player(t, cur, u);
    drawMsgs(); render();
  });
  $('tx').onclick = function () { if (lastMsg) openChat(lastMsg.chat); };

  let lastMsg = null;
  function onMsg(m) {
    if (quiet) { if (m.from !== 'player') lastMsg = m; if (m.debug && m.debug.kind === 'win') won = true; return; }
    intelMark(m);
    if (m.from !== 'player') {
      lastMsg = m;
      if (window.ArafelSettings && running()) window.ArafelSettings.blip(); // צליל לפי ההגדרות (10.12)
      $('txTime').textContent = m.time; $('txBody').textContent = nameOf(m.from) + (m.chat === 'group' ? ' (קבוצתי)' : '') + ': ' + m.text;
      if (m.chat !== S.chat) unread[m.chat] = (unread[m.chat] || 0) + 1;
    }
    if (m.from !== 'player') notify(m);
    if (m.debug && m.debug.kind === 'win' && !won) { won = true; toast('✓ כפר נטע נכבש, ' + m.time + '. אפשר להמשיך לשחק, או להתחיל משחק חדש.'); }
    drawStaff(); if (m.chat === S.chat) drawMsgs();
  }
  // ---------- התראות (6.12, Maul: "כל פעם שכוח מגיע או ששולחים לי הודעה. כמו PUSH NOTIFICATION") ----------
  // בתוך הדף: כרטיס קטן למעלה (לחיצה = פותח את השיחה). כשהדף ברקע: התראה של המערכת (אם אישרת), ורטט בטלפון.
  // 🔔 בכותרת מכבה ומדליק (נשמר במכשיר). לא מציגים הודעה של שיחה שפתוחה מולך.
  const NKEY = 'arafel.notify.v1';
  let notifyOn = (function () { try { return localStorage.getItem(NKEY) !== 'off'; } catch (e) { return true; } })();
  const ALARM = ['casualty', 'friendly', 'retreat', 'evac', 'nudge', 'ammo', 'stuck', 'offer', 'supply', 'attack', 'lost'];
  function drawBell() { $('bellBtn').setAttribute('aria-pressed', notifyOn); $('bellBtn').title = notifyOn ? 'התראות פועלות (לחיצה: לכבות)' : 'התראות כבויות (לחיצה: להדליק)'; }
  function askSysPermission() { try { if (window.Notification && Notification.permission === 'default') Notification.requestPermission(); } catch (e) { /* לא נתמך */ } }
  $('bellBtn').onclick = function () {
    notifyOn = !notifyOn; try { localStorage.setItem(NKEY, notifyOn ? 'on' : 'off'); } catch (e) { /* */ }
    drawBell(); if (notifyOn) askSysPermission();
    toast(notifyOn ? 'התראות פועלות: כוח שהגיע והודעות חדשות.' : 'התראות כבויות.');
  };
  function notify(m) {
    if (quiet || !notifyOn || !running()) return; // מעל מסך הפתיחה או התדריך לא קופצות התראות (ההודעות בצ'אט)
    const kind = (m.debug && m.debug.kind) || '', arr = kind === 'arrived', alarm = ALARM.indexOf(kind) !== -1;
    const seen = !document.hidden && S.chat === m.chat;
    if (seen && !arr && !alarm) return;
    const title = (arr ? '📍 ' : alarm ? '⚠ ' : '') + nameOf(m.from), sub = m.chat === 'group' ? 'קבוצתי' : 'אישי';
    if (!seen) {
      const box = $('notifs'), n = document.createElement('button');
      n.type = 'button'; n.className = 'notif' + (arr ? ' arr' : alarm ? ' alarm' : '');
      n.innerHTML = '<span class="h"><b>' + esc(title) + '</b><small>' + esc(sub) + '</small><span class="mono">' + esc(m.time || '') + '</span></span><span class="b">' + esc(m.text) + '</span>';
      const gone = function () { n.classList.add('out'); setTimeout(function () { n.remove(); }, 320); };
      n.onclick = function () { gone(); openChat(m.chat); };
      box.appendChild(n);
      while (box.children.length > 3) box.firstChild.remove();
      setTimeout(gone, alarm ? 9000 : 6000);
    }
    if (navigator.vibrate && (arr || alarm)) try { navigator.vibrate(alarm ? [90, 60, 90] : 60); } catch (e) { /* */ }
    if (document.hidden && window.Notification && Notification.permission === 'granted') {
      const o = { body: m.text, tag: 'arafel-' + m.chat, renotify: true, icon: '../icons/icon.svg', lang: 'he', dir: 'rtl' };
      const sys = function () { try { const x = new Notification(title + ' · ' + sub, o); x.onclick = function () { window.focus(); openChat(m.chat); x.close(); }; } catch (e) { /* אנדרואיד: רק דרך service worker */ } };
      if (navigator.serviceWorker && navigator.serviceWorker.getRegistration) navigator.serviceWorker.getRegistration('../').then(function (r) { if (r && r.showNotification) r.showNotification(title + ' · ' + sub, o); else sys(); }).catch(sys);
      else sys();
    }
  }
  function toast(t) { const x = $('toast'); x.textContent = t; x.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(function () { x.hidden = true; }, 9000); }

  // ---------- לחיצות על המפה ----------
  const P = new Map(); let moved = false;
  wrap.addEventListener('pointerdown', function (e) { if (e.target.closest('.tbtn, button, .info, .legend')) return; if (e.button > 0) return; wrap.setPointerCapture(e.pointerId); P.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY }); moved = false; wrap.classList.add('grabbing'); });
  wrap.addEventListener('pointermove', function (e) {
    const p = P.get(e.pointerId); if (!p) return;
    const rect = wrap.getBoundingClientRect();
    if (P.size === 1) {
      if (Math.hypot(e.clientX - p.x0, e.clientY - p.y0) > 6) moved = true;
      if (moved) { V.x -= (e.clientX - p.x) / V.s; V.y -= (e.clientY - p.y) / V.s; clampV(); render(); }
    } else if (P.size === 2) {
      moved = true;
      const o = Array.from(P.values()).find(function (q) { return q !== p; });
      const d0 = Math.hypot(p.x - o.x, p.y - o.y), d1 = Math.hypot(e.clientX - o.x, e.clientY - o.y);
      if (d0 > 0) zoomAt(d1 / d0, (e.clientX + o.x) / 2 - rect.left, (e.clientY + o.y) / 2 - rect.top);
    }
    p.x = e.clientX; p.y = e.clientY;
  });
  wrap.addEventListener('pointerup', function (e) {
    const p = P.get(e.pointerId); P.delete(e.pointerId); if (!P.size) wrap.classList.remove('grabbing'); if (!p || moved || P.size || !G) return;
    const rect = wrap.getBoundingClientRect(), sx = e.clientX - rect.left, sy = e.clientY - rect.top;
    const scr = function (q) { return [(q[0] - V.x) * V.s, (q[1] - V.y) * V.s]; };
    const hu = renderUnits.find(function (x) { const q = scr(x.screen || x.xy); return Math.hypot(q[0] - sx, q[1] - sy) < 20; });
    if (hu) return openChat(hu.id);
    const hq = scr(ctrNc(M.places.bayit));
    if (Math.hypot(hq[0] - sx, hq[1] - sy) < 18) return openChat('deputy');
    const hit = MARKS.find(function (m) { const q = scr(ctrNc(m.nc)); return Math.hypot(q[0] + 22 - sx, q[1] + 18 - sy) < 18; });
    if (hit) return showMark(hit.id);
    const c = Math.floor((V.x + sx / V.s) / U), r = Math.floor((V.y + sy / V.s) / U);
    if (c >= 0 && r >= 0 && c < M.cols && r < M.rows) showCell(c, r);
  });
  wrap.addEventListener('pointercancel', function (e) { P.delete(e.pointerId); if (!P.size) wrap.classList.remove('grabbing'); });
  // גלגלת / משטח מגע (5.12, Maul: "בזום אין אני לא יכול להזיז"): קודם כל גלילה עשתה זום, גם החלקה של שתי אצבעות לצדדים במשטח מגע (= זום החוצה).
  // עכשיו: גלגלת עכבר או צביטה (ctrl) = זום; החלקה במשטח מגע או shift+גלגלת = הזזה
  wrap.addEventListener('wheel', function (e) {
    e.preventDefault();
    const r = wrap.getBoundingClientRect(), px = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? wrap.clientHeight : 1;
    const dx = e.deltaX * px, dy = e.deltaY * px;
    const pad = !e.ctrlKey && (dx !== 0 || (e.deltaMode === 0 && Math.abs(dy) < 50 && dy % 1 !== 0) || (e.deltaMode === 0 && Math.abs(dy) < 15));
    if (e.shiftKey && !e.ctrlKey) { V.x += (dy || dx) / V.s; clampV(); return render(); }
    if (pad) { V.x += dx / V.s; V.y += dy / V.s; clampV(); return render(); }
    zoomAt(e.ctrlKey ? Math.exp(-dy / 100) : dy < 0 ? 1.15 : 1 / 1.15, e.clientX - r.left, e.clientY - r.top);
  }, { passive: false });
  // חצים במקלדת מזיזים את המפה (כשלא כותבים בצ'אט); + / - לזום
  document.addEventListener('keydown', function (e) {
    if (!G || /INPUT|TEXTAREA/.test((document.activeElement || {}).tagName || '') || e.ctrlKey || e.metaKey || e.altKey) return;
    const step = 120 / V.s, k = e.key;
    if (k === 'ArrowLeft') V.x -= step; else if (k === 'ArrowRight') V.x += step; else if (k === 'ArrowUp') V.y -= step; else if (k === 'ArrowDown') V.y += step;
    else if (k === '+' || k === '=') return zoomAt(1.3, wrap.clientWidth / 2, wrap.clientHeight / 2);
    else if (k === '-') return zoomAt(1 / 1.3, wrap.clientWidth / 2, wrap.clientHeight / 2);
    else return;
    e.preventDefault(); clampV(); render();
  });
  $('zin').onclick = function () { zoomAt(1.3, wrap.clientWidth / 2, wrap.clientHeight / 2); };
  $('zout').onclick = function () { zoomAt(1 / 1.3, wrap.clientWidth / 2, wrap.clientHeight / 2); };
  $('legBtn').onclick = function () { const on = $('legend').hidden; $('legend').hidden = !on; if (on) { $('tasks').hidden = true; $('taskBtn').setAttribute('aria-expanded', false); } $('legBtn').setAttribute('aria-expanded', on); };
  document.querySelectorAll('.tools .tbtn[data-t]').forEach(function (b) {
    b.onclick = function () { const t = b.dataset.t; S[t] = !S[t]; b.setAttribute('aria-pressed', S[t]); document.body.classList.toggle('night', S.night); render(); };
  });

  // ---------- שעון ----------
  function setSpeed(v) {
    if (S.speed) S.lastSpeed = S.speed;
    S.speed = v;
    document.querySelectorAll('#speed [data-s]').forEach(function (x) { x.classList.toggle('on', +x.dataset.s === v); });
    $('hp').textContent = v ? '⏸' : '▶'; $('hp').setAttribute('aria-label', v ? 'עצור את הזמן' : 'המשך את הזמן'); $('phone').classList.toggle('paused', !v);
  }
  $('speed').addEventListener('click', function (e) { const b = e.target.closest('[data-s]'); if (b) setSpeed(+b.dataset.s); });
  // עצירה מהכותרת: בטלפון השיחה מכסה את כפתורי הזמן, והשעון המשיך לרוץ בזמן שכותבים (5.12)
  $('hp').onclick = function () { setSpeed(S.speed ? 0 : (S.lastSpeed || 0.1667)); };
  $('restart').onclick = function () {
    const b = $('restart');
    if (!b.classList.contains('sure')) { b.classList.add('sure'); b.textContent = 'בטוח? לחץ שוב'; setTimeout(function () { b.classList.remove('sure'); b.textContent = 'משחק חדש'; }, 3000); return; }
    b.classList.remove('sure'); b.textContent = 'משחק חדש'; closeChat(); start();
  };
  // ---------- לוח משימות (Maul, 7.12: "חלוקת משימות ומשימות שמחכות") ----------
  // רק תצוגה: מה כל כוח עושה, מה מתוזמן, מה בדרך אליו, ומי מחכה לתשובה שלך. לחיצה על שורה = פותח את השיחה כדי לתת משימה
  function orderText(u) {
    const o = u.order, A = window.MevinActions && window.MevinActions.ACTIONS;
    if (!o) return '';
    const nm = A && A[o.action] ? A[o.action].name : o.action;
    return nm + (o.place ? ' · ' + G.place(o.place) : '');
  }
  function drawTasks() {
    const box = $('tasks'); if (!box || box.hidden || !G) return;
    const rows = [];
    UNIT_IDS.forEach(function (id) {
      const u = G.units[id], st = unitState(u), idle = !u.order && !u.leg && !u.fighting && !u.contact && !firing(u);
      const extra = [];
      (G.sched || []).filter(function (x) { return x.uid === id; }).forEach(function (x) { extra.push('ב-' + G.clock(x.t) + ': ' + (window.MevinActions.ACTIONS[x.a.action] || { name: x.a.action }).name + (x.a.place ? ' ' + G.place(x.a.place) : '')); });
      (G.vehicles || []).filter(function (v) { return v.uid === id; }).forEach(function (v) { extra.push((v.mode === 'heli' ? 'מסוק' : 'רכב פינוי') + ' בדרך, ' + G.clock(v.eta)); });
      (G.convoys || []).filter(function (c) { return c.uid === id; }).forEach(function (c) { extra.push('משאית אספקה בדרך, ' + G.clock(c.eta)); });
      if (u.evac) extra.push(u.evac.carriers + ' סוחבים אלונקות, חוזרים ' + G.clock(u.evac.back));
      if (u.carry) extra.push(u.carry.n + ' נושאים במוצב, חוזרים ' + G.clock(u.carry.back));
      if ((u.sev || []).length) extra.push('✚ ' + u.sev.length + ' פצועים קשה');
      rows.push('<button type="button" class="trow' + (idle ? ' idle' : '') + '" data-task="' + id + '"><b>' + esc(nameOf(id)) + '</b> <span>' + esc(idle ? ((G.sched || []).some(function (x) { return x.uid === id; }) ? 'מחכה למשימה מתוזמנת' : 'פנוי, בלי משימה') : (orderText(u) || st.text)) + '</span>' +
        (idle ? '' : '<small>' + esc(st.text) + '</small>') + extra.map(function (e) { return '<small>' + esc(e) + '</small>'; }).join('') + '</button>');
    });
    const wait = (G.pending || []).filter(function (p) { return p.slot !== 'listen'; });
    const html = '<h4>מי עושה מה</h4>' + rows.join('') + '<h4>מחכים לתשובה שלך' + (wait.length ? ' (' + wait.length + ')' : '') + '</h4>' +
      (wait.length ? wait.map(function (p) { return '<button type="button" class="trow ask" data-ask="' + esc(p.chat) + '"><b>' + esc(nameOf(p.from)) + '</b> <span>' + esc(p.text || 'שאלה פתוחה') + '</span><small>' + esc(p.chat === 'group' ? 'בקבוצה' : 'בשיחה אישית') + ' · מאז ' + G.clock(p.t) + '</small></button>'; }).join('') : '<p>אין שאלות פתוחות.</p>') +
      '<p>לחיצה על שורה פותחת את השיחה, ושם נותנים משימה.</p>';
    if (box.innerHTML !== html) box.innerHTML = html;
  }
  $('taskBtn').onclick = function () { const on = $('tasks').hidden; $('tasks').hidden = !on; $('taskBtn').setAttribute('aria-expanded', on); if (on) { $('legend').hidden = true; $('legBtn').setAttribute('aria-expanded', false); drawTasks(); } };
  $('tasks').addEventListener('click', function (e) { const b = e.target.closest('[data-task],[data-ask]'); if (!b) return; openChat(b.dataset.task || b.dataset.ask); });
  setInterval(function () {
    drawTasks();
    if (!G || !S.speed || !running()) return;
    acc += S.speed / 4;
    let changed = false;
    while (acc >= 1) { acc--; G.step(); changed = true; }
    if (!changed && UNIT_IDS.some(function (id) { return G.units[id].leg; })) render(); // תנועה רציפה בין דקות
    if (changed) {
      $('clock').textContent = G.clock();
      if (S.chat) { $('shSub').textContent = chatSub(S.chat); drawTags(); drawCare(); }
      if (S.sel && S.sel.mark) showMark(S.sel.mark); else render();
    }
  }, 250);

  // ---------- התחלה ----------
  function start(seed) {
    const MP = window.MevinPlay;
    G = new MP.Game({ W: W, CH: CH, GH: window.ShomerGhouls, PT: window.ShomerParts, MT: window.ShomerMeters, guard: guard, ratings: R, seed: seed || Math.floor(Math.random() * 1e9), onMsg: onMsg,
      understand: function (t, ctx) { return window.Mevin.understand(t, W, CH, ctx); } });
    unread = {}; MARKS = []; won = false; acc = 0; lastMsg = null; S.sel = null; PREV = null; EVENTS = []; PINGS = [];
    $('txBody').textContent = '—'; $('txTime').textContent = '';
    info.textContent = 'לחיצה על יחידה: שיחה עם המפקד שלה. לחיצה על משבצת: נ"צ, שטח וגובה. לחיצה על סימון: פרטים. גרירה: הזזת המפה.';
    if (window.ArafelSave) window.ArafelSave.onStart(G); // שמירה: מקליטה כל הודעה שלך
    G.begin(); G.step();
    $('clock').textContent = G.clock();
    V.s = Math.max(0.25, Math.min(0.6, wrap.clientWidth / 1700, wrap.clientHeight / 900)); centerOn([15.5 * U, 15 * U]); // מהמוצב ועד הכפר
    drawStaff(); render(); // היו בתוך ההערה: משחק חדש כשהזמן עצור השאיר מפה ותגים של המשחק הקודם (5.12)
  }

  // מסך הפתיחה וההודעה הראשונה של פרטר מ-opening.md (Maul, 6.12: "תוציא את זה לקובץ פשוט"). אין קובץ = הטקסט שב-index.html
  async function loadOpening() {
    let md;
    try { const r = await realFetch('opening.md', { cache: 'no-store' }); if (!r.ok) return; md = await r.text(); } catch (e) { return; }
    const sec = {}; let cur = null;
    md.replace(/\r/g, '').split('\n').forEach(function (line) {
      const h = line.match(/^##\s+(.+?)\s*$/);
      if (h) { cur = h[1]; sec[cur] = []; } else if (cur && line.trim()) sec[cur].push(line.trim());
    });
    const rich = function (s) { return esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>'); };
    const one = function (k) { return (sec[k] || []).join(' '); };
    if (one('כותרת')) $('brH').textContent = one('כותרת');
    if (one('משפט פתיחה')) $('brLead').innerHTML = rich(one('משפט פתיחה'));
    const items = (sec['נקודות'] || []).filter(function (l) { return /^[-*•]\s*/.test(l); }).map(function (l) { return '<li>' + rich(l.replace(/^[-*•]\s*/, '')) + '</li>'; });
    if (items.length) $('brList').innerHTML = items.join('');
    if (one('שורה קטנה בתחתית')) $('brFine').innerHTML = rich(one('שורה קטנה בתחתית'));
    const bn = one('ההודעה הראשונה של פרטר בקבוצה');
    if (bn) window.MevinPlay.TXT.mission = bn;
  }

  async function boot() {
    try {
      adaptWorld();
      W = window.ShomerWorld;
      CH = await window.ShomerGhouls.load();
      const dict = await (await realFetch('../data/dictionary.json')).json();
      guard = window.ShomerGuard.create(W, window.KodKod, dict);
      try { R = await (await realFetch('lib/ratings.json', { cache: 'no-store' })).json(); } catch (e) { R = {}; }
      await loadOpening();
      buildStatic();
      start();
      if (window.ArafelSave) { window.ArafelSave.init(); window.ArafelSave.onBoot(); } // יש משחק שמור = ממשיכים ממנו
      $('loading').hidden = true;
      // Maul (5.12): להמליץ על כרום. מוצג רק כשהדפדפן לא מבוסס כרום (באייפון כל הדפדפנים הם ספארי, אז שם לא מציגים)
      const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      const chromium = !!(navigator.userAgentData && navigator.userAgentData.brands && navigator.userAgentData.brands.some(function (b) { return /Chromium|Google Chrome/.test(b.brand); })) || /Chrome\/|CriOS/.test(ua) && !/Firefox|FxiOS/.test(ua);
      $('browserNote').hidden = chromium || ios;
      $('go').onclick = function () { $('brief').hidden = true; openChat('group'); if (notifyOn) askSysPermission(); };
      drawBell();
      window.dispatchEvent(new Event('arafel:ready')); // למסך הפתיחה (title.js)
    } catch (err) {
      $('loading').textContent = 'לא הצלחתי לטעון את ערפל: ' + err.message;
      window.dispatchEvent(new CustomEvent('arafel:error', { detail: err.message }));
      console.error(err);
    }
  }
  window.addEventListener('resize', function () { clampV(); render(); });
  // ל-save.js (שמירה ו-🚩)
  window.ArafelApp = {
    get G() { return G; }, get S() { return S; },
    get MARKS() { return MARKS; }, set MARKS(v) { MARKS = v; },
    get markSeq() { return markSeq; }, set markSeq(v) { markSeq = v; },
    get won() { return won; }, set won(v) { won = v; },
    start: start, toast: toast, openChat: function (id) { openChat(id); }, closeChat: function () { if (S.chat) closeChat(); },
    setNotify: function (on) { notifyOn = !!on; drawBell(); if (on) askSysPermission(); }, // מההגדרות במסך הפתיחה
    quiet: function (v) { quiet = v; },
    setSpeed: function (s) { const b = document.querySelector('#speed [data-s="' + s + '"]'); if (b) b.click(); },
    redraw: function () { if (S.chat) drawMsgs(); },
    refresh: function () {
      unread = {}; S.sel = null; PREV = null; EVENTS = []; PINGS = [];
      $('clock').textContent = G.clock();
      if (lastMsg) { $('txTime').textContent = lastMsg.time; $('txBody').textContent = nameOf(lastMsg.from) + (lastMsg.chat === 'group' ? ' (קבוצתי)' : '') + ': ' + lastMsg.text; }
      drawStaff(); render();
    }
  };
  window.__arafel = function () { return { G: G, get MARKS() { return MARKS; }, S: S, V: V, wrap: wrap, W_: W_, H_: H_ }; };
  boot();
})();
