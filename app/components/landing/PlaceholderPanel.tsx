import styles from '@/styles/Placeholder.module.css';

export function PlaceholderPanel() {
  return <div id="placeholder-panel" className={styles.placeholderRoot}>
    <div id="placeholder-content" className={styles.container}>
      <h1>Under construction.</h1>
      <div><p>I&apos;m still working on this part of the site, so feel free to check back.</p>
        <p>— Matt</p></div>
    </div>
  </div>;
}
