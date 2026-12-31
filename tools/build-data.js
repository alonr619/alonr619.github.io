#!/usr/bin/env node
// Regenerates data/stars.js, data/faint-stars.js and data/constellations.js.
// You only need this if you want more/fewer background stars.
//
//   npm pack d3-celestial && tar xzf d3-celestial-*.tgz
//   node tools/build-data.js package/data path/to/skycultures
//
// The stars and their catalogue names come from d3-celestial (BSD-3,
// https://github.com/ofrohn/d3-celestial).
//
// The lines between the stars are nobody's law, and every chart draws them a little
// differently. This takes the most connected version of three charts: see CHARTS below. They
// come from Stellarium 23 (https://stellarium.org, CC BY-SA 4.0), out of the folder
// skycultures in its data folder, or in the Ubuntu package stellarium-data.
//
// Run tools/build-distances.py after it, for how far away the same stars are.
//
// Star names can be corrected by hand in data/star-names.js; this script
// never touches that file.
const fs = require("fs");
const path = require("path");

const [SRC, CULTURES] = process.argv.slice(2);
const OUT = path.join(__dirname, "..", "data");
const FAINTEST = 6.5; // naked-eye limit
const FAINTEST_ZOOMED = 8; // for data/faint-stars.js, and as far as stars.8.json goes

// The charts, best first. A constellation gets the version that is in the fewest pieces, of
// those the one with the most stars, and then the first one.
const CHARTS = [
  "modern_iau", // the International Astronomical Union, with Sky & Telescope magazine
  "modern", // Stellarium's own
  "modern_rey", // the book "The Stars" by H. A. Rey
];
// Figures drawn by hand instead, as chains of Hipparcos ids.
const BY_HAND = {
  // The whole archer, and not only the teapot in the middle of him.
  Sgr: [
    [89341, 90496, 89931, 88635, 90185, 89931, 92041, 90496], // the bow and the arrow
    [89642, 90185, 93506, 92041, 92855, 93864, 93506], // the rest of the teapot
    [92855, 93683, 94141, 95168], [93683, 93085], // his head
    [93864, 96465, 98688, 98412, 98032, 95347, 95241, 98032], // his back and his legs
  ],
};

// Stars of a neighbour that the lines go past instead of through.
const NOT_THEIRS = {
  Eri: [12770], // Pi Ceti, which the whale uses himself
};

if (!SRC || !CULTURES) {
  console.error(
    "usage: node tools/build-data.js <path to d3-celestial/data> <Stellarium's skycultures>"
  );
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
const info = read("constellations.json").features;

const rad = Math.PI / 180;
stars.forEach((s) => {
  const [ra, dec] = [s.ra * rad, s.dec * rad];
  s.v = [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)];
});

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

// Stars that d3-celestial has no name for, or the wrong one, checked against the lists in
// stars/default of Stellarium's data folder.
const CORRECTED = {
  23595: "Gamma 1 Caeli",
  27890: "HD 40409", // 36 is its number in another catalogue than Flamsteed's
  29997: "HD 42818",
  33694: "HD 49878",
  37229: "k Puppis", // not the Greek letter kappa
  44700: "HD 77912",
  109754: "HD 211073",
};

function designation(hip) {
  if (CORRECTED[hip]) return CORRECTED[hip];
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
  if (n.var) return `${n.var} ${gen}`; // as a star that changes in brightness
  return n.hd || n.hip || null;
}

// ---- stick figures -------------------------------------------------------
// The lines of a figure as chains of stars, each carrying on from the end of another
// where it can. The file says some of them twice, and has a few from a star to itself.
function chainsOf(pairs) {
  const chains = [];
  const drawn = new Set();
  for (const [a, b] of pairs) {
    const line = [a, b].sort().join();
    if (a === b || drawn.has(line)) continue;
    drawn.add(line);
    const chain = chains.findLast((c) => [c[0], c.at(-1)].some((end) => end === a || end === b));
    if (!chain) chains.push([a, b]);
    else if (chain.at(-1) === a) chain.push(b);
    else if (chain.at(-1) === b) chain.push(a);
    else chain.unshift(chain[0] === a ? b : a);
  }
  return chains;
}

// Each line of a chart's file: a constellation, how many lines it has, and the two stars at
// the ends of each, by Hipparcos id. A version with a star we do not have is left out.
const known = new Set(stars.map((s) => s.hip));
function readChart(chart) {
  const figures = {};
  const file = path.join(CULTURES, chart, "constellationship.fab");
  for (const row of fs.readFileSync(file, "utf8").split("\n")) {
    const [id, count, ...hips] = row.trim().split(/\s+/);
    if (!cons[id]) continue;
    const pairs = [];
    for (let i = 0; i < hips.length; i += 2) pairs.push([+hips[i], +hips[i + 1]]);
    if (pairs.length !== +count) throw new Error(`cannot read the figure of ${id} in ${chart}`);
    const chains = pairs.flat().every((hip) => known.has(hip)) ? chainsOf(pairs) : [];
    if (chains.length) figures[id] = chains;
  }
  return figures;
}

function piecesOf(chains) {
  const pieces = [];
  for (const chain of chains) {
    const touching = pieces.filter((p) => chain.some((hip) => p.has(hip)));
    touching.forEach((p) => pieces.splice(pieces.indexOf(p), 1));
    pieces.push(new Set([...chain, ...touching.flatMap((p) => [...p])]));
  }
  return pieces.length;
}
const sizeOf = (chains) => new Set(chains.flat()).size;

const charts = CHARTS.map(readChart);
for (const [id, c] of Object.entries(cons)) {
  const versions = charts.map((figures) => figures[id]).filter(Boolean);
  versions.sort((a, b) => piecesOf(a) - piecesOf(b) || sizeOf(b) - sizeOf(a));
  const theirs = (hip) => !NOT_THEIRS[id]?.includes(hip);
  c.lines = (BY_HAND[id] || versions[0] || []).map((chain) => chain.filter(theirs));
}
const used = new Set(Object.values(cons).flatMap((c) => c.lines.flat())); // in a figure
for (const [id, c] of Object.entries(cons)) {
  if (!c.lines.length) throw new Error(`there is no figure for ${id}`);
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
const figuresFrom =
  "// The figures are the most connected ones of the charts of the International Astronomical\n" +
  "// Union, Stellarium (https://stellarium.org) and H. A. Rey, taken from Stellarium and joined\n" +
  "// into chains. They are CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/).\n";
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
    figuresFrom +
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
  `${keep.length} + ${bytes.length / 3} stars, ${Object.keys(cons).length} constellations`
);
