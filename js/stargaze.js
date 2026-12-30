// What a link to "#stargaze" does, on a star or in the text on the Moon: it puts you back in
// the grass where the site opens, with the crickets singing, wherever you were and even if
// you had turned them off.
(function () {
  function stargaze() {
    Sky.leave(); // what is open
    Sky.show("field");
    Sky.recentre();
    Sky.startCrickets?.(); // js/sound.js. There are none where a browser has no sound
  }

  // On a phone the first tap on a star only shows its label, and js/labels.js stops it.
  document.addEventListener("click", (e) => {
    if (!e.target.closest('a[href="#stargaze"]')) return;
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    stargaze();
  });
})();
