/* פרויקטי גמר | הפקולטה להנדסת מכונות
   אתר סטטי: כל הנתונים מגיעים מהקבצים שבתיקיית data. */
(function () {
  'use strict';

  var SITE = window.SITE, SUP = window.SUPERVISORS, PROJECTS = window.PROJECTS, ARCHIVE = window.ARCHIVE;
  var main = document.getElementById('main');
  var dlg = document.getElementById('dialog');
  var cleanup = null;           // פונקציית ניקוי של העמוד הנוכחי
  var lastList = '#/projects';  // הרשימה האחרונה, כולל הסינון, לחזרה מעמוד פרויקט

  /* ---------------- כלים קטנים ---------------- */
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function ltr(s) { return '<bdi dir="ltr">' + esc(s) + '</bdi>'; }

  var dfLong = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'long', year: 'numeric' });
  var dfDay = new Intl.DateTimeFormat('he-IL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  function parseDate(s) { var a = s.split('-'); return new Date(+a[0], +a[1] - 1, +a[2]); }
  function todayISO() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function daysUntil(s) { return Math.round((parseDate(s) - parseDate(todayISO())) / 864e5); }
  function shortDate(s) { var d = parseDate(s); return d.getDate() + '.' + (d.getMonth() + 1); }
  function relDays(n) {
    if (n === 0) return 'היום';
    if (n === 1) return 'מחר';
    if (n === 2) return 'בעוד יומיים';
    if (n > 2) return 'בעוד ' + n + ' ימים';
    return 'עבר';
  }

  var mem = {};
  var store = {
    get: function (k, d) {
      try { var v = localStorage.getItem('capstone:' + k); if (v) return JSON.parse(v); } catch (e) { /* אין אחסון */ }
      return k in mem ? mem[k] : d;
    },
    set: function (k, v) {
      mem[k] = v;
      try { localStorage.setItem('capstone:' + k, JSON.stringify(v)); } catch (e) { /* אין אחסון */ }
    }
  };

  var toastTimer;
  function toast(msg) {
    var t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove('show'); }, 3200);
  }
  function copyText(text, okMsg) {
    function done() { toast(okMsg || 'הועתק'); }
    function fallback() {
      var ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      (dlg.open ? dlg : document.body).appendChild(ta); ta.select();
      try { document.execCommand('copy'); done(); } catch (e) { toast('ההעתקה נכשלה. סמנו את הטקסט והעתיקו ידנית.'); }
      ta.remove();
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fallback);
    else fallback();
  }

  /* ---------------- עזרי נתונים ---------------- */
  function fullName(s) { return s ? (s.title ? s.title + ' ' : '') + s.name : ''; }
  function supName(k) { return fullName(SUP[k]); }
  /* פניות ומועמדויות נשלחות ישירות למנחה. בלי כתובת, הטיוטה נפתחת בלי נמען */
  function supMail(s) { return s.email || ''; }
  function isOpen(p) { return p.taken < p.slots; }
  function teamText(t) {
    if (t.min === t.max) return t.min === 1 ? 'עבודה ביחיד' : t.min === 2 ? 'זוג' : t.min === 3 ? 'שלישייה' : t.min + ' סטודנטים';
    return t.min + '–' + t.max + ' סטודנטים';
  }
  function countText(n, one, many) { return n === 1 ? one : n + ' ' + many; }
  function nextMilestone() {
    for (var i = 0; i < SITE.schedule.length; i++) if (daysUntil(SITE.schedule[i].date) >= 0) return SITE.schedule[i];
    return null;
  }
  function subjectPrefix() { return SITE.demo ? '[הדגמה] ' : ''; }

  /* חיפוש בעברית: מתעלם מניקוד, ממקפים, מגרשיים ומאותיות סופיות */
  function norm(s, joinMaqaf) {
    return String(s || '').toLowerCase()
      .replace(/[\u05BE\-–—_\/]/g, joinMaqaf ? '' : ' ')
      .replace(/[\u0591-\u05C7]/g, '')
      .replace(/[\u05F3\u05F4'"`]/g, '')
      .replace(/ך/g, 'כ').replace(/ם/g, 'מ').replace(/ן/g, 'נ').replace(/ף/g, 'פ').replace(/ץ/g, 'צ')
      .replace(/\s+/g, ' ').trim();
  }
  function hay(parts) { var t = parts.join(' | '); return norm(t) + ' | ' + norm(t, true); }
  function projectHay(p) {
    if (p._hay) return p._hay;
    var s = SUP[p.supervisor] || {}, c = SUP[p.coSupervisor] || {};
    p._title = hay([p.title, p.id]);
    p._keys = hay((p.keywords || []).concat([s.name, c.name, p.mentors, SITE.topics[p.topic]]));
    p._hay = hay([p.id, p.title, p.summary].concat(p.description, p.tasks, p.prereq, p.keywords,
      [SITE.topics[p.topic], SITE.types[p.type], s.name, s.lab, s.interests, c.name, c.lab, p.mentors],
      p.nature.map(function (n) { return SITE.natures[n]; })));
    return p._hay;
  }
  function tokens(q) { return norm(q).split(' ').filter(Boolean); }
  var FINALS = { 'כ': 'כך', 'ך': 'כך', 'מ': 'מם', 'ם': 'מם', 'נ': 'נן', 'ן': 'נן', 'פ': 'פף', 'ף': 'פף', 'צ': 'צץ', 'ץ': 'צץ' };
  function hlRegex(q) {
    var toks = String(q || '').trim().split(/\s+/).filter(function (t) { return t.length > 1; }).map(function (t) {
      return Array.from(t.replace(/[\u05BE\-\u05F3\u05F4'"]/g, '')).map(function (ch) {
        return FINALS[ch] ? '[' + FINALS[ch] + ']' : ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      }).join('[\\u0591-\\u05C7\\-\\u05F3\\u05F4]*');
    }).filter(Boolean);
    return toks.length ? new RegExp('(' + toks.join('|') + ')', 'gi') : null;
  }
  function hl(text, re) {
    if (!re) return esc(text);
    return String(text).split(re).map(function (part, i) { return i % 2 ? '<mark>' + esc(part) + '</mark>' : esc(part); }).join('');
  }

  /* ---------------- רכיבים משותפים ---------------- */
  function scheduleHTML() {
    var next = nextMilestone();
    return '<ol class="sched">' + SITE.schedule.map(function (m) {
      var d = daysUntil(m.date), cls = d < 0 ? 'past' : (next && m.id === next.id ? 'next-up' : '');
      return '<li class="' + cls + '">' +
        '<span class="when">' + esc(dfLong.format(parseDate(m.date))) + '</span>' +
        '<span class="what"><strong>' + esc(m.title) + '</strong><span>' + esc(m.note) + '</span></span>' +
        '<span class="rel">' + esc(relDays(d)) + '</span></li>';
    }).join('') + '</ol>';
  }

  function statusHTML(p) {
    var apps = store.get('apps', {});
    if (apps[p.id]) return '<span class="status applied">פניתם ב־' + esc(shortDate(apps[p.id])) + '</span>';
    return isOpen(p) ? '<span class="status open">מקום פנוי</span>' : '<span class="status full">הפרויקט מלא</span>';
  }

  function projectRow(p, re) {
    var co = p.coSupervisor ? ' ו' + supName(p.coSupervisor) : '';
    var lab = (SUP[p.supervisor] || {}).lab;
    return '<li class="pli"><a class="prow" href="#/projects/' + encodeURIComponent(p.id) + '">' +
      '<span class="prow-code" dir="ltr">' + esc(p.id) + '</span>' +
      '<span class="prow-main"><strong class="prow-title">' + hl(p.title, re) + '</strong>' +
      '<span class="prow-sum">' + hl(p.summary, re) + '</span>' +
      '<span class="prow-tags"><span class="tag">' + esc(SITE.topics[p.topic]) + '</span>' +
      '<span class="tag line">' + esc(SITE.types[p.type]) + '</span>' +
      p.nature.map(function (n) { return '<span class="tag line">' + esc(SITE.natures[n]) + '</span>'; }).join('') +
      (p.industry ? '<span class="tag line">בשיתוף התעשייה</span>' : '') + '</span></span>' +
      '<span class="prow-sup"><b>' + hl(supName(p.supervisor) + co, re) + '</b>' + (lab ? '<span>' + esc(lab) + '</span>' : '') + '</span>' +
      '<span class="prow-side">' + statusHTML(p) + '<span class="team">' + esc(teamText(p.team)) + '</span></span>' +
      '</a></li>';
  }

  var SEARCH_ICON = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.6-3.6"/></svg>';

  /* ======================================================================
     עמוד הבית
     ====================================================================== */
  function viewHome() {
    document.title = 'פרויקטי גמר | ' + SITE.faculty + ', ' + SITE.institution;
    var open = PROJECTS.filter(isOpen);
    var sups = {}; PROJECTS.forEach(function (p) { sups[p.supervisor] = 1; });
    var next = nextMilestone();
    var dayM = SITE.schedule.filter(function (m) { return m.id === 'day'; })[0];
    var newest = PROJECTS.filter(isOpen).sort(function (a, b) { return a.posted < b.posted ? 1 : -1; }).slice(0, 4);
    var bands = ''; for (var b = 0; b < NB; b++) bands += '<i style="background:rgb(' + bandColor(b).join(',') + ')"></i>';

    main.innerHTML =
      '<div class="wrap">' +
      '<section class="hero">' +
        '<div><h1 class="display">פרויקטי גמר בהנדסת מכונות</h1>' +
        '<p class="lead">' + esc(countText(open.length, 'הצעה פתוחה אחת', 'הצעות פתוחות')) + ' מ־' + Object.keys(sups).length + ' מנחים לשנת ' + esc(SITE.year) + '. מחפשים לפי נושא או לפי מנחה, פונים ישירות ומגישים מועמדות.</p>' +
        '<div class="btn-row"><a class="btn" href="#/projects">לרשימת הפרויקטים</a><a class="btn ghost" href="#/day">יום הצגת הפרויקטים</a></div></div>' +
        '<figure class="plate" id="plate" aria-label="תרשים מאמצים בלוח עם חור תחת מתיחה. המאמץ בשפת החור גדול פי שלושה מהמאמץ המופעל.">' +
          '<div class="plate-stage">' +
            '<svg class="load l" viewBox="0 0 44 200" preserveAspectRatio="none" aria-hidden="true"><g fill="currentColor" stroke="currentColor" stroke-width="2">' + arrows(true) + '</g></svg>' +
            '<div class="plate-body"><canvas></canvas>' +
              '<svg class="plate-ov" viewBox="0 0 600 400" aria-hidden="true"><circle class="hole" cx="300" cy="200" r="76" vector-effect="non-scaling-stroke"/><polyline class="leader" points="300,124 338,36 398,36" vector-effect="non-scaling-stroke"/></svg>' +
              '<span class="plate-note" dir="rtl">שיא המאמץ: <bdi dir="ltr">3σ∞</bdi></span>' +
              '<span class="probe" hidden></span></div>' +
            '<svg class="load r" viewBox="0 0 44 200" preserveAspectRatio="none" aria-hidden="true"><g fill="currentColor" stroke="currentColor" stroke-width="2">' + arrows(false) + '</g></svg>' +
          '</div>' +
          '<figcaption class="plate-legend"><span class="cm"><span>0</span><span class="cm-bar">' + bands + '</span><span>3</span></span>' +
            '<span>מאמץ פון מיזס ביחס למאמץ המתיחה <bdi dir="ltr">σ∞</bdi></span>' +
            '<span class="hint">לוח עם חור במתיחה, לפי פתרון קירש. העבירו את הסמן על הלוח כדי למדוד את המאמץ בכל נקודה.</span></figcaption>' +
        '</figure>' +
      '</section>' +

      (next ? '<a class="next" href="' + (next.id === 'day' ? '#/day' : '#/projects') + '">' +
        '<span class="next-days">' + (daysUntil(next.date) === 0 ? '<b>היום</b>' : '<b class="num">' + daysUntil(next.date) + '</b>' + (daysUntil(next.date) === 1 ? 'יום' : 'ימים')) + '</span>' +
        '<span class="next-text"><strong>המועד הקרוב: ' + esc(next.title) + '</strong><span class="muted">' + esc(dfDay.format(parseDate(next.date))) + '. ' + esc(next.note) + '</span></span></a>' : '') +

      '<nav class="doors" aria-label="מה אפשר לעשות כאן">' +
        '<a class="door" href="#/projects"><h2 class="display">פרויקטים מוצעים</h2><p>כל ההצעות, עם חיפוש חופשי וסינון לפי נושא, מנחה, סוג הפרויקט וגודל הצוות.</p><span class="count">' + esc(countText(open.length, 'הצעה פתוחה אחת', 'הצעות פתוחות')) + ' מתוך ' + PROJECTS.length + '</span></a>' +
        '<a class="door" href="#/day"><h2 class="display">יום ההצגה</h2><p>סדר היום, השיבוץ לכיתות ומיקום הפוסטרים ברחבה ביום הצגת הפרויקטים.</p>' + (dayM ? '<span class="count">' + esc(dfLong.format(parseDate(dayM.date))) + '</span>' : '') + '</a>' +
        '<a class="door" href="#/archive"><h2 class="display">פרויקטים שהסתיימו</h2><p>מה עשו הסטודנטים של ' + esc(SITE.prevYear) + ': תקצירים, תוצאות, פוסטרים ודוחות.</p><span class="count">' + esc(countText(ARCHIVE.length, 'פרויקט אחד', 'פרויקטים')) + ' מ' + esc(SITE.prevYear) + '</span></a>' +
      '</nav>' +

      '<section class="sec"><div class="sec-head"><h2 class="display h-sec">לוח המועדים של ' + esc(SITE.year) + '</h2>' + (window.DAY ? '<a href="#/day">התוכנית של יום הצגת הפרויקטים</a>' : '') + '</div>' + scheduleHTML() + '</section>' +

      '<section class="sec"><div class="sec-head"><h2 class="display h-sec">הצעות שנוספו לאחרונה</h2><a href="#/projects">לכל ' + PROJECTS.length + ' ההצעות</a></div>' +
        '<ul style="border-top:1.5px solid var(--ink)">' + newest.map(function (p) { return projectRow(p); }).join('') + '</ul></section>' +
      '</div>';

    cleanup = initPlate($('#plate'));
  }

  /* ---------- תרשים המאמצים: לוח עם חור במתיחה (פתרון קירש) ---------- */
  var NB = 13, STEP = 0.25;
  var STOPS = [[0, [10, 31, 92]], [0.2, [23, 70, 168]], [0.4, [79, 143, 224]], [0.55, [191, 214, 242]], [0.68, [244, 230, 179]], [0.82, [224, 176, 48]], [1, [168, 96, 0]]];
  function bandColor(b) {
    var t = b / (NB - 1), i = 1;
    while (i < STOPS.length - 1 && STOPS[i][0] < t) i++;
    var a = STOPS[i - 1], c = STOPS[i], f = (t - a[0]) / (c[0] - a[0]);
    return [0, 1, 2].map(function (k) { return Math.round(a[1][k] + (c[1][k] - a[1][k]) * f); });
  }
  function arrows(left) {
    var out = '';
    for (var y = 20; y <= 180; y += 40) {
      out += left
        ? '<path d="M44 ' + y + 'H12" fill="none" vector-effect="non-scaling-stroke"/><path d="M0 ' + y + 'l13 -7v14z" stroke="none"/>'
        : '<path d="M0 ' + y + 'H32" fill="none" vector-effect="non-scaling-stroke"/><path d="M44 ' + y + 'l-13 -7v14z" stroke="none"/>';
    }
    return out;
  }
  /* מאמץ פון מיזס מנורמל בנקודה (dx,dy) סביב חור ברדיוס a, מתיחה בכיוון x */
  function vonMises(dx, dy, a) {
    var r2 = Math.max(dx * dx + dy * dy, a * a);
    var q = a * a / r2, q2 = q * q, c2 = (dx * dx - dy * dy) / (dx * dx + dy * dy || 1), s2 = 2 * dx * dy / (dx * dx + dy * dy || 1);
    var srr = 0.5 * (1 - q) + 0.5 * (1 - 4 * q + 3 * q2) * c2;
    var stt = 0.5 * (1 + q) - 0.5 * (1 + 3 * q2) * c2;
    var srt = -0.5 * (1 + 2 * q - 3 * q2) * s2;
    return Math.sqrt(srr * srr - srr * stt + stt * stt + 3 * srt * srt);
  }
  function initPlate(root) {
    var canvas = $('canvas', root), probe = $('.probe', root), ctx = canvas.getContext('2d');
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var W = 0, H = 0, a = 0, field = null, img = null, raf = 0, resizeT = 0, done = false;
    var lut = []; for (var b = 0; b < NB; b++) lut.push(bandColor(b));

    function build() {
      var r = canvas.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
      var w = Math.max(2, Math.round(r.width * dpr)), h = Math.max(2, Math.round(r.height * dpr));
      if (w === W && h === H) return false;
      W = w; H = h; canvas.width = W; canvas.height = H; a = H * 0.19;
      field = new Float32Array(W * H); img = ctx.createImageData(W, H);
      for (var y = 0, i = 0; y < H; y++) for (var x = 0; x < W; x++, i++) field[i] = vonMises(x + 0.5 - W / 2, y + 0.5 - H / 2, a);
      return true;
    }
    function draw(s) {
      var d = img.data;
      for (var i = 0, j = 0; i < field.length; i++, j += 4) {
        var c = lut[Math.min(NB - 1, Math.floor(field[i] * s / STEP + 0.5))];
        d[j] = c[0]; d[j + 1] = c[1]; d[j + 2] = c[2]; d[j + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
      root.style.setProperty('--load', (0.25 + 0.75 * s).toFixed(3));
    }
    function finish() { done = true; draw(1); root.classList.add('loaded'); }
    function run() {
      var t0 = null, dur = 1700;
      function step(t) {
        if (t0 === null) t0 = t;
        var k = Math.min(1, (t - t0) / dur), s = 1 - Math.pow(1 - k, 3);
        draw(s);
        if (k < 1) raf = requestAnimationFrame(step); else finish();
      }
      raf = requestAnimationFrame(step);
    }
    function onMove(e) {
      if (!done) return;
      var r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      var k = W / r.width, dx = (x - r.width / 2) * k, dy = (y - r.height / 2) * k;
      if (dx * dx + dy * dy < a * a) { probe.hidden = true; return; }
      probe.textContent = 'σ = ' + vonMises(dx, dy, a).toFixed(2) + ' σ∞';
      probe.style.left = x + 'px'; probe.style.top = y + 'px'; probe.hidden = false;
    }
    function onLeave() { probe.hidden = true; }
    function onResize() { clearTimeout(resizeT); resizeT = setTimeout(function () { if (build() && done) draw(1); }, 120); }

    build();
    if (reduce) finish(); else { draw(0); setTimeout(run, 250); }
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerdown', onMove);
    canvas.addEventListener('pointerleave', onLeave);
    window.addEventListener('resize', onResize);
    return function () { cancelAnimationFrame(raf); clearTimeout(resizeT); window.removeEventListener('resize', onResize); };
  }

  /* ======================================================================
     פרויקטים מוצעים: חיפוש וסינון
     ====================================================================== */
  var F = null;
  function emptyFilters() { return { q: '', topic: {}, type: {}, nature: {}, sup: '', team: '', open: false, industry: false, sort: 'rel' }; }
  function readFilters(params) {
    F = emptyFilters();
    F.q = params.get('q') || '';
    ['topic', 'type', 'nature'].forEach(function (k) { (params.get(k) || '').split(',').filter(Boolean).forEach(function (v) { F[k][v] = true; }); });
    F.sup = SUP[params.get('sup')] ? params.get('sup') : '';
    F.team = /^[123]$/.test(params.get('team') || '') ? params.get('team') : '';
    F.open = params.get('open') === '1';
    F.industry = params.get('industry') === '1';
    F.sort = params.get('sort') || 'rel';
  }
  function filterQuery() {
    var p = new URLSearchParams();
    if (F.q.trim()) p.set('q', F.q.trim());
    ['topic', 'type', 'nature'].forEach(function (k) { var v = Object.keys(F[k]); if (v.length) p.set(k, v.join(',')); });
    if (F.sup) p.set('sup', F.sup);
    if (F.team) p.set('team', F.team);
    if (F.open) p.set('open', '1');
    if (F.industry) p.set('industry', '1');
    if (F.sort !== 'rel') p.set('sort', F.sort);
    var s = p.toString();
    return s ? '?' + s : '';
  }
  function has(o) { return Object.keys(o).length > 0; }
  function matches(p, skip) {
    if (skip !== 'topic' && has(F.topic) && !F.topic[p.topic]) return false;
    if (skip !== 'type' && has(F.type) && !F.type[p.type]) return false;
    if (skip !== 'nature' && has(F.nature) && !p.nature.some(function (n) { return F.nature[n]; })) return false;
    if (skip !== 'sup' && F.sup && p.supervisor !== F.sup && p.coSupervisor !== F.sup) return false;
    if (skip !== 'team' && F.team && !(p.team.min <= +F.team && +F.team <= p.team.max)) return false;
    if (skip !== 'open' && F.open && !isOpen(p)) return false;
    if (skip !== 'industry' && F.industry && !p.industry) return false;
    var toks = tokens(F.q);
    if (toks.length) { var h = projectHay(p); if (!toks.every(function (t) { return h.indexOf(t) > -1; })) return false; }
    return true;
  }
  function score(p) {
    var toks = tokens(F.q), s = 0; projectHay(p);
    toks.forEach(function (t) { s += p._title.indexOf(t) > -1 ? 3 : p._keys.indexOf(t) > -1 ? 2 : 1; });
    return s;
  }

  function viewProjects(params) {
    document.title = 'פרויקטים מוצעים | פרויקטי גמר';
    readFilters(params);
    var wide = !window.matchMedia || window.matchMedia('(min-width: 60.01rem)').matches;
    function checks(facet, map) {
      return Object.keys(map).map(function (k) {
        return '<label class="opt"><input type="checkbox" data-facet="' + facet + '" value="' + esc(k) + '"' + (F[facet][k] ? ' checked' : '') + '><span>' + esc(map[k]) + '</span><span class="c" data-count="' + facet + ':' + esc(k) + '"></span></label>';
      }).join('');
    }
    var supKeys = Object.keys(SUP).filter(function (k) { return PROJECTS.some(function (p) { return p.supervisor === k || p.coSupervisor === k; }); })
      .sort(function (a, b) { return SUP[a].name.localeCompare(SUP[b].name, 'he'); });

    main.innerHTML =
      '<div class="wrap">' +
      '<header class="page-head"><h1 class="display h-page">פרויקטים מוצעים לשנת ' + esc(SITE.year) + '</h1>' +
      '<p class="lead">מחפשים במילים חופשיות, או מסננים לפי נושא, מנחה, סוג הפרויקט ואופי העבודה. לחיצה על פרויקט פותחת את התיאור המלא ואת טופס המועמדות.</p></header>' +
      '<div class="search">' + SEARCH_ICON + '<input id="q" type="search" autocomplete="off" aria-label="חיפוש בפרויקטים" placeholder="למשל: פורמולה, מנהרת רוח, תפסן, גרינבלט" value="' + esc(F.q) + '"></div>' +
      '<div class="browse">' +
        '<details class="filters" id="filters"' + (wide ? ' open' : '') + '><summary><span>סינון</span><span class="n" id="fcount" hidden></span></summary>' +
          '<fieldset class="fgroup"><legend>נושא כללי</legend>' + checks('topic', SITE.topics) + '</fieldset>' +
          '<div class="fgroup"><label class="flabel" for="fsup">מנחה</label><select id="fsup"><option value="">כל המנחים</option>' +
            supKeys.map(function (k) { return '<option value="' + k + '"' + (F.sup === k ? ' selected' : '') + ' data-name="' + esc(supName(k)) + '">' + esc(supName(k)) + '</option>'; }).join('') + '</select></div>' +
          '<fieldset class="fgroup"><legend>סוג הפרויקט</legend>' + checks('type', SITE.types) + '</fieldset>' +
          '<fieldset class="fgroup"><legend>אופי העבודה</legend>' + checks('nature', SITE.natures) + '</fieldset>' +
          '<div class="fgroup"><label class="flabel" for="fteam">גודל הצוות</label><select id="fteam">' +
            [['', 'כל גודל'], ['1', 'מתאים לעבודה ביחיד'], ['2', 'מתאים לזוג'], ['3', 'מתאים לשלישייה']].map(function (o) { return '<option value="' + o[0] + '"' + (F.team === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></div>' +
          '<div class="fgroup"><label class="opt"><input type="checkbox" id="fopen"' + (F.open ? ' checked' : '') + '><span>רק פרויקטים עם מקום פנוי</span><span class="c" data-count="open"></span></label>' +
            '<label class="opt"><input type="checkbox" id="find"' + (F.industry ? ' checked' : '') + '><span>בשיתוף התעשייה</span><span class="c" data-count="industry"></span></label></div>' +
          '<button type="button" class="linkbtn clear" id="fclear" hidden>ניקוי כל הסינון</button>' +
        '</details>' +
        '<section aria-label="תוצאות">' +
          '<div class="results-bar"><strong id="count" role="status" aria-live="polite"></strong>' +
            '<label>מיון <select id="sort">' + [['rel', 'המתאימים ביותר'], ['new', 'חדשים קודם'], ['sup', 'לפי מנחה'], ['title', 'לפי כותרת'], ['id', 'לפי מספר פרויקט']].map(function (o) { return '<option value="' + o[0] + '"' + (F.sort === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label></div>' +
          '<div class="chips" id="chips" aria-label="סינון פעיל"></div>' +
          '<ul id="list"></ul><div id="none"></div>' +
        '</section>' +
      '</div></div>';

    function update(syncUrl) {
      var re = hlRegex(F.q);
      var list = PROJECTS.filter(function (p) { return matches(p); });
      var cmp = {
        rel: function (a, b) { return (tokens(F.q).length ? score(b) - score(a) : 0) || (isOpen(b) - isOpen(a)) || (a.posted < b.posted ? 1 : -1); },
        'new': function (a, b) { return a.posted < b.posted ? 1 : a.posted > b.posted ? -1 : 0; },
        sup: function (a, b) { return SUP[a.supervisor].name.localeCompare(SUP[b.supervisor].name, 'he') || a.title.localeCompare(b.title, 'he'); },
        title: function (a, b) { return a.title.localeCompare(b.title, 'he'); },
        id: function (a, b) { return String(a.id).localeCompare(String(b.id), 'en', { numeric: true }); }
      };
      list.sort(cmp[F.sort] || cmp.rel);
      $('#list').innerHTML = list.map(function (p) { return projectRow(p, re); }).join('');
      $('#count').textContent = list.length ? countText(list.length, 'פרויקט אחד', 'פרויקטים') + (list.length < PROJECTS.length ? ' מתוך ' + PROJECTS.length : '') : 'לא נמצאו פרויקטים';
      $('#none').innerHTML = list.length ? '' : '<div class="empty"><h2>אין פרויקט שמתאים לכל התנאים</h2><p>נסו להסיר אחד מהתנאים, או לחפש מילה כללית יותר. אפשר גם לפנות ישירות לחבר סגל ולהציע נושא משלכם.</p><button type="button" class="btn" data-clear>ניקוי כל הסינון</button></div>';

      /* כמה פרויקטים יתקבלו מכל אפשרות, בהינתן שאר התנאים */
      ['topic', 'type', 'nature'].forEach(function (facet) {
        var base = PROJECTS.filter(function (p) { return matches(p, facet); });
        $$('[data-count^="' + facet + ':"]').forEach(function (el) {
          var v = el.getAttribute('data-count').split(':')[1];
          var n = base.filter(function (p) { return facet === 'nature' ? p.nature.indexOf(v) > -1 : p[facet] === v; }).length;
          el.textContent = n; el.parentNode.classList.toggle('zero', n === 0);
        });
      });
      var supBase = PROJECTS.filter(function (p) { return matches(p, 'sup'); });
      $$('#fsup option[data-name]').forEach(function (o) {
        var n = supBase.filter(function (p) { return p.supervisor === o.value || p.coSupervisor === o.value; }).length;
        o.textContent = o.getAttribute('data-name') + ' (' + n + ')';
      });
      $('[data-count="open"]').textContent = PROJECTS.filter(function (p) { return matches(p, 'open') && isOpen(p); }).length;
      $('[data-count="industry"]').textContent = PROJECTS.filter(function (p) { return matches(p, 'industry') && p.industry; }).length;

      /* תוויות של הסינון הפעיל */
      var chips = [];
      ['topic', 'type', 'nature'].forEach(function (facet) {
        var map = facet === 'topic' ? SITE.topics : facet === 'type' ? SITE.types : SITE.natures;
        Object.keys(F[facet]).forEach(function (k) { chips.push([facet + ':' + k, map[k]]); });
      });
      if (F.sup) chips.push(['sup', supName(F.sup)]);
      if (F.team) chips.push(['team', ['', 'עבודה ביחיד', 'זוג', 'שלישייה'][+F.team]]);
      if (F.open) chips.push(['open', 'מקום פנוי']);
      if (F.industry) chips.push(['industry', 'בשיתוף התעשייה']);
      $('#chips').innerHTML = chips.map(function (c) { return '<button type="button" class="chip" data-chip="' + esc(c[0]) + '" aria-label="הסרת הסינון: ' + esc(c[1]) + '">' + esc(c[1]) + '</button>'; }).join('');
      var fc = $('#fcount'); fc.hidden = !chips.length; fc.textContent = chips.length;
      $('#fclear').hidden = !chips.length && !F.q;

      lastList = '#/projects' + filterQuery();
      if (syncUrl) { try { history.replaceState(null, '', lastList); } catch (e) { /* תצוגה מקדימה */ } }
    }
    function syncControls() {
      $('#q').value = F.q; $('#fsup').value = F.sup; $('#fteam').value = F.team; $('#fopen').checked = F.open; $('#find').checked = F.industry;
      $$('[data-facet]').forEach(function (i) { i.checked = !!F[i.getAttribute('data-facet')][i.value]; });
    }
    function clearAll() { var s = F.sort; F = emptyFilters(); F.sort = s; syncControls(); update(true); }

    var qT;
    $('#q').addEventListener('input', function (e) { F.q = e.target.value; clearTimeout(qT); qT = setTimeout(function () { update(true); }, 110); });
    main.addEventListener('change', onChange);
    main.addEventListener('click', onClick);
    function onChange(e) {
      var t = e.target, facet = t.getAttribute && t.getAttribute('data-facet');
      if (facet) { if (t.checked) F[facet][t.value] = true; else delete F[facet][t.value]; }
      else if (t.id === 'fsup') F.sup = t.value;
      else if (t.id === 'fteam') F.team = t.value;
      else if (t.id === 'fopen') F.open = t.checked;
      else if (t.id === 'find') F.industry = t.checked;
      else if (t.id === 'sort') F.sort = t.value;
      else return;
      update(true);
    }
    function onClick(e) {
      var chip = e.target.closest && e.target.closest('[data-chip]');
      if (chip) {
        var k = chip.getAttribute('data-chip').split(':');
        if (k.length === 2) delete F[k[0]][k[1]];
        else if (k[0] === 'sup' || k[0] === 'team') F[k[0]] = '';
        else F[k[0]] = false;
        syncControls(); update(true); return;
      }
      if (e.target.id === 'fclear' || (e.target.hasAttribute && e.target.hasAttribute('data-clear'))) clearAll();
    }
    update(false);
    cleanup = function () { main.removeEventListener('change', onChange); main.removeEventListener('click', onClick); clearTimeout(qT); };
  }

  /* ======================================================================
     עמוד פרויקט
     ====================================================================== */
  function viewProject(id) {
    var p = PROJECTS.filter(function (x) { return x.id === id; })[0];
    if (!p) return viewNotFound();
    document.title = p.title + ' | פרויקטי גמר';
    var s = SUP[p.supervisor], co = p.coSupervisor && SUP[p.coSupervisor];
    var open = isOpen(p), left = p.slots - p.taken;
    var apps = store.get('apps', {});
    var others = PROJECTS.filter(function (x) { return x.id !== p.id && (x.supervisor === p.supervisor || x.coSupervisor === p.supervisor); });
    var mailQ = 'mailto:' + supMail(s) + '?subject=' + encodeURIComponent(subjectPrefix() + 'שאלה על פרויקט גמר ' + p.id + ': ' + p.title);

    function supPanel(key, sv, primary) {
      return '<section class="panel"><h2>' + (primary ? (co ? 'מנחה ראשי/ת' : 'מנחה') : 'מנחה נוסף/ת') + '</h2>' +
        '<p class="sup-name">' + esc(fullName(sv)) + '</p>' + (sv.lab ? '<p class="sup-lab">' + esc(sv.lab) + '</p>' : '') +
        (primary && p.mentors ? '<p class="sup-lab">מנחים נוספים: ' + esc(p.mentors) + '</p>' : '') +
        (primary && sv.interests ? '<p class="sup-int"><span class="muted">תחומי מחקר: </span>' + esc(sv.interests) + '</p>' : '') +
        '<div class="sup-contact">' + (sv.email ? '<span class="mail"><a href="mailto:' + esc(sv.email) + '" dir="ltr">' + esc(sv.email) + '</a><button type="button" class="linkbtn small" data-copy="' + esc(sv.email) + '">העתקה</button></span>'
          : '<span class="muted">כתובת הדוא״ל של המנחה עוד לא עודכנה באתר.</span>') +
        (sv.room ? '<span class="muted">' + esc(sv.room) + '</span>' : '') +
        (sv.page ? '<a href="' + esc(sv.page) + '" rel="noopener" target="_blank">העמוד באתר הפקולטה</a>' : '') + '</div>' +
        (primary ? '<div class="btn-row" style="margin-top:1rem"><a class="btn ghost block" href="' + esc(mailQ) + '">' + 'כתיבה למנחה' + '</a></div>' : '') +
        (primary && others.length ? '<div class="sup-more"><span class="muted">הצעות נוספות של ' + esc(sv.name) + '</span><ul>' + others.map(function (o) { return '<li><a href="#/projects/' + encodeURIComponent(o.id) + '">' + esc(o.title) + '</a></li>'; }).join('') + '</ul></div>' : '') +
        '</section>';
    }

    main.innerHTML =
      '<div class="wrap">' +
      '<a class="crumb" href="' + esc(lastList) + '">חזרה לרשימת הפרויקטים</a>' +
      '<header class="pd-head"><div class="pd-meta"><span class="code" dir="ltr">' + esc(p.id) + '</span><span class="tag">' + esc(SITE.topics[p.topic]) + '</span><span class="tag line">פרויקט ' + esc(SITE.types[p.type]) + '</span>' + (p.industry ? '<span class="tag line">בשיתוף התעשייה</span>' : '') + '</div>' +
      '<h1 class="display">' + esc(p.title) + '</h1><p class="lead">' + esc(p.summary) + '</p></header>' +
      '<div class="pd">' +
        '<article class="pd-main">' +
          (p.image ? '<figure class="pd-img"><img src="' + esc(p.image) + '" alt="תמונה להמחשת הפרויקט" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentNode.remove()"></figure>' : '') +
          '<h2>על הפרויקט</h2>' + p.description.map(function (d) { return '<p>' + esc(d) + '</p>'; }).join('') +
          (p.tasks && p.tasks.length ? '<h2>מה עושים בפועל</h2><ul class="ticks">' + p.tasks.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>' : '') +
          (p.prereq && p.prereq.length ? '<h2>מה צריך לדעת מראש</h2><ul class="ticks">' + p.prereq.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>' : '') +
          '<h2>מילות מפתח</h2><div class="kw">' + (p.keywords || []).map(function (k) { return '<a class="tag" href="#/projects?q=' + encodeURIComponent(k) + '">' + esc(k) + '</a>'; }).join('') + '</div>' +
        '</article>' +
        '<aside class="pd-side">' +
          '<section class="panel apply"><h2>מועמדות</h2>' +
            '<dl class="facts"><dt>סוג</dt><dd>' + esc(SITE.types[p.type]) + '</dd><dt>צוות</dt><dd>' + esc(teamText(p.team)) + '</dd>' +
            '<dt>אופי העבודה</dt><dd>' + esc(p.nature.map(function (n) { return SITE.natures[n]; }).join(', ')) + '</dd>' +
            '<dt>מקומות</dt><dd>' + (open ? (p.slots === 1 ? 'מקום לצוות אחד' : 'נותרו ' + left + ' מתוך ' + p.slots + ' צוותים') : 'הפרויקט מלא') + '</dd>' +
            (p.students ? '<dt>מבצעים</dt><dd>' + esc(p.students) + '</dd>' : '') +
            (dayInfo().talks[p.id] ? '<dt>יום ההצגה</dt><dd><a href="#/day?p=' + encodeURIComponent(p.id) + '">' + esc(dayInfo().talks[p.id].room) + ', ' + dayInfo().talks[p.id].time + (dayInfo().posters[p.id] ? ', פוסטר ' + dayInfo().posters[p.id] : '') + '</a></dd>' : '') + '</dl>' +
            (apps[p.id] ? '<p style="margin-bottom:.9rem">' + statusHTML(p) + '</p>' : '') +
            (open ? '<button type="button" class="btn block" id="applyBtn">' + (apps[p.id] ? 'הגשת מועמדות נוספת' : 'הגשת מועמדות') + '</button><p class="note">' + 'המועמדות נשלחת ישירות אל ' + esc(fullName(s)) + '.' + (s.email ? '' : ' כתובת הדוא״ל של המנחה עוד לא עודכנה באתר, ויש להוסיף אותה למייל.') + '</p>'
                  : '<p class="note" style="margin-top:0">כל המקומות בפרויקט שובצו. אפשר לכתוב למנחה ולשאול על נושאים דומים.</p>') +
          '</section>' +
          supPanel(p.supervisor, s, true) + (co ? supPanel(p.coSupervisor, co, false) : '') +
        '</aside>' +
      '</div></div>';

    var ab = $('#applyBtn'); if (ab) ab.addEventListener('click', function () { openApply(p); });
    function onCopy(e) { var c = e.target.getAttribute && e.target.getAttribute('data-copy'); if (c) copyText(c, 'הכתובת הועתקה'); }
    main.addEventListener('click', onCopy);
    cleanup = function () { main.removeEventListener('click', onCopy); };
  }

  /* ======================================================================
     טופס המועמדות
     ====================================================================== */
  function fieldHTML(o) {
    var req = o.required ? ' required aria-required="true"' : '';
    var ctl = o.type === 'textarea'
      ? '<textarea id="' + o.id + '" name="' + o.id + '"' + req + (o.max ? ' maxlength="' + o.max + '"' : '') + '></textarea>'
      : o.type === 'select'
        ? '<select id="' + o.id + '" name="' + o.id + '"' + req + '>' + o.options + '</select>'
        : '<input id="' + o.id + '" name="' + o.id + '" type="' + (o.type || 'text') + '"' + req + (o.attrs ? ' ' + o.attrs : '') + '>';
    return '<div class="field"><label for="' + o.id + '">' + esc(o.label) + (o.required ? '' : ' <span class="muted" style="font-weight:400">(לא חובה)</span>') + '</label>' + ctl +
      (o.hint ? '<span class="hintline">' + esc(o.hint) + '</span>' : '') + '</div>';
  }
  function validate(form, messages) {
    var first = null;
    $$('.field', form).forEach(function (f) { f.classList.remove('bad'); var e = $('.err', f); if (e) e.remove(); });
    $$('input,select,textarea', form).forEach(function (el) {
      var msg = '';
      if (el.required && !el.value.trim()) msg = messages[el.name] || 'שדה חובה';
      else if (el.type === 'email' && el.value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(el.value)) msg = 'כתובת הדוא״ל לא תקינה. הפורמט: name@campus.technion.ac.il';
      else if (el.type === 'url' && el.value && !/^https?:\/\/\S+$/.test(el.value)) msg = 'קישור צריך להתחיל ב־https://';
      if (msg) {
        var f = el.closest('.field'); f.classList.add('bad');
        var s = document.createElement('span'); s.className = 'err'; s.textContent = msg; f.appendChild(s);
        if (!first) first = el;
      }
    });
    if (first) first.focus();
    return !first;
  }
  function formData(form) { var o = {}; $$('input,select,textarea', form).forEach(function (el) { if (el.type !== 'file') o[el.name] = el.value.trim(); }); return o; }
  function mailto(to, cc, subject, body) {
    return 'mailto:' + to + '?' + (cc ? 'cc=' + encodeURIComponent(cc) + '&' : '') + 'subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
  }
  function openMail(url) {
    try { var a = document.createElement('a'); a.href = url; a.style.display = 'none'; document.body.appendChild(a); a.click(); a.remove(); } catch (e) { /* נשאר עם אפשרות ההעתקה */ }
  }
  function postForm(url, data) {
    var fd = new FormData();
    Object.keys(data).forEach(function (k) { fd.append(k, data[k]); });
    return fetch(url, { method: 'POST', body: fd, headers: { Accept: 'application/json' } }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); });
  }
  function showDialog(html) {
    dlg.innerHTML = '<div class="dlg">' + html + '</div>';
    if (!dlg.open) { if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', ''); }
  }
  function closeDialog() { if (dlg.open) { if (dlg.close) dlg.close(); else dlg.removeAttribute('open'); } }
  dlg.addEventListener('click', function (e) {
    if (e.target === dlg || (e.target.closest && e.target.closest('[data-close]'))) closeDialog();
    var c = e.target.getAttribute && e.target.getAttribute('data-copytext');
    if (c) copyText(dlg._text || '', 'הנוסח הועתק');
  });
  function dlgHead(title, sub) {
    return '<div class="dlg-head"><div><h2 id="dialogTitle">' + esc(title) + '</h2>' + (sub ? '<p>' + sub + '</p>' : '') + '</div><button type="button" class="x" data-close aria-label="סגירה">×</button></div>';
  }
  /* מסך אחרי פתיחת טיוטת מייל: מה נשאר לעשות, ואפשרות להעתיק את הנוסח */
  function mailSent(o) {
    dlg._text = 'אל: ' + (o.to || o.toName) + (o.cc ? '\nהעתק: ' + o.cc : '') + '\nנושא: ' + o.subject + '\n\n' + o.body;
    showDialog(dlgHead(o.title, '') +
      '<div class="done"><p>נפתחה טיוטת מייל אל ' + esc(o.toName) + '. ' + esc(o.what) + ' רק אחרי שלוחצים ״שליחה״ בתוכנת הדואר.</p>' +
      (o.to ? '' : '<p><strong>כתובת הדוא״ל של המנחה עוד לא עודכנה באתר.</strong> הוסיפו אותה בשדה הנמען לפני השליחה.</p>') +
      '<p class="small muted">לא נפתח מייל? העתיקו את הנוסח ושלחו אותו אל ' + (o.to ? ltr(o.to) : esc(o.toName)) + (o.cc ? ', עם העתק אל ' + ltr(o.cc) : '') + '.</p>' +
      '<pre dir="rtl">' + esc(o.body) + '</pre>' +
      '<div class="btn-row"><button type="button" class="btn" id="confirmSent">שלחתי את המייל</button><button type="button" class="btn ghost" data-copytext="1">העתקת הנוסח</button></div></div>');
    $('#confirmSent').addEventListener('click', function () { o.onConfirm(); closeDialog(); });
  }

  function openApply(p) {
    var s = SUP[p.supervisor], viaEndpoint = SITE.submissions.mode === 'endpoint' && SITE.submissions.applicationEndpoint;
    /* מספר הסטודנטים בטופס נקבע לפי גודל הצוות של הפרויקט: שדות לסטודנט אחד בפרויקט ליחיד,
       ולשניים בפרויקט לזוג. בפרויקט שמתאים גם ליחיד וגם לזוג, הסטודנט השני הוא רשות. */
    var min = Math.max(1, p.team.min), max = Math.max(min, p.team.max), pair = max > 1;
    function studentHTML(i) {
      var n = i + 1, req = i < min, x = 's' + n + '_';
      return '<fieldset class="applicant" data-applicant="' + n + '"' + (req ? '' : ' data-optional="1"') + '>' +
        (pair ? '<legend>' + (n === 1 ? 'סטודנט/ית ראשון/ה' : 'סטודנט/ית שני/ה') + (req ? '' : ' <span class="muted" style="font-weight:400">(לא חובה)</span>') + '</legend>' : '') +
        '<div class="two">' + fieldHTML({ id: x + 'name', label: 'שם מלא', required: req, attrs: n === 1 ? 'autocomplete="name"' : 'autocomplete="off"' }) +
          fieldHTML({ id: x + 'email', label: 'דוא״ל', type: 'email', required: req, attrs: (n === 1 ? 'autocomplete="email"' : 'autocomplete="off"') + ' dir="ltr" placeholder="name@campus.technion.ac.il"' }) + '</div>' +
        '<div class="two">' + fieldHTML({ id: x + 'gpa', label: 'ממוצע מצטבר', required: req, attrs: 'inputmode="decimal" dir="ltr" autocomplete="off" placeholder="85.4"' }) +
          fieldHTML({ id: x + 'link', label: 'לינקדאין או קורות חיים', hint: 'קישור, מתחיל ב־https://', type: 'url', attrs: 'dir="ltr" autocomplete="off" placeholder="https://"' }) + '</div>' +
        '</fieldset>';
    }
    var blocks = ''; for (var i = 0; i < max; i++) blocks += studentHTML(i);
    showDialog(dlgHead('מועמדות לפרויקט', esc(p.title) + '<br>בהנחיית ' + esc(fullName(s))) +
      '<form class="form" novalidate>' +
      '<p class="apply-team">' + (max === 1 ? 'הפרויקט מיועד לסטודנט/ית יחיד/ה.' : min === max ? 'הפרויקט מיועד לזוג. מגישים מועמדות יחד, עם הפרטים של שני הסטודנטים.' : 'הפרויקט מתאים ליחיד או לזוג. מי שמגיש כזוג ממלא גם את פרטי הסטודנט השני.') + '</p>' +
      blocks +
      fieldHTML({ id: 'semester', label: pair ? 'סמסטר לימודים (של הצוות)' : 'סמסטר לימודים', type: 'select', required: true, options: '<option value="">בחירה</option>' + [5, 6, 7, 8].map(function (n) { return '<option>' + n + '</option>'; }).join('') + '<option>9 ומעלה</option>' }) +
      fieldHTML({ id: 'why', label: 'למה הפרויקט הזה, ומה אתם מביאים אליו', type: 'textarea', required: true, max: 1200, hint: 'כמה משפטים: מה מעניין אתכם בנושא, ואיזה ניסיון רלוונטי יש לכם.' }) +
      fieldHTML({ id: 'background', label: 'קורסים ופרויקטים רלוונטיים' }) +
      '<div class="btn-row"><button type="submit" class="btn">' + (viaEndpoint ? 'שליחת המועמדות' : 'פתיחת מייל למנחה') + '</button><button type="button" class="btn ghost" data-close>ביטול</button></div>' +
      '</form>');
    var form = $('form', dlg);
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      /* סטודנט שני שהוא רשות: אם התחילו למלא אותו, כל פרטי החובה שלו נדרשים */
      $$('[data-optional]', form).forEach(function (box) {
        var x = 's' + box.getAttribute('data-applicant') + '_';
        var used = ['name', 'email', 'gpa', 'link'].some(function (k) { return form.elements[x + k].value.trim(); });
        ['name', 'email', 'gpa'].forEach(function (k) { form.elements[x + k].required = used; });
      });
      var msgs = { semester: 'בחרו סמסטר', why: 'כתבו כמה משפטים על ההתאמה שלכם לפרויקט' }, n;
      for (n = 1; n <= max; n++) {
        msgs['s' + n + '_name'] = n === 2 && min > 1 ? 'לפרויקט לזוג מגישים שני סטודנטים. חסר שם הסטודנט השני' : 'חסר שם מלא';
        msgs['s' + n + '_email'] = 'חסרה כתובת דוא״ל';
        msgs['s' + n + '_gpa'] = 'חסר ממוצע מצטבר';
      }
      var ok = validate(form, msgs), d = formData(form), firstBad = null;
      /* ממוצע: מספר בין 0 ל-100 */
      for (n = 1; n <= max; n++) {
        var el = form.elements['s' + n + '_gpa'], v = el.value.trim().replace(',', '.');
        if (v && !(/^\d{1,3}(\.\d{1,2})?$/.test(v) && +v <= 100)) {
          var box = el.closest('.field');
          if (!$('.err', box)) { box.classList.add('bad'); var sp = document.createElement('span'); sp.className = 'err'; sp.textContent = 'ממוצע הוא מספר בין 0 ל־100, למשל 85.4'; box.appendChild(sp); }
          if (!firstBad) firstBad = el;
        }
      }
      if (!ok) return;
      if (firstBad) { firstBad.focus(); return; }
      var students = [];
      for (n = 1; n <= max; n++) {
        var x = 's' + n + '_';
        if (d[x + 'name']) students.push({ name: d[x + 'name'], email: d[x + 'email'], gpa: d[x + 'gpa'].replace(',', '.'), link: d[x + 'link'] });
      }
      if (students.length < min) return;
      function record() { var a = store.get('apps', {}); a[p.id] = todayISO(); store.set('apps', a); toast('המועמדות נרשמה במכשיר הזה'); route(true); }
      var names = students.map(function (st) { return st.name; }).join(' ו');
      var subject = subjectPrefix() + 'מועמדות לפרויקט גמר ' + p.id + ': ' + p.title;
      var body = 'שלום ' + fullName(s) + ',\n\n' +
        (SITE.demo ? '(הודעת הדגמה מאתר פרויקטי הגמר החדש. אין צורך להשיב.)\n\n' : '') +
        (students.length > 1 ? 'נשמח להגיש מועמדות כזוג' : 'אשמח להגיש מועמדות') + ' לפרויקט הגמר "' + p.title + '" (' + p.id + ').\n\n' +
        students.map(function (st, i) {
          return (students.length > 1 ? 'סטודנט/ית ' + (i + 1) + '\n' : '') +
            'שם: ' + st.name + '\nדוא"ל: ' + st.email + '\nממוצע מצטבר: ' + st.gpa + (st.link ? '\nלינקדאין / קורות חיים: ' + st.link : '');
        }).join('\n\n') +
        '\n\nסמסטר: ' + d.semester +
        '\n\nלמה הפרויקט הזה:\n' + d.why + (d.background ? '\n\nרקע רלוונטי: ' + d.background : '') +
        '\n\nתודה,\n' + names;
      if (viaEndpoint) {
        var btn = $('button[type=submit]', form); btn.disabled = true; btn.textContent = 'שולח…';
        d.project_id = p.id; d.project_title = p.title; d.supervisor = s.name; d.supervisor_email = s.email; d._subject = subject;
        postForm(SITE.submissions.applicationEndpoint, d).then(function () { closeDialog(); record(); toast('המועמדות נשלחה אל ' + fullName(s)); },
          function () { btn.disabled = false; btn.textContent = 'שליחת המועמדות'; toast('השליחה נכשלה. בדקו את החיבור ונסו שוב.'); });
        return;
      }
      /* העתק לסטודנט השני, כדי ששני חברי הצוות יראו את המועמדות שנשלחה בשמם */
      var cc = [SITE.submissions.ccOffice ? SITE.office.email : ''].concat(students.slice(1).map(function (st) { return st.email; })).filter(Boolean).join(',');
      openMail(mailto(supMail(s), cc, subject, body));
      mailSent({ title: 'נשאר רק לשלוח', toName: fullName(s), to: supMail(s), cc: cc, subject: subject, body: body, what: 'המועמדות נשלחת', onConfirm: record });
    });
  }

  /* ======================================================================
     פרויקטים שהסתיימו
     ====================================================================== */
  function viewArchive() {
    document.title = 'פרויקטים שהסתיימו | פרויקטי גמר';
    var A = { q: '', topic: '', sup: '' };
    var topics = Object.keys(SITE.topics).filter(function (k) { return ARCHIVE.some(function (p) { return p.topic === k; }); });
    var sups = Object.keys(SUP).filter(function (k) { return ARCHIVE.some(function (p) { return p.supervisor === k; }); })
      .sort(function (a, b) { return SUP[a].name.localeCompare(SUP[b].name, 'he'); });
    main.innerHTML =
      '<div class="wrap">' +
      '<header class="page-head"><h1 class="display h-page">פרויקטים שהסתיימו, ' + esc(SITE.prevYear) + '</h1>' +
      '<p class="lead">הפרויקטים שהוצגו ביום הצגת הפרויקטים של השנה שעברה. לחיצה על פרויקט פותחת את התקציר, את הצוות ואת הקבצים.</p>' + (SITE.demo ? '<p class="note">הפרויקטים בעמוד הזה הם דוגמאות מומצאות, עד שיועלו פרויקטים אמיתיים.</p>' : '') + '</header>' +
      '<div class="abar"><div class="search">' + SEARCH_ICON + '<input id="aq" type="search" autocomplete="off" aria-label="חיפוש בפרויקטים שהסתיימו" placeholder="חיפוש לפי נושא, סטודנט או מנחה"></div>' +
        '<select id="atopic" aria-label="נושא כללי"><option value="">כל הנושאים</option>' + topics.map(function (k) { return '<option value="' + k + '">' + esc(SITE.topics[k]) + '</option>'; }).join('') + '</select>' +
        '<select id="asup" aria-label="חבר/ת סגל"><option value="">כל המנחים</option>' + sups.map(function (k) { return '<option value="' + k + '">' + esc(supName(k)) + '</option>'; }).join('') + '</select></div>' +
      '<p class="small muted" id="acount" role="status" aria-live="polite" style="margin-bottom:.75rem"></p>' +
      '<div id="alist"></div></div>';

    function draw() {
      var toks = tokens(A.q), re = hlRegex(A.q);
      var list = ARCHIVE.filter(function (p) {
        if (A.topic && p.topic !== A.topic) return false;
        if (A.sup && p.supervisor !== A.sup) return false;
        if (!toks.length) return true;
        var h = p._hay || (p._hay = hay([p.id, p.title, p.abstract, p.result, p.award, SITE.topics[p.topic], (SUP[p.supervisor] || {}).name].concat(p.students)));
        return toks.every(function (t) { return h.indexOf(t) > -1; });
      });
      $('#acount').textContent = list.length ? countText(list.length, 'פרויקט אחד', 'פרויקטים') + (list.length < ARCHIVE.length ? ' מתוך ' + ARCHIVE.length : '') : '';
      $('#alist').innerHTML = list.length ? list.map(function (p) {
        var s = SUP[p.supervisor] || {};
        var links = [['poster', 'פוסטר'], ['report', 'דוח מסכם'], ['video', 'סרטון']].filter(function (l) { return p[l[0]]; })
          .map(function (l) { return '<a class="btn ghost" href="' + esc(p[l[0]]) + '" target="_blank" rel="noopener">' + l[1] + '</a>'; }).join('');
        return '<details class="arow"><summary>' +
          '<span class="prow-code" dir="ltr">' + esc(p.id) + '</span>' +
          '<span>' + (p.award ? '<span class="award">' + esc(p.award) + '</span><br>' : '') + '<strong class="prow-title">' + hl(p.title, re) + '</strong><span class="res">' + hl(p.result, re) + '</span></span>' +
          '<span class="prow-sup"><b>' + hl(p.students.join(', '), re) + '</b><span>בהנחיית ' + hl(supName(p.supervisor), re) + '</span></span>' +
          '<span class="plus" aria-hidden="true"></span></summary>' +
          '<div class="arow-body"><div><p>' + hl(p.abstract, re) + '</p>' +
            '<div class="arow-links">' + (links || '<span class="small muted">הקבצים עוד לא הועלו. לקבלת הדוח: <a href="mailto:' + esc(s.email) + '" dir="ltr">' + esc(s.email) + '</a></span>') + '</div></div>' +
            '<dl class="who"><dt>נושא</dt><dd>' + esc(SITE.topics[p.topic]) + '</dd><dt>סוג</dt><dd>פרויקט ' + esc(SITE.types[p.type]) + '</dd>' + (s.lab ? '<dt>מעבדה</dt><dd>' + esc(s.lab) + '</dd>' : '') + '</dl></div>' +
          '</details>';
      }).join('') : '<div class="empty"><h2>לא נמצאו פרויקטים</h2><p>נסו מילת חיפוש אחרת, או בחרו ״כל הנושאים״ ו״כל המנחים״.</p></div>';
    }
    var t;
    $('#aq').addEventListener('input', function (e) { A.q = e.target.value; clearTimeout(t); t = setTimeout(draw, 110); });
    $('#atopic').addEventListener('change', function (e) { A.topic = e.target.value; draw(); });
    $('#asup').addEventListener('change', function (e) { A.sup = e.target.value; draw(); });
    draw();
    cleanup = function () { clearTimeout(t); };
  }

  /* ======================================================================
     יום הצגת הפרויקטים
     ====================================================================== */
  function addMin(hhmm, m) { var a = hhmm.split(':'), t = +a[0] * 60 + +a[1] + m; return ('0' + Math.floor(t / 60)).slice(-2) + ':' + ('0' + t % 60).slice(-2); }
  function dayInfo() {
    if (dayInfo.c) return dayInfo.c;
    var D = window.DAY, talks = {}, posters = {};
    if (D) {
      D.sessions.forEach(function (s) { s.talks.forEach(function (id, i) { talks[id] = { room: s.room, time: addMin(s.start, i * D.talkMinutes), title: s.title }; }); });
      D.posters.around.concat(D.posters.center).forEach(function (id, i) { posters[id] = i + 1; });
    }
    return (dayInfo.c = { talks: talks, posters: posters });
  }

  /* מפה סכמטית של הרחבה: לוחות פוסטרים מסביב ובמרכז */
  function plazaSVG(D, byId, info) {
    var around = D.posters.around, center = D.posters.center, P = around.length;
    var X0 = 70, X1 = 930, Y0 = 96, Y1 = 566, cx = 500, cy = 331, GAP = 110;
    var nSide = Math.round(P * 362 / 2124), nTop = Math.ceil((P - 2 * nSide) / 2), nBot = P - 2 * nSide - nTop, pos = [];
    function row(n, y, fromX, toX, side) {
      var len = Math.abs(toX - fromX) - GAP, step = len / n, dir = toX > fromX ? 1 : -1;
      for (var i = 0; i < n; i++) { var d = (i + 0.5) * step; pos.push({ x: fromX + dir * (d > len / 2 ? d + GAP : d), y: y, w: Math.min(20, step - 4), h: 14, side: side }); }
    }
    function col(n, x, fromY, toY, side) { var step = (toY - fromY) / n; for (var i = 0; i < n; i++) pos.push({ x: x, y: fromY + (i + 0.5) * step, w: 16, h: Math.min(18, Math.abs(step) - 4), side: side }); }
    row(nTop, Y0 + 20, X1 - 34, X0 + 34, 'top'); col(nSide, X0 + 21, Y0 + 50, Y1 - 50, 'left');
    row(nBot, Y1 - 20, X0 + 34, X1 - 34, 'bottom'); col(nSide, X1 - 21, Y1 - 50, Y0 + 50, 'right');

    function board(id, n, q, alt) {
      var p = byId[id]; if (!p) return '';
      return '<g class="pb' + (alt ? ' alt' : '') + '" tabindex="0" role="button" data-id="' + esc(id) + '" aria-label="פוסטר ' + n + ': ' + esc(p.title) + '">' +
        '<rect x="' + (q.x - q.w / 2).toFixed(1) + '" y="' + (q.y - q.h / 2).toFixed(1) + '" width="' + q.w.toFixed(1) + '" height="' + q.h.toFixed(1) + '" rx="2"/>' +
        '<text x="' + q.x.toFixed(1) + '" y="' + (q.y + 0.5).toFixed(1) + '">' + n + '</text></g>';
    }
    var boards = '', labels = '', zone = 0, run = null;
    function closeRun() {
      if (!run || run.n < 3) return;
      var x = run.sx / run.n, y = run.sy / run.n, t = esc(SITE.topics[run.topic] || '');
      if (run.side === 'top') labels += '<text class="lbl z" x="' + x.toFixed(0) + '" y="' + (Y0 + 52) + '">' + t + '</text>';
      else if (run.side === 'bottom') labels += '<text class="lbl z" x="' + x.toFixed(0) + '" y="' + (Y1 - 44) + '">' + t + '</text>';
      else { var lx = run.side === 'left' ? X0 + 50 : X1 - 50, rot = -90; labels += '<text class="lbl z" x="' + lx + '" y="' + y.toFixed(0) + '" transform="rotate(' + rot + ' ' + lx + ' ' + y.toFixed(0) + ')">' + t + '</text>'; }
    }
    around.forEach(function (id, i) {
      var p = byId[id], q = pos[i]; if (!p || !q) return;
      if (i && byId[around[i - 1]] && byId[around[i - 1]].topic !== p.topic) zone++;
      if (!run || run.topic !== p.topic || run.side !== q.side) { closeRun(); run = { topic: p.topic, side: q.side, n: 0, sx: 0, sy: 0 }; }
      run.n++; run.sx += q.x; run.sy += q.y;
      boards += board(id, i + 1, q, zone % 2 === 1);
    });
    closeRun();
    center.forEach(function (id, k) {
      var a = -Math.PI / 2 + k * 2 * Math.PI / center.length;
      boards += board(id, P + k + 1, { x: cx + 104 * Math.cos(a), y: cy + 84 * Math.sin(a), w: 20, h: 15 }, true);
    });
    var tables = ''; [[772, 304], [806, 298], [836, 316], [776, 340], [810, 334], [838, 352]].forEach(function (t) { tables += '<circle class="tbl" cx="' + t[0] + '" cy="' + t[1] + '" r="10"/>'; });
    return '<svg class="plaza" viewBox="0 0 1000 632" role="group" aria-label="מפה סכמטית של הפוסטרים ברחבת הפקולטה">' +
      '<rect class="bld" x="70" y="18" width="860" height="48" rx="6"/><text class="lbl b" x="500" y="43">בניין הפקולטה: אודיטוריום וכיתות</text>' +
      '<path class="arr" d="M500 72l9 14h-18z"/>' +
      '<rect class="pave" x="' + X0 + '" y="' + Y0 + '" width="' + (X1 - X0) + '" height="' + (Y1 - Y0) + '" rx="12"/>' +
      '<ellipse class="lawn" cx="' + cx + '" cy="' + cy + '" rx="74" ry="56"/>' +
      '<g class="car"><rect x="452" y="313" width="7" height="26" rx="1"/><path d="M459 320l58 3 34 2v2l-34 2-58 3z"/><rect x="549" y="311" width="6" height="30" rx="1"/>' +
        '<rect x="466" y="308" width="14" height="7" rx="2"/><rect x="466" y="337" width="14" height="7" rx="2"/><rect x="524" y="309" width="13" height="6" rx="2"/><rect x="524" y="337" width="13" height="6" rx="2"/></g>' +
      '<text class="lbl b" x="' + cx + '" y="' + (cy + 34) + '">' + esc(D.posters.centerLabel || '') + '</text>' +
      '<rect class="stage" x="150" y="292" width="62" height="78" rx="4"/><text class="lbl b" x="181" y="331">במה</text><text class="lbl" x="181" y="388">הכרזת הזוכים</text>' +
      tables + '<text class="lbl" x="805" y="384">ארוחת צהריים</text>' +
      '<rect class="stage" x="455" y="476" width="90" height="22" rx="4"/><text class="lbl b" x="500" y="487">רישום</text>' +
      '<path class="arr" d="M500 574l9 14h-18z"/><text class="lbl" x="500" y="606">כניסה מהשדרה</text>' +
      labels + boards + '</svg>';
  }

  function viewDay(params) {
    var D = window.DAY;
    if (!D) return viewNotFound();
    document.title = 'יום הצגת הפרויקטים | פרויקטי גמר';
    var info = dayInfo(), byId = {}, rooms = [], q = params.get('p') || '';
    PROJECTS.forEach(function (p) { byId[p.id] = p; });
    D.sessions.forEach(function (s) { if (rooms.indexOf(s.room) < 0) rooms.push(s.room); });
    var scheduled = {}; D.sessions.forEach(function (s) { s.talks.forEach(function (id) { scheduled[id] = 1; }); });
    var missing = PROJECTS.filter(function (p) { return !scheduled[p.id]; });
    var all = D.posters.around.concat(D.posters.center);

    function sessHTML(s) {
      var rows = '';
      for (var i = 0; i < s.slots; i++) {
        var id = s.talks[i], p = byId[id], t = addMin(s.start, i * D.talkMinutes);
        rows += p ? '<li data-id="' + esc(id) + '"><time>' + t + '</time><a href="#/projects/' + encodeURIComponent(id) + '"><strong>' + esc(p.title) + '</strong><small>' + esc(supName(p.supervisor)) + '</small></a><span class="pno">פוסטר ' + (info.posters[id] || '') + '</span></li>'
          : '<li class="free"><time>' + t + '</time><span>משבצת פנויה</span><span></span></li>';
      }
      return '<article class="sess" data-room="' + esc(s.room) + '"><header><h3>' + esc(s.title) + '</h3><span class="meta"><span class="room">' + esc(s.room) + '</span>, ' + s.start + '–' + addMin(s.start, s.slots * D.talkMinutes) + '</span></header><ol>' + rows + '</ol></article>';
    }

    main.innerHTML =
      '<div class="wrap day" id="day">' +
      '<header class="page-head"><h1 class="display h-page">יום הצגת הפרויקטים</h1>' +
      '<p class="lead">' + esc(dfDay.format(parseDate(D.date))) + ', ' + esc(D.place) + '. בבוקר כל צוות מציג רבע שעה בכיתה. אחרי הצהריים כל הפוסטרים מוצגים ברחבה ומתחרים בתחרות הפוסטרים.</p></header>' +
      '<div class="search">' + SEARCH_ICON + '<input id="dq" type="search" autocomplete="off" aria-label="חיפוש פרויקט ביום ההצגה" placeholder="איפה ומתי מציגים? חפשו פרויקט, מנחה או מספר" value="' + esc(q) + '"></div>' +
      '<div id="dfound" role="status" aria-live="polite"></div>' +

      '<section class="sec"><div class="sec-head"><h2 class="display h-sec">סדר היום</h2></div><ol class="agenda">' +
        D.agenda.map(function (a) {
          return '<li' + (a.key ? ' class="key"' : '') + '><time>' + esc(a.time) + '</time><span class="what"><strong>' + esc(a.title) + '</strong>' + (a.who ? '<span>' + esc(a.who) + '</span>' : '') + '</span>' +
            '<span class="where">' + (a.go ? '<button type="button" class="linkbtn" data-go="' + a.go + '">' + (a.go === 'sessions' ? 'לשיבוץ בכיתות' : 'למפת הפוסטרים') + '</button>' : esc(a.where || '')) + '</span></li>';
        }).join('') + '</ol></section>' +

      '<section class="sec" id="sec-sessions"><div class="sec-head"><h2 class="display h-sec">ההצגות בכיתות</h2>' +
        '<label class="small muted">כיתה <select id="droom"><option value="">כל הכיתות</option>' + rooms.map(function (r) { return '<option>' + esc(r) + '</option>'; }).join('') + '</select></label></div>' +
        '<p class="muted" style="margin:-.75rem 0 1.25rem;max-width:62ch">' + rooms.length + ' כיתות במקביל, ' + D.talkMinutes + ' דקות לכל פרויקט. בכל שורה כיתה אחת: מימין המושב של 10:00, משמאל המושב של 11:45.</p>' +
        '<div class="sess-grid">' + D.sessions.map(sessHTML).join('') + '</div>' +
        (missing.length ? '<p class="note">עוד לא שובצו: ' + missing.map(function (p) { return esc(p.title); }).join(', ') + '.</p>' : '') + '</section>' +

      '<section class="sec" id="sec-posters"><div class="sec-head"><h2 class="display h-sec">הפוסטרים ברחבת הפקולטה</h2></div>' +
        '<p class="muted" style="margin:-.75rem 0 1.25rem;max-width:62ch">' + all.length + ' לוחות, מסודרים לפי נושא. בחרו לוח במפה כדי לראות איזה פרויקט מוצג בו. המפה סכמטית ואינה בקנה מידה.</p>' +
        '<div class="plaza-wrap">' + plazaSVG(D, byId, info) + '</div>' +
        '<div class="plaza-info" id="pinfo" role="status" aria-live="polite"><span class="muted">בחרו לוח במפה, או חפשו פרויקט בראש העמוד.</span></div>' +
        '<details class="plist"><summary>רשימת כל הפוסטרים לפי מספר</summary><ol>' + all.map(function (id) { var p = byId[id]; return p ? '<li data-id="' + esc(id) + '"><a href="#/projects/' + encodeURIComponent(id) + '">' + esc(p.title) + '</a></li>' : '<li>לוח פנוי</li>'; }).join('') + '</ol></details>' +
      '</section></div>';

    var root = $('#day');
    function selectBoard(id) {
      var p = byId[id], t = info.talks[id]; if (!p) return;
      $$('.pb.sel', root).forEach(function (el) { el.classList.remove('sel'); });
      var el = $('.pb[data-id="' + id + '"]', root); if (el) el.classList.add('sel');
      $('#pinfo').innerHTML = '<span class="pno-big">פוסטר ' + info.posters[id] + '</span>' +
        '<span class="pinfo-main"><a href="#/projects/' + encodeURIComponent(id) + '"><strong>' + esc(p.title) + '</strong></a><small>' + esc(supName(p.supervisor)) + ', ' + esc(SITE.topics[p.topic]) + '</small></span>' +
        (t ? '<span class="pinfo-talk"><small>ההצגה בכיתה</small><strong>' + esc(t.room) + ', ' + t.time + '</strong></span>' : '');
    }
    function search() {
      var toks = tokens(q);
      var hits = toks.length ? PROJECTS.filter(function (p) {
        var h = projectHay(p) + ' | ' + norm('פוסטר ' + (info.posters[p.id] || '') + ' ' + ((info.talks[p.id] || {}).room || ''));
        return toks.every(function (t) { return h.indexOf(t) > -1; });
      }) : [];
      var ids = {}; hits.forEach(function (p) { ids[p.id] = 1; });
      root.classList.toggle('searching', toks.length > 0);
      $$('[data-id]', root).forEach(function (el) { el.classList.toggle('hit', !!ids[el.getAttribute('data-id')]); });
      $('#dfound').innerHTML = !toks.length ? '' : !hits.length ? '<p class="found-none">לא נמצא פרויקט מתאים. נסו מילה אחרת, או את שם המנחה.</p>' :
        '<ul class="found">' + hits.slice(0, 6).map(function (p) {
          var t = info.talks[p.id];
          return '<li><a href="#/projects/' + encodeURIComponent(p.id) + '"><strong>' + esc(p.title) + '</strong><small>' + esc(supName(p.supervisor)) + '</small></a>' +
            '<span>' + (t ? esc(t.room) + ', ' + t.time : 'לא שובץ') + '</span><button type="button" class="linkbtn" data-show="' + esc(p.id) + '">פוסטר ' + (info.posters[p.id] || '') + '</button></li>';
        }).join('') + '</ul>' + (hits.length > 6 ? '<p class="small muted">ועוד ' + (hits.length - 6) + ' פרויקטים מסומנים בשיבוץ ובמפה.</p>' : '');
      if (hits.length === 1) selectBoard(hits[0].id);
    }
    var qT;
    $('#dq').addEventListener('input', function (e) { q = e.target.value; clearTimeout(qT); qT = setTimeout(search, 110); });
    $('#droom').addEventListener('change', function (e) { $$('.sess', root).forEach(function (s) { s.hidden = !!e.target.value && s.getAttribute('data-room') !== e.target.value; }); });
    function pick(e) { var b = e.target.closest && e.target.closest('.pb'); if (b) selectBoard(b.getAttribute('data-id')); return b; }
    function onClick(e) {
      var go = e.target.getAttribute && e.target.getAttribute('data-go'), show = e.target.getAttribute && e.target.getAttribute('data-show');
      if (go) { $('#sec-' + go).scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
      if (show) { selectBoard(show); $('#sec-posters').scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
      pick(e);
    }
    function onKey(e) { if ((e.key === 'Enter' || e.key === ' ') && pick(e)) e.preventDefault(); }
    root.addEventListener('click', onClick); root.addEventListener('mouseover', pick); root.addEventListener('focusin', pick); root.addEventListener('keydown', onKey);
    if (q) search();
    cleanup = function () { clearTimeout(qT); };
  }

  /* ======================================================================
     הצהרת נגישות
     ====================================================================== */
  function viewAccessibility() {
    document.title = 'הצהרת נגישות | פרויקטי גמר';
    var a = SITE.accessibility || {}, o = SITE.office;
    var who = a.contactName || o.name, mail = a.contactEmail || o.email, phone = a.contactPhone || o.phone;
    main.innerHTML =
      '<div class="wrap prose"><header class="page-head"><h1 class="display h-page">הצהרת נגישות</h1></header>' +
      '<p>' + esc(SITE.faculty) + ' ב' + esc(SITE.institution) + ' רואה חשיבות במתן שירות שוויוני לכל המשתמשים, ופועלת כדי שאתר פרויקטי הגמר ואתר המנחים יהיו נגישים גם לאנשים עם מוגבלות.</p>' +
      '<h2>מה נעשה באתר</h2>' +
      '<p>האתר נבנה במטרה לעמוד בדרישות התקן הישראלי ת״י 5568 ובהנחיות WCAG 2.0 ברמה AA. בין השאר:</p>' +
      '<ul class="ticks">' +
        '<li>אפשר להפעיל את כל האתר מהמקלדת, וסימון המיקוד נראה בבירור.</li>' +
        '<li>בראש כל עמוד יש קישור דילוג לתוכן הראשי.</li>' +
        '<li>העמודים בנויים עם כותרות, רשימות ותוויות לשדות הטפסים, כך שקורא מסך יכול לנווט בהם.</li>' +
        '<li>הודעות שגיאה בטפסים ומספר התוצאות ברשימת הפרויקטים מוקראים לקורא המסך.</li>' +
        '<li>הטקסט נשאר קריא בהגדלה של עד 200%, והאתר מותאם לטלפון.</li>' +
        '<li>האתר מכבד את הגדרת המערכת להפחתת תנועה.</li>' +
      '</ul>' +
      '<h2>מה עדיין לא נגיש</h2>' +
      '<p>האתר לא עבר בדיקת נגישות חיצונית. תמונות שמנחים מצרפים להצעות פרויקט מוצגות בלי תיאור מילולי מפורט, והמידע שבהן מופיע גם בטקסט של הפרויקט. ייתכן שיימצאו באתר רכיבים נוספים שאינם נגישים במלואם.</p>' +
      '<h2>נתקלתם בבעיה?</h2>' +
      '<p>אם משהו באתר לא נגיש לכם, נשמח לדעת ולתקן. פנו אל ' + esc(who) + ': <a href="mailto:' + esc(mail) + '?subject=' + encodeURIComponent('נגישות אתר פרויקטי הגמר') + '" dir="ltr">' + esc(mail) + '</a>' + (phone ? ', <bdi dir="ltr">' + esc(phone) + '</bdi>' : '') + '. כדאי לציין באיזה עמוד נתקלתם בבעיה ובאיזה דפדפן או טכנולוגיה מסייעת השתמשתם.</p>' +
      (a.updated ? '<p class="muted small">ההצהרה עודכנה ב־' + esc(dfLong.format(parseDate(a.updated))) + '.</p>' : '') +
      '</div>';
  }

  function viewNotFound() {
    document.title = 'העמוד לא נמצא | פרויקטי גמר';
    main.innerHTML = '<div class="wrap"><div class="empty" style="padding-top:4rem"><h1 class="display h-page" style="margin-bottom:1rem">העמוד לא נמצא</h1><p>ייתכן שהפרויקט הוסר מהרשימה או שהקישור שגוי.</p><a class="btn" href="#/projects">לרשימת הפרויקטים</a></div></div>';
  }

  /* ======================================================================
     ניתוב
     ====================================================================== */
  var first = true;
  function route(keepScroll) {
    if (cleanup) { cleanup(); cleanup = null; }
    var raw = location.hash.replace(/^#\/?/, ''), cut = raw.indexOf('?');
    var path = (cut > -1 ? raw.slice(0, cut) : raw).split('/').filter(Boolean).map(function (s) { try { return decodeURIComponent(s); } catch (e) { return s; } });
    var params = new URLSearchParams(cut > -1 ? raw.slice(cut + 1) : '');
    var a = path[0] || '';
    $$('[data-nav]').forEach(function (n) { if (n.getAttribute('data-nav') === a) n.setAttribute('aria-current', 'page'); else n.removeAttribute('aria-current'); });
    if (!a) viewHome();
    else if (a === 'projects' && path[1]) viewProject(path[1]);
    else if (a === 'projects') viewProjects(params);
    else if (a === 'archive') viewArchive();
    else if (a === 'day') viewDay(params);
    else if (a === 'accessibility') viewAccessibility();
    else viewNotFound();
    if (!first && keepScroll !== true) { window.scrollTo(0, 0); main.focus({ preventScroll: true }); }
    first = false;
  }

  /* פרטים קבועים מתוך ההגדרות */
  $('#demoBar').hidden = !SITE.demo;
  $('#brandSub').textContent = SITE.faculty + ', ' + SITE.institution;
  $('#footName').textContent = SITE.faculty + ', ' + SITE.institution;
  $('#footOffice').innerHTML = esc(SITE.office.name) + ': <a href="mailto:' + esc(SITE.office.email) + '" dir="ltr">' + esc(SITE.office.email) + '</a>, <bdi dir="ltr">' + esc(SITE.office.phone) + '</bdi>';

  /* ======================================================================
     טעינת הפרויקטים מ-Google Sheets
     הגיליון מוגדר ב-SITE.projectsSheet. כל שורה היא פרויקט, והשורה הראשונה
     היא שמות העמודות. אם הגיליון לא זמין, האתר מציג את data/projects.js.
     ====================================================================== */
  function parseCSV(text) {
    var rows = [], row = [], cell = '', quoted = false, c;
    text = String(text).replace(/^﻿/, '');
    for (var i = 0; i < text.length; i++) {
      c = text[i];
      if (quoted) {
        if (c !== '"') cell += c;
        else if (text[i + 1] === '"') { cell += '"'; i++; }
        else quoted = false;
      } else if (c === '"') quoted = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); cell = ''; rows.push(row); row = [];
      } else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }
  function cellLines(v) { return String(v || '').split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean); }
  function cellList(v) { return String(v || '').split(/[,;\n]/).map(function (s) { return s.trim(); }).filter(Boolean); }
  function cellInt(v, d) { var n = parseInt(String(v || '').trim(), 10); return isNaN(n) || n < 0 ? d : n; }
  function cellDate(v) {
    function iso(y, m, d) { return y + '-' + ('0' + m).slice(-2) + '-' + ('0' + d).slice(-2); }
    v = String(v || '').trim();
    var m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(v); if (m) return iso(m[1], m[2], m[3]);
    m = /^(\d{1,2})[\/.](\d{1,2})[\/.](\d{4})$/.exec(v); if (m) return iso(m[3], m[2], m[1]);
    return '';
  }
  function isYes(v) { return /^(true|yes|y|1|v|x|כן)$/i.test(v); }
  /* תמונה לפרויקט: רק כתובת https. קישור שיתוף של Google Drive מומר לכתובת שאפשר להציג */
  function imageURL(v) {
    v = String(v || '').trim();
    if (!/^https:\/\/[^\s"'<>]+$/i.test(v)) return '';
    var m = /drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:export=\w+&)?id=)([\w-]{20,})/.exec(v);
    return m ? 'https://drive.google.com/thumbnail?id=' + m[1] + '&sz=w1200' : v;
  }
  function rowsToProjects(rows) {
    if (!rows.length) return null;
    var col = {}, out = [], seen = {};
    rows[0].forEach(function (h, i) { col[String(h).trim().toLowerCase()] = i; });
    if (col.id == null || col.title == null) return null;
    rows.slice(1).forEach(function (r) {
      function get(k) { var i = col[k]; return i == null || r[i] == null ? '' : String(r[i]).trim(); }
      var id = get('id'), title = get('title');
      if (!id || !title || seen[id]) return;
      /* עמודת approved: רק שורה שהאחראי האקדמי סימן מוצגת באתר */
      if (col.approved != null && !isYes(get('approved'))) return;
      seen[id] = 1;
      var min = cellInt(get('team_min'), 1) || 1, max = Math.max(min, cellInt(get('team_max'), min));
      var slots = cellInt(get('slots'), 1);
      var p = {
        id: id, title: title, summary: get('summary'), description: cellLines(get('description')),
        topic: get('topic'), type: get('type'),
        nature: cellList(get('nature')).filter(function (n) { return SITE.natures[n]; }),
        supervisor: get('supervisor') || 'מנחה ייקבע',
        team: { min: min, max: max }, slots: slots, taken: Math.min(cellInt(get('taken'), 0), slots),
        keywords: cellList(get('keywords')), posted: cellDate(get('posted')), source: get('source')
      };
      if (get('cosupervisor')) p.coSupervisor = get('cosupervisor');
      if (get('mentors')) p.mentors = get('mentors');
      if (get('tasks')) p.tasks = cellLines(get('tasks'));
      if (get('prereq')) p.prereq = cellLines(get('prereq'));
      if (isYes(get('industry'))) p.industry = true;
      if (get('students')) p.students = get('students');
      var img = imageURL(get('image')); if (img) p.image = img;
      /* ערך שלא מופיע בהגדרות מוצג כמו שהוא: מנחה חדש לפי שמו, נושא או סוג חדש לפי הטקסט */
      [p.supervisor, p.coSupervisor].forEach(function (k) { if (k && !SUP[k]) SUP[k] = { name: k }; });
      /* הדוא״ל שהמנחה מסר בהזנת הפרויקט משלים כתובת שחסרה ברשימת המנחים */
      var mail = get('contact_email');
      if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail) && !SUP[p.supervisor].email) SUP[p.supervisor].email = mail;
      if (p.topic && !SITE.topics[p.topic]) SITE.topics[p.topic] = p.topic;
      if (p.type && !SITE.types[p.type]) SITE.types[p.type] = p.type;
      out.push(p);
    });
    return out;
  }
  /* מקור הנתונים: כתובת השרת (SITE.api) אם הוגדרה, אחרת הגיליון הציבורי (SITE.projectsSheet) */
  function feedURL() {
    if (SITE.api) return SITE.api;
    var c = SITE.projectsSheet;
    if (!c || !c.id) return '';
    return 'https://docs.google.com/spreadsheets/d/' + encodeURIComponent(c.id) + '/gviz/tq?tqx=out:csv&headers=1&sheet=' + encodeURIComponent(c.tab || 'projects');
  }
  /* המנחים ולוח המועדים מהגיליון (לשוניות supervisors ו-schedule) מחליפים את מה שבקבצי data.
     לשונית חסרה או ריקה: נשארים עם הקבצים. */
  function tableObjects(rows) {
    if (!rows || rows.length < 2) return [];
    var head = rows[0].map(function (h) { return String(h).trim().toLowerCase(); });
    return rows.slice(1).map(function (r) {
      var o = {}; head.forEach(function (h, i) { if (h) o[h] = String(r[i] == null ? '' : r[i]).trim(); }); return o;
    });
  }
  var SUP_FILE = null;   // העתק של רשימת המנחים שבקובץ, לפני שהגיליון החליף אותה
  function applyMeta(o) {
    /* רשימת המנחים שבגיליון היא המקור היחיד: מי שלא מופיע בה לא מופיע באתר.
       data/supervisors.js משמש רק כשהשרת לא זמין, ולמנחים של פרויקטי הארכיון. */
    var list = tableObjects(o.supervisors).filter(function (s) { return s.key && s.name; });
    if (list.length) {
      if (!SUP_FILE) { SUP_FILE = {}; Object.keys(SUP).forEach(function (k) { SUP_FILE[k] = SUP[k]; }); }
      Object.keys(SUP).forEach(function (k) { delete SUP[k]; });
      list.forEach(function (s) {
        SUP[s.key] = { name: s.name, title: s.title || '', email: s.email || '', lab: s.lab || '', room: s.room || '', interests: s.interests || '', page: s.page || '' };
      });
      (ARCHIVE || []).forEach(function (p) { var k = p.supervisor; if (k && !SUP[k]) SUP[k] = SUP_FILE[k] || { name: k }; });
    }
    var sched = tableObjects(o.schedule).map(function (m) {
      return { id: m.id, date: cellDate(m.date), title: m.title, note: m.note || '' };
    }).filter(function (m) { return m.id && m.date && m.title; })
      .sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    if (sched.length) SITE.schedule = sched;
  }
  /* השרת מחזיר JSON עם rows, הגיליון הציבורי מחזיר CSV. שניהם: שורת כותרות ואחריה שורה לכל פרויקט */
  function parseFeed(text) {
    if (/^\s*\{/.test(text)) {
      var o = JSON.parse(text);
      if (!o.ok || !o.rows) throw new Error(o.error || 'תשובה לא תקינה מהשרת');
      applyMeta(o);
      return rowsToProjects(o.rows);
    }
    return /^\s*</.test(text) ? null : rowsToProjects(parseCSV(text));
  }
  function fetchFeed(url) {
    var ctl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, 12000);
    return fetch(url, { cache: 'no-store', signal: ctl ? ctl.signal : undefined }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.text();
    }).then(function (text) {
      clearTimeout(timer);
      var list = parseFeed(text);
      if (!list) throw new Error('הגיליון לא זמין או שחסרות בו העמודות id ו-title');
      return { text: text, list: list };
    });
  }

  function start() {
    window.addEventListener('hashchange', function () { route(); });
    route();
  }
  (function boot() {
    var url = feedURL();
    if (!url) return start();
    /* מציגים מיד את העותק האחרון שנשמר בדפדפן, ומרעננים מהגיליון ברקע */
    var cached = store.get('sheet', null), shown = false;
    if (cached && cached.text) {
      try { var list = parseFeed(cached.text); if (list) { PROJECTS = list; shown = true; start(); } } catch (e) { /* עותק פגום */ }
    }
    if (!shown) main.innerHTML = '<div class="wrap"><p class="muted" style="padding-block:4rem">טוען את רשימת הפרויקטים…</p></div>';
    fetchFeed(url).then(function (res) {
      var changed = !shown || cached.text !== res.text;
      store.set('sheet', { text: res.text });
      if (!changed) return;
      PROJECTS = res.list;
      if (!shown) return start();
      /* לא מרעננים את המסך באמצע הקלדה או טופס פתוח; הנתונים החדשים יוצגו במעבר העמוד הבא */
      var el = document.activeElement, typing = el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);
      if (!dlg.open && !typing) route(true);
    }).catch(function (err) {
      if (window.console) console.warn('הפרויקטים לא נטענו מהגיליון, מוצג העותק שבאתר:', err);
      if (!shown) start();
    });
  })();
})();
