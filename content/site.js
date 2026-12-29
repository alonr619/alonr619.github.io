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

  pixelSize: 3, // how chunky the pixels are, in screen pixels (2 on phones)
  timeLapse: 60, // how much faster than real life the sky turns. 1 = real time
  homePole: "south", // which celestial pole the home view circles: "south" or "north"
  longitude: -122.27, // where you are, so the sky starts at the right angle (Berkeley)
  shootingStarEvery: 6, // average seconds between shooting stars. 0 = none
};
