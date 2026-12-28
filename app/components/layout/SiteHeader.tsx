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
  const isHome = pathname === '/';
  const page = previousPage ?? sectionPage(pathname);
  if (isHome && !page) return null;
  return (
    <header id={SITE_HEADER_ID}>
      {!isHome && <HomeHexBadge pathname={pathname} />}
      {page && <PreviousPageLink page={page} pathname={pathname} isLeaving={isLeaving} />}
    </header>
  );
}

export default SiteHeader;
