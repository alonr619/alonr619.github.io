#!/usr/bin/env node
// Regenerates data/stars.js, data/faint-stars.js and data/constellations.js from the
// d3-celestial catalogue (BSD-3, https://github.com/ofrohn/d3-celestial).
// You only need this if you want more/fewer background stars.
//
//   npm pack d3-celestial && tar xzf d3-celestial-*.tgz
//   node tools/build-data.js package/data
//
// Star names can be corrected by hand in data/star-names.js; this script
// never touches that file.
const fs = require("fs");
const path = require("path");

const SRC = process.argv[2];
const OUT = path.join(__dirname, "..", "data");
const FAINTEST = 6.5; // naked-eye limit
const FAINTEST_ZOOMED = 8; // for data/faint-stars.js, and as far as stars.8.json goes

if (!SRC) {
  console.error("usage: node tools/build-data.js <path to d3-celestial/data>");
  process.exit(1);
}

// ---- reading the catalogue -----------------------------------------------
const read = (f) => JSON.parse(fs.readFileSync(path.join(SRC, f), "utf8"));

const stars = read("stars.8.json").features.map((f) => ({
  hip: f.id,
  ra: (f.geometry.coordinates[0] + 360) % 360,
  dec: f.geometry.coordinates[1],
  mag: f.properties.mag,
  bv: parseFloat(f.properties.bv) || 0,
}));
const names = read("starnames.json");
const lines = read("constellations.lines.json").features;
const info = read("constellations.json").features;

// ---- matching line ends to stars -----------------------------------------
const rad = Math.PI / 180;
const vec = (ra, dec) => [
  Math.cos(dec * rad) * Math.cos(ra * rad),
  Math.cos(dec * rad) * Math.sin(ra * rad),
  Math.sin(dec * rad),
];
stars.forEach((s) => (s.v = vec(s.ra, s.dec)));

// A line vertex is only a coordinate, so find the star sitting on it. Brighter
// stars win ties, otherwise faint optical companions steal the vertex.
function starAt([ra, dec]) {
  const v = vec((ra + 360) % 360, dec);
  let best = null;
  let bestScore = Infinity;
  for (const s of stars) {
    const dot = v[0] * s.v[0] + v[1] * s.v[1] + v[2] * s.v[2];
    if (dot < 0.99995) continue; // about 0.6 degrees
    const deg = Math.acos(Math.min(1, dot)) / rad;
    const score = deg + s.mag * 0.02;
    if (score < bestScore) [best, bestScore] = [s, score];
  }
  return best;
}

// ---- naming --------------------------------------------------------------
const GREEK = {
  α: "Alpha", β: "Beta", γ: "Gamma", δ: "Delta", ε: "Epsilon", ζ: "Zeta",
  η: "Eta", θ: "Theta", ι: "Iota", κ: "Kappa", λ: "Lambda", μ: "Mu", ν: "Nu",
  ξ: "Xi", ο: "Omicron", π: "Pi", ρ: "Rho", σ: "Sigma", τ: "Tau",
  υ: "Upsilon", φ: "Phi", χ: "Chi", ψ: "Psi", ω: "Omega",
};
const SUPER = { "¹": 1, "²": 2, "³": 3, "⁴": 4, "⁵": 5, "⁶": 6, "⁷": 7, "⁸": 8, "⁹": 9 };

const cons = {};
for (const f of info) {
  const id = f.id.replace(/\d$/, ""); // Serpens comes in two halves
  if (cons[id]) continue;
  cons[id] = {
    name: f.properties.name.replace(/ (Caput|Cauda)$/, ""),
    genitive: f.properties.gen.replace(/ (Caput|Cauda)$/, ""),
    lines: [],
    others: [],
  };
}

function designation(hip) {
  const n = names[hip];
  if (!n || !cons[n.c]) return null;
  const gen = cons[n.c].genitive;
  const m = /^([α-ωο])(.*)$/.exec(n.bayer || "");
  if (m && GREEK[m[1]]) {
    const num = m[2].replace(/[¹²³⁴⁵⁶⁷⁸⁹]/g, (c) => SUPER[c]).replace(/\D/g, "");
    return `${GREEK[m[1]]}${num ? " " + num : ""} ${gen}`;
  }
  if (n.flam) return `${n.flam} ${gen}`;
  if (n.bayer) return `${n.bayer} ${gen}`;
  return n.hd || n.hip || null;
}

// ---- stick figures -------------------------------------------------------
const used = new Set(); // stars that are part of a figure
const misses = []; // line ends with no star on them
for (const f of lines) {
  const c = cons[f.id.replace(/\d$/, "")];
  for (const poly of f.geometry.coordinates) {
    const hips = [];
    for (const p of poly) {
      const s = starAt(p);
      if (!s) {
        misses.push(`${f.id} ${p}`);
        continue;
      }
      if (hips[hips.length - 1] !== s.hip) hips.push(s.hip);
      used.add(s.hip);
    }
    if (hips.length > 1) c.lines.push(hips);
  }
}

// ---- bright stars off the figures ----------------------------------------
// Two clickable stars need daylight between them, so skip close companions.
const figureStars = stars.filter((s) => used.has(s.hip));
const tooClose = (s) =>
  figureStars.some(
    (f) => f.v[0] * s.v[0] + f.v[1] * s.v[1] + f.v[2] * s.v[2] > Math.cos(1.2 * rad)
  );

// Bright stars that are not part of the stick figure. Sections with more items
// than figure stars overflow onto these.
for (const s of stars) {
  const n = names[s.hip];
  if (used.has(s.hip) || !n || !cons[n.c] || s.mag > 5) continue;
  if (tooClose(s)) continue;
  cons[n.c].others.push(s);
}
for (const c of Object.values(cons)) {
  c.others = c.others
    .sort((a, b) => a.mag - b.mag)
    .slice(0, 12)
    .map((s) => s.hip);
}

// ---- writing the files ---------------------------------------------------
const keep = stars
  .filter((s) => s.mag <= FAINTEST || used.has(s.hip))
  .sort((a, b) => a.mag - b.mag);
const labelled = new Set(Object.values(cons).flatMap((c) => [...c.lines.flat(), ...c.others]));
const desig = {};
for (const hip of labelled) desig[hip] = designation(hip) || `HIP ${hip}`;

const banner =
  "// Generated by tools/build-data.js from d3-celestial (BSD-3). Do not edit by hand.\n";
const r2 = (x) => +x.toFixed(2);
fs.writeFileSync(
  path.join(OUT, "stars.js"),
  banner +
    "// Flat list, brightest first: Hipparcos id, right ascension, declination, magnitude, " +
    "colour index.\n" +
    "window.SKY_STARS = [\n" +
    keep.map((s) => [s.hip, r2(s.ra), r2(s.dec), r2(s.mag), r2(s.bv)].join(",")).join(",\n") +
    "\n];\n"
);
fs.writeFileSync(
  path.join(OUT, "constellations.js"),
  banner +
    "// lines: stick figure as chains of Hipparcos ids. others: bright stars off the figure.\n" +
    "window.SKY_CONSTELLATIONS = {\n" +
    Object.entries(cons).map(([id, c]) => `  ${id}: ${JSON.stringify(c)}`).join(",\n") +
    "\n};\n\n" +
    "// Catalogue designations, used when a star has no proper name in star-names.js.\n" +
    "window.SKY_DESIGNATIONS = {\n" +
    Object.entries(desig).map(([h, n]) => `  ${h}: ${JSON.stringify(n)}`).join(",\n") +
    "\n};\n"
);
// ---- the faintest stars, packed small -------------------------------------
// They come in steps of 0.1 magnitude, brightest first, and in each step in order of
// right ascension. Three bytes each: 8 bits for how much further along the right
// ascension is than the last one's (8192 to a circle), 13 for the declination (0 is the
// south pole, 8191 the north pole) and 3 for the colour, as `hue` in js/catalog.js.
const hue = (bv) => [-0.05, 0.2, 0.5, 0.9, 1.4].filter((limit) => bv >= limit).length;
const steps = [];
const bytes = [];
let last = 0;
for (let m = FAINTEST; m < FAINTEST_ZOOMED - 0.05; m += 0.1) {
  const step = stars
    .filter((s) => !used.has(s.hip) && s.mag > m + 1e-9 && s.mag <= m + 0.1 + 1e-9)
    .sort((a, b) => a.ra - b.ra);
  steps.push(step.length);
  for (const s of step) {
    const ra = Math.round((s.ra / 360) * 8192) % 8192;
    const ahead = (ra - last + 8192) % 8192;
    if (ahead > 255) throw new Error(`HIP ${s.hip} is too far from the one before it`);
    last = ra;
    const rest = (Math.round(((s.dec + 90) / 180) * 8191) << 3) | hue(s.bv);
    bytes.push(ahead, rest >> 8, rest & 255);
  }
}
fs.writeFileSync(
  path.join(OUT, "faint-stars.js"),
  banner +
    "// Stars too faint to see without zooming in. The script says how they are packed.\n" +
    `window.FAINT_STARS = {\n  steps: ${JSON.stringify(steps).replace(/,/g, ", ")},\n` +
    `  stars: "${Buffer.from(bytes).toString("base64")}",\n};\n`
);
console.log(
  `${keep.length} + ${bytes.length / 3} stars, ${Object.keys(cons).length} constellations, ` +
    `${misses.length} unmatched vertices`,
  misses.slice(0, 10)
);
