import { act, fireEvent, render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import path from 'path';
import { assertScopedCssModule, extractTopLevelRuleSelectors } from '@/__tests__/support/css-isolation';
import LandingPage from '@/pages/index';
import EngineeringPage from '@/pages/engineering';
import { projects } from '@/lib/engineering/projects';
import { PlaceholderPanel } from '@/components/landing/PlaceholderPanel';
import { LANDING_MANIFEST } from '@/generated/landing-manifest';
import { computeHexGridLayout, computeRadialSpread } from '@/lib/hex-math';
import type { HexGridProps } from '@/components/hex/HexGrid';
import type { HexTileProps } from '@/components/hex/HexTile';
import { ArrivalScrollContext } from '@/hooks/useArrivalScroll';

const prefetch = jest.fn().mockResolvedValue(undefined);
const push = jest.fn();
const replace = jest.fn();
const router = { prefetch, push, replace, isReady: true, pathname: '/engineering', query: {} as { project?: string } };
jest.mock('next/router', () => ({ useRouter: () => router }));
jest.mock('next/head', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
jest.mock('@/components/hex/HexGrid', () => ({
  HexGrid: (props: HexGridProps) => {
    const layout = computeHexGridLayout(props.items, 708, false, props.settings);
    return <div id={props.id} onMouseEnter={props.onGridMouseEnter} onMouseLeave={props.onGridMouseLeave}>
      {props.items.map(({ id }) => props.renderTile({
        id, slot: layout.slots[id], isMobile: false,
        spawnPoint: layout.spawnPoint, spawnReady: true,
      }))}
    </div>;
  },
}));
jest.mock('@/components/hex/HexTile', () => ({
  HexTile: (props: HexTileProps) => <div data-testid={props.id} data-image={props.backgroundImage}
    data-x={props.offsetOverride?.x} data-y={props.offsetOverride?.y} data-duration={props.transitionDurationMs}
    data-height={props.squaredDimensions?.height} data-top={props.squaredDimensions?.top} data-href={props.href} data-link-label={props.linkLabel}>
    {props.href
      ? <a href={props.href} onClick={(event) => event.preventDefault()}>{props.title}</a>
      : <button title={props.buttonTitle} onClick={props.onActivate} onMouseEnter={props.onMidpointForward}>{props.buttonTitle ?? props.title ?? props.id}</button>}
    {props.isSquared && props.squaredContent}
  </div>,
}));

const originalFetch = global.fetch;
beforeEach(() => {
  prefetch.mockClear();
  push.mockClear();
  replace.mockClear();
  router.isReady = true;
  router.pathname = '/engineering';
  router.query = {};
  global.fetch = jest.fn().mockResolvedValue({});
});

async function renderLanding() {
  const NativeImage = window.Image;
  jest.spyOn(window, 'Image').mockImplementation(() => {
    const image = new NativeImage();
    image.decode = async () => {};
    queueMicrotask(() => image.dispatchEvent(new Event('load')));
    return image;
  });
  const result = render(<LandingPage rng={() => 0} />);
  await screen.findByTitle('Shuffle images!!');
  return result;
}

afterEach(() => { global.fetch = originalFetch; jest.restoreAllMocks(); });

test('reserves the server-rendered grid and reveals one shuffled set after hydration', async () => {
  const initial = renderToString(<LandingPage rng={() => 0} />);
  expect(initial).toContain('id="landing-grid"');
  expect(initial).not.toContain('Shuffle images!!');
  const { container } = await renderLanding();
  expect([...container.querySelector('#landing-grid')!.children].map((element) => element.getAttribute('data-testid')))
    .toEqual(['server', 'resume', 'programming', 'film', 'logo', 'livestreaming', 'engineering']);
  const first = screen.getByTestId('server').getAttribute('data-image');
  expect(first).toBe(LANDING_MANIFEST.categories.server![1].src);
  await act(async () => { fireEvent.click(screen.getByTitle('Shuffle images!!')); });
  expect(screen.getByTestId('server').getAttribute('data-image')).not.toBe(first);
  expect(global.fetch).not.toHaveBeenCalled();
  expect(screen.getByText(LANDING_MANIFEST.updatedAt)).toBeInTheDocument();
  expect(screen.getByRole('img', { name: 'love' }).querySelector('svg')).toBeInTheDocument();
});

test('spreads absolute coordinates and prefetches at the callback', async () => {
  await renderLanding();
  const grid = document.getElementById('landing-grid')!;
  const layout = computeHexGridLayout([
    { id: 'server' }, { id: 'resume' }, { id: 'programming' }, { id: 'film' },
    { id: 'logo', isLogo: true }, { id: 'livestreaming' }, { id: 'inv-1', isInvisible: true },
    { id: 'engineering' }, { id: 'inv-2', isInvisible: true },
  ], 708, false, { hexWidth: 275, margin: 10 });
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
  fireEvent.mouseEnter(screen.getByText('Programming'));
  fireEvent.mouseEnter(screen.getByText('Film Portfolio'));
  fireEvent.mouseEnter(screen.getByText('About Me'));
  expect(prefetch.mock.calls.map(([route]) => route)).toEqual(['/server', '/running', '/programming', '/film', '/resume']);
  expect(global.fetch).toHaveBeenCalledWith('/api/servers');
  expect(global.fetch).toHaveBeenCalledWith('/api/running?limit=18');
});

test('About Me navigates to the resume without opening a dialog', async () => {
  await renderLanding();
  fireEvent.click(screen.getByText('About Me'));
  expect(push).toHaveBeenCalledWith('/resume');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('engineering tile navigates to the engineering gallery', async () => {
  await renderLanding();
  fireEvent.mouseEnter(screen.getByText('Engineering'));
  expect(prefetch).toHaveBeenCalledWith('/engineering');
  fireEvent.click(screen.getByText('Engineering'));
  expect(push).toHaveBeenCalledWith('/engineering');
  expect(screen.queryByRole('dialog', { name: 'Engineering' })).not.toBeInTheDocument();
});

test('engineering project selection binds its description and gallery and closes on Escape', () => {
  const project = projects.find(({ slug }) => slug === 'surface-stands')!;
  render(<EngineeringPage />);
  fireEvent.click(screen.getByText(project.title));
  expect(screen.getByRole('dialog', { name: project.title })).toBeInTheDocument();
  expect(replace).toHaveBeenCalledWith({ pathname: '/engineering', query: { project: project.slug } }, undefined, { shallow: true, scroll: false });
  expect(screen.getByText(project.description)).toBeInTheDocument();
  expect(screen.getByRole('img', { name: project.images[0].alt })).toHaveAttribute('src', project.images[0].src);
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(screen.queryByRole('dialog', { name: project.title })).not.toBeInTheDocument();
  expect(replace).toHaveBeenLastCalledWith({ pathname: '/engineering', query: {} }, undefined, { shallow: true, scroll: false });
});

test('engineering opens eligible deep links only when the router is ready', () => {
  router.isReady = false;
  router.query = { project: 'garage-controller' };
  const { rerender } = render(<EngineeringPage />);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  router.isReady = true;
  rerender(<EngineeringPage />);
  expect(screen.getByRole('dialog', { name: 'Garage door controller' })).toBeInTheDocument();
  const linkedTop = screen.getByTestId('project-garage-controller').getAttribute('data-top');
  router.query = { project: 'optical-inspection' };
  rerender(<EngineeringPage />);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  router.query = { project: 'unknown' };
  rerender(<EngineeringPage />);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  fireEvent.click(screen.getByText('Garage door controller'));
  expect(screen.getByTestId('project-garage-controller')).toHaveAttribute('data-top', linkedTop);
});

test('an open engineering project is measured again after an arrival scroll and after a resize', () => {
  const page = (arrivalScroll: number) => <ArrivalScrollContext value={arrivalScroll}><EngineeringPage /></ArrivalScrollContext>;
  const { rerender } = render(page(0));
  const measureGrid = jest.spyOn(document.getElementById('engineering-grid-wrapper')!, 'getBoundingClientRect').mockReturnValue({ top: 249 } as DOMRect);
  const tile = screen.getByTestId('project-garage-controller');
  router.query = { project: 'garage-controller' };
  rerender(page(0));
  expect(tile).toHaveAttribute('data-top', 'calc(max(64px, 8dvh) - 249px)');
  measureGrid.mockReturnValue({ top: 184 } as DOMRect);
  rerender(page(1));
  expect(tile).toHaveAttribute('data-top', 'calc(max(64px, 8dvh) - 184px)');
  measureGrid.mockReturnValue({ top: 120 } as DOMRect);
  fireEvent(window, new Event('resize'));
  expect(tile).toHaveAttribute('data-top', 'calc(max(64px, 8dvh) - 120px)');

  fireEvent.keyDown(window, { key: 'Escape' });
  measureGrid.mockClear();
  rerender(page(2));
  fireEvent(window, new Event('resize'));
  expect(measureGrid).not.toHaveBeenCalled();
});

test('engineering projects route optical inspection to its full page', () => {
  render(<EngineeringPage />);
  expect(projects.map(({ slug }) => slug)).toEqual([
    'open-tally', 'optical-inspection', 'augment-assembly-tool', 'gap-balancing-sizer',
    'porous-structure-tools', 'garage-controller', 'surface-stands', 'treadmill-controller', 'sony-remote', 'other-builds',
  ]);
  expect(screen.getByTestId('project-optical-inspection')).toHaveAttribute('data-href', '/engineering/optical-inspection');
  expect(screen.getByTestId('project-optical-inspection')).toHaveAttribute('data-link-label', 'Optical inspection, full project page');
});

test('sizer tile links directly to its case study without opening a dialog', () => {
  render(<EngineeringPage />);
  expect(screen.getByTestId('project-gap-balancing-sizer')).toHaveAttribute('data-href', '/engineering/gap-balancing-sizer');
  fireEvent.click(screen.getByText('Gap Balancing Sizer'));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test.each(['gap-balancing-sizer', 'open-tally', 'sony-remote'])('legacy %s query replaces the URL only after the router is ready', (slug) => {
  router.isReady = false;
  router.query = { project: slug };
  const { rerender } = render(<EngineeringPage />);
  expect(replace).not.toHaveBeenCalled();
  router.isReady = true;
  rerender(<EngineeringPage />);
  expect(replace).toHaveBeenCalledTimes(1);
  expect(replace).toHaveBeenCalledWith(`/engineering/${slug}`);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  rerender(<EngineeringPage />);
  expect(replace).toHaveBeenCalledTimes(1);
});

test('engineering tab title follows the open project and returns to the gallery title', () => {
  const project = projects.find(({ slug }) => slug === 'surface-stands')!;
  render(<EngineeringPage />);
  expect(document.title).toBe('Engineering projects | Matt Visnovsky');
  fireEvent.click(screen.getByText(project.title));
  expect(document.title).toBe(`${project.title} | Matt Visnovsky`);
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(document.title).toBe('Engineering projects | Matt Visnovsky');
});

test('engineering does not redirect while the router already describes another page', () => {
  router.pathname = '/programming';
  router.query = { project: 'open-tally' };
  render(<EngineeringPage />);
  expect(replace).not.toHaveBeenCalled();
});

test('the gallery tab loop skips unselected thumbnails', () => {
  render(<EngineeringPage />);
  fireEvent.click(screen.getByText('Garage door controller'));
  const close = screen.getByRole('button', { name: 'Close panel' });
  fireEvent.keyDown(close, { key: 'Tab', shiftKey: true });
  expect(screen.getByRole('link', { name: 'Trace case study' })).toHaveFocus();
  fireEvent.keyDown(document.activeElement!, { key: 'Tab' });
  expect(close).toHaveFocus();
});

test('programming tile routes to the gallery without opening a dialog', async () => {
  await renderLanding();
  fireEvent.click(screen.getByText('Programming'));
  expect(push).toHaveBeenCalledWith('/programming');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('placeholder panel keeps standalone styling boundary', () => {
  const { container } = render(<PlaceholderPanel />);
  expect(container.querySelector('#placeholder-panel')).toHaveClass('placeholderRoot');
});

test('route CSS scopes ordinary selectors', () => {
  for (const [file, root] of [['Landing.module.css', 'landingRoot'], ['Placeholder.module.css', 'placeholderRoot']]) {
    assertScopedCssModule(path.join(process.cwd(), 'styles', file), `:where(.${root})`);
  }
});

test('CSS selector extraction respects functional commas and skips keyframes', () => {
  expect(extractTopLevelRuleSelectors(`
    :where(.root, .other) .item, :where(.root) :is(.a, .b) { color: red; }
    @media (min-width: 1px) { :where(.root) .nested { color: blue; } }
    @keyframes fade { from { opacity: 0; } 100% { opacity: 1; } }
    @-webkit-keyframes fade { 0% { opacity: 0; } to { opacity: 1; } }
  `)).toEqual([':where(.root, .other) .item', ':where(.root) :is(.a, .b)', ':where(.root) .nested']);
});
