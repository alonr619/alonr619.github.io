# alonr619.github.io

A pixel art night sky. Every constellation is real, and some of them are parts of me.

Plain HTML, CSS and JavaScript: no build step and nothing to install. Open `index.html` in a browser to see it, push to publish.

## Changing what it says

Everything you would normally edit is in `content/`.

| File | What it holds |
| --- | --- |
| `content/site.js` | name, hint, links, pixel size, how fast the sky turns, how often shooting stars appear |
| `content/<constellation>.js` | one section each |
| `content/icons.js` | pixel icons, drawn as text |
| `data/star-names.js` | proper names of stars |

A section looks like this:

```js
SECTIONS.push({
  constellation: "Cetus",
  title: "hobbies and things i like",
  description: "optional, shown under the title",
  tilt: 0, // optional, in degrees. leave it out and the best fit is picked
  stars: [
    { star: "Diphda", above: "gym", icon: "weight" },
    { above: "something new" }, // no star given: one is picked for you
  ],
});
```

Each item needs `above`. The rest is optional:

| Option | What it does |
| --- | --- |
| `star` | which star it sits on, by proper name (`"Rigel"`) or catalogue name (`"Beta Pavonis"`) |
| `above` | text over the star |
| `tag` | small gold word over that, such as `"future"` |
| `icon` | an icon from `content/icons.js`, under the star |
| `below` | text under the star |
| `note` | small grey text under that |
| `link` | where clicking the star goes |
| `noteLink` | where clicking the note goes |
| `color` | tints the star and the `below` text on hover |

Write `:frown:` (or any icon name between colons) to put an icon inside a line of text.

After editing, check for typos, missing stars and broken links:

```bash
node tools/check.js
```

The same warnings show up in the browser console.

### Moving a section to another constellation

Change `constellation` to any of the 88. Items whose `star` is not in the new constellation are placed for you, in the order they are written, along the figure. If there are more items than stars in the figure, the rest go on the constellation's other bright stars.

### Adding a section

Make a new file in `content/` and add a `<script>` line for it in `index.html`, next to the others.

## How it works

| File | What it does |
| --- | --- |
| `js/core.js` | camera, layers and helpers. Start here, the top of the file explains the rest |
| `js/catalog.js` | matches your items to real stars |
| `js/background.js` | sky colour and the Milky Way |
| `js/shooting-stars.js` | shooting stars |
| `js/planets.js` | the Moon and planets, where they really are |
| `js/meadow.js` | the grass and flowers around the edge of the home view |
| `js/figures.js` | stars and constellation lines |
| `js/labels.js` | text around a star, and its links |
| `js/hud.js` | name, section list, headings |
| `js/main.js` | time, zooming, mouse and touch |
| `tools/build-data.js` | rebuilds `data/stars.js` and `data/constellations.js` |

The home view looks at the south celestial pole, because most of the constellations used here are southern. The sky turns around it the right way, starting from the real sidereal time in Berkeley, sped up by `timeLapse`.

## Credits

Star positions and figures come from [d3-celestial](https://github.com/ofrohn/d3-celestial) (BSD-3). Fonts are Pixelify Sans and Silkscreen (Open Font License, see `fonts/`). Site structure inspired by [aidenj.xyz](https://github.com/aidenxyj/aidenxyj.github.io), and lying in the grass looking up by [agniv.me](https://agniv.me/).
