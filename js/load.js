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

  // The flight (js/flight/flight.js) is only fetched once you might go on it, and anew if the
  // browser has taken its 3D graphics away since (forgetFlight).
  let fetched = null;
  window.fetchFlight = () =>
    (fetched ??= new Promise((done) => {
      const last = [
        "data/distances.js", // of the stars
        "data/planet-maps.js",
        "data/closer-maps.js", // the USA, California and the Bay
        "data/bay.js", // the coast around Berkeley
        "data/campus.js", // and its campus
        "js/flight/gl.js", // drawing in 3D
        "js/flight/path.js", // where the camera is, far away from the Sun
        "js/flight/flight.js", // the scenes, one after the other
        "js/flight/hills.js", // the hills above Berkeley
        "js/flight/campus.js", // the university below them
        "js/flight/telescope.js", // taking off from them, and landing there again
        "js/flight/globes.js", // drawing planets
        "js/flight/planets.js", // the way past them
        "js/flight/earth.js", // coming back to it
        "js/flight/stars.js", // the stars from outside
        "js/flight/milky-way.js",
        "js/flight/galaxies.js", // the other ones
        "js/flight/universe.js",
      ]
        .map(add)
        .at(-1);
      last.onload = last.onerror = done;
    }));
  window.forgetFlight = () => {
    fetched = null;
    if (window.Sky) Sky.flight = null;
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
      "js/drawings.js", // the hunter, the centaur and so on, faintly behind the stars
      "js/figures.js",
      "js/orbit.js", // turning the open Moon or constellation
      "js/astronauts.js", // hopping about on the Moon
      "js/labels.js",
      "js/directory.js", // the list of what is in the open constellation
      "js/pictures.js", // photos and covers beside stars, in big pixels
      "js/photos.js", // the pop-up that shows a photo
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
      // Only needed once you look closer, so they can wait until the site is running.
      .at(-1).onload = () => ["data/faint-stars.js", "data/drawings.js"].forEach(add);
})();
