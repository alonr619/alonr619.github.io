// The list in the bottom left corner while a constellation is open: everything that is on
// its stars, in order. It looks and works like the list of sections on the main sky.
//
// Each entry belongs to one star. js/labels.js lights the two up together, and clicking an
// entry clicks its star. Where the list would take too much room from the stars, as on most
// phones, it waits behind a button.
(function () {
  // ---- things worth tuning -----------------------------------------------
  const MOST = 0.16; // share of the window the list may cover before it goes behind a button
  const GAP = 16; // CSS pixels between the list and the heading

  const nav = document.getElementById("directory");
  const heading = document.getElementById("heading");
  const list = document.createElement("div");
  const lines = document.createElement("div"); // a box of its own, as the list may scroll
  const button = document.createElement("button");
  list.className = "list";
  list.id = "directory-list";
  lines.className = "lines";
  button.className = "fold";
  button.type = "button";
  button.textContent = "directory";
  button.setAttribute("aria-controls", list.id);
  button.setAttribute("aria-expanded", false);
  list.append(lines);
  nav.append(button, list);

  // ---- the entries -------------------------------------------------------
  // js/labels.js calls this with the stars of the section that opens, and with none when it
  // closes.
  Sky.list = (section, spots) => {
    const full = spots.filter((spot) => spot.item);
    full.forEach((spot) => (spot.entry = build(spot)));
    lines.replaceChildren(...full.map((spot) => spot.entry));
    nav.hidden = !full.length;
    nav.setAttribute("aria-label", `${section.title}, as a list`);
    open(false);
  };

  function build({ star, item, hot }) {
    const text = (item.above || item.caption || item.below || star.name).replace(/\s*\n\s*/g, " ");
    const href = hot.getAttribute("href");
    const entry = href ? Sky.anchor("entry", href) : document.createElement("button");
    if (!href) {
      entry.className = "entry";
      entry.type = "button";
    }
    if (item.photo) entry.setAttribute("aria-haspopup", "dialog");
    entry.setAttribute("aria-label", Sky.spoken(text));
    entry.append(...Sky.pictured(text));
    entry.addEventListener("click", (e) => {
      if (e.ctrlKey || e.metaKey || e.shiftKey) return; // these open a link elsewhere
      e.preventDefault();
      if (e.detail > 1) return; // the end of a double click, perhaps on the list of sections
      if (isOpen()) {
        open(false); // it lies over the stars
        hot.focus({ preventScroll: true });
      }
      hot.click();
    });
    return entry;
  }

  // ---- the button --------------------------------------------------------
  const isOpen = () => nav.classList.contains("open");
  function open(yes) {
    if (yes === isOpen()) return;
    nav.classList.toggle("open", yes);
    list.classList.toggle("framed", yes);
    button.setAttribute("aria-expanded", yes);
  }
  button.addEventListener("click", () => open(!isOpen()));

  addEventListener("pointerdown", (e) => {
    if (!isOpen() || nav.contains(e.target)) return;
    e.spent = true; // so js/main.js does not zoom out as well
    open(false);
  }, true);
  addEventListener("keydown", (e) => {
    if (!isOpen() || e.key !== "Escape") return;
    e.stopPropagation(); // the same
    if (list.contains(document.activeElement)) button.focus();
    open(false);
  }, true);

  // ---- fitting it in -----------------------------------------------------
  // Decides whether the list needs its button, and returns where the list or the button is.
  Sky.fitDirectory = () => {
    const fold = (yes) => nav.classList.toggle("folded", yes);
    const top = heading.getBoundingClientRect().bottom + GAP;
    const wasOpen = isOpen();
    open(false);
    fold(false);
    list.style.maxHeight = "";
    const all = nav.getBoundingClientRect();
    const share = (all.width * all.height) / (innerWidth * innerHeight);
    fold(share > MOST || all.top < top);
    const box = nav.getBoundingClientRect();
    if (nav.classList.contains("folded")) {
      list.style.maxHeight = Math.max(120, box.top - GAP - top) + "px"; // the rest scrolls
      open(wasOpen);
    }
    return box;
  };
})();
