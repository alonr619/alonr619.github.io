// Loads everything, in order, for both pages:
//   index.html   VIEW "field"  lying in the grass, looking up
//   chart.html   VIEW "chart"  the whole sky in a circle, from real photos
// The list of sections comes from content/site.js, so you never edit this file
// to change what the site says.
(function () {
  window.VIEW = document.body.dataset.view;
  window.SECTIONS = [];
  const add = (src) => {
    const s = document.createElement("script");
    s.src = src;
    s.async = false; // run in the order written
    document.body.append(s);
    return s;
  };
  const sky = { field: ["js/background.js", "js/meadow.js"], chart: ["data/sky-photo.js", "js/photo-sky.js"] };
  add("content/site.js").onload = () =>
    [
      "content/icons.js",
      ...window.SITE.sections.map((name) => `content/${name}.js`),
      "data/stars.js", "data/constellations.js", "data/star-names.js",
      "js/core.js", "js/catalog.js",
      ...sky[window.VIEW],
      "js/shooting-stars.js", "js/planets.js", "js/figures.js", "js/labels.js", "js/hud.js", "js/main.js",
    ].forEach(add);
})();
