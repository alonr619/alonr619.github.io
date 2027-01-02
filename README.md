# alonr619.github.io

A pixel art night sky. Every constellation is real, and some of them are parts of me.

There are two versions of the sky, showing the same sections on the same page. The button in the top right corner switches between them:

- `field`: lying in the grass, looking up
- `chart`: the whole sky in one circle

It is plain HTML, CSS and JavaScript, with no build step and nothing to install. Open `index.html` in a browser to see it, and push to publish.

## Changing what it says

Almost everything you would normally edit is in `content/`.

| File | What it holds |
| --- | --- |
| `content/site.js` | name, quote, links, the list of sections, the two versions of the sky, pixel size, the moment every visit starts at, how fast the sky turns, which half of it to look at, how often shooting stars, birds and satellites appear |
| `content/<constellation>.js` | one section each |
| `content/moon.js` | the text on the Moon, when you click on it |
| `content/icons.js` | pixel icons for stars and links, drawn as text |
| `photos/` | the photos of the sunsets in `content/eridanus.js` |
| `covers/` | the covers of the books, movies, tv shows and other media |
| `data/star-names.js` | proper names of stars, if you ever want to correct one |

A section looks like this:

```js
SECTIONS.push({
  constellation: "Cetus",
  title: "hobbies",
  description: "optional, shown under the title",
  tilt: 0, // optional, in degrees. leave it out and the best fit is picked
  stars: ["Diphda", "Iota Ceti", "Eta Ceti", "Theta Ceti"],
  items: [
    { above: "gym", icon: "weight" },
    { above: "poker", icon: "holdem" },
  ],
});
```

The first item goes on the first star, the second on the second, and so on. The star list is longer than the item list on purpose: **to add something, add an item and leave the stars alone.** Spare stars still show up if the lines join them, with only their name, and in silver instead of gold. `null` in the item list skips a star.

The list in the bottom left corner makes itself from the items: their `above`, or the `caption` of a photo. Long ones are cut short there. Where it would take too much room from the stars, as on most phones, it waits behind a button.

Star names are proper names (`"Rigel"`) or catalogue names (`"Beta Pavonis"`). If the list runs out, or you leave `stars` out completely, stars are picked for you.

Each item needs `above`, or a `photo`. The rest is optional:

| Option | What it does |
| --- | --- |
| `above` | text over the star |
| `tag` | small gold word over that, such as `"future"` |
| `icon` | an icon from `content/icons.js`, under the star |
| `photo` | a picture from `photos/`. Pointing at the star shows it in big pixels, and clicking opens it |
| `cover` | a picture from `covers/`, shown in big pixels while you point at the star. Clicking still follows the `link` |
| `caption` | one line in italics under the photo |
| `date` | when the photo was taken. It slides out next to the caption when the photo opens |
| `below` | text under the star |
| `note` | small grey text under that |
| `link` | where clicking the star goes. `"#stargaze"` goes back to the grass and turns the crickets on |
| `noteLink` | where clicking the note goes |
| `color` | tints the star and the `below` text on hover |

Write `:frown:` (or any icon name between colons) to put an icon inside a line of text, and `\n` to start a new line there. Otherwise lines break by themselves.

### Adding a sunset

Put the picture in `photos/`, then add a line at the end of the items in `content/eridanus.js`:

```js
{ photo: "alameda-beach.jpg", caption: "Alameda Beach", date: "Nov 2025" },
```

That is all. The small pixel version is made from the photo by itself. The sunsets run down the river, oldest first, so a new one goes on the next star downstream. To take one away, delete its line and its picture, and the ones after it move up a star.

Photos load fastest when they are about 1600 pixels wide and a few hundred KB. Phones hide the place a photo was taken inside the file, where everyone can read it. `node tools/check.js` tells you if one still has it, and saving a smaller copy usually removes it.

### Adding a cover

Put a picture of it in `covers/` and name it in the item, such as `cover: "arrival.png"`. Any size and shape will do. For crisper pixels, let `tools/pixel-covers.py` make it: the top of the file says how.

### The text on the Moon

A section can also be on a planet. `content/moon.js` puts a short text on the Moon:

```js
SECTIONS.push({
  planet: "Moon",
  title: "about me",
  text: `
# a big heading

* an item in a list
* another one, with [a link](https://example.com)[1]

A paragraph. Leave an empty line between paragraphs.

[1] a footnote, belonging to the [1] above
`,
});
```

That is all it understands, plus `## ` for a smaller heading. Paragraphs next to a list line up with its bullets. The Moon is made big enough for whatever you write, and text that is too long for the screen scrolls. Do not use backticks or `${` in the text. `title` is what the list of sections says.

`planet` can be any of the planets in `js/planets.js`, though only the Moon has a detailed close-up.

### Checking your work

After editing, you can check your work (this needs Node.js):

```bash
node tools/check.js
```

It lists the star each item landed on, then any problems: star names that do not exist, items on stars that no line joins, options or icons that are misspelled, photos and covers that are missing or not used, footnotes that do not exist, and links that are not written as a web or email address. It does not open the links. Problems with stars and missing icons also show up in the browser console.

### Changing the links

The links under your name are in `content/site.js`:

```js
{ text: "github", icon: "github", link: "https://github.com/alonr619" },
```

`icon` is any icon from `content/icons.js`, shown in one colour. `text` is its name: it shows up when you point at the icon, and screen readers say it. Leave `icon` out to show the text instead.

### Moving a section to another constellation

Change `constellation` to any of the 88 and delete its `stars` list. The items are placed for you, in the order they are written, along the figure. If there are more items than stars in the figure, the rest go on the constellation's other bright stars.

### Adding a section

Make a new file in `content/` and add its name to `sections` in `content/site.js`. That list also sets the order they are shown in.

### Choosing which sky comes first

Visitors start in the first version listed under `scenes` in `content/site.js`. Swap the two to start in the circle.

## How it works

| File | What it does |
| --- | --- |
| `js/core.js` | camera, layers and helpers. Start here, the top of the file explains the rest |
| `js/catalog.js` | matches your items to real stars |
| `js/load.js` | loads everything, in order |
| `js/background.js` | the dark blue behind the stars, with the Milky Way |
| `js/rim.js` | the ring around the circle in the `chart` version |
| `js/shooting-stars.js` | shooting stars |
| `js/satellites.js` | the satellites that cross the sky every once in a while |
| `js/planets.js` | the Moon and planets, where they really are |
| `js/moon.js` | paints the Moon, small and up close |
| `js/words.js` | the text on the Moon, and how big the Moon has to be to fit it |
| `js/orbit.js` | turning the open Moon or constellation, by dragging or with the arrow keys |
| `js/astronauts.js` | the astronauts hopping about on the Moon |
| `js/meadow.js` | the grass and flowers around the edge of the `field` version |
| `js/bird.js` | the small bird that sometimes flits across the `field` version |
| `js/figures.js` | stars and constellation lines |
| `js/drawings.js` | the faint drawing of what a constellation stands for, behind its stars. How strongly it shows is at the top |
| `js/faint-stars.js` | how many stars show at each zoom, and the ones too faint to see without zooming in |
| `js/labels.js` | text around a star, and its links |
| `js/directory.js` | the list of what is in the open constellation. How big it may get is at the top |
| `js/pictures.js` | the photos and covers beside stars, in big pixels |
| `js/photos.js` | the pop-up that shows a photo |
| `js/hud.js` | name, links, section list, headings, and the buttons in the top right corner |
| `js/speed-slider.js` | the slider for how fast the sky turns |
| `js/sound.js` | turns the crickets on and off, with their button and the volume slider |
| `js/crickets.js` | how the crickets sing |
| `js/stargaze.js` | what clicking "looking at the stars" does: the flight below, or straight to the grass |
| `js/start-view.js` | where the `field` version looks, so that everything that opens is in view |
| `js/main.js` | time, zooming, switching versions, mouse and touch |
| `tools/build-bay.py` | rebuilds `data/bay.js`, the land and the lights around Berkeley |
| `tools/build-campus.py` | rebuilds `data/campus.js`, the buildings, lawns, lamps and trees of the Berkeley campus |
| `tools/build-planet-maps.py` | rebuilds `data/planet-maps.js`, what the planets look like up close |
| `tools/build-closer-maps.py` | rebuilds `data/closer-maps.js`, the USA, California and the Bay at night, for the way down |
| `tools/build-data.js` | rebuilds `data/stars.js`, `data/faint-stars.js` and `data/constellations.js` |
| `tools/build-drawings.py` | rebuilds `data/drawings.js`, the drawings of the constellations |
| `tools/build-distances.py` | rebuilds `data/distances.js`, how far away the stars are |
| `tools/build-moon.py` | rebuilds `data/moon.js` from NASA's map of the Moon |
| `tools/build-font.py` | redraws the letters of the pixel fonts that are easy to mix up. Change their drawings at the top |
| `tools/pixel-covers.py` | turns a cover into pixel art for `covers/` |

Both versions are centred on the south celestial pole, because most of the constellations used here are southern. The sky turns around it the right way, sped up by `timeLapse`. Every visit starts at the same moment, `startAt` in `content/site.js`, with the Moon and planets where they really are then.

### The flight

Clicking "looking at the stars" takes you from the Berkeley hills past the planets, out of the Milky Way, to the edge of the universe and back. It is only downloaded once someone opens the section it starts from. Escape or the skip button ends it, and visitors who asked their device for less motion, or have no 3D graphics, land on the grass right away. Browsers sometimes switch 3D graphics off, or take them away in the middle. The flight then ends early, the grass says why, and the next click starts afresh.

| File in `js/flight/` | What it does |
| --- | --- |
| `flight.js` | the scenes in order, and how fast you go. Start here |
| `path.js` | where the camera is, once you are past the planets |
| `gl.js` | drawing in 3D, in pixels as big as the rest of the site's |
| `hills.js`, `telescope.js` | the hills above Berkeley, and taking off and landing there |
| `campus.js` | the campus below them, with the stadium |
| `globes.js`, `planets.js` | the planets, and the way past them |
| `stars.js`, `milky-way.js` | the solar system, stars and constellations from outside, and the Milky Way |
| `galaxies.js`, `universe.js` | the other galaxies, and everything there is |
| `earth.js` | the Earth, as you come back to it |

To look at one part while changing it, open the section, and then type this in the browser's console. Leave out `hold` to let it play on from there:

```js
Sky.flight.play({ scene: "planets", at: 6, hold: true }); // the scenes: telescope, planets, away, back, landing
```

## Motes, the game on the side

`motes/` is a page of its own, at [/motes/](https://alonr619.github.io/motes/). It shares the fonts with the main site and nothing else, and nothing on the main site leads there. It is an attic with a sunbeam full of dust, and in the dust float eleven glass marbles with a little world in each. In every world a light is lost behind a puzzle in three to five rounds. Solving it brings the light home to a lamp in the attic. When all of them are home, a grand challenge waits in the telescope, and after that the ending. The pale blue dot in the beam leads to the main site. The visitor's browser remembers which lights are home and which rounds are solved.

| File in `motes/` | What it does |
| --- | --- |
| `js/list.js` | the worlds, in order, with their titles, colours and how hard they are |
| `js/main.js` | the marbles, falling in and coming back, the lights that follow you, the lamps and hints of the puzzles, and the buttons. How big, how fast and how long are at the top |
| `js/beam.js` | the attic, its light, the lamps and the cat |
| `js/keepsakes.js` | the things that turn up in the attic, one for each world |
| `js/ending.js` | what the telescope shows |
| `js/sounds.js` | all the sounds, made live in the browser and off until somebody turns them on |
| `js/tools.js` | the helpers every world uses: noise, colours, dithering, shaders |
| `worlds/<id>.js` | one world and its puzzle each, only downloaded when somebody looks into its marble. `night.js` is the grand challenge |
| `js/marbles.js` | how the worlds look inside their marbles from far away. `node tools/build-marbles.js` makes it again (needs Playwright) |

A new world needs a file in `worlds/` that calls `MOTES.add`, a line in `js/list.js`, a line in `tools/build-marbles.js` and a keepsake. The top of `js/tools.js` explains what a world gets and gives back. While trying things out, open the page with a world's id at the end, such as `motes/index.html#koi`, and type `localStorage.clear()` in the browser's console to lose all the lights again.

## Credits

The map of the Moon is from NASA's Scientific Visualization Studio's [CGI Moon Kit](https://svs.gsfc.nasa.gov/4720), made from Lunar Reconnaissance Orbiter data (NASA/GSFC/Arizona State University, public domain, cut down and recoloured).

The planets up close in the flight are maps from the [USGS Astrogeology Science Center](https://astrogeology.usgs.gov) and NASA, except for Saturn, which is by Björn Jónsson. The Earth is NASA's Blue Marble and Black Marble with clouds from NOAA. The hills around Berkeley are from the U.S. Geological Survey and [Natural Earth](https://www.naturalearthdata.com), and the campus is from © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, the [Overture Maps Foundation](https://overturemaps.org) and Microsoft, so `data/campus.js` is under the [Open Database License](https://opendatacommons.org/licenses/odbl/). The lights of California and the Bay from above are from NOAA's VIIRS satellites, by way of the World Bank's [Light Every Night](https://registry.opendata.aws/wb-light-every-night/), and the coasts and mountains there from [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/). `tools/build-planet-maps.py`, `tools/build-closer-maps.py`, `tools/build-bay.py` and `tools/build-campus.py` have the details. How far away the stars are comes from the Hipparcos catalogue, by way of Stellarium.

The drawings of the constellations are by Johan Meuris, made for [Stellarium](https://stellarium.org), under the [Free Art License](https://artlibre.org/licence/lal/en/). `data/drawings.js` has smaller copies of them, under the same license.

The covers in `covers/` are tiny pixel versions of the real ones and of posters and photos from the same shows, without their words, and belong to their publishers and studios. Where a cover was nothing but words, there is a scene instead: `dont-look-up` is from its trailer, and `sapiens` was drawn for this site. `gravity` is drawn after the ship in [xkcd 2712](https://xkcd.com/2712/) by Randall Munroe ([CC BY-NC 2.5](https://creativecommons.org/licenses/by-nc/2.5/)).

Star positions come from [d3-celestial](https://github.com/ofrohn/d3-celestial) (BSD-3). Every chart draws the lines between the stars a little differently. Here each constellation has the most connected version of the [charts](https://www.iau.org/public/themes/constellations/) of the International Astronomical Union and Sky & Telescope, of [Stellarium](https://stellarium.org), and of H. A. Rey, all taken from Stellarium (CC BY-SA 4.0), except for Sagittarius, which is drawn by hand in `tools/build-data.js`. Fonts are Pixelify Sans and Silkscreen (their Open Font License is written inside the font files). Some letters are redrawn here, by `tools/build-font.py`. Site structure inspired by [aidenj.xyz](https://github.com/aidenxyj/aidenxyj.github.io), and lying in the grass looking up by [agniv.me](https://agniv.me/).
