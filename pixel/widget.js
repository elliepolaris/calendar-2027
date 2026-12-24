// The pixel calendar widget, loaded by loader.js in Scriptable.
// Each picture already holds the date, character and message. The phone adds the live clock and the arrow buttons on top.
// Before the first day (see info.json) it shows the countdown tower, from info.countdown on, and before that sample days only.

// Picture size in points, and the row of live parts on it, left to right. Numbers are gaps; null is a gap that stretches.
// The row is measured from the right edge, so a wrong guess of the widget's size moves the parts very little.
const SLOTS = {
  small: { key: "s", size: [170, 170], bottom: 11, row: [null, "clock", null], clock: [94, 32], font: 17 },
  medium: { key: "m", size: [364, 170], arrow: 36, prev: [263, 19], next: [304, 19], split: [242, 301.5, 62] },
  large: { key: "l", size: [364, 382], top: 12, row: [12, "prev", null, "clock", 18, "next", 12], arrow: 42, clock: [94, 34], font: 16 },
};
// Widget sizes by iPhone screen height, from Apple's Human Interface Guidelines (844 and 874 measured on a Home Screen): [small, medium width, large height].
const PHONES = { 874: [161, 345, 360], 932: [170, 364, 382], 926: [170, 364, 382], 896: [169, 360, 379], 736: [159, 348, 357], 852: [158, 338, 354], 844: [162, 342, 358], 812: [155, 329, 345], 780: [155, 329, 345], 667: [148, 321, 324], 568: [141, 292, 311] };
const DAY = 86400000;
const CODE = 14; // raise together with "code" in info.json, so phones fetch the new version by themselves

const files = FileManager.local();
const folder = files.joinPath(files.documentsDirectory(), "pixel-calendar");
const saved = name => files.joinPath(folder, name);
const two = n => String(n).padStart(2, "0");
const dayNumber = iso => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / DAY;

function widgetSize(family) {
  const screen = Device.screenSize(), h = Math.max(screen.width, screen.height), w = Math.min(screen.width, screen.height);
  const [small, wide, tall] = PHONES[h] ?? [w * 0.402, w * 0.866, w * 0.907];
  return { small: [small, small], medium: [wide, small], large: [wide, tall] }[family];
}

const recent = (path, minutes) => {
  const age = files.fileExists(path) ? Date.now() - files.modificationDate(path).getTime() : -1;
  return age >= 0 && age < minutes * 60000; // a date in the future (clock set back) does not count
};

const readInfo = () => files.fileExists(saved("info.json")) ? JSON.parse(files.readString(saved("info.json"))) : null;
async function getInfo(base, quick) {
  const path = saved("info.json");
  if (quick && files.fileExists(path)) return readInfo();
  try {
    const request = new Request(`${base}info.json?t=${Date.now()}`);
    request.timeoutInterval = 8;
    const info = await request.loadJSON();
    if (info.first && info.last) { files.writeString(path, JSON.stringify(info)); return info; }
  } catch (error) {
    console.log("Offline: " + error);
  }
  return readInfo();
}

// Saves a newer version of this file for the next run. Returns true if there was one.
async function updateCode(base, version) {
  const path = files.joinPath(files.documentsDirectory(), "pixel-calendar-code.js");
  if (!(version > CODE)) {
    if (files.fileExists(path)) files.writeString(path, files.readString(path)); // marks it as checked, so loader.js does not download it during a tap
    return false;
  }
  try {
    const request = new Request(`${base}widget.js?v=${version}`);
    request.timeoutInterval = 10;
    const text = await request.loadString();
    if (request.response.statusCode !== 200 || !text.includes(`const CODE = ${version};`)) return false;
    files.writeString(path, text);
    return true;
  } catch (error) {
    console.log("No update: " + error);
    return false;
  }
}

// Downloads a picture unless the phone already has it. Returns its path, or null.
async function savePicture(base, name, version) {
  const path = saved(`${version}-${name}`);
  if (files.fileExists(path)) return path;
  try {
    const request = new Request(`${base}w/${name}?v=${version}`);
    request.timeoutInterval = 10;
    const data = await request.load();
    if (request.response.statusCode !== 200) return null;
    files.write(path, data);
    return path;
  } catch (error) {
    console.log("No picture: " + error);
    return null;
  }
}
async function getPicture(base, name, version) {
  const path = await savePicture(base, name, version);
  return path && files.readImage(path);
}

// A page's HTML, kept on the phone so it opens at once and without internet. Downloaded again only when info.json names a newer one.
async function getPage(base, name, info) {
  const path = saved(`page-${name}.html`), mark = `<!-- page ${info?.pages?.[name]} -->`, old = files.fileExists(path) ? files.readString(path) : null;
  if (old?.includes(mark)) return old;
  try {
    const request = new Request(`${base}${name === "tower" ? "tower/" : ""}index.html?t=${Date.now()}`);
    request.timeoutInterval = 10;
    const html = await request.loadString();
    if (request.response.statusCode !== 200 || !html.includes("</html>")) return old;
    files.writeString(path, html);
    return html;
  } catch (error) {
    console.log("No page: " + error);
    return old;
  }
}
// The days of one month, as text, kept in the same way. Returns null if there is none yet.
async function getMonth(base, month, info) {
  const version = info?.months?.[month], path = saved(`month-${month}-${version}.json`);
  if (!version) return null;
  if (files.fileExists(path)) return files.readString(path);
  try {
    const request = new Request(`${base}m/${month}.json?v=${version}`);
    request.timeoutInterval = 10;
    const text = await request.loadString();
    if (request.response.statusCode !== 200) return null;
    JSON.parse(text);
    files.writeString(path, text);
    return text;
  } catch (error) {
    console.log("No month: " + error);
    return null;
  }
}
const monthOf = date => `${date.getFullYear()}-${two(date.getMonth() + 1)}`;

// What the pages remember: the countdown floors opened so far, the best Echo score, and the sound setting.
// Without a file yet: the first floor was played before the phone could save it here.
function getTower() {
  const path = saved("tower.json");
  return files.fileExists(path) ? JSON.parse(files.readString(path)) : { open: ["c23"], best: 0 };
}
// Adds what a page has kept. An opened floor stays open, and a best score never goes down.
function keepTower(kept) {
  const old = getTower();
  let floors = [];
  try { floors = JSON.parse(kept["tower-open"] ?? "[]").filter(id => /^c\d\d$/.test(id)); } catch (error) { console.log("Not a list: " + error); }
  const sound = kept["pixel-sound"] ?? old.sound;
  const text = JSON.stringify({ open: [...new Set([...old.open, ...floors])].sort(), best: Math.max(old.best, Number(kept["tower-echo"]) || 0), ...(sound && { sound }) });
  if (text !== JSON.stringify(old)) files.writeString(saved("tower.json"), text);
}

// The day to show: today, moved by the arrows. A move lasts until midnight. Days after today stay closed.
function pickDay(info, family, action) {
  const now = new Date(), today = dayNumber(`${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`);
  const first = dayNumber(info.first), start = info.countdown ? dayNumber(info.countdown) : first, sample = today < start;
  const last = dayNumber(info.last), min = sample ? 0 : start, max = sample ? info.samples - 1 : Math.min(today, last);
  const clamp = n => Math.min(max, Math.max(min, n));
  const path = saved(`moved-${family}.json`);
  const moved = files.fileExists(path) ? JSON.parse(files.readString(path)) : {};
  let day = clamp(moved.today === today ? moved.day : sample ? 0 : today);
  if (action) {
    day = action === "today" ? clamp(sample ? 0 : today) : clamp(day + (action === "next" ? 1 : -1));
    files.writeString(path, JSON.stringify({ today, day }));
  }
  const opened = getTower().open;
  const idOf = (n, dated = !sample) => {
    const date = new Date(n * DAY), floor = "c" + two(date.getUTCDate());
    if (dated && n < first) return floor + (n < today || opened.includes(floor) ? "-open" : ""); // a countdown day shows its creature once it is free, or the day is over
    return !dated ? "s" + (n + 1) : two(date.getUTCMonth() + 1) + two(date.getUTCDate());
  };
  const near = [];
  for (let n = Math.max(min, day - 7); n <= Math.min(max, day + 7); n++) near.push(idOf(n));
  if (today + 1 >= start && today < last) near.push(idOf(today + 1, true)); // saved for midnight, in case there is no internet then; never shown early
  const sealed = !sample && today < first && !idOf(today).endsWith("-open");
  if (sealed) near.push(idOf(today) + "-open"); // ready for when today's creature is freed
  return { id: idOf(day), near, sealed, prev: day > min ? idOf(day - 1) : null, next: day < max ? idOf(day + 1) : null };
}

function addClock(row, width, height, font) {
  const now = new Date(), box = row.addStack();
  box.size = new Size(width, height);
  box.centerAlignContent();
  // A timer counting up from midnight keeps running by itself. In the first hour it shows only minutes and seconds.
  const clock = box.addDate(new Date(now.getFullYear(), now.getMonth(), now.getDate()));
  clock.applyTimerStyle();
  clock.centerAlignText();
  clock.font = Font.boldMonospacedSystemFont(font);
  clock.textColor = new Color("#8FE6E0");
  clock.lineLimit = 1;
  clock.minimumScaleFactor = 0.6;
}

const pageUrl = (base, id) => `${base}${id[0] === "c" ? "tower/" : ""}?d=${id.replace("-open", "")}&v=${CODE}`;

// The drawn arrow itself is the button, so the iPhone's own grey button style never shows.
function addArrow(row, name, size, image, day, base) {
  const box = row.addStack();
  box.size = new Size(size, size);
  if (image) box.backgroundImage = image; // as a background, the way the Small widget's working tap area is made
  box.addSpacer();
  // A grey arrow is a button too, and pickDay keeps it on the same day. Without an action, a tap on it would open the page.
  if (typeof box.setAction === "function") box.setAction(name === "prev" ? "Previous day" : "Next day", { id: name });
  else if (day[name]) box.url = pageUrl(base, day[name]); // older Scriptable: opens that day's page instead
}

// Medium is four solid tiles that cover the whole widget, each its own button: the two arrows, and "back to today" around them.
// An action around the arrows does not work: on the phone it is ignored when there are other actions inside it.
function addTiles(widget, picture, arrows, day, slots, scale, width, height) {
  const [pw, ph] = slots.size, dx = (width - pw * scale) / 2, dy = (height - ph * scale) / 2;
  const [x1, x2] = slots.split.slice(0, 2).map(x => Math.round(x * scale + dx)), y1 = Math.round(slots.split[2] * scale + dy);
  const addTile = (row, x, y, w, h, arrow) => {
    const pen = new DrawContext();
    pen.size = new Size(w, h);
    pen.opaque = true;
    pen.respectScreenScale = true;
    pen.drawImageInRect(picture, new Rect(dx - x, dy - y, pw * scale, ph * scale));
    if (arrow && arrows[arrow]) pen.drawImageInRect(arrows[arrow], new Rect(slots[arrow][0] * scale + dx - x, slots[arrow][1] * scale + dy - y, slots.arrow * scale, slots.arrow * scale));
    const tile = row.addStack();
    tile.size = new Size(w, h);
    tile.backgroundImage = pen.getImage();
    tile.addSpacer();
    const action = arrow ?? "today";
    if (typeof tile.setAction === "function") tile.setAction({ prev: "Previous day", next: "Next day", today: "Back to today" }[action], { id: action });
  };
  const top = widget.addStack();
  addTile(top, 0, 0, x1, y1);
  addTile(top, x1, 0, x2 - x1, y1, "prev");
  addTile(top, x2, 0, width - x2, y1, "next");
  addTile(widget, 0, y1, width, height - y1);
}

function build(family, picture, arrows, day, base) {
  const widget = new ListWidget(), slots = SLOTS[family], [width, height] = widgetSize(family);
  widget.setPadding(0, 0, 0, 0);
  widget.backgroundColor = new Color("#3A2C7A");
  // Only Large opens the page. It has no link of its own: a link would open Safari and skip this script, whatever "When Interacting" says.
  const midnight = new Date();
  midnight.setHours(24, 0, 1, 0);
  widget.refreshAfterDate = new Date(Math.min(midnight.getTime(), Date.now() + (day.sealed ? 15 : 30) * 60000));
  if (!picture) {
    const text = widget.addText("No internet yet. Tap to open the calendar.");
    text.textColor = new Color("#FFE6F3");
    text.centerAlignText();
    return widget;
  }
  widget.backgroundImage = picture;

  // The picture fills the widget, so it can be cut off a little at the edges.
  const [pw, ph] = slots.size, scale = Math.max(width / pw, height / ph);
  const cut = (height - ph * scale) / 2;
  if (family === "medium") {
    addTiles(widget, picture, arrows, day, slots, scale, width, height);
    return widget;
  }
  let body = widget;
  if (family === "small") {
    // A tap on Small stays on the Home Screen.
    body = widget.addStack();
    body.layoutVertically();
    body.backgroundImage = picture; // solid, so a tap anywhere lands on this stack and not on the widget behind it
    if (typeof body.setAction === "function") body.setAction("Back to today", { id: "today" });
  }
  if (slots.bottom) body.addSpacer();
  else body.addSpacer(slots.top * scale + cut);
  const row = body.addStack();
  row.centerAlignContent();
  for (const part of slots.row) {
    if (part === null) row.addSpacer();
    else if (typeof part === "number") row.addSpacer(part * scale);
    else if (part === "clock") addClock(row, slots.clock[0] * scale, slots.clock[1] * scale, slots.font * scale);
    else addArrow(row, part, slots.arrow * scale, arrows[part], day, base);
  }
  if (slots.bottom) body.addSpacer(slots.bottom * scale + cut);
  else body.addSpacer();
  return widget;
}

const NO_PAGE = `<meta name="viewport" content="width=device-width"><body style="margin:0;height:100vh;display:flex;align-items:center;justify-content:center;text-align:center;background:#3A2C7A;color:#FFE6F3;font:600 20px ui-monospace,monospace"><p>No internet.<br>Close this and try again later.</p>`;
// Puts everything a page needs into its HTML: what was asked for, what it remembers, and the month it opens on.
async function makePage(base, name, info, id) {
  const now = monthOf(new Date()), asked = /^\d{4}$/.test(id) ? `${info?.first.slice(0, 4)}-${id.slice(0, 2)}` : now;
  const month = info?.months?.[asked] ? asked : info?.last.slice(0, 7);
  const [html, days] = await Promise.all([getPage(base, name, info), name === "calendar" && now >= (info?.first.slice(0, 7) ?? "") ? getMonth(base, month, info) : null]);
  if (!html) return NO_PAGE;
  const { open, best, sound } = getTower(), buttons = typeof new ListWidget().addStack().setAction === "function" ? 1 : 0;
  const sent = { base, ask: `?d=${id.replace("-open", "")}&v=${CODE}&b=${buttons}`, kept: { "tower-open": JSON.stringify(open), "tower-echo": String(best), ...(sound && { "pixel-sound": sound }) }, months: days ? { [month]: days } : {}, go: null };
  return html.replace("<head>", () => `<head><script>window.SENT_ALONG=${JSON.stringify(sent).replace(/</g, "\\u003c")}</script>`);
}
// Until version 13 the pages had a web address, and the sound setting was kept under it. Fetched once; nothing of it is shown.
async function moveIn(base, web) {
  const done = saved("moved-in.json");
  if (files.fileExists(done)) return;
  const old = new WebView();
  await old.loadURL(`${base}info.json`);
  const kept = JSON.parse(await old.evaluateJavaScript(`JSON.stringify({ "tower-open": localStorage.getItem("tower-open"), "tower-echo": localStorage.getItem("tower-echo"), "pixel-sound": localStorage.getItem("pixel-sound") })`));
  if (getTower().sound) kept["pixel-sound"] = null; // chosen again since
  keepTower(kept);
  files.writeString(done, "{}");
  if (kept["pixel-sound"] === "off") await web.evaluateJavaScript("sound.set(false); muted(); 0");
}
// Shows the calendar or the tower inside Scriptable, without a web address: with one, Downtime would block it, even though Scriptable is allowed.
// The page can't load or keep things by itself then, so this script hands it everything and saves what it changes.
async function openPage(base, info, id) {
  const web = new WebView(), today = monthOf(new Date());
  let playing = true, timer, given = [];
  const wait = () => new Promise(done => { timer = Timer.schedule(200, false, done); });
  const show = async (name, id) => { given = name === "calendar" ? Object.keys(info?.months ?? {}).filter(month => month <= today).sort().reverse() : []; await web.loadHTML(await makePage(base, name, info, id)); };
  const save = async () => {
    const seen = JSON.parse(await web.evaluateJavaScript(`JSON.stringify(window.SENT_ALONG ? { kept: SENT_ALONG.kept, go: SENT_ALONG.go } : null)`));
    if (!seen) return;
    keepTower(seen.kept);
    if (seen.go) return show(seen.go, "");
    // The other months follow one by one, so the page is there first and the month arrows need no waiting.
    const month = given.shift(), days = month && await getMonth(base, month, info);
    if (days) await web.evaluateJavaScript(`SENT_ALONG.months[${JSON.stringify(month)}] ??= ${JSON.stringify(days)}; 0`);
  };
  await show(id[0] === "c" ? "tower" : "calendar", id);
  const closed = web.present(true).then(() => { playing = false; });
  moveIn(base, web).catch(error => console.log("Not moved yet: " + error));
  // Saved while the page is open, since a swipe to the Home Screen never closes it.
  while (playing) {
    try { await Promise.race([save(), closed]); } catch (error) { console.log("Not ready: " + error); }
    if (playing) await Promise.race([wait(), closed]);
  }
  timer?.invalidate();
}

module.exports.run = async base => {
  if (!files.fileExists(folder)) files.createDirectory(folder, true);
  if (!config.runsInWidget) {
    // Opened in Scriptable itself, by a tap or by hand: go straight on to the page.
    const info = await getInfo(base, Boolean(readInfo()?.pages));
    await openPage(base, info, info ? pickDay(info, "large").id : "");
    return;
  }
  const family = SLOTS[config.widgetFamily] ? config.widgetFamily : "large";
  // An arrow tap, and the redraw right after it, use only what is saved on the phone, so nothing waits for the internet.
  const action = args.widgetAction?.id;
  const quick = Boolean(action) || recent(saved(`moved-${family}.json`), 1) || recent(saved("info.json"), 5);
  const info = await getInfo(base, quick);
  const day = info ? pickDay(info, family, action) : { id: "s1" };
  const picture = info && await getPicture(base, day.id + SLOTS[family].key + ".png", info.pictures);
  const arrows = {};
  if (picture && SLOTS[family].arrow) {
    for (const name of ["prev", "next"]) arrows[name] = await getPicture(base, `${name}${day[name] ? "" : "-off"}-${SLOTS[family].key}.png`, info.pictures);
  }
  const widget = build(family, picture, arrows, day, base);
  Script.setWidget(widget);
  if (!info || action || recent(saved(`moved-${family}.json`), 1)) return;
  if (!quick && await updateCode(base, info.code)) {
    widget.refreshAfterDate = new Date(Date.now() + 60000);
    Script.setWidget(widget);
  }
  // Save the days around this one, so the arrows have them ready.
  const names = day.near.map(id => id + SLOTS[family].key + ".png");
  if (SLOTS[family].arrow) for (const name of ["prev", "next", "prev-off", "next-off"]) names.push(`${name}-${SLOTS[family].key}.png`);
  await Promise.all(names.map(name => savePicture(base, name, info.pictures)));
  // And the page itself, so a tap opens it at once.
  const now = new Date(), next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  await getPage(base, monthOf(now) < info.first.slice(0, 7) ? "tower" : "calendar", info);
  for (const month of new Set([monthOf(now), monthOf(next)])) await getMonth(base, month, info);
};
