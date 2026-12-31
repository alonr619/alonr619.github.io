// The picture under a star while you point at it, made of pixels as big as the sky's: a
// `photo` from photos/, or the `cover` of a book or movie from covers/. js/labels.js puts it
// there, and js/photos.js opens photos in a pop-up.
//
// It is made small here, so any picture will do. A page opened from a file may draw a picture
// on a canvas but never read it back, so the canvas itself is what goes on the page.
(function () {
  // ---- things worth tuning -----------------------------------------------
  const KINDS = {
    photo: { folder: "photos/", size: [56, 42] }, // in art pixels. What does not fit is cut off
    cover: { folder: "covers/", size: [48, 72], whole: true }, // as big as this, in its own shape
  };
  const AT_ONCE = 4; // how many are loading at any moment

  // ---- loading -----------------------------------------------------------
  const pictures = {}; // file -> { kind, file, img, small, done }

  // The picture of an item, or null if it has none.
  Sky.pictureOf = (item) => {
    const kind = Object.keys(KINDS).find((k) => item && item[k]);
    if (!kind) return null;
    const file = KINDS[kind].folder + encodeURIComponent(item[kind]);
    if (pictures[file]) return pictures[file];
    const small = document.createElement("canvas");
    resize(small, KINDS[kind].size);
    return (pictures[file] = { kind, file, img: new Image(), small, done: null });
  };

  function resize(canvas, [width, height]) {
    [canvas.width, canvas.height] = [width, height];
    canvas.style.width = `calc(${width} * var(--art-px, 3px))`;
  }

  Sky.loadPicture = (it) => {
    if (it.done) return it.done;
    const { size, whole } = KINDS[it.kind];
    it.img.src = it.file;
    return (it.done = it.img.decode().then(
      () => {
        const { naturalWidth: w, naturalHeight: h } = it.img;
        const times = Math.sqrt((w * h) / (size[0] * size[1]));
        if (whole) resize(it.small, [Math.round(w / times), Math.round(h / times)]);
        shrink(it.img, it.small);
        Sky.emit("picture", it);
      },
      () => console.warn(`[sky] could not show ${decodeURIComponent(it.file)}`)
    ));
  };

  // Fills a small canvas with a picture, cutting off what does not fit. Going there in
  // halves mixes all of its pixels, where one big step would skip most of them.
  function shrink(img, canvas) {
    const { width, height } = canvas;
    const times = Math.min(img.naturalWidth / width, img.naturalHeight / height);
    let [w, h] = [width * times, height * times];
    let [x, y] = [(img.naturalWidth - w) / 2, (img.naturalHeight - h) / 2];
    let from = img;
    for (let size = 2 ** Math.max(0, Math.floor(Math.log2(times))); size >= 1; size /= 2) {
      const to = size > 1 ? document.createElement("canvas") : canvas;
      if (size > 1) [to.width, to.height] = [width * size, height * size];
      to.getContext("2d").drawImage(from, x, y, w, h, 0, 0, to.width, to.height);
      [from, x, y, w, h] = [to, 0, 0, to.width, to.height];
    }
  }

  // The pictures of a section start loading as you fly there, in the order of its file.
  Sky.on("enter", ({ spots }) => {
    const queue = spots.map(({ item }) => Sky.pictureOf(item)).filter(Boolean);
    const next = () => queue.length && Sky.loadPicture(queue.shift()).then(next);
    for (let i = 0; i < AT_ONCE; i++) next();
  });

  // Their frames are as chunky as the sky.
  Sky.on("resize", () => document.body.style.setProperty("--art-px", Sky.px + "px"));
})();
