/**
 * ההערה הבאה מגבילה את ההרשאה של הסקריפט לגיליון הזה בלבד,
 * במקום לכל הגיליונות שבחשבון. אין למחוק אותה.
 * @OnlyCurrentDoc
 */

/* ------------------------------------------------------------------
   פרויקטי גמר: השרת של האתר (Google Apps Script)

   הסקריפט הזה הוא החיבור היחיד בין האתרים לגיליון. הגיליון עצמו נשאר
   פרטי; האתרים פונים רק לכתובת של הסקריפט.

     GET                       הפרויקטים המאושרים, רשימת המנחים ולוח המועדים.
                               בלי קודים ובלי פרטי הסטודנטים. משמש את האתר הראשי.
     GET ?only=meta            רק המנחים ולוח המועדים. משמש את אתר המנחים.
     POST {action:"new"}       מנחה מזין הצעה חדשה (נדרש קוד הכניסה לסגל). נוספת
                               שורה לא מאושרת, ומוחזרים מספר הפרויקט והקוד האישי.
     POST {action:"assign"}    שיבוץ סטודנטים. נדרשים מספר הפרויקט והקוד שלו.
     POST {action:"mine"}      הפרויקטים של מנחה לפי דוא״ל (נדרש קוד הכניסה לסגל).
     POST {action:"get"}       פרטי פרויקט לעריכה. נדרשים מספר הפרויקט והקוד שלו.
     POST {action:"update"}    עדכון פרויקט. הפרויקט חוזר להמתין לאישור.
     POST {action:"unassign"}  ביטול שיבוץ הסטודנטים של פרויקט.
     POST {action:"forgot"}    שליחת קוד הפרויקט לדוא״ל שרשום עליו.

   אחרי הזנת הצעה נשלח למנחה מייל עם הפרטים, מספר הפרויקט והקוד (דורש הרשאת שליחת מייל).

   לשוניות בגיליון: projects (חובה), supervisors, schedule, settings.
   קוד הכניסה לסגל: בלשונית settings, בשורה access_code. תא ריק = פתוח לכולם.

   התקנה: בגיליון, Extensions ← Apps Script, מדביקים את הקובץ הזה,
   Deploy ← New deployment ← Web app, Execute as: Me, Who has access: Anyone.
   את הכתובת שמתקבלת (מסתיימת ב-/exec) כותבים ב-api שב-data/site.js.
   אחרי כל שינוי בקוד: Deploy ← Manage deployments ← Edit ← New version.
------------------------------------------------------------------- */

var VERSION = '2026-12-12f';     // מוחזר ב-GET, כדי לדעת איזו גרסה פרוסה
var TAB = 'projects';
var TAB_SUPERVISORS = 'supervisors';
var TAB_SCHEDULE = 'schedule';
var TAB_SETTINGS = 'settings';
var ID_PREFIX = 'ME-27-';      // תחילית ברירת המחדל של מספרי הפרויקטים. id_prefix בלשונית settings גובר עליה
var ID_DIGITS = 3;
var SITE_URL = 'https://oramtech.github.io/Project_website-/';            // אתר הפרויקטים, מופיע במיילים
var MANAGE_URL = SITE_URL + 'manage/';                                    // אתר המנחים
var MAIL_NAME = 'פרויקטי גמר, הנדסת מכונות';                               // שם השולח במיילים

/* העמודות שהאתר הראשי מקבל. כל עמודה אחרת נשארת בגיליון בלבד.
   contact_email הוא הדוא״ל של המנחה: האתר צריך אותו כדי שמועמדות תישלח ישירות למנחה. */
var PUBLIC_COLUMNS = ['id', 'title', 'summary', 'description', 'topic', 'type', 'nature',
  'supervisor', 'cosupervisor', 'mentors', 'team_min', 'team_max', 'slots', 'taken',
  'tasks', 'prereq', 'keywords', 'industry', 'posted', 'students', 'contact_email', 'image'];

/* עמודות שהסקריפט מוסיף בעצמו אם הן חסרות: image (קישור לתמונה, מוצג באתר)
   ו-approved_mail_at (מתי נשלח למנחה מייל על האישור) */
var EXTRA_COLUMNS = ['image', 'approved_mail_at'];

var REQUIRED_COLUMNS = ['approved', 'id', 'title', 'slots', 'taken', 'students', 'code',
  'contact_email', 'students_ids', 'students_details', 'submitted_at', 'assigned_at'];

var TYPES = ['eng', 'research', 'npd'];
var NATURES = ['experimental', 'computational', 'build'];
var MAX_STUDENTS = 2;       // גודל הצוות המרבי בשיבוץ
var MAX_TEAM_NEW = 2;       // גודל הצוות המרבי בפרויקט חדש
var MAX_IMAGE_BYTES = 3 * 1024 * 1024;                 // גודל מרבי לתמונה שמועלית (אחרי ההקטנה בדפדפן)
var IMAGE_FOLDER = 'פרויקטי גמר – תמונות';             // התיקייה ב-Drive שבה נשמרות התמונות

/* ---------------- נקודות הכניסה ---------------- */

function doGet(e) {
  try {
    var out = { ok: true, version: VERSION, supervisors: tabRows_(TAB_SUPERVISORS, 'key'), schedule: tabRows_(TAB_SCHEDULE, 'id') };
    if (!(e && e.parameter && e.parameter.only === 'meta')) out.rows = publicRows_();
    return json_(out);
  } catch (err) {
    return json_({ ok: false, error: String(err.message || err) });
  }
}

function doPost(e) {
  try {
    var d = JSON.parse(e.postData.contents);
    if (d.website) return json_({ ok: true });          // מלכודת לרובוטים: שדה שאדם לא ממלא
    if (d.action === 'new') return json_(newProject_(d));
    if (d.action === 'assign') return json_(assignStudents_(d));
    if (d.action === 'mine') return json_(myProjects_(d));
    if (d.action === 'get') return json_(getProject_(d));
    if (d.action === 'update') return json_(updateProject_(d));
    if (d.action === 'unassign') return json_(unassign_(d));
    if (d.action === 'forgot') return json_(forgotCode_(d));
    return json_({ ok: false, error: 'פעולה לא מוכרת.' });
  } catch (err) {
    return json_({ ok: false, error: String(err.message || err) });
  }
}

function onOpen() {
  SpreadsheetApp.getUi().createMenu('פרויקטי גמר')
    .addItem('יצירת קודים לפרויקטים שאין להם קוד', 'fillMissingCodes')
    .addItem('הפעלת מייל אוטומטי למנחה כשהצעה מאושרת', 'installApprovalMail')
    .addItem('בדיקת הרשאת Drive ותיקיית התמונות', 'checkImageFolder')
    .addSeparator()
    .addItem('פתיחת שנה חדשה (העברת הפרויקטים לארכיון)…', 'startNewYear')
    .addToUi();
}

/* ---------------- קריאה: האתר הראשי ---------------- */

function publicRows_() {
  var sh = sheet_(), values = sh.getDataRange().getDisplayValues();
  var col = headerMap_(values[0]);
  var keep = PUBLIC_COLUMNS.filter(function (k) { return col[k] != null; });
  var out = [keep];
  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    if (!row[col.id] || !isTrue_(row[col.approved])) continue;
    out.push(keep.map(function (k) { return row[col[k]]; }));
  }
  return out;
}

/* לשונית עזר (מנחים, לוח מועדים): שורת כותרות ואחריה השורות שיש להן ערך בעמודת המפתח.
   מחזיר null כשהלשונית לא קיימת, ואז האתר משתמש בקבצים שלו. */
function tabRows_(name, keyColumn) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sh) return null;
  var values = sh.getDataRange().getDisplayValues();
  if (!values.length) return null;
  var head = values[0].map(function (h) { return String(h).trim().toLowerCase(); });
  var k = head.indexOf(keyColumn);
  if (k < 0) return null;
  var out = [head];
  for (var r = 1; r < values.length; r++) if (String(values[r][k]).trim()) out.push(values[r]);
  return out;
}

/* ---------------- קוד הכניסה לסגל ---------------- */

function setting_(key) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(TAB_SETTINGS);
  if (!sh) return '';
  var values = sh.getDataRange().getDisplayValues();
  for (var r = 0; r < values.length; r++) if (String(values[r][0]).trim().toLowerCase() === key) return String(values[r][1]).trim();
  return '';
}
function checkAccess_(d) {
  var want = normCode_(setting_('access_code'));
  if (want && normCode_(d.access) !== want) throw new Error('קוד הכניסה לסגל שגוי.');
}

/* ---------------- הזנת פרויקט חדש ---------------- */

/* בדיקת שדות ההצעה. משמש גם הזנה חדשה וגם עריכה */
function projectFields_(d) {
  var f = {
    title: text_(d.title, 200), summary: text_(d.summary, 400), description: text_(d.description, 6000),
    supervisor: text_(d.supervisor, 120), contact_email: text_(d.contact_email, 200),
    type: text_(d.type, 20), topic: text_(d.topic, 60),
    cosupervisor: text_(d.coSupervisor, 120), mentors: text_(d.mentors, 300),
    tasks: text_(d.tasks, 3000), prereq: text_(d.prereq, 3000),
    keywords: list_(d.keywords).slice(0, 12).join(', '), industry: d.industry === true,
    image: text_(d.image, 500)
  };
  var nature = list_(d.nature).filter(function (n) { return NATURES.indexOf(n) > -1; });
  if (!f.title) throw new Error('חסרה כותרת לפרויקט.');
  if (!f.summary) throw new Error('חסר תקציר.');
  if (!f.description) throw new Error('חסר תיאור הפרויקט.');
  if (!f.supervisor) throw new Error('חסר שם המנחה.');
  if (!isEmail_(f.contact_email)) throw new Error('כתובת הדוא״ל של המנחה לא תקינה.');
  if (!f.topic) throw new Error('בחרו נושא.');
  if (TYPES.indexOf(f.type) < 0) throw new Error('בחרו את סוג הפרויקט.');
  if (!nature.length) throw new Error('בחרו את אופי העבודה.');
  if (f.image && !/^https:\/\/[^\s"'<>]+$/i.test(f.image)) throw new Error('הקישור לתמונה צריך להתחיל ב-https://');
  f.nature = nature.join(', ');
  f.team_min = int_(d.team_min, 1, 1, MAX_TEAM_NEW);
  f.team_max = int_(d.team_max, f.team_min, f.team_min, MAX_TEAM_NEW);
  return f;
}

function newProject_(d) {
  checkAccess_(d);
  var f = projectFields_(d), min = f.team_min, max = f.team_max;
  /* פרויקט שכבר תפוס: המנחה מזין את הסטודנטים יחד עם ההצעה */
  var students = d.students instanceof Array && d.students.length ? parseStudents_(d.students) : null;
  if (students && (students.length < min || students.length > max)) {
    throw new Error('הפרויקט מיועד ל' + (min === max ? min : min + '–' + max) + ' סטודנטים, והוזנו ' + students.length + '.');
  }
  var st = students ? studentsText_(students) : { names: '', ids: '', details: '' };
  if (d.image_data) f.image = saveImage_(d.image_data, f.title);   // קובץ שהועלה גובר על קישור

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = sheet_();
    ensureColumns_(sh);
    var head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0], col = headerMap_(head), PREFIX = idPrefix_();
    var ids = sh.getRange(1, col.id + 1, sh.getMaxRows(), 1).getValues();
    var last = 0, top = 0;
    for (var r = 1; r < ids.length; r++) {
      var v = String(ids[r][0]).trim();
      if (!v) continue;
      last = r;
      if (v.indexOf(PREFIX) === 0) { var n = parseInt(v.slice(PREFIX.length), 10); if (n > top) top = n; }
    }
    var id = PREFIX + ('00000' + (top + 1)).slice(-Math.max(ID_DIGITS, String(top + 1).length));
    var code = newCode_();
    var rowIndex = last + 2;                                   // השורה הריקה הראשונה, במספור של הגיליון
    if (rowIndex > sh.getMaxRows()) sh.insertRowAfter(sh.getMaxRows());

    var rec = f;
    rec.approved = false; rec.id = id; rec.code = code;
    rec.slots = 1;                                             // פרויקט חדש מיועד לצוות אחד
    rec.taken = students ? 1 : 0;
    rec.posted = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
    rec.source = 'טופס המנחים';
    rec.students = st.names; rec.students_ids = st.ids; rec.students_details = st.details;
    rec.submitted_at = stamp_(); rec.assigned_at = students ? stamp_() : ''; rec.notes = '';

    var row = head.map(function (h) {
      var k = String(h).trim().toLowerCase();
      return rec.hasOwnProperty(k) ? safe_(rec[k]) : '';
    });
    /* תעודות זהות נשמרות כטקסט, כדי שאפס מוביל לא יימחק */
    sh.getRange(rowIndex, col.students_ids + 1).setNumberFormat('@');
    sh.getRange(rowIndex, 1, 1, row.length).setValues([row]);
    /* מוודאים שתאי הסימון בשורה החדשה הם תיבות סימון ולא הטקסט TRUE/FALSE */
    var checkbox = SpreadsheetApp.newDataValidation().requireCheckbox().build();
    ['approved', 'industry'].forEach(function (k) {
      if (col[k] != null) sh.getRange(rowIndex, col[k] + 1).setDataValidation(checkbox);
    });
    return { ok: true, id: id, code: code, taken: !!students, students: st.names, mailed: mailNewProject_(rec, d.labels), email: rec.contact_email, image: rec.image || '' };
  } finally {
    lock.releaseLock();
  }
}


/* ---------------- מייל אישור למנחה ---------------- */

/* נשלח מהחשבון שפרס את הסקריפט. כישלון בשליחה לא מבטל את ההזנה: ההצעה כבר נשמרה בגיליון,
   והאתר מציג למנחה את המספר והקוד בכל מקרה. מחזיר true אם המייל נשלח. */
function mailNewProject_(rec, labels) {
  try {
    var L = labels && typeof labels === 'object' ? labels : {};
    var lines = [
      'שלום ' + (text_(L.supervisor, 120) || rec.supervisor) + ',',
      '',
      'הצעת הפרויקט שלך התקבלה. היא תופיע באתר הפרויקטים אחרי אישור האחראי האקדמי.',
      '',
      'מספר הפרויקט: ' + rec.id,
      'הקוד האישי של הפרויקט: ' + rec.code,
      '',
      'את הקוד צריך כדי לשבץ סטודנטים, לערוך את ההצעה או לבטל שיבוץ. כדאי לשמור את המייל הזה.',
      'אתר המנחים: ' + MANAGE_URL,
      '',
      '--- הפרטים שהוזנו ---',
      'כותרת: ' + rec.title,
      'תקציר: ' + rec.summary,
      'נושא: ' + (text_(L.topic, 80) || rec.topic),
      'סוג: ' + (text_(L.type, 80) || rec.type),
      'אופי העבודה: ' + (text_(L.nature, 120) || rec.nature),
      'גודל הצוות: ' + (rec.team_max === 1 ? 'סטודנט יחיד' : 'זוג סטודנטים')
    ];
    if (rec.cosupervisor) lines.push('מנחה שותף: ' + rec.cosupervisor);
    if (rec.mentors) lines.push('מנחים נוספים: ' + rec.mentors);
    if (rec.keywords) lines.push('מילות מפתח: ' + rec.keywords);
    if (rec.industry) lines.push('בשיתוף התעשייה: כן');
    if (rec.students) lines.push('סטודנטים משובצים: ' + rec.students);
    lines.push('', 'תיאור:', rec.description);
    if (rec.tasks) lines.push('', 'מה עושים בפועל:', rec.tasks);
    if (rec.prereq) lines.push('', 'מה צריך לדעת מראש:', rec.prereq);
    lines.push('', 'המייל נשלח אוטומטית ממערכת פרויקטי הגמר של הפקולטה להנדסת מכונות.');
    /* גרסת HTML מימין לשמאל: בלי זה תוכנות דואר מציגות את העברית משמאל לימין,
       והמספר והקוד מתערבבים עם הטקסט שסביבם */
    var who = text_(L.supervisor, 120) || rec.supervisor;
    var rows = [
      ['כותרת', rec.title], ['תקציר', rec.summary],
      ['נושא', text_(L.topic, 80) || rec.topic], ['סוג', text_(L.type, 80) || rec.type],
      ['אופי העבודה', text_(L.nature, 120) || rec.nature],
      ['גודל הצוות', rec.team_max === 1 ? 'סטודנט יחיד' : 'זוג סטודנטים'],
      ['מנחה שותף', rec.cosupervisor], ['מנחים נוספים', rec.mentors], ['מילות מפתח', rec.keywords],
      ['בשיתוף התעשייה', rec.industry ? 'כן' : ''], ['סטודנטים משובצים', rec.students],
      ['תיאור', rec.description], ['מה עושים בפועל', rec.tasks], ['מה צריך לדעת מראש', rec.prereq]
    ].filter(function (r) { return r[1]; });
    var td = 'padding:6px 10px;border-bottom:1px solid #e3e6ee;vertical-align:top;text-align:right;';
    var key = 'display:inline-block;direction:ltr;unicode-bidi:embed;font-family:Consolas,monospace;font-size:18px;font-weight:bold;letter-spacing:1px;';
    var html =
      '<div dir="rtl" lang="he" style="direction:rtl;text-align:right;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#1c2333;">' +
        '<p>שלום ' + html_(who) + ',</p>' +
        '<p>הצעת הפרויקט שלך התקבלה. היא תופיע באתר הפרויקטים אחרי אישור האחראי האקדמי.</p>' +
        '<table dir="rtl" cellspacing="0" cellpadding="0" style="direction:rtl;border-collapse:collapse;background:#f3f5fa;margin:12px 0;">' +
          '<tr><td style="padding:10px 14px;text-align:right;">מספר הפרויקט</td><td style="padding:10px 14px;text-align:right;"><span dir="ltr" style="' + key + '">' + html_(rec.id) + '</span></td></tr>' +
          '<tr><td style="padding:10px 14px;text-align:right;">הקוד האישי של הפרויקט</td><td style="padding:10px 14px;text-align:right;"><span dir="ltr" style="' + key + '">' + html_(rec.code) + '</span></td></tr>' +
        '</table>' +
        '<p>את הקוד צריך כדי לשבץ סטודנטים, לערוך את ההצעה או לבטל שיבוץ. כדאי לשמור את המייל הזה.</p>' +
        '<p><a href="' + html_(MANAGE_URL) + '">כניסה לאתר המנחים</a></p>' +
        '<h3 style="font-size:16px;margin:22px 0 6px;">הפרטים שהוזנו</h3>' +
        '<table dir="rtl" cellspacing="0" cellpadding="0" style="direction:rtl;border-collapse:collapse;width:100%;">' +
          rows.map(function (r) {
            return '<tr><td style="' + td + 'white-space:nowrap;color:#5a6478;width:1%;">' + html_(r[0]) + '</td>' +
              '<td dir="auto" style="' + td + '">' + html_(r[1]).replace(/\n/g, '<br>') + '</td></tr>';
          }).join('') +
        '</table>' +
        '<p style="color:#7a8499;font-size:13px;margin-top:22px;">המייל נשלח אוטומטית ממערכת פרויקטי הגמר של הפקולטה להנדסת מכונות.</p>' +
      '</div>';
    MailApp.sendEmail({
      to: rec.contact_email,
      subject: 'פרויקט גמר ' + rec.id + ': ההצעה התקבלה',
      body: lines.join('\n'),
      htmlBody: html,
      name: MAIL_NAME
    });
    return true;
  } catch (err) {
    return false;
  }
}
function html_(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
/* ---------------- פעולות לפי מספר פרויקט וקוד ---------------- */

/* מאתר את שורת הפרויקט ובודק את הקוד. חוסם אחרי ניסיונות כושלים רבים, כדי שאי אפשר יהיה לנחש קוד */
function findProject_(d) {
  var id = text_(d.id, 40).toUpperCase(), code = normCode_(d.code);
  if (!id || !code) throw new Error('חסרים מספר הפרויקט או הקוד.');
  var cache = CacheService.getScriptCache(), failKey = 'fail:' + id;
  var fails = parseInt(cache.get(failKey) || '0', 10);
  if (fails >= 8) throw new Error('יותר מדי ניסיונות שגויים לפרויקט הזה. נסו שוב בעוד שעה או פנו לאחראי האקדמי.');
  var sh = sheet_(), values = sh.getDataRange().getValues(), col = headerMap_(values[0]);
  var r = -1;
  for (var i = 1; i < values.length; i++) if (String(values[i][col.id]).trim().toUpperCase() === id) { r = i; break; }
  var stored = r > -1 ? normCode_(values[r][col.code]) : '';
  if (r < 0 || !stored || stored !== code) {
    cache.put(failKey, String(fails + 1), 3600);
    throw new Error('מספר הפרויקט או הקוד שגויים.');
  }
  return {
    id: id, sh: sh, col: col, r: r, row: values[r],
    get: function (k) { return col[k] == null ? '' : values[r][col[k]]; },
    put: function (k, value) { if (col[k] != null) sh.getRange(r + 1, col[k] + 1).setValue(safe_(value)); }
  };
}

function assignStudents_(d) {
  var students = parseStudents_(d.students);
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var p = findProject_(d);
    var slots = int_(p.get('slots'), 1, 0, 99), taken = int_(p.get('taken'), 0, 0, 99);
    if (taken >= slots) throw new Error('הפרויקט כבר מסומן כמלא. כדי להחליף סטודנטים בטלו קודם את השיבוץ בלשונית "הפרויקטים שלי".');
    var min = int_(p.get('team_min'), 1, 1, MAX_STUDENTS), max = int_(p.get('team_max'), min, min, MAX_STUDENTS);
    if (students.length < min || students.length > max) {
      throw new Error('הפרויקט מיועד ל' + (min === max ? min : min + '–' + max) + ' סטודנטים, והוזנו ' + students.length + '.');
    }
    var st = studentsText_(students);
    var prevNames = String(p.get('students') || '').trim(), prevDetails = String(p.get('students_details') || '').trim();
    var prevIds = String(p.get('students_ids') || '').trim();
    p.put('students', prevNames ? prevNames + '; ' + st.names : st.names);
    p.put('students_details', prevDetails ? prevDetails + '\n\n' + st.details : st.details);
    p.sh.getRange(p.r + 1, p.col.students_ids + 1).setNumberFormat('@');
    p.put('students_ids', prevIds ? prevIds + '; ' + st.ids : st.ids);
    p.put('taken', taken + 1);
    p.put('assigned_at', stamp_());
    return { ok: true, id: p.id, title: String(p.get('title')), students: st.names, full: taken + 1 >= slots };
  } finally {
    lock.releaseLock();
  }
}

function unassign_(d) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var p = findProject_(d);
    p.put('students', ''); p.put('students_ids', ''); p.put('students_details', '');
    p.put('taken', 0); p.put('assigned_at', '');
    appendNote_(p, 'השיבוץ בוטל על ידי המנחה ב-' + stamp_());
    return { ok: true, id: p.id, title: String(p.get('title')) };
  } finally {
    lock.releaseLock();
  }
}

function getProject_(d) {
  var p = findProject_(d);
  function s(k) { return String(p.get(k) == null ? '' : p.get(k)); }
  return {
    ok: true,
    project: {
      id: p.id, title: s('title'), summary: s('summary'), description: s('description'),
      topic: s('topic'), type: s('type'), nature: list_(s('nature')),
      supervisor: s('supervisor'), coSupervisor: s('cosupervisor'), mentors: s('mentors'),
      team_min: int_(p.get('team_min'), 1, 1, MAX_STUDENTS), team_max: int_(p.get('team_max'), 1, 1, MAX_STUDENTS),
      tasks: s('tasks'), prereq: s('prereq'), keywords: s('keywords'), image: s('image'),
      industry: isTrue_(p.get('industry')), contact_email: s('contact_email'),
      approved: isTrue_(p.get('approved')), students: s('students'), taken: int_(p.get('taken'), 0, 0, 99)
    }
  };
}

function updateProject_(d) {
  var f = projectFields_(d);
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    ensureColumns_(sheet_());
    var p = findProject_(d);
    if (d.image_data) f.image = saveImage_(d.image_data, p.id + ' ' + f.title);   // רק אחרי שהקוד נבדק
    Object.keys(f).forEach(function (k) { p.put(k, f[k]); });
    /* הצעה שנערכה חוזרת להמתין לאישור האחראי האקדמי */
    if (p.col.approved != null) p.sh.getRange(p.r + 1, p.col.approved + 1).setValue(false);
    p.put('approved_mail_at', '');                             // אישור מחדש ישלח שוב מייל למנחה
    appendNote_(p, 'נערך על ידי המנחה ב-' + stamp_());
    return { ok: true, id: p.id, title: f.title };
  } finally {
    lock.releaseLock();
  }
}

function appendNote_(p, text) {
  var prev = String(p.get('notes') || '').trim();
  p.put('notes', prev ? prev + '\n' + text : text);
}

/* ---------------- הפרויקטים של מנחה ---------------- */

function myProjects_(d) {
  checkAccess_(d);
  var email = text_(d.email, 200).toLowerCase();
  if (!isEmail_(email)) throw new Error('כתובת הדוא״ל לא תקינה.');
  /* מנחים מהרשימה שזו הכתובת שלהם: גם הפרויקטים שלהם שהוזנו בלי דוא״ל נכללים */
  var keys = {}, sup = tabRows_(TAB_SUPERVISORS, 'key');
  if (sup) {
    var ki = sup[0].indexOf('key'), ei = sup[0].indexOf('email');
    for (var s = 1; s < sup.length; s++) if (ei > -1 && String(sup[s][ei]).trim().toLowerCase() === email) keys[String(sup[s][ki]).trim()] = 1;
  }
  var values = sheet_().getDataRange().getDisplayValues(), col = headerMap_(values[0]), out = [];
  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    if (!row[col.id]) continue;
    var mine = String(row[col.contact_email]).trim().toLowerCase() === email || (col.supervisor != null && keys[String(row[col.supervisor]).trim()]);
    if (!mine) continue;
    out.push({
      id: row[col.id], title: row[col.title], approved: isTrue_(row[col.approved]),
      full: int_(row[col.taken], 0, 0, 99) >= int_(row[col.slots], 1, 0, 99), students: row[col.students]
    });
  }
  return { ok: true, projects: out };
}

/* ---------------- סטודנטים ---------------- */

/* בדיקת פרטי הסטודנטים שהגיעו מהטופס. זורק שגיאה עם הסבר כשמשהו חסר או לא תקין */
function parseStudents_(list) {
  var students = (list instanceof Array ? list : []).map(function (s) {
    return { name: text_(s && s.name, 120), idnum: text_(s && s.idnum, 20), email: text_(s && s.email, 200), phone: text_(s && s.phone, 30) };
  }).filter(function (s) { return s.name || s.idnum || s.email; });
  if (!students.length) throw new Error('הזינו לפחות סטודנט אחד.');
  if (students.length > MAX_STUDENTS) throw new Error('יותר מדי סטודנטים.');
  students.forEach(function (s, i) {
    var n = 'סטודנט ' + (i + 1) + ': ';
    if (!s.name) throw new Error(n + 'חסר שם מלא.');
    if (!/^\d{5,9}$/.test(s.idnum)) throw new Error(n + 'מספר תעודת הזהות לא תקין.');
    if (!isEmail_(s.email)) throw new Error(n + 'כתובת הדוא״ל לא תקינה.');
  });
  return students;
}
/* names מוצג באתר; ids (תעודות זהות, באותו סדר) ו-details נשמרים בגיליון בלבד */
function studentsText_(students) {
  return {
    names: students.map(function (s) { return s.name; }).join(', '),
    ids: students.map(function (s) { return s.idnum; }).join(', '),
    details: students.map(function (s) {
      return s.name + ' | ' + s.email + (s.phone ? ' | ' + s.phone : '');
    }).join('\n')
  };
}

/* ---------------- תפריט בגיליון ---------------- */

function fillMissingCodes() {
  var sh = sheet_(), values = sh.getDataRange().getValues(), col = headerMap_(values[0]), n = 0;
  for (var r = 1; r < values.length; r++) {
    if (String(values[r][col.id]).trim() && !String(values[r][col.code]).trim()) {
      sh.getRange(r + 1, col.code + 1).setValue(newCode_());
      n++;
    }
  }
  SpreadsheetApp.getUi().alert(n ? 'נוצרו קודים ל-' + n + ' פרויקטים.' : 'לכל הפרויקטים כבר יש קוד.');
}

/* ---------------- שכחתי את הקוד ---------------- */

/* שולח את קוד הפרויקט לדוא״ל שרשום עליו בגיליון (ואם אין, לכתובת המנחה מלשונית supervisors).
   התשובה זהה בין אם הפרויקט קיים ובין אם לא, כדי שאי אפשר יהיה לברר דרכה אילו פרויקטים קיימים. */
function forgotCode_(d) {
  var id = text_(d.id, 40).toUpperCase();
  if (!id) throw new Error('חסר מספר הפרויקט.');
  var cache = CacheService.getScriptCache();
  var one = parseInt(cache.get('forgot:' + id) || '0', 10), all = parseInt(cache.get('forgot:all') || '0', 10);
  if (one >= 3 || all >= 40) throw new Error('הקוד כבר נשלח כמה פעמים בשעה האחרונה. בדקו בתיבת הדואר (גם בספאם), או פנו לאחראי האקדמי.');
  cache.put('forgot:' + id, String(one + 1), 3600);
  cache.put('forgot:all', String(all + 1), 3600);

  var values = sheet_().getDataRange().getDisplayValues(), col = headerMap_(values[0]);
  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    if (String(row[col.id]).trim().toUpperCase() !== id) continue;
    var code = String(row[col.code]).trim(), to = String(row[col.contact_email]).trim();
    if (!isEmail_(to) && col.supervisor != null) to = supervisorEmail_(String(row[col.supervisor]).trim());
    if (code && isEmail_(to)) {
      try {
        MailApp.sendEmail({
          to: to,
          subject: 'פרויקט גמר ' + id + ': קוד הפרויקט',
          body: 'קוד הפרויקט ' + id + ' הוא ' + code + '\n' + MANAGE_URL,
          htmlBody: mailShell_(
            '<p>שלום,</p><p>התקבלה בקשה לשחזר את הקוד האישי של הפרויקט <b>' + html_(row[col.title]) + '</b>.</p>' +
            keysTable_(id, code) +
            '<p>אם לא ביקשת את הקוד, אפשר להתעלם מהמייל הזה.</p>' +
            '<p><a href="' + html_(MANAGE_URL) + '">כניסה לאתר המנחים</a></p>'),
          name: MAIL_NAME
        });
      } catch (err) { /* התשובה לא חושפת אם המייל נשלח */ }
    }
    break;
  }
  return { ok: true };
}

function supervisorEmail_(key) {
  var sup = tabRows_(TAB_SUPERVISORS, 'key');
  if (!sup || !key) return '';
  var ki = sup[0].indexOf('key'), ei = sup[0].indexOf('email');
  if (ei < 0) return '';
  for (var s = 1; s < sup.length; s++) if (String(sup[s][ki]).trim() === key) return String(sup[s][ei]).trim();
  return '';
}

/* ---------------- מייל למנחה כשההצעה מאושרת ---------------- */

/* מופעל פעם אחת מהתפריט בגיליון. יוצר טריגר שרץ בכל עריכה בגיליון, בשם מי שהפעיל אותו,
   ולכן המיילים יוצאים מהחשבון שלו. טריגר פשוט (onEdit) לא מורשה לשלוח מייל. */
function installApprovalMail() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'onApprovalEdit') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('onApprovalEdit').forSpreadsheet(ss).onEdit().create();
  ensureColumns_(sheet_());
  SpreadsheetApp.getUi().alert('הופעל. מעכשיו, כשמסמנים approved בשורה של הצעה, המנחה מקבל מייל שהפרויקט אושר.\n\nהמייל נשלח פעם אחת לכל אישור, ורק להצעות שיש להן כתובת בעמודה contact_email.');
}

function onApprovalEdit(e) {
  try {
    if (!e || !e.range) return;
    var sh = e.range.getSheet();
    if (sh.getName() !== TAB) return;
    var head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0], col = headerMap_(head);
    if (col.approved_mail_at == null) return;
    var c0 = e.range.getColumn(), c1 = e.range.getLastColumn(), a = col.approved + 1;
    if (a < c0 || a > c1) return;
    var first = Math.max(2, e.range.getRow()), last = Math.min(e.range.getLastRow(), sh.getLastRow());
    if (last < first || last - first > 200) return;
    var values = sh.getRange(first, 1, last - first + 1, head.length).getValues();
    for (var i = 0; i < values.length; i++) {
      var row = values[i], id = String(row[col.id]).trim(), to = String(row[col.contact_email]).trim();
      if (!id || row[col.approved] !== true || String(row[col.approved_mail_at]).trim() || !isEmail_(to)) continue;
      MailApp.sendEmail({
        to: to,
        subject: 'פרויקט גמר ' + id + ': ההצעה אושרה ומוצגת באתר',
        body: 'הצעת הפרויקט ' + id + ' אושרה ומוצגת באתר: ' + SITE_URL + '#/projects/' + encodeURIComponent(id),
        htmlBody: mailShell_(
          '<p>שלום,</p><p>הצעת הפרויקט <b>' + html_(row[col.title]) + '</b> (<span dir="ltr">' + html_(id) + '</span>) אושרה, והיא מוצגת עכשיו לסטודנטים באתר הפרויקטים.</p>' +
          '<p><a href="' + html_(SITE_URL + '#/projects/' + encodeURIComponent(id)) + '">לעמוד הפרויקט באתר</a></p>' +
          '<p>כשתבחרו סטודנטים, שבצו אותם באתר המנחים עם מספר הפרויקט והקוד האישי שקיבלתם בהזנה. באתר המנחים אפשר גם לערוך את ההצעה, ולשחזר קוד שאבד.</p>' +
          '<p><a href="' + html_(MANAGE_URL) + '">כניסה לאתר המנחים</a></p>'),
        name: MAIL_NAME
      });
      sh.getRange(first + i, col.approved_mail_at + 1).setValue(stamp_());
    }
  } catch (err) {
    console.error(err);
  }
}

/* ---------------- העלאת תמונה ---------------- */

/* שומר תמונה שהמנחה העלה בטופס בתיקייה ב-Drive של החשבון שפרס את הסקריפט, פותח אותה לצפייה
   בקישור, ומחזיר את הקישור (נכתב בעמודה image). הדפדפן כבר הקטין את התמונה והמיר אותה ל-JPEG.
   מזהה התיקייה נשמר בלשונית settings (image_folder_id), ואפשר להחליף אותו שם בתיקייה אחרת. */
function saveImage_(b64, label) {
  var bytes;
  try { bytes = Utilities.base64Decode(String(b64)); } catch (err) { throw new Error('קובץ התמונה לא תקין.'); }
  if (bytes.length > MAX_IMAGE_BYTES) throw new Error('התמונה גדולה מדי.');
  /* רק JPEG: שלושת הבתים הראשונים הם FF D8 FF (ב-Apps Script בתים הם מספרים מסומנים) */
  if (bytes.length < 100 || (bytes[0] & 255) !== 0xFF || (bytes[1] & 255) !== 0xD8 || (bytes[2] & 255) !== 0xFF) throw new Error('קובץ התמונה לא תקין.');
  try {
    var folder = null, folderId = setting_('image_folder_id');
    if (folderId) { try { folder = DriveApp.getFolderById(folderId); } catch (err) { folder = null; } }
    if (!folder) {
      folder = DriveApp.createFolder(IMAGE_FOLDER);
      setSetting_('image_folder_id', folder.getId());
    }
    var name = String(label || 'project').replace(/[\\\/:*?"<>|\n]/g, ' ').slice(0, 80) + ' ' + stamp_().replace(':', '.') + '.jpg';
    var file = folder.createFile(Utilities.newBlob(bytes, 'image/jpeg', name));
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    return 'https://drive.google.com/file/d/' + file.getId() + '/view';
  } catch (err) {
    throw new Error('העלאת התמונה נכשלה. אפשר לשלוח את ההצעה בלי תמונה, או להדביק קישור לתמונה במקום קובץ.');
  }
}

/* מהתפריט בגיליון: מוודא שלסקריפט יש הרשאת Drive ושתיקיית התמונות קיימת.
   ההרצה הראשונה היא שפותחת את חלון ההרשאות של Google. */
function checkImageFolder() {
  var folder = null, folderId = setting_('image_folder_id');
  if (folderId) { try { folder = DriveApp.getFolderById(folderId); } catch (err) { folder = null; } }
  if (!folder) { folder = DriveApp.createFolder(IMAGE_FOLDER); setSetting_('image_folder_id', folder.getId()); }
  SpreadsheetApp.getUi().alert('הרשאת Drive תקינה.\n\nהתמונות נשמרות בתיקייה "' + folder.getName() + '":\n' + folder.getUrl());
}

/* ---------------- פתיחת שנה חדשה ---------------- */

/* מהתפריט בגיליון. מעתיק את לשונית projects ללשונית ארכיון, מרוקן אותה, וקובע תחילית חדשה
   למספרי הפרויקטים. שום דבר לא נמחק: כל השורות נשארות בלשונית הארכיון, שהאתר לא קורא. */
function startNewYear() {
  var ui = SpreadsheetApp.getUi(), ss = SpreadsheetApp.getActiveSpreadsheet(), sh = sheet_();
  var oldPrefix = idPrefix_(), rows = Math.max(0, sh.getLastRow() - 1);
  var m = /^(.*?)(\d+)-$/.exec(oldPrefix);
  var suggest = m ? m[1] + ('000' + (parseInt(m[2], 10) + 1)).slice(-m[2].length) + '-' : oldPrefix;
  var ask = ui.prompt('פתיחת שנה חדשה',
    'בלשונית projects יש ' + rows + ' שורות. הן יועברו ללשונית ארכיון, והלשונית projects תתרוקן.\n' +
    'האתר יציג רשימה ריקה עד שיאושרו הצעות חדשות.\n\n' +
    'התחילית הנוכחית של מספרי הפרויקטים: ' + oldPrefix + '\nהקלידו את התחילית לשנה החדשה (למשל ' + suggest + '):',
    ui.ButtonSet.OK_CANCEL);
  if (ask.getSelectedButton() !== ui.Button.OK) return;
  var prefix = String(ask.getResponseText()).trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9-]{0,10}-$/.test(prefix)) { ui.alert('תחילית לא תקינה. היא צריכה להכיל אותיות לטיניות, ספרות ומקפים, ולהסתיים במקף. למשל ' + suggest); return; }
  if (prefix === oldPrefix) { ui.alert('התחילית החדשה זהה לנוכחית. לא בוצע שינוי.'); return; }
  var sure = ui.alert('לאשר?', 'להעביר ' + rows + ' שורות לארכיון ולהתחיל למספר מ-' + prefix + '001?', ui.ButtonSet.YES_NO);
  if (sure !== ui.Button.YES) return;

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var name = 'archive ' + oldPrefix.replace(/-+$/, '');
    if (ss.getSheetByName(name)) name += ' ' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH.mm');
    var copy = sh.copyTo(ss).setName(name);
    ss.setActiveSheet(copy); ss.moveActiveSheet(ss.getNumSheets());
    /* מרוקנים רק אחרי שווידאנו שההעתק שלם */
    if (copy.getLastRow() !== sh.getLastRow() || copy.getLastColumn() !== sh.getLastColumn()) {
      throw new Error('ההעתקה לארכיון לא הושלמה. הלשונית projects לא שונתה.');
    }
    if (sh.getMaxRows() > 1) sh.getRange(2, 1, sh.getMaxRows() - 1, sh.getMaxColumns()).clearContent();
    setSetting_('id_prefix', prefix);
    ss.setActiveSheet(sh);
    ui.alert('בוצע. ' + rows + ' שורות נשמרו בלשונית "' + name + '", והפרויקט הבא יקבל את המספר ' + prefix + '001.');
  } catch (err) {
    ui.alert('הפעולה נכשלה: ' + (err.message || err));
  } finally {
    lock.releaseLock();
  }
}

/* התחילית של מספרי הפרויקטים החדשים: מלשונית settings (id_prefix), ואם אין, ברירת המחדל שבראש הקובץ */
function idPrefix_() {
  var p = setting_('id_prefix').toUpperCase();
  return /^[A-Z0-9][A-Z0-9-]{0,10}-$/.test(p) ? p : ID_PREFIX;
}
function setSetting_(key, value) {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName(TAB_SETTINGS) || ss.insertSheet(TAB_SETTINGS);
  var values = sh.getDataRange().getDisplayValues();
  for (var r = 0; r < values.length; r++) {
    if (String(values[r][0]).trim().toLowerCase() === key) { sh.getRange(r + 1, 2).setValue(value); return; }
  }
  sh.appendRow([key, value]);
}

/* עמודות שנוספו אחרי הקמת הגיליון נוצרות אוטומטית בסוף שורת הכותרות */
function ensureColumns_(sh) {
  var head = sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getValues()[0].map(function (h) { return String(h).trim().toLowerCase(); });
  EXTRA_COLUMNS.forEach(function (k) {
    if (head.indexOf(k) > -1) return;
    var c = sh.getLastColumn() + 1;
    if (c > sh.getMaxColumns()) sh.insertColumnAfter(sh.getMaxColumns());
    sh.getRange(1, c).setValue(k);
    head.push(k);
  });
}

/* מעטפת משותפת למיילים: עברית מימין לשמאל */
function mailShell_(inner) {
  return '<div dir="rtl" lang="he" style="direction:rtl;text-align:right;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#1c2333;">' + inner +
    '<p style="color:#7a8499;font-size:13px;margin-top:22px;">המייל נשלח אוטומטית ממערכת פרויקטי הגמר של הפקולטה להנדסת מכונות.</p></div>';
}
function keysTable_(id, code) {
  var key = 'display:inline-block;direction:ltr;unicode-bidi:embed;font-family:Consolas,monospace;font-size:18px;font-weight:bold;letter-spacing:1px;';
  var td = 'padding:10px 14px;text-align:right;';
  return '<table dir="rtl" cellspacing="0" cellpadding="0" style="direction:rtl;border-collapse:collapse;background:#f3f5fa;margin:12px 0;">' +
    '<tr><td style="' + td + '">מספר הפרויקט</td><td style="' + td + '"><span dir="ltr" style="' + key + '">' + html_(id) + '</span></td></tr>' +
    '<tr><td style="' + td + '">הקוד האישי של הפרויקט</td><td style="' + td + '"><span dir="ltr" style="' + key + '">' + html_(code) + '</span></td></tr></table>';
}

/* ---------------- עזרים ---------------- */

function sheet_() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(TAB);
  if (!sh) throw new Error('לא נמצאה לשונית בשם ' + TAB + '.');
  return sh;
}
function headerMap_(head) {
  var col = {};
  head.forEach(function (h, i) { var k = String(h).trim().toLowerCase(); if (k) col[k] = i; });
  REQUIRED_COLUMNS.forEach(function (k) { if (col[k] == null) throw new Error('בגיליון חסרה העמודה ' + k + '.'); });
  return col;
}
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function isTrue_(v) { return v === true || /^(true|yes|1|כן)$/i.test(String(v).trim()); }
function isEmail_(s) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s); }
function text_(v, max) { return String(v == null ? '' : v).replace(/\r\n?/g, '\n').trim().slice(0, max); }
function list_(v) {
  var a = v instanceof Array ? v : String(v == null ? '' : v).split(/[,;\n]/);
  return a.map(function (s) { return String(s).trim().slice(0, 60); }).filter(String);
}
function int_(v, dflt, lo, hi) {
  var n = parseInt(v, 10);
  if (isNaN(n)) n = dflt;
  return Math.max(lo, Math.min(hi, n));
}
function stamp_() { return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm'); }
/* טקסט שמתחיל בסימן של נוסחה נכתב כטקסט, כדי שלא יורץ בגיליון */
function safe_(v) { return typeof v === 'string' && /^[=+\-@\t]/.test(v) ? "'" + v : v; }
function normCode_(v) { return String(v == null ? '' : v).toUpperCase().replace(/[^A-Z0-9]/g, ''); }
function newCode_() {
  var abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', s = '';
  for (var i = 0; i < 8; i++) s += abc.charAt(Math.floor(Math.random() * abc.length));
  return s.slice(0, 4) + '-' + s.slice(4);
}
