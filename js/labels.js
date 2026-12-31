// The words around each star inside a section, and the hotspot you point at.
//
// Every major star of the open section gets this, in the order of its file:
//   <div class="spot">             sits on the star, moved every frame
//     <a> or <button> .hotspot     what you hover, click, tap or Tab to
//     <div class="label">          the words, hidden until then
//       <div class="over">         tag, above
//       <div class="under">        icon or picture, caption, below, note, name of the star
// How it all looks is in style.css under "star labels".
(function () {
  const GRACE = 250; // ms a label stays after the pointer leaves it
  const REST = 120; // ms to rest on a star that is in the way of a label's link
  const MARGIN = 12; // closest the words get to the edge of the window
  const REACH = 9; // art pixels from the middle of a star to its words
  // How bad it is for a picture to hide the star of another one, for a label to be a pixel
  // behind the heading, and for a picture to go beside its star instead of under it. In
  // pixels: as bad as being pushed aside that far.
  const HIDING = { photo: 4, cover: 60 };
  const BEHIND = 5;
  const BESIDE = { photo: 100, cover: 20 };

  const root = document.getElementById("labels");
  const heading = document.getElementById("heading");
  const directory = document.getElementById("directory");
  const canvas = document.getElementById("sky");
  root.tabIndex = -1;

  // The little arrow after anything clickable. Add an icon called "arrow" to
  // content/icons.js to replace it.
  window.ICONS.arrow = window.ICONS.arrow || {
    colors: { a: Sky.palette.gold },
    rows: [".aaaaa", "....aa", "...a.a", "..a..a", ".a...a", "a....."],
  };

  // { star, item, full, kind, box, hot, label, over, under, x, y }, and for a star with
  // something on it `entry`, its line in the list of js/directory.js.
  let spots = [];
  let current = null; // the spot whose label is showing
  let ready = false; // true once the camera has (nearly) arrived
  let flown = 0; // seconds since the section was entered
  let hadFocus = false; // was something on the page focused when it was entered?
  let input = "keys"; // what the visitor used last: "keys", "mouse", "touch", "pen"
  let mouse = null; // where the mouse is, in CSS pixels

  // ---- building ----------------------------------------------------------
  const el = (type, className, ...inside) => {
    const e = document.createElement(type);
    e.className = className;
    e.append(...inside);
    return e;
  };
  const anchor = (Sky.anchor = (className, href, ...inside) => {
    const a = el("a", className, ...inside);
    a.href = href;
    a.draggable = false;
    if (/^https?:/i.test(href)) {
      a.target = "_blank";
      a.rel = "noopener";
    }
    return a;
  });

  // Text with every :iconname: swapped for that icon.
  const isIcon = (part) => /^:[\w-]+:$/.test(part) && Sky.icon(part.slice(1, -1));
  const pieces = (text) => String(text).split(/(:[\w-]+:)/).filter(Boolean);
  const swapIcons = (text, swap) => pieces(text).map((p) => (isIcon(p) ? swap(p.slice(1, -1)) : p));
  const pictured = (Sky.pictured = (text) => swapIcons(text, (name) => Sky.iconImage(name, 2)));
  const spoken = (Sky.spoken = (text) => swapIcons(text, (name) => name).join(""));

  // Words with the little arrow after them, tied to the last one so it never wraps
  // onto a line alone.
  const withArrow = (Sky.withArrow = (words) => {
    const last = words.at(-1);
    const cut = typeof last === "string" ? last.search(/\S*$/) : 0;
    const start = cut ? [last.slice(0, cut)] : [];
    const end = el("span", "together", cut ? last.slice(cut) : last, Sky.iconImage("arrow", 2));
    return [...words.slice(0, -1), ...start, end];
  });

  // One line of a label. With an href the words are a link too, so they can be
  // clicked as well as the star.
  function line(className, text, href, arrow) {
    const words = href && arrow ? withArrow(pictured(text)) : pictured(text);
    const inside = href ? anchor(arrow ? "go" : "", href, ...words) : el("span", "", ...words);
    return el("div", className, inside);
  }

  function build({ star, item }) {
    const it = item || {};
    const { photo } = it; // js/photos.js opens it, instead of following the link
    const picture = Sky.pictureOf(it);
    const link = photo ? picture.file : it.link;
    const text = [it.tag, it.above, it.caption, it.below, it.note];
    const said = [...text, photo && "photo", star.name];
    const hot = link ? anchor("hotspot", link) : el("button", "hotspot");
    if (!link) hot.type = "button";
    if (photo) hot.setAttribute("aria-haspopup", "dialog");
    hot.setAttribute("aria-label", said.filter(Boolean).map(spoken).join(", "));

    const over = el("div", "over");
    if (it.tag) over.append(line("tag", it.tag));
    const away = !photo && !/^#/.test(link); // the arrow is for links that leave the site
    if (it.above) over.append(line("above", it.above, link, away));

    const under = el("div", "under");
    const image = picture
      ? el("span", `preview framed ${picture.kind}`, picture.small)
      : it.icon && Sky.iconImage(it.icon, Sky.px);
    if (image) under.append(el("div", "picture", link ? anchor("", link, image) : image));
    if (it.caption) under.append(line("caption", it.caption, link));
    if (it.below) {
      const below = line("below", it.below, link, away && !it.above);
      if (it.color) below.style.color = it.color;
      under.append(below);
    }
    if (it.note) under.append(line("note", it.note, it.noteLink, true));
    if (star.name) under.append(line("star-name", star.name));

    const label = el("div", "label", over, under);
    // Words that share the star's link are skipped by Tab, which has already
    // stopped at the star. Only a note with its own link gets a stop of its own.
    label.querySelectorAll("div:not(.note) > a").forEach((a) => {
      a.tabIndex = -1;
      a.classList.add("same");
    });
    label.hidden = true;
    const box = el("div", "spot", hot, label);
    const kind = picture && picture.kind; // "photo" or "cover"
    return { star, item, full: !!item, kind, hot, label, over, under, box, x: NaN, y: NaN };
  }

  // ---- placing -----------------------------------------------------------
  // Hotspots are squares, minus the part that is nearer to another star, so in a
  // crowd the pointer always gets the closest one. A star with something on it gets
  // most of the room between it and one with nothing.
  function trim(spot) {
    const r = spot.hot.offsetWidth / 2;
    let shape = [[-r, -r], [r, -r], [r, r], [-r, r]];
    for (const other of spots) {
      const dx = other.x - spot.x;
      const dy = other.y - spot.y;
      if ((!dx && !dy) || !(Math.abs(dx) < 2 * r && Math.abs(dy) < 2 * r)) continue;
      const d = Math.hypot(dx, dy);
      const share = spot.full === other.full ? 0.5 : spot.full ? 0.8 : 0.2;
      const past = ([x, y]) => (x * dx + y * dy) / d - d * share - 0.5; // > 0 is the other's side
      shape = shape.flatMap((p, i) => {
        const q = shape[(i + 1) % shape.length];
        const a = past(p);
        const b = past(q);
        const t = a / (a - b);
        const kept = a <= 0 ? [p] : [];
        if (a * b < 0) kept.push([Sky.lerp(p[0], q[0], t), Sky.lerp(p[1], q[1], t)]);
        return kept;
      });
    }
    const corners = shape.map(([x, y]) => `${(x + r).toFixed(1)}px ${(y + r).toFixed(1)}px`);
    spot.hot.style.clipPath = `polygon(${corners.join(", ")})`;
  }

  function follow() {
    let moved = false;
    for (const spot of spots) {
      const at = Sky.starAt(spot.star);
      spot.box.hidden = !at;
      const x = at ? Math.round(at.x) : NaN;
      const y = at ? Math.round(at.y) : NaN;
      if (x === spot.x && y === spot.y) continue;
      moved = true;
      spot.x = x;
      spot.y = y;
      if (at) spot.box.style.transform = `translate(${x}px, ${y}px)`;
    }
    if (moved) spots.forEach(trim);
  }

  // Wrapped text leaves its box wider than the words. Shrink it to fit, so a
  // label near the edge is not pushed aside for nothing.
  function fit(block) {
    block.style.width = "";
    const widths = [...block.children].map((l) => l.firstChild.getBoundingClientRect().width);
    if (widths.length) block.style.width = Math.ceil(Math.max(...widths)) + 1 + "px";
  }

  // Measure again when the window or the fonts change, or a picture has loaded.
  const refit = () => current && [current.over, current.under].forEach(fit);
  Sky.on("resize", refit);
  Sky.on("picture", refit);
  document.fonts.addEventListener("loadingdone", refit);

  // Words go above and below the star. If they do not fit there, or would land
  // on the heading or right under it, all of them go to one side. Words that come down to
  // the crickets' button and slider (js/sound.js) stay to the left of them, and next to the
  // list of js/directory.js they stay to the right of it. Pictures are so big that they also
  // try not to hide each other's stars, and may go beside their own star, with their words.
  function place(spot) {
    const { over, under } = spot;
    const reach = REACH * Sky.px;
    const a = over.offsetHeight;
    const b = under.offsetHeight;
    const title = heading.getBoundingClientRect();
    const sounds = document.getElementById("sound")?.getBoundingClientRect();
    const list = directory.getBoundingClientRect();
    const low = (block, y) =>
      sounds && spot.y + y + block.offsetHeight > sounds.top - MARGIN / 2;
    const byList = (block, y) =>
      spot.y + y < list.bottom && spot.y + y + block.offsetHeight > list.top - MARGIN / 2;
    const across = (block, y, middle) => {
      const end = low(block, y) ? sounds.left : innerWidth;
      const most = Math.max(MARGIN, end - MARGIN - block.offsetWidth);
      // On a phone held sideways the words stay to the right of the heading.
      const start = Math.max(
        Sky.sideways.matches ? title.right : 0,
        byList(block, y) ? list.right : 0
      );
      const least = Math.min(start + MARGIN, most);
      return Math.round(Sky.clamp(middle - block.offsetWidth / 2, least, most));
    };

    const trouble = (block, y, middle) => {
      if (!block.offsetHeight) return 0;
      const top = spot.y + y;
      const bottom = top + block.offsetHeight;
      const outside = Math.max(0, MARGIN - top) + Math.max(0, bottom - (innerHeight - MARGIN));
      const left = across(block, y, middle);
      const right = left + block.offsetWidth;
      const aside = Math.abs((left + right) / 2 - middle);
      const covers = // too wide
        (low(block, y) && right > sounds.left) || (byList(block, y) && left < list.right);
      const beside = left >= title.right + MARGIN;
      const covered = Math.min(bottom, title.bottom + MARGIN) - Math.max(top, title.top);
      const hides = ({ x, y, kind }) => kind && x > left && x < right && y > top && y < bottom;
      const hidden = spot.kind ? spots.filter(hides).length : 0;
      const itself = hides(spot) ? 1000 : 0;
      const overlap = beside ? 0 : Math.max(0, covered) * BEHIND;
      const words = (covers ? 1000 : 0) + overlap;
      return outside * 100 + words + aside + itself + hidden * HIDING[spot.kind || "photo"];
    };
    const places = [
      { ys: [-reach - a, reach] }, // around the star
      { ys: [reach, reach + a] }, // all below
      { ys: [-reach - b - a, -reach - b] }, // all above
    ];
    if (spot.kind) {
      const wide = Math.max(over.offsetWidth, under.offsetWidth);
      const least = MARGIN - spot.y;
      const most = Math.max(least, innerHeight - MARGIN - a - b - spot.y);
      for (const top of [-(a + b) / 2, -reach, reach - a - b]) { // level with it, lower, higher
        const y = Math.round(Sky.clamp(top, least, most));
        for (const side of [1, -1]) places.push({ ys: [y, y + a], x: side * (reach + wide / 2) });
      }
    }
    const [best] = places
      .map(({ ys, x = 0 }) => {
        const middle = spot.x + x;
        const cost = trouble(over, ys[0], middle) + trouble(under, ys[1], middle);
        return { ys, middle, cost: cost + (x && BESIDE[spot.kind]) };
      })
      .sort((p, q) => p.cost - q.cost);

    [over, under].forEach((block, i) => {
      block.style.left = across(block, best.ys[i], best.middle) - spot.x + "px";
      block.style.top = best.ys[i] + "px";
    });
  }

  // ---- showing -----------------------------------------------------------
  let timer = 0;
  let next = null;

  function show(spot) {
    clearTimeout(timer);
    timer = 0;
    if (spot === current) return;
    if (current) {
      current.label.hidden = true;
      current.box.classList.remove("open");
      current.entry?.classList.remove("lit");
    }
    current = spot;
    Sky.hoveredStar = spot ? spot.star : null;
    if (!spot) return;
    spot.label.hidden = false;
    spot.box.classList.add("open");
    spot.entry?.classList.add("lit");
    refit();
    place(spot);
  }

  // Change to another spot (or to none) after a delay, unless told otherwise.
  function aim(spot, delay) {
    if (timer && spot === next && delay === GRACE) return; // already counting down
    clearTimeout(timer);
    timer = 0;
    next = spot;
    if (spot === current) return;
    if (!delay) return show(spot);
    timer = setTimeout(() => show(spot), delay);
  }

  const listed = (node) => node && spots.find((s) => s.entry?.contains(node));
  const owner = (node) => listed(node) || spots.find((s) => s.box.contains(node)) || null;

  // Is the pointer between the open star and something clickable in its label?
  function onTheWay(x, y) {
    return [current.over, current.under].some((block) => {
      if (!block.querySelector("a")) return false;
      const r = block.getBoundingClientRect();
      return (
        x >= Math.min(r.left, current.x) && x <= Math.max(r.right, current.x) &&
        y >= Math.min(r.top, current.y) && y <= Math.max(r.bottom, current.y)
      );
    });
  }

  // Is this star behind the open label of a cover, or a part of it? Then you can still get to
  // it by resting on it, or you never could.
  function behind({ x, y }) {
    if (current.kind !== "cover") return false;
    return [current.over, current.under].some((block) => {
      const r = block.getBoundingClientRect();
      const size = 4 * Sky.px; // of a star
      return x > r.left - size && x < r.right + size && y > r.top - size && y < r.bottom + size;
    });
  }

  function look() {
    const under = mouse ? document.elementsFromPoint(mouse.x, mouse.y) : [];
    const top = root.contains(under[0]) ? under[0] : null;
    const star = top && spots.find((s) => under.includes(s.hot));
    const onLabel = top && current && current.label.contains(top);
    const focused = document.activeElement;
    const entry = listed(under[0]);
    if (entry) aim(entry);
    else if (onLabel && star && star !== current && behind(star)) aim(star, REST);
    else if (onLabel && top.closest("a")) aim(current);
    else if (star && star !== current) aim(star, current && onTheWay(mouse.x, mouse.y) ? REST : 0);
    else if (star || onLabel) aim(current);
    else aim(focused.matches(":focus-visible") ? owner(focused) : null, GRACE);
  }

  // ---- mouse -------------------------------------------------------------
  addEventListener("pointermove", (e) => {
    if (e.pointerType === "touch" || e.buttons) return;
    input = e.pointerType;
    mouse = { x: e.clientX, y: e.clientY };
    if (spots.length) look(); // on the way there it can already point at the list
  }, true);
  // Words move while they appear, so check again what is under a still mouse.
  root.addEventListener("animationend", () => {
    if (ready && mouse && (input === "mouse" || input === "pen")) look();
  });
  document.documentElement.addEventListener("pointerleave", (e) => {
    if (e.pointerType === "touch") return;
    mouse = null;
    if (spots.length) look();
  });

  // ---- touch: the first tap shows a label, the second follows its link ----
  addEventListener("pointerdown", (e) => {
    input = e.pointerType || "mouse";
    if (!ready) return;
    if (input === "mouse") {
      const spot = owner(e.target);
      if (spot) show(spot);
    } else if (e.target === canvas && current) {
      // A tap on empty sky with a label open only closes the label. This tells main.js
      // not to zoom out as well.
      e.spent = true;
      show(null);
    }
  }, true);
  root.addEventListener("click", (e) => {
    if (input === "mouse" || input === "keys" || e.target.closest(".label a")) return;
    const under = document.elementsFromPoint(e.clientX, e.clientY);
    const spot = spots.find((s) => s.hot === e.target) || spots.find((s) => under.includes(s.hot));
    if (!spot || spot === current) return;
    e.preventDefault();
    show(spot);
  });

  // ---- keyboard ----------------------------------------------------------
  addEventListener("keydown", () => (input = "keys"), true);
  for (const part of [root, directory]) {
    part.addEventListener("focusin", (e) => {
      const spot = input === "keys" && owner(e.target);
      if (spot) show(spot);
    });
    part.addEventListener("focusout", (e) => {
      if (input === "keys" && current && owner(e.relatedTarget) !== current) show(null);
    });
  }

  // ---- coming and going --------------------------------------------------
  Sky.on("enter", (section) => {
    hadFocus = document.activeElement !== document.body;
    flown = 0;
    spots = section.spots.map(build);
    root.setAttribute("role", "group");
    root.setAttribute("aria-label", section.title);
    root.hidden = true;
    root.replaceChildren(...spots.map((s) => s.box));
    Sky.list(section, spots);
  });
  Sky.on("leave", (section) => {
    // Removing the star that has keyboard focus would lose focus, so pass it to
    // the back button. From there hud.js returns it to the list of sections.
    if ([root, directory].some((part) => part.contains(document.activeElement))) {
      document.querySelector("#heading .back").focus({ focusVisible: false });
    }
    show(null);
    ready = false;
    spots = [];
    root.replaceChildren();
    Sky.list(section, spots);
  });

  Sky.addLayer({
    name: "labels",
    z: 90,
    draw(g, view, time) {
      if (!spots.length) return;
      flown += time.dt;
      // Going straight from one section to another leaves focus at 1, so the
      // time in flight counts as well (main.js flies for 1.3 seconds).
      const arrived = view.focus > 0.85 && (flown > 1.1 || time.reduced);
      if (!ready && !arrived) return;
      root.hidden = false;
      follow();
      if (!ready) refit(); // the list may have picked a star on the way here
      if (current) place(current);
      if (ready) return;
      ready = true;
      // If a button that has now gone was focused, let Tab carry on from here.
      if (hadFocus && document.activeElement === document.body) root.focus({ preventScroll: true });
      // The mouse may still be where it clicked on the list of sections, which is where the
      // list of this one is now. There it only counts once it moves.
      if (mouse && !listed(document.elementFromPoint(mouse.x, mouse.y))) look();
    },
  });
})();
