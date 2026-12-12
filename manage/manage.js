/* ניהול פרויקטי גמר: אתר המנחים
   שתי לשוניות: הזנת פרויקט חדש, ושיבוץ סטודנטים לפרויקט.
   שתיהן שולחות לשרת (SITE.api, הקוד ב-backend/Code.gs), והוא שכותב לגיליון. */
(function () {
  'use strict';

  var SITE = window.SITE, SUP = window.SUPERVISORS || {};
  var main = document.getElementById('main');
  var MAX_STUDENTS = 2;

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fullName(s) { return (s.title ? s.title + ' ' : '') + s.name; }
  var toastTimer;
  function toast(msg) {
    var t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove('show'); }, 3200);
  }
  function copyText(text, okMsg) {
    function fallback() {
      var ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); toast(okMsg); } catch (e) { toast('ההעתקה נכשלה. סמנו את הטקסט והעתיקו ידנית.'); }
      ta.remove();
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { toast(okMsg); }, fallback);
    else fallback();
  }

  /* ---------------- טפסים ---------------- */
  function field(o) {
    var req = o.required ? ' required aria-required="true"' : '';
    var ctl = o.type === 'textarea'
      ? '<textarea id="' + o.id + '" name="' + o.name + '"' + req + (o.max ? ' maxlength="' + o.max + '"' : '') + (o.rows ? ' style="min-height:' + o.rows * 1.6 + 'rem"' : '') + '></textarea>'
      : o.type === 'select'
        ? '<select id="' + o.id + '" name="' + o.name + '"' + req + '>' + o.options + '</select>'
        : '<input id="' + o.id + '" name="' + o.name + '" type="' + (o.type || 'text') + '"' + req + (o.max ? ' maxlength="' + o.max + '"' : '') + (o.attrs ? ' ' + o.attrs : '') + '>';
    return '<div class="field"' + (o.hidden ? ' hidden' : '') + '><label for="' + o.id + '">' + esc(o.label) +
      (o.required || o.noOptional ? '' : ' <span class="muted" style="font-weight:400">(לא חובה)</span>') + '</label>' + ctl +
      (o.hint ? '<span class="hintline">' + esc(o.hint) + '</span>' : '') + '</div>';
  }
  function f(name, label, o) { o = o || {}; o.name = name; o.id = o.id || 'f_' + name; o.label = label; return field(o); }
  function options(map, placeholder) {
    return (placeholder ? '<option value="">' + esc(placeholder) + '</option>' : '') +
      Object.keys(map).map(function (k) { return '<option value="' + esc(k) + '">' + esc(map[k]) + '</option>'; }).join('');
  }
  function numOptions(from, to, selected) {
    var s = ''; for (var i = from; i <= to; i++) s += '<option' + (i === selected ? ' selected' : '') + '>' + i + '</option>';
    return s;
  }
  function clearErrors(form) {
    $$('.field', form).forEach(function (x) { x.classList.remove('bad'); var e = $('.err', x); if (e) e.remove(); });
    var fe = $('.formerr', form); if (fe) fe.textContent = '';
  }
  function markBad(el, msg) {
    var box = el.closest('.field'); if (!box) return;
    box.classList.add('bad');
    var s = document.createElement('span'); s.className = 'err'; s.textContent = msg; box.appendChild(s);
  }
  /* בדיקת שדות חובה, דוא״ל ותבניות. מחזיר true כשהכול תקין */
  function validate(form) {
    var first = null;
    clearErrors(form);
    $$('input,select,textarea', form).forEach(function (el) {
      if (el.closest('[hidden]') || el.closest('.hp')) return;
      var v = el.value.trim(), msg = '';
      if (el.required && !v) msg = 'שדה חובה';
      else if (el.type === 'email' && v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) msg = 'כתובת הדוא״ל לא תקינה';
      else if (el.pattern && v && !new RegExp('^(?:' + el.pattern + ')$').test(v)) msg = el.title || 'הערך לא תקין';
      if (msg) { markBad(el, msg); if (!first) first = el; }
    });
    if (first) first.focus();
    return !first;
  }
  function post(data) {
    return fetch(SITE.api, {
      method: 'POST',
      /* text/plain כדי שהדפדפן לא ישלח בקשת preflight, שהשרת של Google לא עונה עליה */
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(data)
    }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (o) {
      if (!o.ok) { var e = new Error(o.error || 'השרת דחה את הבקשה.'); e.fromServer = true; throw e; }
      return o;
    });
  }
  function submitter(form, label, busy, build, done) {
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!validate(form)) return;
      var data = build(); if (!data) return;
      var btn = $('button[type=submit]', form); btn.disabled = true; btn.textContent = busy;
      post(data).then(done, function (err) {
        btn.disabled = false; btn.textContent = label;
        $('.formerr', form).textContent = err.fromServer ? err.message : 'השליחה נכשלה. בדקו את החיבור לרשת ונסו שוב.';
      });
    });
  }
  function notice() {
    return SITE.api ? '' : '<p class="notice">האתר עוד לא מחובר לגיליון, ולכן אי אפשר לשלוח טפסים. יש להגדיר את api בקובץ data/site.js.</p>';
  }
  /* זמני: לחצן שממלא את הטופס בנתוני דוגמה. מוצג רק כש-SITE.demo פעיל */
  function demoBtn() {
    return SITE.demo ? '<p class="demo-fill"><button type="button" class="btn ghost" id="demoFill">מילוי דוגמה</button><span class="small muted">לחצן זמני לבדיקות. ממלא את כל השדות בנתוני דוגמה.</span></p>' : '';
  }
  function submitRow(label) {
    return '<p class="formerr" role="alert"></p>' +
      '<div class="btn-row"><button type="submit" class="btn"' + (SITE.api ? '' : ' disabled') + '>' + label + '</button></div>';
  }

  /* ======================================================================
     לשונית 1: הזנת פרויקט חדש
     ====================================================================== */
  function viewNew() {
    document.title = 'הזנת פרויקט חדש | ניהול פרויקטי גמר';
    var supKeys = Object.keys(SUP).sort(function (a, b) { return SUP[a].name.localeCompare(SUP[b].name, 'he'); });
    var supOptions = supKeys.map(function (k) { return '<option value="' + esc(k) + '">' + esc(fullName(SUP[k])) + '</option>'; }).join('');
    var natureKeys = Object.keys(SITE.natures);

    main.innerHTML =
      '<div class="wrap mwrap">' +
      '<header class="page-head"><h1 class="display h-page">הזנת פרויקט חדש</h1>' +
      '<p class="lead">ממלאים את פרטי ההצעה ושולחים. ההצעה תופיע באתר הפרויקטים אחרי שהאחראי האקדמי יאשר אותה. בסיום תקבלו מספר פרויקט וקוד אישי, שיידרשו כשתשבצו סטודנטים.</p></header>' +
      notice() + demoBtn() +
      '<form class="form panel" id="newForm" novalidate>' +
        '<p class="small muted">כל השדות חובה, חוץ מאלה שבחלק האחרון.</p>' +
        '<h2>המנחה</h2>' +
        '<div class="two">' +
          f('supervisor', 'מנחה', { type: 'select', required: true, options: '<option value="">בחירת מנחה</option>' + supOptions + '<option value="__other">אחר (לא ברשימה)</option>' }) +
          f('contact_email', 'דוא״ל של המנחה', { type: 'email', required: true, max: 200, attrs: 'dir="ltr" autocomplete="email" placeholder="name@technion.ac.il"', hint: 'לכתובת הזאת הסטודנטים שולחים מועמדות.' }) +
        '</div>' +
        f('supervisor_name', 'שם המנחה ותואר', { required: true, hidden: true, max: 120, hint: 'למשל: ד״ר ישראלה ישראלי' }) +

        '<h2>הפרויקט</h2>' +
        f('title', 'כותרת', { required: true, max: 200 }) +
        f('summary', 'תקציר', { required: true, max: 400, hint: 'משפט אחד שמופיע ברשימת הפרויקטים.' }) +
        f('description', 'תיאור הפרויקט', { type: 'textarea', required: true, max: 6000, hint: 'מה הבעיה ומה יעשו הסטודנטים. שורה חדשה פותחת פסקה חדשה.' }) +

        '<h2>סיווג וצוות</h2>' +
        '<div class="two">' +
          f('topic', 'נושא', { type: 'select', required: true, options: options(SITE.topics, 'בחירת נושא') }) +
          f('type', 'סוג הפרויקט', { type: 'select', required: true, options: options(SITE.types, 'בחירת סוג') }) +
        '</div>' +
        '<div class="field" id="natureField"><span class="lbl">אופי העבודה</span><div class="checks">' +
          natureKeys.map(function (k) { return '<label class="opt"><input type="checkbox" name="nature" value="' + esc(k) + '"><span>' + esc(SITE.natures[k]) + '</span></label>'; }).join('') +
        '</div><span class="hintline">אפשר לבחור יותר מאחד.</span></div>' +
        '<div class="two">' +
          f('team_min', 'מינימום סטודנטים בצוות', { type: 'select', required: true, options: numOptions(1, 2, 2) }) +
          f('team_max', 'מקסימום סטודנטים בצוות', { type: 'select', required: true, options: numOptions(1, 2, 2) }) +
        '</div>' +
        '<label class="opt"><input type="checkbox" name="taken_now" id="takenNow"><span>הפרויקט כבר תפוס: הסטודנטים שיבצעו אותו כבר נבחרו</span></label>' +
        '<div class="stack" id="takenBox" hidden>' +
          '<p class="small muted">הפרויקט יופיע באתר כתפוס, עם שמות הסטודנטים. תעודת הזהות, הדוא״ל והטלפון נשמרים בגיליון בלבד.</p>' +
          '<div class="stack" id="newStudents"></div>' +
          '<div><button type="button" class="btn ghost" id="newAddStudent">הוספת סטודנט</button></div>' +
        '</div>' +

        '<h2>פרטים נוספים (לא חובה)</h2>' +
        f('tasks', 'מה עושים בפועל', { type: 'textarea', noOptional: true, max: 3000, rows: 3, hint: 'משימה בכל שורה.' }) +
        f('prereq', 'מה צריך לדעת מראש', { type: 'textarea', noOptional: true, max: 3000, rows: 3, hint: 'דרישה בכל שורה: קורסים, תוכנות, ניסיון.' }) +
        f('keywords', 'מילות מפתח', { noOptional: true, max: 300, hint: 'מופרדות בפסיקים. עוזרות לסטודנטים למצוא את הפרויקט בחיפוש.' }) +
        '<div class="two">' +
          f('coSupervisor', 'מנחה שותף מהסגל', { type: 'select', noOptional: true, options: '<option value="">אין</option>' + supOptions }) +
          f('mentors', 'מנחים נוספים', { noOptional: true, max: 300, hint: 'מהתעשייה או מחוץ לפקולטה. טקסט חופשי.' }) +
        '</div>' +
        '<label class="opt"><input type="checkbox" name="industry"><span>הפרויקט בשיתוף התעשייה</span></label>' +
        '<div class="hp" aria-hidden="true"><label>אתר <input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>' +
        submitRow('שליחת ההצעה') +
      '</form></div>';

    var form = $('#newForm');
    var nameField = form.supervisor_name.closest('.field');
    form.supervisor.addEventListener('change', function () {
      nameField.hidden = form.supervisor.value !== '__other';
      /* מנחה מהרשימה שכתובתו ידועה: הכתובת מוצעת, ואפשר לתקן אותה */
      var known = SUP[form.supervisor.value], mail = form.elements.contact_email;
      if (known && known.email && !mail.value.trim()) mail.value = known.email;
    });

    /* פרויקט שכבר תפוס: שדות הסטודנטים מוצגים רק כשהתיבה מסומנת, ומספרם לפי גודל הצוות */
    var takenBox = $('#takenBox'), stList = $('#newStudents'), stAdd = $('#newAddStudent'), stCounter = 0;
    function stRows() { return $$('[data-student]', stList); }
    function stSync() {
      var min = +form.team_min.value, max = Math.max(min, +form.team_max.value);
      while (stRows().length < min) stList.insertAdjacentHTML('beforeend', studentHTML('n' + (++stCounter)));
      while (stRows().length > max) stRows().pop().remove();
      stRows().forEach(function (r, i) {
        $('[data-num]', r).textContent = 'סטודנט ' + (i + 1);
        $('[data-remove]', r).hidden = stRows().length <= min;
      });
      stAdd.hidden = stRows().length >= max;
    }
    function stToggle() { takenBox.hidden = !form.taken_now.checked; if (form.taken_now.checked) stSync(); }
    form.taken_now.addEventListener('change', stToggle);
    form.team_min.addEventListener('change', stSync);
    form.team_max.addEventListener('change', stSync);
    stAdd.addEventListener('click', function () {
      stList.insertAdjacentHTML('beforeend', studentHTML('n' + (++stCounter))); stSync();
      stRows().pop().querySelector('input').focus();
    });
    stList.addEventListener('click', function (e) {
      if (e.target.hasAttribute && e.target.hasAttribute('data-remove')) { e.target.closest('[data-student]').remove(); stSync(); }
    });

    /* זמני: מילוי דוגמה */
    var demoNew = $('#demoFill');
    if (demoNew) demoNew.addEventListener('click', function () {
      var E = form.elements;
      E.supervisor.value = SUP.ram ? 'ram' : '__other';
      nameField.hidden = E.supervisor.value !== '__other';
      E.supervisor_name.value = SUP.ram ? '' : 'ד״ר עומרי רם';
      E.contact_email.value = 'omri.ram@technion.ac.il';
      E.coSupervisor.value = ''; E.mentors.value = '';
      E.title.value = 'התפשטות גל הלם דרך שתי היצרויות עוקבות בתעלה';
      E.summary.value = 'ניסויים בצינור הלם וסימולציות של גל הלם שעובר דרך שתי היצרויות מקומיות, ומדידת עוצמת הגל המוחזר והגל המועבר.';
      E.description.value = 'גל הלם שנע בתעלה ופוגש היצרות מקומית מתפצל לגל מוחזר ולגל מועבר, והזרימה שמאחוריו מתייצבת רק אחרי זמן ארוך בהרבה מזמן המעבר של הגל עצמו. במעבדה לחקר תהליכים מהירים בזרימה נחקרה היצרות בודדת, מלבנית וסינוסואידלית, ביחסי חסימה של 0.35 עד 0.75 ובמספרי מאך 1.4 ו־1.8, ופותחו מודלים שחוזים את עוצמת הגלים.\n' +
        'בפרויקט תרחיבו את המחקר לשתי היצרויות עוקבות, ותבדקו איך המרחק ביניהן משפיע על הגל המוחזר, על הגל המועבר ועל הזרימה שנלכדת בין ההיצרויות. הניסויים ייערכו בצינור ההלם של המעבדה, בתא ניסוי בחתך 40×40 מ״מ עם חלונות שקופים ותותבי חסימה מתחלפים.\n' +
        'את הזרימה תצלמו בשיטת שלירן במצלמה מהירה, עד 80,000 תמונות בשנייה, ותמדדו לחץ במתמרים שקועים בדופן התעלה. את התוצאות תשוו לסימולציות נומריות ולמודלים שפותחו להיצרות בודדת.';
      E.tasks.value = 'סקר ספרות על החזרה והעברה של גלי הלם בשינויי חתך\nתכן וייצור של תותבי חסימה לשתי היצרויות במרחקים שונים\nניסויים בצינור ההלם במספרי מאך 1.4 ו־1.8, עם צילום שלירן ומדידות לחץ\nעיבוד תמונה ואותות: מיקום הגלים, מהירותם ועוצמתם\nסימולציה נומרית של התצורה והשוואה לניסוי\nבחינת המודלים הקיימים והרחבתם לשתי היצרויות';
      E.prereq.value = 'מכניקת זורמים 2 או קורס בזרימה דחיסה\nעיבוד נתונים ב־MATLAB או ב־Python\nיתרון: ניסיון במעבדה ובתכן בתוכנת CAD';
      E.keywords.value = 'גלי הלם, צינור הלם, זרימה דחיסה, שלירן, מדידות לחץ, סימולציה נומרית';
      E.topic.value = SITE.topics.fluids ? 'fluids' : E.topic.options[1].value;
      E.type.value = 'research';
      $$('input[name=nature]', form).forEach(function (el) { el.checked = el.value === 'experimental' || el.value === 'computational'; });
      E.industry.checked = false;
      E.team_min.value = '2'; E.team_max.value = '2';
      E.taken_now.checked = false; stToggle();
      clearErrors(form); toast('הטופס מולא בנתוני דוגמה');
      $('button[type=submit]', form).scrollIntoView({ block: 'center' });
    });

    submitter(form, 'שליחת ההצעה', 'שולח…', function () {
      var nature = $$('input[name=nature]:checked', form).map(function (el) { return el.value; });
      if (!nature.length) {
        var box = $('#natureField'); box.classList.add('bad');
        var s = document.createElement('span'); s.className = 'err'; s.textContent = 'בחרו לפחות אפשרות אחת'; box.appendChild(s);
        box.scrollIntoView({ block: 'center' });
        return null;
      }
      var min = +form.team_min.value, max = +form.team_max.value;
      if (max < min) { markBad(form.team_max, 'המקסימום קטן מהמינימום'); form.team_max.focus(); return null; }
      function v(n) { return form.elements[n].value.trim(); }
      var students = !form.taken_now.checked ? [] : stRows().map(function (r) {
        function sv(n) { return $('[name=' + n + ']', r).value.trim(); }
        return { name: sv('name'), idnum: sv('idnum'), email: sv('email'), phone: sv('phone') };
      });
      return {
        action: 'new', website: form.website.value, students: students,
        supervisor: form.supervisor.value === '__other' ? v('supervisor_name') : form.supervisor.value,
        contact_email: v('contact_email'), coSupervisor: form.coSupervisor.value, mentors: v('mentors'),
        title: v('title'), summary: v('summary'), description: v('description'), tasks: v('tasks'), prereq: v('prereq'),
        keywords: v('keywords'), topic: form.topic.value, type: form.type.value, nature: nature,
        industry: form.industry.checked, team_min: min, team_max: max
      };
    }, function (res) {
      var title = form.elements.title.value.trim();
      /* זמני: נשמר כדי שלחצן הדוגמה בלשונית השיבוץ יוכל למלא את המספר והקוד */
      try { localStorage.setItem('capstone:lastNew', JSON.stringify({ id: res.id, code: res.code, team: +form.elements.team_min.value })); } catch (e) { /* אין אחסון */ }
      main.innerHTML =
        '<div class="wrap mwrap"><header class="page-head"><h1 class="display h-page">ההצעה התקבלה</h1></header>' +
        '<section class="panel result">' +
          '<h2>' + esc(title) + '</h2>' +
          '<div class="keys"><div class="key"><span>מספר הפרויקט</span><b>' + esc(res.id) + '</b></div>' +
            '<div class="key"><span>הקוד האישי של הפרויקט</span><b>' + esc(res.code) + '</b></div></div>' +
          (res.taken
            ? '<p>הפרויקט נרשם כתפוס. הסטודנטים: <strong>' + esc(res.students) + '</strong></p>' +
              '<p><strong>שמרו את המספר ואת הקוד</strong> לזיהוי הפרויקט מול האחראי האקדמי.</p>' +
              '<p class="muted">ההצעה ממתינה לאישור האחראי האקדמי. אחרי האישור היא תופיע באתר הפרויקטים כתפוסה, עם שמות הסטודנטים.</p>'
            : '<p><strong>שמרו את המספר ואת הקוד.</strong> תצטרכו אותם כדי לשבץ סטודנטים לפרויקט. אם הקוד אבד, האחראי האקדמי יכול לשחזר אותו.</p>' +
              '<p class="muted">ההצעה ממתינה לאישור האחראי האקדמי, ותופיע באתר הפרויקטים אחרי האישור.</p>') +
          '<div class="btn-row"><button type="button" class="btn" id="copyKeys">העתקת המספר והקוד</button>' +
            '<a class="btn ghost" href="#/new" id="another">הזנת פרויקט נוסף</a></div>' +
        '</section></div>';
      $('#copyKeys').addEventListener('click', function () {
        copyText('פרויקט גמר: ' + title + '\nמספר הפרויקט: ' + res.id + '\nקוד הפרויקט: ' + res.code, 'המספר והקוד הועתקו');
      });
      $('#another').addEventListener('click', function (e) { e.preventDefault(); viewNew(); window.scrollTo(0, 0); });
      window.scrollTo(0, 0); main.focus({ preventScroll: true });
    });
  }

  /* ======================================================================
     לשונית 2: שיבוץ סטודנטים
     ====================================================================== */
  function studentHTML(i) {
    var p = 's' + i + '_';
    return '<div class="student" data-student>' +
      '<div class="student-head"><span data-num></span><button type="button" class="linkbtn small" data-remove>הסרה</button></div>' +
      '<div class="two">' +
        f('name', 'שם מלא', { id: p + 'name', required: true, max: 120 }) +
        f('idnum', 'תעודת זהות', { id: p + 'idnum', required: true, max: 9, attrs: 'dir="ltr" inputmode="numeric" pattern="\\d{5,9}" title="5 עד 9 ספרות"' }) +
      '</div><div class="two">' +
        f('email', 'דוא״ל', { id: p + 'email', type: 'email', required: true, max: 200, attrs: 'dir="ltr" placeholder="name@campus.technion.ac.il"' }) +
        f('phone', 'טלפון', { id: p + 'phone', max: 30, attrs: 'dir="ltr" inputmode="tel"' }) +
      '</div></div>';
  }
  function viewAssign() {
    document.title = 'שיבוץ סטודנטים | ניהול פרויקטי גמר';
    var counter = 0;
    main.innerHTML =
      '<div class="wrap mwrap">' +
      '<header class="page-head"><h1 class="display h-page">שיבוץ סטודנטים</h1>' +
      '<p class="lead">מזינים את מספר הפרויקט, את הקוד האישי שקיבלתם כשהזנתם אותו, ואת פרטי הסטודנטים. אחרי האישור הפרויקט יסומן כתפוס, ושמות הסטודנטים יופיעו באתר הפרויקטים.</p></header>' +
      notice() + demoBtn() +
      '<form class="form panel" id="assignForm" novalidate>' +
        '<h2>הפרויקט</h2>' +
        '<div class="two">' +
          f('id', 'מספר הפרויקט', { required: true, max: 40, attrs: 'dir="ltr" autocomplete="off" placeholder="ME-27-001"' }) +
          f('code', 'קוד הפרויקט', { required: true, max: 20, attrs: 'dir="ltr" autocomplete="off" placeholder="XXXX-XXXX"' }) +
        '</div>' +
        '<h2>הסטודנטים</h2>' +
        '<div id="students" style="display:grid;gap:1rem"></div>' +
        '<div><button type="button" class="btn ghost" id="addStudent">הוספת סטודנט</button></div>' +
        '<div class="hp" aria-hidden="true"><label>אתר <input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>' +
        submitRow('אישור השיבוץ') +
      '</form></div>';

    var form = $('#assignForm'), list = $('#students');
    function renumber() {
      var rows = $$('[data-student]', list);
      rows.forEach(function (r, i) {
        $('[data-num]', r).textContent = 'סטודנט ' + (i + 1);
        $('[data-remove]', r).hidden = rows.length === 1;
      });
      $('#addStudent').hidden = rows.length >= MAX_STUDENTS;
    }
    function add() { list.insertAdjacentHTML('beforeend', studentHTML(++counter)); renumber(); }
    add(); add();

    /* זמני: מילוי דוגמה. מספר הפרויקט והקוד נלקחים מהפרויקט האחרון שהוזן מהדפדפן הזה */
    var demoAssign = $('#demoFill');
    if (demoAssign) demoAssign.addEventListener('click', function () {
      var lastNew = null;
      try { lastNew = JSON.parse(localStorage.getItem('capstone:lastNew')); } catch (e) { /* אין אחסון */ }
      var E = form.elements, names = ['נועה לוי', 'יואב כהן', 'מאיה פרץ', 'עומר דהן'];
      var count = lastNew && lastNew.team ? lastNew.team : 2;
      while ($$('[data-student]', list).length < count) add();
      while ($$('[data-student]', list).length > count) { $$('[data-student]', list).pop().remove(); renumber(); }
      $$('[data-student]', list).forEach(function (r, i) {
        function set(n, v) { $('[name=' + n + ']', r).value = v; }
        set('name', names[i % names.length]); set('idnum', String(200000000 + Math.floor(Math.random() * 99999999)));
        set('email', 'student' + (i + 1) + '@campus.technion.ac.il'); set('phone', '050-555010' + i);
      });
      clearErrors(form);
      if (lastNew && lastNew.id) {
        E.id.value = lastNew.id; E.code.value = lastNew.code;
        toast('הטופס מולא, כולל הפרויקט האחרון שהזנתם'); $('button[type=submit]', form).scrollIntoView({ block: 'center' });
      } else { toast('פרטי הסטודנטים מולאו. הזינו מספר פרויקט וקוד'); E.id.focus(); }
    });
    $('#addStudent').addEventListener('click', function () { add(); $$('[data-student]', list).pop().querySelector('input').focus(); });
    list.addEventListener('click', function (e) {
      if (e.target.hasAttribute && e.target.hasAttribute('data-remove')) { e.target.closest('[data-student]').remove(); renumber(); }
    });

    submitter(form, 'אישור השיבוץ', 'שולח…', function () {
      return {
        action: 'assign', website: form.website.value,
        id: form.elements.id.value.trim(), code: form.elements.code.value.trim(),
        students: $$('[data-student]', list).map(function (r) {
          function v(n) { return $('[name=' + n + ']', r).value.trim(); }
          return { name: v('name'), idnum: v('idnum'), email: v('email'), phone: v('phone') };
        })
      };
    }, function (res) {
      main.innerHTML =
        '<div class="wrap mwrap"><header class="page-head"><h1 class="display h-page">השיבוץ נרשם</h1></header>' +
        '<section class="panel result">' +
          '<h2>' + esc(res.title) + '</h2>' +
          '<div class="keys"><div class="key"><span>מספר הפרויקט</span><b>' + esc(res.id) + '</b></div>' +
            '<div class="key"><span>מצב הפרויקט</span><b style="direction:rtl">' + (res.full ? 'תפוס' : 'נותרו מקומות') + '</b></div></div>' +
          '<p>הסטודנטים שנרשמו: <strong>' + esc(res.students) + '</strong></p>' +
          '<p class="muted">השמות יופיעו בעמוד הפרויקט באתר הפרויקטים. לתיקון פרטים או להחלפת סטודנטים פנו לאחראי האקדמי.</p>' +
          '<div class="btn-row"><a class="btn" href="../#/projects/' + encodeURIComponent(res.id) + '">לעמוד הפרויקט</a>' +
            '<a class="btn ghost" href="#/assign" id="another">שיבוץ לפרויקט נוסף</a></div>' +
        '</section></div>';
      $('#another').addEventListener('click', function (e) { e.preventDefault(); viewAssign(); window.scrollTo(0, 0); });
      window.scrollTo(0, 0); main.focus({ preventScroll: true });
    });
  }

  /* ---------------- ניתוב ---------------- */
  function route() {
    var tab = location.hash.replace(/^#\/?/, '').split(/[/?]/)[0] === 'assign' ? 'assign' : 'new';
    $$('[data-tab]').forEach(function (a) {
      if (a.getAttribute('data-tab') === tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    if (tab === 'assign') viewAssign(); else viewNew();
  }
  $('#footName').textContent = SITE.faculty + ', ' + SITE.institution;
  $('#footOffice').innerHTML = esc(SITE.office.name) + ': <a href="mailto:' + esc(SITE.office.email) + '" dir="ltr">' + esc(SITE.office.email) + '</a>';
  window.addEventListener('hashchange', function () { route(); window.scrollTo(0, 0); });
  route();
})();
