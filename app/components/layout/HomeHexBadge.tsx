import Link from 'next/link';

export function HomeHexBadge() {
  return (
    <Link href="/" id="home-hex-link" aria-label="Back to Home" style={{
      position: 'fixed', top: 16, left: 16, zIndex: 100, lineHeight: 0,
      filter: 'drop-shadow(-5px 5px 10px black)',
      cursor: "url('/assets/images/cursors/point.svg'), pointer",
    }}>
      {/* The legacy logo must retain its original pixel dimensions. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/assets/images/all/vis_logo_hex.png" alt="" width={40} height={40} />
    </Link>
  );
}

export default HomeHexBadge;
