// The first item goes on the first star, the second on the second, and so on.
// To add something, just add an item: the spare stars at the end of the list are
// waiting for it. See README.md for all the options.
//
// The lines join the first 13 stars. The rest are bright stars around them, to use last.
SECTIONS.push({
  constellation: "Cetus",
  title: "hobbies",
  description: "",
  stars: [
    "Diphda", "Iota Ceti", "Gajahmina", "Tiancang", "Tau Ceti", "Baten Kaitos",
    "Kaffaljidhma", "Mu Ceti", "Mira", "Menkar", "Xi 2 Ceti", "Lambda Ceti", "Sawyqed",
    "Sigma Ceti", "Tianhun", "Hydor", "Alnaamaat", "Phi 1 Ceti", "Kappa Ceti",
    "Epsilon Ceti", "Bawy", "Chugao", "7 Ceti", "Nu Ceti", "6 Ceti",
  ],
  items: [
    { above: "gym", icon: "weight" },
    { above: "poker", icon: "holdem" },
    { above: "linkedin games", icon: "tango" },
    { above: "running", icon: "shoes", note: "(semiactive)" },
    { above: "piano and percussion", icon: "notes", note: "(inactive :frown:)" },
    { above: "reading", icon: "book" },
    { above: "wikipedia rabbit holes", icon: "wikipedia" },
    { above: "thinking" },
    { above: "looking at the stars", link: "#stargaze" },
    { above: "meeting new people", link: "mailto:alon.ragoler@berkeley.edu" },
    { above: "skiing", icon: "ski" },
  ],
});
