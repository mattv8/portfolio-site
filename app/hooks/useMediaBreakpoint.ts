import { useEffect, useState } from 'react';
import { MOBILE_MEDIA_QUERY } from '@/lib/ui-constants';

export function useMediaBreakpoint(query = MOBILE_MEDIA_QUERY): boolean {
  const [matches, setMatches] = useState(false);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia(query);
    const update = (event: MediaQueryListEvent) => setMatches(event.matches);
    setMatches(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [query]);
  return matches;
}
