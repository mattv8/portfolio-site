import Link from 'next/link';
import { useRef } from 'react';
import { useBadgeVariant } from '@/hooks/useBadgeVariant';
import { HOME_HEX_LINK_ID } from '@/lib/hex-dom';

export interface HomeHexBadgeProps {
  pathname?: string;
}

function HomeHexBadge({ pathname }: HomeHexBadgeProps) {
  const linkRef = useRef<HTMLAnchorElement>(null);
  const variant = useBadgeVariant(linkRef, pathname);
  return (
    <Link href="/" id={HOME_HEX_LINK_ID} aria-label="Back to Home" ref={linkRef} data-variant={variant}>
      {/* The legacy logo must retain its original pixel dimensions. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/assets/images/all/vis_logo_hex.png" alt="" width={40} height={40} />
    </Link>
  );
}

export default HomeHexBadge;
