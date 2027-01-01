#!/usr/bin/env node
// Rebuilds motes/js/marbles.js, the worlds as they look inside their marbles from far away:
//
//   node tools/build-marbles.js [id ...]
//
// Opens every world in a browser (needs Playwright), waits for its moment, and shrinks the
// middle of the picture into a glass ball. With ids, only those are done again.
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const BALL = 11; // like MARBLE in motes/js/main.js

// For each world: where the middle of the ball is and how much of the picture's height it holds
// (0 to 1), after how many seconds, how much stronger its colours get, how much
// lighter it all is, and whether its puzzle is solved.
const VIEW = {
  whale: { at: [0.51, 0.55], size: 0.8, seconds: 0, stronger: 1.3 },
  tree: { at: [0.47, 0.45], size: 0.85, seconds: 4, stronger: 1.2 },
  hole: { at: [0.5, 0.5], size: 0.8, seconds: 3, stronger: 1.1 },
  koi: { at: [0.5, 0.5], size: 0.5, seconds: 3, stronger: 1.2 },
  rain: { at: [0.3, 0.7], size: 0.6, seconds: 13, stronger: 1, lighter: 2 },
  sunsets: { at: [0.45, 0.55], size: 0.75, seconds: 14, stronger: 1.2 },
  aurora: { at: [0.5, 0.36], size: 0.75, seconds: 12, stronger: 1, lighter: 2.2 },
  starlings: { at: [0.62, 0.42], size: 0.5, seconds: 1, stronger: 1.4 },
  planet: { at: [0.5, 0.5], size: 0.72, seconds: 3, stronger: 1.1 },
  deep: { at: [0.44, 0.34], size: 0.5, seconds: 0, stronger: 1.3 },
  dunes: { at: [0.36, 0.45], size: 0.85, seconds: 1, stronger: 1.1, done: false },
};

const motes = path.join(__dirname, "../motes");
const read = (file) => fs.readFileSync(path.join(motes, file), "utf8");

(async () => {
  const only = process.argv.slice(2);
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.addScriptTag({ content: read("js/tools.js") });
  await page.addScriptTag({ content: read("js/list.js") });
  const list = await page.evaluate(() => MOTES.list);
  const target = path.join(motes, "js/marbles.js");
  const old = fs.existsSync(target) ? fs.readFileSync(target, "utf8").match(/data:[^"]+/)[0] : null;
  for (const { id } of list) if (!only.length || only.includes(id)) await page.addScriptTag({ content: read(`worlds/${id}.js`) });

  const png = await page.evaluate(
    async ({ view, only, old, r }) => {
      const wide = r * 2 + 1;
      const sheet = document.createElement("canvas");
      [sheet.width, sheet.height] = [wide * MOTES.list.length, wide];
      const out = sheet.getContext("2d");
      if (old) {
        const image = new Image();
        image.src = old;
        await image.decode();
        out.drawImage(image, 0, 0);
      }
      const [w, h] = [480, 300];
      for (const [n, { id, glow }] of MOTES.list.entries()) {
        if (only.length && !only.includes(id)) continue;
        const { at: [cx, cy], size, seconds, stronger, lighter = 1, done = true } = view[id];
        const canvas = document.createElement("canvas");
        [canvas.width, canvas.height] = [w, h];
        const live = MOTES.worlds[id].open(canvas, { w, h, reduced: false, done, from: 0, safe: { top: 0, bottom: 0 }, sing() {}, tell() {}, found() {} });
        for (let t = 0; t <= seconds; t += 0.05) live.frame(t, 0.05, null);
        const flat = document.createElement("canvas");
        [flat.width, flat.height] = [w, h];
        const c = flat.getContext("2d");
        c.drawImage(canvas, 0, 0);
        const from = c.getImageData(0, 0, w, h).data;
        const ball = out.createImageData(wide, wide);
        const glass = MOTES.tools.hex(glow);
        const step = (size * h) / wide;
        for (let y = -r; y <= r; y++) {
          for (let x = -r; x <= r; x++) {
            const d = Math.hypot(x, y) / (r + 0.4);
            if (d > 1) continue;
            // The mean of what lies under this pixel, a little stronger, and darker to the edge
            // like in a ball of glass, with the light through it at the lower rim.
            const sum = [0, 0, 0];
            let count = 0;
            const bend = 1 + d ** 4 * 0.3;
            for (let v = -step / 2; v < step / 2; v++) {
              for (let u = -step / 2; u < step / 2; u++) {
                const px = Math.round(cx * w + x * step * bend + u);
                const py = Math.round(cy * h + y * step * bend + v);
                if (px < 0 || py < 0 || px >= w || py >= h) continue;
                for (let k = 0; k < 3; k++) sum[k] += from[(py * w + px) * 4 + k];
                count++;
              }
            }
            const i = ((y + r) * wide + x + r) * 4;
            const shade = 1.12 - d ** 5 * 0.55;
            const through = Math.max(0, d - 0.72) * 2.2 * Math.max(0, (y - x * 0.4) / r);
            for (let k = 0; k < 3; k++) {
              const mean = (sum[k] / (count || 1)) * lighter;
              ball.data[i + k] = (128 + (mean - 128) * stronger) * shade * (1 - through) + glass[k] * through;
            }
            ball.data[i + 3] = 255;
          }
        }
        out.putImageData(ball, n * wide, 0);
        live.close?.();
      }
      return sheet.toDataURL();
    },
    { view: VIEW, only, old, r: BALL }
  );
  // A picture in a script and not a file of its own: browsers do not let a page that was opened
  // from a folder read its pictures again, and the ending has to.
  fs.writeFileSync(target, `// How the worlds look inside their marbles. Made by tools/build-marbles.js\nMOTES.marbles =\n  "${png}";\n`);
  await browser.close();
  console.log("motes/js/marbles.js");
})();
