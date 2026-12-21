import styles from '@/styles/Placeholder.module.css';

export function PlaceholderPanel({ variant, textColor }: { variant: 'squared' | 'standalone'; textColor?: 'white' | 'black' }) {
  return <div id="placeholder-panel" className={variant === 'standalone' ? styles.placeholderRoot : undefined} style={{ color: textColor }}>
    <div className={variant === 'standalone' ? styles.container : undefined} style={variant === 'squared' ? { textAlign: 'center' } : undefined}>
      <h1>Under construction.</h1>
      <div><p>I am currently working on building this particular end of the site. Feel free to check back any time as I am actively working on this.</p>
        <p>— Matt</p></div>
    </div>
  </div>;
}
