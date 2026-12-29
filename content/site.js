// Settings for the whole site.
window.SITE = {
  name: "alon ragoler",
  hint: "hover over the sky. gold stars open up.",
  hintTouch: "tap the sky. gold stars open up.", // shown on phones instead

  // Little links under your name. Add as many as you like.
  links: [
    { text: "email", link: "mailto:alon.ragoler@berkeley.edu" },
    { text: "github", link: "https://github.com/alonr619" },
    { text: "linkedin", link: "https://www.linkedin.com/in/alon-ragoler/" },
  ],

  // The sections, in the order they are listed on the page. Each one is a file in
  // this folder.
  sections: ["eridanus", "cetus", "orion", "sagittarius", "lupus", "centaurus"],

  // The two versions of the sky. Visitors start in the first one and switch with
  // the button in the bottom right corner, which says the other one's text.
  // lines: true keeps every constellation faintly drawn, not only on hover.
  scenes: {
    field: { text: "lie in the grass" },
    chart: { text: "see the whole sky", lines: true },
  },

  pixelSize: 3, // how chunky the pixels are, in screen pixels (2 on phones)
  timeLapse: 60, // how much faster than real life the sky turns. 1 = real time
  homePole: "south", // which celestial pole the home view circles: "south" or "north"
  longitude: -122.27, // where you are, so the sky starts at the right angle (Berkeley)
  shootingStarEvery: 6, // average seconds between shooting stars. 0 = none
};
