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
      "data/moon.js",
      "js/core.js",
      "js/moon.js",
      "js/planets.js",
      "js/catalog.js",
      "js/background.js",
      "js/meadow.js", // the "field" scene: lying in the grass, looking up
      "js/bird.js",
      "js/rim.js", // the "chart" scene: the whole sky in a circle
      "js/shooting-stars.js",
      "js/satellites.js",
      "js/faint-stars.js",
      "js/figures.js",
      "js/orbit.js", // turning the open Moon or constellation
      "js/astronauts.js", // hopping about on the Moon
      "js/labels.js",
      "js/photos.js", // photos on stars, and the pop-up that shows them
      "js/words.js",
      "js/start-view.js", // where to look, so everything that opens is in view
      "js/hud.js",
      "js/speed-slider.js",
      "js/crickets.js",
      "js/sound.js",
      "js/stargaze.js", // what clicking "looking at the stars" does
      "js/main.js",
    ]
      .map(add)
      // Only needed close up, so it can wait until the site is running.
      .at(-1).onload = () => add("data/faint-stars.js");
})();
