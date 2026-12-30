// Photos on stars, for items with a `photo`. js/labels.js shows a small version made of
// big pixels while you point at the star, and clicking it opens a pop-up with the photo
// itself.
//
// The small version is made here, so a photo only has to be put in photos/. A page opened
// from a file may draw a photo on a canvas but never read it back, so the canvas itself is
// what goes on the page.
(function () {
  // ---- things worth tuning -----------------------------------------------
  const FOLDER = "photos/";
  const PREVIEW = [56, 42]; // how big the small version is, in art pixels
  const AT_ONCE = 3; // how many photos are loading at any moment
  const SHARPEN = [24, 48, 96, 192]; // a photo opens this many pixels wide, then sharp
  const STEP = 80; // ms for each of those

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
  const popup = el("dialog", "", el("figure", "", close, frame, caption));
  popup.id = "photo";
  document.body.append(popup);

  let shown = null; // the file of the photo that is open, or was
  function show({ star, item }) {
    const { img } = photo(item.photo);
    shown = fileOf(item.photo);
    caption.textContent = item.caption || "";
    img.alt = item.caption || star.name;
    popup.setAttribute("aria-label", `photo, ${img.alt}`);
    frame.replaceChildren(img);
    if (!popup.open) popup.showModal();
    load(item.photo).then(() => {
      if (!img.naturalWidth || !frame.contains(img)) return;
      popup.style.setProperty("--ratio", img.naturalWidth / img.naturalHeight);
      if (!reduced.matches) sharpen(img);
    });
  }

  // The photo starts as big pixels, which get smaller until it is sharp.
  function sharpen(img) {
    const steps = SHARPEN.map((width) => {
      const canvas = el("canvas", "");
      canvas.width = width;
      canvas.height = Math.round((width * img.naturalHeight) / img.naturalWidth);
      shrink(img, canvas);
      return canvas;
    });
    const next = () => {
      if (!frame.contains(img)) return;
      frame.replaceChildren(img, ...steps.splice(0, 1));
      if (frame.children.length > 1) setTimeout(next, STEP);
    };
    next();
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
    popup.close();
  }
  addEventListener("popstate", follow);

  popup.addEventListener("close", () => {
    frame.replaceChildren();
    if (opened()) history.back();
    const stars = [...labels.querySelectorAll(".hotspot")];
    const star = stars.find((a) => a.getAttribute("href") === shown);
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

  close.addEventListener("click", () => popup.close());
  let outside = false; // did the press begin next to the photo as well?
  popup.addEventListener("pointerdown", (e) => (outside = e.target === popup));
  popup.addEventListener("click", (e) => outside && e.target === popup && popup.close());

  // The browser closes the pop-up on Escape. The sky behind it should not hear of any key.
  addEventListener("keydown", (e) => opened() && e.stopPropagation(), true);

  follow(); // the page may have been reloaded with a photo open
})();
