import { describePreviousPage, EMPTY_TRAIL, isSamePage, realignPreviousPage, recordEntry, sectionPage } from '@/lib/page-trail';

test('records pushes, known entries, branches, unknown pops and missing keys', () => {
  const first = recordEntry(EMPTY_TRAIL, 'a', false);
  expect(first).toEqual({ keys: ['a'], index: 0 });
  const second = recordEntry(first, 'b', false);
  expect(second).toEqual({ keys: ['a', 'b'], index: 1 });
  const back = recordEntry(second, 'a', true);
  expect(back).toEqual({ keys: ['a', 'b'], index: 0 });
  expect(recordEntry(back, 'c', false)).toEqual({ keys: ['a', 'c'], index: 1 });
  expect(recordEntry(second, 'unknown', true)).toEqual({ keys: ['unknown'], index: 0 });
  expect(recordEntry(second, undefined, false)).toEqual(EMPTY_TRAIL);
});

test('describes history offsets and special page names', () => {
  const trail = { keys: ['a', 'b', 'c'], index: 2 };
  expect(describePreviousPage(trail, { key: 'a', url: '/', label: 'Ignored' }, '/film'))
    .toEqual({ url: '/', label: 'Home', key: 'a', offset: -2 });
  expect(describePreviousPage({ ...trail, index: 0 }, { key: 'c', url: '/resume', label: 'PDF' }, '/'))
    .toEqual({ url: '/resume', label: 'Resume', key: 'c', offset: 2 });
  expect(describePreviousPage(trail, { key: undefined, url: '/', label: '' }, '/film')).toBeNull();
  expect(describePreviousPage(trail, { key: 'missing', url: '/', label: '' }, '/film')).toBeNull();
  expect(describePreviousPage(trail, { key: 'c', url: '/', label: '' }, '/film')).toBeNull();
});

test('realigns a known target and discards missing, current or unkeyed targets', () => {
  const trail = { keys: ['a', 'b', 'c'], index: 1 };
  const page = { key: 'a', url: '/film', label: 'Film', offset: 1 };
  expect(realignPreviousPage(trail, page)).toEqual({ ...page, offset: -1 });
  expect(realignPreviousPage(trail, { ...page, key: 'missing' })).toBeNull();
  expect(realignPreviousPage(trail, { ...page, key: 'b' })).toBeNull();
  expect(realignPreviousPage(trail, { url: '/film', label: 'Film' })).toBeNull();
});

test.each([
  ['/engineering/open-tally', '/programming?project=open-tally', 'OpenTally hardware'],
  ['/programming?project=open-tally', '/engineering/open-tally', 'OpenTally software'],
  ['/programming?project=trace', '/engineering?project=garage-controller', 'OpenTally'],
  ['/programming?project=trace', '/programming/trace', 'OpenTally'],
  ['/programming/trace', '/programming?project=trace', 'OpenTally'],
])('disambiguates matching projects from %s to %s', (url, current, label) => {
  expect(describePreviousPage({ keys: ['a', 'b'], index: 1 }, { key: 'a', url, label: 'OpenTally' }, current)?.label).toBe(label);
});

test.each([
  ['/engineering/open-tally', '/engineering', 'Engineering projects'],
  ['/engineering/optical-inspection', '/engineering', 'Engineering projects'],
  ['/engineering/gap-balancing-sizer', '/engineering', 'Engineering projects'],
  ['/engineering/sony-remote', '/engineering', 'Engineering projects'],
  ['/programming/machine-vision', '/programming', 'Software projects'],
  ['/programming/trace', '/programming', 'Software projects'],
])('finds the section for %s', (path, url, label) => {
  expect(sectionPage(path)).toEqual({ url, label });
});

test.each(['/', '/404', '/engineering', '/programming'])('has no section fallback for %s', (path) => {
  expect(sectionPage(path)).toBeNull();
});

test('compares paths without their query strings', () => {
  expect(isSamePage('/programming?project=a', '/programming?project=b')).toBe(true);
  expect(isSamePage('/programming', '/engineering')).toBe(false);
});
