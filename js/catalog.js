// Joins the star catalogue (data/) to your content (content/): works out which
// real star each item sits on. Problems are reported in the browser console.
(function () {
  const S = window.SKY_STARS;
  const names = window.STAR_NAMES || {};
  const stars = [];
  const byHip = {}; // by Hipparcos id, which is what the files in data/ use

  for (let i = 0; i < S.length; i += 5) {
    const bv = S[i + 4];
    const star = {
      hip: S[i],
      v: Sky.vec(S[i + 1], S[i + 2]),
      mag: S[i + 3],
      hue: bv < -0.05 ? 0 : bv < 0.2 ? 1 : bv < 0.5 ? 2 : bv < 0.9 ? 3 : bv < 1.4 ? 4 : 5,
      phase: (S[i] * 0.6180339) % 1, // so stars do not twinkle in step
      name: names[S[i]] || window.SKY_DESIGNATIONS[S[i]] || "",
      major: false,
    };
    stars.push(star);
    byHip[star.hip] = star;
  }

  const constellations = {};
  for (const [id, c] of Object.entries(window.SKY_CONSTELLATIONS)) {
    const figure = [...new Set(c.lines.flat())].map((h) => byHip[h]);
    const segments = [];
    c.lines.forEach((l) => l.slice(1).forEach((h, i) => segments.push([byHip[l[i]], byHip[h]])));
    figure.forEach((s) => (s.major = true));
    const sum = figure.reduce((a, s) => a.map((x, i) => x + s.v[i]), [0, 0, 0]);
    constellations[id] = {
      id,
      name: c.name,
      figure, // the stars its lines join
      segments, // the lines, as pairs of stars
      others: c.others.map((h) => byHip[h]), // bright stars off the figure
      center: Sky.unit(sum),
      section: null,
      pop: 0, // how far it is lit up, 0 to 1
    };
  }

  // Double stars such as Alpha Centauri share a spot, so only draw the main one.
  for (const c of Object.values(constellations)) {
    for (const s of c.figure) {
      for (const o of stars) {
        if (o !== s && !o.major && Sky.dot(o.v, s.v) > 0.9999995) o.hidden = true;
      }
    }
  }

  const same = (a, b) =>
    a.toLowerCase().replace(/\s+/g, " ").trim() === b.toLowerCase().replace(/\s+/g, " ").trim();
  const warn = (section, msg) => {
    const where = section.planet || section.constellation;
    Sky.problems.push(`${where}: ${msg}`);
    console.warn(`[sky] ${where}: ${msg}`);
  };
  const slugOf = (name) => name.toLowerCase().replace(/\s+/g, "-");
  Sky.problems = [];

  // A section on a planet has words instead of items (js/words.js shows them).
  function onPlanet(section) {
    const body = Sky.bodies.find((b) => same(b.name, section.planet));
    if (!body) {
      warn(section, `is not one of ${Sky.bodies.map((b) => b.name).join(", ")}`);
      return null;
    }
    if (body.section) {
      warn(section, "is used by two sections");
      return null;
    }
    return (body.section = { ...section, slug: slugOf(body.name), body, place: body, spots: [] });
  }

  // Every section ends up with a `place`: the constellation or planet it is on.
  Sky.sections = window.SECTIONS.map((section) => {
    if (section.planet) return onPlanet(section);
    const con = Object.values(constellations).find(
      (c) => same(c.name, section.constellation) || same(c.id, section.constellation)
    );
    if (!con) {
      warn(section, "is not one of the 88 constellations");
      return null;
    }
    if (con.section) {
      warn(section, "is used by two sections");
      return null;
    }

    const pool = [...con.figure, ...con.others];
    const find = (n) =>
      pool.find((s) => same(s.name, n) || same(window.SKY_DESIGNATIONS[s.hip] || "", n));
    const taken = new Map(); // star -> number of the item on it
    const waiting = []; // numbers of the items without a star yet
    const list = (section.stars || []).map((name, i, all) => {
      const star = find(name);
      if (!star) warn(section, `no star called "${name}"`);
      if (all.indexOf(name) < i) warn(section, `"${name}" is in the star list twice`);
      return star;
    });

    // The first item goes on the first star in the list, and so on.
    section.items.forEach((item, i) => {
      if (!item) return; // null leaves that star empty
      if (list[i] && !taken.has(list[i])) taken.set(list[i], i);
      else waiting.push(i);
      if (item.icon && !window.ICONS[item.icon]) {
        warn(section, `no icon called "${item.icon}"`);
      }
    });

    // Items past the end of the star list (or all of them, if there is no list)
    // are spread along the figure in the order written, and spill onto the
    // constellation's other bright stars if the figure is full.
    let free = con.figure.filter((s) => !taken.has(s));
    if (waiting.length < free.length) {
      free = waiting.map((_, k) => free[Math.floor(((k + 0.5) * free.length) / waiting.length)]);
    } else {
      free = [...free, ...con.others.filter((s) => !taken.has(s))];
    }
    waiting.forEach((i, k) => {
      if (free[k]) taken.set(free[k], i);
      else warn(section, `has more items than stars, dropped "${section.items[i].above}"`);
    });

    const placed = [...taken].map(([star, i]) => ({ star, item: section.items[i], order: i }));
    const bare = con.figure
      .filter((s) => !taken.has(s))
      .map((star) => ({ star, item: null, order: 999 }));
    const spots = [...placed, ...bare].sort((a, b) => a.order - b.order);
    spots.forEach((s) => {
      s.star.major = true;
      s.star.item = s.item;
    });

    const slug = slugOf(section.constellation);
    return (con.section = { ...section, slug, con, place: con, spots });
  }).filter(Boolean);

  Object.assign(Sky, { stars, byHip, constellations });
})();
