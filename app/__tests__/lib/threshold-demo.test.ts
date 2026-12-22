import { generatePattern, judgePattern, resultMessage } from '@/lib/threshold-demo';

const pattern = generatePattern();

test('generates a deterministic pattern', () => {
  expect(generatePattern()).toEqual(pattern);
});

test('classifies the expected threshold bands', () => {
  expect(judgePattern(pattern, 20)).toEqual(Array(12).fill('missed'));
  for (let threshold = 40; threshold <= 60; threshold += 5) expect(judgePattern(pattern, threshold)).toEqual(Array(12).fill('good'));
  for (let threshold = 80; threshold <= 160; threshold += 5) {
    const results = judgePattern(pattern, threshold);
    expect(results.filter(result => result === 'flagged')).toHaveLength(1);
    expect(results[6]).toBe('flagged');
  }
  for (let threshold = 180; threshold <= 220; threshold += 5) expect(judgePattern(pattern, threshold).filter(result => result === 'flagged').length).toBeGreaterThanOrEqual(10);
});

test('describes each result category', () => {
  expect(resultMessage(Array(12).fill('missed'))).toBe("Too low: it can't find 12 of the 12 openings.");
  expect(resultMessage(Array(12).fill('good'))).toBe('Too low: it misses the broken wall.');
  expect(resultMessage(judgePattern(pattern, 100))).toBe('About right: it only flags the broken cell.');
  expect(resultMessage(['flagged', 'flagged'])).toBe('Too high: it flags 2 cells, but only one is broken.');
});
