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

   אחרי הזנת הצעה נשלח למנחה מייל עם הפרטים, מספר הפרויקט והקוד (דורש הרשאת שליחת מייל).

   לשוניות בגיליון: projects (חובה), supervisors, schedule, settings.
   קוד הכניסה לסגל: בלשונית settings, בשורה access_code. תא ריק = פתוח לכולם.

   התקנה: בגיליון, Extensions ← Apps Script, מדביקים את הקובץ הזה,
   Deploy ← New deployment ← Web app, Execute as: Me, Who has access: Anyone.
   את הכתובת שמתקבלת (מסתיימת ב-/exec) כותבים ב-api שב-data/site.js.
   אחרי כל שינוי בקוד: Deploy ← Manage deployments ← Edit ← New version.
------------------------------------------------------------------- */

var TAB = 'projects';
var TAB_SUPERVISORS = 'supervisors';
var TAB_SCHEDULE = 'schedule';
var TAB_SETTINGS = 'settings';
var ID_PREFIX = 'ME-27-';      // התחילית של מספרי הפרויקטים החדשים
var ID_DIGITS = 3;
var MANAGE_URL = 'https://oramtech.github.io/Project_website-/manage/';   // הקישור לאתר המנחים, מופיע במייל האישור

/* העמודות שהאתר הראשי מקבל. כל עמודה אחרת נשארת בגיליון בלבד.
   contact_email הוא הדוא״ל של המנחה: האתר צריך אותו כדי שמועמדות תישלח ישירות למנחה. */
var PUBLIC_COLUMNS = ['id', 'title', 'summary', 'description', 'topic', 'type', 'nature',
  'supervisor', 'cosupervisor', 'mentors', 'team_min', 'team_max', 'slots', 'taken',
  'tasks', 'prereq', 'keywords', 'industry', 'posted', 'students', 'contact_email'];

var REQUIRED_COLUMNS = ['approved', 'id', 'title', 'slots', 'taken', 'students', 'code',
  'contact_email', 'students_ids', 'students_details', 'submitted_at', 'assigned_at'];

var TYPES = ['eng', 'research', 'npd'];
var NATURES = ['experimental', 'computational', 'build'];
var MAX_STUDENTS = 2;       // גודל הצוות המרבי בשיבוץ
var MAX_TEAM_NEW = 2;       // גודל הצוות המרבי בפרויקט חדש

/* ---------------- נקודות הכניסה ---------------- */

function doGet(e) {
  try {
    var out = { ok: true, supervisors: tabRows_(TAB_SUPERVISORS, 'key'), schedule: tabRows_(TAB_SCHEDULE, 'id') };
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
    return json_({ ok: false, error: 'פעולה לא מוכרת.' });
  } catch (err) {
    return json_({ ok: false, error: String(err.message || err) });
  }
}

function onOpen() {
  SpreadsheetApp.getUi().createMenu('פרויקטי גמר')
    .addItem('יצירת קודים לפרויקטים שאין להם קוד', 'fillMissingCodes')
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
    keywords: list_(d.keywords).slice(0, 12).join(', '), industry: d.industry === true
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

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = sheet_(), head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0], col = headerMap_(head);
    var ids = sh.getRange(1, col.id + 1, sh.getMaxRows(), 1).getValues();
    var last = 0, top = 0;
    for (var r = 1; r < ids.length; r++) {
      var v = String(ids[r][0]).trim();
      if (!v) continue;
      last = r;
      if (v.indexOf(ID_PREFIX) === 0) { var n = parseInt(v.slice(ID_PREFIX.length), 10); if (n > top) top = n; }
    }
    var id = ID_PREFIX + ('00000' + (top + 1)).slice(-Math.max(ID_DIGITS, String(top + 1).length));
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
    return { ok: true, id: id, code: code, taken: !!students, students: st.names, mailed: mailNewProject_(rec, d.labels), email: rec.contact_email };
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
      name: 'פרויקטי גמר, הנדסת מכונות'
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
      tasks: s('tasks'), prereq: s('prereq'), keywords: s('keywords'),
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
    var p = findProject_(d);
    Object.keys(f).forEach(function (k) { p.put(k, f[k]); });
    /* הצעה שנערכה חוזרת להמתין לאישור האחראי האקדמי */
    if (p.col.approved != null) p.sh.getRange(p.r + 1, p.col.approved + 1).setValue(false);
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
