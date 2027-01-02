import type { Metadata } from "next";
import Link from "@/components/navigation-link";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { PitfallList } from "@/components/concept/pitfall-list";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { TermList } from "@/components/concept/term-list";
import { RelativityBars } from "@/components/sims/gps/extras";
import { GpsSim } from "@/components/sims/gps/gps-sim";
import { GpsProvider, ShowMeGps, type GpsPreset } from "@/components/sims/gps/store";
import { StickySim } from "@/components/viz/sticky-sim";
import { conceptMetadata } from "@/lib/metadata";
import {
  CONSTELLATION_ROWS,
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  DOP_TERMS,
  ERROR_ROWS,
  GPS_TIME_CODE,
  PITFALLS,
  SOLVE_CODE,
  START_ROWS,
  SUCCESSOR_ROWS,
  TAKEAWAYS,
  THUNDER_ANALOGY,
} from "./content";

const SLUG = "how-gps-works";

export const metadata: Metadata = conceptMetadata(SLUG);

const link = "underline underline-offset-4 hover:text-flow-primary";
const ext = { target: "_blank", rel: "noreferrer", className: link } as const;

function Show({ preset, children }: { preset: GpsPreset; children: React.ReactNode }) {
  return <ShowMeGps action={{ type: "preset", preset }}>{children}</ShowMeGps>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function HowGpsWorksPage() {
  return (
    <ConceptPage slug={SLUG}>
      <GpsProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <GpsSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="no-landmarks" title="Where am I, with no landmarks?">
              <p>
                In the middle of an ocean, a desert or a cloud there is nothing to take a bearing on. Every method of finding your position
                there measures something whose source position is known (a star, a radio mast, a satellite) and works backwards. Each method
                below fixed the main limitation of the one before it:
              </p>
              <DataTable columns={["Method", "How it worked", "Its limitation"]} rows={SUCCESSOR_ROWS} />
              <p>
                The US Department of Defense launched the first GPS satellite in 1978 and declared the system fully operational in 1995. The
                design goal was the one the table leads to: a fix anywhere, any time, in 3D, from a receiver that only listens.
              </p>
            </Section>

            <Section id="range-from-time" title="A distance from a timestamp">
              <p>
                Each satellite broadcasts two things: <strong>where it is</strong> (its <em>ephemeris</em>, orbit parameters uploaded by
                the control segment and repeated in the navigation message every 30 seconds) and <strong>exactly when it sent</strong> each
                part of the signal, by its atomic clock. The receiver notes when that part arrives, by its own clock, and multiplies:
              </p>
              <p className="rounded-lg border bg-muted/30 px-3 py-2 text-center font-mono text-sm">range = (receive time − send time) × c</p>
              <p>
                The signal takes roughly 0.07 s to fall from 20,200 km, so the timing has to be exquisite: light covers 30 cm in a
                nanosecond. One range says you are somewhere on a sphere around the satellite (a circle on the flat map beside this text).
                Two spheres meet in a circle, a third cuts that to two points, and in 2D two circles already give two candidates:
              </p>
              <Row>
                <Show preset="two">Show me: two satellites, perfect clock</Show>
              </Row>
              <Analogy items={THUNDER_ANALOGY} />
            </Section>

            <Section id="four-satellites" title="Why four satellites: the clock is an unknown">
              <p>
                The satellites carry atomic clocks; your phone has a quartz oscillator that may be microseconds or more off. That matters
                because <strong>1 µs of clock error is about 300 m of range</strong>, and it is the <em>same</em> error on every satellite:
                if your clock runs ahead, every signal seems to have taken longer, and every circle is too big by c·Δt. These biased
                measurements are called <strong>pseudoranges</strong>.
              </p>
              <Row>
                <Show preset="bias">Show me: a clock 20 µs ahead (circles miss)</Show>
              </Row>
              <p>
                The trick is to stop treating the clock as known. The receiver solves for its clock bias Δt alongside its position, so in
                3D there are four unknowns (x, y, z, Δt) and it needs <strong>at least four satellites</strong>. On the flat map there are
                three unknowns (x, y, Δt), so three satellites do. The solver beside this text does exactly what a receiver does:
                linearise around a guess, solve the least-squares normal equations, step, repeat (Gauss-Newton). Turn on “Shrink circles
                by the solved clock error” and the circles meet at one point again.
              </p>
              <Row>
                <Show preset="solved">Show me: three satellites, clock solved</Show>
              </Row>
              <CodeBlock language="kotlin" caption="One Gauss-Newton step of a 3D GPS fix (solveNormalEquations is any 4×4 linear solve)" code={SOLVE_CODE} />
              <p>
                With exactly as many satellites as unknowns, the solve is exact and the residuals are zero even when the ranges are wrong:
                nothing is left over to disagree. A fifth or sixth satellite adds redundancy, and the residuals then show how much the ranges
                disagree, which is what receivers use to spot and drop a faulty satellite.
              </p>
              <p>
                A useful side effect: once Δt is solved, the receiver knows the time to within tens of nanoseconds. That is why GPS is
                also a clock (more below).
              </p>

              <SubHeading>GPS time is not UTC</SubHeading>
              <p>
                GPS time started at 00:00 UTC on 6 January 1980 and never inserts leap seconds. UTC has added 18 since then, so GPS time
                has been <strong>18 seconds ahead of UTC</strong> since 1 January 2017. The navigation message broadcasts the current offset
                and any scheduled change, and receivers apply it for their UTC output. Why UTC has leap seconds at all, and how systems
                survive them, is on the{" "}
                <Link href="/concepts/clock-synchronization/#leap-seconds" className={link}>
                  clock synchronization page
                </Link>
                .
              </p>
              <CodeBlock language="kotlin" caption="GPS week and time of week to UTC" code={GPS_TIME_CODE} />
            </Section>

            <Section id="geometry" title="Geometry: dilution of precision">
              <p>
                Every range has some error. How much that error moves the fix depends on where the satellites are. Seen from the receiver,
                two satellites in nearly the same direction give circles that cross at a shallow angle, so a small change in either range
                slides the crossing a long way. Satellites spread around the sky cross at steep angles and pin the point down.
              </p>
              <p>
                <strong>Dilution of precision</strong> puts a number on it. Build the same geometry matrix H the solver uses (one row per
                satellite: the direction to it, and a 1 for the clock); the square roots of the diagonal of (HᵀH)⁻¹ are the DOPs, and{" "}
                <strong>position error ≈ DOP × range error</strong>.
              </p>
              <TermList items={DOP_TERMS} />
              <Row>
                <Show preset="bunched">Show me: three bunched satellites</Show>
              </Row>
              <p>
                With 0.3 km of noise, the bunched set lands kilometres away while the spread set (G1 to G3) stays within about a kilometre.
                Press “New noise” a few times: the fix jumps around by roughly HDOP × σ. The GPS performance standard (5th edition, April 2020)
                commits to a constellation that keeps PDOP at 6 or less for 98% of the globe over a day.
              </p>
            </Section>

            <Section id="errors" title="Where the metres of error come from">
              <p>
                The ranges are never exact. Approximate sizes for the main error sources, from the sources listed at the end of this page:
              </p>
              <DataTable columns={["Source", "Approximate size", "What reduces it"]} rows={ERROR_ROWS} />
              <Row>
                <Show preset="canyon">Show me: a noisy urban canyon</Show>
              </Row>
              <p>
                The canyon preset sees only satellites along the street (one behind, three ahead), with 1 km of illustrative noise. The fix
                wanders across the street far more than along it, because no satellite is off to the side.
              </p>
              <p>
                Put together, the GPS performance standard commits to a global average of 8 m horizontal and 13 m vertical error (95%)
                for a single-frequency receiver; gps.gov notes that smartphones are typically accurate to about 4.9 m under open sky, and
                worse near buildings, bridges and trees. The layers below each fix what the previous one left in.
              </p>

              <SubHeading>One frequency, then two</SubHeading>
              <p>
                A receiver on L1 alone (1575.42 MHz) has to model the ionosphere, and the broadcast model removes only about half of its
                delay. The ionospheric delay depends on frequency, so a receiver that also hears <strong>L5</strong> (1176.45 MHz) can
                measure it and remove more than 99.9% of it. Newer satellites broadcast L5, though gps.gov’s civil-signals page lists it as pre-operational
                (use at your own risk until declared operational). The cost is a second RF chain and antenna band in the receiver.
              </p>

              <SubHeading>SBAS: corrections for a whole continent</SubHeading>
              <p>
                Dual frequency does nothing for satellite orbit and clock errors, and a standalone receiver cannot tell when a satellite is
                misbehaving. A <strong>satellite-based augmentation system</strong> watches every satellite from a network of ground
                stations, computes orbit and clock corrections, an ionosphere model and integrity bounds, and relays them through
                geostationary satellites: WAAS over North America, EGNOS over Europe. Position errors drop below 1 m (1σ), and
                aircraft get a protection level, a bound on how wrong the fix can be. The cost: it only covers its region, and it is still
                code-based, so metre-class.
              </p>

              <SubHeading>RTK: centimetres from the carrier</SubHeading>
              <p>
                Code ranges are limited by how finely the receiver can line up the code. RTK uses the <strong>carrier phase</strong> instead:
                the L1 carrier’s wavelength is about 19 cm, and phase can be measured to a small fraction of that. A base station at a
                known point within roughly 10–20 km sends its own code and carrier measurements; the rover differences them away (the two
                see almost the same orbit, clock and atmosphere errors) and fixes the whole number of wavelengths to each satellite. With
                those integer ambiguities fixed, accuracy is a few centimetres. The cost: a base or a correction subscription, a radio or
                internet link, and a wait for the ambiguities to fix.
              </p>

              <SubHeading>A-GNSS: a fast first fix</SubHeading>
              <p>
                The legacy navigation message runs at 50 bit/s: one 1,500-bit frame takes 30 seconds, and a receiver needs subframes 1 to 3
                of a frame from each satellite before it knows that satellite’s ephemeris. Without any saved data that is a slow start:
              </p>
              <DataTable columns={["Start", "What the receiver has", "What it must still do"]} rows={START_ROWS} />
              <p>
                Phones send the assistance data over the mobile network, through OMA’s Secure User Plane Location (SUPL) over IP or 3GPP’s
                LTE Positioning Protocol (LPP, TS 36.355) in the control plane. The phone still measures the satellite ranges itself.
              </p>
            </Section>

            <Section id="relativity" title="Relativity, engineered in" collapsible>
              <p>
                The satellite clocks don’t tick at the same rate as identical clocks on the ground, for two opposite reasons.{" "}
                <strong>Special relativity:</strong> a satellite moves at about 3.9 km/s, and moving clocks run slow, by about 7 µs a day.{" "}
                <strong>General relativity:</strong> 20,200 km up, the satellite sits higher in Earth’s gravity well, and clocks there run
                fast, by about 45 µs a day. The net is that a satellite clock gains about <strong>38.6 µs a day</strong>.
              </p>
              <RelativityBars />
              <p>
                Left uncorrected, that is more than 11 km of range error building up every day (Ashby, Physics Today 2002), and the fixes
                would drift away in hours. The correction is done in hardware: IS-GPS-200 specifies the clocks run at a fractional offset of
                −4.4647 × 10⁻¹⁰, so a satellite clock is set to 10.22999999543 MHz on the ground and reads 10.23 MHz in orbit. Orbits are
                slightly elliptical, so the satellite’s speed and height vary around each orbit; receivers add a small periodic correction
                for that, from a formula in the same specification.
              </p>
            </Section>

            <Section id="constellations" title="GPS is one of several GNSS" collapsible>
              <p>
                GPS is the US system. Four global navigation satellite systems (GNSS) and two regional ones now broadcast, and a modern phone
                chip listens to most of them:
              </p>
              <DataTable columns={["System", "Coverage", "Constellation"]} rows={CONSTELLATION_ROWS} />
              <p>
                <strong>Why multi-constellation fixes are better:</strong> the solver doesn’t care whose satellite a range came from (each
                system’s time offset becomes one more unknown, or is broadcast), so more systems means more satellites in view. In a street
                that shows only a slice of sky, that is the difference between a bunched, high-DOP set and a usable spread. Galileo’s E1
                and E5a signals share GPS’s L1 and L5 frequencies, so one dual-frequency front end serves both.
              </p>
            </Section>
          </div>
        </div>

        <Section id="how-to-decide" title="How to decide what a product needs">
          <p className="max-w-3xl">
            If you are building something that needs location, the question is which layer of correction the job requires. Each row is a
            question to ask about your requirements, with a real example for each option.
          </p>
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
          <div className="max-w-3xl">
            <Callout emphasis>
              Start with what the platform gives you (fused, assisted GNSS). Add SBAS when you need a bound on the error, and RTK only when
              centimetres pay for the base station.
            </Callout>
          </div>
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="time-source" title="GPS as a clock: PTP grandmasters and TrueTime" collapsible>
            <p>
              Because the solve yields Δt, a GPS receiver is also a very good clock: the performance standard commits to a time transfer
              error of 30 ns or less (95%, signal in space only). Timing receivers output UTC and a pulse per second, and that is where much
              of the world’s time comes from.
            </p>
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <strong>PTP grandmasters.</strong> The reference clock at the top of a{" "}
                  <Link href="/concepts/clock-synchronization/#ptp" className={link}>
                    PTP
                  </Link>{" "}
                  network is commonly disciplined by a GNSS receiver, with a good oscillator to hold time if the signal is lost.
                </>,
                <>
                  <strong>NTP stratum 1.</strong> A stratum 1 NTP server is one wired to a reference clock, and a GPS receiver is the usual
                  one.
                </>,
                <>
                  <strong>Spanner’s TrueTime.</strong> Google’s time masters in each data centre use GPS receivers or atomic clocks, two
                  references with different failure modes, to keep the{" "}
                  <Link href="/concepts/clock-synchronization/#bounded-uncertainty" className={link}>
                    uncertainty interval
                  </Link>{" "}
                  small.
                </>,
              ]}
            />
            <Callout tone="failure">
              The flip side: a jammer or spoofer near the antenna can take out or shift the time of everything downstream. That is why
              timing installations keep holdover oscillators, compare against other sources, and why authenticated signals such as
              Galileo’s OSNMA matter.
            </Callout>
          </Section>

          <Section id="mistakes" title="Common mistakes">
            <PitfallList items={PITFALLS} />
          </Section>

          <Section id="connections" title="Where this connects">
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <Link href="/concepts/clock-synchronization/" className={link}>
                    Clock synchronization
                  </Link>
                  : NTP, PTP and TrueTime, which GPS so often feeds, and leap seconds, the reason GPS time and UTC differ.
                </>,
                <>
                  <Link href="/concepts/dev-random/" className={link}>
                    /dev/random
                  </Link>
                  : the Gaussian range noise in the sim comes from a seeded pseudo-random generator, deterministic on purpose, unlike the
                  entropy a kernel collects.
                </>,
                <>
                  <Link href="/concepts/qr-codes/" className={link}>
                    QR codes
                  </Link>
                  : another system built to work from a weak, damaged signal, with redundancy (Reed-Solomon there, extra satellites here)
                  to correct it.
                </>,
              ]}
            />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>

          <Section id="sources" title="Sources" collapsible>
            <BulletList
              spacing="tight"
              items={[
                <a key="ps" href="https://www.gps.gov/technical/ps/" {...ext}>
                  GPS Standard Positioning Service Performance Standard, 5th edition, April 2020
                </a>,
                <a key="is" href="https://www.gps.gov/technical/icwg/" {...ext}>
                  IS-GPS-200 (NAVSTAR GPS Space Segment / Navigation User Interfaces), §3.3.1.1 frequency plan and the navigation message
                </a>,
                <a key="ashby" href="https://doi.org/10.12942/lrr-2003-1" {...ext}>
                  N. Ashby, “Relativity in the Global Positioning System”, Living Reviews in Relativity 6 (2003)
                </a>,
                <a key="ashby-pt" href="https://physicstoday.aip.org/features/relativity-and-the-global-positioning-system" {...ext}>
                  N. Ashby, “Relativity and the Global Positioning System”, Physics Today, May 2002
                </a>,
                <a key="space" href="https://archive.gps.gov/systems/gps/space/" {...ext}>
                  gps.gov: Space Segment (constellation, as of July 2023)
                </a>,
                <a key="acc" href="https://archive.gps.gov/systems/gps/performance/accuracy/" {...ext}>
                  gps.gov: GPS Accuracy (URE, smartphone accuracy)
                </a>,
                <a key="civil" href="https://archive.gps.gov/systems/gps/modernization/civilsignals/" {...ext}>
                  gps.gov: New Civil Signals (L5 status)
                </a>,
                <a key="iono" href="https://gssc.esa.int/navipedia/index.php/Ionospheric_Delay" {...ext}>
                  ESA Navipedia: Ionospheric Delay, Klobuchar Ionospheric Model, Tropospheric Delay, Multipath
                </a>,
                <a key="sbas" href="https://gssc.esa.int/navipedia/index.php/SBAS_Fundamentals" {...ext}>
                  ESA Navipedia: SBAS Fundamentals, RTK Fundamentals
                </a>,
                <a key="osnma" href="https://www.euspa.europa.eu/galileo-osnma" {...ext}>
                  EUSPA: Galileo OSNMA
                </a>,
                <a key="galileo" href="https://www.esa.int/Applications/Satellite_navigation/Galileo/Galileo_a_constellation_of_navigation_satellites" {...ext}>
                  ESA: Galileo, a constellation of navigation satellites
                </a>,
                <a key="glonass" href="https://gssc.esa.int/navipedia/index.php/GLONASS_Space_Segment" {...ext}>
                  ESA Navipedia: GLONASS Space Segment
                </a>,
                <a key="navic" href="https://www.isro.gov.in/SatelliteNavigationServices.html" {...ext}>
                  ISRO: Satellite Navigation Services (NavIC)
                </a>,
                <a key="qzss" href="https://qzss.go.jp/en/overview/services/seven-satellite.html" {...ext}>
                  Cabinet Office, Japan: QZSS is becoming a seven-satellite constellation
                </a>,
                <a key="usno" href="https://www.cnmoc.usff.navy.mil/Our-Commands/United-States-Naval-Observatory/Precise-Time-Department/Global-Positioning-System/GPS-Timing-Data-and-Information/" {...ext}>
                  USNO: GPS timing data and information (GPS − UTC)
                </a>,
                <a key="flp" href="https://developers.google.com/location-context/fused-location-provider" {...ext}>
                  Google: Fused Location Provider API
                </a>,
                <a key="loran" href="https://www.govinfo.gov/content/pkg/FR-2010-01-07/html/2010-84.htm" {...ext}>
                  Federal Register, 7 January 2010: termination of the US Loran-C signal
                </a>,
                <a key="spanner" href="https://research.google/pubs/spanner-googles-globally-distributed-database-2/" {...ext}>
                  Corbett et al., “Spanner: Google’s Globally-Distributed Database”, OSDI 2012
                </a>,
              ]}
            />
          </Section>
        </div>
      </GpsProvider>
    </ConceptPage>
  );
}
