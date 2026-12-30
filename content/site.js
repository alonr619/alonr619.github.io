// Settings for the whole site.
window.SITE = {
  name: "alon ragoler",
  hint: "hover over the sky.\ngold stars open up.",
  hintTouch: "tap the sky.\ngold stars open up.", // shown on phones instead

  // Little links under your name. Add as many as you like. Each shows its icon from
  // icons.js, and its text when you point at it. Without an icon it is just the text.
  links: [
    { text: "email", icon: "email", link: "mailto:alon.ragoler@berkeley.edu" },
    { text: "github", icon: "github", link: "https://github.com/alonr619" },
    { text: "linkedin", icon: "linkedin", link: "https://www.linkedin.com/in/alon-ragoler/" },
    { text: "twitter", icon: "twitter", link: "https://x.com/alon_rag" },
    { text: "instagram", icon: "instagram", link: "https://www.instagram.com/alon.ragoler" },
  ],

  // The sections, in the order they are listed on the page. Each one is a file in
  // this folder.
  sections: ["moon", "cetus", "orion", "sagittarius", "ophiuchus", "centaurus"],

  // The two versions of the sky. Visitors start in the first one and switch with
  // the button in the bottom right corner, which says the other one's text.
  // lines says which constellations are always faintly drawn, not only on hover:
  // "mine" for the ones with a section, "all" for every one of them.
  scenes: {
    field: { text: "lie in the grass", lines: "mine" },
    chart: { text: "see the whole sky", lines: "all" },
  },

  pixelSize: 3, // how chunky the pixels are, in screen pixels (2 on phones)
  timeLapse: 60, // how much faster than real life the sky turns. 1 = real time
  homePole: "south", // which celestial pole the home view circles: "south" or "north"
  longitude: -122.27, // where you are, so the sky starts at the right angle (Berkeley)
  shootingStarEvery: 6, // average seconds between shooting stars. 0 = none
  birdEvery: 20, // seconds between birds over the grass, give or take a little. 0 = none
  satelliteEvery: 20, // the same for satellites, in both versions of the sky
};
