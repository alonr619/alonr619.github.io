#!/usr/bin/env node
// Checks your content files for mistakes before you publish:
//
//   node tools/check.js
//
// Lists every item with the star it landed on and every text on a planet, then any
// problems.
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.join(__dirname, "..");

// A stand-in for the browser window, just enough to load the content files.
const box = { console: { warn() {}, log() {} } };
box.window = box;
vm.createContext(box);
vm.runInContext("window.SECTIONS = [];", box);

// ---- running the site's own files ----------------------------------------
const problems = [];
const run = (file) => {
  if (!fs.existsSync(path.join(root, file))) {
    console.error(`${file} does not exist, but content/site.js lists it`);
    process.exit(1);
  }
  try {
    vm.runInContext(fs.readFileSync(path.join(root, file), "utf8"), box, { filename: file });
  } catch (e) {
    console.error(`${file} does not run: ${e.message}`);
    process.exit(1);
  }
};

run("content/site.js");
const sections = box.SITE.sections;
[
  "content/icons.js",
  ...sections.map((s) => `content/${s}.js`),
  "data/stars.js",
  "data/constellations.js",
  "data/star-names.js",
  "js/core.js",
  "js/planets.js",
  "js/catalog.js",
  "js/words.js",
].forEach(run);

for (const f of fs.readdirSync(path.join(root, "content"))) {
  if (!["site", "icons", "music", ...sections].includes(f.replace(/\.js$/, ""))) {
    problems.push(
      `content/${f} is not in the sections list in content/site.js, so it will not show up`
    );
  }
}

// ---- sections and their items --------------------------------------------
const FIELDS = ["tag", "above", "icon", "below", "note", "link", "noteLink", "color"];
const isLink = (link) => /^(https?:\/\/|mailto:)\S+$/.test(link);

// A section on a planet: the links and footnotes in its text.
function checkWords(s) {
  const blocks = box.Sky.readText(s.text);
  const pieces = blocks.flatMap((b) => b.lines.flat());
  const plain = pieces.map((p) => (typeof p === "string" ? p : p.text || "")).join("");
  const words = plain.split(/\s+/).filter(Boolean).length;
  console.log(`\n${s.place.name}: ${s.title}  (${words} words)`);

  if (!words) problems.push(`${s.place.name}: has no text`);
  if (/[[\]*#]/.test(plain)) {
    problems.push(`${s.place.name}: a "[", "]", "*" or "#" in the text was not understood`);
  }
  for (const { text, link } of pieces) {
    if (!text) continue;
    console.log(`  ${text.padEnd(22)} ${link}`);
    if (!isLink(link)) problems.push(`${s.place.name}: "${text}" has a broken link "${link}"`);
  }
  const marks = pieces.map((p) => p.mark).filter(Boolean);
  const notes = blocks.filter((b) => b.kind === "note").map((b) => b.mark);
  for (const m of marks) {
    if (!notes.includes(m)) problems.push(`${s.place.name}: there is no footnote [${m}]`);
  }
  for (const n of notes) {
    if (!marks.includes(n)) problems.push(`${s.place.name}: nothing refers to footnote [${n}]`);
  }
}

for (const s of box.Sky.sections) {
  if (s.body) {
    checkWords(s);
    continue;
  }
  console.log(
    `\n${s.con.name}: ${s.title}  (${s.items.length} items, ` +
      `${Math.max(0, (s.stars || []).length - s.items.length)} spare stars left)`
  );

  for (const { star, item } of s.spots) {
    if (!item) continue;
    const text = [item.above, item.below].filter(Boolean).join(" / ").replace(/\n/g, " ");
    console.log(`  ${star.name.padEnd(22)} ${text}`);

    if (!item.above) {
      problems.push(`${s.con.name}: the item on ${star.name} has no "above" text`);
    }
    for (const key of Object.keys(item)) {
      if (!FIELDS.includes(key)) {
        problems.push(`${s.con.name}: "${item.above}" has an unknown option "${key}"`);
      }
    }
    for (const key of ["link", "noteLink"]) {
      if (key in item && !isLink(item[key])) {
        problems.push(`${s.con.name}: "${item.above}" has a broken ${key} "${item[key]}"`);
      }
    }
    for (const text of [item.tag, item.above, item.below, item.note]) {
      for (const [, name] of (text || "").matchAll(/:([a-z][\w-]*):/g)) {
        if (!box.ICONS[name]) problems.push(`${s.con.name}: no icon called "${name}"`);
      }
    }
  }
}

// ---- the links under your name -------------------------------------------
for (const { text, icon, link } of box.SITE.links || []) {
  if (!text) problems.push(`the link to "${link}" has no text`);
  if (icon && !box.ICONS[icon]) problems.push(`links: no icon called "${icon}"`);
  if (!isLink(link)) problems.push(`links: "${text}" has a broken link "${link}"`);
}

// ---- icons ---------------------------------------------------------------
for (const [name, icon] of Object.entries(box.ICONS)) {
  if (new Set(icon.rows.map((r) => r.length)).size > 1) {
    problems.push(`icon "${name}" has rows of different lengths`);
  }
  for (const ch of new Set(icon.rows.join("").replace(/[. ]/g, ""))) {
    if (!icon.colors[ch]) problems.push(`icon "${name}" uses "${ch}" but has no colour for it`);
  }
}

// ---- the result ----------------------------------------------------------
problems.unshift(...box.Sky.problems);
console.log(
  problems.length
    ? `\n${problems.length} problem(s):\n  - ${problems.join("\n  - ")}`
    : "\nNo problems found."
);
process.exit(problems.length ? 1 : 0);
