import Link from 'next/link';
import { useRef, type MouseEvent } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useBadgeVariant } from '@/hooks/useBadgeVariant';
import { PREVIOUS_PAGE_LINK_ID } from '@/lib/hex-dom';
import { isAhead, type PreviousPage } from '@/lib/page-trail';

export interface PreviousPageLinkProps {
  page: PreviousPage;
  pathname: string;
  isLeaving: boolean;
}

function PreviousPageLink({ page, pathname, isLeaving }: PreviousPageLinkProps) {
  const linkRef = useRef<HTMLAnchorElement>(null);
  const variant = useBadgeVariant(linkRef, `${pathname} ${page.label}`);
  const ahead = isAhead(page);
  const Arrow = ahead ? ArrowRight : ArrowLeft;

  function moveThroughHistory(event: MouseEvent<HTMLAnchorElement>) {
    if (!page.offset || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    // The link stays up while the page fades out, so a double click must not move twice.
    if (event.detail > 1 || isLeaving) return;
    window.history.go(page.offset);
  }

  return (
    <nav id="previous-page" aria-label="Previous page">
      <Link href={page.url} id={PREVIOUS_PAGE_LINK_ID} ref={linkRef} data-direction={ahead ? 'forward' : 'back'} data-variant={variant}
        aria-label={`${ahead ? 'Forward' : 'Back'} to ${page.label}`} onClick={moveThroughHistory}>
        <Arrow size={18} strokeWidth={2.25} aria-hidden="true" />
        <span>{page.label}</span>
      </Link>
    </nav>
  );
}

export default PreviousPageLink;
