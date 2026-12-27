import Head from 'next/head';
import Link from 'next/link';
import { PhotoFigure } from '@/components/engineering/PhotoFigure';
import { AssemblyView } from '@/components/engineering/AssemblyView';
import { sizerPhotos } from '@/lib/engineering/projects';
import styles from '@/styles/OpticalInspection.module.css';

export default function GapBalancingSizerPage() {
  return <main id="gap-balancing-sizer-page" className={styles.page}>
    <Head><title>Gap balancing sizer | Matt Visnovsky</title></Head>
    <Link className={styles.back} href="/engineering">← Engineering projects</Link>
    <article id="gap-balancing-sizer-sheet" className={styles.sheet}>
      <header id="gap-balancing-sizer-header" className={styles.header}><h1>Gap balancing sizer</h1></header>
      <div className={styles.body}>
        <p>After the surgeon cuts the femur and tibia for a knee replacement, the space between the bones has to be set correctly (this is called gap balancing). A surgeon asked for an instrument that worked like another company&apos;s sizer but fit our knee system, so I designed one that showed both the implant size and the gap on the same instrument.</p>
        <section id="sizer-prototypes">
          <h2>Getting the parts to slide</h2>
          <p>I made two rounds of 3D-printed prototypes in 2017. The fit was too tight on one of the prints, so I had to sand the surfaces that slide against each other (I went through three grits of sandpaper). I later made a metal prototype.</p>
          <ul id="sizer-prototype-photos" className={styles.prototypes} role="list">
            {sizerPhotos.map((photo) => (
              <li key={photo.src} data-prototype-photo={photo.src}>
                <PhotoFigure {...photo} />
              </li>
            ))}
          </ul>
        </section>
        <section id="sizer-reading">
          <h2>Reading the sizer</h2>
          <p>The two measurements are at right angles to each other. The arm across the top slides in and out to indicate the implant size, and the vertical scale shows the gap.</p>
          <AssemblyView name="sizer" />
          <PhotoFigure name="sizer-drawing" alt="Exterior view of the gap balancing sizer" width={1200} height={900}
            caption="Exterior view from the 2019 assembly drawing." />
        </section>
      </div>
    </article>
  </main>;
}
