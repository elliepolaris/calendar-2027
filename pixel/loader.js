// Pixel calendar. Paste this into a new script in Scriptable.
// It loads the calendar from BASE, so later changes need no new paste.
const BASE = "https://elliepolaris.github.io/calendar-2027/pixel/";
const files = FileManager.local();
const code = files.joinPath(files.documentsDirectory(), "pixel-calendar-code.js");
const fresh = files.fileExists(code) && Date.now() - files.modificationDate(code).getTime() < 3600000;
if (!config.runsInWidget || !fresh) {
  try {
    const request = new Request(BASE + "widget.js?t=" + Date.now());
    request.timeoutInterval = 10;
    const text = await request.loadString();
    if (request.response.statusCode === 200 && text.includes("module.exports")) files.writeString(code, text);
  } catch (error) {
    console.log("Offline, using the saved copy: " + error);
  }
}
await importModule("pixel-calendar-code").run(BASE);
Script.complete();
