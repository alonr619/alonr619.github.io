// The ending: one long pull back, from the lit skylight of the attic out to the picture that
// Voyager 1 took of the Earth, and on, until that sunbeam turns out to be the one in the attic.
//
// `z` says how far we are: with every step of 1 we are twice as far away. Everything else
// follows from it. Three things draw the way out:
//   the ground   maps of the land around the house, each twice as wide as the one before. Near
//                the ground they are drawn with their hills, row by row from front to back.
//                From higher up they lie on a globe.
//   the house    walls and roofs as flat shapes in space, and trees as pictures in many sizes.
//   space        balls and rings, worked out for every pixel at the size they have right now.
// Every pixel is first a number: which row of colours, and how light. The colours are mixed
// from that at the very end, so nothing that moves carries its own pattern of dots along.
(function () {
  const { TAU, clamp, lerp, smooth, random, hex, mix, pack, BAYER } = MOTES.tools;

  // ---- things worth tuning -----------------------------------------------
  const RATE = 0.95; // how many times a second the distance doubles
  const START = [0.4, 3.2]; // seconds: it begins to move, and is at full speed
  const REST = [42.5, 45.5]; // it slows down, and the pale blue dot is alone
  const TURN = 51.5; // the light gets warmer, the dust comes
  const END = 60.5; // and this is the attic
  const LINES = [
    [46.6, 50.9, "that's here. that's home. that's us."],
    [52.6, 58.6, "...a mote of dust suspended in a sunbeam"],
  ];
  const ZOOM = 7; // how close to the dot in the attic we are while it rests
  const NEAR = 2.7; // metres from the skylight at first
  const SHRINK = 0.33; // the world is this much smaller than the real one, or we would never get away
  const EARTH = 6371e3 * SHRINK;
  const GLOBE = [12.8, 13.4]; // here the hills are too small to see, and the globe takes over
// With less motion there are only still pictures, taken at these seconds, each shown for a while.
  const STILLS = [0.5, 6.4, 13.4, 20.8, 25.6, 34, 37, 40.8, 48];
  const [STILL, DISSOLVE] = [4.6, 1.8]; // how long, and how long one takes to become the next
  const STILL_LINES = [[37, 42, LINES[0][2]], [44, 50.5, LINES[1][2]]];
  const STILL_TURN = 43.5; // the last one stays longer, and becomes the attic here

  // Where the camera is: [z, how steeply it looks down, compass direction, how low the middle is]
  const VIEW = [
    [0, 47, 264, 0.5], [2, 31, 273, 0.56], [3.8, 15, 279, 0.63], [6.2, 13.5, 280, 0.64], [8.5, 17, 279, 0.62],
    [11, 23, 286, 0.6], [13.5, 30, 304, 0.57], [16, 38, 324, 0.54], [18, 48, 336, 0.52], [20, 62, 342, 0.5], [22, 72, 345, 0.5], [60, 72, 345, 0.5],
  ];
  // Where the Sun is, as seen from the house: [z, how high, compass direction]
  const SUN = [[0, -60, 60], [14, -34, 76], [16.5, -26, 82], [18.5, -16, 87], [20.4, -4, 90], [22, 8, 92], [24, 18, 92], [27, 22, 92]];

  // ---- colours -----------------------------------------------------------
  const RAMPS = {
    sky: ["#05060f", "#080c1c", "#0d1730", "#14294a", "#1d4570", "#3474a4", "#6db0cf", "#c4e6e4"],
    sea: ["#060a1a", "#0a1129", "#0f1b3b", "#16294f", "#1d3d69", "#275a86", "#3b7fa3", "#7fb6c0"],
    green: ["#080c1b", "#0e162a", "#152337", "#1d3340", "#2c4a45", "#45653f", "#6d8445", "#a5a963"],
    dry: ["#0a0c1c", "#14162c", "#23223b", "#3a3146", "#5d484a", "#8a694f", "#b9935f", "#e0c283"],
    snow: ["#0a0e20", "#151d36", "#26334f", "#40536f", "#66809a", "#94aebe", "#c6d9dc", "#f4f7ee"],
    glow: ["#1a1430", "#3a2140", "#6c3544", "#a8543f", "#dc8646", "#f3b75f", "#fbdf95", "#fff8dc"],
    roof: ["#0a0f22", "#121a35", "#1b2747", "#27385a", "#374d6e", "#4f6a86", "#7490a3", "#a9c0c4"],
    leaf: ["#070d1a", "#0b1626", "#112432", "#19363d", "#274d48", "#416a55", "#6d8f69", "#a9bd88"],
    moon: ["#05060f", "#12131f", "#25263a", "#3e4055", "#5d6073", "#85889a", "#b2b4bd", "#e6e5e0"],
    rock: ["#07060f", "#1c1020", "#3d1c2a", "#682f30", "#984a38", "#c26f46", "#e09b64", "#f4cd9a"],
    jupiter: ["#07070f", "#1d1622", "#3d2a33", "#664440", "#976a50", "#c1966b", "#e2c79a", "#f8edd0"],
    saturn: ["#07070f", "#1a1620", "#342a30", "#584739", "#867049", "#b69b62", "#dfc88b", "#fbf0c8"],
    metal: ["#08080f", "#171a26", "#2c3140", "#4d5362", "#7c7f86", "#aea89a", "#d9c795", "#fff3cc"],
    scatter: ["#08080d", "#101017", "#191820", "#232029", "#2f2930", "#3d3436", "#4d413d", "#5f5046", "#73624f"],
    wall: ["#0d1022", "#191b34", "#292a48", "#3e3c5a", "#5b5470", "#837688", "#b1a2a2", "#dccfbe"],
    lawn: ["#12272f", "#1f3b3c", "#3d5342", "#6f7245", "#a8904f", "#d8b566", "#f3d98e"],
    brass: ["#160f1d", "#341a28", "#5e2530", "#8e3535", "#b9643f", "#d99b52", "#f6d58a"],
    town: ["#0b0f21", "#141429", "#211a33", "#33233a", "#4d2f3d", "#70423f", "#9a6242"],
    blue: ["#1c3a6e", "#4f86cf", "#a9d0ff", "#e6f4ff"],
  };
  const WARM = ["#120f1a", "#241a26", "#3d2a2f", "#5a3f36", "#7d5a3f", "#a37a4c", "#c79c5f", "#e3bf7c", "#f7dfa4"]; // what "scatter" turns into first

  // A pixel is `row of colours << 7 | how light, from 0 to 127`.
  const names = Object.keys(RAMPS);
  const K = Object.fromEntries(names.map((name, i) => [name, i << 7]));
  const v7 = (v) => (v <= 0 ? 0 : v >= 1 ? 127 : (v * 127) | 0);
  const step = (name, i) => K[name] + Math.round((i / (RAMPS[name].length - 1)) * 127); // exactly one colour of a row
  const inks = new Uint32Array((names.length << 7) * 64);
  function mixInks(name, colours) {
    const packed = colours.map((c) => pack(typeof c === "string" ? hex(c) : c));
    const last = packed.length - 1;
    for (let v = 0; v < 128; v++) {
      const at = (v / 127) * last;
      const low = Math.min(last, Math.floor(at + 1e-6));
      for (let b = 0; b < 64; b++) inks[((K[name] + v) << 6) | b] = packed[at - low > BAYER[b] ? low + 1 : low];
    }
  }

  // A curve through [z, value, value, …], soft at every point.
  const curve = (points) => (z, k = 1) => {
    let i = 1;
    while (i < points.length - 1 && points[i][0] < z) i++;
    const [a, b] = [points[i - 1], points[i]];
    const [before, after] = [points[Math.max(0, i - 2)], points[Math.min(points.length - 1, i + 1)]];
    const [span, t] = [b[0] - a[0], clamp((z - a[0]) / (b[0] - a[0]))];
    const lean = (p, q) => ((q[k] - p[k]) / (q[0] - p[0] || 1)) * span;
    const [m0, m1] = [i === 1 ? 0 : lean(before, b), i === points.length - 1 ? 0 : lean(a, after)];
    const [t2, t3] = [t * t, t * t * t];
    return (2 * t3 - 3 * t2 + 1) * a[k] + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * b[k] + (t3 - t2) * m1;
  };
  const view = curve(VIEW);
  const sunAt = curve(SUN);

  // ---- noise that repeats ------------------------------------------------
  const TILE = 256;
  function tile(seed, first, layers, fade = 0.55) {
    const out = new Float32Array(TILE * TILE);
    const r = random(seed);
    let much = 1;
    for (let k = 0, n = first; k < layers; k++, n *= 2, much *= fade) {
      const spots = Float32Array.from({ length: n * n }, () => r() * 2 - 1);
      const size = TILE / n;
      for (let y = 0; y < TILE; y++) {
        const [j, fy] = [(y / size) | 0, (y / size) % 1];
        const v = fy * fy * (3 - 2 * fy);
        for (let x = 0; x < TILE; x++) {
          const [i, fx] = [(x / size) | 0, (x / size) % 1];
          const u = fx * fx * (3 - 2 * fx);
          const [i1, j1] = [(i + 1) % n, (j + 1) % n];
          const a = spots[j * n + i] * (1 - u) + spots[j * n + i1] * u;
          const b = spots[j1 * n + i] * (1 - u) + spots[j1 * n + i1] * u;
          out[y * TILE + x] += (a + (b - a) * v) * much;
        }
      }
    }
    return out;
  }
  const at = (t, x, y) => { // between four spots of a tile
    const fx = Math.floor(x);
    const fy = Math.floor(y);
    const u = x - fx;
    const v = y - fy;
    const i = fx & 255;
    const j = (fy & 255) << 8;
    const i1 = (i + 1) & 255;
    const j1 = (j + 256) & 65535;
    return (t[j + i] * (1 - u) + t[j + i1] * u) * (1 - v) + (t[j1 + i] * (1 - u) + t[j1 + i1] * u) * v;
  };

  // ---- the shape of the land ---------------------------------------------
  // Coasts, lights and what grows where, made with the maps of the main site. All of it is
  // written down as seen from the house: which way, and how far, where every step is a bit
  // longer than the one before. So the Bay has as much detail as all of America.
  const [COAST, LIGHTS, LAND] = [
    "----YE--YE3XY44-Y03TXV3RXR3MX@3QXC3XX@40XF43XG48WY4@WK4KW>4LW=4SW74XW:53W35<W-5AVV5@VC5GVI5LVI5QVS60W061VZ6-W-5XW15UW85VW<6/W361W766W369VU68VM6>V=6>V86BV96HUR6LUR6OUW6QUV6VV27-VB6XVM6ZVQ6TW;6TW@6SWB6NWP6MWP6IWW6FWU6AX16=XS6:XY67Y76:YE67YE88XK8FWO8FWE8GW=8LW<8RW78VW790WP9>X:9>X79BX79EX;9FX:9VX4:-WN:4WF:?W=:BW=:HW4:NW3:UVW:XVQ;3VF;7VF;<VL;=VM;@VA;DV?;IVH;MVQ;ZVJ<1V5<3UP<:UD<;U2<LTN<PTM<TTQ<YTH<ZTB=2T?=@TM=KTP=RTN=WTU=ZTW>;U1>EU1>ITT>QTQ?-TZ?2U??/U<?7TW?@TQ?GU.?TTR?ZTD@/TE?ZTJ?ZTJ?XTD?VTD?MT>?ITA?:T;?4T<>YT9>WT3>ZT4>VT;>VT@>KT/>>ST>=S?>DS9>IS9>LSJ>VSO?0SX?2SR?6SR??SK?CSO?GSK?RSS?TST?XSM@-SM@7SJ@:SA@=S@@BSF@DSI@ISQ@ISU@MSZ@NT.@SSV@USY@ZSW@ZSUA/SPA0SKA4SEA5SEA9S@A:S>A=S7A=S6ACRFAKR@APR@AVR>AXR5AZR3B/R.B0R.B5QZB7QZB9R/B;R.BDQWBDQVB?QDB:Q=B5Q=B3Q?B2QOB-QOAXQ@AWQ2ARPXARPWAPQ0ALQHAMQWAKQZAIR4AIR@ACR@A=R>A;R;A;R9A9R9A6R7A6R4A2QC@WQ5@WQ/@UQ.@SPS@QP;@RP.@VOT@UOS@WOJ@ZOHA0ODA1OBA7O9A8O8A6O6A6O4A9O.A:NXA?NTA@NRABNRAHNNAHNLAKNQAOO.APO3ARO4ATO7ATO;AXO;AZNZAYN=AON-AOMQARMGARMBAUM;AUM9AWM1AWM.AYLLAULEAULDAXL8AWL7AYKRAZKKB1K6B1K/B4K.B6JVB7JUB:JXB;JVB=JPB=JKB:J5B9J4B7J;B3J;B1J9B1J0B5IVB6IRB<IQBAIIBCIGBBIEBFI;BFI3BCI/B?HTB=HHB=HFB;H6B:H5B8H?B7H=B2GSB2GPB0GFB/G>AWGVAUH.ARH9ATHNATHTARHXANIDAMIGAKIFAII3AFHOAFH?A>H0A=H-A:GSA9GPA6GCA8FUA8FJA@FHAFFDAIFEANFAAOF@AQFIAOFKAMFPAMFUANFUASFYATFCASF>AWF>AYF-B.EYB2F=B3F=B1F?B0FDB0FCB4FIB5FQB1FUB1FTAZG-AYG3B1GFB3GGB5GKB6GJB8GFB7GDB;G.B8G-B:G4B;G4B=G.B?FWB?FRB<FMB=FKB;FDB:F>B<F6B<F2B:EVB:ESB8E<B8E6B3E0B3E0B0E2B0E3B.E>AYEQAZEZAUE>AUE5AXE-AXDYAZDYB0DUB3E2B6E3B9DWB:DWB=DSB=DQB@DJBBDGBEDPBFDSBAE8BAE;BEEIBGF4BFF7BIF;BIF>BFFCBFFFBIFLBIFOBGG4BGG;BHG=BJGLBJGNBLGTBMGTBOGWBQGUBSG0BSG-BVFHBXFFBZF8C/F3C-EZC/EPBZE>C-E9BYE2BZDYBXDEBXDEBUD?BUD;BSD;BPDBBMDABKD6BID0BFD-B>D4B;D4B8D9B8D7B:DEB;DGB:DGB7DEB5DHB5DEB4DEB1DQB2DPB0DNB0DOAZDFB.DCAZDCAVDSATDUAVDUAYDWAYE-ATE0ATE0ANE5ANE7AJE/AHDQAHDPAJDUAKDUANDSAPDFAPD=ATD:AXD4AXD2ATCZASCOATCGAWC5AXC0ARC0AOC8ALC?ANCAAQCDAQCDAOCHAKCLAKCLAHCPAGCOAECAAFC<AHC6AHC2AFC0AIBYAGBVAJAZAIAWALASALAOAOAHAPAFARA@ASA?AUA;AUA8AXA5AXA4B-@AB/@>B1@9B0@8B-@6B-@2AV?VAX?SB.?OB.?KAX?TAT?OAQ?@AR?;AV?0AU>SAQ>SAG>MAC>GAB>HA@?/A>?2AA?=AA?=A??EA>?GA:?OA:?PA8?SA8?VA>?ZA>?XA:@3A8@3A5@8A3@9A0@?A0@D@Y@K@Y@N@U@N@NA4@PA3@KA8@IA7@AA:@@A>@@AD@EAC@HA@@HA<@LA<@RAE@SAN@PAN@FAK@CAD@CA?@?A>@<AB@9AA@3AF@0AE?YAG?WA@?PAI?NAM?HAK?AAS?<AM?9AA?:AW>ZB4>XB;>SBE>RBJ>UB3?0B4?7B;?8B@?3BU?.BW>XC4>TC6>GC.>DC->IBW>KB8>NB>>>B9=ZAY=FAK=9AB=7A?=2A6=/A/<T@R<N@P<F@S<C@M<?@N<7@J<2@:;Y@8;T@/;P?7;G?/;@?7;1?7:R?/:I><:==R9W=;9R=698<X8T<Y8><H81<:8/<:7Z<A8-<B7W<97M;W7M;B7B;57@:37?9A7B9@7=9Q7<:074:16Z9V6P9I6H936D8U698=628<6/8D5X8X5Z8O5S7X5G7M5>7?5;7=577453674X614P5Z4O5Z4B6/4>654=7<4=7>4977427E4-7M3T853T8G3Z8H429.4;9F4A:94A:C4D:G4I:R4K;E4F;P4><44><H4N<G4Q<94R<:4X<74Y<850<554<Z5<=45C=35M=N5L=V5C>95B>;5I>15L>-5U=O6->564>66:><6;>=6E>B6G>E6A>M6?>F65>J5U>R5N?45H?C5I?E5O?X5U@161@<66@F66@H60@S6/A.5XAR5TAT5JB35FB?5GBI5ABM58BT54BO5/BB50B95-B74WAZ4TAX4PB94CBF4ABO4;C?4?CC4;CA46C<43C043BX4/BK4/BH3YB@3YB=3UAW3L@V3C@C3I?A3E?43M?23U>Y3W>D3U>93P>63H=S3D=H3F=E3L<>3O<53U;F3W;63T;-3N:F3H:E3@:@3=:63<9P329Q2Z9L2X9D2M9>2K9@2G9M2C:41S:41P9T1I8P1F7A135N1952164S1/4<133P122J1B2E1Q1X2-1Y212926262C1W2H1U2R1A2S172W142Y14340T360?320:360.35/N39.B39-V3C-@3C-?3I-C3K-C3P-73V--3W 6R3J733J7A3M7B3P6Y3W6Q3T6N3K 3M3M463N4L3W4P4-4O414U454V4;584B574F5.4J5/4W3Y523?5:2S5=2/5I1I5Q1@5Y1C6/1A631/6:0R6C0A6F/W6C/J6G/A6P.K72.D7I.:7Q-X7T-K8.-;8/--87--67-:61-46--95Q-K5K-Q5R.15S.K5I/15J/F5E/N5>0-5</Z520X4P0W4B0N4@0L4<0O4:1M442-4-2?4.2X3P A9@XA:@WA7@UA/@WA/@YA3@ZA4A1A:A1A6A4A-A2A/A/A.@Z@XA.@VA4@YA:A0A7A>A6A>A3A<A3A>A2A>A/A8@Z JDA-JE@ZJC@XJ>@XJ:A-J:A0J3A3J2A6J5A8J@A9JCA<JJA<JKA6JIA4J?A3JDA/ CHAYCVAYCYB-D0B-D1B/CTB1CTB/CRB.CIB1CFB0CCB3C<B1C;B.CEB. ?IB2?QB2?SB8@-B;@3BA@3BD@1BF@-BF@/BN@6BN@:BQ@;BT@CBT@HBW@OBW@OBY@JC-@JC0@MC2A.C1A3C5A<C7ABC7AHC4B-C5B/C9B8C;B:C>B@CABICCBRCABTCCBTCGCICHD>CNDCCKDBCID3CJD4CGD7CGD9CED?CEDCCBE3CBE8CDF3CFF:CHF;CJF1CKF0CPEXCPEQCMEKCMEJCKEDCIDYCGDYCIE;CKE=CME<CPE@CREKCQEMCSF-CSF?CQFACMFFCOG4CPG4CLG0CHFXCFFYCDG/CDG7CGG:CJGBCJGCCMG=CNG?CPGPCNGTCRH/CTH>CRHBCPI-CSI-CVHRCXHPCZI?CWIPCYJ9CXK6CZK=D/KWD1L-D3L.D7L0D7L0D:L.D<K@D@JQDAJMDDJGDDJFDFJKDGJUDGK.DHK4DKKHDMLDDMM2DPNJDRNJDTGTDUGQDSG-DPDMDNDKDMDLDJD?DKD2DICEDIC2DGC1DDAYDD@/DL?YDK?YDG?WDF?GDD?DDB?6DA=NDD<HDC<HD?=@D>=@D;==D:=1D:=/D8<PD5<PD2<UD-=3CY=GCY=ICV=WCV=WCT=OCT=KCR=9CR=4CT<YCT<YCR=.CQ=>CQ=BCM=DCM=ECK=CCI=>CH=ACC=DCC=LC>=YC<=ZC9>6C:>;C=>JC=>QC7>UC6>UC4>OC1>KBZ>EBY>EBW>KBW>LBU>SBS>SBQ>NBP>MBM>@BP>6BV>/BX=BBY=BBW=FBW=IBT=NBT=WBP><BP>CBN>FBJ>GBD>SBA>VB<?9B=?<B;?AB;?BB8?>B5?>B3 Q?BMQDBMQHBQQOBQQYBUR9BTR<BVRMBVRUBZS8C.S8C6SAC@SACBS=CFS9CGS9CJS?CLSNCPT3CRT6CTTMCYTXCYU2D.U8D.U;D1U?D2UWD4V/D6V0D8UZD;UVD;URD8ULD7U9D7U8D5TWD5TOD3RMD4R8D2QID2QBD4PSD4P:D1O7D0O6D.O8D-O9CWODCUOHCPOJCPOICMOECLODCBOOC>OMC7ONC3P6C-P8BYP8BUP@BSPABPPIBPPMBN HJCZGNCVGHCXG;CXG8CYG8D-G4D0G-D1G/D/G/CZFVCYFSD.FMD0FMD2FOD2FND5F8D3F6D4F5D8EOD:ELD9EGD;EMD=F@D=FVD9GBD:GUD5GTD3GRD3GRD1GUD0H2D0 7ED28KD68MD78MD97ND87ID47ED4 E>D5EXD5EXD3EUD2EJD0EBD0E>D2DYD1DXD4DPD5DPD7E7D7 5.D973D972D;6ZD;6ZD=8/D>83D?85DC89DC89DE85DG85DI88DJ87DL68DM66DK62DK6.DG5VDF5DDF5;DD4ADD49DB49D? :XD?;8D?;9DB;=DD;=DF:BDE:BDC:IDA:RDA -.D@-UDB.1DF.DDF.QDH/3DH/8DF07DG0HDJ0RDJ0TDN0NDN0DDQ/:DS--DS XCD@XQD@XXDBYEDAYEDSY0DTWADRVEDOVEDMVGDLWMDIWMDGWKDFVYDDVWDBWIDBWQDDX4DC",
    "PPPPPPPPIIIIIIIIIBB;;;;;;;:4445;;;4445;;;;;;BBIJPPPPPPPPPPIIIIIIIHB;;5;;;:44445;;;:44;;;;;;;;;BCJPPPPPPPPPPPPPPOIHB;44444444445;;;;5;;;;;;;;;;;BJPPPPPPPPPPPPPPPOIB;44444444444;;;:5;;;;;;;<BBBBPPPPPPPPPPPPPPPPPIHA:45;;:445:44444;;;;;44;;BBBIPPPPPPPPPPPPPPPPPOHA;;44:4445;;A;;;B;445;<BIIIJPPPPPPPPPPPPPPPPPPOH;;;:4444445<B;;<BA;;;BBIIJPPPPPPPPPPPPPPPPPPPPIIA4;;;::4;4444;;BIJOH<BA<CIPPOPPPPPPPPPPPPPPPPPIIA5;;;44445:45<BBBCIBBB;;CJPPIPPPPPPM-----HJPPPOIA;<A4;444445:5A;BABBA;;CIJPPPPPPPPP--------CPPPO;;IHBA:4;444435BCH;;BA;5BCPPPPPPPPP-------0PPPPPIPPHB:44:.;45:4;=M<BBH:5;JPPPPPPPPK-------1JPPPPPPOOII;:445;445;DH;;BI@5<PPPPPJO3------/3-->PNPOPPPPPI;;;;<BCIIOJOH@:;::=PPPPL---.PPPN-/=:--5:3.:--.PNA;;DPPPPPPOOHA:4;;=JPPP----JPPPP6BHCBP<A------=JOCJOIPPPPIH;CI@44;<DPPP---PJPPPO/46IDPO;------DPPA<A4=IBCO@45CIN4<JPPK--->PPPOL---444<CHP:----1OA54--46JA<:44=JPB;CPPK-PPIACE------44444D@.4.36G5H33---7PH44455JP:5JP3-N;5;;-------.4444:5:5A5D:55PG33440PP@445PH;<PP:P:4=----------.44448F4@4;:44DH43/:-6<A55=G:4<PPPO44-----------.44445G54:4444=:3--44.435B54445PPP@44--------------445DG5:44444G3.445<PABN:4444PPG43---------------/4;644444446BDPN6<NINO444444A45A-----------------455:;:::33.5PPA44444DP;:444B5>M-----------------.;;:5::44.;4JPA4;444;=O455:;6=?-----------------.;5;;;4345;:;@<4;;;:44C4;5;5;59------------------4;;;;:465;;<;;;;;;;;:4:45;5;;9-------------------;;;;445;;;;;;;;;<;;;;O35;:;9--------------------/;;;:@;;;;;=G;;;;;;;;C;4;5:---------------------/;;;;;;5;:5;;5;5;;;;;<A::;A-----------------------;;A;44;;;::5;544;;;;;H;;;-----------------------/AB;:;;;:5;;:;;4;;;;;BOE------------------------/;A;;;;;:5;;;;:5;=;;<PO--------------------------/>BA;;;;5;;;;;;;C;:<<K--------------------------->NABBBNA;<PHBBB;A;5A;---------------------------<PB;<BBBICIBBB;ADM;6A--------------------------1COCCHBCHBHHBHBCBBOBAB?-------------------------<B;BBNAA;BBBPIBI<HBB?B?-------------------------;45ADN;<;;<:;5CBHBCBAA--------------------------A45;5:55=B<PNHOPH<IB?--------------------------B9-----.3.;JPPINONCBCA------------------------.<;3-.3.54-34<PPPOP--/O3------------------------..;3-5;;:93-5JPPPJL-.5?--------------------------43--5;;<;:45OP------<-------------------------.------;-443-3------2IHF------------------------4-------93---------0GA459----------------------><4..3.4<;JPJP9-----05;;;;E----3-------;:444--4-IC:44;::<BB6;444:---7@6G;@:;--.----9---:4443-/:-<NKM4A:6;44444:44C:---------.--",
    "22<<<<<<<<<<<<<2<2<<<<<<<<<<<222<<<<<<<<<<<:22<<24<<<<<<<<<<<<<2<:<<<<<<<<<<<222<<<<<<<<<<<:24<<24<<<<<<<<<<<<<<<<<<<<<<<<<<<:22<<<<<<<<<<<:2<<<24<<<<<<<<<<<<<<<<<<<<<<<<<<<<24<<<<<<<<<<<:4<<<2<<<<<<<<<<<<<<<<<<<<<<<4<<94<4<2<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<2222214<4<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<:<<<<221221--124<<<<<<<<<<<<<<<<<:24<:4:44<<<<<<:<<<:22-21---2.22<<:222222<<<<<<<2--<<:12222<<-21<<<:2---------.22222-.<4224<:4<:1--<<:-2---1----0<<:1---------222222-.--224<24<:---0<21.22-------<<9---------22222222-1----222<9---0:21122--------<---------.23762377762---222<----0:1-2222-------0-------.1-27772777765---.224----09--72221------0:2222-127627767777721---.224----.222762--------0<72377122777763776222----224----2222372--------<<;7777777777763761-22----.22----2222222-------0<<<7777777777772.1---------22---.22222121-------<<<77777777777621----------.2---2222221---------7777777777777721------------2---2222221---------/777777777777611---------------.222222-----2----222-7777762636-21--------------.222221---------.222---2-.-377521---------------222222----------222-------.377621--------------.222221---------.221-------.67762---------------.22222-----------222-------21/761---------------222221-----------222-------32.22-----.221------<22222-----------.2221------22222-----.222------<::221------.2--.22222--221.222221----222222--21<:<<2------.223-.22222-77762221------.233777722-<:<<<9----.22236222222377777221------2237777622-<:<<<<<--.222376.--222222276222-----/7777776221-<:<<<<<<.22--/72---.222222762221---.2223777622--<:<<<<<<<-----.2121-22222236-.22---222223776----<:<<<<<<<9----.21.2-.2222222-.221-0:22223721-.1-<:<<<<<<<<----.22-2222222222--2220<<2222361--.2-<:<<<<<<<<:2222221.222422222--.2<<<<:22222---22-<:<<<<<<<<<22222222222<<2222--<<<<<<<<2221---21-<:<<<<<<<<<:2222222222<<<:224<<<<<<<<<<:<9---21-<:<<<<<<<<<<2222222224<<<<<<<<<<<<<<<<<<<<<--21-<:<<<<<<<<<<:22222222<<<<<<<<<<<<<<<<<<<<<<<<<1-<:<<<<<<<<<<:2<<22224<<<<<<<<<<<<<<<<<<<<<<<<<<<<:<<<<<<<<<<<2<<<<<4<<<<<<<<<<<<<<<<<<<<<<<<<<<<<:<<<<<<<<<<<:<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<:<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<:<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<",
  ];
  const HOME = [37.885, -122.245]; // latitude and longitude
  const REACH = [1200 * SHRINK, 2 * 6371e3 * 0.999 * SHRINK]; // metres: the first and the last step
  const FAR = Math.log(REACH[1] / REACH[0]);
  const coast = COAST.split(" ").map((text) => {
    const n = text.length / 4;
    const two = (i) => (text.charCodeAt(i) - 45) * 46 + text.charCodeAt(i + 1) - 45;
    const points = new Float64Array(n * 2);
    for (let i = 0; i < n; i++) {
      const [turn, far] = [(two(i * 4) / 2048 - 0.5) * TAU, REACH[0] * Math.exp((two(i * 4 + 2) / 1100) * FAR)];
      points[i * 2] = far * Math.sin(turn);
      points[i * 2 + 1] = far * Math.cos(turn);
    }
    return points;
  });
  // How many lights there are, from 0 to 1, around a place so many metres east and north.
  const digit = (text, i, base) => {
    const n = text.charCodeAt(i >> 1) - 45;
    return i & 1 ? n % base : Math.floor(n / base);
  };
  const [WAYS, RINGS] = [96, 50];
  const towns = Float32Array.from({ length: WAYS * RINGS }, (_, i) => digit(LIGHTS, i, 6) / 5);
  function crowd(x, y) {
    const a = clamp((Math.log(Math.hypot(x, y) / REACH[0] + 1e-9) / FAR) * RINGS - 0.5, 0, RINGS - 1.001);
    const b = ((Math.atan2(x, y) / TAU + 0.5) * WAYS - 0.5 + WAYS) % WAYS;
    const [i, j] = [a | 0, b | 0];
    const j1 = (j + 1) % WAYS;
    const one = (k) => towns[k * WAYS + j] * (1 - (b - j)) + towns[k * WAYS + j1] * (b - j);
    return one(i) * (1 - (a - i)) + one(i + 1) * (a - i);
  }
  const [SIN, COS] = [Math.sin((HOME[0] * Math.PI) / 180), Math.cos((HOME[0] * Math.PI) / 180)];
  function placeOf(x, y) { // latitude and longitude in degrees
    const r = Math.hypot(x, y) || 1;
    const c = 2 * Math.asin(Math.min(1, r / (2 * EARTH)));
    const lat = Math.asin(clamp(Math.cos(c) * SIN + (y / r) * Math.sin(c) * COS, -1, 1));
    const lon = Math.atan2((x / r) * Math.sin(c), COS * Math.cos(c) - (y / r) * SIN * Math.sin(c));
    return [(lat * 360) / TAU, ((((lon * 360) / TAU + HOME[1] + 540) % 360) + 360) % 360 - 180];
  }
  const spotOf = (lat, lon) => { // and back, for places not too far away: metres east and north
    const [a, b] = [(lat * TAU) / 360, ((lon - HOME[1]) * TAU) / 360];
    const c = SIN * Math.sin(a) + COS * Math.cos(a) * Math.cos(b);
    const k = EARTH * Math.sqrt(2 / (1 + c));
    return [k * Math.cos(a) * Math.sin(b), k * (COS * Math.sin(a) - SIN * Math.cos(a) * Math.cos(b))];
  };

  // Hills: latitude, longitude, how high, how long, how wide (metres), which way they run.
  const SEA = -135; // how far below the garden the sea is
  const HILLS = [
    [37.93, -122.272, 95, 2500, 420, -32], [37.835, -122.18, 100, 2600, 460, -36], [37.79, -122.15, 110, 3000, 600, -40],
    [37.755, -122.45, 75, 700, 500, 0], [37.69, -122.43, 105, 1200, 420, -50], [37.845, -122.50, 85, 1300, 700, 60],
    [37.923, -122.59, 235, 1500, 800, -60], [38.05, -122.75, 95, 6000, 1800, -45], [37.881, -121.914, 330, 1700, 1500, -40],
    [37.52, -122.36, 150, 5500, 1100, -40], [38.35, -122.55, 170, 9000, 1700, -35], [37.6, -121.75, 170, 9000, 3000, -35],
  ].map(([lat, lon, high, long, wide, turn]) => {
    const [x, y] = spotOf(lat, lon);
    const a = (turn * TAU) / 360;
    return { x, y, high, a: Math.sin(a) / long, b: Math.cos(a) / long, c: Math.cos(a) / wide, d: -Math.sin(a) / wide };
  });
  const hillsAt = (x, y) => {
    let sum = 0;
    for (const q of HILLS) {
      const [dx, dy] = [x - q.x, y - q.y];
      const [u, v] = [dx * q.a + dy * q.b, dx * q.c + dy * q.d];
      const d = u * u + v * v;
      if (d < 6) sum += q.high * Math.exp(-d);
    }
    return sum;
  };
  // The garden is flat, and the ground falls away from it on all sides.
  const highAt = (x, y, wild) => {
    const r = Math.hypot(x * 0.92, y * 0.8);
    const knoll = 1 - smooth(17, 330, r);
    const base = SEA + 3 + hillsAt(x, y) * 0.9 + smooth(2100, 200, r) * (x > 0 ? 30 : 45) + wild * smooth(20, 200, r) * 9;
    return lerp(base, 0, knoll ** 1.4);
  };

  // ---- the maps of the ground ---------------------------------------------
  // What a spot is made of, times 32, plus how light it is by itself, from 0 to 31.
  const [WATER, GREEN, DRY, SNOW, TOWN, GRASS, PATH, LIT] = [0, 32, 64, 96, 128, 160, 192, 224];
  const TEXEL = 0.06; // metres, in the first map
  const MAPS = 24;
  const HILLY = 15; // so many of them have hills

  // From that and the daylight, in 64 steps, to a colour.
  const SHADE = new Uint16Array(64 * 256);
  for (let i = 0; i < 64; i++) {
    const day = i / 63;
    for (let k = 0; k < 256; k++) {
      const a = (k & 31) / 31;
      const kind = k & 224;
      SHADE[(i << 8) | k] =
        kind === WATER ? K.sea | v7(lerp(0.08 + 0.2 * a, 0.36 + 0.46 * a, day))
        : kind === GREEN ? K.green | v7(lerp(0.02 + 0.46 * a, 0.36 + 0.6 * a, day))
        : kind === DRY ? K.dry | v7(lerp(0.02 + 0.44 * a, 0.36 + 0.64 * a, day))
        : kind === SNOW ? K.snow | v7(lerp(0.12 + 0.26 * a, 0.5 + 0.5 * a, day))
        : kind === TOWN ? (day < 0.09 ? K.town | v7(0.06 + 0.94 * a) : K.green | v7(lerp(0.1, 0.62, day) + 0.24 * a))
        : kind === GRASS ? K.leaf | v7(0.05 + 0.62 * a)
        : kind === PATH ? K.wall | v7(0.1 + 0.6 * a)
        : K.lawn | v7(a);
    }
  }

  // The house: x is east, towards us, y is north, to the right, z is up, in metres.
  const HOUSE = { x: 3.6, y: 5.2, wall: 2.9, ridge: 6.05, eave: 0.42 };
  const PITCH = Math.atan((HOUSE.ridge - HOUSE.wall) / HOUSE.x);
  const [PC, PS] = [Math.cos(PITCH), Math.sin(PITCH)];
  const WINDOW = { x: 1.75, y: 0, z: HOUSE.wall + (HOUSE.x - 1.75) * Math.tan(PITCH), wide: 0.94, tall: 1.36 }; // the skylight
  const onRoof = (u, v) => [WINDOW.x - v * PC, WINDOW.y + u, WINDOW.z + v * PS]; // u to the right, v up the roof
  const [EAVE, RIDGE] = [-(HOUSE.x - WINDOW.x + HOUSE.eave) / PC, WINDOW.x / PC]; // v at the edges of the roof

  MOTES.ending = {
    open(canvas, { w, h, reduced, attic, dot }) {
      const ctx = canvas.getContext("2d");
      const image = ctx.createImageData(w, h);
      const data = new Uint32Array(image.data.buffer);
      const code = new Uint16Array(w * h);
      const deep = new Float32Array(w * h); // how far away what we see there is
      const tall = h > w;
      const F = 1.2 * Math.min(h, w * 1.55); // how many pixels one metre is, a metre away
      const U = Math.min(h, w * 1.35) / 300; // how big things in space are drawn
      for (const name of names) mixInks(name, RAMPS[name]);

      // ---- the way ---------------------------------------------------------
      const TICK = 1 / 20;
      const way = new Float64Array(Math.ceil(END / TICK) + 2);
      for (let i = 1; i < way.length; i++) {
        const t = i * TICK;
        way[i] = way[i - 1] + TICK * RATE * smooth(...START, t) * (1 - smooth(...REST, t));
      }
      const zAt = (t) => {
        const i = clamp(t / TICK, 0, way.length - 1.001);
        return lerp(way[i | 0], way[(i | 0) + 1], i % 1);
      };
      const zoomAt = (t) => { // how much bigger than in the attic we see its light
        const p = clamp((t - TURN) / (END - TURN));
        return 2 ** (Math.log2(ZOOM) * (1 - p * p * (3 - 2 * p)) + (zAt(END) - zAt(t)));
      };

      // ---- work to be done on the way --------------------------------------
      // Pictures are made just before we need them, a little in every frame. `by` is the z
      // at which each has to be there.
      const jobs = [];
      const later = (by, work) => jobs.push({ by, work });
      function work(ms, z) {
        const until = performance.now() + ms;
        const latest = performance.now() + Math.max(45, ms);
        while (jobs.length) {
          const now = performance.now();
          if (now > latest || (now > until && jobs[0].by > z)) return;
          if (typeof jobs[0].work === "function") jobs[0].work = jobs[0].work();
          if (!jobs[0].work?.next || jobs[0].work.next().done) jobs.shift();
        }
      }

      const slate = random(12);
      const shingles = Float32Array.from({ length: 4096 }, () => slate());
      const [rough, bumps] = [tile(3, 4, 6), new Float32Array(TILE * TILE)];
      for (let y = 0; y < TILE; y++) {
        for (let x = 0; x < TILE; x++) { // lit from the upper left
          bumps[y * TILE + x] = rough[y * TILE + x] - rough[((y + 2) & 255) * TILE + ((x - 2) & 255)];
        }
      }

      // ---- painting the maps -----------------------------------------------
      const SIZE = w > 440 ? 512 : 400;
      const maps = [];
      function* paintMap(l) {
        const each = TEXEL * 2 ** l;
        const n = Math.min(SIZE, Math.ceil((4.1 * EARTH) / each / 16) * 16);
        const half = n / 2;
        const kind = new Uint8Array(n * n);
        const high = l < HILLY ? new Float32Array(n * n) : null;

        // Where there is land: walk along the coasts, and turn everything to the right of them
        // into its opposite.
        for (const c of coast) {
          let [x0, y0] = [c.at(-2) / each + half, c.at(-1) / each + half];
          for (let i = 0; i < c.length; i += 2) {
            const [x1, y1] = [c[i] / each + half, c[i + 1] / each + half];
            const [low, top] = y0 < y1 ? [y0, y1] : [y1, y0];
            for (let y = Math.max(0, Math.ceil(low)); y < top && y < n; y++) {
              const x = Math.ceil(x0 + ((x1 - x0) * (y - y0)) / (y1 - y0));
              if (x < n) kind[y * n + Math.max(0, x)] ^= 1;
            }
            [x0, y0] = [x1, y1];
          }
        }
        for (let i = 0; i < kind.length; i++) if (i % n) kind[i] ^= kind[i - 1];
        yield;

        // What changes slowly is only worked out at every eighth spot.
        const m = n / 8 + 2;
        const [ups, crowds, wilds, grows] = [0, 1, 2, 3].map(() => new Float32Array(m * m));
        const fine = 0.5 * 8 ** Math.ceil(Math.log(each * 0.7 / 0.5) / Math.log(8));
        for (let j = 0; j < m; j++) {
          for (let i = 0; i < m; i++) {
            const [x, y] = [(i * 8 - half) * each, (j * 8 - half) * each];
            const k = j * m + i;
            const r = Math.hypot(x, y);
            // This one looks the same in every map: like the coasts, it gets finer towards the house.
            const wild = at(rough, Math.atan2(x, y) * 41 + 128, Math.log(r + each) * 41);
            wilds[k] = at(bumps, x / fine / 8 + 31, y / fine / 8 + 77);
            if (high) ups[k] = highAt(x, y, wild);
            crowds[k] = (crowd(x, y) + wild * 0.2) * smooth(150, 900, r) - smooth(5, 90, ups[k] - SEA) * 0.55 * (high ? 1 : 0) - 0.3 * smooth(10, 15, l);
            const [lat, lon] = placeOf(x, y);
            const [gx, gy] = [clamp(((lon + 180) / 360) * 96 + wild * 0.7, 0, 95), clamp(((90 - lat) / 180) * 48 + wild * 0.7, 0, 47)];
            const what = digit(LAND, (gy | 0) * 96 + (gx | 0), 4);
            grows[k] = r < 5e4 ? 1 : what;
          }
          if (j % 16 === 15) yield;
        }
        if (high) { // slopes towards the light are lighter
          for (let k = m; k < m * m - m - 1; k++) wilds[k] += clamp(((ups[k + 1] - ups[k]) - (ups[k + m] - ups[k])) / each / 8 * 2.4, -0.9, 0.7);
        }

        for (let y = 0, i = 0; y < n; y++) {
          const [j, v] = [y >> 3, (y & 7) / 8];
          for (let x = 0; x < n; x++, i++) {
            const k = j * m + (x >> 3);
            const u = (x & 7) / 8;
            const [a, b, c, d] = [(1 - u) * (1 - v), u * (1 - v), (1 - u) * v, u * v];
            const [X, Y] = [(x - half) * each, (y - half) * each];
            const small = at(rough, X / fine, Y / fine);
            if (!kind[i]) {
              kind[i] = WATER + clamp(10 + small * 9, 0, 31);
              if (high) high[i] = SEA;
              continue;
            }
            const bump = at(bumps, X / fine, Y / fine) + 0.8 * (wilds[k] * a + wilds[k + 1] * b + wilds[k + m] * c + wilds[k + m + 1] * d);
            const people = crowds[k] * a + crowds[k + 1] * b + crowds[k + m] * c + crowds[k + m + 1] * d + small * 0.09;
            const grow = grows[k + (small > 0.1 ? 1 : 0) + (small > -0.1 ? 0 : m)];
            if (high) high[i] = ups[k] * a + ups[k + 1] * b + ups[k + m] * c + ups[k + m + 1] * d;
            if (people > 0.34) kind[i] = TOWN + clamp((people - 0.3) * 24 + bump * 5 + small * 9, 0, 31);
            else if (l > 1 && l < 9 && grow === 1) kind[i] = GREEN + clamp(14 + bump * 8 + field(X, Y, each) + (small > 0.3 ? -9 : 0) + tuft(x, y, each), 0, 31);
            else kind[i] = (grow === 3 ? SNOW : grow === 2 ? DRY : GREEN) + clamp((grow === 0 ? 9 : 14) + bump * 11 + (small > 0.12 && l < 13 ? -11 : 3), 0, 31); // and woods
          }
          if (y % 32 === 31) yield;
        }
        yield;
        yield* garden(kind, each, half);
        if (each < 6) {
          const wide = Math.max(1.8, each * 0.55);
          const reach = Math.ceil(6 / each);
          for (const [k, p] of road.entries()) {
            if (k % 64 === 63) yield;
            if (k % Math.max(1, Math.floor(each))) continue;
            const lamp = k % 48 === 20; // a street lamp makes a round patch of light
            const far = lamp ? reach : Math.ceil(wide / each);
            const [ci, cj] = [p[0] / each + half, p[1] / each + half];
            if (ci < -far || cj < -far || ci > n + far || cj > n + far) continue;
            for (let j = -far; j <= far; j++) {
              for (let i = -far; i <= far; i++) {
                const [u, v] = [Math.round(ci + i), Math.round(cj + j)];
                if (u < 0 || v < 0 || u >= n || v >= n) continue;
                const d = Math.hypot(u - ci, v - cj) * each;
                const spot = v * n + u;
                if (lamp && d < 6) kind[spot] = LIT + clamp((1 - d / 6) * 17 + 4, 0, 31);
                else if (d < wide && kind[spot] < LIT) kind[spot] = PATH + 9;
              }
            }
          }
        }
        maps[l] = { each, n, half, kind, high };
      }

      const tuft = (x, y, each) => { // grass and stones
        const luck = each < 4 ? shingles[(x * 73 + y * 179 + ((x * y) >> 4)) & 4095] : 0.5;
        return luck < 0.12 ? -8 : luck > 0.9 ? 7 : 0;
      };
      // Fields, each with rows of its own.
      function field(x, y, each) {
        const bend = at(rough, x / 40, y / 40) * 0.24;
        const [a, b] = [(x * 0.9 + y * 0.43) / 105 + bend, (y * 0.9 - x * 0.43) / 74 - bend];
        const [i, j] = [Math.floor(a), Math.floor(b)];
        const own = shingles[(i * 57 + j * 131) & 4095];
        const edge = Math.min(a - i, 1 - a + i, (b - j) * 0.7, (1 - b + j) * 0.7);
        if (edge < 0.03) return -8; // hedges
        const row = own < 0.5 ? x * 0.96 - y * 0.28 : x * 0.5 + y * 0.86;
        const rows = each < 3 && own > 0.25 ? (((row / 7) % 1) + 1) % 1 < 0.45 ? -6 : 4 : 0;
        return own * 13 - 6 + rows;
      }
      // The road goes from the gate over the hill, a spot for every metre.
      const road = [];
      {
        const ends = [[25, 4], [52, -22], [96, -30], [150, 14], [225, 40], [320, 2], [430, -52], [560, -20], [760, 60]];
        const along = curve(ends.map(([x, y], i) => [i, x, y]));
        for (let k = 0; k < ends.length - 1; k += 0.002) {
          const p = [along(k, 1), along(k, 2)];
          if (!road.length || Math.hypot(p[0] - road.at(-1)[0], p[1] - road.at(-1)[1]) >= 1) road.push(p);
        }
      }

      // Everything around the house that lies on the ground.
      function* garden(kind, each, half) {
        if (each > 1) return;
        const n = half * 2;
        const reach = Math.min(half - 1, Math.ceil(40 / each));
        for (let j = -reach; j <= reach; j++) {
          if ((j & 31) === 0) yield;
          for (let i = -reach; i <= reach; i++) {
            const [x, y] = [i * each, j * each];
            const r = Math.hypot(x * 0.92, y * 0.8);
            const small = at(rough, x * 3, y * 3);
            if (r > 24 + small * 3) continue;
            const k = (j + half) * n + i + half;
            // Light falls out of the windows and the door.
            const out = x - HOUSE.x;
            let light = 0;
            for (const [y0, wide] of FRONT) {
              const spread = Math.abs(y - y0) - wide - out * 0.3;
              const bars = Math.abs(y - y0) < 0.05 + out * 0.02 ? 0.6 : 1;
              if (out > 0 && spread < 0.5) light = Math.max(light, bars * smooth(5.6, 0.1, out) ** 1.3 * smooth(0.5, -0.5 - out * 0.1, spread));
            }
            const path = out > 0 && Math.abs(y - 1.4 - Math.sin(x * 0.35) * 0.7) < 0.55;
            const bed = out > 0.1 && out < 1 && Math.abs(y) < 5 && Math.abs(y - 1.4) > 0.8;
            const mown = ((y * 0.9 + x * 0.2) % 2.4 + 2.4) % 2.4 < 1.2 ? 1.5 : 0; // somebody has mown it in stripes
            kind[k] = light > 0.08 ? LIT + clamp(5 + light * 23 + small * 3 + (path ? 3 : 0), 0, 31)
              : path ? PATH + clamp(12 + small * 6, 0, 31) : GRASS + clamp((bed ? 20 : 11) + mown + small * (bed ? 16 : 8) + tuft(i & 1023, j & 1023, each) * 0.4, 0, 31);
          }
        }
      }
      const FRONT = [[-3, 0.55], [1.4, 0.45], [3.6, 0.55]]; // windows and the door: where, and half as wide

      for (let l = 0; l < MAPS; l++) later(l < 11 ? 1 : l - 9.5, () => paintMap(l));

      // ---- the camera ------------------------------------------------------
      const resting = [clamp(dot[0], w * 0.3, w * 0.66), clamp(dot[1], h * 0.32, h * 0.56)]; // where the dot is while it rests
      const cam = { x: 0, y: 0, z: 0, rx: 0, ry: 0, ux: 0, uy: 0, uz: 0, nx: 0, ny: 0, nz: 0 };
      function look(z, tilt) {
        const far = NEAR * 2 ** z;
        const turn = ((view(z, 2) + tilt[0]) * TAU) / 360;
        const down = ((view(z, 1) + tilt[1]) * TAU) / 360;
        const [fx, fy] = [Math.sin(turn), Math.cos(turn)];
        cam.far = far;
        cam.x = WINDOW.x - fx * Math.cos(down) * far;
        cam.y = WINDOW.y - fy * Math.cos(down) * far;
        cam.z = WINDOW.z + Math.sin(down) * far;
        // From looking at the house to looking at the middle of the Earth.
        const middle = Math.atan2(cam.z + EARTH, Math.hypot(cam.x, cam.y));
        const pitch = lerp(down, middle, smooth(17.2, 22, z));
        // How much the picture itself leans. While there are hills it does not, so that
        // everything upright is upright.
        const lean = pitch * (z < 5 ? 1 - smooth(0.8, 2.2, z) : smooth(13.4, 17, z));
        Object.assign(cam, {
          fx, fy, pitch, lean,
          rx: Math.cos(turn), ry: -Math.sin(turn),
          nx: fx * Math.cos(lean), ny: fy * Math.cos(lean), nz: -Math.sin(lean),
          ux: fx * Math.sin(lean), uy: fy * Math.sin(lean), uz: Math.cos(lean),
          scale: F * Math.cos(pitch - lean), shift: -Math.tan(pitch - lean),
          cx: w / 2, cy: h * view(z, 3),
        });
        const away = smooth(28, 36, z); // later everything shrinks towards the place of the dot
        cam.cx = lerp(cam.cx, resting[0], away);
        cam.cy = lerp(cam.cy, resting[1], away);
      }
      const seen = [0, 0, 0];
      function project(x, y, z) { // gives [x, y, how far] on the screen
        const [dx, dy, dz] = [x - cam.x, y - cam.y, z - cam.z];
        const d = dx * cam.nx + dy * cam.ny + dz * cam.nz;
        seen[2] = d;
        seen[0] = cam.cx + (cam.scale * (dx * cam.rx + dy * cam.ry)) / d;
        seen[1] = cam.cy - cam.scale * ((dx * cam.ux + dy * cam.uy + dz * cam.uz) / d - cam.shift);
        return seen;
      }

      // ---- the ground with its hills ----------------------------------------
      const INF = 1e30;
      const tops = new Int16Array(w);
      const bow = new Float32Array(w);
      const chance = (x, y) => BAYER[((y & 7) << 3) | (x & 7)];
      const thick = () => Math.min(0.34, (EARTH * 0.0105) / Math.sqrt(Math.max(1, cam.z - SEA) * 2 * EARTH)); // the air, as an angle
      const night = (z) => lerp(0.4, 0.62, smooth(13, 17, z)); // how light it is just above the ground
      function drawHills(much, z) {
        const { scale } = cam;
        const horizon = cam.cy + scale * cam.shift;
        for (let i = 0; i < w; i++) bow[i] = (1 + ((i - cam.cx) / scale) ** 2) / (2 * EARTH);
        tops.fill(h);
        const last = Math.sqrt(2 * EARTH * (cam.z - SEA)) * 1.12;
        let d = (scale * Math.max(1, cam.z)) / (h + 30 - horizon);
        // The ground right in front of us may be higher than the garden.
        while (d > 1 && horizon + ((cam.z - highAt(cam.x + cam.fx * d, cam.y + cam.fy * d, 0)) * scale) / d < h + 20) d *= 0.8;
        while (d < last) {
          const s = scale / d;
          const [mx, my] = [cam.x + cam.fx * d, cam.y + cam.fy * d];
          const [ax, ay] = [mx - (cam.rx * cam.cx) / s, my - (cam.ry * cam.cx) / s];
          const [bx, by] = [ax + (cam.rx * w) / s, ay + (cam.ry * w) / s];
          const reach = Math.max(Math.abs(ax), Math.abs(ay), Math.abs(bx), Math.abs(by));
          let l = Math.max(0, Math.round(Math.log2(1 / s / TEXEL)));
          while (l < HILLY - 1 && (!maps[l] || maps[l].half * maps[l].each <= reach)) l++;
          const map = maps[l];
          if (!map?.high) break;
          const { each, n, half, kind, high } = map;
          let [x, y] = [ax / each + half, ay / each + half];
          const [dx, dy] = [cam.rx / s / each, cam.ry / s / each];
          const lift = cam.z;
          const sheen = K.sea | v7(0.08 + 0.4 * Math.exp((-(lift - SEA) * 5) / d)); // far water shines like the sky
          for (let i = 0; i < w; i++, x += dx, y += dy) {
            if (x < 0 || y < 0 || x >= n || y >= n) continue;
            const k = (y | 0) * n + (x | 0);
            const sy = (horizon + (lift - high[k] + d * d * bow[i]) * s) | 0;
            let t = tops[i];
            if (sy >= t) continue;
            const c = kind[k] < GREEN ? sheen + (kind[k] >> 1) : SHADE[kind[k]];
            const to = sy < 0 ? 0 : sy;
            tops[i] = to;
            for (let p = (t - 1) * w + i; t > to; t--, p -= w) {
              if (much < 1 && chance(i, t) >= much) continue;
              code[p] = c;
              deep[p] = d;
            }
          }
          const under = Math.max(4, (cam.z - highAt(mx, my, 0) + (d * d) / (2 * EARTH)) * s);
          d *= 1 + Math.min(0.02, 0.9 / under);
        }
        // And the sky above.
        const air = thick();
        const dip = Math.sqrt((2 * Math.max(0, cam.z - SEA)) / EARTH);
        for (let y = 0; y < h; y++) {
          const up = Math.max(0, Math.atan((horizon - y) / scale) + dip);
          const c = K.sky | v7(night(z) * Math.exp(-up / air));
          for (let i = 0; i < w; i++) {
            if (y >= tops[i] || (much < 1 && chance(i, y) >= much)) continue;
            code[y * w + i] = c;
            deep[y * w + i] = INF;
          }
        }
      }

      // ---- the globe --------------------------------------------------------
      // For the garden seen from close by it is as good as flat.
      const hit = { x: 0, y: 0, day: 0, d: 0, facing: 0, over: 0 };
      function drawGlobe(much, z, sun) {
        const { scale, shift, rx, ry } = cam;
        const base = SEA * smooth(3, 6, z);
        const up = cam.z - base;
        const c0 = cam.x * cam.x + cam.y * cam.y + up * up + 2 * EARTH * up;
        const horizon = Math.sqrt(c0);
        const air = thick();
        const clear = z < 14;
        const dark = night(z);
        const size = Math.max(3, (scale * EARTH) / (EARTH + up)); // of the ball, in pixels
        const [top, bottom, left, right] = size < h * 0.4
          ? [cam.cy - size * 1.5, cam.cy + size * 1.5, cam.cx - size * 1.5, cam.cx + size * 1.5].map(Math.round) : [0, h, 0, w];
        const [x0, x1] = [Math.max(0, left), Math.min(w, right)];
        const fade = smooth(27.5, 25, z);

        const probe = (sx, bx, by, bz, a0) => {
          const dx = bx + rx * sx;
          const dy = by + ry * sx;
          const a = a0 + sx * sx;
          const b = dx * cam.x + dy * cam.y + bz * (up + EARTH);
          const disc = b * b - a * c0;
          if (b >= 0 || disc < 0) {
            const t = b >= 0 ? 0 : -b / a; // where the ray is lowest
            const px = cam.x + dx * t;
            const py = cam.y + dy * t;
            const pz = up + EARTH + bz * t;
            const r = Math.sqrt(px * px + py * py + pz * pz);
            hit.over = b >= 0 ? 1 : (r - EARTH) / horizon;
            hit.day = (px * sun[0] + py * sun[1] + pz * sun[2]) / r;
            return false;
          }
          const t = c0 / (-b + Math.sqrt(disc));
          const px = cam.x + dx * t;
          const py = cam.y + dy * t;
          const pz = up + bz * t;
          const k = Math.sqrt(2 / Math.max(1e-6, 2 + pz / EARTH));
          hit.x = px * k;
          hit.y = py * k;
          hit.d = t;
          hit.day = (px * sun[0] + py * sun[1] + (pz + EARTH) * sun[2]) / EARTH;
          hit.facing = -(dx * px + dy * py + bz * (pz + EARTH)) / EARTH / Math.sqrt(a);
          return true;
        };
        const bright = (day) => clamp((day + 0.05) / 0.5) ** 0.7 * 63;
        const STRIDE = 16;
        for (let y = Math.max(0, top); y < Math.min(h, bottom); y++) {
          const sy = (cam.cy - y) / scale + shift;
          const [bx, by, bz] = [cam.nx + cam.ux * sy, cam.ny + cam.uy * sy, cam.nz + cam.uz * sy];
          const a0 = 1 + sy * sy;
          let was = probe((x0 - cam.cx) / scale, bx, by, bz, a0);
          let [X, Y, D, S, O, G] = [hit.x, hit.y, hit.day, hit.d, hit.over, hit.facing];
          for (let x = x0; x < x1; x += STRIDE) {
            const to = Math.min(x1, x + STRIDE);
            const [X0, Y0, D0, S0, O0, G0, before] = [X, Y, D, S, O, G, was];
            was = probe((x + STRIDE - cam.cx) / scale, bx, by, bz, a0);
            [X, Y, D, S, O, G] = [hit.x, hit.y, hit.day, hit.d, hit.over, hit.facing];
            if (before && was && G0 > 0.24 && G > 0.24) {
              // Nothing special here: go straight from one end to the other.
              const lod = Math.log2(((S0 + S) / 2 / scale) / TEXEL);
              let l = clamp(Math.round(lod), 0, MAPS - 1);
              const reach = Math.max(Math.abs(X0), Math.abs(X), Math.abs(Y0), Math.abs(Y));
              while (l < MAPS - 1 && (!maps[l] || maps[l].half * maps[l].each <= reach)) l++;
              const map = maps[l];
              if (!map) continue;
              const { each, n, half, kind } = map;
              let [u, v] = [X0 / each + half, Y0 / each + half];
              const [du, dv] = [(X - X0) / each / STRIDE, (Y - Y0) / each / STRIDE];
              let light = bright(D0);
              const dl = (bright(D) - light) / STRIDE;
              const far = (S0 + S) / 2;
              for (let i = x, p = y * w + x; i < to; i++, p++, u += du, v += dv, light += dl) {
                if (much < 1 && chance(i, y) >= much) continue;
                const b = BAYER[((y & 7) << 3) | (i & 7)];
                const lit = Math.min(63, (light + b) | 0) << 8;
                code[p] = SHADE[lit | kind[((v | 0) * n + (u | 0))]];
                deep[p] = far;
                if (!clear) {
                  const c = cloudAt(u * each, v * each, half * each);
                  if (c > b * 0.8) code[p] = K.snow | v7(0.1 + 0.08 * c + ((lit >> 8) / 63) * (0.5 + c * 0.36));
                }
              }
              continue;
            }
            if (!before && !was && O0 > air * 5 && O > air * 5) {
              for (let i = x, p = y * w + x; i < to; i++, p++) if (much >= 1 || chance(i, y) < much) { code[p] = 0; deep[p] = INF; }
              continue;
            }
            for (let i = x, p = y * w + x; i < to; i++, p++) {
              const b = BAYER[((y & 7) << 3) | (i & 7)];
              if (much < 1 && b >= much) continue;
              if (fade < 1 && b >= fade) continue;
              if (probe((i - cam.cx) / scale, bx, by, bz, a0)) {
                deep[p] = hit.d;
                const lit = Math.min(63, (bright(hit.day) + b) | 0);
                const rim = (1 - hit.facing) ** 4;
                if (b < rim * 1.1) {
                  code[p] = K.sky | v7(0.3 + (lit / 63) * 0.58);
                  continue;
                }
                const lod = Math.log2(hit.d / scale / Math.max(0.25, hit.facing ** 0.5) / TEXEL);
                let l = clamp(Math.round(lod), 0, MAPS - 1);
                const reach = Math.max(Math.abs(hit.x), Math.abs(hit.y));
                while (l < MAPS - 1 && (!maps[l] || maps[l].half * maps[l].each <= reach)) l++;
                const map = maps[l];
                if (!map) continue;
                code[p] = SHADE[(lit << 8) | map.kind[((hit.y / map.each + map.half) | 0) * map.n + ((hit.x / map.each + map.half) | 0)]];
                if (!clear) {
                  const c = cloudAt(hit.x, hit.y, 0);
                  if (c > b * 0.8) code[p] = K.snow | v7(0.1 + 0.08 * c + (lit / 63) * (0.5 + c * 0.36));
                }
              } else {
                deep[p] = INF;
                const g = Math.exp(-hit.over / air);
                const day = smooth(-0.3, 0.2, hit.day);
                const v = g * (dark * (1 - day) + day * 0.98);
                const dawn = smooth(-0.2, -0.06, hit.day) * smooth(0.12, 0, hit.day);
                code[p] = dawn * g > 0.35 + b * 0.4 ? K.glow | v7(0.35 + g * dawn * 0.6) : K.sky | v7(v);
              }
            }
          }
        }
      }
      // Clouds, in the same map as the largest ones of the ground.
      let clouds = null;
      let cloudy = 0;
      let blow = 0;
      const CLOUD = 512;
      function cloudAt(x, y, minus) {
        if (!clouds) return 0;
        const each = (4 * EARTH) / CLOUD;
        const u = (x - minus + blow) / each + CLOUD / 2;
        const v = (y - minus) / each + CLOUD / 2;
        if (u < 0 || v < 0 || u >= CLOUD || v >= CLOUD) return 0;
        const c = clouds[(v | 0) * CLOUD + (u | 0)] + rough[(((v * 7) & 255) << 8) + ((u * 7) & 255)] * 0.1;
        return c < 0.55 ? 0 : (c > 0.88 ? 1 : (c - 0.55) * 3) * cloudy;
      }
      later(13, function* () {
        const out = new Float32Array(CLOUD * CLOUD);
        for (let y = 0; y < CLOUD; y++) {
          for (let x = 0; x < CLOUD; x++) {
            const a = at(rough, x * 0.31, y * 0.31);
            const b = at(rough, x * 0.31 + 90, y * 0.31 + 50);
            const c = at(rough, x * 0.42 + a * 26, y * 0.7 + b * 26);
            // A clear night at home, and storms that turn far out on the sea.
            const home = Math.hypot(x / CLOUD - 0.52, y / CLOUD - 0.5);
            out[y * CLOUD + x] = 0.5 + c * 0.5 + a * 0.1 - 0.42 * smooth(0.2, 0.06, home);
          }
          if (y % 40 === 39) yield;
        }
        clouds = out;
      });

      // ---- flat shapes in space ---------------------------------------------
      const put = (x, y, c, d) => {
        x |= 0;
        y |= 0;
        if (x < 0 || y < 0 || x >= w || y >= h) return;
        const p = y * w + x;
        if (deep[p] < d) return;
        code[p] = c;
        deep[p] = d;
      };
      const [px, py] = [new Float64Array(16), new Float64Array(16)];
      // Fills a shape with bulges only. `paint` is one colour, or a
      // function that paints a row.
      function fill(points, paint) {
        const n = points.length;
        let [low, high, area, d] = [INF, -INF, 0, 0];
        for (let i = 0; i < n; i++) {
          const q = project(...points[i]);
          if (q[2] < 0.05) return false;
          px[i] = q[0];
          py[i] = q[1];
          d += q[2] / n;
          low = Math.min(low, q[1]);
          high = Math.max(high, q[1]);
        }
        for (let i = 0; i < n; i++) area += px[i] * py[(i + 1) % n] - px[(i + 1) % n] * py[i];
        if (area > 0) return false; // seen from behind
        for (let y = Math.max(0, Math.round(low)); y < Math.min(h, Math.round(high)); y++) {
          let [a, b] = [INF, -INF];
          for (let i = 0; i < n; i++) {
            const j = (i + 1) % n;
            const m = y + 0.5;
            if (py[i] <= m === py[j] <= m) continue;
            const x = px[i] + ((px[j] - px[i]) * (m - py[i])) / (py[j] - py[i]);
            a = Math.min(a, x);
            b = Math.max(b, x);
          }
          const from = Math.max(0, Math.round(a));
          const to = Math.min(w, Math.round(b));
          const p = y * w + from;
          if (to <= from) continue;
          deep.fill(d, p, p + to - from);
          if (typeof paint === "number") code.fill(paint, p, p + to - from);
          else paint(from, to, y, p);
        }
        return true;
      }
      function streak(x0, y0, x1, y1, c, d, wide = 1) { // a line on the screen
        const n = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))) || 1;
        if (n > 2000) return;
        for (let i = 0; i <= n; i++) {
          const [x, y] = [lerp(x0, x1, i / n), lerp(y0, y1, i / n)];
          for (let k = 0; k < wide; k++) put(Math.round(x) + k, Math.round(y), c, d);
        }
      }
      const bar = (a, b, c, thick = 0) => { // and one in space, some metres thick
        const [ax, ay, ad] = project(...a);
        const [bx, by, bd] = project(...b);
        if (ad > 0.05 && bd > 0.05) streak(ax, ay, bx, by, c, Math.min(ad, bd) * 0.98, Math.max(1, Math.round((thick * cam.scale) / ad)));
      };
      // Light in the air around a lamp.
      function halo(x, y, r, much, d) {
        const c0 = K.glow;
        for (let j = Math.max(0, Math.ceil(y - r)); j <= Math.min(h - 1, y + r); j++) {
          for (let i = Math.max(0, Math.ceil(x - r)); i <= Math.min(w - 1, x + r); i++) {
            const m = (1 - Math.hypot(i - x, j - y) / r) ** 2 * much;
            const p = j * w + i;
            if (m > BAYER[((j & 7) << 3) | (i & 7)] && deep[p] > d * 0.7) code[p] = c0 | v7(0.34 + m * 0.5);
          }
        }
      }

      // ---- the roof ---------------------------------------------------------
      // Painted at eight sizes. u and v are metres on the roof, from the middle of the skylight.
      const ROW = 0.3;
      let breath = 0;
      const cat = (x, y) => { // the shadow of the cat on the glass. x and y in metres from its middle
        const oval = (a, b, c, d) => ((x - a) / c) ** 2 + ((y - b) / d) ** 2 < 1;
        const ear = (a, lean) => y > 0.03 && y < 0.135 && Math.abs(x - a - (y - 0.03) * lean) < 0.047 * (1 - (y - 0.03) / 0.108);
        if (y < -0.11) return Math.abs(x) < 0.36 && y > -0.13; // a cushion
        return oval(0.05, 0.005 + breath * 0.004, 0.25, 0.13 + breath * 0.008) || oval(0.19, -0.02, 0.155, 0.125) || oval(0.02, -0.09, 0.3, 0.035)
          || oval(-0.2, -0.025, 0.112, 0.092) || ear(-0.285, -0.2) || ear(-0.18, 0.12);
      };
      function roofAt(u, v, each) {
        const [a, b] = [Math.abs(u), Math.abs(v)];
        const [W, H] = [WINDOW.wide / 2, WINDOW.tall / 2];
        if (each > 0.07 && a < W && b < H) return K.glow | v7(0.8);
        const line = Math.max(each * 0.5, 0.012);
        if (a < W + 0.09 && b < H + 0.09) {
          if (a > W || b > H) { // the frame
            const out = Math.max(a - W, b - H) / 0.09;
            return K.wall | v7(out > 0.75 ? (v > 0 || u < 0 ? 0.62 : 0.3) : out < 0.2 ? 0.12 : 0.34);
          }
          const bars = Math.min(Math.abs(a - W / 3), Math.abs(v - 0.02) + 0.004);
          if (bars < line * 1.4) return K.wall | v7(bars < line * 0.6 ? 0.2 : 0.1);
          const lamp = Math.hypot(u - 0.16, v + 0.2);
          const light = 1 - lamp * 0.55 - 0.1 * smooth(0.1, 0.6, a);
          if (cat(u + 0.04, v + H - 0.17)) return K.glow | v7(0.17 + 0.09 * smooth(0.45, 0, lamp));
          if (v < -H + 0.045) return K.glow | v7(0.2);
          return K.glow | v7(0.42 + 0.56 * light);
        }
        const row = Math.floor(v / ROW + 60.32);
        const up = v / ROW + 60.32 - row; // 0 at the lower edge of a row of shingles
        const along = u / 0.42 + (row & 1) * 0.5 + 40 + shingles[row & 63] * 0.2;
        const i = Math.floor(along);
        const own = shingles[(row * 37 + i * 11) & 4095];
        const side = Math.min(along - i, 1 - along + i) * 0.42;
        const near = Math.hypot(Math.max(0, a - W), Math.max(0, b - H));
        const warm = smooth(0.42, 0.02, near) ** 1.5;
        let light = 0.4 + own * 0.2 + up * 0.06;
        if (each < 0.05) {
          const low = 0.05 + shingles[(row * 7 + i * 3) & 4095] * 0.05;
          if (up * ROW < line * 1.3) light += 0.24;
          else if (up > 1 - low / ROW) light -= 0.24;
          if (side < line * 0.6) light -= 0.22;
        } else light += (up - 0.5) * 0.12;
        if (v > RIDGE - 0.16) light = 0.72;
        // A soft warm spill: next to the frame it colours the shingles, further out only their edges.
        if (warm > 0.72 + own * 0.3) return K.dry | v7(0.2 + warm * 0.16 + light * 0.3);
        if (warm + (light > 0.6 ? 0.2 : 0) > 0.34 + own * 0.3) return K.wall | v7(light * 0.74 + warm * 0.08);
        return K.roof | v7(light);
      }
      const roof = [];
      const ROOFS = 8;
      for (let l = 0; l < ROOFS; l++) {
        later(l * 0.35, function* () {
          const each = 0.0072 * 1.6 ** l;
          const [u0, u1] = [Math.max(-HOUSE.y - HOUSE.eave, -each * 400), Math.min(HOUSE.y + HOUSE.eave, each * 400)];
          const [v0, v1] = [Math.max(EAVE, -each * 260), Math.min(RIDGE, each * 260)];
          const [wide, high] = [Math.ceil((u1 - u0) / each), Math.ceil((v1 - v0) / each)];
          const pixels = new Uint16Array(wide * high);
          for (let y = 0; y < high; y++) {
            for (let x = 0; x < wide; x++) pixels[y * wide + x] = roofAt(u0 + (x + 0.5) * each, v0 + (y + 0.5) * each, each);
            if (y % 50 === 49) yield;
          }
          roof[l] = { each, u0, v0, wide, high, pixels };
        });
      }
      function sleep(t) { // it breathes
        const now_ = Math.sin(t * 1.5) > 0 ? 1 : 0;
        if (now_ === breath) return;
        breath = now_;
        for (const { each, u0, v0, wide, pixels } of roof.slice(0, 3)) {
          const [i0, j0] = [Math.ceil((-0.35 - u0) / each), Math.ceil((-0.6 - v0) / each)];
          for (let j = j0; j < j0 + 0.3 / each; j++) for (let i = i0; i < i0 + 0.7 / each; i++) pixels[j * wide + i] = roofAt(u0 + (i + 0.5) * each, v0 + (j + 0.5) * each, each);
        }
      }
      // From the screen to a spot on the roof. Both are flat, so three numbers for each do it.
      function roofShade() {
        const [nx, nz] = [PS, PC]; // straight up from the roof
        const [ox, oy, oz] = [cam.x - WINDOW.x, cam.y - WINDOW.y, cam.z - WINDOW.z];
        const off = -(ox * nx + oz * nz);
        const three = (sx, sy) => {
          const [a, b] = [(sx - cam.cx) / cam.scale, (cam.cy - sy) / cam.scale + cam.shift];
          const [dx, dy, dz] = [cam.nx + cam.rx * a + cam.ux * b, cam.ny + cam.ry * a + cam.uy * b, cam.nz + cam.uz * b];
          const down = dx * nx + dz * nz;
          return [down, oy * down + off * dy, (oz * PS - ox * PC) * down + off * (dz * PS - dx * PC)];
        };
        const [[a, b, c], [a1, b1, c1], [a2, b2, c2]] = [three(0, 0), three(1, 0), three(0, 1)];
        let l = clamp(Math.round(Math.log(cam.far / F / 0.0072) / Math.log(1.6)), 0, ROOFS - 1);
        while (l > 0 && !roof[l]) l--;
        const { each, u0, v0, wide, high, pixels } = roof[l];
        const more = roof[l + 1] || roof[l];
        return (from, to, y, p) => {
          let s = a + (a2 - a) * y + (a1 - a) * from;
          let u = b + (b2 - b) * y + (b1 - b) * from;
          let v = c + (c2 - c) * y + (c1 - c) * from;
          for (let x = from; x < to; x++, p++, s += a1 - a, u += b1 - b, v += c1 - c) {
            const i = (u / s - u0) / each;
            const j = (v / s - v0) / each;
            if (i >= 0 && j >= 0 && i < wide && j < high) code[p] = pixels[(j | 0) * wide + (i | 0)];
            else {
              const i2 = clamp(((u / s - more.u0) / more.each) | 0, 0, more.wide - 1);
              const j2 = clamp(((v / s - more.v0) / more.each) | 0, 0, more.high - 1);
              code[p] = more.pixels[j2 * more.wide + i2];
            }
          }
        };
      }

      // ---- a house ------------------------------------------------------------
      // Every house has two walls we can see and a roof. Ours has more.
      function box(o, c) { // o: middle, half sizes, heights, which way it is turned
        const [s, k] = [Math.sin(o.turn), Math.cos(o.turn)];
        const P = (x, y, z) => [o.x + x * k - y * s, o.y + x * s + y * k, o.z + z];
        const [X, Y, W, R, E] = [o.wide, o.long, o.wall, o.ridge, o.eave || 0.3];
        const low = W - (E * (R - W)) / X;
        fill([P(X, -Y, 0), P(X, Y, 0), P(X, Y, W), P(X, -Y, W)], c.front);
        fill([P(-X, Y, 0), P(-X, -Y, 0), P(-X, -Y, W), P(-X, Y, W)], c.side);
        fill([P(-X, -Y, 0), P(X, -Y, 0), P(X, -Y, W), P(0, -Y, R), P(-X, -Y, W)], c.side);
        fill([P(X, Y, 0), P(-X, Y, 0), P(-X, Y, W), P(0, Y, R), P(X, Y, W)], c.dark);
        const [e, f] = [X + E, Y + E];
        fill([P(0, -f, R), P(0, f, R), P(-e, f, low), P(-e, -f, low)], c.back);
        fill([P(e, -f, low), P(e, f, low), P(0, f, R), P(0, -f, R)], c.roof);
        return P;
      }
      const OURS = { x: 0, y: 0, z: 0, wide: HOUSE.x, long: HOUSE.y, wall: HOUSE.wall, ridge: HOUSE.ridge, eave: HOUSE.eave, turn: 0 };
      function drawHouse(z) {
        const P = box(OURS, {
          front: K.wall | v7(0.4), side: K.wall | v7(0.27), dark: K.wall | v7(0.15),
          back: K.roof | v7(0.2), roof: z < 8 ? roofShade() : K.roof | v7(0.5),
        });
        if (z > 9) return;
        const X = HOUSE.x + 0.02;
        const near = z < 5.5;
        const rect = (y0, y1, z0, z1, c, x = X) => fill([P(x, y0, z0), P(x, y1, z0), P(x, y1, z1), P(x, y0, z1)], c);
        if (near) {
          for (let k = 1; k < 8; k++) bar(P(X, -HOUSE.y, k * 0.34), P(X, HOUSE.y, k * 0.34), K.wall | v7(0.3)); // boards
          rect(-HOUSE.y, HOUSE.y, 0, 0.28, K.roof | v7(0.2));
        }
        const pane = (y, half, low, high) => {
          rect(y - half - 0.12, y + half + 0.12, low - 0.12, high + 0.12, K.wall | v7(0.7));
          rect(y - half, y + half, low, high, K.glow | v7(0.8));
          if (!near) return;
          rect(y - half, y - half + 0.22, low, high, K.glow | v7(0.6)); // curtains
          rect(y + half - 0.22, y + half, low, high, K.glow | v7(0.6));
          bar(P(X, y, low), P(X, y, high), K.wall | v7(0.4), 0.05);
          bar(P(X, y - half, lerp(low, high, 0.62)), P(X, y + half, lerp(low, high, 0.62)), K.wall | v7(0.4), 0.05);
          rect(y - half - 0.15, y + half + 0.15, low - 0.38, low - 0.12, K.leaf | v7(0.55), X + 0.2); // flowers
          for (let k = -2; k <= 2; k++) bar(P(X + 0.2, y + k * 0.27, low - 0.1), P(X + 0.2, y + k * 0.27 + 0.08, low - 0.1), K.brass | v7(k & 1 ? 0.62 : 0.95), 0.08);
        };
        pane(-3, 0.62, 1.05, 2.15);
        pane(3.6, 0.62, 1.05, 2.15);
        rect(0.86, 1.94, 0, 2.25, K.wall | v7(0.7));
        rect(0.97, 1.83, 0, 2.14, K.brass | v7(0.42));
        rect(1.1, 1.7, 1.25, 1.95, K.glow | v7(0.72));
        rect(0.7, 2.1, 0, 0.2, K.wall | v7(0.5), X + 0.7);
        const [lx, ly, ld] = project(...P(X + 0.25, 2.35, 1.95)); // the lamp next to the door
        if (near) halo(lx, ly, (1.5 * cam.scale) / ld, 0.55, ld);
        rect(2.27, 2.43, 1.8, 2.05, K.glow | v7(0.98), X + 0.2);
        const block = (x0, x1, y0, y1, z0, z1, a, b, c) => {
          fill([P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), P(x1, y0, z1)], a);
          fill([P(x0, y0, z0), P(x1, y0, z0), P(x1, y0, z1), P(x0, y0, z1)], b);
          fill([P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)], c);
        };
        block(-0.5, 0.35, -3.9, -3, 5.4, 7.2, K.rock | v7(0.36), K.rock | v7(0.24), K.rock | v7(0.1)); // the chimney
        block(-0.6, 0.45, -4, -2.9, 7.2, 7.4, K.rock | v7(0.5), K.rock | v7(0.36), K.rock | v7(0.2));
        // The telescope looks out of a hatch.
        block(0.2, 1.1, 2.1, 3.1, 4.7, 5.7, K.wall | v7(0.34), K.wall | v7(0.22), K.glow | v7(0.62));
        const tube = (k) => P(0.65 + k * 0.5, 2.6 + k * 0.36, 5.45 + k * 0.85);
        const aside = (k, d) => { const [x, y, q] = tube(k); return [x, y + d, q]; };
        bar(tube(0), tube(2.3), K.brass | v7(0.5), 0.34);
        bar(aside(0, -0.12), aside(2.3, -0.12), K.brass | v7(0.66), 0.08);
        bar(tube(2.15), tube(2.6), K.brass | v7(0.86), 0.44);
        bar(tube(1.1), tube(1.2), K.brass | v7(0.86), 0.4);
      }
      // Lamps along the road, and somebody who is driving home.
      function drawRoad(z, t) {
        if (z < 3 || z > 9.5) return;
        const light = (x, y, up, size, c) => {
          const [sx, sy, d] = project(x, y, highAt(x, y, 0) + up);
          if (d < 4 || sx < -9 || sy < -9 || sx > w + 9 || sy > h + 9) return;
          const r = (size * cam.scale) / d;
          if (r > 1.6) halo(sx, sy, Math.min(r, 26), 0.6, d);
          for (let k = 0; k < clamp(r * 0.4, 1, 3); k++) put(sx + k, sy, c, d * 0.97);
        };
        for (let k = 20; k < road.length; k += 48) {
          const [x, y] = road[k];
          if (z < 6.5) bar([x, y + 1.5, highAt(x, y, 0)], [x, y + 1.5, highAt(x, y, 0) + 5], K.wall | v7(0.3), 0.1);
          light(x, y + 1.5, 5, 2.6, step("glow", 6));
        }
        const at_ = Math.round(clamp(118 - (t - 9) * 12, 4, road.length - 8)); // the car, in metres from the gate
        const [[x, y], [x1, y1]] = [road[at_], road[at_ - 4]];
        const n = Math.hypot(x1 - x, y1 - y) || 1;
        for (const s of [-1, 1]) light(x - ((y1 - y) / n) * s, y + ((x1 - x) / n) * s, 0.8, 1.6, step("glow", 7));
        for (const s of [-1, 1]) light(x - ((x1 - x) / n) * 4 - ((y1 - y) / n) * s, y - ((y1 - y) / n) * 4 + ((x1 - x) / n) * s, 0.9, 0.3, step("brass", 4));
      }
      // Smoke from the chimney, in slow round puffs.
      function drawSmoke(z, t) {
        if (z > 8) return;
        for (let k = 0; k < 9; k++) {
          const old = (t * 0.32 + k) % 9;
          const [x, y, d] = project(-0.1 - old * 0.35, -3.45 - old * 0.5 + Math.sin(old * 1.3 + k) * 0.25, 7.5 + old * 0.85);
          if (d < 1) return;
          const r = ((0.22 + old * 0.17) * cam.scale) / d;
          for (let j = Math.ceil(y - r); j <= y + r; j++) {
            for (let i = Math.ceil(x - r); i <= x + r; i++) {
              const q = Math.hypot(i - x, j - y) / r;
              if (q < 1 && chance(i, j) < (1 - q * 0.6) * (0.75 - old * 0.085)) put(i, j, K.wall | v7(0.42 + 0.2 * (1 - q) - old * 0.02), d);
            }
          }
        }
      }

      // ---- trees ---------------------------------------------------------------
      // Pictures in many sizes. The first is ours, the others stand around.
      const trees = [];
      function paintTree(high, seed) {
        const r = random(seed);
        const [wide, tall_] = [Math.ceil(high * 1.1), high];
        const pixels = new Uint16Array(wide * tall_).fill(65535);
        const set = (x, y, c) => {
          x |= 0;
          y |= 0;
          if (x >= 0 && y >= 0 && x < wide && y < tall_) pixels[y * wide + x] = c;
        };
        const s = high / 100;
        const mid = wide / 2;
        for (let y = 0; y < 60 * s; y++) { // the trunk
          const half = (2.6 + 3 * (1 - y / 60 / s) ** 5) * s;
          for (let x = -half; x <= half; x++) set(mid + x + Math.sin(y * 0.05 / s) * 1.5 * s, high - 1 - y, K.wall | v7(0.16 + 0.2 * (x / half < -0.3 ? 1 : 0)));
        }
        const puffs = Array.from({ length: 46 }, () => {
          const [a, d] = [r() * TAU, Math.sqrt(r())];
          return { x: Math.cos(a) * d * 36, y: 40 + Math.sin(a) * d * 24 - Math.abs(Math.cos(a) * d) * 6, r: 9 + r() * 7, z: r() };
        }).sort((a, b) => b.y - a.y + (a.z - b.z) * 12);
        for (const p of puffs) {
          const R = p.r * s;
          for (let y = -R; y <= R; y++) {
            for (let x = -R; x <= R; x++) {
              const d = Math.hypot(x, y) / R;
              const [gx, gy] = [Math.round(mid + p.x * s + x), Math.round(p.y * s + y)];
              const leaf = at(rough, gx * 9 / Math.max(1, s), gy * 9 / Math.max(1, s)) * 0.3;
              if (d + leaf > 0.95) continue;
              const light = 0.34 + (-x * 0.5 - y * 0.85) / R * 0.26 + leaf * 0.35 - (p.y - 30) * 0.004;
              set(gx, gy, K.leaf | v7(light));
            }
          }
        }
        return { wide, high: tall_, pixels };
      }
      const TREES = 4;
      for (let k = 0; k < TREES; k++) {
        trees[k] = [];
        for (let high = k ? 90 : 380, by = k ? 4 : 1; high > 3; high = Math.round(high / 1.35), by += 0.43) {
          const size = high;
          later(Math.min(by, 6) - 1, () => { trees[k].push(paintTree(size, 60 + k * 7)); trees[k].sort((a, b) => a.high - b.high); });
        }
      }
      function drawTree(k, x, y, z, metres) {
        const [sx, sy, d] = project(x, y, z);
        if (d < 1) return;
        const size = (metres * cam.scale) / d;
        const list = trees[k];
        if (!list.length || size < 2) return;
        let t = list[0];
        for (const one of list) if (Math.abs(Math.log(one.high / size)) < Math.abs(Math.log(t.high / size))) t = one;
        const s = t.high / size;
        const [wide, high] = [Math.round(t.wide / s), Math.round(size)];
        const [x0, y0] = [Math.round(sx - wide / 2), Math.round(sy - high)];
        for (let j = Math.max(0, -y0); j < Math.min(high, h - y0); j++) {
          const row = Math.min(t.high - 1, (j * s) | 0) * t.wide;
          for (let i = Math.max(0, -x0); i < Math.min(wide, w - x0); i++) {
            const c = t.pixels[row + Math.min(t.wide - 1, (i * s) | 0)];
            const p = (y0 + j) * w + x0 + i;
            if (c === 65535 || deep[p] < d * 0.9) continue;
            code[p] = c;
            deep[p] = d;
          }
        }
      }

      // Who else lives here: houses and trees on the slopes.
      const things = [];
      {
        const r = random(8);
        for (let i = 0; i < 900 && things.length < 330; i++) {
          const far = 34 + 640 * r() ** 1.5;
          const a = r() * TAU;
          const [x, y] = [Math.sin(a) * far, Math.cos(a) * far];
          const house = far > 60 && r() < 0.42;
          if (x > 0 && Math.abs(y) < 14 + x * 0.3 && house) continue; // nobody stands in front
          if (things.some((o) => Math.hypot(o.x - x, o.y - y) < (house && o.house ? 24 : 9))) continue;
          const z = highAt(x, y, 0);
          things.push(house
            ? { house, x, y, z, wide: 3.2 + r(), long: 4 + r() * 2, wall: 2.8 + r() * 2.4, turn: a + r() * 0.4 - 0.2 + (r() < 0.5 ? 0 : TAU / 4), lit: r() < 0.7, tone: r() }
            : { x, y, z, k: 1 + ((r() * 3) | 0), metres: 5 + r() * 7 });
        }
        for (let i = 0; i < 230; i++) { // trees and bushes on the side we fly away to
          const [far, a] = [70 + 900 * r() ** 1.3, ((60 + 80 * r()) * TAU) / 360];
          const [x, y] = [Math.sin(a) * far, Math.cos(a) * far];
          if ((i % 2 === 0 && Math.abs(Math.sin(a - 1.728)) * far < 28) || road.some((p) => Math.hypot(p[0] - x, p[1] - y) < 7)) continue;
          things.push({ x, y, z: highAt(x, y, 0), k: 1 + ((r() * 3) | 0), metres: i % 2 ? 1.2 + r() * 2 : 7 + r() * 8 });
        }
        things.push({ ours: true, x: 0, y: 0 }, { x: -1.5, y: -11.5, z: 0, k: 0, metres: 16 });
        for (const [x, y, m] of [[9, 9, 2.2], [13, 7.5, 1.8], [-7, 8, 6], [7, -8.5, 1.6], [-9, 1, 5], [15, -10, 2.4]]) things.push({ x, y, z: 0, k: 2, metres: m });
      }
      function drawThings(z) {
        for (const o of things) o.d = (o.x - cam.x) * cam.nx + (o.y - cam.y) * cam.ny;
        things.sort((a, b) => b.d - a.d);
        const small = F / cam.far; // pixels for a metre
        for (const o of things) {
          if (o.d < 1.5) continue;
          if (o.ours) {
            drawHouse(z);
            continue;
          }
          if (z < 2) { if (o.metres !== 16) continue; }
          const q = project(o.x, o.y, o.z + 3);
          if (q[0] < -80 || q[0] > w + 80 || q[1] < -80 || q[1] > h + 80) continue;
          if (!o.house) {
            drawTree(o.k, o.x, o.y, o.z, o.metres);
            continue;
          }
          const [ix, iy] = [Math.round(q[0]), Math.round(q[1])];
          if (ix >= 0 && iy >= 0 && ix < w && iy < h && deep[iy * w + ix] < o.d * 0.93) continue;
          const v = 0.2 + o.tone * 0.12;
          const P = box({ ...o, ridge: o.wall + 2.4 }, { front: K.wall | v7(v + 0.08), side: K.wall | v7(v), dark: K.wall | v7(v - 0.06), back: K.roof | v7(0.26), roof: K.roof | v7(0.38 + o.tone * 0.12) });
          if (!o.lit || small < 0.25) continue;
          for (const y of [-0.5, 0.45]) {
            const X = o.wide + 0.02;
            fill([P(X, y * o.long - 0.55, 1), P(X, y * o.long + 0.55, 1), P(X, y * o.long + 0.55, 2.2), P(X, y * o.long - 0.55, 2.2)], K.glow | v7(0.72));
            fill([P(y * o.wide - 0.5, -o.long - 0.02, 1), P(y * o.wide + 0.5, -o.long - 0.02, 1), P(y * o.wide + 0.5, -o.long - 0.02, 2.2), P(y * o.wide - 0.5, -o.long - 0.02, 2.2)], K.glow | v7(0.62));
          }
        }
      }

      // ---- lamps -----------------------------------------------------------------
      // Points that stay where they are. Every group is right for its own distance: when a
      // group gets too crowded it thins out, and the next one, for twice as far, has come.
      const groups = [];
      const HUES = [5, 5, 4, 6, 3, 5].map((i) => step("glow", i)).concat(step("snow", 6));
      const addLamp = (g, x, y, z, luck, hue) => {
        const k = g.n++;
        g.x[k] = x;
        g.y[k] = y;
        g.z[k] = z;
        g.luck[k] = luck;
        g.hue[k] = hue;
      };
      for (let g = 0; g < 17; g++) {
        later(Math.max(1.5, g - 4.4), function* () {
          const r = random(100 + g);
          const pixel = 0.5 * 2 ** g; // metres
          const many = g < 3 ? 700 : 2600;
          const out = { pixel, n: 0, x: new Float64Array(many + 900), y: new Float64Array(many + 900), z: new Float32Array(many + 900), luck: new Float32Array(many + 900), hue: new Uint16Array(many + 900) };
          // Streets, about as wide apart as looks good from there. Most lamps stand along them.
          const block = pixel * (g < 6 ? 26 : 17);
          for (let i = 0; i < many * 12 && out.n < many; i++) {
            if (i % 4000 === 3999) yield;
            const far = pixel * 640 * Math.sqrt(r());
            const a = r() * TAU;
            let [x, y] = [Math.sin(a) * far, Math.cos(a) * far];
            const [u, v] = [x * 0.95 + y * 0.31, y * 0.95 - x * 0.31];
            const luck = r();
            const bend = at(rough, x / block / 2, y / block / 2) * 0.4;
            const [us, vs] = g > 10 ? [u, v] : luck < 0.38 ? [(Math.round(u / block + bend) - bend) * block, v] : luck < 0.8 ? [u, (Math.round(v / block + bend) - bend) * block] : [u, v];
            [x, y] = [us * 0.95 - vs * 0.31, vs * 0.95 + us * 0.31];
            if (far < 60) continue;
            const c = crowd(x, y) * smooth(60, 900, far) - (g < 13 ? smooth(15, 100, hillsAt(x, y)) * 0.45 : 0);
            const road = g > 10 ? 1.5 - 7 * Math.abs(at(rough, x / pixel / 5, y / pixel / 5)) : 1; // from far away, they follow the big roads
            if (r() > (g > 10 ? c ** 1.2 * 2.2 * Math.max(0.12, road) : c ** 1.7 * 1.5) || !isLand(x, y)) continue;
            addLamp(out, x, y, g < 13 ? highAt(x, y, 0) + 3 : 0, r(), HUES[(r() * HUES.length) | 0]);
          }
          if (g > 4 && g < 14) for (const b of bridges) for (const [i, p] of b.lamps.entries()) if (i % Math.ceil((pixel * 3) / b.gap) === 0 && out.n < out.x.length) addLamp(out, ...p, 0, b.hue);
          if (g > 3 && g < 12) for (const [i, p] of towers.entries()) if (i % 3 >= g - 9 && out.n < out.x.length) addLamp(out, ...p, r() * 0.9, HUES[i % 5]);
          groups[g] = out;
        });
      }
      // The bridges, and the high houses of the city on the other side of the Bay.
      const bridges = [
        [[37.8265, -122.3], [37.819, -122.345], [37.81, -122.365]], [[37.809, -122.366], [37.7865, -122.389]],
        [[37.8335, -122.4795], [37.808, -122.4765]], [[37.9335, -122.41], [37.942, -122.48]], [[37.567, -122.27], [37.622, -122.13]],
      ].map((ends, i) => {
        const b = { ends: ends.map(([lat, lon]) => spotOf(lat, lon)), lamps: [], gap: 30, hue: step("glow", i === 2 ? 4 : 6), hung: i === 1 || i === 2 };
        for (let k = 1; k < b.ends.length; k++) {
          const [[x0, y0], [x1, y1]] = [b.ends[k - 1], b.ends[k]];
          const n = Math.round(Math.hypot(x1 - x0, y1 - y0) / b.gap);
          for (let j = 0; j < n; j++) b.lamps.push([lerp(x0, x1, j / n), lerp(y0, y1, j / n), SEA + 26]);
        }
        return b;
      });
      const towers = [];
      {
        const r = random(5);
        for (let i = 0; i < 54; i++) {
          const [x, y] = spotOf(37.7915 + (r() + r() - 1) * 0.009, -122.4 + (r() + r() - 1) * 0.011);
          for (let k = 3; k < 22 + 110 * r() ** 2; k += 9) towers.push([x, y, SEA + 3 + k]);
        }
      }
      function drawBridges(z) {
        if (z < 4 || z > 12) return;
        for (const { ends, hung } of bridges) {
          for (let i = 1; i < ends.length; i++) {
            const [[x0, y0], [x1, y1]] = [ends[i - 1], ends[i]];
            const spot = (k, up) => [lerp(x0, x1, k), lerp(y0, y1, k), SEA + up];
            bar(spot(0, 24), spot(1, 24), K.wall | v7(0.42), 5);
            if (!hung) continue;
            for (const k of [0.24, 0.76]) bar(spot(k, 0), spot(k, 92), K.wall | v7(0.5), 7);
            for (let k = 0; k < 24; k++) { // the cables hang from one to the other
              const sag = (q) => 24 + 66 * (Math.abs(q - 0.5) < 0.26 ? ((q - 0.5) / 0.26) ** 2 : Math.max(0, 1 - (Math.abs(q - 0.5) - 0.26) / 0.24));
              bar(spot(k / 24, sag(k / 24)), spot((k + 1) / 24, sag((k + 1) / 24)), K.wall | v7(0.4));
            }
          }
        }
      }
      const isLand = (x, y) => { // asks the map that is just large enough
        const l = clamp(Math.ceil(Math.log2(Math.max(Math.abs(x), Math.abs(y), 1) / (SIZE / 2 - 2) / TEXEL)), 0, MAPS - 1);
        const map = maps[l] || maps.find(Boolean);
        if (!map) return false;
        return map.kind[((y / map.each + map.half) | 0) * map.n + ((x / map.each + map.half) | 0)] >= 32;
      };
      const SEA_ROW = K.sea >> 7;
      function drawLamps(z, sun) {
        const { x: X, y: Y, z: Z, nx, ny, nz, scale, cx, cy, shift } = cam;
        const globe = z > GLOBE[0] + 0.3;
        for (const g of groups) {
          if (!g) continue;
          const each = 1 / (g.pixel * scale);
          for (let i = 0; i < g.n; i++) {
            let x = g.x[i];
            let y = g.y[i];
            let up = g.z[i];
            if (globe) { // back from the map onto the globe
              const k2 = (x * x + y * y) / (EARTH * EARTH);
              const c = 1 - k2 / 2;
              const k = Math.sqrt((1 + c) / 2);
              x *= k;
              y *= k;
              up = SEA + (c - 1) * EARTH;
              if ((x * sun[0] + y * sun[1] + (up + EARTH) * sun[2]) / EARTH > -0.03) continue;
              if (x * (X - x) + y * (Y - y) + (up + EARTH) * (Z - up) < 0) continue;
            }
            const dx = x - X;
            const dy = y - Y;
            const dz = up - Z;
            const d = dx * nx + dy * ny + dz * nz;
            const q = d * each;
            if (q < 0.5 || q > 2.4) continue;
            const much = q < 1 ? (q - 0.5) * 2 : (2.4 - q) / 1.4;
            if (g.luck[i] > much) continue;
            const sx = Math.round(cx + (scale * (dx * cam.rx + dy * cam.ry)) / d);
            let sy = Math.round(cy - scale * ((dx * cam.ux + dy * cam.uy + dz * cam.uz) / d - shift));
            if (!globe) sy = Math.round(sy + ((d * d) / (2 * EARTH)) * (scale / d));
            if (sx < 0 || sy < 0 || sx >= w || sy >= h) continue;
            const p = sy * w + sx;
            if (deep[p] < d * 0.9) continue;
            code[p] = g.hue[i];
            // It is reflected in the water in front of it.
            if (!globe) for (let k = 1, below = p + w; k < 9 && below < code.length && code[below] >> 7 === SEA_ROW; k++, below += w) if (k & 1 || k < 4) code[below] = K.glow | (62 - k * 5);
          }
        }
      }

      // ---- stars ---------------------------------------------------------------
      const sky = random(44);
      const stars = Array.from({ length: Math.round((w * h) / 560) }, () => ({ x: (sky() * w) | 0, y: (sky() * h) | 0, c: step("snow", 2 + ((sky() ** 3 * 6) | 0)), quick: 0.4 + sky() * 1.4, turn: sky() * TAU }));
      function drawStars(t, much) {
        for (const [i, s] of stars.entries()) {
          if (i / stars.length > much) break;
          const p = s.y * w + s.x;
          if (deep[p] < INF || code[p] > 40) continue;
          code[p] = Math.sin(t * s.quick + s.turn) > -0.75 ? s.c : step("snow", 2);
        }
      }

      // ---- balls in space --------------------------------------------------------
      const DISC = 384;
      const discs = {};
      // A picture of the side we see: paint(x, y, z) for a spot on a ball with radius 1.
      const disc = (name, by, paint, more) => later(by, function* () {
        const out = new Float32Array(DISC * DISC);
        for (let j = 0; j < DISC; j++) {
          for (let i = 0; i < DISC; i++) {
            const [x, y] = [((i + 0.5) / DISC) * 2 - 1, 1 - ((j + 0.5) / DISC) * 2];
            out[j * DISC + i] = paint(x, y, Math.sqrt(Math.max(0, 1 - x * x - y * y)));
          }
          if (j % 32 === 31) yield;
        }
        if (more) yield* more(out);
        discs[name] = out;
      });
      function ball(cx, cy, r, name, row, light, soft = 0.1) {
        const tex = discs[name];
        if (!tex) return;
        const [lx, ly, lz] = light;
        for (let y = Math.max(0, Math.ceil(cy - r)); y <= Math.min(h - 1, cy + r); y++) {
          const b = (cy - y) / r;
          const wide = Math.sqrt(Math.max(0, 1 - b * b)) * r;
          const j = Math.min(DISC - 1, ((1 - b) * DISC / 2) | 0) * DISC;
          for (let x = Math.max(0, Math.ceil(cx - wide)); x <= Math.min(w - 1, cx + wide); x++) {
            const a = (x - cx) / r;
            const c = Math.sqrt(Math.max(0, 1 - a * a - b * b));
            const day = clamp((a * lx + b * ly + c * lz + soft * 0.4) / (0.55 + soft)) ** 0.75;
            code[y * w + x] = day > 0 ? row | v7(day * tex[j + Math.min(DISC - 1, ((a + 1) * DISC / 2) | 0)]) : 0;
          }
        }
      }
      // Where things pass by: at which z, how big then, how fast that shrinks, where, and how fast
      // that comes to the middle. In pixels of a window that is 300 high.
      const pass = ({ z: z0, r, shrink, x, y, pull, tallX = x, tallY = y }, z) => {
        const k = 2 ** ((z0 - z) * (z < z0 ? shrink : pull)) * U;
        return [cam.cx + (tall ? tallX : x) * k, cam.cy + (tall ? tallY : y) * k, r * U * 2 ** ((z0 - z) * shrink)];
      };
      const MOON = { z: 22.9, r: 118, shrink: 1.05, x: -150, y: 92, pull: 0.62, tallX: -46, tallY: 160 };
      const MARS = { z: 26.6, r: 46, shrink: 1, x: 150, y: 74, pull: 0.8, tallX: 60, tallY: 120 };
      const JUPITER = { z: 30, r: 112, shrink: 0.95, x: 132, y: -66, pull: 0.85, tallX: 60, tallY: -140 };
      const SATURN = { z: 33.2, r: 52, shrink: 0.9, x: -136, y: 50, pull: 0.72, tallX: -30, tallY: 130 };
      const VOYAGER = { z: 36.2, r: 50, shrink: 0.85, x: -92, y: 46, pull: 0.7, tallX: -40, tallY: 90 };

      const SEAS = [[-0.25, 0.45, 0.32, 0.26], [0.22, 0.42, 0.2, 0.17], [0.42, 0.14, 0.26, 0.17], [0.62, 0.32, 0.11, 0.09], [-0.52, 0.12, 0.28, 0.42], [-0.2, -0.32, 0.22, 0.15], [0.62, -0.05, 0.15, 0.17], [-0.55, -0.35, 0.12, 0.1]];
      disc("moon", 21, (x, y, z) => {
        const wild = at(rough, x * 60 + 100, y * 60 + 100);
        let v = 0.8 + wild * 0.05;
        for (const [a, b, c, d] of SEAS) v = Math.min(v, lerp(0.5, 0.8, smooth(0.75, 1.15, Math.hypot((x - a) / c, (y - b) / d) + wild * 0.3)) + wild * 0.05);
        return v;
      }, function* (out) {
        const r = random(31);
        for (let i = 0; i < 900; i++) {
          const [turn, d] = [r() * TAU, Math.sqrt(r()) * 0.985];
          const [cx, cy, size] = [Math.cos(turn) * d, Math.sin(turn) * d, 0.008 + 0.012 * r() + 0.085 * r() ** 9];
          const flat = Math.sqrt(1 - d * d); // towards the edge we see them from the side
          const reach = Math.ceil(size * 1.5 * DISC / 2);
          const [i0, j0] = [((cx + 1) * DISC) / 2, ((1 - cy) * DISC) / 2];
          for (let j = -reach; j <= reach; j++) {
            for (let k = -reach; k <= reach; k++) {
              const [x, y] = [k / size / (DISC / 2), -j / size / (DISC / 2)];
              const along = (x * cx + y * cy) / (d || 1);
              const side = (y * cx - x * cy) / (d || 1);
              const q = Math.hypot(along / flat, side);
              const [u, v] = [(i0 + k) | 0, (j0 + j) | 0];
              if (q > 1.4 || u < 0 || v < 0 || u >= DISC || v >= DISC) continue;
              // The light comes from the right: the far wall is lit, the near one is dark.
              const deep_ = Math.min(1, size * 40);
              out[v * DISC + u] += q < 0.86 ? (-x * 0.34 - 0.04) * deep_ : q < 1.1 ? 0.09 * deep_ : 0.03 * (1.4 - q);
            }
          }
          if (i % 90 === 89) yield;
        }
      });
      disc("mars", 25, (x, y) => {
        const a = at(rough, x * 40 + 10, y * 46 + 40);
        const dark = smooth(0.1, 0.5, a + 0.35 - Math.abs(y + 0.25) * 1.3);
        return Math.hypot(x * 0.8, y - 0.97) + a * 0.06 < 0.2 ? 1.1 : 0.74 - dark * 0.3 + at(rough, x * 120, y * 120) * 0.05;
      });
      disc("jupiter", 28, (x, y, z) => {
        const lat = Math.asin(clamp(y * 0.995 + x * 0.06, -1, 1));
        const lon = Math.atan2(x, z);
        const swirl = at(rough, lon * 34 + 7, lat * 90 + 9) * 0.045 + at(rough, lon * 90, lat * 190) * 0.02;
        const l = lat + swirl * 0.8;
        let v = 0.76 + 0.1 * Math.sin(l * 26);
        for (const [mid, wide, much] of [[0.24, 0.1, 0.36], [-0.2, 0.11, 0.3], [0.52, 0.035, 0.16], [-0.5, 0.04, 0.16], [0.9, 0.2, 0.2], [-0.95, 0.24, 0.24]]) v -= much * smooth(wide * 1.25, wide * 0.7, Math.abs(l - mid));
        const spot = ((lon - 0.34) / 0.23) ** 2 + ((lat + 0.36) / 0.115) ** 2;
        if (spot < 1.5) v = spot < 1 ? 0.48 + 0.1 * Math.cos(spot * 5) : 0.94;
        return clamp(v + swirl, 0, 1);
      });
      // Who stands on the Moon and looks at us: `o` light edge, `w` suit, `g` visor, `k` dark, `m` metal.
      const FIGURES = [
        ["..www..", ".wwggk.", ".wwggk.", "kwwwww.", "kkwwwww", "kkwwww.", ".wwkww.", ".ww.ww.", ".kk.kk."],
        [".ww.", ".wg.", "kwww", "kww.", ".w.w"], ["w", "w", "w"], ["w"],
      ];
      const ROVERS = [
        ["......mm..", ".......m..", ".wg....m..", "kww..m.m..", "mmmmmmmmmm", "kkm....mkk", "kk......kk"],
        ["....m", "wg..m", "mmmmm", "k...k"], ["w.m", "mmm"], ["m"],
      ];
      const SUIT = { w: step("snow", 6), g: step("glow", 5), k: step("moon", 3), m: step("moon", 6) };
      function drawFigures(x, y, r, t) {
        const i = r > 88 * U ? 0 : r > 46 * U ? 1 : r > 22 * U ? 2 : r > 11 * U ? 3 : 4;
        for (const [list, turn] of [[FIGURES, 0.2], [ROVERS, -0.12 - (t - 24) * 0.02]]) {
          const rows = list[i] || [];
          const [fx, fy] = [Math.round(x + r * Math.sin(turn)), Math.round(y - r * Math.cos(turn))];
          rows.forEach((row, j) => [...row].forEach((c, k) => SUIT[c] && put(fx + k - (row.length >> 1), fy - rows.length + j + 1, SUIT[c], 0)));
        }
      }
      disc("saturn", 32, (x, y) => 0.8 + 0.06 * Math.sin(y * 34) + 0.05 * Math.sin(y * 11 + 1));
      disc("rock", 26, (x, y) => 0.6 + at(rough, x * 50, y * 50) * 0.22);

      const RINGS_AT = [[1.24, 1.5, 0.16], [1.53, 1.95, 0.72], [1.95, 1.97, 0.4], [2.03, 2.21, 0.5], [2.225, 2.27, 0.42]]; // from, to, how bright
      function drawSaturn(z, light) {
        const [cx, cy, r] = pass(SATURN, z);
        if (cx + r * 3 < 0 || r > 260 || r < 0.6) return;
        const [open, lean] = [0.24, -0.3]; // how far we see into the rings, and how they lie
        const [s, c] = [Math.sin(lean), Math.cos(lean)];
        const far = r * 2.3;
        const ringAt = (x, y, front) => {
          const [a, b] = [(x * c - y * s) / r, ((x * s + y * c) / r) / open];
          if (front !== b > 0) return;
          const d = Math.hypot(a, b);
          if (d < 1.2 || d > 2.3) return;
          for (const [from, to, much] of RINGS_AT) {
            if (d < from || d >= to) continue;
            // The ball throws its shadow on them, away from the light.
            const [ux, uy] = [-light[0], light[1] / open];
            const n = Math.hypot(ux, uy);
            const along = (a * ux + b * uy) / n;
            const across = Math.abs(a * uy - b * ux) / n;
            if (along > 0 && across < 0.98) return K.saturn | v7(0.05);
            const grain = 0.1 * Math.sin(d * 57) + 0.07 * Math.sin(d * 131);
            return K.saturn | v7((much + grain * much) * (0.95 + 0.3 * smooth(-1.6, 1.8, a)));
          }
        };
        const rows = [Math.max(0, Math.floor(cy - far)), Math.min(h - 1, Math.ceil(cy + far))];
        for (const front of [false, true]) {
          for (let y = rows[0]; y <= rows[1]; y++) {
            for (let x = Math.max(0, Math.floor(cx - far)); x <= Math.min(w - 1, cx + far); x++) {
              const q = ringAt(x - cx, y - cy, front);
              if (q) code[y * w + x] = q;
            }
          }
          if (!front) ball(cx, cy, r * 0.97, "saturn", K.saturn, light, 0.05);
        }
      }

      const stones = random(77);
      const ROCKS = Array.from({ length: 34 }, () => {
        const a = stones() * TAU;
        const near = stones();
        return { z: 28 + stones() * 2.6, r: 2 + near ** 3 * 17, shrink: 1, x: Math.cos(a) * 260, y: Math.sin(a) * 170, pull: 1.15, turn: stones() * TAU, long: 1.2 + stones() * 0.6, bump: stones() * 200 };
      });
      function drawRocks(z, t, light) {
        for (const o of ROCKS) {
          if (z < o.z - 0.9 || z > o.z + 5) continue;
          const [cx, cy, r] = pass(o, z);
          if (r < 0.45) continue;
          if (r < 1.2) {
            put(cx, cy, step("rock", 5), 1);
            continue;
          }
          const a0 = o.turn + t * 0.25;
          const [s, c] = [Math.sin(a0), Math.cos(a0)];
          const far = Math.ceil(r * o.long);
          for (let y = -far; y <= far; y++) {
            for (let x = -far; x <= far; x++) {
              const [a, b] = [(x * c + y * s) / r / o.long, (-x * s + y * c) / r];
              const lump = 1 + at(rough, o.bump + Math.atan2(b, a) * 14, o.bump) * 0.2;
              const q = (a * a + b * b) / lump / lump;
              if (q >= 1) continue;
              const n = Math.sqrt(1 - q);
              const [nx, ny] = [a * c - b * s, a * s + b * c];
              const v = clamp(nx * light[0] - ny * light[1] + n * light[2] * 0.7 + 0.05) * (0.8 + at(rough, a * 22 + o.bump, b * 22) * 0.4);
              const [sx, sy] = [Math.round(cx + x), Math.round(cy + y)];
              if (sx >= 0 && sy >= 0 && sx < w && sy < h) code[sy * w + sx] = K.dry | v7(0.04 + v * 0.8);
            }
          }
        }
      }

      // Voyager 1. It turns its camera while it passes.
      function drawVoyager(z, t) {
        if (z < VOYAGER.z - 2.2 || z > VOYAGER.z + 6) return;
        const [cx, cy, r] = pass(VOYAGER, z);
        if (r < 0.5) return;
        const s = r / 40;
        const M = (v) => K.metal | v7(v);
        const L = (x0, y0, x1, y1, v, wide = 1) => streak(cx + x0 * s, cy + y0 * s, cx + x1 * s, cy + y1 * s, M(v), 1, Math.max(1, Math.round(wide * s)));
        deep.fill(INF);
        L(0, 6, -92, 34, 0.5); // the long mast
        L(2, 6, 34, 26, 0.45, 2); // what gives it power
        for (let i = 0; i < 3; i++) L(22 + i * 7, 19 + i * 4, 27 + i * 7, 22 + i * 4, 0.3, 5);
        L(6, 2, 38, -16, 0.5, 1.5); // the arm with the cameras
        L(-10, 6, 11, 8, 0.42, 9);
        for (let y = 0; y < 9 * s; y++) for (let x = -11 * s; x < 11 * s; x++) put(cx + x, cy + 3 * s + y, M(0.28 + 0.3 * (x / s > 4) + 0.12 * ((x / s + 11) % 5.5 < 1)), 1);
        // The dish looks home.
        for (let y = -20 * s; y <= 20 * s; y++) {
          for (let x = -23 * s; x <= 23 * s; x++) {
            const [a, b] = [x / 22 / s, y / 13 / s];
            const q = a * a + b * b;
            if (q > 1) continue;
            const v = q > 0.86 ? 0.98 : 0.86 - 0.3 * clamp(0.5 - a * 0.5 + b * 0.3) - (Math.hypot(a - 0.05, b + 0.1) < 0.18 ? 0.3 : 0);
            put(cx + x, cy - 6 * s + y, M(v), 1);
          }
        }
        L(-12, -8, 1, -20, 0.6);
        L(13, -8, 1, -20, 0.5);
        const turn = lerp(-0.9, 2.6, smooth(VOYAGER.z + 0.2, VOYAGER.z + 2.4, z));
        const [ax, ay] = [Math.cos(turn), Math.sin(turn)];
        for (let k = -6; k <= 7; k += 0.5) for (let j = -3; j <= 3; j += 0.5) put(cx + (38 + ax * k - ay * j) * s, cy + (-16 + ay * k + ax * j) * s, M(k > 6 ? 0.98 : j < -1 ? 0.75 : 0.45), 1);
      }

      // ---- the famous picture ------------------------------------------------------
      // Sunlight that got into the camera lies across it in wide bands. They run just like the
      // sunbeam in the attic.
      const beam = tall ? [-0.4, 0.917] : [-0.79, 0.613];
      const BANDS = [[-54, 8, 0.36], [-27, 6, 0.3], [0, 6.5, 0.66], [17, 4, 0.1], [37, 9, 0.42], [70, 10, 0.26]]; // where, how wide, how bright. The dot is in the one at 0
      const grain = new Float32Array(4096).map((_, i) => shingles[(i * 7 + 13) & 4095] - 0.5);
      const profile = new Float32Array(2048); // how light it is across the bands, in steps of an eighth
      for (let i = 0; i < 2048; i++) {
        profile[i] = 0.16;
        for (const [mid, wide, light] of BANDS) profile[i] += light * Math.exp(-(((i / 8 - 128 - mid) / wide) ** 2));
      }
      function drawBands(much, size, warm) {
        const rough_ = 0.13 * (1 - warm);
        const [ds, dl] = [(beam[1] / size) * 8, (-beam[0] / size) * 0.006];
        for (let y = 0, p = 0; y < h; y++) {
          let s = ((-cam.cx * beam[1] - (y - cam.cy) * beam[0]) / size + 128) * 8;
          let fall = 1 - ((-cam.cx * beam[0] + (y - cam.cy) * beam[1]) / size) * 0.006;
          for (let x = 0; x < w; x++, p++, s += ds, fall += dl) {
            if (much < 1 && BAYER[((y & 7) << 3) | (x & 7)] >= much) continue;
            const v = profile[s < 0 ? 0 : s > 2047 ? 2047 : s | 0] * fall + grain[(x * 31 + y * 57 + ((x * y) >> 3)) & 4095] * rough_;
            code[p] = K.scatter | (v <= 0 ? 0 : v >= 1 ? 127 : (v * 127) | 0);
          }
        }
      }

      // Dust in the light. The large ones are close to the eye, and not sharp.
      const motes = Array.from({ length: 130 }, () => {
        const near = sky() ** 3;
        return { x: (sky() - 0.5) * 150, y: (sky() - 0.5) * 150, near, r: 0.5 + near * 4.2, come: sky(), turn: sky() * TAU, quick: 0.3 + sky() };
      });
      function drawMotes(t, size) {
        const [come, gone] = [smooth(TURN - 0.4, TURN + 4.5, t), smooth(1, 2.4, size)];
        const ink = inks[(K.scatter | 127) << 6];
        const flow = t - TURN;
        for (const m of motes) {
          if (m.come > come * 1.02 || m.come > gone * 1.4) continue;
          const close = (0.55 + m.near * 1.5) * size ** (0.85 + m.near * 0.5);
          const x = Math.round(cam.cx + (m.x + flow * (0.5 + m.near) - Math.sin(t * 0.4 * m.quick + m.turn) * 1.4) * close);
          const y = Math.round(cam.cy + (m.y + flow * 0.45 + Math.sin(t * 0.33 * m.quick + m.turn * 3) * 1.2) * close);
          const much = clamp((come * 1.3 - m.come) * 4) * (0.62 + 0.38 * Math.sin(t * m.quick + m.turn)) * (m.near > 0.2 ? 0.5 : 1);
          const r = Math.max(0, m.r * Math.min(1.4, size / 4));
          const n = Math.ceil(r);
          for (let j = -n; j <= n; j++) {
            for (let i = -n; i <= n; i++) {
              if (x + i < 0 || y + j < 0 || x + i >= w || y + j >= h || i * i + j * j > r * r + 0.3) continue;
              if (chance(x + i, y + j) < much) data[(y + j) * w + x + i] = ink;
            }
          }
        }
      }

      // ---- back in the attic ---------------------------------------------------------
      // The attic is drawn bigger from its own pixels. Where it is smooth, every pixel takes one
      // near by that has the same place in the pattern of dots. So the pattern stays fine, and
      // only things with edges get coarse.
      const copy = document.createElement("canvas");
      [copy.width, copy.height] = [w, h];
      const grab = copy.getContext("2d", { willReadFrequently: true });
      let room = null;
      let looked = -1;
      const [col, col8, off] = [new Int16Array(w), new Int16Array(w), new Float32Array(w)];
      const apart = (a, b) => Math.abs((a & 255) - (b & 255)) + Math.abs(((a >> 8) & 255) - ((b >> 8) & 255)) + Math.abs(((a >> 16) & 255) - ((b >> 16) & 255));
      const bright = (c) => (c & 255) + ((c >> 8) & 255);
      let warmest = WARM.map(hex); // the colours of the light around the dot
      function peek(t) {
        if (room && t >= looked && t - looked < 0.06) return;
        grab.drawImage(attic, 0, 0);
        room = new Uint32Array(grab.getImageData(0, 0, w, h).data.buffer);
        if (looked < 0) {
          const some = [];
          const reach = Math.round(h / 7);
          for (let y = Math.max(0, dot[1] - reach); y < Math.min(h, dot[1] + reach); y++) for (let x = Math.max(0, dot[0] - reach); x < Math.min(w, dot[0] + reach); x++) {
            const c = room[y * w + x];
            const [red, green, blue] = [c & 255, (c >> 8) & 255, (c >> 16) & 255];
            if (red >= green && red > blue && green > red * 0.76) some.push(c); // only the light: no sky, no shadows, no marbles
          }
          if (!some.length) some.push(room[dot[1] * w + dot[0]]);
          some.sort((a, b) => bright(a) - bright(b));
          warmest = WARM.map((_, i) => some[Math.floor(lerp(0.04, 0.93, i / (WARM.length - 1)) * some.length)]).map((c) => [c & 255, (c >> 8) & 255, (c >> 16) & 255]);
        }
        looked = t;
      }
      function drawAttic(t, size, much) {
        const wide = Math.hypot(w, h) * 0.62;
        const near8 = (i, x, last) => { // the pixel closest to i with the place of x in the pattern
          const k = i + ((x - i + 4) & 7) - 4;
          return k < 0 ? k + 8 : k > last ? k - 8 : k;
        };
        for (let x = 0; x < w; x++) {
          const u = clamp(dot[0] + (x - cam.cx) / size, 0, w - 1);
          col[x] = Math.round(u);
          col8[x] = near8(col[x], x, w - 1);
          off[x] = Math.abs(u - col[x]) * size;
        }
        const aside = size > 1.35 ? 13 : 0; // as long as it is large we draw the dot ourselves
        const jump = Math.round(beam[1] * 3) * 8 * w + Math.round(beam[0] * 3) * 8;
        for (let y = 0, p = 0; y < h; y++) {
          const v = clamp(dot[1] + (y - cam.cy) / size, 0, h - 1);
          const j = Math.round(v);
          const [row, row8] = [j * w, near8(j, y, h - 1) * w];
          const thin = Math.abs(v - j) * size < 1;
          const close = Math.abs(v - dot[1]) < aside;
          for (let x = 0; x < w; x++, p++) {
            if (much < 1) { // the room comes out of the light, from the dot outwards
              const [dx, dy] = [x - cam.cx, y - cam.cy];
              if (BAYER[(((y + 5) & 7) << 3) | ((x + 3) & 7)] >= much * 2.6 - Math.sqrt(dx * dx + dy * dy) / wide) continue;
            }
            let a = row + col[x];
            let b = row8 + col8[x];
            let c = room[a];
            if (close && Math.abs(col[x] - dot[0]) < aside && ((c >> 16) & 255) > 190 && (c & 255) < 185) { // not the dot, but the light next to it
              a += jump;
              b += jump;
              c = room[a];
            }
            if (apart(c, room[b]) < 84) data[p] = room[b];
            else if (bright(c) > bright(room[b]) && bright(room[a - 2]) < bright(c) - 40 && bright(room[a + 2]) < bright(c) - 40) {
              data[p] = room[thin && off[x] < 1 ? a : b]; // a speck of dust stays small
            } else data[p] = c;
          }
        }
      }

      // ---- a frame ---------------------------------------------------------------
      const LIGHTS_AT = [[20, 0.95, 0.1, 0.3], [27, 0.9, 0.2, 0.35], [31, 0.86, 0.3, 0.1], [34, 0.62, 0.4, -0.67], [40, 0.6, 0.5, -0.6]]; // where the light comes from in space
      const lightAt = curve(LIGHTS_AT);
      const tilt = [0, 0];
      let now = 0;
      jobs.sort((a, b) => a.by - b.by);
      do work(60, 0); while (!roof[0]); // the very first picture needs only this

      function draw(t) {
        const z = zAt(t);
        look(z, tilt);
        const e = (sunAt(z, 1) * TAU) / 360;
        const a = (sunAt(z, 2) * TAU) / 360;
        const sun = [Math.cos(e) * Math.sin(a), Math.cos(e) * Math.cos(a), Math.sin(e)];
        cloudy = 0.62 * smooth(14, 17, z);
        blow = (t - 20) * EARTH * 0.0012;
        const light = [lightAt(z, 1), lightAt(z, 2), lightAt(z, 3)];
        const n = Math.hypot(...light);
        for (let i = 0; i < 3; i++) light[i] /= n;
        code.fill(0);
        deep.fill(INF);
        if (z < 2.2) drawGlobe(1, z, sun);
        else if (z < GLOBE[1]) drawHills(1, z);
        if (z > GLOBE[0] && z < 27.5) drawGlobe(clamp((z - GLOBE[0]) / (GLOBE[1] - GLOBE[0])), z, sun);
        const dark = 1 - smooth(37.5, 40, z);
        if (z > 2.2) drawStars(t, dark * (z < 14 ? 0.7 : 1));
        if (z < 0.6) sleep(t);
        drawBridges(z);
        if (z < 11) drawThings(z);
        if (z > 1) drawSmoke(z, t);
        drawRoad(z, t);
        if (z > 1.6 && z < 23) drawLamps(z, sun);
        if (z > 20) {
          if (z > 26) {
            const c = z > 27.4 ? step("blue", 2) : step("blue", 3);
            put(cam.cx, cam.cy, c, 0);
            if (z < 28.6) put(cam.cx + 1, cam.cy, step("blue", 1), 0);
          }
          if (z > 21.2 && z < 31) {
            const [x, y, r] = pass(MOON, z);
            if (r > 1) { ball(x, y, r, "moon", K.moon, light); drawFigures(x, y, r, t); }
            else put(x, y, step("moon", z < 30 ? 5 : 4), 0);
          }
          if (z > 24.5 && z < 33) { const [x, y, r] = pass(MARS, z); if (r > 0.8) ball(x, y, r, "mars", K.rock, light); else put(x, y, step("rock", 5), 0); }
          drawRocks(z, t, light);
          if (z > 28 && z < 38) { const [x, y, r] = pass(JUPITER, z); if (r > 0.8) ball(x, y, r, "jupiter", K.jupiter, light); else put(x, y, step("jupiter", 5), 0); }
          if (z > 31) drawSaturn(z, light);
        }
        const size = zoomAt(t);
        if (t > TURN) { // to where the dot is in the attic, without looking past its walls
          const k = smooth(1, 4, size);
          cam.cx = clamp(lerp(dot[0], resting[0], k), w - size * (w - dot[0]), size * dot[0]);
          cam.cy = clamp(lerp(dot[1], resting[1], k), h - size * (h - dot[1]), size * dot[1]);
        }
        const warm = smooth(TURN - 0.3, TURN + 2.6, t);
        const late = smooth(TURN + 1.6, TURN + 4, t);
        if (t > TURN - 1) peek(t);
        const bands = smooth(REST[0] - 0.6, REST[1], t);
        drawVoyager(z, t);
        if (bands > 0) drawBands(bands, size, warm);
        if (bands > 0) mixInks("scatter", RAMPS.scatter.map((c, i) => mix(mix(hex(c), hex(WARM[i]), warm), warmest[i], late)));

        for (let y = 0, p = 0; y < h; y++) {
          const row = (y & 7) << 3;
          for (let x = 0; x < w; x++, p++) data[p] = inks[(code[p] << 6) | row | (x & 7)];
        }
        if (t > TURN + 2.4) drawAttic(t, size, smooth(TURN + 2.4, TURN + 6.4, t));
        if (t > TURN - 0.4) drawMotes(t, size);
        if (bands > 0 && size > 1.3) {
          const [x, y] = [Math.round(cam.cx), Math.round(cam.cy)];
          const blink = 0.5 + 0.5 * Math.sin(t * 0.9);
          const dye = (dx, dy, c, much) => {
            const p = (y + dy) * w + x + dx;
            const was = [data[p] & 255, (data[p] >> 8) & 255, (data[p] >> 16) & 255];
            data[p] = pack(mix(was, c, much));
          };
          for (const [dx, dy] of [[-1, 0], [0, -1], [1, -1], [2, 0], [0, 1], [1, 1]]) dye(dx, dy, [92, 146, 226], 0.36 + 0.2 * blink);
          dye(0, 0, mix([174, 214, 255], [228, 243, 255], blink), 1);
          dye(1, 0, mix([112, 170, 246], [158, 206, 255], blink), 1);
        }
      }

      // With less motion: one still picture, then the next, mixed with slowly changing dots.
      const pictures = { shown: -1, last: null, next: null };
      function still(t) {
        const want = Math.min(STILLS.length - 1, Math.floor(t / STILL));
        if (t > STILL_TURN) {
          peek(looked < 0 ? t : looked); // the attic stays still, too, until it is all there
          pictures.last = pictures.next;
          const much = smooth(STILL_TURN, STILL_TURN + 4, t);
          for (let p = 0; p < data.length; p++) data[p] = chance(p % w, (p / w) | 0) < much ? room[p] : pictures.last[p];
          return;
        }
        if (want !== pictures.shown && (pictures.shown < 0 || !jobs.length || jobs[0].by > zAt(STILLS[want]))) {
          pictures.last = pictures.next;
          draw(STILLS[want]);
          pictures.next = data.slice();
          pictures.last ??= pictures.next;
          pictures.shown = want;
          pictures.since = t;
        }
        const much = clamp((t - pictures.since) / DISSOLVE);
        for (let p = 0; p < data.length; p++) data[p] = (chance(p % w, (p / w) | 0) < much ? pictures.next : pictures.last)[p];
      }
      const over = reduced ? STILL_TURN + 7.5 : END;

      return {
        frame(t, dt, pointer) {
          now = t;
          if (t >= over) return ctx.drawImage(attic, 0, 0);
          if (reduced) {
            work(9, -1);
            still(t);
          } else {
            const pull = Math.min(1, dt * 2.5);
            tilt[0] += ((pointer ? (pointer.x / w - 0.5) * 5 : 0) - tilt[0]) * pull;
            tilt[1] += ((pointer ? (pointer.y / h - 0.5) * 3 : 0) - tilt[1]) * pull;
            work(4, zAt(t + 0.4));
            draw(t);
          }
          ctx.putImageData(image, 0, 0);
        },
        line: () => (reduced ? STILL_LINES : LINES).find(([from, to]) => now >= from && now < to)?.[2] ?? null,
        over: () => now >= over,
        close() {
          jobs.length = maps.length = groups.length = 0;
          room = null;
        },
      };
    },
  };
})();
