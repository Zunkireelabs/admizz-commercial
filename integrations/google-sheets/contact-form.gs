/**
 * Admizz site forms → Google Sheet + email copy.
 *   - /contact/ enquiries  → "Submissions" tab
 *   - /careers/ applications (form=careers) → "Applications" tab; the CV, if
 *     attached, is saved to a private Drive folder and attached to the email.
 *
 * Paste this into the Apps Script editor of the Google Sheet that should
 * collect submissions (Extensions → Apps Script), then deploy it as a web app.
 * Setup steps: integrations/google-sheets/README.md
 *
 * Each valid submission:
 *   1. appends one row to the "Submissions" tab (created on first run), and
 *   2. emails a copy to NOTIFY_EMAIL, with Reply-To set to the sender.
 */

// ---- Settings -------------------------------------------------------------
// Replace with the inbox that should receive submissions, in the Apps Script
// editor only. Keep the real address out of this public repo.
var NOTIFY_EMAIL = 'you@example.com';
var SHEET_NAME = 'Submissions';
var HEADERS = ['Submitted at', 'Full name', 'Email', 'Phone', 'Topic', 'Message', 'Page'];

// Topic ids the site sends → readable labels (mirrors topicLabel() on /contact/).
var TOPICS = {
  general: 'General enquiry',
  academy: 'Admizz Academy',
  education: 'Admizz Education',
  workforce: 'Admizz Workforce Solutions'
};

var MAX_LEN = { name: 200, email: 254, phone: 40, topic: 40, message: 5000, page: 300 };

// ---- Careers ----
var APP_SHEET_NAME = 'Applications';
var APP_HEADERS = ['Submitted at', 'Team', 'Full name', 'Email', 'Phone', 'Role', 'Message', 'CV', 'Page'];
var CV_FOLDER_NAME = 'Admizz — Career application CVs';
var CV_MAX_BYTES = 5 * 1024 * 1024;
var CV_TYPES = {
  'pdf': 'application/pdf',
  'doc': 'application/msword',
  'docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
};
var TEAMS = {
  academy: 'Admizz Academy',
  education: 'Admizz Education',
  workforce: 'Admizz Workforce Solutions',
  general: 'General application'
};

// ---------------------------------------------------------------------------

function doPost(e) {
  try {
    var p = (e && e.parameter) || {};

    // Honeypot: real visitors never see or fill this field; bots often do.
    // Pretend success so the bot learns nothing.
    if (p.website) return json_({ ok: true });

    if (p.form === 'careers') return handleCareers_(p);

    var data = {
      name: clean_(p.name, MAX_LEN.name),
      email: clean_(p.email, MAX_LEN.email),
      phone: clean_(p.phone, MAX_LEN.phone),
      topic: clean_(p.topic, MAX_LEN.topic),
      message: clean_(p.message, MAX_LEN.message),
      page: clean_(p.page, MAX_LEN.page)
    };

    // Same rules as the client-side validation — never trust the browser alone.
    if (!data.name || !data.message || !TOPICS[data.topic] ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
      return json_({ ok: false, error: 'invalid' });
    }

    var topicLabel = TOPICS[data.topic];
    var submittedAt = new Date();

    // Lock so two simultaneous submissions can't collide on the same row.
    var lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      var sheet = getSheet_();
      sheet.appendRow([
        submittedAt,
        safeCell_(data.name),
        safeCell_(data.email),
        safeCell_(data.phone),
        topicLabel,
        safeCell_(data.message),
        safeCell_(data.page)
      ]);
    } finally {
      lock.releaseLock();
    }

    MailApp.sendEmail({
      to: NOTIFY_EMAIL,
      replyTo: data.email,
      subject: 'New Admizz enquiry — ' + topicLabel + ' — ' + data.name,
      body: [
        'New message from the admizz.com contact form.',
        '',
        'Name:    ' + data.name,
        'Email:   ' + data.email,
        'Phone:   ' + (data.phone || '—'),
        'Topic:   ' + topicLabel,
        'Sent:    ' + submittedAt.toString(),
        'Page:    ' + (data.page || '—'),
        '',
        'Message:',
        data.message,
        '',
        '—',
        'Saved to: ' + SpreadsheetApp.getActiveSpreadsheet().getUrl(),
        'Reply to this email to answer the sender directly.'
      ].join('\n')
    });

    return json_({ ok: true });
  } catch (err) {
    console.error(err);
    return json_({ ok: false, error: 'server' });
  }
}

// Visiting the web-app URL in a browser just confirms it's deployed.
function doGet() {
  return json_({ ok: true, service: 'admizz-contact-form' });
}

function getSheet_(name, headers) {
  name = name || SHEET_NAME;
  headers = headers || HEADERS;
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.appendRow(headers);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

// ---- Careers applications ------------------------------------------------
function handleCareers_(p) {
  var d = {
    team: clean_(p.business, 40),
    name: clean_(p.name, MAX_LEN.name),
    email: clean_(p.email, MAX_LEN.email),
    phone: clean_(p.phone, MAX_LEN.phone),
    role: clean_(p.role, 200),
    message: clean_(p.message, MAX_LEN.message),
    page: clean_(p.page, MAX_LEN.page)
  };
  if (!TEAMS[d.team] || !d.name || !d.role || !d.message ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) {
    return json_({ ok: false, error: 'invalid' });
  }

  // CV (optional). Checked again here — extension + size — never trusting the browser.
  var cvBlob = null;
  if (p.cvData) {
    var cvName = clean_(p.cvName, 150);
    var ext = ((cvName.match(/\.([a-z0-9]+)$/i) || [])[1] || '').toLowerCase();
    if (!CV_TYPES[ext]) return json_({ ok: false, error: 'cv_type' });
    var bytes = Utilities.base64Decode(p.cvData);
    if (bytes.length > CV_MAX_BYTES) return json_({ ok: false, error: 'cv_size' });
    cvBlob = Utilities.newBlob(bytes, CV_TYPES[ext], d.name.replace(/[\\/:*?"<>|]+/g, '_') + ' — CV.' + ext);
  }

  var teamLabel = TEAMS[d.team];
  var submittedAt = new Date();
  var cvUrl = '';
  if (cvBlob) {
    // Private by default: only the script owner can open these files.
    var file = getCvFolder_().createFile(cvBlob);
    file.setDescription(teamLabel + ' — ' + d.email + ' — ' + submittedAt.toISOString());
    cvUrl = file.getUrl();
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    getSheet_(APP_SHEET_NAME, APP_HEADERS).appendRow([
      submittedAt, teamLabel, safeCell_(d.name), safeCell_(d.email), safeCell_(d.phone),
      safeCell_(d.role), safeCell_(d.message), cvUrl, safeCell_(d.page)
    ]);
  } finally {
    lock.releaseLock();
  }

  var mail = {
    to: NOTIFY_EMAIL,
    replyTo: d.email,
    subject: 'New application — ' + teamLabel + ' — ' + d.name + ' (' + d.role + ')',
    body: [
      'New application from the admizz.com careers page.',
      '',
      'Team:   ' + teamLabel,
      'Role:   ' + d.role,
      'Name:   ' + d.name,
      'Email:  ' + d.email,
      'Phone:  ' + (d.phone || '—'),
      'CV:     ' + (cvUrl || 'not attached'),
      'Sent:   ' + submittedAt.toString(),
      '',
      'Message:',
      d.message,
      '',
      '—',
      'Saved to: ' + SpreadsheetApp.getActiveSpreadsheet().getUrl(),
      'Reply to this email to answer the applicant directly.'
    ].join('\n')
  };
  if (cvBlob) mail.attachments = [cvBlob];
  MailApp.sendEmail(mail);

  return json_({ ok: true });
}

function getCvFolder_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('CV_FOLDER_ID');
  if (id) {
    try { return DriveApp.getFolderById(id); } catch (e) { /* deleted — recreate */ }
  }
  var folder = DriveApp.createFolder(CV_FOLDER_NAME);
  props.setProperty('CV_FOLDER_ID', folder.getId());
  return folder;
}

function clean_(v, max) {
  return String(v == null ? '' : v).trim().slice(0, max);
}

// Stop spreadsheet formula injection: a value starting with = + - @ would
// otherwise be evaluated as a formula when the sheet opens.
function safeCell_(v) {
  return /^[=+\-@\t\r]/.test(v) ? "'" + v : v;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * Run once after adding the careers code: grants the new Drive permission
 * and sends a test application (with a tiny test "CV") to your inbox.
 */
function testApplication() {
  var res = doPost({ parameter: {
    form: 'careers',
    business: 'education',
    name: 'Test Applicant',
    email: 'test@example.com',
    role: 'Counsellor',
    message: 'Test application from the Apps Script editor.',
    page: '/careers/',
    cvName: 'test-cv.pdf',
    cvData: Utilities.base64Encode('%PDF-1.4 test')
  }});
  console.log(res.getContent());
}

/**
 * Run this once from the editor (select it, press Run) to grant permissions
 * and send yourself a test row + email before going live.
 */
function testSubmission() {
  var res = doPost({ parameter: {
    name: 'Test Person',
    email: 'test@example.com',
    phone: '',
    topic: 'general',
    message: 'Test submission from the Apps Script editor.',
    page: '/contact/'
  }});
  console.log(res.getContent());
}
