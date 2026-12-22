import Head from 'next/head';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { OPTICAL_INSPECTION_HERO_PHOTO } from '@/lib/engineering/projects';
import styles from '@/styles/OpticalInspection.module.css';

type Photo = {
  name: string;
  alt: string;
  width: number;
  height: number;
  caption: ReactNode;
  hero?: boolean;
};

function PhotoFigure({ name, alt, width, height, caption, hero }: Photo) {
  const [failed, setFailed] = useState(false);
  const src = `/assets/images/engineering/${name}.webp`;

  return <figure data-figure={name} className={styles.figure}>
    <div className={styles.imageBox}>
      {failed ? <p role="status">This image could not be loaded.</p> : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={alt} width={width} height={height} loading={hero ? 'eager' : 'lazy'} onError={() => setFailed(true)} />
      )}
    </div>
    <figcaption>{caption}</figcaption>
    {!failed && <a href={src} target="_blank" rel="noreferrer">View full size</a>}
  </figure>;
}

function InspectionDiagram() {
  return <svg data-diagram="inspection" className={styles.diagram} viewBox="0 0 400 390" role="img"
    aria-label="The ring light and camera look at the coupon in the tray. The Arduino controls the light and talks to the camera, and the camera sends its results to the touchscreen.">
    <g fill="none" stroke="#304c73" strokeWidth="2">
      <path d="M200 60v30 M200 140v30 M200 220v30 M110 115H70v160h40 M290 195h40v160h-40" />
    </g>
    <g fill="#e9efee" stroke="#304c73" strokeWidth="2">
      <rect x="110" y="10" width="180" height="50" />
      <rect x="110" y="90" width="180" height="50" />
      <rect x="110" y="170" width="180" height="50" />
      <rect x="110" y="250" width="180" height="50" />
      <rect x="110" y="330" width="180" height="50" />
    </g>
    <g fill="#161616" textAnchor="middle" fontSize="18" fontFamily="system-ui, sans-serif">
      <text x="200" y="41">Coupon tray</text>
      <text x="200" y="121">Infrared ring light</text>
      <text x="200" y="201">Cognex camera</text>
      <text x="200" y="281">Arduino Mega</text>
      <text x="200" y="361">Touchscreen</text>
    </g>
  </svg>;
}

export default function OpticalInspectionPage() {
  return <main id="optical-inspection-page" className={styles.page}>
    <Head><title>Optical inspection | Matt Visnovsky</title></Head>
    <Link className={styles.back} href="/engineering">← Engineering projects</Link>
    <article id="optical-inspection-sheet" className={styles.sheet}>
      <header id="optical-inspection-header" className={styles.header}><h1>Optical inspection</h1></header>
      <div className={styles.body}>
        <p>I designed and built this fixture to inspect 3D-printed porous titanium with a camera. Before this, inspectors checked the parts by eye under a microscope, which was slow and somewhat subjective.</p>
        <PhotoFigure {...OPTICAL_INSPECTION_HERO_PHOTO} hero />

        <section id="oi-problem">
          <h2>The problem</h2>
          <p>The structure is too small to measure with calipers, and it looks random to a person, so it&apos;s hard for two inspectors to make the same call every time.</p>
          <p>Implants have complicated shapes that are difficult to photograph consistently, so the fixture measures a small test sample instead (this is called a coupon). The coupon is printed on the same build plate with the same settings as the implants, so a problem with the print should show up in the coupon too.</p>
          <PhotoFigure name="inspection-tray" width={1600} height={900}
            alt="Small square titanium sample sitting in a round steel tray, with its details blurred"
            caption="A coupon in the tray. Some details are blurred." />
        </section>

        <section id="oi-how">
          <h2>How it works</h2>
          <div data-block="inspection-operation" className={styles.columns}>
            <InspectionDiagram />
            <ul id="optical-inspection-highlights">
              <li><strong>Coupon tray:</strong> holds the coupon in the same place every time. It&apos;s held in by magnets, so it lifts out for cleaning.</li>
              <li><strong>Infrared ring light:</strong> lights the coupon evenly. The camera has an infrared filter that blocks most of the light in the room, so the fixture doesn&apos;t need to be used in the dark.</li>
              <li><strong>Cognex camera:</strong> finds the coupon, checks that it&apos;s positioned correctly and takes the measurements.</li>
              <li><strong>Arduino Mega:</strong> runs the light, the buttons, the lid sensor and an automatic power-off timer.</li>
              <li><strong>Touchscreen:</strong> shows the measurements and a PASS or FAIL.</li>
            </ul>
          </div>
          <p>I also wrote the software for the camera and the Arduino. <Link href="/programming/machine-vision">Read how the software works</Link></p>
        </section>

        <section id="oi-evolution">
          <h2>Prototypes</h2>
          <ol id="optical-inspection-prototypes" role="list" className={styles.prototypes}>
            <li data-prototype-photo="inspection-cad"><PhotoFigure name="inspection-cad" width={765} height={540}
              alt="Hand holding a blue printed housing beside the same part in CAD"
              caption={<><strong><time dateTime="2017-08">August 2017.</time></strong> The first printed housing, next to its CAD model.</>} /></li>
            <li data-prototype-photo="inspection-bench"><PhotoFigure name="inspection-bench" width={1600} height={900}
              alt="Open prototype with a camera housing, ring light, small screen and loose wiring on a black plate"
              caption={<><strong><time dateTime="2017-11">November 2017.</time></strong> An open prototype on my bench. I used this one to work out the camera, lighting and controls before I designed an enclosure.</>} /></li>
            <li data-prototype-photo="inspection-wiring"><PhotoFigure name="inspection-wiring" width={1600} height={900}
              alt="Inside of the black enclosure with a power supply, terminal blocks and colored wires"
              caption={<><strong><time dateTime="2018-03">March 2018.</time></strong> Wiring the power supply and terminal blocks inside the enclosure.</>} /></li>
            <li data-prototype-photo="inspection-pass"><PhotoFigure name="inspection-pass" width={1600} height={900}
              alt="Fixture screen showing PASS in green, with the measurements and sample blurred"
              caption={<><strong><time dateTime="2018-04">April 2018.</time></strong> A passing test. The measurements are blurred.</>} /></li>
          </ol>
        </section>

        <section id="oi-validation">
          <h2>Validation</h2>
          <p>I wrote and ran the installation qualification, the operational qualification and the gauge R&amp;R study. A gauge R&amp;R checks how much a measurement changes when it&apos;s repeated, or when a different person takes it.</p>
          <p>The fixture has since been calibrated and validated, and it&apos;s in use in production. I left the results out because they&apos;re internal to the company.</p>
        </section>
      </div>
    </article>
  </main>;
}
