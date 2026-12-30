// The music, and how loud everything is. The browser plays it with the instruments in
// js/music.js, so there are no recordings: change a note here and you hear it.
//
//   order    which parts to play, one after the other. After the last one it starts again.
//
// and in every part:
//   chords   one name per bar, from the list at the bottom. The same one twice in a row
//            is held for two bars.
//   melody   the same number of bars, with a | in between. Everything in a bar lasts
//            equally long. Notes are written like F#5 (4 is the octave from middle C),
//            - holds the note before it for longer, and . is silence.
//   flute    true for a soft flute that plays the melody along
//   harp     plucked notes, the same in every bar: 1 to 4 are the notes of the chord above
//            the bass, 5 to 8 the same ones an octave higher, and . is silence
//   stars    true for faint high notes now and then, different every time
//
// A note that is right next to one in the chord (like D5 while the chord has a C#4) sounds
// sour when it is held for long.
window.MUSIC = {
  autoplay: true, // starts at the first click anywhere. false = only with the button
  // 0 = none, 1 = normal
  volume: { all: 0.8, chords: 1, melody: 1, flute: 1, harp: 1, stars: 1, crickets: 1 },

  beatsPerMinute: 58,
  beatsPerBar: 4,
  order: ["dusk", "verse", "answer", "drift", "bridge", "home", "night"],

  parts: {
    // Nothing but the first few stars.
    dusk: {
      stars: true,
      chords: "G G Asus Asus",
      melody: `
        . . . . | . . D6 - | - - A5 - | - - - - . . A4 D5`,
    },
    // The tune: two short notes up and a long one, looking a little higher every time.
    verse: {
      chords: "D9 D9 G G Bm A G Asus",
      melody: `
        E5 - - - - - F#5 - | D5 - - - - - A4 D5 | F#5 - - - - - E5 - | B4 - - - - - A4 D5 |
        A5 - - - - - F#5 - | E5 - - - - - C#5 - | B4 - - - D5 - - -  | E5 - - - - - A4 D5`,
    },
    // The tune again, but it finds its way home.
    answer: {
      harp: "1 2 4 . 3 . 2 .",
      chords: "D9 D/F# G G Em A D D",
      melody: `
        E5 - - - - - F#5 - | D5 - - - - - A4 D5  | F#5 - - - E5 - F#5 - | B5 - - - - - A5 - |
        G5 - - - F#5 - E5 - | C#5 - - - - - E5 - | D5 - - - - - - -     | . . . . . . . .`,
    },
    // Slower and further away.
    drift: {
      stars: true,
      chords: "G G D/F# D/F# Em Em Asus Asus",
      melody: `
        . . . . | . . D5 F#5 | A5 - - - | - - - - |
        . . . . | . . D5 E5  | B5 - - A5 | E5 - - - . . B4 E5`,
    },
    // Up, step by step, until the sky opens at the C chord.
    bridge: {
      flute: true,
      harp: "1 2 3 4 6 4 3 2",
      chords: "Em F#m G G Em F#m Bm Bm C C G G Em Em Asus A",
      melody: `
        G5 - - - - - A5 - | F#5 - - - - - C#5 E5 | A5 - - - - - B5 -  | F#5 - - - - - B4 E5 |
        G5 - - - - - A5 - | F#5 - - - - - A5 -   | B5 - - - - - A5 -  | D5 - - - - - F#5 B5 |
        D6 - - - - - B5 - | G5 - - - - - E5 -    | F#5 - - - - - E5 - | B4 - - - - - D5 -   |
        G5 - - - F#5 - E5 - | B4 - - - - - D5 -  | E5 - - - - - - -   | . . . . . . A4 C#5`,
    },
    home: {
      flute: true,
      harp: "1 2 4 . 3 . 2 .",
      chords: "D9 D/F# G G Bm A G Asus",
      melody: `
        E5 - - - - - F#5 - | D5 - - - - - A4 D5 | F#5 - - - - - E5 - | B4 - - - - - A4 D5 |
        A5 - - - - - F#5 - | E5 - - - - - C#5 - | B4 - - - D5 - - -  | E5 - - - - - - -`,
    },
    // Settling down, so that dusk can fall again.
    night: {
      stars: true,
      chords: "Bm Bm G G Em Asus D D",
      melody: `
        D5 - - - | - - - - . . A4 D5 | F#5 - - - - - E5 - | B4 - - - |
        . . B4 D5 | E5 - - - | D5 - - - | . . . .`,
    },
  },

  // The first note is the bass. Neighbours in the order above share most of their notes,
  // and the others move by a step or two, which is what makes it so calm.
  chords: {
    D: "D2 A3 D4 F#4 A4",
    D9: "D2 A3 E4 F#4 A4",
    "D/F#": "F#2 A3 D4 E4 A4",
    Em: "E2 B3 D4 G4 A4",
    "F#m": "F#2 A3 C#4 E4 A4",
    G: "G2 B3 D4 F#4 A4",
    Asus: "A2 B3 D4 E4 A4",
    A: "A2 A3 C#4 E4 A4",
    Bm: "B2 A3 D4 F#4 A4",
    C: "C3 G3 D4 E4 B4",
  },
};
