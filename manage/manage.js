/* ניהול פרויקטי גמר: אתר המנחים
   שתי לשוניות: הזנת פרויקט חדש, ושיבוץ סטודנטים לפרויקט.
   שתיהן שולחות לשרת (SITE.api, הקוד ב-backend/Code.gs), והוא שכותב לגיליון. */
(function () {
  'use strict';

  var SITE = window.SITE, SUP = window.SUPERVISORS || {};
  var main = document.getElementById('main');
  var MAX_STUDENTS = 2;
  var IMAGE_MAX_SIDE = 1600;   // הצלע הארוכה של תמונה שמועלית, בפיקסלים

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
  /* קוד הכניסה לסגל נשמר בדפדפן, כדי שלא יהיה צורך להקליד אותו בכל פעם */
  function savedAccess() { try { return localStorage.getItem('capstone:access') || ''; } catch (e) { return ''; } }
  function saveAccess(v) { try { localStorage.setItem('capstone:access', v); } catch (e) { /* אין אחסון */ } }
  function accessField() {
    return f('access', 'קוד כניסה לסגל', { required: true, max: 40, attrs: 'dir="ltr" autocomplete="off" value="' + esc(savedAccess()) + '"', hint: 'הקוד שקיבלתם מהאחראי האקדמי. נשמר בדפדפן הזה לפעם הבאה.' });
  }
  function submitRow(label) {
    return '<p class="formerr" role="alert"></p>' +
      '<div class="btn-row"><button type="submit" class="btn"' + (SITE.api ? '' : ' disabled') + '>' + label + '</button></div>';
  }

  /* ======================================================================
     לשונית 1: הזנת פרויקט חדש
     ====================================================================== */
  /* edit: { project, code } כשעורכים הצעה קיימת (מגיעים מהלשונית "הפרויקטים שלי"); בלי פרמטר: הצעה חדשה */
  function viewNew(edit) {
    var ep = edit && edit.project;
    document.title = (ep ? 'עריכת פרויקט' : 'הזנת פרויקט חדש') + ' | ניהול פרויקטי גמר';
    var supKeys = Object.keys(SUP).sort(function (a, b) { return SUP[a].name.localeCompare(SUP[b].name, 'he'); });
    var supOptions = supKeys.map(function (k) { return '<option value="' + esc(k) + '">' + esc(fullName(SUP[k])) + '</option>'; }).join('');
    var natureKeys = Object.keys(SITE.natures);

    main.innerHTML =
      '<div class="wrap mwrap">' +
      (ep
        ? '<header class="page-head"><h1 class="display h-page">עריכת פרויקט <bdi dir="ltr">' + esc(ep.id) + '</bdi></h1>' +
          '<p class="lead">מתקנים את הפרטים ושומרים. אחרי השמירה ההצעה חוזרת להמתין לאישור האחראי האקדמי' + (ep.approved ? ', ועד האישור היא לא תוצג באתר הפרויקטים' : '') + '.</p></header>' + notice()
        : '<header class="page-head"><h1 class="display h-page">הזנת פרויקט חדש</h1>' +
          '<p class="lead">ממלאים את פרטי ההצעה ושולחים. ההצעה תופיע באתר הפרויקטים אחרי שהאחראי האקדמי יאשר אותה. בסיום תקבלו מספר פרויקט וקוד אישי, שיידרשו כשתשבצו סטודנטים.</p></header>' +
          notice() + demoBtn()) +
      '<form class="form panel" id="newForm" novalidate>' +
        '<p class="small muted">כל השדות חובה, חוץ מאלה שבחלק האחרון.</p>' +
        (ep ? '' : accessField()) +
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
          f('team', 'גודל הצוות', { type: 'select', required: true, options: '<option value="1">סטודנט יחיד</option><option value="2" selected>זוג סטודנטים</option>' }) +
        '</div>' +
        '<div class="stack" id="takenWrap"' + (ep ? ' hidden' : '') + '>' +
          '<label class="opt"><input type="checkbox" name="taken_now" id="takenNow"><span>הפרויקט כבר תפוס: הסטודנטים שיבצעו אותו כבר נבחרו</span></label>' +
          '<div class="stack" id="takenBox" hidden>' +
            '<p class="small muted">הפרויקט יופיע באתר כתפוס, עם שמות הסטודנטים. תעודת הזהות, הדוא״ל והטלפון נשמרים בגיליון בלבד.</p>' +
            '<div class="stack" id="newStudents"></div>' +
            '<div><button type="button" class="btn ghost" id="newAddStudent">הוספת סטודנט</button></div>' +
          '</div>' +
        '</div>' +

        '<h2>פרטים נוספים (לא חובה)</h2>' +
        f('tasks', 'מה עושים בפועל', { type: 'textarea', noOptional: true, max: 3000, rows: 3, hint: 'משימה בכל שורה.' }) +
        f('prereq', 'מה צריך לדעת מראש', { type: 'textarea', noOptional: true, max: 3000, rows: 3, hint: 'דרישה בכל שורה: קורסים, תוכנות, ניסיון.' }) +
        f('keywords', 'מילות מפתח', { noOptional: true, max: 300, hint: 'מופרדות בפסיקים. עוזרות לסטודנטים למצוא את הפרויקט בחיפוש.' }) +
        '<div class="field" id="imgField"><label for="f_imageFile">תמונה להמחשה</label>' +
          '<input id="f_imageFile" name="imageFile" type="file" accept="image/jpeg,image/png,image/webp">' +
          '<span class="hintline">צילום, תרשים או הדמיה. קובץ JPEG או PNG; התמונה מוקטנת אוטומטית לפני השליחה ותוצג בעמוד הפרויקט.</span>' +
          '<div class="img-preview" id="imgPreview" hidden><img alt="תצוגה מקדימה של התמונה שנבחרה"><button type="button" class="linkbtn small" id="imgClear">הסרת התמונה</button></div></div>' +
        f('image', 'או קישור לתמונה', { noOptional: true, max: 500, attrs: 'dir="ltr" inputmode="url" placeholder="https://"', hint: 'למי שהתמונה שלו כבר נמצאת ברשת. אם נבחר קובץ, הקישור לא נשמר.' }) +
        '<div class="two">' +
          f('coSupervisor', 'מנחה שותף מהסגל', { type: 'select', noOptional: true, options: '<option value="">אין</option>' + supOptions }) +
          f('mentors', 'מנחים נוספים', { noOptional: true, max: 300, hint: 'מהתעשייה או מחוץ לפקולטה. טקסט חופשי.' }) +
        '</div>' +
        '<label class="opt"><input type="checkbox" name="industry"><span>הפרויקט בשיתוף התעשייה</span></label>' +
        '<div class="hp" aria-hidden="true"><label>אתר <input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>' +
        submitRow(ep ? 'שמירת השינויים' : 'שליחת ההצעה') +
      '</form></div>';

    var form = $('#newForm');
    if (ep) {
      /* עריכה: ממלאים את הטופס בפרטים הקיימים */
      var E0 = form.elements;
      ['title', 'summary', 'description', 'tasks', 'prereq', 'keywords', 'image', 'mentors', 'contact_email'].forEach(function (k) { E0[k].value = ep[k] || ''; });
      if (SUP[ep.supervisor]) E0.supervisor.value = ep.supervisor;
      else { E0.supervisor.value = '__other'; E0.supervisor_name.value = ep.supervisor || ''; E0.supervisor_name.closest('.field').hidden = false; }
      E0.coSupervisor.value = SUP[ep.coSupervisor] ? ep.coSupervisor : '';
      if (ep.topic && !SITE.topics[ep.topic]) E0.topic.insertAdjacentHTML('beforeend', '<option value="' + esc(ep.topic) + '">' + esc(ep.topic) + '</option>');
      E0.topic.value = ep.topic || ''; E0.type.value = ep.type || '';
      $$('input[name=nature]', form).forEach(function (el) { el.checked = (ep.nature || []).indexOf(el.value) > -1; });
      E0.industry.checked = !!ep.industry;
      E0.team.value = String(Math.min(2, ep.team_max || ep.team_min || 2));
    }

    /* תמונה שהועלתה: מוקטנת בדפדפן ומומרת ל-JPEG, כדי שגם צילום גדול מטלפון יישלח מהר */
    var imageData = '', imgInput = form.elements.imageFile, imgPrev = $('#imgPreview');
    function imgClear(msg) {
      imageData = ''; imgInput.value = ''; imgPrev.hidden = true; $('img', imgPrev).removeAttribute('src');
      var box = $('#imgField'), old = $('.err', box); if (old) old.remove(); box.classList.remove('bad');
      if (msg) markBad(imgInput, msg);
    }
    imgInput.addEventListener('change', function () {
      var file = imgInput.files && imgInput.files[0];
      if (!file) return imgClear();
      if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return imgClear('אפשר להעלות רק תמונת JPEG, PNG או WebP.');
      if (file.size > 25 * 1024 * 1024) return imgClear('הקובץ גדול מדי (עד 25MB).');
      var url = URL.createObjectURL(file), im = new Image();
      im.onload = function () {
        var k = Math.min(1, IMAGE_MAX_SIDE / Math.max(im.naturalWidth, im.naturalHeight));
        var c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
        var ctx = c.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);     // רקע לבן במקום שקיפות
        ctx.drawImage(im, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        var data = c.toDataURL('image/jpeg', 0.85);
        if (data.length > 2600000) data = c.toDataURL('image/jpeg', 0.6);
        if (data.length > 3900000) return imgClear('התמונה גדולה מדי גם אחרי ההקטנה. נסו תמונה אחרת.');
        imgClear();
        imageData = data.slice(data.indexOf(',') + 1);
        $('img', imgPrev).src = data; imgPrev.hidden = false; dirty = true;
      };
      im.onerror = function () { URL.revokeObjectURL(url); imgClear('לא הצלחנו לקרוא את הקובץ כתמונה.'); };
      im.src = url;
    });
    $('#imgClear').addEventListener('click', function () { imgClear(); });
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
      var min = +form.team.value, max = min;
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
    form.team.addEventListener('change', stSync);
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
      E.team.value = '2';
      E.image.value = 'https://arxiv.org/html/2603.03489v1/figure5.png';   // גל הלם עובר דרך היצרות: שלירן מחושב ושדות לחץ, מתוך המאמר של המעבדה
      E.taken_now.checked = false; stToggle();
      clearErrors(form); toast('הטופס מולא בנתוני דוגמה');
      $('button[type=submit]', form).scrollIntoView({ block: 'center' });
    });

    submitter(form, ep ? 'שמירת השינויים' : 'שליחת ההצעה', ep ? 'שומר…' : 'שולח…', function () {
      var nature = $$('input[name=nature]:checked', form).map(function (el) { return el.value; });
      if (!nature.length) {
        var box = $('#natureField'); box.classList.add('bad');
        var s = document.createElement('span'); s.className = 'err'; s.textContent = 'בחרו לפחות אפשרות אחת'; box.appendChild(s);
        box.scrollIntoView({ block: 'center' });
        return null;
      }
      var min = +form.team.value, max = min;
      function v(n) { return form.elements[n].value.trim(); }
      var students = !form.taken_now.checked ? [] : stRows().map(function (r) {
        function sv(n) { return $('[name=' + n + ']', r).value.trim(); }
        return { name: sv('name'), idnum: sv('idnum'), email: sv('email'), phone: sv('phone') };
      });
      if (!ep) saveAccess(v('access'));
      return {
        action: ep ? 'update' : 'new', website: form.website.value, students: ep ? [] : students,
        id: ep ? ep.id : '', code: ep ? edit.code : '', access: ep ? '' : v('access'),
        supervisor: form.supervisor.value === '__other' ? v('supervisor_name') : form.supervisor.value,
        contact_email: v('contact_email'), coSupervisor: form.coSupervisor.value, mentors: v('mentors'),
        title: v('title'), summary: v('summary'), description: v('description'), tasks: v('tasks'), prereq: v('prereq'),
        keywords: v('keywords'), image: imageData ? '' : v('image'), image_data: imageData, topic: form.topic.value, type: form.type.value, nature: nature,
        industry: form.industry.checked, team_min: min, team_max: max,
        /* שמות קריאים, למייל האישור בלבד */
        labels: { topic: SITE.topics[form.topic.value] || form.topic.value, type: SITE.types[form.type.value] || form.type.value,
          nature: nature.map(function (k) { return SITE.natures[k]; }).join(', '),
          supervisor: (SUP[form.supervisor.value] || {}).name || v('supervisor_name') }
      };
    }, function (res) {
      var title = form.elements.title.value.trim();
      if (ep) {
        main.innerHTML =
          '<div class="wrap mwrap"><header class="page-head"><h1 class="display h-page">השינויים נשמרו</h1></header>' +
          '<section class="panel result"><h2>' + esc(title) + '</h2>' +
            '<div class="keys"><div class="key"><span>מספר הפרויקט</span><b>' + esc(res.id) + '</b></div>' +
              '<div class="key"><span>מצב</span><b style="direction:rtl">ממתין לאישור</b></div></div>' +
            '<p class="muted">ההצעה המעודכנת ממתינה לאישור האחראי האקדמי, ותופיע באתר הפרויקטים אחרי האישור.</p>' +
            '<div class="btn-row"><a class="btn" href="#/mine">חזרה לפרויקטים שלי</a></div>' +
          '</section></div>';
        window.scrollTo(0, 0); main.focus({ preventScroll: true });
        return;
      }
      /* זמני: נשמר כדי שלחצן הדוגמה בלשונית השיבוץ יוכל למלא את המספר והקוד */
      try { localStorage.setItem('capstone:lastNew', JSON.stringify({ id: res.id, code: res.code, team: +form.elements.team.value })); } catch (e) { /* אין אחסון */ }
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
          (res.mailed ? '<p class="notice">מייל עם הפרטים, המספר והקוד נשלח אל <span dir="ltr">' + esc(res.email) + '</span>' + (SITE.mailFrom ? ' מהכתובת <span dir="ltr">' + esc(SITE.mailFrom) + '</span>' : '') + '. המייל עלול להגיע לתיקיית הספאם, ולכן כדאי לבדוק גם שם.</p>' : '') +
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
        '<p class="small"><button type="button" class="linkbtn" id="forgotBtn">שכחתי את הקוד</button> <span id="forgotMsg" role="status" aria-live="polite"></span></p>' +
        '<h2>הסטודנטים</h2>' +
        '<div id="students" style="display:grid;gap:1rem"></div>' +
        '<div><button type="button" class="btn ghost" id="addStudent">הוספת סטודנט</button></div>' +
        '<div class="hp" aria-hidden="true"><label>אתר <input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>' +
        submitRow('אישור השיבוץ') +
      '</form></div>';

    var form = $('#assignForm'), list = $('#students');
    /* שכחתי את הקוד: השרת שולח אותו לדוא״ל שרשום על הפרויקט */
    $('#forgotBtn').addEventListener('click', function () { forgotCode(form.elements.id.value.trim(), this, $('#forgotMsg')); });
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
          '<p class="muted">השמות יופיעו בעמוד הפרויקט באתר הפרויקטים. כדי להחליף סטודנטים, בטלו את השיבוץ בלשונית ״הפרויקטים שלי״ ושבצו מחדש.</p>' +
          '<div class="btn-row"><a class="btn" href="../#/projects/' + encodeURIComponent(res.id) + '">לעמוד הפרויקט</a>' +
            '<a class="btn ghost" href="#/assign" id="another">שיבוץ לפרויקט נוסף</a></div>' +
        '</section></div>';
      $('#another').addEventListener('click', function (e) { e.preventDefault(); viewAssign(); window.scrollTo(0, 0); });
      window.scrollTo(0, 0); main.focus({ preventScroll: true });
    });
  }

  /* ======================================================================
     לשונית 3: הפרויקטים שלי
     רשימת הפרויקטים של מנחה לפי דוא״ל. עריכה וביטול שיבוץ דורשים את קוד הפרויקט.
     ====================================================================== */
  function savedEmail() { try { return localStorage.getItem('capstone:myEmail') || ''; } catch (e) { return ''; } }
  function viewMine() {
    document.title = 'הפרויקטים שלי | ניהול פרויקטי גמר';
    main.innerHTML =
      '<div class="wrap mwrap">' +
      '<header class="page-head"><h1 class="display h-page">הפרויקטים שלי</h1>' +
      '<p class="lead">מזינים את קוד הכניסה לסגל ואת הדוא״ל שלכם, ורואים את כל הפרויקטים שלכם ואת מצבם. מכאן אפשר גם לערוך הצעה או לבטל שיבוץ, עם הקוד האישי של הפרויקט.</p></header>' +
      notice() +
      '<form class="form panel" id="mineForm" novalidate>' +
        '<div class="two">' + accessField() +
          f('email', 'הדוא״ל שלכם', { type: 'email', required: true, max: 200, attrs: 'dir="ltr" autocomplete="email" placeholder="name@technion.ac.il" value="' + esc(savedEmail()) + '"' }) +
        '</div>' +
        submitRow('הצגת הפרויקטים') +
      '</form>' +
      '<div id="mineList" class="stack" style="margin-top:1.5rem"></div></div>';

    var form = $('#mineForm'), list = $('#mineList');
    function statusOf(p) {
      if (!p.approved) return '<span class="status applied">ממתין לאישור</span>';
      return p.full ? '<span class="status full">תפוס</span>' : '<span class="status open">מאושר ופנוי</span>';
    }
    function render(projects) {
      if (!projects.length) {
        list.innerHTML = '<p class="panel">לא נמצאו פרויקטים לכתובת הזאת. בדקו שזו הכתובת שהזנתם בהצעה.</p>';
        return;
      }
      list.innerHTML = '<h2 class="display h-sec">' + (projects.length === 1 ? 'פרויקט אחד' : projects.length + ' פרויקטים') + '</h2>' +
        projects.map(function (p) {
          return '<section class="panel mine" data-id="' + esc(p.id) + '">' +
            '<div class="mine-head"><span class="code" dir="ltr">' + esc(p.id) + '</span>' + statusOf(p) + '</div>' +
            '<h3>' + esc(p.title) + '</h3>' +
            (p.students ? '<p class="small">סטודנטים: <strong>' + esc(p.students) + '</strong></p>' : '') +
            '<div class="btn-row"><button type="button" class="btn ghost" data-act="edit">עריכה</button>' +
              (p.students ? '<button type="button" class="btn ghost" data-act="unassign">ביטול השיבוץ</button>' : '') +
              (p.approved ? '<a class="btn ghost" href="../#/projects/' + encodeURIComponent(p.id) + '">צפייה באתר</a>' : '') + '</div>' +
            '<div class="mine-code" hidden></div></section>';
        }).join('');
    }
    function load() {
      return post({ action: 'mine', access: form.elements.access.value.trim(), email: form.elements.email.value.trim() })
        .then(function (res) { render(res.projects || []); });
    }
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!validate(form)) return;
      saveAccess(form.elements.access.value.trim());
      try { localStorage.setItem('capstone:myEmail', form.elements.email.value.trim()); } catch (err) { /* אין אחסון */ }
      var btn = $('button[type=submit]', form); btn.disabled = true; btn.textContent = 'טוען…';
      load().then(function () { btn.disabled = false; btn.textContent = 'הצגת הפרויקטים'; }, function (err) {
        btn.disabled = false; btn.textContent = 'הצגת הפרויקטים';
        $('.formerr', form).textContent = err.fromServer ? err.message : 'הטעינה נכשלה. בדקו את החיבור לרשת ונסו שוב.';
      });
    });

    /* עריכה וביטול שיבוץ: מבקשים את קוד הפרויקט בתוך הכרטיס */
    list.addEventListener('click', function (e) {
      var act = e.target.getAttribute && e.target.getAttribute('data-act');
      if (!act) return;
      var card = e.target.closest('[data-id]'), id = card.getAttribute('data-id'), box = $('.mine-code', card);
      if (act === 'edit' || act === 'unassign') {
        box.hidden = false;
        box.innerHTML = '<div class="field"><label for="pc_' + esc(id) + '">קוד הפרויקט</label>' +
          '<input id="pc_' + esc(id) + '" type="text" dir="ltr" autocomplete="off" placeholder="XXXX-XXXX" maxlength="20">' +
          '<span class="hintline">' + (act === 'edit' ? 'אחרי העריכה ההצעה חוזרת להמתין לאישור.' : 'שמות הסטודנטים יימחקו והפרויקט יחזור להיות פנוי.') + '</span></div>' +
          '<p class="formerr" role="alert"></p>' +
          '<div class="btn-row"><button type="button" class="btn" data-act="go-' + act + '">' + (act === 'edit' ? 'המשך לעריכה' : 'ביטול השיבוץ') + '</button>' +
          '<button type="button" class="btn ghost" data-act="cancel">סגירה</button>' +
          '<button type="button" class="linkbtn small" data-act="forgot">שכחתי את הקוד</button></div>';
        $('input', box).focus();
        return;
      }
      if (act === 'cancel') { box.hidden = true; box.innerHTML = ''; return; }
      if (act === 'forgot') { forgotCode(id, e.target, $('.formerr', box)); return; }
      var code = $('input', box).value.trim(), errBox = $('.formerr', box);
      if (!code) { errBox.textContent = 'הזינו את קוד הפרויקט.'; return; }
      e.target.disabled = true;
      function fail(err) { e.target.disabled = false; errBox.textContent = err.fromServer ? err.message : 'הפעולה נכשלה. בדקו את החיבור לרשת ונסו שוב.'; }
      if (act === 'go-edit') {
        post({ action: 'get', id: id, code: code }).then(function (res) { viewNew({ project: res.project, code: code }); window.scrollTo(0, 0); }, fail);
      } else if (act === 'go-unassign') {
        post({ action: 'unassign', id: id, code: code }).then(function () { toast('השיבוץ בוטל'); return load(); }).then(null, fail);
      }
    });

    if (SITE.api && savedAccess() && savedEmail()) load().then(null, function () { /* יוצג בלחיצה על הכפתור */ });
  }

  /* ---------------- שכחתי את הקוד ---------------- */
  /* הקוד לא מוצג באתר: הוא נשלח רק לכתובת הדוא״ל שרשומה על הפרויקט בגיליון */
  function forgotCode(id, btn, msg) {
    if (!id) { msg.textContent = 'הזינו קודם את מספר הפרויקט.'; return; }
    btn.disabled = true; msg.textContent = 'שולח…';
    post({ action: 'forgot', id: id }).then(function () {
      msg.textContent = 'אם הפרויקט קיים ורשומה עליו כתובת דוא״ל, הקוד נשלח אליה' + (SITE.mailFrom ? ' מהכתובת ' + SITE.mailFrom : '') + '. כדאי לבדוק גם בתיקיית הספאם.';
    }, function (err) {
      btn.disabled = false;
      msg.textContent = err.fromServer ? err.message : 'השליחה נכשלה. בדקו את החיבור לרשת ונסו שוב.';
    });
  }

  /* ---------------- ניתוב ---------------- */
  var dirty = false;   // המשתמש התחיל להקליד: לא מרעננים את הטופס מתחת לידיים
  function route() {
    var name = location.hash.replace(/^#\/?/, '').split(/[/?]/)[0];
    var tab = name === 'assign' || name === 'mine' ? name : 'new';
    $$('[data-tab]').forEach(function (a) {
      if (a.getAttribute('data-tab') === tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    dirty = false;
    if (tab === 'assign') viewAssign(); else if (tab === 'mine') viewMine(); else viewNew();
  }
  main.addEventListener('input', function () { dirty = true; });

  /* רשימת המנחים מהגיליון (לשונית supervisors) מחליפה את זו שב-data/supervisors.js */
  if (SITE.api) {
    fetch(SITE.api + (SITE.api.indexOf('?') < 0 ? '?' : '&') + 'only=meta', { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (o) {
        var rows = o && o.supervisors;
        if (!rows || rows.length < 2) return;
        var head = rows[0].map(function (h) { return String(h).trim().toLowerCase(); });
        var fresh = {};
        rows.slice(1).forEach(function (r) {
          var s = {}; head.forEach(function (h, i) { s[h] = String(r[i] == null ? '' : r[i]).trim(); });
          if (s.key && s.name) fresh[s.key] = { name: s.name, title: s.title || '', email: s.email || '' };
        });
        /* הגיליון הוא המקור היחיד לרשימת המנחים: מחליפים את כל מה שבקובץ */
        if (Object.keys(fresh).length) {
          Object.keys(SUP).forEach(function (k) { delete SUP[k]; });
          Object.keys(fresh).forEach(function (k) { SUP[k] = fresh[k]; });
        }
        /* מרעננים את רשימת המנחים בטופס ההצעה, רק אם עוד לא התחילו למלא אותו */
        var nf = $('#newForm');
        if (!dirty && nf && nf.elements.access) route();
      }).catch(function () { /* נשארים עם הרשימה שבקובץ */ });
  }
  $('#footName').textContent = SITE.faculty + ', ' + SITE.institution;
  $('#footOffice').innerHTML = esc(SITE.office.name) + ': <a href="mailto:' + esc(SITE.office.email) + '" dir="ltr">' + esc(SITE.office.email) + '</a>';
  window.addEventListener('hashchange', function () { route(); window.scrollTo(0, 0); });
  route();
})();
