import Head from 'next/head';
import Image from 'next/image';
import Link from 'next/link';
import { PhotoFigure } from '@/components/engineering/PhotoFigure';
import SlotComparison from '@/components/programming/SlotComparison';
import { pageTitle } from '@/lib/page-title';
import shellStyles from '@/styles/MachineVision.module.css';
import styles from '@/styles/Trace.module.css';

const SITE_URL = 'https://www.visnovsky.us';
const TITLE = 'Simulating a circuit board before I build it';
const DESCRIPTION = "Trace is an open-source tool I'm building to design circuit boards with an AI agent. The Lab simulates the circuit and shows where the current goes in the copper.";
const SOURCE_URL = 'https://github.com/mattv8/trace';
const LAB_PICTURE = '/assets/images/projects/trace-lab.webp';
const EDIT_EXAMPLE = `schematic_apply(
  name="garage-copy",
  expected="9f3028c1503b",
  upsert=[{"ref": "R15", "value": "33k",
           "mpn": "RC0402FR-0733KL"}])
→ revision 45f3a3cc26e9

schematic_apply(..., expected="9f3028c1503b")
→ Error: revision conflict`;

function SupplyChart() {
  return <figure data-figure="supply-voltage" className={styles.chart}>
    <svg viewBox="0 0 872 262" role="img" aria-label="Line chart of the 5 V supply at the load. With perfect wires it dips to 4.98 volts. With the copper included it dips to 4.79 volts and jumps to 5.10 volts when the load turns off.">
      <path d="M56 27.7H850M56 86H850M56 144.3H850M56 202.7H850" stroke="#e1e7e7" />
      <g className={styles.axis} textAnchor="end">
        <text x="48" y="33">5.1</text>
        <text x="48" y="91">5.0</text>
        <text x="48" y="149">4.9</text>
        <text x="48" y="208">4.8</text>
      </g>
      <g className={styles.axis} textAnchor="middle">
        <text x="56" y="254">0</text>
        <text x="254" y="254">1</text>
        <text x="453" y="254">2</text>
        <text x="651" y="254">3</text>
        <text x="826" y="254">4 µs</text>
      </g>
      <path fill="none" stroke="#5f6b70" strokeWidth="2.5" strokeDasharray="7 5" d="M56.0 87.2 156.9 87.2 162.5 87.9 182.7 92.2 202.2 94.8 228.2 96.7 261.3 97.9 341.5 98.7 561.9 98.8 568.4 98.3 585.9 94.5 603.0 91.9 622.6 90.1 646.0 88.8 711.1 87.5 850.0 87.2" />
      <path fill="none" stroke="#1f6f5c" strokeWidth="3" strokeLinejoin="round" d="M56.0 91.2 155.1 91.2 155.4 189.8 155.7 187.4 156.5 188.3 165.2 208.5 165.5 116.3 166.3 114.7 214.7 122.7 251.0 127.8 290.1 132.1 331.2 135.5 377.1 138.2 428.5 140.1 488.8 141.5 562.2 142.4 562.5 49.5 563.7 45.0 572.0 25.4 572.2 123.5 572.6 120.2 573.0 119.4 574.2 118.9 630.6 109.9 679.6 103.8 716.7 100.3 756.6 97.5 800.5 95.4 850.0 93.8" />
      <text x="210" y="76">Perfect wires<tspan className={styles.labelDetail}>, lowest 4.98 V</tspan></text>
      <text x="182" y="196">With the copper<tspan className={styles.labelDetail}>, lowest 4.79 V</tspan></text>
    </svg>
    <figcaption>5&nbsp;V supply at the load during a 1&nbsp;A step (4.98&nbsp;V at its lowest with perfect wires, 4.79&nbsp;V with the copper).</figcaption>
  </figure>;
}

function LabFigure() {
  return <figure data-figure="trace-lab">
    <div className={styles.labPictures}>
      <Image src="/assets/images/projects/trace-lab-board.webp" width={972} height={932} unoptimized alt="Magnetic field over a converter board in the Lab" />
      <Image src="/assets/images/projects/trace-lab-scope.webp" width={1214} height={932} unoptimized alt="Scope with the switching voltage and the inductor current" />
    </div>
    <figcaption>The inductor&apos;s own field isn&apos;t included, because Trace only calculates the copper.</figcaption>
    <a href={LAB_PICTURE} target="_blank" rel="noopener noreferrer" aria-label="View full size (opens in new tab)">View full size</a>
  </figure>;
}

function SearchResults() {
  return <table id="trace-search-results" className={styles.results}>
    <thead>
      <tr><th scope="col">Search</th><th scope="col" className={styles.number}>Lowest supply</th><th scope="col" className={styles.number}>Margin</th></tr>
    </thead>
    <tbody>
      <tr><td>First try, with the model wrong</td><td className={styles.number}>2.908&nbsp;V</td><td className={styles.number}>−92&nbsp;mV</td></tr>
      <tr><td>Model fixed, R15 at 51&nbsp;kΩ</td><td className={styles.number}>3.025&nbsp;V</td><td className={styles.number}>25&nbsp;mV</td></tr>
      <tr><td>R15 changed to 33&nbsp;kΩ</td><td className={styles.number}>3.066&nbsp;V</td><td className={styles.number}>66&nbsp;mV</td></tr>
    </tbody>
  </table>;
}

export default function TracePage() {
  return <main id="trace-page" className={`${shellStyles.page} ${styles.trace}`}>
    <Head>
      <title>{pageTitle(TITLE)}</title>
      <meta name="description" content={DESCRIPTION} />
      <meta property="og:type" content="article" />
      <meta property="og:title" content={TITLE} />
      <meta property="og:description" content={DESCRIPTION} />
      <meta property="og:url" content={`${SITE_URL}/programming/trace`} />
      <meta property="og:image" content={`${SITE_URL}/assets/images/projects/trace-social.jpg`} />
      <meta property="og:image:width" content="1200" />
      <meta property="og:image:height" content="630" />
      <meta property="og:image:alt" content="Return current on two boards with the same schematic: a straight line under the trace on the solid plane, and a detour around the slot on the other" />
      <meta name="twitter:card" content="summary_large_image" />
    </Head>
    <article id="trace-sheet" className={`${shellStyles.sheet} ${styles.sheet}`}>
      <header id="trace-header" className={`${shellStyles.header} ${styles.header}`}><h1>{TITLE}</h1></header>
      <div className={shellStyles.body}>
        <p>Trace is an open-source tool I&apos;m building to design circuit boards with an AI agent. The agent describes the circuit, Trace turns it into a KiCad project, and the Lab simulates it so I can see what the circuit does and where the current goes in the copper. None of the numbers here have been checked against a real board yet (<Link href="#trace-limits">see the limits</Link>).</p>
        <p className={styles.links} data-links="intro"><a href={SOURCE_URL}>Source</a><a href="https://trace.visnovsky.us/docs/">Guides</a></p>
        <PhotoFigure hero src="/assets/images/projects/trace-garage-field.webp" width={1744} height={1037} alt="Garage door controller board in 3D, with the magnetic field brightest along the supply traces on the left, front and right edges" caption="My garage door controller (62&nbsp;parts, 40&nbsp;×&nbsp;30&nbsp;mm) at the moment its 3.3&nbsp;V supply switches from USB to the main input. The colors are the calculated magnetic field 0.5&nbsp;mm above the board, so the bright path is where most of the current is." />
        <section id="why">
          <h2>Why I started it</h2>
          <p>In early 2021 I wanted a wireless version of my <Link href="/engineering/open-tally">OpenTally lights</Link> (they show a presenter which camera is live). I had most of the firmware written, but I had no experience with circuit board design, so I wrote a spec, drew this block diagram and went looking for help.</p>
          <PhotoFigure name="tally-block-diagram" width={1431} height={835} alt="Hand-drawn block diagram: a battery charging circuit, a latching power button, an ESP32, eight LEDs, USB-C and two 3.5 mm jacks" caption="The block diagram from my 2021 spec." />
          <p>The first designer I asked was already overloaded, and two months later I was still looking. I ended up paying Russell M. about $500 to design the board and solder the parts, and I got as far as testing it, but I ran out of time and money before I finished.</p>
        </section>
        <section id="trace-agents">
          <h2>Building it with agents</h2>
          <p>That design step is what I wanted an AI agent to do instead. With Trace, it costs me my Codex subscription and whatever PCBWay charges for the boards.</p>
          <p>AI agents also wrote all of the code for Trace itself, and I couldn&apos;t have built this without them. What I did was the architecture, the UI decisions, a lot of steering, and the engineering behind the field solver. For security, I wrote a prompt that has agents review the whole codebase against OWASP&apos;s Application Security Verification Standard, which is useful but isn&apos;t the same as an outside audit.</p>
          <p>Getting an agent to draw a board is only part of the problem, because a schematic simulator treats every wire as perfect and can&apos;t show what the copper on the board will do. I built the Lab so I could see that before I order anything.</p>
        </section>
        <section id="trace-slot">
          <h2>A slot in the ground plane</h2>
          <p>Current flows in a loop, so whatever leaves through a trace has to come back through the ground plane underneath it. Both test boards below have the same schematic, with 5&nbsp;V on the left and a load on the right that goes from 0.1&nbsp;A to 1.1&nbsp;A in 50&nbsp;ns. The only difference is that I cut a slot in the second board&apos;s ground plane.</p>
          <p>A circuit simulator gives exactly the same waveform for both, because the slot isn&apos;t on the schematic. Move the slider to see what the ground plane does.</p>
          <SlotComparison />
          <p>While the current is changing, it comes back right under the trace because that&apos;s the smallest loop (about 85&nbsp;% of it stays within 1&nbsp;mm at 10&nbsp;MHz). Once it settles, it spreads out to use all of the copper, and only 9&nbsp;% is left under the trace. On the second board it has to go around the slot either way, which makes the loop bigger and raises the peak magnetic field above the board by about 10&nbsp;%.</p>
        </section>
        <section id="trace-copper">
          <h2>What the schematic leaves out</h2>
          <p>A slot changes where the return current goes, and the copper itself also adds resistance and inductance that a schematic ignores. Trace can work out both from the routed board and put them back into the circuit. On a small test board, a 1&nbsp;A step pulls the 5&nbsp;V supply down to 4.98&nbsp;V with perfect wires and to 4.79&nbsp;V with the copper included. Most of that is inductance (resistance alone would only take it down to 4.91&nbsp;V).</p>
          <SupplyChart />
          <p>It can go the other way, too. Plugging in a live 5&nbsp;V supply peaks at 8.87&nbsp;V with perfect wires, which fails my 8&nbsp;V limit, but it only reaches 7.47&nbsp;V with the copper included.</p>
        </section>
        <section id="trace-lab">
          <h2>The Lab</h2>
          <p>The Lab puts the board and the scope on one time cursor, so I can stop on one pulse and see which copper is carrying it. This one is a converter that turns 24&nbsp;V into 5&nbsp;V by switching 400,000 times a second.</p>
          <LabFigure />
        </section>
        <section id="trace-garage">
          <h2>The garage door controller</h2>
          <p>The garage door controller at the top of this page runs from the opener&apos;s accessory supply and switches to USB if that goes away. The ESP32 needs at least 3.0&nbsp;V the whole time, so the agent let 58 values vary together inside their limits (capacitors, temperature, the converter&apos;s current limit and so on) and had Trace search for the worst combination.</p>
          <p>The first search failed, but the fault was in the model, because one of the converter&apos;s values could go to more than twice what TI&apos;s documents support. With that fixed the board passed with only 25&nbsp;mV to spare, so the agent changed one resistor to make it switch to USB earlier.</p>
          <SearchResults />
          <p>I didn&apos;t make any of those decisions myself. This is the kind of work I built Trace for.</p>
          <p>Every edit names the revision it started from, so an older edit can&apos;t overwrite newer work. This is that R15 change, repeated on a copy of the project (shortened), and then an edit that still named the old revision:</p>
          <pre id="trace-edit-example" className={styles.code} role="region" aria-label="Two edits and their results" tabIndex={0}>{EDIT_EXAMPLE}</pre>
          <p>After an edit, the agent can run the same simulations I can and read the results as text.</p>
          <p>My own changes are more practical. The agent started with the wrong type of JST connector, and I have some 2&nbsp;mm ones on hand, so I just asked it to swap them (the version on GitHub, which is the one pictured here, still has the old ones). Trace also checks the impedance of each route against the rest of its net, so it&apos;s easy to spot where one moves away from the ground plane.</p>
          <PhotoFigure src="/assets/images/projects/trace-impedance.webp" width={1400} height={1052} alt="Garage door controller layout with traces colored blue to orange and labeled in ohms" caption={<>
            <span className={styles.scale} data-scale="impedance"><span>46&nbsp;%</span><span className={`${styles.scaleBar} ${styles.impedanceBar}`} /><span>218&nbsp;%</span></span>
            The same board with every trace colored by its impedance, compared with what&apos;s usual for its net. The orange 119&nbsp;Ω pieces are on the back, where the ground plane is 1.3&nbsp;mm away instead of 0.2&nbsp;mm.
          </>} />
        </section>
        <section id="trace-method">
          <h2>How it&apos;s calculated</h2>
          <p>The circuit runs in ngspice. For the board, Trace uses finite elements for the traces and a grid for the planes to get the steady current. A second step adds the currents that only flow while something is changing (eddy currents), and the magnetic field comes from the Biot-Savart law. It keeps making the mesh finer until two meshes agree within 5&nbsp;%, or until it runs out of time or memory.</p>
          <p>The tests compare the return current around a slot with PyPEEC, an open-source solver that shares no code with Trace. They have to agree within 5&nbsp;% at 0.1 and 1&nbsp;MHz, and within 10&nbsp;% at 10&nbsp;MHz (rms over the whole plane).</p>
          <p>Trace also estimates its own error from the mesh, which is about 4&nbsp;% for the slot pictures and 9&nbsp;% for the garage board.</p>
        </section>
        <section id="trace-tally">
          <h2>Back to the tally light</h2>
          <p>I&apos;ve now started designing the wireless tally light again in Trace (along with a dock to charge it), instead of hiring someone. It isn&apos;t finished yet and I haven&apos;t ordered any boards, so I can&apos;t say whether it will come out as good as the one I paid for.</p>
        </section>
        <section id="trace-limits">
          <h2>Limits</h2>
          <ul id="trace-limits-list" className={styles.limits}>
            <li>Nothing here has been measured on a real board. I&apos;m going to order one from PCBWay soon, so I can&apos;t tell you yet how close the numbers are.</li>
            <li>Trace can&apos;t open a KiCad board you already have. It writes KiCad files from its own description of the circuit, and it doesn&apos;t read your edits back in.</li>
            <li>It doesn&apos;t calculate radiation, skin effect inside a trace, or the fields of the parts themselves, so it can&apos;t tell you if a board will pass EMC testing.</li>
            <li>The garage door board still fails <a href="https://github.com/mattv8/trace/blob/development/examples/garage-controller/simulation/README.md#failing-checks-in-detail">9 of its 427 checks</a> (two of them are supposed to fail), so it&apos;s still a draft.</li>
          </ul>
        </section>
        <section id="trace-try">
          <h2>Try it</h2>
          <p>Trace runs in Docker, and it&apos;s under the MIT license. The image is a 1.4&nbsp;GB download built for x86, so it runs slower on an ARM computer (like a newer Mac), and the firmware emulator and the impedance calculation don&apos;t work there. The two slot boards and the converter are <a href="https://github.com/mattv8/trace/tree/development/examples/fields">in the repo</a> if you want to run them yourself.</p>
          <p className={styles.links} data-links="try"><a href="https://trace.visnovsky.us/docs/hosting/">How to run it</a><a href={SOURCE_URL}>Source</a><a href="https://github.com/mattv8/trace/blob/development/docs/fields.md">How the fields are calculated</a></p>
        </section>
      </div>
    </article>
  </main>;
}
