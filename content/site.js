// Settings for the whole site.
window.SITE = {
  name: "alon ragoler",
  hint: "hover over the sky. gold stars open up.",
  hintTouch: "tap the sky. gold stars open up.", // shown on phones instead

  // Little links under your name. Add as many as you like.
  links: [
    { text: "email", link: "mailto:alon.ragoler@berkeley.edu" },
    { text: "github", link: "https://github.com/alonr619" },
  ],

  // The sections, in the order they are listed on the page. Each one is a file in
  // this folder.
  sections: ["eridanus", "cetus", "orion", "sagittarius", "lupus", "centaurus"],

  // The two versions of the sky, and the words that link to each from the other.
  // lines: true keeps every constellation faintly drawn, not only on hover.
  pages: {
    field: { link: "index.html", text: "lie in the grass" },
    chart: { link: "chart.html", text: "see the whole sky", lines: true, credit: "sky photo: ESO/S. Brunier", creditLink: "https://www.eso.org/public/images/eso0932a/" },
  },

  pixelSize: 3, // how chunky the pixels are, in screen pixels (2 on phones)
  timeLapse: 60, // how much faster than real life the sky turns. 1 = real time
  homePole: "south", // which celestial pole the home view circles: "south" or "north"
  longitude: -122.27, // where you are, so the sky starts at the right angle (Berkeley)
  shootingStarEvery: 6, // average seconds between shooting stars. 0 = none
};
