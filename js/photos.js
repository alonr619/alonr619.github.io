// Photos on stars, for items with a `photo`. js/labels.js shows a small version made of
// big pixels while you point at the star. Clicking it opens a pop-up with the photo itself:
// the small version flies to the middle, and grows and gets sharp on the way.
//
// The small version is made here, so a photo only has to be put in photos/. A page opened
// from a file may draw a photo on a canvas but never read it back, so the canvas itself is
// what goes on the page.
(function () {
  // ---- things worth tuning -----------------------------------------------
  const FOLDER = "photos/";
  const PREVIEW = [56, 42]; // how big the small version is, in art pixels
  const AT_ONCE = 3; // how many photos are loading at any moment
  const COME = 700; // ms a photo takes to fly from its star to the middle
  const GO = 450; // and back
  const LAG = 1.5; // over 1, it gets sharp a little later than it gets big

  const labels = document.getElementById("labels");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const el = (type, className, ...inside) => {
    const e = document.createElement(type);
    e.className = className;
    e.append(...inside);
    return e;
  };

  // ---- loading -----------------------------------------------------------
  const photos = {}; // file name -> { img, small, done }
  const fileOf = (name) => FOLDER + encodeURIComponent(name);

  function photo(name) {
    if (photos[name]) return photos[name];
    const small = el("canvas", "");
    [small.width, small.height] = PREVIEW;
    return (photos[name] = { img: new Image(), small, done: null });
  }

  function load(name) {
    const it = photo(name);
    if (it.done) return it.done;
    it.img.src = fileOf(name);
    return (it.done = it.img.decode().then(
      () => shrink(it.img, it.small),
      () => console.warn(`[sky] could not show ${FOLDER}${name}`)
    ));
  }

  // Fills a small canvas with a photo, cutting off what does not fit. Going there in
  // halves mixes all of the photo's pixels, where one big step would skip most of them.
  function shrink(img, canvas) {
    const { width, height } = canvas;
    const times = Math.min(img.naturalWidth / width, img.naturalHeight / height);
    let [w, h] = [width * times, height * times];
    let [x, y] = [(img.naturalWidth - w) / 2, (img.naturalHeight - h) / 2];
    let from = img;
    for (let size = 2 ** Math.max(0, Math.floor(Math.log2(times))); size >= 1; size /= 2) {
      const to = size > 1 ? el("canvas", "") : canvas;
      if (size > 1) [to.width, to.height] = [width * size, height * size];
      to.getContext("2d").drawImage(from, x, y, w, h, 0, 0, to.width, to.height);
      [from, x, y, w, h] = [to, 0, 0, to.width, to.height];
    }
  }

  // The photos of a section start loading as you fly there, in the order of its file.
  Sky.on("enter", ({ spots }) => {
    const names = spots.map(({ item }) => item && item.photo).filter(Boolean);
    const next = () => names.length && load(names.shift()).then(next);
    for (let i = 0; i < AT_ONCE; i++) next();
  });

  // The frames are as chunky as the sky.
  Sky.on("resize", () => document.body.style.setProperty("--art-px", Sky.px + "px"));

  // ---- for js/labels.js --------------------------------------------------
  Sky.photoFile = fileOf;
  Sky.photoPreview = (name) => {
    const { small } = photo(name);
    small.style.width = PREVIEW[0] * Sky.px + "px";
    return el("span", "preview framed", small);
  };

  // ---- the pop-up --------------------------------------------------------
  const close = el("button", "close", "close \u00d7");
  close.type = "button";
  const frame = el("div", "frame framed");
  const caption = el("figcaption", "caption");
  const figure = el("figure", "", close, frame, caption);
  const popup = el("dialog", "", figure);
  popup.id = "photo";
  document.body.append(popup);

  let shown = null; // the spot of the photo that is open, or was
  function show(spot) {
    const { star, item } = spot;
    const { img, small } = photo(item.photo);
    const start = small.checkVisibility?.() ? placeOf(small) : null;
    land();
    shown = spot;
    caption.textContent = item.caption || "";
    img.alt = item.caption || star.name;
    popup.setAttribute("aria-label", `photo, ${img.alt}`);
    frame.replaceChildren(img);
    if (!popup.open) popup.showModal();
    load(item.photo).then(() => {
      if (!img.naturalWidth || !frame.contains(img)) return;
      popup.style.setProperty("--ratio", img.naturalWidth / img.naturalHeight);
      if (reduced.matches) return;
      const rest = placeOf(img);
      const from = start || { ...rest, width: rest.width / 2 }; // the page was reloaded
      fly({ ...from, wide: PREVIEW[0], open: 0 }, landed(rest), COME, land);
    });
  }

  function leave() {
    if (!popup.open || leaving) return;
    const { img } = photo(shown.item.photo);
    const star = Sky.view.section && Sky.starAt(shown.star);
    if (reduced.matches || !star || !img.naturalWidth) return popup.close();
    const from = now || landed(placeOf(img));
    land();
    leaving = true;
    const dot = { x: star.x, y: star.y, width: 4 * Sky.px, wide: 4, open: 0 };
    fly(from, dot, GO, () => popup.close());
  }

  // ---- flying ------------------------------------------------------------
  // Everything about a photo on its way: where its middle is, how wide it is, how many
  // pixels that is made of, and how far the pop-up is open, which style.css uses for the
  // colours and the dark behind it. All of it changes together.
  let now = null;
  let frameNumber = 0;
  let leaving = false;
  const mosaic = el("canvas", "");

  const placeOf = (e) => {
    const { x, y, width, height } = e.getBoundingClientRect();
    return { x: x + width / 2, y: y + height / 2, width };
  };
  const landed = (rest) => ({ ...rest, wide: rest.width, open: 1 });

  function land() {
    cancelAnimationFrame(frameNumber);
    mosaic.remove();
    figure.style.transform = frame.style.width = "";
    popup.style.removeProperty("--open");
    [now, leaving] = [null, false];
  }

  function fly(from, to, time, done) {
    const { img } = photo(shown.item.photo);
    const rest = placeOf(img);
    const start = performance.now();
    frame.append(mosaic);
    const step = () => {
      const t = Math.min(1, (performance.now() - start) / time);
      if (t === 1) return done();
      const far = 1 - (1 - t ** 1.3) ** 3; // sets off gently, and slows down for longer
      const mix = (key) => Sky.lerp(from[key], to[key], far);
      const sharp = to.wide > from.wide ? far ** LAG : 1 - (1 - far) ** LAG;
      const wide = from.wide * (to.wide / from.wide) ** sharp;
      now = { x: mix("x"), y: mix("y"), width: mix("width"), wide, open: mix("open") };
      figure.style.transform = `translate(${now.x - rest.x}px, ${now.y - rest.y}px)`;
      frame.style.width = now.width + "px";
      popup.style.setProperty("--open", now.open);
      pixelate(photo(shown.item.photo), Math.round(wide));
      frameNumber = requestAnimationFrame(step);
    };
    step();
  }

  // Draws a photo so many pixels wide. It is halved a few times beforehand, because going
  // from big to small in one step would skip most of its pixels.
  function pixelate(it, wide) {
    if (!it.halves) {
      it.halves = [it.img];
      let [w, h] = [it.img.naturalWidth, it.img.naturalHeight];
      while (w > 8) {
        const half = el("canvas", "");
        [w, h] = [Math.ceil(w / 2), Math.ceil(h / 2)];
        [half.width, half.height] = [w, h];
        half.getContext("2d").drawImage(it.halves.at(-1), 0, 0, w, h);
        it.halves.push(half);
      }
    }
    const { naturalWidth, naturalHeight } = it.img;
    const times = Math.max(0, Math.floor(Math.log2(naturalWidth / wide)));
    mosaic.width = wide;
    mosaic.height = Math.max(1, Math.round((wide * naturalHeight) / naturalWidth));
    const source = it.halves[Math.min(times, it.halves.length - 1)];
    mosaic.getContext("2d").drawImage(source, 0, 0, mosaic.width, mosaic.height);
  }

  // ---- opening and closing -----------------------------------------------
  // An open photo is a step of its own in the browser's history, so the back button closes
  // it, and closing it any other way takes that step back.
  const opened = () => history.state && history.state.photo;
  const spotOf = (name) =>
    name && Sky.sections.flatMap((s) => s.spots).find(({ item }) => item && item.photo === name);

  function follow() {
    const spot = spotOf(opened());
    if (spot) return show(spot);
    if (opened()) history.replaceState(null, ""); // that photo is gone
    leave();
  }
  addEventListener("popstate", follow);

  popup.addEventListener("close", () => {
    land();
    frame.replaceChildren();
    if (opened()) history.back();
    const stars = [...labels.querySelectorAll(".hotspot")];
    const star = stars.find((a) => a.getAttribute("href") === fileOf(shown.item.photo));
    if (star) star.focus({ preventScroll: true });
  });

  // labels.js comes first, and stops the first tap on a phone, which only shows the label.
  labels.addEventListener("click", (e) => {
    const link = e.target.closest("a");
    if (!link || e.defaultPrevented || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const href = link.getAttribute("href");
    const spot = Sky.view.section.spots.find(
      ({ item }) => item && item.photo && fileOf(item.photo) === href
    );
    if (!spot) return;
    e.preventDefault();
    history.pushState({ photo: spot.item.photo }, "");
    follow();
  });

  close.addEventListener("click", leave);
  let outside = false; // did the press begin next to the photo as well?
  popup.addEventListener("pointerdown", (e) => (outside = e.target === popup));
  popup.addEventListener("click", (e) => outside && e.target === popup && leave());

  // This is the Escape key. The sky behind the pop-up should not hear of any key.
  popup.addEventListener("cancel", (e) => {
    e.preventDefault();
    leave();
  });
  addEventListener("keydown", (e) => popup.open && e.stopPropagation(), true);

  follow(); // the page may have been reloaded with a photo open
})();
