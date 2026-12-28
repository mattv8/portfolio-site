import path from 'path';
import sharp from 'sharp';
import { DEFAULT_STEP, formatTime, FRAME_HEIGHT, FRAME_WIDTH, SLOT_FRAMES, TIME_TICKS } from '@/lib/slot-frames';

test('has ten steps in rising order and starts at 43 ns', () => {
  const times = SLOT_FRAMES.map(({ timeNs }) => timeNs);
  expect(times).toHaveLength(10);
  expect(times).toEqual([...new Set(times)].sort((a, b) => a - b));
  expect(SLOT_FRAMES[DEFAULT_STEP].timeNs).toBe(43);
});

test('pairs the numbered pictures of both boards at every step', () => {
  SLOT_FRAMES.forEach(({ solid, slotted }, step) => {
    expect(solid.src).toMatch(new RegExp(`/solid-${step}\\.webp$`));
    expect(slotted.src).toMatch(new RegExp(`/slotted-${step}\\.webp$`));
    expect(solid.alt).toMatch(/^Solid plane: /);
    expect(slotted.alt).toMatch(/^Slotted plane: /);
  });
});

test('each tick label agrees with the time of its step', () => {
  const roundingNs = 10;
  for (const { step, label } of TIME_TICKS) {
    const labeledNs = parseFloat(label) * (label.endsWith('µs') ? 1000 : 1);
    expect(Math.abs(labeledNs - SLOT_FRAMES[step].timeNs)).toBeLessThan(roundingNs);
  }
});

test('every picture exists at the declared size', async () => {
  expect([FRAME_WIDTH, FRAME_HEIGHT]).toEqual([900, 470]);
  for (const { src } of SLOT_FRAMES.flatMap(({ solid, slotted }) => [solid, slotted])) {
    const { width, height } = await sharp(path.join(process.cwd(), 'public', src)).metadata();
    expect([width, height]).toEqual([FRAME_WIDTH, FRAME_HEIGHT]);
  }
});

test.each([
  [-1, 'just before'],
  [0, '0 ns'],
  [999, '999 ns'],
  [1000, '1.0 µs'],
  [1196, '1.2 µs'],
])('formats %s ns as "%s"', (timeNs, expected) => {
  expect(formatTime(timeNs)).toBe(expected);
});
