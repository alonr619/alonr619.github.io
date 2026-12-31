// The words on a planet that opens, such as the bio on the Moon (content/moon.js).
//
// They are written in a few bits of markdown, one paragraph per blank line:
//
//   # big heading          ## smaller heading          * item in a list
//   [text](link)           word[1] and, at the end, [1] the footnote itself
//
// The words come first: they are laid out, then the planet is made big enough for
// all of them to fit on it (Sky.fitWords), and they appear once we have landed.
(function () {
  // ---- things worth tuning -----------------------------------------------
  const TALL = 0.88; // how much of the window's height the planet fills
  const WIDE = 0.92; // and at most how much of its width
  const WIDE_PHONE = 1.72; // on phones it is wider than the screen and runs off the sides
  const ROOM = 1.1; // the planet reaches at least this much further than the words
  const MARGIN = 12; // closest the words get to the edge of the window and the back button

  // The stars in front of list items. Add an icon called "bullet" to
  // content/icons.js to replace them.
  window.ICONS.bullet = window.ICONS.bullet || {
    colors: { a: "#a98f55", b: Sky.palette.gold, c: "#fff6d8" },
    rows: ["...a...", "...b...", "..bcb..", "abcccba", "..bcb..", "...b...", "...a..."],
  };

  // ---- reading -----------------------------------------------------------
  // A line in pieces: plain strings, { text, link } and { mark } for a footnote.
  function pieces(line) {
    const found = [];
    let at = 0;
    for (const m of line.matchAll(/\[([^\]]+)\]\(([^)\s]*)\)|\[(\d+)\]/g)) {
      if (m.index > at) found.push(line.slice(at, m.index));
      found.push(m[3] ? { mark: m[3] } : { text: m[1], link: m[2] });
      at = m.index + m[0].length;
    }
    if (at < line.length) found.push(line.slice(at));
    return found;
  }

  // The whole text as a list of { kind, lines }, where each line is in pieces. The
  // kind is "h2", "h3", "ul", "p", or "note", which also has a `mark`.
  Sky.readText = (text) => {
    const blocks = [];
    let block = null;
    for (const raw of (text || "").split("\n")) {
      const line = raw.trim();
      if (!line) {
        block = null;
        continue;
      }
      const [, sign, rest] = line.match(/^(##?|\*|\[\d+\])\s+(.*)$/) || [null, "", line];
      const kind = { "#": "h2", "##": "h3", "*": "ul", "": "p" }[sign] || "note";
      if (block && kind === "p") {
        block.lines.at(-1).push(" ", ...pieces(rest)); // a long line, written over several
      } else if (block && kind === "ul" && block.kind === "ul") {
        block.lines.push(pieces(rest));
      } else {
        block = { kind, mark: sign.slice(1, -1), lines: [pieces(rest)] };
        blocks.push(block);
      }
    }
    return blocks;
  };

  // ---- building ----------------------------------------------------------
  const el = (type, className, ...inside) => {
    const e = document.createElement(type);
    if (className) e.className = className;
    e.append(...inside);
    return e;
  };
  const raised = (mark) => el("sup", "", el("span", "spoken", "footnote "), mark);
  const written = (line) => {
    const out = [];
    for (const p of line) {
      if (typeof p === "string") out.push(p);
      else if (p.link !== undefined) {
        out.push(Sky.anchor("", p.link, ...Sky.withArrow([p.text])));
      } else {
        // Tie the mark to a link before it, so it never wraps onto a line alone.
        const last = out.at(-1);
        out.push(last instanceof Element ? el("span", "together", out.pop(), raised(p.mark))
          : raised(p.mark));
      }
    }
    return out;
  };
  const item = (line) => {
    const star = Sky.iconImage("bullet", 2);
    star.classList.add("bullet");
    return el("li", "", star, ...written(line));
  };
  const build = ({ kind, mark, lines }) =>
    kind === "ul" ? el("ul", "", ...lines.map(item))
    : kind === "note" ? el("p", "footnote", raised(mark), " ", ...written(lines[0]))
    : el(kind, "", ...written(lines[0]));

  // Lists and paragraphs that follow each other share a box, so that they line up.
  function buildAll(blocks) {
    const out = [];
    let text = null;
    for (const block of blocks) {
      if (block.kind !== "ul" && block.kind !== "p") {
        out.push(build(block));
        text = null;
        continue;
      }
      if (!text) out.push((text = el("div", "text")));
      text.append(build(block));
    }
    return out;
  }

  let root = null;
  let body = null; // the planet the words are on
  let hadFocus = false; // was something on the page focused when we set off?

  // ---- fitting the planet around them ------------------------------------
  // Where the words are inside their box, line by line.
  function measure(box) {
    const range = document.createRange();
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const lines = [];
    while (walker.nextNode()) {
      if (walker.currentNode.parentElement.closest(".spoken")) continue; // not to be seen
      range.selectNodeContents(walker.currentNode);
      for (const r of range.getClientRects()) {
        lines.push({
          left: r.left - box.left,
          right: r.right - box.left,
          top: r.top - box.top,
          bottom: r.bottom - box.top,
        });
      }
    }
    return lines;
  }

  // The cricket and its slider (js/sound.js) stay in the bottom right corner. Would the
  // words get to them, if they were all the way down? When they scroll, any line can be
  // the last one.
  const soundButtons = () => document.getElementById("sound")?.getBoundingClientRect();
  function reachSounds(scrolling) {
    const sounds = soundButtons();
    if (!sounds) return false;
    const box = root.getBoundingClientRect();
    const beside = scrolling ? 0 : box.height - (innerHeight - sounds.top);
    const right = Math.max(0, ...measure(box).filter((l) => l.bottom > beside).map((l) => l.right));
    return (innerWidth - box.width) / 2 + right > sounds.left - MARGIN / 2;
  }

  // Lays the words out and says how big the planet has to be and where its middle
  // goes, { x, y, radius } in art pixels. Also where the words are, as boxes in art
  // pixels: `lines` has every line of them, and `blocks` one box around them all. The
  // back button is in both, but in `blocks` only when it is on the planet too.
  Sky.fitWords = () => {
    const heading = document.getElementById("heading");
    const back = heading.getBoundingClientRect();
    root.style.maxHeight = "";
    let floor = innerHeight - MARGIN; // the lowest they can go
    const tooTall = () => root.offsetHeight > floor - back.bottom - MARGIN;
    if (reachSounds(tooTall())) floor = soundButtons().top - MARGIN / 2;
    const long = tooTall(); // then they scroll
    root.classList.toggle("long", long);
    if (long) root.style.maxHeight = Math.floor(floor - back.bottom - MARGIN) + "px";
    const box = root.getBoundingClientRect();
    const lines = long
      ? [{ left: 0, right: box.width, top: 0, bottom: box.height }]
      : measure(box);

    // How far the words reach from a middle that is `down` from their top.
    const across = box.width / 2;
    const reach = (down) =>
      6 + Math.max(...lines.map((l) =>
        Math.hypot(
          Math.max(across - l.left, l.right - across),
          Math.max(down - l.top, l.bottom - down)
        )
      ));
    const wide = matchMedia("(max-width: 699px)").matches ? WIDE_PHONE : WIDE;
    const liked = Math.min(innerHeight * TALL, innerWidth * wide) / 2;
    let down = box.height / 2;
    if (reach(down) * ROOM > liked) {
      // Tight, so find the middle that needs the smallest planet.
      for (let d = 0; d <= box.height; d += 2) if (reach(d) < reach(down)) down = d;
    }
    const radius = Math.max(liked, reach(down) * ROOM);

    // In the middle of the window. If that puts it on the back button, move it as
    // little as possible to the right and down, while the words stay in the window.
    let x = innerWidth / 2;
    let y = Sky.clamp(innerHeight / 2, down + MARGIN, floor - box.height + down);
    const spareX = innerWidth - MARGIN - across - x;
    const spareY = floor - box.height + down - y;
    let move = null;
    for (let dx = 0; dx <= Math.max(0, spareX); dx += 2) {
      for (let dy = 0; dy <= Math.max(0, spareY); dy += 2) {
        const gap = Math.hypot(
          Math.max(0, x + dx - back.right),
          Math.max(0, y + dy - back.bottom)
        );
        if (gap < radius + MARGIN / 2) continue;
        if (!move || dx + dy < move.x + move.y) move = { x: dx, y: dy };
        break;
      }
    }
    // When there is no room for that, the words at least go under it.
    const under = Math.min(Math.max(0, back.bottom + MARGIN + down - y), Math.max(0, spareY));
    x += move ? move.x : 0;
    y += move ? move.y : under;
    heading.classList.toggle("covered", !move);

    x = Math.floor(x / Sky.px);
    y = Math.floor(y / Sky.px);
    const left = Math.round((x + 0.5) * Sky.px - across);
    const top = Math.round((y + 0.5) * Sky.px - down);
    root.style.left = left + "px";
    root.style.top = top + "px";

    const inArt = (r, dx = 0, dy = 0) => ({
      left: (r.left + dx) / Sky.px,
      right: (r.right + dx) / Sky.px,
      top: (r.top + dy) / Sky.px,
      bottom: (r.bottom + dy) / Sky.px,
    });
    const all = {
      left: 0,
      right: box.width,
      top: Math.min(0, ...lines.map((l) => l.top)), // big letters can stick out
      bottom: Math.max(box.height, ...lines.map((l) => l.bottom)),
    };
    const bullets = [...root.querySelectorAll(".bullet")].map((e) => e.getBoundingClientRect());
    return {
      x,
      y,
      radius: radius / Sky.px,
      lines: [back, ...bullets].map((r) => inArt(r)).concat(lines.map((l) => inArt(l, left, top))),
      blocks: [inArt(all, left, top), ...(move ? [] : [inArt(back)])],
    };
  };

  // ---- coming and going --------------------------------------------------
  Sky.on("enter", (section) => {
    if (!section.body) return;
    hadFocus = document.activeElement !== document.body;
    body = section.body;
    root.replaceChildren(...buildAll(Sky.readText(section.text)));
    [...root.children].forEach((e, i) => e.style.setProperty("--turn", i));
    root.setAttribute("aria-label", section.title);
    root.classList.add("waiting");
    root.hidden = false;
    root.scrollTop = 0;
  });
  Sky.on("leave", () => {
    // Hiding the link that has keyboard focus would lose focus, so pass it to the
    // back button. From there hud.js returns it to the list of sections.
    if (root.contains(document.activeElement)) {
      document.querySelector("#heading .back").focus({ focusVisible: false });
    }
    root.hidden = true;
    body = null;
  });

  Sky.addLayer({
    name: "words",
    z: 90,
    init() {
      root = el("article", "");
      root.id = "words";
      root.tabIndex = -1;
      root.hidden = true;
      document.getElementById("heading").after(root);
      Sky.letDrag(root); // so the planet turns under the words too
    },
    draw(g, view) {
      if (!body || !root.classList.contains("waiting") || !(view.near[body.name] > 0.98)) return;
      root.classList.remove("waiting");
      // If a button that has now gone was focused, let Tab carry on from here.
      if (hadFocus && document.activeElement === document.body) root.focus({ preventScroll: true });
    },
  });
})();
