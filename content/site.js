// Settings for the whole site.
window.SITE = {
  name: "alon ragoler",
  // Under your name. \n starts a new line.
  quote: '"...a mote of dust\nsuspended in a sunbeam"',
  quoteBy: "--carl sagan",

  // Little links under your name. Add as many as you like. Each shows its icon from
  // icons.js, and its text when you point at it. Without an icon it is just the text.
  links: [
    { text: "email", icon: "email", link: "mailto:alon.ragoler@berkeley.edu" },
    { text: "twitter", icon: "twitter", link: "https://x.com/alon_rag" },
    { text: "linkedin", icon: "linkedin", link: "https://www.linkedin.com/in/alon-ragoler/" },
    { text: "github", icon: "github", link: "https://github.com/alonr619" },
    { text: "instagram", icon: "instagram", link: "https://www.instagram.com/alon.ragoler" },
  ],

  // The sections, in the order they are listed on the page. Each one is a file in
  // this folder.
  sections: [
    "moon", "cetus", "orion", "sagittarius", "ophiuchus", "virgo", "scorpius", "grus", "eridanus",
  ],

  // The two versions of the sky. Visitors start in the first one and switch with
  // the button in the top right corner, which says the other one's text.
  // lines says which constellations are always faintly drawn, not only on hover:
  // "mine" for the ones with a section, "all" for every one of them.
  scenes: {
    field: { text: "lie in the grass", lines: "mine" },
    chart: { text: "see the whole sky", lines: "all" },
  },

  pixelSize: 3, // how chunky the pixels are, in screen pixels (2 on phones)
  // The moment every visit starts at, in UTC. On this one the Moon is where it fits in
  // the grass view together with every section, a bit more than half full, and most
  // planets are up. Delete the line to start from the real sky right now.
  startAt: "2027-10-09T10:00:00Z",
  timeLapse: 60, // how much faster than real life the sky turns. 1 = real time
  homePole: "south", // which half of the sky to look at: "south" or "north"
  shootingStarEvery: 6, // average seconds between shooting stars. 0 = none
  birdEvery: 20, // seconds between birds over the grass, give or take a little. 0 = none
  satelliteEvery: 20, // the same for satellites, in both versions of the sky
  crickets: true, // they start at the first click. false = only with their button
};
