import styles from '@/styles/Placeholder.module.css';

export function PlaceholderPanel() {
  return <div id="placeholder-panel" className={styles.placeholderRoot}>
    <div id="placeholder-content" className={styles.container}>
      <h1>Under construction.</h1>
      <div><p>I am currently working on building this particular end of the site. Feel free to check back any time as I am actively working on this.</p>
        <p>— Matt</p></div>
    </div>
  </div>;
}
