import { useRef, useState } from 'react';
import Head from 'next/head';
import Image from 'next/image';
import Link from 'next/link';
import { Play } from 'lucide-react';
import { ProjectGallery } from '@/components/engineering/ProjectGallery';
import { VideoModal } from '@/components/VideoModal';
import { wiredTally, wirelessTally } from '@/lib/engineering/projects';
import styles from '@/styles/OpticalInspection.module.css';
import tallyStyles from '@/styles/OpenTally.module.css';

const DEMO_VIDEO_ID = 'zPsItWoxoUQ';

export default function OpenTallyPage() {
  const [videoId, setVideoId] = useState<string | null>(null);
  const demoButton = useRef<HTMLButtonElement>(null);

  function closeVideo() {
    setVideoId(null);
  }

  return <>
    <main id="open-tally-page" className={`${styles.page} ${videoId ? tallyStyles.blurred : ''}`}>
      <Head><title>OpenTally | Matt Visnovsky</title></Head>
      <article id="open-tally-sheet" className={styles.sheet}>
        <header id="open-tally-header" className={styles.header}><h1>OpenTally</h1></header>
        <div className={styles.body}>
          <p>I built OpenTally for the FanX livestreams so presenters could tell which camera was live. I got the wired lights working, but I never finished the wireless version.</p>
          <section id="open-tally-wired" className={tallyStyles.section}>
            <div>
              <h2>Wired lights (v1)</h2>
              <p>The tally systems I looked at in 2020 were expensive, so I wrote a C# app that reads the camera selections from OBS and sends them over USB to an Arduino Pro Micro.</p>
              <p>I connected the four lights in a chain with 3.5 mm audio cables (the same kind you&apos;d use for headphones). I printed the domes in translucent white plastic to diffuse the light from the LEDs.</p>
              <div id="open-tally-bench-test" className={tallyStyles.signals}>
                <figure data-signal="live">
                  <Image src="/assets/images/engineering/tally-live.webp" width={250} height={202} unoptimized alt="Red LED ring in front of OBS" />
                  <figcaption>Red: live</figcaption>
                </figure>
                <figure data-signal="preview">
                  <Image src="/assets/images/engineering/tally-preview.webp" width={250} height={202} unoptimized alt="Green LED ring in front of OBS" />
                  <figcaption>Green: preview</figcaption>
                </figure>
              </div>
              <button ref={demoButton} type="button" aria-haspopup="dialog" className={tallyStyles.play} onClick={() => setVideoId(DEMO_VIDEO_ID)}>
                <Play size={18} fill="currentColor" aria-hidden="true" /> Watch the wired demo
              </button>
            </div>
            <ProjectGallery project={wiredTally} />
          </section>
          <section id="open-tally-wireless" className={tallyStyles.section}>
            <div>
              <h2>Wireless prototype</h2>
              <p>For the wireless version, each light needed its own board so it could talk directly to TallyArbiter over Wi-Fi. TallyArbiter is an open-source project by Joseph Adams that I also contributed to.</p>
              <p>I had most of the firmware written by January 2021, but I had no experience with circuit board design. I wrote up what the board had to do (charge a battery, run for at least six hours and reach a router 30 m away), drew the block diagram and went looking for help. The first designer I asked was already overloaded, so it was a couple of months before Russell M. took it on. I paid Russell about $500 to design the board and solder the parts.</p>
              <p>I got as far as testing the board and printing the housing, but I ran out of time and money before I finished it. Paying for that design is why I&apos;m now building <Link href="/programming/trace">Trace</Link>, which lets an AI agent do that step.</p>
            </div>
            <ProjectGallery project={wirelessTally} />
          </section>
        </div>
      </article>
    </main>
    <VideoModal videoId={videoId} onClose={closeVideo} triggerRef={demoButton} label="OpenTally wired demo" />
  </>;
}
