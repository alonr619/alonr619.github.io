// Words that are not attached to a star: your name, the list of sections, the
// heading inside a section, and the name of the constellation being hovered.
(function () {
  const intro = document.getElementById("intro");
  const index = document.getElementById("index");
  const heading = document.getElementById("heading");
  const tag = document.getElementById("name-tag");
  const MARGIN = 12; // closest the name of a constellation gets to other words

  const el = (type, className, text) => {
    const e = document.createElement(type);
    if (className) e.className = className;
    if (text) e.textContent = text;
    return e;
  };

  // ---- icons in the colour of the text ------------------------------------
  // The same icon with a line across it, from the top left corner to the bottom right one.
  // The squares next to the line are left empty, so that both stay easy to see.
  const crossOut = (rows) => {
    const slope = (rows[0].length - 1) / (rows.length - 1);
    const start = (y) => Math.round(y * slope);
    const onLine = (x, y) => x >= start(y) && x <= start(y + 1);
    const beside = (x, y) =>
      onLine(x - 1, y) || onLine(x + 1, y) || onLine(x, y - 1) || onLine(x, y + 1);
    return rows.map((row, y) =>
      [...row].map((ch, x) => (onLine(x, y) ? "/" : beside(x, y) ? "." : ch)).join("")
    );
  };

  // An icon as one shape in the colour of the text, so it can turn gold like words do.
  // js/sound.js uses it too, and crosses out what is off.
  Sky.shape = (name, crossed) => {
    const rows = crossed ? crossOut(ICONS[name].rows) : ICONS[name].rows;
    const [w, h] = [rows[0].length, rows.length];
    const squares = (wanted) =>
      rows
        .flatMap((row, y) => [...row].map((ch, x) => (wanted(ch) ? `M${x} ${y}h1v1h-1z` : "")))
        .join("");
    const box = el("span", "");
    box.innerHTML =
      `<svg viewBox="0 0 ${w} ${h}" style="--w: ${w}; --h: ${h}" aria-hidden="true">` +
      `<path d="${squares((ch) => !". /".includes(ch))}"/>` +
      (crossed ? `<path class="line" d="${squares((ch) => ch === "/")}"/>` : "") +
      "</svg>";
    return box.firstChild;
  };

  // ---- top left corner: your name and links ------------------------------
  intro.append(el("h1", "", SITE.name));
  if (SITE.quote) {
    const quote = el("p", "quote");
    quote.append(el("em", "", SITE.quote), " ", el("span", "by", SITE.quoteBy));
    intro.append(quote);
  }
  const links = el("p", "links");
  (SITE.links || []).forEach(({ text, icon, link }) => {
    const a = el("a", "", text);
    a.href = link;
    if (ICONS[icon]) a.replaceChildren(Sky.shape(icon), el("span", "name", text));
    else if (icon) console.warn(`[sky] links: no icon called "${icon}"`);
    links.append(a);
  });
  intro.append(links);

  // ---- top right corner: a button for the other scene, and recenter -------
  const views = el("div", "");
  views.id = "views";
  const button = (className, text, onClick) => {
    const b = el("button", className, text);
    b.type = "button";
    b.addEventListener("click", onClick);
    return b;
  };
  const recentre = button("recentre", "recenter", () => Sky.recentre());
  recentre.hidden = true;
  const switches = Object.entries(SITE.scenes || {}).map(([name, scene]) => ({
    name,
    element: button("scene", scene.text, () => Sky.show(name)),
  }));
  views.append(...switches.map((s) => s.element), recentre);
  const updateSwitches = () => {
    const focused = switches.some((s) => s.element === document.activeElement);
    switches.forEach((s) => (s.element.hidden = s.name === Sky.scene));
    // The button just pressed is gone now, so hand its focus to the next one.
    if (focused) switches.find((s) => !s.element.hidden).element.focus({ focusVisible: false });
  };
  updateSwitches();
  Sky.on("scene", updateSwitches);
  intro.after(views); // the order the Tab key goes in

  // ---- bottom right corner -------------------------------------------------
  // js/speed-slider.js puts its slider here, and js/sound.js the crickets under it.
  const foot = el("div", "");
  foot.id = "foot";
  document.body.append(foot);

  // ---- bottom left corner: the list of sections --------------------------
  const buttons = new Map();
  Sky.sections.forEach((section) => {
    const b = button("", section.title, () => Sky.enter(section));
    // Pointing at a section in the list lights up its constellation or planet.
    const on = () => (Sky.navHovered = section.place);
    const off = () => (Sky.navHovered = null);
    b.addEventListener("pointerenter", on);
    b.addEventListener("pointerleave", off);
    b.addEventListener("focus", on);
    b.addEventListener("blur", off);
    buttons.set(section, b);
    index.append(b);
  });

  // ---- heading inside a section ------------------------------------------
  Sky.on("enter", (section) => {
    Sky.navHovered = null;
    document.body.classList.add("zoomed");
    heading.replaceChildren();
    heading.append(button("back", "< back to the sky", () => Sky.leave()));
    if (section.con) { // a planet has all its words on it
      heading.append(el("p", "constellation", section.con.name), el("h2", "", section.title));
      if (section.description) heading.append(el("p", "description", section.description));
    }
    heading.hidden = false;
    buttons.forEach((b, s) => b.toggleAttribute("aria-current", s === section));
  });
  Sky.on("leave", (section) => {
    const byKeyboard = document.activeElement !== document.body;
    document.body.classList.remove("zoomed");
    heading.hidden = true;
    if (byKeyboard) buttons.get(section).focus({ focusVisible: false });
    buttons.forEach((b) => b.removeAttribute("aria-current"));
  });

  // ---- name of the constellation or planet being hovered -----------------
  // Step aside if the name would land on the words in the corners: past them or
  // over them (under them at the top), whichever is the shorter way.
  function dodge(x, y, box) {
    for (const words of [intro, views, index, foot]) {
      const r = words.getBoundingClientRect();
      const left = r.left - MARGIN - box.width;
      const right = r.right + MARGIN;
      const above = r.top - MARGIN - box.height;
      const below = r.bottom + MARGIN;
      if (x <= left || x >= right || y <= above || y >= below) continue;
      const aside = words === foot || words === views ? left : right;
      const over = words === intro || words === views ? below : above;
      const fits = aside >= MARGIN && aside + box.width <= innerWidth - MARGIN;
      if (fits && Math.abs(aside - x) < Math.abs(over - y)) x = aside;
      else y = over;
    }
    return [x, y];
  }

  let shown = null;
  Sky.addLayer({
    name: "hud",
    z: 100,
    draw(g, view) {
      recentre.hidden = !!view.section || !Sky.moved();
      const place = view.section ? null : Sky.hovered;
      const at = !place ? []
        : place.figure ? place.figure.map(Sky.starAt)
        : [Sky.planetAt(place)];
      const pts = at.filter(Boolean); // none when pointing at the list and it is out of view
      const next = pts.length ? place : null;
      if (next !== shown) {
        shown = next;
        tag.hidden = !shown;
        if (shown) {
          tag.replaceChildren(el("strong", "", shown.name));
          if (shown.section) tag.append(el("span", "", shown.section.title));
        }
      }
      if (!shown) return;
      // Sit just under the figure, or above it when there is no room below.
      const left = Math.min(...pts.map((p) => p.x));
      const right = Math.max(...pts.map((p) => p.x));
      const top = Math.min(...pts.map((p) => p.top ?? p.y)); // planets know their top edge
      const bottom = Math.max(...pts.map((p) => p.y));
      const box = tag.getBoundingClientRect();
      let x = (left + right) / 2 - box.width / 2;
      let y = bottom + 16;
      // A constellation at the very edge of the chart wraps right around it, so
      // its name follows the pointer instead.
      const size = Math.max(right - left, bottom - top);
      if (view.chart && Sky.mouse && size > view.rim * Sky.px) {
        x = Sky.mouse.x - box.width / 2;
        y = Sky.mouse.y + 24;
      }
      x = Sky.clamp(x, MARGIN, innerWidth - box.width - MARGIN);
      if (y + box.height > innerHeight - MARGIN) y = Math.max(MARGIN, top - box.height - 16);
      [x, y] = dodge(x, y, box);
      tag.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    },
  });
})();
