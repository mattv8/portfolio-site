import { fireEvent, render, screen } from '@testing-library/react';
import TracePage from '@/pages/programming/trace';
import { SLOT_FRAMES, TIME_TICKS } from '@/lib/slot-frames';

jest.mock('next/head', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));

const RealImage = window.Image;
let requestedImages: HTMLImageElement[];

beforeEach(() => {
  requestedImages = [];
  // jsdom never loads images, so these stay pending until a test fires load or error.
  window.Image = function FakeImage() {
    const image = document.createElement('img');
    requestedImages.push(image);
    return image;
  } as unknown as typeof window.Image;
});

afterEach(() => { window.Image = RealImage; });

function requestedImage(src: string) {
  return requestedImages.find(image => image.getAttribute('src') === src)!;
}

function finishStep(step: number) {
  fireEvent.load(requestedImage(SLOT_FRAMES[step].solid.src));
  fireEvent.load(requestedImage(SLOT_FRAMES[step].slotted.src));
}

function slider() {
  return screen.getByRole('slider', { name: 'Time after the load changes' });
}

function moveTo(step: number) {
  fireEvent.change(slider(), { target: { value: String(step) } });
}

function expectShown(step: number, time: string) {
  const { solid, slotted } = SLOT_FRAMES[step];
  const [solidImage, slottedImage] = [/^Solid plane:/, /^Slotted plane:/].map(name => screen.getByRole('img', { name }));
  expect(solidImage).toHaveAttribute('src', solid.src);
  expect(solidImage).toHaveAttribute('alt', solid.alt);
  expect(slottedImage).toHaveAttribute('src', slotted.src);
  expect(slottedImage).toHaveAttribute('alt', slotted.alt);
  expect(screen.getByRole('status', { hidden: true })).toHaveTextContent(time);
}

test('first shows the pair at 43 ns', () => {
  render(<TracePage />);
  expect(slider()).toHaveValue('3');
  expect(slider()).toHaveAttribute('aria-valuetext', '43 ns');
  expectShown(3, '43 ns');
});

test('the slider answers at once, and the pictures and time follow when both files are ready', () => {
  render(<TracePage />);
  moveTo(8);
  expect(slider()).toHaveValue('8');
  expect(slider()).toHaveAttribute('aria-valuetext', '1.2 µs');
  expectShown(3, '43 ns');
  fireEvent.load(requestedImage(SLOT_FRAMES[8].solid.src));
  expectShown(3, '43 ns');
  fireEvent.load(requestedImage(SLOT_FRAMES[8].slotted.src));
  expectShown(8, '1.2 µs');
});

test('a step that is already loaded appears immediately', () => {
  render(<TracePage />);
  finishStep(0);
  expectShown(3, '43 ns');
  moveTo(0);
  expectShown(0, 'just before');
});

test('a step that loads late does not replace a newer one', () => {
  render(<TracePage />);
  moveTo(5);
  moveTo(6);
  finishStep(6);
  expectShown(6, '391 ns');
  finishStep(5);
  expectShown(6, '391 ns');
});

test('a step left before it loaded does not appear while the newer one is pending', () => {
  render(<TracePage />);
  moveTo(5);
  moveTo(6);
  finishStep(5);
  expectShown(3, '43 ns');
});

test('a file that fails to load does not hold its step back', () => {
  render(<TracePage />);
  moveTo(7);
  fireEvent.error(requestedImage(SLOT_FRAMES[7].solid.src));
  expectShown(3, '43 ns');
  fireEvent.load(requestedImage(SLOT_FRAMES[7].slotted.src));
  expectShown(7, '694 ns');
});

test('requests every picture once in the background', () => {
  render(<TracePage />);
  moveTo(1);
  finishStep(1);
  expect(requestedImages.map(image => image.getAttribute('src')).sort())
    .toEqual(SLOT_FRAMES.flatMap(({ solid, slotted }) => [solid.src, slotted.src]).sort());
});

test('places each tick at the slider position of its step', () => {
  render(<TracePage />);
  for (const { step, label } of TIME_TICKS) {
    const tick = screen.getByText(label, { selector: '[data-time-ticks] span' });
    expect(parseFloat(tick.style.left)).toBeCloseTo(100 * step / Number(slider().getAttribute('max')));
  }
});

test('describes the page for search results and link previews', () => {
  render(<TracePage />);
  const description = "Trace is an open-source tool I'm building to design circuit boards with an AI agent. The Lab simulates the circuit and shows where the current goes in the copper.";
  expect(document.querySelector('title')).toHaveTextContent('Simulating a circuit board before I build it | Matt Visnovsky');
  expect(document.querySelector('meta[name="description"]')).toHaveAttribute('content', description);
  expect(document.querySelector('meta[property="og:description"]')).toHaveAttribute('content', description);
  expect(document.querySelector('meta[property="og:url"]')).toHaveAttribute('content', 'https://www.visnovsky.us/programming/trace');
  expect(document.querySelector('meta[property="og:image"]')).toHaveAttribute('content', 'https://www.visnovsky.us/assets/images/projects/trace-social.jpg');
  expect(document.querySelector('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary_large_image');
});
