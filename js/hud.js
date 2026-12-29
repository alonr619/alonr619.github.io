// Words that are not attached to a star: your name, the list of sections, the
// heading inside a section, and the name of the constellation being hovered.
(function () {
  const intro = document.getElementById("intro");
  const index = document.getElementById("index");
  const heading = document.getElementById("heading");
  const tag = document.getElementById("name-tag");
  const el = (type, className, text) => {
    const e = document.createElement(type);
    if (className) e.className = className;
    if (text) e.textContent = text;
    return e;
  };

  intro.append(el("h1", "", SITE.name));
  const hint = matchMedia("(hover: none)").matches ? SITE.hintTouch || SITE.hint : SITE.hint;
  if (hint) intro.append(el("p", "hint", hint));
  const links = el("p", "links");
  (SITE.links || []).forEach(({ text, link }) => {
    const a = el("a", "", text);
    a.href = link;
    links.append(a);
  });
  intro.append(links);

  // A link to the other version of the sky, and the photo credit if there is one.
  const pages = SITE.pages || {};
  const foot = el("div", "");
  foot.id = "foot";
  for (const [view, page] of Object.entries(pages)) {
    if (view === window.VIEW) continue;
    const a = el("a", "", page.text);
    a.href = page.link;
    foot.append(a);
  }
  const here = pages[window.VIEW];
  if (here && here.credit) {
    const a = el("a", "credit", here.credit);
    a.href = here.creditLink;
    a.target = "_blank";
    a.rel = "noopener";
    foot.append(a);
  }
  document.body.append(foot);

  const buttons = new Map();
  Sky.sections.forEach((section) => {
    const b = el("button", "", section.title);
    b.type = "button";
    b.addEventListener("click", () => Sky.enter(section));
    // Pointing at a section in the list lights up its constellation.
    const on = () => (Sky.navHovered = section.con);
    const off = () => (Sky.navHovered = null);
    b.addEventListener("pointerenter", on);
    b.addEventListener("pointerleave", off);
    b.addEventListener("focus", on);
    b.addEventListener("blur", off);
    buttons.set(section, b);
    index.append(b);
  });

  const recentre = el("button", "recentre", "re-centre");
  recentre.type = "button";
  recentre.hidden = true;
  recentre.addEventListener("click", () => Sky.recentre());
  foot.prepend(recentre);

  Sky.on("enter", (section) => {
    Sky.navHovered = null;
    document.body.classList.add("zoomed");
    heading.replaceChildren();
    const back = el("button", "back", "< back to the sky");
    back.type = "button";
    back.addEventListener("click", () => Sky.leave());
    heading.append(back, el("p", "constellation", section.con.name), el("h2", "", section.title));
    if (section.description) heading.append(el("p", "description", section.description));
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

  let shown = null;
  Sky.addLayer({
    name: "hud",
    z: 100,
    draw(g, view) {
      recentre.hidden = !!view.section || !Sky.moved();
      const con = view.section ? null : Sky.hoveredPlanet || Sky.hovered;
      if (con !== shown) {
        shown = con;
        tag.hidden = !con;
        if (con) {
          tag.replaceChildren(el("strong", "", con.name));
          tag.classList.toggle("gold", !!con.section);
          if (con.section) tag.append(el("span", "", con.section.title));
        }
      }
      if (!con) return;
      // Sit just under the figure, or above it when there is no room below.
      const pts = con.figure ? con.figure.map(Sky.starAt).filter(Boolean) : [Sky.planetAt(con)];
      const left = Math.min(...pts.map((p) => p.x));
      const right = Math.max(...pts.map((p) => p.x));
      const top = Math.min(...pts.map((p) => p.top ?? p.y)); // planets also say where their top edge is
      const bottom = Math.max(...pts.map((p) => p.y));
      const box = tag.getBoundingClientRect();
      let x = (left + right) / 2 - box.width / 2;
      let y = bottom + 16;
      // A constellation at the very edge of the chart wraps right around it, so
      // its name follows the pointer instead.
      if (Sky.whole && Sky.mouse && Math.max(right - left, bottom - top) > view.scale * 2 * Sky.px) {
        x = Sky.mouse.x - box.width / 2;
        y = Sky.mouse.y + 24;
      }
      x = Sky.clamp(x, 12, innerWidth - box.width - 12);
      if (y + box.height > innerHeight - 12) y = Math.max(12, top - box.height - 16);
      tag.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    },
  });
})();
