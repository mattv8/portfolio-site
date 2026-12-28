import { pageNameFromTitle, pageTitle } from '@/lib/page-title';

describe('page titles', () => {
  it('adds the site name after the page name', () => {
    expect(pageTitle('Homelab')).toBe('Homelab | Matt Visnovsky');
  });

  it('reads the page name back from a title', () => {
    expect(pageNameFromTitle('Homelab | Matt Visnovsky')).toBe('Homelab');
  });

  it('returns a title without a separator unchanged', () => {
    expect(pageNameFromTitle('Portfolio')).toBe('Portfolio');
  });

  it('round-trips a name with punctuation', () => {
    const name = 'Gap balancing sizer (v2) & notes: 1/2';
    expect(pageNameFromTitle(pageTitle(name))).toBe(name);
  });
});
