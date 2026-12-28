import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import path from 'path';
import { assertScopedCssModule } from '@/__tests__/support/css-isolation';
import ProgrammingPage from '@/pages/programming';
import type { HexGridProps } from '@/components/hex/HexGrid';
import type { HexTileProps } from '@/components/hex/HexTile';
import { ArrivalScrollContext } from '@/hooks/useArrivalScroll';
import { computeHexGridLayout } from '@/lib/hex-math';

const router = { isReady: true, query: {} as Record<string, string>, replace: jest.fn() };
jest.mock('next/router', () => ({ useRouter: () => router }));
jest.mock('next/head', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
jest.mock('@/components/hex/HexGrid', () => ({
  HexGrid: (props: HexGridProps) => {
    const layout = computeHexGridLayout(props.items, props.desktopWidth, false, props.settings);
    return <div id={props.id}>{props.items.map(({ id }) => props.renderTile({
      id, slot: layout.slots[id], isMobile: false,
      spawnPoint: layout.spawnPoint, spawnReady: true,
    }))}</div>;
  },
}));
jest.mock('@/components/hex/HexTile', () => ({
  HexTile: (props: HexTileProps) => <div id={props.id} data-top={props.squaredDimensions?.top}>
    {!props.isSquared && <button className="hex_button" title={props.buttonTitle} onClick={props.onActivate}>{props.title}</button>}
    {props.isSquared && props.squaredContent}
  </div>,
}));

beforeEach(() => { router.isReady = true; router.query = {}; router.replace.mockReset(); });

test('renders projects in order and opens with a shallow URL', () => {
  render(<ProgrammingPage />);
  expect([...document.querySelector('#programming-grid')!.children].map((element) => element.id))
    .toEqual(['project-ragtime', 'project-peppy', 'project-rescue-mission', 'project-textaurant', 'project-openchamber', 'project-post-portal', 'project-open-tally', 'project-inspection-software', 'project-trace']);
  fireEvent.click(screen.getByTitle(/RAGtime:/));
  expect(screen.getByRole('dialog', { name: 'RAGtime' })).toBeInTheDocument();
  expect(router.replace).toHaveBeenCalledWith({ pathname: '/programming', query: { project: 'ragtime' } }, undefined, { shallow: true, scroll: false });
});

test('honours ready deep links and ignores unknown projects', () => {
  router.isReady = false; router.query = { project: 'peppy' };
  const { rerender } = render(<ProgrammingPage />);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  router.isReady = true; rerender(<ProgrammingPage />);
  expect(screen.getByRole('dialog', { name: 'Peppy' })).toBeInTheDocument();
  router.query = { project: 'unknown' }; rerender(<ProgrammingPage />);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('an open project is measured again when the window scrolls for the arriving page', () => {
  const page = (arrivalScroll: number) => <ArrivalScrollContext value={arrivalScroll}><ProgrammingPage /></ArrivalScrollContext>;
  const { rerender } = render(page(0));
  const measureGrid = jest.spyOn(document.getElementById('programming-grid')!, 'getBoundingClientRect').mockReturnValue({ top: 249 } as DOMRect);
  const tile = document.getElementById('project-peppy');
  router.query = { project: 'peppy' };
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

test('the tab title follows the open project, the next project, and closing', () => {
  render(<ProgrammingPage />);
  expect(document.title).toBe('Software projects | Matt Visnovsky');
  fireEvent.click(screen.getByTitle(/RAGtime:/));
  expect(document.title).toBe('RAGtime | Matt Visnovsky');
  fireEvent.click(screen.getByRole('button', { name: /next.*peppy/i }));
  expect(document.title).toBe('Peppy | Matt Visnovsky');
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(document.title).toBe('Software projects | Matt Visnovsky');
});

test('navigation wraps, respects thumbnails, and restores focus to the displayed tile', async () => {
  render(<ProgrammingPage />);
  fireEvent.click(screen.getByTitle(/RAGtime:/));
  fireEvent.click(screen.getByRole('button', { name: /next.*peppy/i }));
  const thumbnail = screen.getAllByRole('button', { pressed: true })[0];
  thumbnail.focus();
  fireEvent.keyDown(thumbnail, { key: 'ArrowRight' });
  expect(screen.getByRole('dialog', { name: 'Peppy' })).toBeInTheDocument();
  fireEvent.keyDown(window, { key: 'ArrowLeft' });
  expect(screen.getByRole('dialog', { name: 'RAGtime' })).toBeInTheDocument();
  fireEvent.keyDown(window, { key: 'ArrowLeft' });
  expect(screen.getByRole('dialog', { name: 'Trace' })).toBeInTheDocument();
  fireEvent.keyDown(window, { key: 'ArrowRight' });
  fireEvent.keyDown(window, { key: 'ArrowRight' });
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(router.replace).toHaveBeenLastCalledWith({ pathname: '/programming', query: {} }, undefined, { shallow: true, scroll: false });
  await waitFor(() => expect(document.querySelector('#project-peppy .hex_button')).toHaveFocus());
});

test('project navigation resets the content scroll position', () => {
  render(<ProgrammingPage />);
  fireEvent.click(screen.getByTitle(/RAGtime:/));
  const dialog = screen.getByRole('dialog', { name: 'RAGtime' });
  const scroll = dialog.querySelector<HTMLElement>('[data-dialog-scroll]')!;
  scroll.scrollTo = jest.fn();
  fireEvent.click(screen.getByRole('button', { name: /next.*peppy/i }));
  expect(scroll.scrollTo).toHaveBeenCalledWith(0, 0);
  expect(screen.getByRole('dialog', { name: 'Peppy' }).querySelector('[data-case-study]')).toHaveFocus();
});

test('project links distinguish internal navigation from external links', () => {
  router.query = { project: 'inspection-software' };
  const { rerender } = render(<ProgrammingPage />);
  for (const [name, href] of [
    ['How the software works', '/programming/machine-vision'],
    ['How the fixture was built', '/engineering/optical-inspection'],
  ]) {
    const link = screen.getByRole('link', { name });
    expect(link).toHaveAttribute('href', href);
    expect(link).not.toHaveAttribute('target');
    expect(link.querySelector('svg')).toBeNull();
  }
  router.query = { project: 'open-tally' };
  rerender(<ProgrammingPage />);
  const hardware = screen.getByRole('link', { name: 'How I built the lights' });
  expect(hardware).toHaveAttribute('href', '/engineering/open-tally');
  expect(hardware).not.toHaveAttribute('target');
  expect(screen.getByRole('link', { name: /Source.*opens in new tab/ })).toHaveAttribute('href', 'https://github.com/mattv8/open-tally');
  router.query = { project: 'trace' };
  rerender(<ProgrammingPage />);
  const trace = screen.getByRole('link', { name: 'How it simulates a board' });
  expect(trace).toHaveAttribute('href', '/programming/trace');
  expect(trace).not.toHaveAttribute('target');
  const internal = screen.getByRole('link', { name: 'Garage door controller' });
  expect(internal).toHaveAttribute('href', '/engineering?project=garage-controller');
  expect(internal).not.toHaveAttribute('target');
  expect(internal.querySelector('svg')).toBeNull();
  router.query = { project: 'ragtime' };
  rerender(<ProgrammingPage />);
  const external = screen.getByRole('link', { name: /Source.*opens in new tab/ });
  expect(external).toHaveAttribute('target', '_blank');
  expect(external.querySelector('svg')).not.toBeNull();
});

test.each(['altKey', 'ctrlKey', 'metaKey', 'shiftKey'])('modified arrows with %s do not navigate or prevent browser shortcuts', (modifier) => {
  render(<ProgrammingPage />);
  fireEvent.click(screen.getByTitle(/RAGtime:/));
  router.replace.mockClear();
  for (const key of ['ArrowLeft', 'ArrowRight']) {
    const event = new KeyboardEvent('keydown', { key, [modifier]: true, bubbles: true, cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(screen.getByRole('dialog', { name: 'RAGtime' })).toBeInTheDocument();
  }
  expect(router.replace).not.toHaveBeenCalled();
});

test('styles are scoped to the programming root', () => {
  assertScopedCssModule(path.join(process.cwd(), 'styles', 'Programming.module.css'), ':where(.programmingRoot)');
});
