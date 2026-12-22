import { act, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { useBadgeVariant } from '@/hooks/useBadgeVariant';

function Badge({ page }: { page?: string }) {
  const ref = useRef<HTMLAnchorElement>(null);
  const variant = useBadgeVariant(ref, page);
  return <a ref={ref} data-variant={variant}>Home</a>;
}

beforeEach(() => {
  jest.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => {
    callback(0);
    return 1;
  });
});

afterEach(() => {
  Reflect.deleteProperty(document, 'elementsFromPoint');
  jest.restoreAllMocks();
});

test('switches from a light surface to video on scroll', () => {
  const surface = document.createElement('div');
  surface.style.backgroundColor = 'rgb(240, 240, 240)';
  const video = document.createElement('video');
  video.id = 'bgvideo';
  const elementsFromPoint = jest.fn().mockReturnValue([surface]);
  Object.defineProperty(document, 'elementsFromPoint', { configurable: true, value: elementsFromPoint });

  render(<Badge />);
  expect(screen.getByText('Home')).toHaveAttribute('data-variant', 'dark');
  elementsFromPoint.mockReturnValue([video]);
  act(() => window.dispatchEvent(new Event('scroll')));
  expect(screen.getByText('Home')).toHaveAttribute('data-variant', 'light');
});

test('resamples when the displayed page changes', () => {
  const surface = document.createElement('div');
  surface.style.backgroundColor = 'rgb(240, 240, 240)';
  const elementsFromPoint = jest.fn().mockReturnValue([surface]);
  Object.defineProperty(document, 'elementsFromPoint', { configurable: true, value: elementsFromPoint });

  const { rerender } = render(<Badge page="/resume" />);
  expect(screen.getByText('Home')).toHaveAttribute('data-variant', 'dark');
  const video = document.createElement('video');
  video.id = 'bgvideo';
  elementsFromPoint.mockReturnValue([video]);
  rerender(<Badge page="/engineering" />);
  expect(screen.getByText('Home')).toHaveAttribute('data-variant', 'light');
});

test('defaults to light without elementsFromPoint', () => {
  Reflect.deleteProperty(document, 'elementsFromPoint');
  render(<Badge />);
  expect(screen.getByText('Home')).toHaveAttribute('data-variant', 'light');
});

test('preserves the variant when the surface color cannot be parsed', () => {
  const surface = document.createElement('div');
  const whiteBackground = document.createElement('div');
  Object.defineProperty(document, 'elementsFromPoint', { configurable: true, value: jest.fn().mockReturnValue([surface, whiteBackground]) });
  jest.spyOn(window, 'getComputedStyle').mockImplementation(element => ({
    backgroundColor: element === surface ? 'oklch(1 0 0)' : 'rgb(255, 255, 255)', backgroundImage: 'none',
  } as CSSStyleDeclaration));
  render(<Badge />);
  expect(screen.getByText('Home')).toHaveAttribute('data-variant', 'light');
});

test('reads dialog content inside a hex instead of its front face', () => {
  const hex = document.createElement('div');
  hex.className = 'hex';
  const face = document.createElement('div');
  face.dataset.hexFace = 'front';
  face.style.backgroundColor = 'white';
  const dialog = document.createElement('div');
  dialog.setAttribute('role', 'dialog');
  const heading = document.createElement('h1');
  heading.style.backgroundColor = 'rgb(67, 56, 168)';
  dialog.append(heading);
  face.append(dialog);
  hex.append(face);
  Object.defineProperty(document, 'elementsFromPoint', { configurable: true, value: jest.fn().mockReturnValue([heading]) });

  render(<Badge />);
  expect(screen.getByText('Home')).toHaveAttribute('data-variant', 'light');
});

test('samples the back face of a flipped hex', () => {
  const hex = document.createElement('div');
  hex.className = 'hex flipped';
  const hitArea = document.createElement('div');
  const front = document.createElement('div');
  front.dataset.hexFace = 'front';
  front.style.backgroundColor = 'black';
  const back = document.createElement('div');
  back.dataset.hexFace = 'back';
  back.style.backgroundColor = 'white';
  hex.append(hitArea, front, back);
  Object.defineProperty(document, 'elementsFromPoint', { configurable: true, value: jest.fn().mockReturnValue([hitArea]) });

  render(<Badge />);
  expect(screen.getByText('Home')).toHaveAttribute('data-variant', 'dark');
});

test('samples the front face of a hex hit area', () => {
  const hex = document.createElement('div');
  hex.className = 'hex';
  const hitArea = document.createElement('div');
  const face = document.createElement('div');
  face.dataset.hexFace = 'front';
  face.style.backgroundColor = 'white';
  hex.append(hitArea, face);
  Object.defineProperty(document, 'elementsFromPoint', { configurable: true, value: jest.fn().mockReturnValue([hitArea]) });

  render(<Badge />);
  expect(screen.getByText('Home')).toHaveAttribute('data-variant', 'dark');
});
