import Head from 'next/head';
import Link from 'next/link';
import { ExternalLink } from 'lucide-react';
import { PhotoFigure } from '@/components/engineering/PhotoFigure';
import styles from '@/styles/OpticalInspection.module.css';

export default function SonyRemotePage() {
  return <main id="sony-remote-page" className={styles.page}>
    <Head><title>Camera boom controller | Matt Visnovsky</title></Head>
    <Link className={styles.back} href="/engineering">← Engineering projects</Link>
    <article id="sony-remote-sheet" className={styles.sheet}>
      <header id="sony-remote-header" className={styles.header}><h1>Camera boom controller</h1></header>
      <div className={styles.body}>
        <p>I wanted to control both the camera and the gimbal from the operator end of my camera boom. The problem was that the two used completely different protocols.</p>
        <section id="sony-remote-camera">
          <h2>Zoom and focus</h2>
          <div className={styles.columns} data-block="sony-wiring">
            <div>
              <p>I reverse engineered Sony&apos;s Multi Terminal protocol so I could control zoom and focus on my PXW-X70 with a joystick.</p>
              <p>I traced the wires in the cable and hooked up an oscilloscope so I could see what the camera and remote said to each other when I turned the camera on.</p>
            </div>
            <PhotoFigure name="sony-pinout" width={745} height={498} hero
              alt="Handwritten Sony connector pinout showing serial receive on pin 7 and transmit on pin 8"
              caption="The orange and brown wires carry the serial data." />
          </div>
          <p>The camera sends <code>%000*</code> and the remote answers <code>&amp;00080*</code>. I wrote an Arduino sketch for an ESP32 that handles that exchange (the handshake) and checks the camera&apos;s reply to each command.</p>
          <PhotoFigure name="sony-handshake" width={1440} height={896}
            alt="Two oscilloscope traces showing the camera sending %000* in blue and the remote replying &00080* in green"
            caption="The camera sends the first message in blue. The reply is in green." />
          <div className={styles.columns} data-block="sony-zoom">
            <PhotoFigure name="sony-startup" width={1280} height={797}
              alt="Close-up of the serial signal at power-up with five decoded bytes"
              caption="An earlier capture of the signal at power-up." />
            <div>
              <p>Moving the joystick left or right changes the zoom speed, and letting it return to center stops the zoom. Pressing down on the joystick tells the camera to focus.</p>
              <p><a href="https://github.com/mattv8/sony-boom-remote" target="_blank" rel="noopener noreferrer" aria-label="Camera control sketch on GitHub (opens in new tab)">Camera control sketch on GitHub <ExternalLink size={15} aria-hidden="true" /></a></p>
            </div>
          </div>
        </section>
        <section id="sony-remote-gimbal">
          <h2>Pan and tilt</h2>
          <p>For pan and tilt, I needed to talk to the Freefly MōVI M10 gimbal instead of the camera. I mapped out the channels on the Spektrum transmitter so I could send the same commands from my controller.</p>
          <div className={styles.columns} data-block="sony-gimbal-photos">
            <PhotoFigure name="sony-gimbal" width={790} height={430}
              alt="Close-up of the JST connector on the MōVI M10"
              caption="The JST connector I planned to plug my controller into." />
            <PhotoFigure name="sony-channels" width={746} height={740}
              alt="Handwritten Spektrum channel assignments for pan, tilt, roll trim, mode and speed"
              caption="Pan and tilt each had a separate channel for speed." />
          </div>
          <p>I got the zoom, focus, pan and tilt working together, so I started designing a handlebar system with a housing for the electronics. I ran out of time before I could finish the CAD and build the first integrated prototype.</p>
        </section>
      </div>
    </article>
  </main>;
}
