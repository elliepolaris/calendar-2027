// The pixel calendar widget, loaded by loader.js in Scriptable.
// Each picture already holds the date, character and message. The phone adds the live clock and the arrow buttons on top.
// Before the first day (see info.json) it shows sample days only.

// Picture size in points, and where the live parts sit on it: [x, y, width, height].
const SLOTS = {
  small: { key: "s", size: [170, 170], clock: [38, 127, 94, 32], font: 17 },
  medium: { key: "m", size: [364, 170], prev: [266, 22, 30, 30], next: [307, 22, 30, 30] },
  large: { key: "l", size: [364, 382], prev: [15, 15, 36, 36], clock: [198, 16, 94, 34], next: [313, 15, 36, 36], font: 16 },
};
// Widget sizes by iPhone screen height, from Apple's Human Interface Guidelines: [small, medium width, large height].
const PHONES = { 932: [170, 364, 382], 926: [170, 364, 382], 896: [169, 360, 379], 736: [159, 348, 357], 852: [158, 338, 354], 844: [158, 338, 354], 812: [155, 329, 345], 780: [155, 329, 345], 667: [148, 321, 324], 568: [141, 292, 311] };
const DAY = 86400000;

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

async function getInfo(base) {
  const path = saved("info.json");
  try {
    const request = new Request(base + "info.json");
    request.timeoutInterval = 8;
    const info = await request.loadJSON();
    if (info.first && info.last) { files.writeString(path, JSON.stringify(info)); return info; }
  } catch (error) {
    console.log("Offline: " + error);
  }
  return files.fileExists(path) ? JSON.parse(files.readString(path)) : null;
}

async function getPicture(base, name, version) {
  const path = saved(`${version}-${name}`);
  if (files.fileExists(path)) return files.readImage(path);
  try {
    const request = new Request(`${base}w/${name}?v=${version}`);
    request.timeoutInterval = 10;
    const image = await request.loadImage();
    if (request.response.statusCode !== 200) return null;
    files.writeImage(path, image);
    return image;
  } catch (error) {
    console.log("No picture: " + error);
    return null;
  }
}

// The day to show: today, moved by the arrows. A move lasts until midnight.
function pickDay(info, family, action) {
  const now = new Date(), today = dayNumber(`${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`);
  const first = dayNumber(info.first), sample = today < first;
  const min = sample ? 0 : first, max = sample ? info.samples - 1 : dayNumber(info.last);
  const clamp = n => Math.min(max, Math.max(min, n));
  const path = saved(`moved-${family}.json`);
  const moved = files.fileExists(path) ? JSON.parse(files.readString(path)) : {};
  let day = clamp(moved.today === today ? moved.day : sample ? 0 : today);
  if (action === "prev" || action === "next") {
    day = clamp(day + (action === "next" ? 1 : -1));
    files.writeString(path, JSON.stringify({ today, day }));
  }
  const date = new Date(day * DAY);
  return { id: sample ? "s" + (day + 1) : two(date.getUTCMonth() + 1) + two(date.getUTCDate()), prev: day > min, next: day < max };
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

function build(family, picture, day, base) {
  const widget = new ListWidget(), slots = SLOTS[family], [width, height] = widgetSize(family);
  widget.setPadding(0, 0, 0, 0);
  widget.backgroundColor = new Color("#3A2C7A");
  widget.url = `${base}?d=${day.id}`;
  const midnight = new Date();
  midnight.setHours(24, 0, 1, 0);
  widget.refreshAfterDate = new Date(Math.min(midnight.getTime(), Date.now() + 30 * 60000));
  if (!picture) {
    const text = widget.addText("No internet yet. Tap to open the calendar.");
    text.textColor = new Color("#FFE6F3");
    text.centerAlignText();
    return widget;
  }
  widget.backgroundImage = picture;

  // The picture fills the widget, so it can be cut off a little at the edges.
  const [pw, ph] = slots.size, scale = Math.max(width / pw, height / ph);
  const dx = (width - pw * scale) / 2, dy = (height - ph * scale) / 2;
  const parts = ["prev", "clock", "next"].filter(name => slots[name]).sort((a, b) => slots[a][0] - slots[b][0]);
  const top = Math.min(...parts.map(name => slots[name][1])), tall = Math.max(...parts.map(name => slots[name][3]));
  widget.addSpacer(top * scale + dy);
  const row = widget.addStack();
  row.size = new Size(width, tall * scale);
  row.centerAlignContent();
  let x = 0;
  for (const name of parts) {
    const [left, , w, h] = slots[name];
    row.addSpacer(left * scale + dx - x);
    if (name === "clock") {
      addClock(row, w * scale, h * scale, slots.font * scale);
    } else {
      const box = row.addStack();
      box.size = new Size(w * scale, h * scale);
      box.centerAlignContent();
      if (day[name]) box.addButton(name === "prev" ? "<" : ">", { id: name });
    }
    x = (left + w) * scale + dx;
  }
  row.addSpacer();
  widget.addSpacer();
  return widget;
}

module.exports.run = async base => {
  if (!files.fileExists(folder)) files.createDirectory(folder, true);
  const family = SLOTS[config.widgetFamily] ? config.widgetFamily : "large";
  const info = await getInfo(base);
  const day = info ? pickDay(info, family, args.widgetAction?.id) : { id: "s1" };
  const picture = info && await getPicture(base, day.id + SLOTS[family].key + ".png", info.pictures);
  const widget = build(family, picture, day, base);
  if (config.runsInWidget) Script.setWidget(widget);
  else await widget.presentLarge();
};
