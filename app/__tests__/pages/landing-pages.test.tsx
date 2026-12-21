import { fireEvent, render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import fs from 'fs';
import path from 'path';
import LandingPage from '@/pages/index';
import EngineeringPage from '@/pages/engineering';
import { projects } from '@/lib/engineering/projects';
import { ProgrammingPanel } from '@/components/landing/ProgrammingPanel';
import { PlaceholderPanel } from '@/components/landing/PlaceholderPanel';
import { LANDING_MANIFEST } from '@/generated/landing-manifest';
import { computeHexGridLayout, computeRadialSpread, getReadableTextColorForRgb } from '@/lib/hex-math';
import type { HexGridProps } from '@/components/hex/HexGrid';
import type { HexTileProps } from '@/components/hex/HexTile';

const prefetch = jest.fn().mockResolvedValue(undefined);
const push = jest.fn();
jest.mock('next/router', () => ({ useRouter: () => ({ prefetch, push }) }));
jest.mock('next/head', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
jest.mock('@/components/hex/HexGrid', () => ({
  HexGrid: (props: HexGridProps) => {
    const layout = computeHexGridLayout(props.items, 708, false, props.settings);
    return <div id={props.id} onMouseEnter={props.onGridMouseEnter} onMouseLeave={props.onGridMouseLeave}>
      {props.items.map(({ id }) => props.renderTile({
        id, slot: layout.slots[id], isMobile: false, hexWidth: 275, hexHeight: 238,
        spawnPoint: layout.spawnPoint, spawnReady: true,
      }))}
    </div>;
  },
}));
jest.mock('@/components/hex/HexTile', () => ({
  HexTile: (props: HexTileProps) => <div data-testid={props.id} data-image={props.backgroundImage}
    data-x={props.offsetOverride?.x} data-y={props.offsetOverride?.y} data-duration={props.transitionDurationMs}
    data-height={props.squaredDimensions?.height}>
    <button title={props.buttonTitle} onClick={props.onActivate} onMouseEnter={props.onMidpointForward}>{props.buttonTitle ?? props.title ?? props.id}</button>
    {props.isSquared && props.squaredContent}
  </div>,
}));

beforeEach(() => {
  prefetch.mockClear();
  push.mockClear();
  global.fetch = jest.fn().mockResolvedValue({});
});

test('renders legacy order, randomizes after hydration, shuffles without API calls and displays footer', () => {
  const initial = renderToString(<LandingPage rng={() => 0} />);
  expect(initial).toContain(LANDING_MANIFEST.categories.server![0].src);
  const { container } = render(<LandingPage rng={() => 0} />);
  expect([...container.querySelector('#landing-grid')!.children].map((element) => element.getAttribute('data-testid')))
    .toEqual(['server', 'resume', 'programming', 'film', 'logo', 'livestreaming', 'engineering']);
  const first = screen.getByTestId('server').getAttribute('data-image');
  expect(first).toBe(LANDING_MANIFEST.categories.server![1].src);
  fireEvent.click(screen.getByTitle('Shuffle images!!'));
  expect(screen.getByTestId('server').getAttribute('data-image')).not.toBe(first);
  expect(global.fetch).not.toHaveBeenCalled();
  expect(screen.getByText(LANDING_MANIFEST.updatedAt)).toBeInTheDocument();
  expect(screen.getByRole('img', { name: 'love' }).querySelector('svg')).toBeInTheDocument();
});

test('spreads absolute coordinates and prefetches at the callback', () => {
  render(<LandingPage rng={() => 0} />);
  const grid = document.getElementById('landing-grid')!;
  const layout = computeHexGridLayout([
    { id: 'server' }, { id: 'resume' }, { id: 'programming' }, { id: 'film' },
    { id: 'logo', isLogo: true }, { id: 'livestreaming' }, { id: 'inv-1', isInvisible: true },
    { id: 'engineering' }, { id: 'inv-2', isInvisible: true },
  ], 708, false, { hexWidth: 275, radius: 10, margin: 10 });
  fireEvent.mouseEnter(grid);
  const expected = computeRadialSpread(layout.slots.server, layout.slots.logo, 25);
  expect(Number(screen.getByTestId('server').dataset.x)).toBe(expected.x);
  expect(Number(screen.getByTestId('server').dataset.y)).toBe(expected.y);
  expect(screen.getByTestId('server').dataset.duration).toBe('1000');
  fireEvent.mouseLeave(grid);
  expect(screen.getByTestId('server').dataset.x).toBeUndefined();
  fireEvent.mouseEnter(screen.getByText('Homelab'));
  fireEvent.mouseEnter(screen.getByText('Homelab'));
  fireEvent.mouseEnter(screen.getByText('Running'));
  fireEvent.mouseEnter(screen.getByText('Film Portfolio'));
  fireEvent.mouseEnter(screen.getByText('About Me'));
  expect(prefetch.mock.calls.map(([route]) => route)).toEqual(['/server', '/running', '/film', '/resume']);
  expect(global.fetch).toHaveBeenCalledWith('/api/servers');
  expect(global.fetch).toHaveBeenCalledWith('/api/running?limit=18');
});

test('About Me navigates to the resume without opening a dialog', () => {
  render(<LandingPage rng={() => 0} />);
  fireEvent.click(screen.getByText('About Me'));
  expect(push).toHaveBeenCalledWith('/resume');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('squared tiles forward accessible names and desktop heights', () => {
  render(<LandingPage rng={() => 0} />);
  fireEvent.click(screen.getByText('Programming'));
  expect(screen.getByRole('dialog', { name: 'Programming' })).toBeInTheDocument();
  expect(screen.getByTestId('programming').dataset.height).toBe('420px');
  fireEvent.click(screen.getByRole('button', { name: 'Close panel' }));
});

test('engineering tile navigates to the engineering gallery', () => {
  render(<LandingPage rng={() => 0} />);
  fireEvent.mouseEnter(screen.getByText('Engineering'));
  expect(prefetch).toHaveBeenCalledWith('/engineering');
  fireEvent.click(screen.getByText('Engineering'));
  expect(push).toHaveBeenCalledWith('/engineering');
  expect(screen.queryByRole('dialog', { name: 'Engineering' })).not.toBeInTheDocument();
});

test('engineering project selection binds its description and gallery and closes on Escape', () => {
  render(<EngineeringPage />);
  fireEvent.click(screen.getByText(projects[0].title));
  expect(screen.getByRole('dialog', { name: projects[0].title })).toBeInTheDocument();
  expect(screen.getByText(projects[0].description)).toBeInTheDocument();
  expect(screen.getByRole('img', { name: projects[0].images[0].alt })).toHaveAttribute('src', projects[0].images[0].src);
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(screen.queryByRole('dialog', { name: projects[0].title })).not.toBeInTheDocument();
});

test('the gallery tab loop skips unselected thumbnails', () => {
  render(<EngineeringPage />);
  fireEvent.click(screen.getByText('Garage door controller'));
  const close = screen.getByRole('button', { name: 'Close panel' });
  fireEvent.keyDown(close, { key: 'Tab', shiftKey: true });
  expect(screen.getByRole('button', { pressed: true })).toHaveFocus();
  fireEvent.keyDown(document.activeElement!, { key: 'Tab' });
  expect(close).toHaveFocus();
});

test('programming panel keeps link labels unstyled and marks experimental heading for black text', () => {
  render(<ProgrammingPanel textColor="black" />);
  expect(screen.getByText('GitHub').style.color).toBe('');
  expect(screen.getByText('Experimental:').style.color).toBe('black');
  expect(screen.getByText('Experimental:').style.textShadow).toBe('none');
});

test('panels preserve contrast, links, typography and standalone styling boundary', () => {
  const color = getReadableTextColorForRgb([255, 255, 255]);
  const { container, rerender } = render(<ProgrammingPanel textColor={color} />);
  expect(container.querySelector('#programming-links')).toBeInTheDocument();
  expect(screen.getAllByRole('link')).toHaveLength(4);
  expect(container.querySelector('a button')).toBeNull();
  expect(screen.getByRole('link', { name: /GitHub/ })).toHaveAttribute('href', 'https://github.com/mattv8');
  rerender(<PlaceholderPanel />);
  expect(container.querySelector('#placeholder-panel')).toHaveClass('placeholderRoot');
});

test('route CSS scopes ordinary selectors', () => {
  for (const [file, root] of [['Landing.module.css', 'landingRoot'], ['Placeholder.module.css', 'placeholderRoot']]) {
    const css = fs.readFileSync(path.join(process.cwd(), 'styles', file), 'utf8');
    const selectors = css.split('\n').map((line) => line.trim()).filter((line) => line && !line.startsWith('@') && !line.startsWith('}'));
    expect(selectors.every((selector) => selector.startsWith(`:where(.${root})`))).toBe(true);
  }
});
