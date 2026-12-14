/**
 * FormFlow backups → your own Google Drive.
 *
 * PASTE THIS INTO APPS SCRIPT (script.google.com → New project), change the
 * two lines marked CHANGE ME, then Deploy → New deployment → Web app:
 *     Execute as:      Me
 *     Who has access:  Anyone
 * Copy the /exec URL it gives you into FF_BACKUP_WEBHOOK on your host, and the
 * same secret into FF_BACKUP_TOKEN.
 *
 * Why this shape: the app never holds a Google token, so there is no Drive
 * scope to get verified, no 7-day refresh-token cliff, and no 100-user cap.
 * The credential is one shared secret you can change whenever you like.
 *
 * The file lands in a folder called "FormFlow Backups" and Google Drive's own
 * version history means an older copy is always one click away.
 */

var SECRET = 'CHANGE ME to a long random string';   // must equal FF_BACKUP_TOKEN
var FOLDER = 'FormFlow Backups';                     // CHANGE ME if you like
var MAX_BYTES = 5 * 1024 * 1024;                     // refuse anything bigger

function doPost(e) {
  try {
    var body = JSON.parse(e.postData.contents);
    // Apps Script cannot read request headers, so the secret rides in the body.
    if (!SECRET || body.secret !== SECRET) {
      return json({ ok: false, error: 'Bad or missing secret' });
    }
    if (!body.name || !body.data) {
      return json({ ok: false, error: 'Expected {name, data}' });
    }
    // A filename is used as-is on Drive, so keep it boring: no slashes.
    var name = String(body.name).replace(/[^A-Za-z0-9._-]/g, '-').slice(0, 120);
    if (!/\.json$/.test(name)) name += '.json';

    var bytes = Utilities.base64Decode(body.data);
    if (bytes.length > MAX_BYTES) {
      return json({ ok: false, error: 'Snapshot is larger than ' + MAX_BYTES + ' bytes' });
    }
    var blob = Utilities.newBlob(bytes, 'application/json', name);

    var folder = existingFolder() || DriveApp.createFolder(FOLDER);
    var file = folder.createFile(blob);

    // Keep the newest 30; old ones are deleted, so the folder cannot grow forever.
    var all = [];
    var it = folder.getFiles();
    while (it.hasNext()) all.push(it.next());
    all.sort(function (a, b) { return b.getDateCreated() - a.getDateCreated(); });
    for (var i = 30; i < all.length; i++) {
      try { all[i].setTrashed(true); } catch (err) {}
    }

    return json({ ok: true, file: name, bytes: bytes.length, id: file.getId() });
  } catch (err) {
    return json({ ok: false, error: String(err) });
  }
}

/** Something to open in a browser, so you can check the URL is live. */
function doGet() {
  var folder = existingFolder();
  var count = 0;
  if (folder) {
    var it = folder.getFiles();
    while (it.hasNext()) { it.next(); count++; }
  }
  return json({ ok: true, service: 'FormFlow backups', folder: FOLDER, files: count });
}

function existingFolder() {
  var it = DriveApp.getFoldersByName(FOLDER);
  return it.hasNext() ? it.next() : null;
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * OPTIONAL — turn on "Restore last backup" from the folder itself.
 * In the Apps Script editor, run once: createDailyTrigger
 * That makes a dated copy every night even if the app never calls in, so the
 * backups survive the app being deleted by accident.
 */
function createDailyTrigger() {
  ScriptApp.newTrigger('doGet').timeBased().everyDays(1).atHour(2).create();
}
