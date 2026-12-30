// Photos of sunsets, oldest first. The star list follows the river from its source, next to
// Orion, down to Achernar, so the sunsets flow along it in the order they happened. A new
// one goes at the end of the items: put the picture in photos/ and add a line. To take one
// away, delete its line and its picture, and the ones after it move up a star.
SECTIONS.push({
  constellation: "Eridanus",
  title: "chasing sunsets",
  description: "",
  // Stars right next to another one are left out, so that a finger can tell them apart.
  stars: [
    "Cursa", "Nu Eridani", "Beid", "Zaurak", "Ran", "Azha", "Tau 1 Eridani",
    "Tau 3 Eridani", "Tau 6 Eridani", "Theemin", "g Eridani", "y Eridani", "82 Eridani",
    "Acamar", "Iota Eridani", "Kappa Eridani", "Phi Eridani", "Chi Eridani", "Achernar",
  ],
  items: [
    { photo: "san-luis-reservoir.jpg", caption: "Aug 2024, San Luis Reservoir" },
    { photo: "eastlake-high-school.jpg", caption: "Oct 2024, Eastlake High School" },
    { photo: "sammamish-library.jpg", caption: "Jun 2025, Sammamish Library" },
    { photo: "alameda-beach.jpg", caption: "Nov 2025, Alameda Beach" },
    { photo: "fremont.jpg", caption: "Nov 2025, Fremont" },
    { photo: "palisades-tahoe.jpg", caption: "Feb 2026, Palisades Tahoe" },
    { photo: "cabo.jpg", caption: "May 2026, Cabo" },
    { photo: "mission-dolores-park.jpg", caption: "Jun 2026, Mission Dolores Park" },
    { photo: "potrero-hill.jpg", caption: "Sep 2026, Potrero Hill" },
    { photo: "gateway-berkeley.jpg", caption: "Oct 2026, Gateway Berkeley" },
    { photo: "gull-rock.jpg", caption: "Nov 2026, Gull Rock" },
  ],
});
