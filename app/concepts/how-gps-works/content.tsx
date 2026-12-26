/** Text and data for the How GPS Works page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";
import type { Term } from "@/components/concept/term-list";

const row = (key: string, ...cells: React.ReactNode[]): DataTableRow => ({ key, cells });

export const SUCCESSOR_ROWS: DataTableRow[] = [
  row(
    "celestial",
    <strong key="n">Celestial navigation</strong>,
    "Measure a star’s or the Sun’s angle above the horizon with a sextant, read the time from a chronometer, look both up in tables.",
    "Needs a clear sky and a visible horizon, so no fix in cloud or at most hours of the day. Longitude rests on the clock: the Earth turns 15° an hour, so a chronometer 1 minute off puts you 15 nautical miles (about 28 km) wrong at the equator.",
  ),
  row(
    "loran",
    <strong key="n">LORAN-C (ground radio)</strong>,
    "Chains of transmitters on land send synchronised pulses; the time difference between two stations’ pulses puts you on a hyperbola, two pairs on a point.",
    "Works only within range of a chain, mostly coasts, and only in 2D. Accuracy was about 0.25 nautical miles (≈460 m, 95%) inside coverage. The US switched its stations off on 8 February 2010.",
  ),
  row(
    "transit",
    <strong key="n">Transit (satellite Doppler, 1964–1996)</strong>,
    "A few low satellites; a ship measured the Doppler shift of one satellite’s signal as it passed overhead and worked out where it must be.",
    "A fix only when a satellite passed, with gaps of tens of minutes to hours, in 2D, and a moving ship had to know its own speed and heading to correct the result. No good for aircraft.",
  ),
  row(
    "gps",
    <strong key="n">GPS</strong>,
    "Enough satellites that at least four are always in view, each broadcasting its position and the exact time; ranges by timing.",
    "Continuous, global, 3D and free to receive. Its own limits (weak signals, no authentication on the civil signal, metre-level error) drive the corrections further down this page.",
  ),
];

export const THUNDER_ANALOGY: AnalogyItem[] = [
  {
    analogy: "Lightning flashes, and you see it at once because light is effectively instant over a few kilometres",
    stands_for: "the satellite stamping its send time into the signal",
  },
  {
    analogy: "You count the seconds until the thunder arrives",
    stands_for: "receive time − send time, measured on the receiver’s clock",
  },
  {
    analogy: "Sound covers about a kilometre every 3 seconds, so 6 seconds means the strike was about 2 km away",
    stands_for: "range = elapsed time × signal speed (for GPS, the speed of light)",
  },
  {
    analogy: "All you know is the distance, so the strike could be anywhere on a 2 km circle around you",
    stands_for: "one range puts the receiver on a sphere around the satellite",
  },
  {
    analogy: "Three friends in different places each count, and only one spot is the right distance from all three",
    stands_for: "intersecting ranges from several satellites to find the receiver",
  },
  {
    analogy: "If your counting starts late or runs fast, every distance you work out is wrong",
    stands_for: "the receiver clock bias, which is why GPS needs one extra satellite",
  },
];

export const SOLVE_CODE = `data class Sat(val x: Double, val y: Double, val z: Double) // metres, from the ephemeris

// One Gauss-Newton step for (x, y, z, c·Δt). Repeat until the step is tiny.
fun step(sats: List<Sat>, rho: DoubleArray, guess: DoubleArray): DoubleArray {
    val (x, y, z, cb) = guess
    val h = Array(sats.size) { DoubleArray(4) }      // geometry matrix H
    val r = DoubleArray(sats.size)                    // measured − predicted
    sats.forEachIndexed { i, s ->
        val d = sqrt((x - s.x).pow(2) + (y - s.y).pow(2) + (z - s.z).pow(2))
        h[i] = doubleArrayOf((x - s.x) / d, (y - s.y) / d, (z - s.z) / d, 1.0)
        r[i] = rho[i] - (d + cb)
    }
    val delta = solveNormalEquations(h, r)            // (HᵀH)⁻¹ Hᵀ r
    return DoubleArray(4) { guess[it] + delta[it] }
}`;

export const GPS_TIME_CODE = `val GPS_EPOCH: Instant = Instant.parse("1980-01-06T00:00:00Z")
const val SECONDS_PER_WEEK = 7 * 24 * 60 * 60

/**
 * week: the full week count since the epoch (not the broadcast 10-bit value).
 * leapSeconds: ΔtLS from the navigation message's UTC parameters (18 since 2017-01-01).
 */
fun gpsToUtc(week: Int, timeOfWeekSeconds: Double, leapSeconds: Int): Instant =
    GPS_EPOCH
        .plusSeconds(week.toLong() * SECONDS_PER_WEEK)
        .plusNanos((timeOfWeekSeconds * 1e9).toLong())
        .minusSeconds(leapSeconds.toLong())`;

export const DOP_TERMS: Term[] = [
  { term: "GDOP (geometric)", detail: "All four unknowns together: position and time." },
  { term: "PDOP (position)", detail: "The three position coordinates. The 2D sim’s HDOP plays this role." },
  { term: "HDOP / VDOP", detail: "Horizontal and vertical. VDOP is usually the larger: every satellite is above you, none below the Earth, so height is pinned from one side only." },
  { term: "TDOP (time)", detail: "How range error turns into clock error; what a GPS-disciplined clock cares about." },
];

export const ERROR_ROWS: DataTableRow[] = [
  row(
    "iono",
    <strong key="n">Ionosphere</strong>,
    "Up to several tens of metres for a single-frequency receiver; worst by day and at high solar activity.",
    "The broadcast Klobuchar model removes about half (≈50% RMS). The delay depends on frequency, so comparing L1 and L5 removes more than 99.9% of it.",
  ),
  row(
    "tropo",
    <strong key="n">Troposphere</strong>,
    "About 2.3 m straight up (≈90% from dry air, the rest from water vapour, tens of cm); about 10 m for a satellite 10° above the horizon.",
    "Not frequency dependent, so a second frequency doesn’t help. Modelled from elevation and standard atmosphere, or estimated in precise processing.",
  ),
  row(
    "multipath",
    <strong key="n">Multipath</strong>,
    "Code multipath is typically under 2–3 m and rarely above 15 m in the open; carrier phase under 1 cm.",
    "Better antennas that reject low and reflected signals, sites away from walls, low-elevation masks.",
  ),
  row(
    "canyon",
    <strong key="n">Urban canyons</strong>,
    "Buildings block most of the sky and leave reflected-only (non-line-of-sight) signals, whose extra path length is always positive and can be far larger than open-sky multipath.",
    "More constellations (more satellites in the slice of sky you can see), fusing Wi-Fi, cell and motion sensors, and map matching.",
  ),
  row(
    "orbit-clock",
    <strong key="n">Satellite clock and ephemeris</strong>,
    "The broadcast signal-in-space error (URE) is committed at ≤ 2.0 m (95%) across the constellation; gps.gov reports ≤ 0.643 m measured on 20 April 2021.",
    "Uploaded corrections from the control segment; SBAS and precise products correct it further.",
  ),
];

export const START_ROWS: DataTableRow[] = [
  row(
    "cold",
    <strong key="n">Cold start</strong>,
    "No almanac, no ephemeris, no idea of time or place.",
    "Search every satellite’s code at every Doppler offset, then read at least one full 30 s frame per satellite for its ephemeris. A full almanac takes 25 frames: 12.5 minutes. Typical cold fixes are tens of seconds to minutes (receiver-dependent).",
  ),
  row(
    "warm",
    <strong key="n">Warm start</strong>,
    "Almanac, rough time and position, but no current ephemeris.",
    "Knows which satellites are up, so the search is short, but must still download ephemeris (subframes 1–3, 18 s at best, 30 s for a full frame).",
  ),
  row(
    "hot",
    <strong key="n">Hot start</strong>,
    "Valid ephemeris, time and position from a recent fix.",
    "Only needs to reacquire the signals and measure ranges: typically a few seconds.",
  ),
  row(
    "assisted",
    <strong key="n">Assisted (A-GNSS)</strong>,
    "The network supplies ephemeris, almanac, reference time and a rough position (from the cell).",
    "Skips the download and narrows the search, so a phone gets a hot-start-like fix from cold, and can work with signals too weak to demodulate the 50 bit/s message.",
  ),
];

export const CONSTELLATION_ROWS: DataTableRow[] = [
  row(
    "gps",
    <strong key="n">GPS (US)</strong>,
    "Global",
    "24-slot baseline in 6 planes; 31 operational satellites as of July 2023 (gps.gov). Medium Earth orbit, about 20,200 km up, two orbits a day.",
  ),
  row(
    "glonass",
    <strong key="n">GLONASS (Russia)</strong>,
    "Global",
    "Nominally 24 satellites in 3 planes, about 19,100 km up, inclined 64.8°, which helps at high latitudes.",
  ),
  row(
    "galileo",
    <strong key="n">Galileo (EU)</strong>,
    "Global",
    "24 operational satellites plus spares in medium Earth orbit at 23,222 km. Its Open Service Navigation Message Authentication (OSNMA) entered initial service on 24 July 2025.",
  ),
  row(
    "beidou",
    <strong key="n">BeiDou BDS-3 (China)</strong>,
    "Global",
    "30 satellites (24 medium Earth orbit, 3 inclined geosynchronous, 3 geostationary); commissioned on 31 July 2020.",
  ),
  row(
    "navic",
    <strong key="n">NavIC (India)</strong>,
    "Regional",
    "Designed as 7 satellites (3 geostationary, 4 inclined geosynchronous) covering India and about 1,500 km around it. Several satellites have lost their atomic clocks, so fewer have been usable for navigation.",
  ),
  row(
    "qzss",
    <strong key="n">QZSS “Michibiki” (Japan)</strong>,
    "Regional",
    "Four satellites since 2018, being expanded to seven. Orbits that stay high over Japan add satellites near the zenith, where city streets can still see them.",
  ),
];

export const DECIDE_OPTIONS = ["Phone-grade GNSS (A-GNSS + fusion)", "GNSS + SBAS", "RTK"];
const P = DECIDE_OPTIONS[0];
const S = DECIDE_OPTIONS[1];
const R = DECIDE_OPTIONS[2];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "How accurate must a fix be?",
    answers: {
      [P]: "A few metres in the open, worse in cities, is fine.",
      [S]: "Around a metre, with a stated bound on the error.",
      [R]: "Centimetres.",
    },
    examples: {
      [P]: "A ride-hailing app showing the car on a map.",
      [S]: "An aircraft flying an approach guided by WAAS or EGNOS.",
      [R]: "A tractor driving the same rows every season, or a surveyor staking out a building.",
    },
  },
  {
    question: "Does it have to work indoors or in dense cities?",
    answers: {
      [P]: "Yes: fall back on Wi-Fi, cell and motion sensors when satellites are blocked.",
      [S]: "No: it needs open sky and a view of the geostationary satellite.",
      [R]: "No: it needs open sky and a radio or internet link to a nearby base.",
    },
    examples: {
      [P]: "Finding your gate inside an airport terminal.",
      [S]: "A ship’s chart plotter at sea.",
      [R]: "A construction site’s machine control on an open plot.",
    },
  },
  {
    question: "What infrastructure can you rely on?",
    answers: {
      [P]: "A mobile network for assistance data.",
      [S]: "Nothing extra: the correction is broadcast for free over a continent.",
      [R]: "A base station within roughly 10–20 km, or a paid correction network.",
    },
    examples: {
      [P]: "Any smartphone with a SIM or Wi-Fi.",
      [S]: "A general-aviation receiver over North America or Europe.",
      [R]: "A farm with its own base on the barn roof.",
    },
  },
  {
    question: "How fast must the first fix come?",
    answers: {
      [P]: "Seconds, from cold: assistance data skips the ephemeris download.",
      [S]: "As fast as plain GNSS; full correction once the SBAS messages are in.",
      [R]: "After the integer ambiguities are fixed, which can take from seconds to minutes.",
    },
    examples: {
      [P]: "Opening a maps app after a flight.",
      [S]: "A boat’s plotter after being switched on in the harbour.",
      [R]: "A survey rover that waits for a “fixed” status before recording a point.",
    },
  },
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Assuming a phone’s location comes from GPS alone",
    consequence:
      "Mobile platforms fuse sources: Google’s Fused Location Provider combines GPS with Wi-Fi and cell signals and picks by availability and power. Indoors you may be looking at a Wi-Fi estimate tens of metres off, labelled as just “location”.",
  },
  {
    mistake: "Trusting the accuracy circle blindly",
    consequence:
      "Android’s Location.getAccuracy() is the radius of 68% confidence, so about one fix in three lies outside it, and a reflected-only signal in a city biases the fix in a way the estimate may not capture. Filter on accuracy, and expect outliers.",
  },
  {
    mistake: "Using GPS time as UTC",
    consequence:
      "GPS time has no leap seconds: it has been 18 s ahead of UTC since 1 January 2017. Use the offset the navigation message broadcasts (or the receiver’s UTC output), not a hard-coded 18.",
  },
  {
    mistake: "Trusting the broadcast week number",
    consequence:
      "The legacy navigation message counts weeks in 10 bits, so it wraps every 1024 weeks (about 19.6 years); it last wrapped in April 2019. Old firmware that didn’t handle it jumped its date back by 1024 weeks.",
  },
  {
    mistake: "Treating GPS as an authenticated time or position source",
    consequence:
      "The civil GPS signal carries no authentication, so a transmitter can jam it or spoof a fake position and time. Galileo’s OSNMA (initial service since 24 July 2025) authenticates the navigation data; for timing, add holdover oscillators and cross-checks against other sources.",
  },
  {
    mistake: "Expecting a fix indoors",
    consequence:
      "GPS signals arrive below the thermal noise floor and only spread-spectrum correlation pulls them out; roofs and walls attenuate them further, so indoor fixes are slow, wrong or missing. Indoors, use Wi-Fi, beacons or the last outdoor fix.",
  },
  {
    mistake: "Treating altitude as accurately as horizontal position",
    consequence:
      "All satellites are above you, so vertical geometry is worse: the GPS performance standard commits to 8 m horizontal but 13 m vertical (95%, global average). A barometer usually does better for floor-level height.",
  },
];

export const TAKEAWAYS: React.ReactNode[] = [
  "GPS is ranging by timing: each satellite broadcasts where it is (ephemeris) and when it sent the signal; range = (receive − send) × c.",
  "The receiver’s cheap clock is the fourth unknown: 1 µs of error is about 300 m of range. Solve x, y, z and Δt from four or more pseudoranges (three in the 2D sim).",
  "The solve is iterative least squares; extra satellites add redundancy, and the residuals expose bad ranges.",
  "Geometry multiplies error: position error ≈ DOP × range error, so satellites spread across the sky beat bunched ones.",
  "Error sources are corrected in layers: dual frequency removes the ionosphere, SBAS corrects orbits and clocks to about a metre, RTK uses carrier phase for centimetres, A-GNSS buys a fast first fix.",
  "Relativity is engineered in: the satellite clocks would gain about 38.6 µs a day, so they are tuned to 10.22999999543 MHz before launch.",
  "GPS is also the world’s most common time source, which makes its lack of authentication (and its 18 s offset from UTC) a systems problem, not just a navigation one.",
];
