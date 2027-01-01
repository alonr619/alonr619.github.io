// The worlds, each in its own file in worlds/, which is only fetched when somebody looks at it.
// `glow` is the colour of its mote, and `title` and `hard` are what it says under it. Their pictures
// inside the marbles are in marbles.js, in this order.
MOTES.list = [
  { id: "tree", title: "one tree, one year", glow: "#ffb7c5", hard: "easy" },
  { id: "sunsets", title: "one endless sunset", glow: "#ff8f6b", hard: "easy" },
  { id: "deep", title: "where the light runs out", glow: "#ffa78f", hard: "easy" },
  { id: "dunes", title: "a very long walk", glow: "#ffd08a", hard: "easy" },
  { id: "koi", title: "koi under the maple", glow: "#7fe0b0", hard: "medium" },
  { id: "rain", title: "the late train home", glow: "#6fc3d8", hard: "medium" },
  { id: "planet", title: "a planet for your hand", glow: "#a8f0e0", hard: "medium" },
  { id: "whale", title: "a whale as big as weather", glow: "#8fb4ff", hard: "medium" },
  { id: "aurora", title: "northern lights over a cabin", glow: "#8dffb0", hard: "medium" },
  { id: "starlings", title: "starlings, before roost", glow: "#e0a08a", hard: "tricky" },
  { id: "hole", title: "the edge of nowhere", glow: "#ff9a4d", hard: "tricky" },
];

// The grand challenge. It waits behind the telescope until all the lights are home.
MOTES.grand = { id: "night", title: "the clear night", glow: "#9db8ff" };
