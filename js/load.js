// Loads everything, in order. The list of sections comes from content/site.js, so
// you never edit this file to change what the site says.
(function () {
  window.SECTIONS = [];

  const add = (src) => {
    const s = document.createElement("script");
    s.src = src;
    s.async = false; // run in the order written
    document.body.append(s);
    return s;
  };

  add("content/site.js").onload = () =>
    [
      "content/icons.js",
      ...window.SITE.sections.map((name) => `content/${name}.js`),
      "data/stars.js",
      "data/constellations.js",
      "data/star-names.js",
      "data/sky-photo.js",
      "data/moon.js",
      "js/core.js",
      "js/moon.js",
      "js/planets.js",
      "js/catalog.js",
      "js/background.js", // the "field" scene: lying in the grass, looking up
      "js/meadow.js",
      "js/bird.js",
      "js/photo-sky.js", // the "chart" scene: the whole sky in a circle
      "js/shooting-stars.js",
      "js/figures.js",
      "js/labels.js",
      "js/words.js",
      "js/hud.js",
      "js/speed-slider.js", // temporary, see the top of the file
      "js/main.js",
    ].forEach(add);
})();
