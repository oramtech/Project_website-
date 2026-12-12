/**
 * ההערה הבאה מגבילה את ההרשאה של הסקריפט לגיליון הזה בלבד,
 * במקום לכל הגיליונות שבחשבון. אין למחוק אותה.
 * @OnlyCurrentDoc
 */

/* ------------------------------------------------------------------
   פרויקטי גמר: השרת של האתר (Google Apps Script)

   הסקריפט הזה הוא החיבור היחיד בין האתרים לגיליון. הגיליון עצמו נשאר
   פרטי; האתרים פונים רק לכתובת של הסקריפט.

     GET                       רשימת הפרויקטים המאושרים, בלי קודים ובלי
                               פרטי הקשר של הסטודנטים. משמש את האתר הראשי.
     POST {action:"new"}       מנחה מזין הצעה חדשה. נוספת שורה לא מאושרת,
                               ומוחזרים מספר הפרויקט והקוד האישי.
     POST {action:"assign"}    מנחה מזין את הסטודנטים שקיבלו את הפרויקט.
                               נדרשים מספר הפרויקט והקוד.

   התקנה: בגיליון, Extensions ← Apps Script, מדביקים את הקובץ הזה,
   Deploy ← New deployment ← Web app, Execute as: Me, Who has access: Anyone.
   את הכתובת שמתקבלת (מסתיימת ב-/exec) כותבים ב-api שב-data/site.js.
   אחרי כל שינוי בקוד: Deploy ← Manage deployments ← Edit ← New version.
------------------------------------------------------------------- */

var TAB = 'projects';
var ID_PREFIX = 'ME-27-';      // התחילית של מספרי הפרויקטים החדשים
var ID_DIGITS = 3;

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

function doGet() {
  try {
    return json_({ ok: true, rows: publicRows_() });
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

/* ---------------- הזנת פרויקט חדש ---------------- */

function newProject_(d) {
  var title = text_(d.title, 200), summary = text_(d.summary, 400), description = text_(d.description, 6000);
  var supervisor = text_(d.supervisor, 120), email = text_(d.contact_email, 200);
  var type = text_(d.type, 20), topic = text_(d.topic, 60);
  var nature = list_(d.nature).filter(function (n) { return NATURES.indexOf(n) > -1; });
  if (!title) throw new Error('חסרה כותרת לפרויקט.');
  if (!summary) throw new Error('חסר תקציר.');
  if (!description) throw new Error('חסר תיאור הפרויקט.');
  if (!supervisor) throw new Error('חסר שם המנחה.');
  if (!isEmail_(email)) throw new Error('כתובת הדוא״ל של המנחה לא תקינה.');
  if (!topic) throw new Error('בחרו נושא.');
  if (TYPES.indexOf(type) < 0) throw new Error('בחרו את סוג הפרויקט.');
  if (!nature.length) throw new Error('בחרו את אופי העבודה.');
  var min = int_(d.team_min, 1, 1, MAX_TEAM_NEW), max = int_(d.team_max, min, min, MAX_TEAM_NEW);
  var slots = 1;                                             // פרויקט חדש מיועד לצוות אחד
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

    var rec = {
      approved: false, id: id, title: title, summary: summary, description: description,
      topic: topic, type: type, nature: nature.join(', '), supervisor: supervisor,
      cosupervisor: text_(d.coSupervisor, 120), mentors: text_(d.mentors, 300),
      team_min: min, team_max: max, slots: slots, taken: students ? 1 : 0,
      tasks: text_(d.tasks, 3000), prereq: text_(d.prereq, 3000),
      keywords: list_(d.keywords).slice(0, 12).join(', '), industry: d.industry === true,
      posted: Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd'),
      source: 'טופס המנחים', students: st.names, code: code, contact_email: email,
      students_ids: st.ids, students_details: st.details, submitted_at: stamp_(), assigned_at: students ? stamp_() : '', notes: ''
    };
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
    return { ok: true, id: id, code: code, taken: !!students, students: st.names };
  } finally {
    lock.releaseLock();
  }
}

/* ---------------- שיבוץ סטודנטים ---------------- */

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

function assignStudents_(d) {
  var id = text_(d.id, 40).toUpperCase(), code = normCode_(d.code);
  if (!id || !code) throw new Error('חסרים מספר הפרויקט או הקוד.');
  var students = parseStudents_(d.students);

  /* חסימה אחרי ניסיונות כושלים רבים, כדי שאי אפשר יהיה לנחש קוד */
  var cache = CacheService.getScriptCache(), failKey = 'fail:' + id;
  var fails = parseInt(cache.get(failKey) || '0', 10);
  if (fails >= 8) throw new Error('יותר מדי ניסיונות שגויים לפרויקט הזה. נסו שוב בעוד שעה או פנו לאחראי האקדמי.');

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = sheet_(), values = sh.getDataRange().getValues(), col = headerMap_(values[0]);
    var r = -1;
    for (var i = 1; i < values.length; i++) if (String(values[i][col.id]).trim().toUpperCase() === id) { r = i; break; }
    var stored = r > -1 ? normCode_(values[r][col.code]) : '';
    if (r < 0 || !stored || stored !== code) {
      cache.put(failKey, String(fails + 1), 3600);
      throw new Error('מספר הפרויקט או הקוד שגויים.');
    }
    var row = values[r];
    var slots = int_(row[col.slots], 1, 0, 99), taken = int_(row[col.taken], 0, 0, 99);
    if (taken >= slots) throw new Error('הפרויקט כבר מסומן כמלא. לתיקון או להחלפת סטודנטים פנו לאחראי האקדמי.');
    var min = col.team_min != null ? int_(row[col.team_min], 1, 1, MAX_STUDENTS) : 1;
    var max = col.team_max != null ? int_(row[col.team_max], min, min, MAX_STUDENTS) : MAX_STUDENTS;
    if (students.length < min || students.length > max) {
      throw new Error('הפרויקט מיועד ל' + (min === max ? min : min + '–' + max) + ' סטודנטים, והוזנו ' + students.length + '.');
    }

    var st = studentsText_(students), names = st.names, details = st.details;
    var prevNames = String(row[col.students] || '').trim(), prevDetails = String(row[col.students_details] || '').trim();
    function put(key, value) { sh.getRange(r + 1, col[key] + 1).setValue(safe_(value)); }
    put('students', prevNames ? prevNames + '; ' + names : names);
    put('students_details', prevDetails ? prevDetails + '\n\n' + details : details);
    var prevIds = String(row[col.students_ids] || '').trim();
    sh.getRange(r + 1, col.students_ids + 1).setNumberFormat('@');
    put('students_ids', prevIds ? prevIds + '; ' + st.ids : st.ids);
    put('taken', taken + 1);
    put('assigned_at', stamp_());
    return { ok: true, id: id, title: String(row[col.title]), students: names, full: taken + 1 >= slots };
  } finally {
    lock.releaseLock();
  }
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
