import Head from 'next/head';
import Link from 'next/link';
import ThresholdDemo from '@/components/programming/ThresholdDemo';
import styles from '@/styles/MachineVision.module.css';

function ThresholdCurves() {
  return <figure data-figure="threshold-curves" className={styles.curves}>
    <svg viewBox="0 0 400 250" role="img" aria-label="Simplified curves for bad cells missed and good cells rejected, with the chosen threshold">
      <path d="M45 25 V205 H385" fill="none" stroke="#161616" strokeWidth="2" />
      <path d="M50 55 C120 58 135 180 365 190" fill="none" stroke="#a83f2f" strokeWidth="3" />
      <path d="M50 190 C200 188 260 145 365 55" fill="none" stroke="#304c73" strokeWidth="3" />
      <path d="M245 48 V205" fill="none" stroke="#0f5f63" strokeWidth="3" strokeDasharray="7 5" />
      <text x="55" y="22" fill="#a83f2f">Bad cells missed</text>
      <text x="385" y="22" textAnchor="end" fill="#304c73">Good cells rejected</text>
      <text x="245" y="42" textAnchor="middle" fill="#0f5f63">Chosen</text>
      <text x="215" y="238" textAnchor="middle" fill="#161616">Threshold</text>
    </svg>
    <figcaption>Simplified curves, not study data</figcaption>
  </figure>;
}

export default function MachineVisionPage() {
  return <main id="machine-vision-page" className={styles.page}>
    <Head><title>Machine vision for porous titanium | Matt Visnovsky</title></Head>
    <Link href="/programming" className={styles.back}>← Software projects</Link>
    <article id="machine-vision-sheet" className={styles.sheet}>
      <header id="machine-vision-header" className={styles.header}><h1>Machine vision for porous titanium</h1></header>
      <div className={styles.body}>
        <p>I wrote the software for an optical inspection fixture that checks 3D-printed porous titanium with a camera, and I wrote and ran the studies that verified it. The fixture has since been calibrated and validated, and it&apos;s in use in production.</p>
        <p><Link href="/engineering/optical-inspection">See how the fixture was built</Link></p>
        <section id="mv-reading">
          <h2>How it reads a sample</h2>
          <ol id="machine-vision-steps">
            <li><strong>Find the edges.</strong> The software finds two edges of the sample and lines up every measurement to them, so it doesn&apos;t matter if the sample is sitting slightly crooked.</li>
            <li><strong>Find the openings.</strong> From the front, the structure looks like a grid of cells with one opening in each. The software looks for one dark area (called a blob) per cell.</li>
            <li><strong>Check each cell.</strong> If the blob touches the border of its cell, there&apos;s probably a break in the wall, so the software counts that cell as malformed.</li>
            <li><strong>Measure and average.</strong> It repeats the measurements on a series of images and averages them, because any single image has some noise from the camera sensor.</li>
          </ol>
        </section>
        <section id="mv-threshold">
          <h2>The threshold</h2>
          <p>To the camera, every pixel is a shade of gray. The software needs a cutoff (the threshold) to decide which pixels are dark enough to be part of an opening, and most of the results depend on it. If the threshold is too low, the software can&apos;t find the openings. If it&apos;s too high, the blobs spread until good cells look broken. That isn&apos;t necessarily bad for the patient, since the software would reject more parts, but it would also reject far too many good ones.</p>
          <p>Move the slider to see this happen (one wall in this pattern is broken).</p>
          <ThresholdDemo />
        </section>
        <section id="mv-choosing">
          <h2>How I chose it</h2>
          <div className={styles.columns} data-threshold-choice>
            <div>
              <p>Four of us looked at the same samples under a microscope and marked every cell as good or malformed (I was one of the four). Then I ran the software on those samples over a wide range of thresholds, and wrote a MATLAB script to count each time it disagreed with one of us.</p>
              <p>There are two ways for the software to be wrong: it can reject a good cell, or it can miss a bad one. Missing a bad one is worse because it&apos;s a risk to the patient, so I used a cost function that counts it more heavily. How much more is a judgment call, so I compared a range of weights before I picked one. The threshold I chose kept the cost low, and its count of malformed cells was close to ours.</p>
            </div>
            <ThresholdCurves />
          </div>
        </section>
        <section id="mv-excluded">
          <h2>The measurement I left out</h2>
          <p>One of the measurements changed too much with small changes in brightness. It comes from a part of the structure with a more complex 3D shape, so its edges are hard to find in a flat image. The fixture doesn&apos;t use that one to pass or fail a part, but it does use the others.</p>
        </section>
        <section id="mv-lighting">
          <h2>Lighting</h2>
          <p>All of this depends on the brightness of the image, so the lighting has to stay the same over the life of the fixture. I designed a calibration target for this (a gray plastic disk, about the size of a hockey puck but thinner) that goes in place of the sample tray, and I wrote a second camera program to measure it.</p>
          <p>While I was testing the target, I noticed that the readings drifted for a while after I turned the fixture on. I logged them for three hours and found that they level off as the camera warms up, so the instructions now say to let it warm up first.</p>
        </section>
        <section id="mv-verification">
          <h2>Verification</h2>
          <p>Two colleagues reviewed the code, and I made the changes they suggested. I also wrote and ran the installation qualification, the operational qualification and the gauge R&amp;R study (a gauge R&amp;R checks how much a measurement changes when it&apos;s repeated, or when a different person takes it).</p>
          <p>I used Cognex In-Sight for the camera, C++ for the Arduino, and MATLAB and R for the analysis.</p>
        </section>
      </div>
    </article>
  </main>;
}
