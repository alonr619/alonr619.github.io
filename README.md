# alonr619.github.io

A pixel art night sky. Every constellation is real, and some of them are parts of me.

There are two versions of the sky, showing the same sections:

- `index.html`: lying in the grass, looking up
- `chart.html`: the whole sky in one circle, made from real photographs

Plain HTML, CSS and JavaScript: no build step and nothing to install. Open either file in a browser to see it, push to publish.

## Changing what it says

Everything you would normally edit is in `content/`.

| File | What it holds |
| --- | --- |
| `content/site.js` | name, hint, links, the list of sections, pixel size, how fast the sky turns, how often shooting stars appear |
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
  stars: ["Diphda", "Iota Ceti", "Eta Ceti", "Theta Ceti"],
  items: [
    { above: "gym", icon: "weight" },
    { above: "poker", icon: "holdem" },
  ],
});
```

The first item goes on the first star, the second on the second, and so on. The star list is longer than the item list on purpose: **to add something, add an item and leave the stars alone.** Spare stars still show up, with only their name. `null` in the item list skips a star.

Star names are proper names (`"Rigel"`) or catalogue names (`"Beta Pavonis"`). If the list runs out, or you leave `stars` out completely, stars are picked for you.

Each item needs `above`. The rest is optional:

| Option | What it does |
| --- | --- |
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

Change `constellation` to any of the 88 and delete its `stars` list. The items are placed for you, in the order they are written, along the figure. If there are more items than stars in the figure, the rest go on the constellation's other bright stars.

### Adding a section

Make a new file in `content/` and add its name to `sections` in `content/site.js`. That list also sets the order they are shown in.

### Choosing the front page

Visitors land on `index.html`. To make the chart the front page, swap the two names: rename `chart.html` to `index.html` and `index.html` to something like `field.html`, then update the two links under `pages` in `content/site.js`.

## How it works

| File | What it does |
| --- | --- |
| `js/core.js` | camera, layers and helpers. Start here, the top of the file explains the rest |
| `js/catalog.js` | matches your items to real stars |
| `js/load.js` | loads everything, for both pages |
| `js/background.js` | sky colour and the Milky Way on `index.html` |
| `js/photo-sky.js` | the photo sky and its ring on `chart.html` |
| `js/shooting-stars.js` | shooting stars |
| `js/planets.js` | the Moon and planets, where they really are |
| `js/meadow.js` | the grass and flowers around the edge of `index.html` |
| `js/figures.js` | stars and constellation lines |
| `js/labels.js` | text around a star, and its links |
| `js/hud.js` | name, section list, headings |
| `js/main.js` | time, zooming, mouse and touch |
| `tools/build-data.js` | rebuilds `data/stars.js` and `data/constellations.js` |
| `tools/build-sky-photo.py` | rebuilds `data/sky-photo.js` from the original photo |

Both views are centred on the south celestial pole, because most of the constellations used here are southern. The sky turns around it the right way, starting from the real sidereal time in Berkeley, sped up by `timeLapse`.

## Credits

The photo on `chart.html` is by [ESO/S. Brunier](https://www.eso.org/public/images/eso0932a/) (CC BY 4.0, stars removed and colours changed). The licence needs that credit to stay visible on the page.

Star positions and figures come from [d3-celestial](https://github.com/ofrohn/d3-celestial) (BSD-3). Fonts are Pixelify Sans and Silkscreen (their Open Font License is written inside the font files). Site structure inspired by [aidenj.xyz](https://github.com/aidenxyj/aidenxyj.github.io), and lying in the grass looking up by [agniv.me](https://agniv.me/).
