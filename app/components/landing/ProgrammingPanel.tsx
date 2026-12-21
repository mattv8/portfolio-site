import styles from '@/styles/Landing.module.css';

export function ProgrammingPanel({ textColor = 'white' }: { textColor?: 'white' | 'black' }) {
  return <div id="programming-links" className={styles.col} style={{ color: textColor }}>
    <div className={styles.row} style={{ height: '50%' }}>
      <a className={`${styles.column} ${styles.buttonLink}`} href="https://github.com/mattv8" target="_blank" rel="noopener noreferrer">
        {/* eslint-disable-next-line @next/next/no-img-element -- static SVG parity */}
        <img src="/assets/images/landing/programming-logos/github.svg" alt="GitHub" /><p className={styles.squareHexText}>GitHub</p>
      </a>
      <a className={`${styles.column} ${styles.buttonLink}`} href="https://git.visnovsky.us/Matt" target="_blank" rel="noopener noreferrer" style={{ marginLeft: 0 }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- static SVG parity */}
        <img src="/assets/images/landing/programming-logos/gitlab.svg" alt="GitLab" /><p className={styles.squareHexText}>GitLab</p>
      </a>
    </div>
    <div className={styles.row} style={{ height: '15%' }}><p className={styles.squareHexText} style={{ margin: 'auto', color: textColor, textShadow: textColor === 'black' ? 'none' : undefined }}>Experimental:</p></div>
    <div className={styles.row} style={{ height: '45%' }}>
      <a className={`${styles.column} ${styles.buttonLink}`} href="/pub/chrome-sign-builder.html" target="_blank" rel="noopener noreferrer">
        <p className={styles.squareHexText} style={{ fontSize: 14 }}>Chrome Sign Builder JSON Tool</p>
      </a>
      <a className={`${styles.column} ${styles.buttonLink}`} href="/pub/prng-tests.html" target="_blank" rel="noopener noreferrer" style={{ marginLeft: 0 }}>
        <p className={styles.squareHexText} style={{ fontSize: 14 }}>Pseudorandom Number Generator</p>
      </a>
    </div>
  </div>;
}
