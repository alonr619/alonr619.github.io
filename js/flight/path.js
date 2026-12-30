// Where the camera of the flight is while it zooms out from the solar system to the whole
// universe, and all the way back in. How far out it is says everything: the same distance
// always gives the same place and the same view, so the way back is the way out in reverse.
//
//   F.path(far, homing) -> {
//     far       how far out, in light years
//     zoom      log10 of that. -4.8 is one AU, 0 a light year, 5 the size of the Milky Way
//     at        where the camera is, in light years from the Sun, along the axes of the stars
//     homing    true on the way back, which ends at the Earth instead of coming from Neptune
//   }
//   It also points the camera there (Sky.view).
(function () {
  const F = Sky.flight;
  const { RAD } = Sky;

  const AU = (F.AU = 1 / 63241.077); // in light years
  F.EARTH = 4.2588e-5 * AU; // its radius
  F.NEPTUNE = 1.6554e-4 * AU;

  // Ecliptic (the plane the planets go round in) and galactic coordinates, in degrees.
  const north = Sky.eclipticNorth;
  F.ecliptic = (lon, lat) => {
    const x = [1, 0, 0];
    const y = Sky.cross(north, x);
    const [a, b, c] = [
      Math.cos(lat * RAD) * Math.cos(lon * RAD),
      Math.cos(lat * RAD) * Math.sin(lon * RAD),
      Math.sin(lat * RAD),
    ];
    return x.map((_, i) => x[i] * a + y[i] * b + north[i] * c);
  };
  const POLE = Sky.vec(192.86, 27.13);
  const CENTRE = Sky.unit(Sky.vec(266.4, -28.94));
  F.galactic = (lon, lat) => {
    const y = Sky.cross(POLE, CENTRE);
    const [a, b, c] = [
      Math.cos(lat * RAD) * Math.cos(lon * RAD),
      Math.cos(lat * RAD) * Math.sin(lon * RAD),
      Math.sin(lat * RAD),
    ];
    return CENTRE.map((_, i) => CENTRE[i] * a + y[i] * b + POLE[i] * c);
  };

  // ---- things worth tuning -----------------------------------------------
  // The way out, as seen from the Sun: away from Sagittarius and the middle of the Milky Way,
  // and then up over its disc.
  F.WAY_OUT = F.ecliptic(105, 22);
  F.OVER = F.galactic(235, 58);
  // Then, once it is small, around to its side and out past Andromeda and Triangulum.
  const BEYOND = F.galactic(112, -17);
  F.AIM = F.galactic(0, -13).map((n) => n * 27000);
  F.MIDDLE = F.galactic(0, 0).map((n) => n * 26700); // of the Milky Way
  // Neptune is on that side of the Sun, and so is the Earth, which we then see from the side
  // where it is night.
  F.NEPTUNE_AT = F.ecliptic(97, 0).map((n) => n * 30.07 * AU);
  F.EARTH_AT = F.ecliptic(74, 0).map((n) => n * AU);
  F.toSun = Sky.unit(F.NEPTUNE_AT.map((n) => -n)); // as seen from Neptune

  const soft = (t) => t * t * (3 - 2 * t);
  const part = (x, a, b) => soft(Sky.clamp((x - a) / (b - a), 0, 1)); // 0 before a, 1 after b
  F.part = part;

  // As wide as the view gets on this screen: a galaxy fits, also on a phone.
  F.lens = () => Math.min(Sky.view.h * 0.87, Sky.view.w);

  F.path = (far, homing) => {
    const { view } = Sky;
    const zoom = Math.log10(far);
    const over = part(zoom, 0.8, 4.7);
    const beyond = part(zoom, 5.05, 6.4);
    const out = Sky.unit(
      F.WAY_OUT.map((n, i) => Sky.lerp(Sky.lerp(n, F.OVER[i], over), BEYOND[i], beyond))
    );

    // It sets off from Neptune or ends at the Earth, and has the Sun in the middle in between.
    const from = homing ? F.EARTH_AT : F.NEPTUNE_AT;
    const size = Math.hypot(...from);
    const stay = 1 / (1 + (far / (size * 1.5)) ** 2);
    const at = out.map((n, i) => from[i] * stay + n * far);

    // Look back the way we came, then level along the disc of the Milky Way to its middle, and
    // from above a little lower than that, so that all of it is in the picture.
    const turn = part(zoom, 0.9, 2.7);
    const down = part(zoom, 3, 4.1);
    const middle = Sky.unit(out.map((n, i) => Sky.lerp(F.MIDDLE[i], F.AIM[i], down) - n * far));
    const ahead = Sky.unit(out.map((n, i) => Sky.lerp(-n, middle[i], turn)));
    const up = Sky.unit(north.map((n, i) => Sky.lerp(n, POLE[i], part(zoom, -0.5, 2.9))));
    view.R = Sky.lookAt(ahead, up, 0);
    view.scale = F.lens();
    view.cx = view.w / 2;
    view.cy = view.h / 2;
    return { far, zoom, at, homing: !!homing };
  };
})();
