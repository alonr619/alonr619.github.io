// Photos of sunsets, oldest first. The star list follows the river from its source, next to
// Orion, down to Achernar, so the sunsets flow along it in the order they happened. A new
// one goes at the end of the items: put the picture in photos/ and add a line. To take one
// away, delete its line and its picture, and the ones after it move up a star.
SECTIONS.push({
  constellation: "Eridanus",
  title: "chasing sunsets",
  // Stars right next to another one are left out, so that a finger can tell them apart.
  stars: [
    "Cursa", "Nu Eridani", "Beid", "Zaurak", "Ran", "Azha", "Tau 1 Eridani", "Tau 3 Eridani",
    "Tau 6 Eridani", "Theemin", "g Eridani", "y Eridani", "82 Eridani", "Acamar",
    "s Eridani", "Kappa Eridani", "Chi Eridani", "Achernar",
  ],
  items: [
    { photo: "san-luis-reservoir.jpg", caption: "San Luis Reservoir", date: "Aug 2024" },
    { photo: "eastlake-high-school.jpg", caption: "Eastlake High School", date: "Oct 2024" },
    { photo: "sammamish-library.jpg", caption: "Sammamish Library", date: "Jun 2025" },
    { photo: "alameda-beach.jpg", caption: "Alameda Beach", date: "Nov 2025" },
    { photo: "fremont.jpg", caption: "Fremont", date: "Nov 2025" },
    { photo: "palisades-tahoe.jpg", caption: "Palisades Tahoe", date: "Feb 2026" },
    { photo: "cabo.jpg", caption: "Cabo", date: "May 2026" },
    { photo: "mission-dolores-park.jpg", caption: "Mission Dolores Park", date: "Jun 2026" },
    { photo: "potrero-hill.jpg", caption: "Potrero Hill", date: "Sep 2026" },
    { photo: "gateway-berkeley.jpg", caption: "Gateway Berkeley", date: "Oct 2026" },
    { photo: "gull-rock.jpg", caption: "Gull Rock", date: "Nov 2026" },
  ],
});
