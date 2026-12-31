// The first item goes on the first star, the second on the second, and so on.
// To add something, just add an item: the spare stars at the end of the list are
// waiting for it. See README.md for all the options.
//
// All of them are joined by the lines. The spare ones go from the most room to the least,
// except for Pi Ceti, which Eridanus uses too.
SECTIONS.push({
  constellation: "Cetus",
  title: "hobbies",
  stars: [
    "Diphda", "Iota Ceti", "Gajahmina", "Tiancang", "Tau Ceti", "Baten Kaitos",
    "Kaffaljidhma", "Mu Ceti", "Mira", "Menkar", "Xi 2 Ceti", "Bawy", "Sawyqed",
    "Chugao", "Nu Ceti", "Lambda Ceti", "Sigma Ceti", "Epsilon Ceti", "Pi Ceti",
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
