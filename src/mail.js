/* קודקוד וערפל: שליחת דיווח תקלה במייל (23.12.2026, Asper: "לשלוח אימייל ולצרף לוג למייל").
 *
 * אתר לא יכול לצרף קובץ למייל ולא לשלוח לבד. לכן נפתח מייל מוכן באפליקציה של השולח (mailto):
 *   הדיווח קצר: כולו בתוך המייל.
 *   הדיווח ארוך: במייל יש כמה שנכנס, הקובץ המלא יורד, והשולח מצרף אותו.
 * משמש את src/log.js (קודקוד) ואת arafel/logs.js (ערפל). העיצוב (.mailbox) ב-src/style.css וב-arafel/logs.css.
 */
(function () {
  'use strict';
  const TO = ['project.vermilion', 'proton.me'].join('@'); // מחובר כאן, כדי שסורקי ספאם פשוטים לא ימצאו כתובת בקוד

  // כמה תווים מותר בקישור, אחרי קידוד. אות בעברית = 6 תווים.
  // במחשב: כרום נכשל בשקט קצת אחרי 2,000. בטלפון יש הרבה יותר מקום, ו-8,000 הוא מספר זהיר שלא נבדק בכל אפליקציה.
  const PHONE = /Android|iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const LIMIT = PHONE ? 8000 : 1900;

  // חצי אימוג'י (surrogate בודד) מפיל את encodeURIComponent
  const enc = function (s) { return encodeURIComponent(Array.from(String(s)).filter(function (c) { return c.length > 1 || !/[\uD800-\uDFFF]/.test(c); }).join('').replace(/\r?\n/g, '\r\n')); };
  function link(subject, body) { return 'mailto:' + TO + '?subject=' + enc(subject) + '&body=' + enc(body); }

  /* r: { subject, full: כל הדיווח, short: [שורות, מהחשובה לפחות חשובה], file: שם הקובץ }
   * מחזיר { href, whole }. whole = כל הדיווח נכנס, ואין צורך בקובץ. */
  function compose(r, limit) {
    limit = limit || LIMIT;
    const all = link(r.subject, r.full);
    if (all.length <= limit) return { href: all, whole: true };
    let body = 'הדיווח המלא בקובץ ' + r.file + '. נא לצרף אותו למייל.\n';
    for (let i = 0; i < r.short.length; i++) {
      const next = body + '\n' + r.short[i];
      if (link(r.subject, next).length <= limit) { body = next; continue; }
      // השורה לא נכנסת כולה: חותכים אותה, וכאן נגמר המקום
      const chars = Array.from(r.short[i]), end = '… (ההמשך בקובץ)';
      let lo = 0, hi = chars.length;
      while (lo < hi) { const mid = Math.ceil((lo + hi) / 2); if (link(r.subject, body + '\n' + chars.slice(0, mid).join('') + end).length <= limit) lo = mid; else hi = mid - 1; }
      if (lo) body += '\n' + chars.slice(0, lo).join('') + end;
      break;
    }
    return { href: link(r.subject, body), whole: false };
  }

  function openMail(href) {
    const a = document.createElement('a');
    a.href = href; document.body.appendChild(a); a.click(); a.remove();
  }

  /* הכפתור "שלח במייל". o: { box: איפה להציג, report: פונקציה שמחזירה r, download: מוריד את הקובץ המלא }
   * דיווח ארוך = שתי לחיצות (קובץ ואז מייל): באייפון שתי הפעולות באותה לחיצה מבטלות זו את זו. */
  function start(o) {
    const c = compose(o.report());
    if (c.whole) openMail(c.href); else o.download();
    draw(o, c.whole);
  }

  function draw(o, whole) {
    const node = function (tag, text, cls) { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
    const button = function (text, fn, cls) { const b = node('button', text, cls); b.type = 'button'; b.onclick = fn; return b; };
    const box = o.box; box.textContent = ''; box.className = 'mailbox';
    const again = button(whole ? 'פתח שוב' : 'פתח מייל מוכן', function () { openMail(compose(o.report()).href); }, 'mail-go');
    if (whole) box.append(node('p', 'נפתח מייל מוכן עם כל הדיווח. נשאר רק לשלוח.'), again);
    else {
      const ol = node('ol'), one = node('li', 'הדיווח ארוך מדי למייל, אז הוא ירד כקובץ: '), two = node('li'), three = node('li', 'מצרפים למייל את הקובץ ושולחים.');
      one.append(node('bdi', o.report().file)); two.append(again);
      ol.append(one, two, three); box.append(ol);
    }
    const p = node('p', 'לא נפתח מייל? אפשר לשלוח מכל תיבה, לכתובת ', 'mail-to'), adr = node('bdi', TO);
    const copy = button('העתק כתובת', function () {
      const byHand = function () { const r = document.createRange(); r.selectNodeContents(adr); const s = getSelection(); s.removeAllRanges(); s.addRange(r); copy.textContent = 'הכתובת מסומנת'; };
      if (!navigator.clipboard) return byHand();
      navigator.clipboard.writeText(TO).then(function () { copy.textContent = 'הועתק'; }, byHand);
    });
    p.append(adr, ' ', copy);
    box.append(p, node('p', 'כמו בכל מייל, נראה את הכתובת שממנה שלחת.', 'mail-to'));
    again.focus({ preventScroll: true });
    box.scrollIntoView({ block: 'nearest' });
  }

  window.KodKodMail = { TO: TO, LIMIT: LIMIT, compose: compose, start: start };
})();
