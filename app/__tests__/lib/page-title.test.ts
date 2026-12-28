import { pageTitle } from '@/lib/page-title';

describe('page titles', () => {
  it('adds the site name after the page name', () => {
    expect(pageTitle('Homelab')).toBe('Homelab | Matt Visnovsky');
  });
});
