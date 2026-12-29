#!/usr/bin/env node
// Checks your content files for mistakes before you publish:
//
//   node tools/check.js
//
// Lists every item with the star it landed on, then any problems.
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const scripts = [...html.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
const box = { console: { warn() {}, log() {} } };
box.window = box;
vm.createContext(box);
vm.runInContext("window.SECTIONS = [];", box);

const problems = [];
for (const file of scripts.filter((f) => /^(content|data)\//.test(f) || /js\/(core|catalog)\.js$/.test(f))) {
  try {
    vm.runInContext(fs.readFileSync(path.join(root, file), "utf8"), box, { filename: file });
  } catch (e) {
    console.error(`${file} does not run: ${e.message}`);
    process.exit(1);
  }
}
for (const f of fs.readdirSync(path.join(root, "content"))) {
  if (!scripts.includes("content/" + f)) problems.push(`content/${f} is not listed in index.html, so it will not show up`);
}

const FIELDS = ["star", "tag", "above", "icon", "below", "note", "link", "noteLink", "color"];
for (const s of box.Sky.sections) {
  const others = s.con.others.filter((o) => s.spots.some((p) => p.star === o)).length;
  console.log(`\n${s.con.name}: ${s.title}  (${s.stars.length} items, ${s.con.figure.length} figure stars${others ? `, ${others} extra stars used` : ""})`);
  for (const { star, item } of s.spots) {
    if (!item) continue;
    console.log(`  ${star.name.padEnd(22)} ${item.above}${item.below ? " / " + item.below : ""}`);
    if (!item.above) problems.push(`${s.con.name}: the item on ${star.name} has no "above" text`);
    for (const key of Object.keys(item)) if (!FIELDS.includes(key)) problems.push(`${s.con.name}: "${item.above}" has an unknown option "${key}"`);
    for (const key of ["link", "noteLink"])
      if (key in item && !/^(https?:\/\/|mailto:)\S+$/.test(item[key])) problems.push(`${s.con.name}: "${item.above}" has a broken ${key} "${item[key]}"`);
    for (const text of [item.above, item.below, item.note])
      for (const [, name] of (text || "").matchAll(/:([a-z][\w-]*):/g)) if (!box.ICONS[name]) problems.push(`${s.con.name}: no icon called "${name}"`);
  }
}
for (const [name, icon] of Object.entries(box.ICONS)) {
  if (new Set(icon.rows.map((r) => r.length)).size > 1) problems.push(`icon "${name}" has rows of different lengths`);
  for (const ch of new Set(icon.rows.join("").replace(/[. ]/g, ""))) if (!icon.colors[ch]) problems.push(`icon "${name}" uses "${ch}" but has no colour for it`);
}

problems.unshift(...box.Sky.problems);
console.log(problems.length ? `\n${problems.length} problem(s):\n  - ${problems.join("\n  - ")}` : "\nNo problems found.");
process.exit(problems.length ? 1 : 0);
