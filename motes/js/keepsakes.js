// What the attic is full of in the end: one keepsake for each light that comes home, and the cat.
// js/beam.js is the room around them and says where each one stands.
//
// Nothing here is a finished colour. A thing says for each pixel what it is made of (a name from
// STUFF) and how light that is, from 0 to 1. The room adds its own light and picks the colour, so
// everything goes with the hour. The painter `p` that it hands over can do this:
//   p.dot(x, y, stuff, light, own)          one pixel. `own` is light that comes from the thing itself
//   p.line(x0, y0, x1, y1, stuff, light, thick)
//   p.art(drawing, x, y, turn)              a drawing with the middle of its lowest row at x, y.
//                                           turn: 1 as it is, -1 from the other side, 0.3 nearly edge on
//   p.see(x, y), p.look(x, y)               what is painted there already, and to paint it again
//   p.late                                  0 by day, 1 at night
//   p.above, p.ground                       where threads hang from, and where the wall meets the floor
(function () {
  const { TAU, clamp, lerp, smooth, random, noise, bayer } = MOTES.tools;

  // ---- colours, from dark to light ---------------------------------------
  // `own` says how much of its own colour a thing keeps in the light of the room. What glows
  // looks the same at any hour.
  const STUFF = {
    wood: null, // the room itself: it has a row of colours for each hour, in js/beam.js
    sky: null, // and what is outside the skylight too
    lamp: { glows: true, row: ["#2a1420", "#6b3428", "#b5642f", "#e89a44", "#f5d391", "#fdebbf", "#fffae6"] },
    brass: { own: 0.8, row: ["#140e1a", "#33202a", "#664032", "#a06c3c", "#d4a04e", "#f2cf7c", "#fff3c8"] },
    iron: { own: 0.7, row: ["#07070f", "#12121e", "#20212f", "#343644", "#565a66", "#8d9296", "#dadcd2"] },
    fur: { own: 0.72, row: ["#1c1018", "#40222a", "#7a4032", "#b5683c", "#dd954f", "#f6c985", "#fff2d8"] },
    paper: { own: 0.7, row: ["#1d1a2c", "#443c4a", "#766a6c", "#a89a8c", "#d3c6ac", "#f0e6ca", "#fffcee"] },
    blue: { own: 0.8, row: ["#0d1428", "#1b2c48", "#2f4c6c", "#4a7290", "#74a0b4", "#a9ccd2", "#e2f3ee"] },
    leaf: { own: 0.85, row: ["#0c1a1e", "#17352c", "#2b5738", "#4c7d40", "#7ca64c", "#b4cf6a", "#eaf2ac"] },
    pink: { own: 0.85, row: ["#2a1230", "#5a2347", "#97405f", "#d06a7e", "#f39aa0", "#ffc6c0", "#fff0e4"] },
    clay: { own: 0.8, row: ["#1e0f1a", "#48212a", "#7e3a30", "#b55a3c", "#dd8352", "#f4b27e", "#ffe2bd"] },
    red: { own: 0.85, row: ["#200c1c", "#4c1628", "#84242e", "#bd3d35", "#e36a48", "#f8a272", "#ffdcb4"] },
    teal: { own: 0.85, row: ["#08182a", "#0f3346", "#1c5866", "#358587", "#62b3a5", "#a2dac2", "#e6f7e2"] },
    water: { own: 0.85, row: ["#081a2c", "#10384c", "#1d5f6c", "#3a8c8c", "#6fbbae", "#b0e0cc", "#effbee"] },
    deep: { own: 0.9, row: ["#050a1e", "#0a1636", "#122850", "#1f4470", "#3a6c96", "#74a6c0", "#cfeaee"] },
    jelly: { glows: true, row: ["#2a1038", "#6a2458", "#b8446a", "#f07a70", "#ffa78f", "#ffd2b4", "#fff4e4"] },
    sunset: { own: 0.92, row: ["#1b1338", "#46205e", "#8a2f68", "#cf4c5c", "#f58450", "#ffc468", "#fff3bd"] },
    snow: { own: 0.8, row: ["#141c34", "#2f4060", "#5b7494", "#90aec2", "#c2d8e0", "#e8f4f4", "#ffffff"] },
    bird: { own: 0.8, row: ["#07070f", "#141527", "#222840", "#38485e", "#587080", "#93a49a", "#e8dcc0"] },
    sand: { own: 0.8, row: ["#20121a", "#4a2c2c", "#85573c", "#bb8a52", "#dfb673", "#f5dca2", "#fff6dc"] },
    black: { own: 1, row: ["#020207", "#030309", "#06060f", "#0b0b18", "#171731", "#3a3450", "#9a90b0"] },
  };

  // ---- drawings ----------------------------------------------------------
  // A letter for each pixel, and what the letters mean: [stuff, light, own].
  const drawing = (key, text) => {
    const rows = text.trim().split("\n").map((row) => row.trim());
    const wide = Math.max(...rows.map((row) => row.length));
    return {
      wide,
      tall: rows.length,
      cells: rows.flatMap((row) => Array.from({ length: wide }, (_, i) => key[row[i]] || null)),
    };
  };

  const WHALE = drawing(
    { d: ["blue", 0.32], b: ["blue", 0.5], c: ["blue", 0.68], l: ["blue", 0.88], w: ["paper", 0.86], g: ["paper", 0.6], k: ["black", 0], f: ["blue", 0.42] },
    `
    ...............llllllllll.......................
    .........lllllllcccccccccllll...................
    ......lllccccccccccccccccccccllll............ll.
    ....llccccccccccccccccccccccccccclll........lcb.
    ...lccccccccccccccccccccccccccccccccll.....lccb.
    ..lcccccccccccccccccccccccccccccccccccll..lccb..
    .lcccccccccccccccccccccccccccccccccccccclllcb...
    .cccccccccccccccccbbbbbbbbbbbbccccccccccccccb...
    bccccckccccccbbbbbbbbbbbbbbbbbbbbbbccccbbccccb..
    bbbbcccccccbbbbbbbbbbbbbbbbbbbbbbbbbbbb...bbccb.
    wwwbbbbbbbbbbbffbbbbbbbbbbbbbbbbbbddd......bbcb.
    .wwwwwwwwbbbbbfffbbbbbbbbbbbbbdddd..........bbb.
    .wgwgwgwgwwwwfffffbbbbddddddddd..............bb.
    ..wgwgwgwgwgwwfffffdddddddd.....................
    ...wwwgwgwgwwwwfffff............................
    .....wwwwwwwwwwwfffff...........................
    ..................fff...........................
    ....................f...........................
    `
  );
  const CALF = drawing(
    { b: ["blue", 0.55], l: ["blue", 0.8], w: ["paper", 0.8], k: ["black", 0] },
    `
    ..llll.....l
    .lbbbbbb..lb
    lkbbbbbbbbb.
    wwwbbbbb..b.
    ..ww........
    `
  );
  const STAR = drawing(
    { y: ["brass", 0.85], o: ["brass", 0.6] },
    `
    ..y..
    .yyo.
    yyyoo
    .yoo.
    .o.o.
    `
  );
  const POT = drawing(
    { l: ["clay", 0.86], c: ["clay", 0.66], d: ["clay", 0.46], s: ["clay", 0.3], e: ["fur", 0.18] },
    `
    .eeeeeeeeeeeee.
    ddccccccccclllc
    ddccccccccclllc
    .ssssssssddddd.
    .sdccccccccllc.
    .sdccccccccllc.
    ..sdcccccclcc..
    ..sdcccccclcc..
    ..sddccccclcc..
    ...sddcccccc...
    ...sssddddd....
    `
  );
  // A leaf that has just come out, one that has grown, and a blossom.
  const LEAVES = [
    drawing({ a: ["leaf", 0.95] }, "a."),
    drawing({ a: ["leaf", 0.9], b: ["leaf", 0.62] }, ".aa\nab."),
    drawing({ a: ["leaf", 0.92], b: ["leaf", 0.66], c: ["leaf", 0.46] }, "..aaa\n.abbb\nabbc.\n.c..."),
    drawing({ a: ["leaf", 0.82], b: ["leaf", 0.55], c: ["leaf", 0.4] }, "..aaaa\n.aabbc\nabbcc.\n.cc..."),
  ];
  const BLOSSOM = drawing({ p: ["pink", 0.86], q: ["pink", 0.62], y: ["lamp", 0.66] }, ".p.\npyq\n.q.");

  const ENGINE = drawing(
    {
      r: ["red", 0.62], h: ["red", 0.86], d: ["red", 0.4], k: ["iron", 0.34], i: ["iron", 0.62], b: ["brass", 0.82],
      w: ["lamp", 0.5], l: ["lamp", 0.86], o: ["iron", 0.2], c: ["brass", 0.6],
    },
    `
    .bbb.....kkkkkkk
    ..k......iiiiiii
    ..k...b..rwwrwwr
    ..k...b..rwwrwwr
    .hhhhhhhhhrrrrrr
    lrrrrrrrrrrrrrrr
    .rrrrrrrrrrddddr
    .ddddddddddddddd
    kkkkkkkkkkkkkkkk
    .oco.oco.oocoo..
    ..o...o...ooo...
    `
  );
  const WAGON = drawing(
    { t: ["teal", 0.6], h: ["teal", 0.82], d: ["teal", 0.4], c: ["paper", 0.8], k: ["iron", 0.34], i: ["iron", 0.6], w: ["lamp", 0.52], o: ["iron", 0.2], b: ["brass", 0.6] },
    `
    ..iiiiiiiii..
    .hhhhhhhhhhh.
    .twwtwwtwwtt.
    .twwtwwtwwtt.
    .ccccccccccc.
    .ddddddddddd.
    kkkkkkkkkkkkk
    ..obo...obo..
    ...o.....o...
    `
  );

  const BIRD = drawing(
    { k: ["bird", 0.42], j: ["bird", 0.68], g: ["leaf", 0.55], v: ["pink", 0.36], w: ["paper", 0.86], l: ["clay", 0.62] },
    `
    .kkggk.......
    .kgwvkjj.....
    .kkgkkkkjj...
    .kwvkwkkkkj..
    ..kgkkwkkkkj.
    ..kkwvkkkkkkk
    ...kkkkkkk.kkk
    ....kkkk......
    .....l.l......
    ....ll.ll.....
    `
  );
  // Its head: looking on, singing, and with the feathers up.
  const HEADS = [
    drawing({ k: ["bird", 0.44], j: ["bird", 0.7], e: ["paper", 1], y: ["lamp", 0.62] }, "..kjj.\n.kkekj\nyykkkk\n..kkkk"),
    drawing({ k: ["bird", 0.44], j: ["bird", 0.7], e: ["paper", 1], y: ["lamp", 0.62] }, "y.kjj.\nyykekj\n.ykkkk\n..kkkk"),
  ];

  const CAMEL = drawing(
    { s: ["sand", 0.64], l: ["sand", 0.86], d: ["sand", 0.44], k: ["black", 0], r: ["red", 0.58], h: ["red", 0.8], y: ["brass", 0.84] },
    `
    .............hhh.........
    ............hrrrr........
    ...........lrrrrrs.......
    ..........lhyhyhyrs......
    .........llrrrrrrrss.....
    ......llllsrrrrrrrssss...
    .....lssssshyhyhyhsssssl.
    .....sssssssrrrrrsssssssd
    ......ssssssy.y.yssssssdd
    .......dsssssssssssssdd.d
    ........dddsssssssdddd..d
    `
  );
  const CAMEL_HEAD = drawing(
    { s: ["sand", 0.68], l: ["sand", 0.92], d: ["sand", 0.44], k: ["black", 0], r: ["red", 0.62] },
    `
    ...l.l.
    .lllls.
    lskssr.
    ssssrs.
    .dd.rss
    ....sss
    ....dss
    `
  );
  const HOUSES = [
    drawing({ r: ["red", 0.8], s: ["red", 0.55], w: ["paper", 0.95], d: ["paper", 0.6], y: ["lamp", 0.55] }, ".rrs.\nrrrss\n.wyd.\n.wdd."),
    drawing({ r: ["blue", 0.72], s: ["blue", 0.5], w: ["paper", 1], d: ["paper", 0.64], y: ["lamp", 0.55] }, ".r...\n.r...\nrrs..\nwdrss\nwdwyd\nwdwdd"),
    drawing({ r: ["sand", 0.8], s: ["sand", 0.55], w: ["paper", 0.9], d: ["paper", 0.6], y: ["lamp", 0.55] }, "rrrs\nwydd"),
    drawing({ a: ["leaf", 0.95], b: ["leaf", 0.66], c: ["fur", 0.4] }, ".a.\naab\naab\nabb\n.c."),
  ];

  // ---- the keepsakes -----------------------------------------------------
  // Each is made once for its spot { x, y, small, r }, and hands back:
  //   box                       what it covers: [left, top, right, bottom]
  //   draw(p, t, dt, me)        me.age: seconds since it came, me.poked: seconds since somebody
  //                             pressed it, me.others: how many lights came home after it
  //   behind(p, t, dt, me)      optional: the part of it that is behind the cat, painted before
  //   sound                     optional: what pressing it sounds like
  const things = {
    // A wooden whale with its calf and a star, on threads. The air turns them.
    whale({ x, y }) {
      let turn = 0.5;
      return {
        box: [x - 25, y - 30, x + 25, y + 20],
        sound: "creak",
        draw(p, t, dt, me) {
          turn += dt * (0.22 + 0.1 * Math.sin(t * 0.13) + 3.2 * Math.exp(-me.poked * 0.7));
          const bob = Math.round(Math.sin(t * 0.5) * 0.8);
          const bar = y - 26;
          p.line(x, p.above(x), x, bar, "paper", 0.34);
          const arm = [Math.cos(turn * 0.6) * 24, Math.sin(turn * 0.6) * 3];
          const hang = (side) => {
            const [hx, hy] = [Math.round(x + arm[0] * side), Math.round(bar + arm[1] * side)];
            p.line(x, bar, hx, hy, "brass", 0.62);
            const low = hy + (side > 0 ? 42 : 13);
            p.line(hx, hy, hx, low - 4, "paper", 0.3);
            p.art(side > 0 ? CALF : STAR, hx, low, clearly(Math.cos(turn * (side > 0 ? 1.4 : 1.9) + side)));
          };
          const near = arm[1] > 0 ? 1 : -1;
          hang(-near);
          const wide = clearly(Math.cos(turn));
          const [front, back] = [Math.round(x - 11 * wide), Math.round(x + 9 * wide)];
          p.line(x, bar, front, y - 8 + bob, "paper", 0.36);
          p.line(x, bar, back, y - 8 + bob, "paper", 0.36);
          p.art(WHALE, x, y + 8 + bob, wide);
          p.line(x - 1, bar - 1, x + 1, bar - 1, "brass", 0.85);
          hang(near);
        },
      };
    },

    // A cherry tree, still small. It has a new leaf for every light that comes home after it, and
    // grows some while you watch.
    tree({ x, y, r }) {
      const TALL = 27;
      // Twigs: where they leave the stem, and where they end.
      const twigs = [[0.42, -9, 0.62], [0.55, 9, 0.78], [0.72, -7, 0.98], [0.8, 6, 1.06], [0.95, -1, 1.2]];
      const leaves = [];
      twigs.forEach(([from, dx, to], i) => {
        for (let k = 0; k < 4; k++) {
          const u = 1 - k * 0.27;
          leaves.push({
            x: dx * u + (r() - 0.5) * 3,
            y: -lerp(from, to, u) * TALL - 1 + (k % 2) * 3,
            way: k % 2 === (dx > 0 ? 1 : 0) ? 1 : -1,
            when: k * 5 + ((i * 2) % 5),
            pink: k === 1,
          });
        }
      });
      const falling = { at: -1, x: 0, y: 0 };
      return {
        box: [x - 14, y - 46, x + 14, y],
        sound: "paper",
        draw(p, t, dt, me) {
          const grown = 9 + me.others * 0.8 + Math.min(4, me.age / 25);
          const top = y - 10;
          const wind = (k) => Math.round(Math.sin(t * 0.7 + k * 0.5) * 0.8 * k + (me.poked < 1.5 ? Math.sin(me.poked * 16) * (1.5 - me.poked) * k : 0));
          p.art(POT, x, y);
          for (let j = 0; j <= TALL; j++) {
            const k = j / TALL;
            const bend = Math.round(Math.sin(k * 3) * 2) + wind(k);
            p.dot(x + bend, top - j, "fur", 0.34 + 0.1 * k);
            if (k < 0.55) p.dot(x + bend + 1, top - j, "fur", 0.62);
          }
          for (const [from, dx, to] of twigs) {
            const sway = wind(to);
            p.line(x + Math.sin(from * 3) * 2, top - from * TALL, x + dx + sway, top - to * TALL, "fur", 0.4);
          }
          for (const l of leaves) {
            const old = grown - l.when;
            if (old <= 0) continue;
            const [lx, ly] = [x + l.x + wind(-l.y / TALL), top + l.y];
            if (l.pink && old > 2) p.art(BLOSSOM, lx, ly, 1);
            else p.art(LEAVES[Math.min(3, Math.floor(old * 0.9))], lx + l.way * 2, ly + 1, l.way);
          }
          // Now and then a petal comes down.
          if (falling.at < 0 && (me.poked < 0.1 || t % 23 < dt)) Object.assign(falling, { at: 0, x: x + 5, y: top - 18 });
          if (falling.at >= 0) {
            falling.at += dt;
            const fy = falling.y + falling.at * 7;
            if (fy > y + 3) falling.at = falling.at > 9 ? -1 : falling.at;
            const py = Math.min(fy, y + 3);
            const px = falling.x + (fy > y + 3 ? 0 : Math.sin(falling.at * 2.2) * 5) + falling.at;
            if (falling.at >= 0) for (const i of [0, 1]) p.dot(Math.min(px, x + 13) + i, py, "pink", 0.8 - i * 0.2);
          }
        },
      };
    },

    // A black glass ball on a brass foot. Light goes round it instead of past it.
    hole({ x, y }) {
      const [R, FAR] = [9.5, 21];
      const cy = y - 13;
      const was = new Float64Array((FAR * 2 + 1) ** 2);
      return {
        box: [x - 12, y - 25, x + 12, y],
        draw(p, t, dt, me) {
          // Where a ray that arrives here comes from: past the ball it is bent, and close to it
          // it comes from the other side.
          const pull = R * R * (1 + 0.5 * Math.exp(-me.poked * 1.4) * Math.sin(me.poked * 9) + 0.05 * Math.sin(t * 0.8));
          for (let j = -FAR, k = 0; j <= FAR; j++) {
            for (let i = -FAR; i <= FAR; i++, k++) {
              const d2 = i * i + j * j;
              if (d2 > FAR * FAR || d2 < 30) continue;
              const f = 1 - (pull / d2) * smooth(FAR, FAR * 0.7, Math.sqrt(d2));
              was[k] = p.see(x + i * f, cy + j * f);
            }
          }
          for (let j = -FAR, k = 0; j <= FAR; j++) {
            for (let i = -FAR; i <= FAR; i++, k++) {
              const d = Math.hypot(i, j);
              if (d > FAR) continue;
              if (d < 5.6) p.dot(x + i, cy + j, "black", 0.1);
              else {
                p.look(x + i, cy + j, was[k]);
                // The last ring of light around it, brighter where it comes towards us.
                const angle = Math.atan2(j, i);
                const ring = 1 - Math.abs(d - 6.3) / 0.8;
                if (ring > 0) p.dot(x + i, cy + j, "lamp", 0.42 + 0.3 * Math.cos(angle - 2.6 - Math.sin(t * 0.3) * 0.4), 0.12);
              }
            }
          }
          // Its foot, with three claws
          for (let j = -4; j <= 4; j++) p.dot(x + j, y, "brass", j > 1 ? 0.8 : 0.45);
          for (let j = -2; j <= 2; j++) p.dot(x + j, y - 1, "brass", j > 0 ? 0.9 : 0.55);
          for (let j = 2; j < 5; j++) p.dot(x, y - j, "brass", 0.7);
          for (let j = -4; j <= 4; j++) p.dot(x + j, cy + (Math.abs(j) > 3 ? 7 : Math.abs(j) > 1 ? 8 : 9), "brass", j > 0 ? 0.86 : 0.5);
          // And the thin disc of dust that goes round in front.
          for (let i = -14; i <= 14; i++) {
            const y0 = cy + Math.round(i * -0.16 + Math.sqrt(Math.max(0, 1 - (i / 14.5) ** 2)) * 1.6);
            const spin = 0.12 * Math.sin(i * 0.9 - t * 2.4);
            p.dot(x + i, y0, "lamp", clamp(0.62 - Math.abs(i + 2) * 0.03 + spin, 0.15, 0.95), 0.05);
          }
        },
      };
    },

    // A bowl with one very small koi.
    koi({ x, y }) {
      const [R, cy] = [11, y - 10];
      let swum = 0;
      return {
        box: [x - 12, y - 20, x + 12, y],
        sound: "peek",
        draw(p, t, dt, me) {
          swum += dt * (0.55 + 0.3 * Math.sin(t * 0.21) + 4 * Math.exp(-me.poked * 1.3));
          const level = cy - 5;
          for (let j = -9; j <= 10; j++) {
            for (let i = -R; i <= R; i++) {
              const d = Math.hypot(i, j * 1.06);
              if (d > R + 0.3) continue;
              const [px, py] = [x + i, cy + j];
              if (d > R - 0.9) {
                // The glass: light where it faces the window, and where the light leaves it again.
                const a = Math.atan2(j, i);
                p.dot(px, py, "snow", 0.42 + 0.5 * Math.max(0, Math.cos(a + 0.9)) ** 3 + 0.35 * Math.max(0, Math.cos(a - 2.3)) ** 4);
              } else if (py >= level) {
                const wave = Math.round(Math.sin(i * 0.7 + t * 1.6) * 0.5 * (1 + 2 * Math.exp(-me.poked * 1.5)));
                if (py === level + Math.max(0, wave)) p.dot(px, py, "snow", 0.9);
                else if (py >= level + wave) p.dot(px, py, "water", 0.42 + 0.3 * smooth(4, -9, i - j * 0.6 + 4) + (j < -2 ? 0.1 : 0) + (bayer(px, py) - 0.5) * 0.08);
              }
              if (d < R - 0.9 && j > 7) p.dot(px, py, "sand", 0.5 + 0.3 * (((i * 7 + j * 3) % 5) / 5));
            }
          }
          for (let i = -6; i <= 6; i++) p.dot(x + i, cy - 9, "snow", i > 1 ? 0.95 : 0.6);
          for (const [dx, tall, k] of [[-6, 9, 0], [-4, 6, 2], [6, 7, 4]]) {
            for (let j = 0; j < tall; j++) p.dot(x + dx + Math.round(Math.sin(j * 0.6 + t * 0.9 + k) * 0.8), cy + 7 - j, "leaf", 0.4 + j * 0.05);
          }
          // Round and round, behind the weed and in front of it.
          const side = -Math.sin(swum);
          const [fx, fy] = [x + Math.cos(swum) * 5, cy + 1.5 + Math.sin(swum * 0.7) * 2.4];
          const long = Math.max(2, Math.round(Math.abs(side) * 7));
          const way = side < 0 ? 1 : -1; // where its tail is
          for (let i = 0; i < long; i++) {
            const u = i / Math.max(1, long - 1);
            const bend = Math.round(Math.sin(u * 3 - t * 7) * u * 0.9);
            for (let j = u > 0.2 && u < 0.75 ? -1 : 0; j <= (u > 0.9 ? 1 : 0); j++) {
              p.dot(fx + way * (i - long / 2), fy + j + bend, u > 0.35 && u < 0.6 ? "paper" : "clay", u > 0.85 ? 0.95 : 0.8, 0.1);
            }
          }
          // The water throws a little light on what is left of the bowl.
          for (let k = 0; k < 4; k++) p.dot(x - 13 - k * 1.5 + Math.sin(t + k * 2) * 1.5, y - 1 - (k % 2), "water", 0.5, p.sun * 0.35);
        },
      };
    },

    // The late train, on a ring of track around the cat.
    rain({ x, y, wide, tall, small }) {
      const REST = 1.05; // where on the ring it waits
      const CARS = small ? 2 : 3;
      let at = REST;
      let speed = 0;
      let going = 0; // how far it still has to go
      const puffs = Array.from({ length: 7 }, () => ({ x: 0, y: 0, age: 9 }));
      let puffed = 0;
      const place = (a) => [x + Math.cos(a) * wide, y + Math.sin(a) * tall];
      function half(p, back) {
        // Sleepers first, then the rails, and what stands on them.
        for (let i = 0; i < 46; i++) {
          const a = ((i + 0.5) / 46) * TAU;
          if (Math.sin(a) < 0 !== back) continue;
          const [c, s] = [Math.cos(a), Math.sin(a)];
          p.line(x + c * (wide - 5), y + s * (tall - 2.2), x + c * (wide + 5), y + s * (tall + 2.2), "fur", 0.3);
        }
        for (let i = 0; i < 640; i++) {
          const a = (i / 640) * TAU;
          if (Math.sin(a) < 0 !== back) continue;
          for (const k of [-1, 1]) p.dot(x + Math.cos(a) * (wide + k * 3), y + Math.sin(a) * (tall + k * 1.4), "iron", k > 0 ? 0.56 : 0.44);
        }
        for (let c = CARS - 1; c >= 0; c--) {
          const a = at - gap(c);
          if (Math.sin(a) < 0 !== back) continue;
          const [cx, cy] = place(a);
          const turn = Math.sin(a) > 0 ? 1 : -1; // it goes round with the clock
          p.art(c ? WAGON : ENGINE, cx, cy + 1, turn * Math.max(0.5, Math.abs(Math.sin(a)) ** 0.6));
        }
      }
      // The cars are the same distance apart all the way round, although we see the ring from the side.
      const gap = (c) => (c * 15.5) / wide;
      return {
        box: [x - wide - 8, y - tall - 9, x + wide + 8, y + tall + 2],
        sound: "whistle",
        behind: (p) => half(p, true),
        draw(p, t, dt, me) {
          if (going <= 0 && (me.poked < 0.1 || (me.age > 6 && t % 47 < dt))) going = TAU * (me.poked < 0.1 ? 2 : 1);
          speed += ((going > 0 ? Math.min(0.62, 0.12 + going * 0.5) : 0) - speed) * Math.min(1, dt * 1.6);
          const step = Math.min(going, speed * dt);
          going -= step;
          at = (at + step) % TAU;
          half(p, false);
          puffed += dt * speed * 5;
          const [ex, ey] = place(at);
          const nose = Math.sin(at) > 0 ? -5 : 5;
          if (puffed > 1 && going > 0) {
            puffed = 0;
            Object.assign(puffs.reduce((a, b) => (a.age > b.age ? a : b)), { x: ex + nose, y: ey - 11, age: 0 });
          }
          for (const s of puffs) {
            if (s.age > 2.4) continue;
            s.age += dt;
            const size = 1 + s.age * 0.9;
            for (let j = -2; j <= 2; j++) {
              for (let i = -2; i <= 2; i++) {
                if (i * i + j * j > size * size || bayer(s.x + i, s.y + j - s.age * 6) < s.age / 2.4) continue;
                p.dot(s.x + i - s.age * 1.5, s.y + j - s.age * 6, "snow", 0.86 - s.age * 0.1);
              }
            }
          }
        },
      };
    },

    // Photographs of sunsets. In each of them the sun is still going down.
    sunsets({ x, y, small }) {
      const all = [
        { x: 0, y: 0, lean: 0.1, kind: "sea" },
        { x: 20, y: -5, lean: -0.08, kind: "hills" },
        { x: 40, y: 2, lean: 0.06, kind: "palm" },
        { x: 13, y: 20, lean: -0.05, kind: "town" },
        { x: 33, y: 24, lean: 0.12, kind: "birds" },
      ].slice(0, small ? 3 : 5);
      const picture = (kind, u, v, sink, t) => {
        // u to the right and v down, from 0 to 10. The answer is a light in the row of sunset.
        const line = kind === "hills" ? 6.4 + Math.sin(u * 0.7) * 1.2 : kind === "town" ? 7 - [0, 2, 2, 0, 3, 1, 1, 4, 0, 2, 1][u] : kind === "birds" ? 9 : 6.5;
        const [sx, sy] = [kind === "sea" ? 5 : kind === "palm" ? 6.5 : 3.5, lerp(2, line + 2.5, sink)];
        const sun = Math.hypot(u - sx, v - sy);
        const sky = 0.86 - sink * 0.42 - (line - v) * 0.07;
        if (kind === "palm") {
          if (v > 8 || (Math.round(2.6 + (8 - v) * 0.15) === u && v > 3)) return 0.05;
          if ((v === 3 && u > 0 && u < 6) || (v === 4 && (u === 0 || u === 6 || u === 1 || u === 5)) || (v === 2 && (u === 2 || u === 4))) return 0.1;
        }
        if (v >= line) {
          if (kind === "sea" || kind === "palm") return Math.abs(u - sx) < 1.6 && (v + Math.floor(t * 0.8)) % 2 === 0 ? 0.9 - sink * 0.3 : sky * 0.55;
          return v > line + 2 ? 0.06 : 0.16;
        }
        if (sun < 2.3) return 1 - sink * 0.2;
        if (kind === "birds" && ((v === 3 && (u === 2 || u === 4 || u === 7)) || (v === 2 && (u === 3 || u === 8)))) return 0.12;
        return clamp(sky + (sun < 3.6 ? 0.12 : 0), 0.2, 0.9);
      };
      const last = all.length > 3 ? 42 : 18;
      return {
        box: [x - 1, y - 8, x + 55, y + last],
        sound: "paper",
        draw(p, t, dt, me) {
          all.forEach((one, n) => {
            const flap = me.poked < 2 ? Math.sin(me.poked * 13 + n) * (2 - me.poked) * 0.09 : Math.sin(t * 0.4 + n * 2) > 0.97 ? 0.05 : 0;
            const sink = (t / 90 + n * 0.23) % 1;
            // Backwards, from where a pixel is to which one of the picture that is: no holes that way.
            for (let b = -2; b < 20; b++) {
              for (let a = -3; a < 19; a++) {
                const j = b - Math.round((a - 7) * one.lean);
                const i = a + Math.round(j * (one.lean + flap));
                if (i < 0 || j < 0 || i > 14 || j > 16) continue;
                const [px, py] = [x + one.x + a, y + one.y + b];
                const inside = i > 1 && i < 13 && j > 1 && j < 13;
                if (inside) p.dot(px, py, "sunset", picture(one.kind, i - 2, j - 2, smooth(0.05, 0.95, sink), t), 0.12);
                else p.dot(px, py, "paper", i === 14 || j === 16 ? 0.5 : 0.8);
              }
            }
            p.dot(x + one.x + 7, y + one.y, "red", 0.9, 0.1);
            p.dot(x + one.x + 6, y + one.y, "red", 0.6, 0.1);
          });
        },
      };
    },

    // Skis and a hat. The snow on them has been melting all day and is never gone.
    aurora({ x, y, small, r }) {
      const tall = small ? 60 : 82;
      // The left side of a ski at a height from 0 to 1, with the tip bent forward.
      const ski = (foot, lean) => (k) => foot + lean * k + 40 * Math.max(0, k - 0.9) ** 1.5 * 2;
      const skis = [ski(x - 9, 7), ski(x + 3, 3)];
      const drops = [0, 1].map((i) => ({ i, k: 0.97, wait: 2 + r() * 4 }));
      const rings = { age: 9 };
      let clump = 9; // seconds since a lump of snow fell
      return {
        box: [x - 13, y - tall - 6, x + 16, y],
        draw(p, t, dt, me) {
          if (me.poked < 0.05) clump = 0;
          clump += dt;
          // The puddle, and two poles behind the skis
          for (let j = -1; j <= 1; j++) {
            for (let i = -13; i <= 13; i++) {
              if ((i / 13) ** 2 + (j / 1.8) ** 2 > 1) continue;
              const ring = rings.age < 1.6 && Math.abs(Math.hypot(i, j * 4) - rings.age * 7) < 1;
              p.dot(x + i, y + 1 + j, "water", ring ? 0.95 : 0.46 + (j < 0 ? 0.16 : 0));
            }
          }
          for (const [foot, lean] of [[-1, 12], [10, -2]]) {
            const top = y - tall * 0.72;
            p.line(x + foot, y, x + foot + lean, top, "iron", 0.7);
            p.line(x + foot + lean, top, x + foot + lean, top - 6, "fur", 0.42, 2);
            for (const k of [-2, -1, 0, 1, 2]) p.dot(x + foot + k + lean * 0.06, y - 5 + (Math.abs(k) > 1 ? 0 : 1), "iron", 0.86);
          }
          skis.forEach((at) => {
            for (let j = 0; j <= tall; j++) {
              const k = j / tall;
              const left = Math.round(at(k));
              const wide = k > 0.985 ? 1 : k > 0.96 ? 2 : 4;
              const band = (k > 0.74 && k < 0.77) || (k > 0.79 && k < 0.82);
              for (let i = 0; i < wide; i++) p.dot(left + i + (wide < 4 ? 1 : 0), y - j, band ? "paper" : "red", i === 3 ? 0.9 : i === 1 ? 0.5 : i ? 0.64 : 0.42);
            }
            const [left, up] = [Math.round(at(0.42)), Math.round(y - tall * 0.42)];
            for (let j = 0; j < 4; j++) for (let i = -1; i < 5; i++) if (j % 3 === 0 || i < 1 || i > 3) p.dot(left + i, up - j, "iron", i > 2 ? 0.8 : 0.5);
          });
          // Snow on the bindings and on one tip
          const heap = (k, n, wide, high) => {
            const [left, up] = [Math.round(skis[n](k)), Math.round(y - tall * k)];
            for (let i = -1; i <= wide; i++) {
              const top = Math.round(high * Math.sin(((i + 1.5) / (wide + 2)) * Math.PI));
              for (let j = 0; j <= top; j++) p.dot(left + i, up - j, "snow", j === top ? 1 : i > wide / 2 ? 0.84 : 0.66);
            }
          };
          heap(0.47, 0, 5, clump < 20 ? 1.4 : 3);
          heap(0.47, 1, 4, 2.2);
          heap(0.95, 0, 4, 2.4);
          if (clump < 1.2) {
            const fall = y - tall * 0.5 + 60 * clump * clump;
            for (const [i, j] of [[0, 0], [1, 0], [2, 0], [1, -1], [3, 0], [2, -1]]) p.dot(skis[0](0.5) + i, Math.min(y, fall) + j, "snow", 0.9);
            if (Math.abs(fall - y) < 2) rings.age = 0;
          }
          // Drops run down and fall into the puddle.
          rings.age += dt;
          for (const d of drops) {
            d.wait -= dt;
            if (d.wait > 0) continue;
            d.k -= dt * (0.1 + (0.98 - d.k) * 0.9);
            const left = skis[d.i](Math.max(0, d.k));
            p.dot(left + 2, y - tall * d.k, "snow", 1, 0.1);
            p.dot(left + 2, y - tall * d.k - 1, "snow", 0.74);
            if (d.k <= 0) {
              Object.assign(d, { k: d.i ? 0.45 : 0.97, wait: 2.5 + r() * 5 });
              rings.age = 0;
            }
          }
          // A woolly hat over the other tip
          const [hx, hy] = [Math.round(skis[1](0.96)) + 2, y - tall];
          for (let j = 0; j < 10; j++) {
            const half = j > 6 ? 6 : Math.round([1, 3, 4, 5, 5, 5, 5][j]);
            for (let i = -half; i <= half; i++) {
              const rib = (i + 20) % 2;
              const star = j === 4 && (i + 21) % 3 === 0;
              if (j > 6) p.dot(hx + i, hy - 3 + j, "paper", (i > 2 ? 0.84 : 0.66) - rib * 0.14);
              else p.dot(hx + i, hy - 3 + j, star ? "paper" : "teal", star ? 0.86 : 0.52 + (i > 1 ? 0.16 : 0));
            }
          }
          for (const [i, j] of [[-1, 0], [0, 0], [1, 0], [-1, 1], [0, 1], [1, 1], [0, -1]]) p.dot(hx + i, hy - 5 + j, "paper", i > 0 || j < 0 ? 0.95 : 0.7);
        },
      };
    },

    // One of the four thousand.
    starlings({ x, y }) {
      let [head, up, next] = [0, 1, 2]; // which drawing, looking left or right, when it looks elsewhere
      const r = random(8);
      return {
        box: [x - 8, y - 14, x + 8, y],
        sound: "peek",
        draw(p, t, dt, me) {
          next -= dt;
          if (next < 0) {
            [head, up] = r() < 0.2 ? [1, up] : [0, r() < 0.55 ? 1 : -1];
            next = head ? 0.9 : 0.7 + r() * 3.4;
          }
          // Pressed, it takes a turn through the room and comes back.
          const k = me.poked / 3.2;
          if (k < 1) {
            const a = k * TAU;
            const [fx, fy] = [x + Math.sin(a) * 34 + 10 * Math.sin(k * Math.PI), y - 5 - (1 - Math.cos(a)) * 26];
            const flap = Math.sin(me.poked * 22);
            const way = Math.cos(a) > 0 ? 1 : -1; // which way it flies
            for (let i = -5; i <= 4; i++) {
              const fat = i < -3 ? 0 : i > 3 ? 0 : 1;
              for (let j = 0; j <= fat; j++) p.dot(fx + i * way, fy + j - (i > 1 ? 1 : 0), i > 3 ? "lamp" : "bird", i > 3 ? 0.62 : 0.8 - j * 0.2, 0.05);
            }
            // The wing: long when it is up or down, short in between.
            for (let j = 1; j <= 7; j++) {
              for (let i = 0; i < 4 - j * 0.4; i++) p.dot(fx + way * (1 - i - j * 0.6), fy - Math.round(j * flap), "bird", 0.95 - i * 0.12, 0.06);
            }
            return;
          }
          const hop = me.poked < 3.5 ? 1 : 0;
          p.art(BIRD, x, y - hop);
          p.art(HEADS[head], x - 4 + (up < 0 ? 1 : 0), y - 9 - hop - (head && Math.sin(t * 9) > 0 ? 1 : 0), up);
        },
      };
    },

    // A globe with a village on top.
    planet({ x, y }) {
      const [R, cy] = [9, y - 15];
      const land = new Uint8Array(64 * 32);
      for (let j = 0; j < 32; j++) {
        for (let i = 0; i < 64; i++) {
          const [a, b] = [(i / 64) * TAU, (j / 31 - 0.5) * Math.PI];
          const v = noise(Math.cos(a) * Math.cos(b) * 1.5 + 4, Math.sin(a) * Math.cos(b) * 1.5, Math.sin(b) * 1.5 + 2);
          land[j * 64 + i] = b < -0.75 || v > 0.05 ? (v > 0.3 ? 2 : 1) : 0;
        }
      }
      const village = [[1, 0], [0, 1.8], [3, 3.1], [2, 4.3], [3, 5.3]];
      let turn = 0;
      return {
        box: [x - 13, y - 30, x + 13, y],
        draw(p, t, dt, me) {
          turn += dt * (0.16 + 5 * Math.exp(-me.poked * 0.9));
          for (let i = -6; i <= 6; i++) {
            p.dot(x + i, y, "fur", i > 2 ? 0.66 : 0.4);
            if (Math.abs(i) < 5) p.dot(x + i, y - 1, "fur", i > 1 ? 0.84 : 0.5);
          }
          for (let j = 2; j < 5; j++) p.dot(x, y - j, "brass", 0.75);
          for (let j = -R; j <= R; j++) {
            for (let i = -R; i <= R; i++) {
              const d = Math.hypot(i, j) / (R + 0.35);
              if (d > 1) continue;
              const deep = Math.sqrt(1 - d * d);
              // We look down on it a little, so that the village is on our side of the top.
              const [ny, nz] = [(j / R) * 0.9 - deep * 0.42, deep * 0.9 + (j / R) * 0.42];
              const lat = Math.asin(clamp(ny, -1, 1)) / Math.PI + 0.5;
              const lon = (Math.atan2(i / R, nz) + turn) / TAU;
              const what = land[Math.round(lat * 31) * 64 + ((Math.floor(lon * 64) % 64) + 64) % 64];
              const light = clamp(0.4 + (i / R) * 0.26 - (j / R) * 0.3 + deep * 0.12, 0.08, 1);
              p.dot(x + i, cy + j, what ? "leaf" : "water", light + (what === 2 ? 0.12 : 0));
            }
          }
          // The arm that holds it
          for (let a = 0.35; a < 2.9; a += 0.05) p.dot(x - Math.sin(a) * 11.6, cy + Math.cos(a) * 11.6, "brass", 0.5 + 0.3 * (a > 1.6));
          const houses = village.map(([kind, a]) => [kind, Math.sin(a + turn) * 6.6, -Math.cos(a + turn)]);
          houses.sort((a, b) => a[2] - b[2]);
          for (const [kind, dx, near] of houses) p.art(HOUSES[kind], x + dx, cy - 7.2 + near * 1.8 + Math.abs(dx) * 0.25, 1);
        },
      };
    },

    // A jar from where the light runs out, with something in it that makes its own.
    deep({ x, y }) {
      return {
        box: [x - 9, y - 26, x + 9, y],
        sound: "peek",
        draw(p, t, dt, me) {
          const flare = Math.exp(-me.poked * 0.8);
          const beat = (t * 0.55 + 0.2 * Math.sin(t * 0.3)) % 1;
          const squeeze = beat < 0.3 ? smooth(0, 0.3, beat) : smooth(1, 0.3, beat); // quick shut, slow open
          const [jx, jy] = [x + Math.sin(t * 0.23) * 2, y - 13 + Math.sin(t * 0.31) * 3 - squeeze * 1.5];
          for (let j = 0; j < 22; j++) {
            const half = j === 0 ? 6 : j > 19 ? 6 : 8;
            for (let i = -half; i <= half; i++) {
              const [px, py] = [x + i, y - j];
              const glow = Math.max(0, 1 - Math.hypot(px - jx, (py - jy) * 0.9) / (9 + flare * 6)) * (0.8 + flare * 0.4);
              if (Math.abs(i) === half || j === 0) p.dot(px, py, "snow", i === half ? 0.9 : i === -half ? 0.5 : 0.36);
              else if (j > 18) p.dot(px, py, "deep", 0.24);
              else if (j === 18) p.dot(px, py, "snow", 0.66);
              else if (glow * 0.9 > bayer(px, py)) p.dot(px, py, "jelly", 0.16 + glow * 0.16);
              else p.dot(px, py, "deep", 0.3 + 0.22 * (j / 18) + (i > 4 ? 0.12 : 0));
              if (i === half - 2 && j > 4 && j < 15) p.dot(px, py, "snow", 0.8);
            }
          }
          for (let i = -6; i <= 6; i++) for (let j = 0; j < 4; j++) p.dot(x + i, y - 22 - j, "clay", (j === 3 ? 0.8 : 0.5) + (i > 2 ? 0.12 : 0) - (i % 4 === 0 ? 0.1 : 0));
          // It opens like an umbrella and shuts again.
          const wide = 4.6 - squeeze * 1.7;
          const high = 4 + squeeze;
          for (let k = -2; k <= 2; k++) {
            for (let j = 0; j < 8 + (k & 1) * 2; j++) {
              const wave = Math.sin(j * 0.7 - t * 2.2 + k) * (0.3 + j * 0.12);
              if (jy + 1 + j < y - 1) p.dot(jx + k * wide * 0.42 + wave, jy + 1 + j, "jelly", 0.72 - j * 0.05 + flare * 0.2);
            }
          }
          for (let j = 0; j < high; j++) {
            const half = Math.round(wide * Math.sqrt(1 - ((j + 0.2) / (high + 0.4)) ** 2));
            for (let i = -half; i <= half; i++) p.dot(jx + i, jy - j, "jelly", (j === 0 ? 0.92 : 0.6 + (i > 0 ? 0.12 : 0) + (j > 2 ? 0.16 : 0)) + flare * 0.2);
          }
        },
        // Its light in the room around the jar.
        glow: { x, y: y - 13, far: 26, much: 0.5 },
      };
    },

    // A wooden camel on a very long walk along its bit of shelf.
    dunes({ x, y, room = 5 }) {
      let gone = 0;
      return {
        box: [x - 14, y - 24, x + 14, y],
        sound: "creak",
        draw(p, t, dt, me) {
          // A few steps, and then it stands and thinks.
          const walks = t % 19 < 6 || me.poked < 3;
          if (walks) gone += dt * (me.poked < 3 ? 1.6 : 0.8);
          const lap = (gone / (room * 2)) % 2;
          const [back, k] = [lap > 1, lap > 1 ? 2 - lap : lap];
          const cx = x + Math.round((0.5 - k) * room * 2);
          const way = back ? -1 : 1;
          const step = walks ? gone * 2.4 : Math.round(gone * 2.4 / Math.PI) * Math.PI;
          for (const [hip, phase, light] of [[6, 1, 0.4], [-4, 2.6, 0.4], [8, 0, 0.62], [-2, 1.6, 0.62]]) {
            const swing = Math.round(Math.sin(step + phase) * 1.6);
            p.line(cx + way * hip, y - 10, cx + way * (hip + swing), y, "sand", light, 2);
            p.dot(cx + way * (hip + swing) - (back ? -2 : 1), y, "sand", light);
          }
          const nod = Math.round(Math.sin(t * 0.9) * 0.7 + (me.poked < 1.6 ? Math.sin(me.poked * 8) * 1.4 : 0));
          p.art(CAMEL, cx, y - 8, way);
          p.art(CAMEL_HEAD, cx - way * 11, y - 12 + nod, way);
        },
      };
    },
  };
  // Never quite edge on, which would look like nothing.
  function clearly(turn) {
    return Math.abs(turn) < 0.22 ? (turn < 0 ? -0.22 : 0.22) : turn;
  }

  // ---- the cat -----------------------------------------------------------
  // Made of a few round shapes, lit from the window, with stripes. A pose says where the shapes
  // are: [x, y, half its width, half its height, how far it is in front], measured from the
  // middle of the floor under the cat, and the tail: [where it starts x, y, the way it leaves,
  // how much it curls, its length]. Between two poses the shapes just move over.
  const POSES = {
    asleep: {
      back: [0, -13, 25, 13, 0], hip: [13, -10, 14, 10.5, 6], neck: [-13, -9, 8, 7, 1], head: [-17, -9.5, 10.5, 8.2, 9],
      paw: [-8, -3, 5, 2.4, 3], tail: [25, -4, Math.PI, 0, 46],
    },
    awake: {
      back: [1, -12.5, 25, 12.5, 0], hip: [13, -10, 14, 10.5, 6], neck: [-14, -14, 9.5, 10, 4], head: [-17, -22, 10.5, 8.4, 11],
      paw: [-21, -2.8, 8, 2.8, 9], tail: [25, -4, Math.PI, 0, 34],
    },
    stretch: {
      back: [4, -12, 27, 9.5, 0], hip: [21, -13, 12.5, 12.5, 4], neck: [-17, -11, 11, 7, 3], head: [-25, -13, 10.5, 8.2, 11],
      paw: [-38, -2.8, 13, 2.8, 8], tail: [32, -17, Math.PI * 1.62, 1.1, 40],
    },
    sits: {
      back: [0, -20, 12.5, 17, 1], hip: [0, -10, 16, 10.5, 0], neck: [1, -33, 8.5, 8, 1.4], head: [2, -41, 10.4, 8.6, 5],
      paw: [-13, -2.4, 4, 2.4, 1], tail: [12, -3.4, Math.PI * 2, -1.5, 36],
    },
  };
  const BAT = [28, -9, Math.PI * 1.52, 0.9, 38]; // its tail when it goes for a mote of dust
  const PARTS = ["back", "hip", "neck", "head", "paw"];
  const EARS = [[-8, -4.5, -10.5, -14, -2, -7.4], [1.5, -7.4, 6, -15, 8.5, -4.6]]; // three corners each, from the middle of the head

  function cat({ x, y, big, reduced, sits = false }) {
    const [LEFT, TOP] = [Math.ceil(56 * big), Math.ceil(60 * big)];
    const [wide, tall] = [LEFT * 2 + 1, TOP + 3];
    const part = new Int8Array(wide * tall); // 0 is nothing
    const high = new Float32Array(wide * tall);
    const light = new Float32Array(wide * tall);
    const stuff = new Uint8Array(wide * tall); // an index in MIX
    const MIX = ["fur", "paper", "leaf", "black", "pink"];
    const r = random(31);

    let pose = sits ? "sits" : "asleep";
    let from = POSES[pose];
    let now = from;
    let moved = 1; // 0 to 1, from the pose before to this one
    let clock = 0;
    let painted = -1;
    let stretched = -99; // when it was stroked last
    let purrs = -99; // and until when it purrs
    let looks = { until: -99, x: 0, y: 0 };
    let sitting = sits ? 70 : 0; // seconds it still wants to sit
    let lying = 0; // and for how long it has not
    let bat = -99; // when its tail last hit at a mote
    let ear = -99;
    let asks = false; // is the pointer near?

    const between = (a, b, k) => {
      const made = {};
      for (const name in a) made[name] = a[name].map((v, i) => lerp(v, b[name][i], k));
      return made;
    };

    function paint(face, gaze) {
      part.fill(0);
      high.fill(-1);
      const breath = Math.sin(clock * (clock < purrs ? 3.2 : 1.35)) > 0.2 ? 0.7 : 0;
      // Which way the head is tilted, and how the ears stand.
      const flick = clock - ear < 0.5 ? Math.sin((clock - ear) * 25) * 1.6 : 0;
      const [hx, hy] = now.head;
      const inEar = (ex, ey) => EARS.findIndex(([ax, ay, bx, by, cx, cy], n) => {
        bx += n ? flick : 0;
        const side = (px, py, qx, qy) => (qx - px) * (ey - py) - (qy - py) * (ex - px);
        const [k, l, m] = [side(ax, ay, bx, by), side(bx, by, cx, cy), side(cx, cy, ax, ay)];
        return (k >= 0 && l >= 0 && m >= 0) || (k <= 0 && l <= 0 && m <= 0);
      });
      const shapes = PARTS.map((name, n) => {
        const [ox, oy, rx, ry, z] = now[name];
        return { ox, oy, rx, ry: ry + (n ? 0 : breath), z };
      });
      for (let j = 0; j < tall; j++) {
        const py = (j - TOP) / big;
        if (py > 0.5) break;
        for (let i = 0; i < wide; i++) {
          const px = (i - LEFT) / big;
          const at = j * wide + i;
          for (let n = 0; n < shapes.length; n++) {
            const { ox, oy, rx, ry, z } = shapes[n];
            const dx = (px - ox) / rx;
            const dy = (py - oy) / ry;
            const inside = 1 - dx * dx - dy * dy;
            if (inside <= 0) continue;
            const up = Math.sqrt(inside);
            if (z + up * 9 < high[at]) continue;
            high[at] = z + up * 9;
            part[at] = n + 1;
            let v = 0.36 + clamp(dx * 0.42 - dy * 0.72 + up * 0.35, -0.4, 1) * 0.36;
            let what = 0;
            if (n === 0 && face !== "away") v -= Math.abs(((px * 0.9 + py * 0.35 + 64) % 8) - 4) < 1.2 && dy < 0.1 ? 0.15 : 0;
            if (n === 0 && face === "away") v -= Math.abs(((py * 1.1 + Math.abs(px) * 0.35 + 80) % 7) - 3.5) < 1 && Math.abs(dx) > 0.24 ? 0.14 : 0;
            if (n === 0 && face === "away" && Math.abs(px - hx * dy * -0.3) < 1.2) v -= 0.12;
            if (n === 1) v -= Math.abs((Math.hypot(px - ox - 2, py + 4) % 6) - 3) < 0.9 && dy < 0.35 ? 0.12 : 0;
            if (n === 4) [v, what] = [v + 0.16, 1];
            if (n === 3) {
              const [ex, ey] = [px - ox, py - oy];
              const eye = Math.abs(Math.abs(ex + 0.5) - 4.4);
              if (face === "away") v -= ey < 0 && Math.abs(((ex + 21) % 3.6) - 1.8) < 0.6 ? 0.13 : 0;
              else if (face === "awake" && Math.hypot(eye, ey) < 2.3) {
                const pupil = Math.abs(Math.abs(ex + 0.5 - gaze[0]) - 4.4) < 1.15 && Math.abs(ey - gaze[1]) < 1.6;
                [v, what] = pupil ? [0, 3] : [0.86, 2];
              } else if (face === "asleep" && Math.abs(ey - 0.6 + eye * 0.45) < 0.62 && eye < 2.3) v = 0.06;
              else if (face === "happy" && Math.abs(ey + 0.4 - eye * 0.7) < 0.66 && eye < 2.6) v = 0.06;
              else if (Math.abs(ex + 0.5) < 1 && ey > 2 && ey < 3.3) [v, what] = [0.62, 4];
              else if (Math.hypot(Math.abs(ex + 0.5) - 1.7, ey - 4) < 2.3) [v, what] = [0.62 + v * 0.5, 1];
              else if (ey < -3 && Math.abs(((ex + 21) % 3.4) - 1.7) < 0.6) v -= 0.15;
            }
            light[at] = v;
            stuff[at] = what;
          }
          const e = Math.abs(px - hx) < 14 && py < hy - 3 ? inEar(px - hx, py - hy) : -1;
          if (e >= 0 && (part[at] !== 4 || py < hy - 6)) {
            high[at] = now.head[4] + 5;
            part[at] = 6;
            light[at] = e ? 0.56 : 0.42;
            stuff[at] = 0;
            const inner = Math.hypot(px - hx - (e ? 5.6 : -7), py - hy + 8) < 2;
            if (inner && face !== "away") [light[at], stuff[at]] = [0.55, 4];
          }
        }
      }
      // The tail, one round after the other.
      const lifts = clock - bat;
      const up = smooth(0, 0.9, lifts) * smooth(3.4, 2.3, lifts);
      const [tx, ty, way, curl, long] = now.tail.map((v, i) => lerp(v, BAT[i], up));
      const hit = up * 1.1 * Math.exp(-((lifts - 1.45) ** 2) * 14); // one quick flick
      const idle = 0.12 * Math.sin(clock * 0.9) + (clock < purrs ? 0.7 + 0.25 * Math.sin(clock * 2.4) : 0) + (pose === "sits" ? 0.3 * Math.sin(clock * 0.8) : 0);
      let [cx, cy] = [tx, ty];
      const steps = 40;
      for (let k = 0; k <= steps; k++) {
        const u = k / steps;
        const a = way + curl * u + (hit + idle) * smooth(0.55, 1, u);
        cx += (Math.cos(a) * long) / steps;
        cy = Math.min(-2.3, cy + (Math.sin(a) * long) / steps);
        const lie = way < 4 ? 1.7 * Math.sin(u * Math.PI) : 0; // it bends a little round the front
        const fat = 2.9 - 1 * smooth(0.7, 1, u);
        const band = u > 0.92 ? 0.16 : Math.floor(u * 7) % 2 ? -0.05 : 0.1;
        for (let j = Math.floor((cy - lie - fat) * big); j <= (cy - lie + fat) * big; j++) {
          for (let i = Math.floor((cx - fat) * big); i <= (cx + fat) * big; i++) {
            const [dx, dy] = [(i / big - cx) / fat, (j / big - cy + lie) / fat];
            const at = (j + TOP) * wide + i + LEFT;
            if (dx * dx + dy * dy > 1 || j > 0 || j < -TOP || i < -LEFT || i > LEFT) continue;
            [part[at], high[at], stuff[at]] = [7, 13, u > 0.92 ? 1 : 0];
            light[at] = 0.5 + band - dy * 0.24 + dx * 0.05;
          }
        }
      }
    }

    return {
      x,
      y,
      // Somebody strokes it.
      pet() {
        if (clock - stretched > 6) stretched = clock;
        purrs = clock + 9;
        return true;
      },
      look(at, seconds = 4.5) {
        looks = { until: clock + seconds, ...at };
      },
      // It sits up and watches the light for a while.
      sit(seconds) {
        sitting = seconds;
      },
      box: [x - 32 * big, y - 30 * big, x + 30 * big, y],
      shadow: () => (pose === "sits" ? 20 : 31),
      frame(p, dt, pointer, watch) {
        clock += dt;
        sitting = Math.max(0, sitting - dt);
        lying = sitting ? 0 : lying + dt;
        if (sits && lying > 80) sitting = 50;
        const near = pointer && Math.hypot(pointer.x - x, pointer.y - y + 14 * big) < 34 * big;
        if (near && (!asks || clock - ear > 2.4)) ear = clock;
        asks = near;
        if (clock - ear > 17 + 6 * Math.sin(clock)) ear = clock;
        if (pose === "asleep" && moved === 1 && clock - Math.max(bat, 0) > (reduced ? 1e9 : 24) && clock > purrs) bat = clock;

        const wants = clock - stretched < 2.6 ? "stretch" : sitting ? "sits" : clock < looks.until ? "awake" : "asleep";
        if (wants !== pose) {
          [from, pose, moved] = [now, wants, 0];
          painted = -1;
        }
        if (moved < 1) {
          moved = Math.min(1, moved + dt / (pose === "stretch" ? 0.8 : 1.1));
          now = between(from, POSES[pose], smooth(0, 1, moved));
        }
        let face = "asleep";
        if (pose === "sits") face = moved < 0.5 ? "awake" : clock < purrs ? "happy" : near || clock < looks.until ? "awake" : "away";
        else if (pose === "stretch" || clock < purrs) face = "happy";
        else if (pose === "awake" && moved > 0.4) face = "awake";
        const to = near && pose === "sits" ? pointer : clock < looks.until ? looks : watch || { x: x + 40, y: y - 90 };
        const [gx, gy] = [to.x - (x + now.head[0] * big), to.y - (y + now.head[1] * big)];
        const far = Math.hypot(gx, gy) || 1;

        // It is only painted again when something moved.
        if (moved < 1 || clock - painted > 1 / 14 || painted < 0) {
          paint(face, [(gx / far) * 1.1, (gy / far) * 0.7]);
          painted = clock;
        }
        for (let j = 0; j < tall; j++) {
          for (let i = 0; i < wide; i++) {
            const at = j * wide + i;
            if (!part[at]) continue;
            // A dark line where one shape is well in front of another, and light along the top.
            const [side, over] = [i ? at - 1 : at, j ? at - wide : at];
            const cut = (k) => part[k] && part[k] !== part[at] && high[k] > high[at] + 1.5;
            const line = cut(side) || cut(over) || cut(at + 1) || (j < tall - 1 && cut(at + wide));
            const rim = part[at] < 6 && (!part[over] || !part[at + 1]);
            const v = line ? light[at] * 0.4 : rim ? Math.min(1, light[at] + 0.22) : light[at];
            p.dot(x + i - LEFT, y + j - TOP, line ? "fur" : MIX[stuff[at]], v);
          }
        }
        // The mote it bats at comes down behind it, and is gone again.
        const age = clock - bat;
        if (age < 3.4) {
          const after = age - 1.45;
          const [mx, my] = after < 0 ? [50 + Math.sin(age * 4), -50 + age * 7] : [50 + after * 20, -40 - after * 17 + after ** 2 * 7];
          p.dot(x + mx * big, y + my * big, "lamp", 0.95, 0.2);
          p.dot(x + mx * big + 1, y + my * big, "lamp", 0.7);
        }
      },
    };
  }

  // ---- the mouse ---------------------------------------------------------
  // It lives behind the skirting board. Once in a while there are two eyes in its hole, then it
  // runs along the wall as far as the trunk, and back. It is gone at once if a hand comes near.
  function mouse({ x, y, to, reduced }) {
    const r = random(77);
    let wait = 20 + r() * 25;
    let out = 0; // how far it is from the hole
    let plan = []; // what it does next: [how fast, for how long]
    let eyes = 0;
    return {
      x,
      y,
      peek() {
        wait = Math.min(wait, 0);
      },
      // Says where the mouse is while it is out.
      frame(p, dt, pointer) {
        // The hole
        for (let j = 0; j < 8; j++) {
          const half = j > 5 ? 2 : j > 4 ? 3 : 4;
          for (let i = -half; i <= half; i++) p.dot(x + i, y - j, "black", 0.05);
          p.dot(x + half + 1, y - j, "wood", 0.5);
        }
        wait -= dt;
        if (wait < 0 && !plan.length && out === 0 && eyes <= 0) {
          eyes = 3.2;
          const way = to - x;
          const legs = 3;
          if (!reduced) {
            for (let i = 0; i < legs; i++) plan.push([way / legs / 0.45, 0.45], [0, 0.7 + r() * 1.4]);
            plan.push([0, 1.2]);
          }
        }
        if (eyes > 0) {
          eyes -= dt;
          const shut = eyes % 1.4 < 0.12;
          if (!shut) for (const i of [-1, 1]) p.dot(x + i, y - 3, "lamp", 0.8);
          if (eyes > 0) return null;
          if (!plan.length) wait = 50 + r() * 50;
        }
        if (!plan.length && out === 0) return null;
        const near = pointer && Math.hypot(pointer.x - x - out, pointer.y - y) < 34;
        if (near) plan = [];
        let speed = 0;
        if (plan.length) {
          speed = plan[0][0];
          plan[0][1] -= dt;
          if (plan[0][1] <= 0) plan.shift();
          out += speed * dt;
        } else {
          // Home, as fast as it can
          speed = -Math.sign(out) * 85;
          out = Math.abs(out) < 85 * dt ? 0 : out + speed * dt;
          if (out === 0) wait = 50 + r() * 50;
        }
        const way = speed ? Math.sign(speed) : Math.sign(to - x);
        const [mx, my] = [Math.round(x + out), y + 1];
        const run = speed ? Math.floor(out / 3) & 1 : 0;
        const nose = speed ? 0 : Math.sin(wait * 9) > 0 ? 1 : 0;
        for (let i = -4; i <= 3; i++) {
          const high = [1, 3, 4, 4, 3, 3, 2, 1][i + 4];
          for (let j = 0; j < high; j++) p.dot(mx + i * way, my - j - run, "paper", 0.56 + j * 0.08 + (i === 3 ? 0.1 : 0));
        }
        p.dot(mx + 4 * way, my - 1 - run - nose, "pink", 0.8);
        p.dot(mx + way, my - 4 - run, "pink", 0.66);
        p.dot(mx + 2 * way, my - 2 - run, "black", 0);
        for (let i = 5; i < 11; i++) p.dot(mx - i * way, my - Math.round(Math.abs(Math.sin(i * 0.5 + out * 0.2)) * 1.4), "pink", 0.5);
        return { x: mx, y: my };
      },
    };
  }

  MOTES.keepsakes = { STUFF, things, cat, mouse };
})();
