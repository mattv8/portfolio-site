import HomeHexBadge from './HomeHexBadge';
import PreviousPageLink from './PreviousPageLink';
import { SITE_HEADER_ID } from '@/lib/hex-dom';
import { sectionPage, type PreviousPage } from '@/lib/page-trail';

export interface SiteHeaderProps {
  pathname: string;
  previousPage: PreviousPage | null;
  isLeaving: boolean;
}

function SiteHeader({ pathname, previousPage, isLeaving }: SiteHeaderProps) {
  if (pathname === '/') return null;
  const page = previousPage ?? sectionPage(pathname);
  return (
    <header id={SITE_HEADER_ID}>
      <HomeHexBadge pathname={pathname} />
      {page && <PreviousPageLink page={page} pathname={pathname} isLeaving={isLeaving} />}
    </header>
  );
}

export default SiteHeader;
