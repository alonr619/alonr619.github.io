// What a link to "#stargaze" does, on a star or in the text on the Moon: it takes you on a
// flight through the universe (js/flight/) that ends on the grass, with the crickets singing,
// wherever you were and even if you had turned them off. Without 3D graphics, or for visitors
// who asked their system for less motion, you are on the grass right away.
(function () {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");

  // What it says on the grass when there was no flight, or only half of one.
  const SORRY = {
    none: "the flight needs 3D graphics, and your browser has them switched off right now. " +
      "quitting and reopening it usually helps.",
    lost: "your browser dropped its 3D graphics, so the flight ended early. try again, " +
      "or quit and reopen the browser.",
    slow: "3D is too slow in this browser right now for the flight. quitting and reopening it " +
      "may help.",
  };
  SORRY.broken = SORRY.lost;
  const SECONDS = 12; // how long it stays

  const sorry = document.createElement("p");
  sorry.id = "sorry";
  sorry.setAttribute("role", "status");
  document.body.append(sorry);
  let quiet;
  function say(why) {
    clearTimeout(quiet);
    sorry.textContent = SORRY[why] || "";
    if (why) quiet = setTimeout(say, SECONDS * 1000);
  }
  Sky.on("enter", () => say());

  const skip = document.createElement("button");
  skip.id = "skip";
  skip.type = "button";
  skip.textContent = "skip >";
  skip.hidden = true;
  skip.addEventListener("click", () => Sky.flight?.skip());
  document.body.append(skip);

  async function stargaze() {
    const before = { ...Sky.view }; // the flight begins with what you were looking at
    Sky.startCrickets?.(); // js/sound.js. There are none where a browser has no sound
    if (!reduced.matches) await fetchFlight();
    say();
    if (Sky.flight?.gl && !reduced.matches) {
      Sky.flight.before = before;
      Sky.flight.play({
        then(why) {
          skip.hidden = true;
          say(why);
        },
      });
      skip.hidden = false;
    } else if (!reduced.matches) {
      forgetFlight(); // so that the next click asks for 3D graphics again
      say("none");
    }
    Sky.leave(); // what is open
    Sky.show("field");
    Sky.recentre();
  }

  // Fetch the flight while someone looks around where it leaves from.
  Sky.on("enter", (section) => {
    const leaves = section.spots?.some(({ item }) => item && item.link === "#stargaze");
    if (!leaves || reduced.matches) return;
    fetchFlight();
    // The work it needs beforehand waits until the camera has arrived.
    setTimeout(async () => {
      await fetchFlight();
      // If it fails, F.play() finds out and says so.
      if (Sky.flight?.gl) Sky.flight.getReady().catch(() => {});
    }, 1500);
  });

  // While flying, Escape skips the rest and other keys do nothing.
  addEventListener("keydown", (e) => {
    if (!Sky.film) return;
    e.stopImmediatePropagation();
    if (e.key === "Escape") Sky.flight?.skip();
  }, true);

  // On a phone the first tap on a star only shows its label, and js/labels.js stops it.
  document.addEventListener("click", (e) => {
    if (!e.target.closest('a[href="#stargaze"]')) return;
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    stargaze();
  });
})();
