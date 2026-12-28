import { act, fireEvent, render, screen, within } from '@testing-library/react';
import Router, { useRouter } from 'next/router';
import { useLayoutEffect, type ReactNode } from 'react';
import { renderToString } from 'react-dom/server';
import AppShell from '@/components/layout/AppShell';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { useArrivalScroll } from '@/hooks/useArrivalScroll';
import { PAGE_TRANSITION_MS } from '@/lib/ui-constants';

jest.mock('next/router', () => ({
  __esModule: true,
  default: { events: { on: jest.fn(), off: jest.fn() }, beforePopState: jest.fn() },
  useRouter: jest.fn(),
}));

type Handler = (url: string, options: { shallow: boolean }) => void;
const handlers: Record<string, Handler> = {};
const scrollYDescriptor = Object.getOwnPropertyDescriptor(window, 'scrollY');
let popHandler: () => boolean;
const router = {
  pathname: '/',
  asPath: '/',
  events: {
    on: jest.fn((event: string, handler: Handler) => { handlers[event] = handler; }),
    off: jest.fn((event: string) => { delete handlers[event]; }),
  },
  beforePopState: jest.fn((handler: () => boolean) => { popHandler = handler; }),
};

function trip(rerender: ReturnType<typeof render>['rerender'], url: string, key: string, options: { pop?: boolean; shallow?: boolean; wait?: boolean; page?: ReactNode } = {}) {
  const shallow = options.shallow ?? false;
  act(() => { if (options.pop) popHandler(); handlers.routeChangeStart(url, { shallow }); });
  window.history.replaceState({ key }, '');
  router.pathname = url.split(/[?#]/)[0];
  router.asPath = url;
  rerender(<AppShell>{options.page ?? <p>{url}</p>}</AppShell>);
  act(() => { handlers.routeChangeComplete(url, { shallow }); if (options.wait !== false) jest.advanceTimersByTime(PAGE_TRANSITION_MS); });
}

/** An in-page link or a step back over one. The router reports these without any routeChange event. */
function hashTrip(url: string, key: string, options: { pop?: boolean } = {}) {
  act(() => {
    if (options.pop) popHandler();
    window.history.replaceState({ key }, '');
    router.asPath = url;
    handlers.hashChangeComplete(url, { shallow: false });
  });
}

function cancelled() {
  (handlers.routeChangeError as unknown as (error: { cancelled: boolean }, url: string, options: { shallow: boolean }) => void)(
    { cancelled: true }, '/film', { shallow: false },
  );
}

beforeEach(() => {
  jest.useFakeTimers();
  window.history.replaceState({ key: 'home' }, '');
  document.title = 'Home';
  router.pathname = '/';
  router.asPath = '/';
  (useRouter as jest.Mock).mockReturnValue(router);
  (Router.events.on as jest.Mock).mockImplementation(router.events.on);
  (Router.events.off as jest.Mock).mockImplementation(router.events.off);
  (Router.beforePopState as jest.Mock).mockImplementation(router.beforePopState);
  jest.spyOn(window, 'scrollTo').mockImplementation(() => {});
});

test('keeps its fade timer across fresh router objects and moves the badge with the page', () => {
  (useRouter as jest.Mock).mockImplementation(() => ({ ...router }));
  const { container, rerender } = render(<AppShell><p>First</p></AppShell>);
  const content = container.querySelector('#page-content');
  expect(container.querySelector('#bgvideo')).toHaveStyle({ opacity: '0' });
  act(() => handlers.routeChangeStart('/server', { shallow: false }));
  router.pathname = '/server';
  router.asPath = '/server';
  rerender(<AppShell><p>Second</p></AppShell>);
  act(() => handlers.routeChangeComplete('/server', { shallow: false }));
  rerender(<AppShell><p>Second updated</p></AppShell>);
  act(() => jest.advanceTimersByTime(500));
  expect(content).toHaveAttribute('data-transition-state', 'in');
  expect(content).toContainElement(screen.getByRole('link', { name: 'Back to Home' }));
});

test('a video error leaves readiness polling active until the shell unmounts', () => {
  const setIntervalSpy = jest.spyOn(window, 'setInterval');
  const { container, unmount } = render(<AppShell><p>Page</p></AppShell>);
  const video = container.querySelector('video')!;
  const timersBeforeError = jest.getTimerCount();
  expect(setIntervalSpy).toHaveBeenCalledWith(expect.any(Function), 100);
  expect(timersBeforeError).toBeGreaterThan(0);
  fireEvent.error(video);
  act(() => jest.advanceTimersByTime(500));
  expect(video).toHaveStyle({ opacity: '0' });
  expect(jest.getTimerCount()).toBe(timersBeforeError);
  unmount();
  expect(jest.getTimerCount()).toBe(0);
});

afterEach(() => {
  if (scrollYDescriptor) Object.defineProperty(window, 'scrollY', scrollYDescriptor);
  else Reflect.deleteProperty(window, 'scrollY');
  jest.restoreAllMocks();
  jest.useRealTimers();
});

test.each([
  ['/server', true],
  ['/running', true],
  ['/', false],
  ['/film', true],
  ['/resume', true],
  ['/programming', true],
  ['/placeholder', true],
  ['/404', true],
])('renders persistent elements and badge on %s', (path, visible) => {
  router.pathname = path;
  const { container } = render(<AppShell fontClassName="font"><p>Page</p></AppShell>);
  const video = container.querySelector('video');
  expect(video).toHaveAttribute('id', 'bgvideo');
  expect(video).toHaveAttribute('playsinline');
  expect(video?.muted).toBe(true);
  expect(container.querySelector('#rounded-edges-10')).toBeInTheDocument();
  expect(container.querySelector('#rounded-edges-5')).toBeInTheDocument();
  expect(container.querySelector('#outline')).toBeInTheDocument();
  for (const filter of container.querySelectorAll('filter')) {
    expect(filter).toHaveAttribute('x', '-25%');
    expect(filter).toHaveAttribute('width', '150%');
  }
  expect(screen.queryByRole('link', { name: 'Back to Home' }) !== null).toBe(visible);
});

test('renders the engineering home badge with its default variant and no inline styles', () => {
  router.pathname = '/engineering';
  const { container } = render(<AppShell><p>Page</p></AppShell>);
  const badge = container.querySelector('#home-hex-link');
  expect(badge).toHaveAttribute('data-variant', 'light');
  expect(badge).not.toHaveAttribute('style');
});

test('transitions, restores scroll on back, and never pushes history', () => {
  const push = jest.spyOn(window.history, 'pushState');
  const { container, rerender } = render(<AppShell><p>First</p></AppShell>);
  Object.defineProperty(window, 'scrollY', { configurable: true, value: 120 });
  act(() => handlers.routeChangeStart('/server', { shallow: false }));
  expect(container.querySelector('#page-content')).toHaveAttribute('data-transition-state', 'out');
  rerender(<AppShell><p>Second</p></AppShell>);
  expect(screen.getByText('First')).toBeInTheDocument();
  act(() => handlers.routeChangeComplete('/server', { shallow: false }));
  act(() => jest.advanceTimersByTime(500));
  expect(screen.getByText('Second')).toBeInTheDocument();
  expect(window.scrollTo).toHaveBeenLastCalledWith(0, 0);
  Object.defineProperty(window, 'scrollY', { configurable: true, value: 40 });
  act(() => { popHandler(); handlers.routeChangeStart('/', { shallow: false }); handlers.routeChangeComplete('/', { shallow: false }); });
  act(() => jest.advanceTimersByTime(500));
  expect(window.scrollTo).toHaveBeenLastCalledWith(0, 120);
  expect(push).not.toHaveBeenCalled();
  act(() => { handlers.routeChangeStart('/film', { shallow: false }); handlers.routeChangeError('/film', { shallow: false }); });
  expect(container.querySelector('#page-content')).toHaveAttribute('data-transition-state', 'in');
});

test('shallow navigation preserves the transition and scroll, and saves the updated route', () => {
  router.pathname = '/programming';
  router.asPath = '/programming';
  const { container } = render(<AppShell><p>Gallery</p></AppShell>);
  const content = container.querySelector('#page-content');
  (window.scrollTo as jest.Mock).mockClear();
  act(() => {
    popHandler();
    handlers.routeChangeStart('/programming?project=peppy', { shallow: true });
  });
  expect(content).toHaveAttribute('data-transition-state', 'in');
  act(() => {
    handlers.routeChangeComplete('/programming?project=peppy', { shallow: true });
    jest.advanceTimersByTime(500);
  });
  expect(window.scrollTo).not.toHaveBeenCalled();

  Object.defineProperty(window, 'scrollY', { configurable: true, value: 230 });
  act(() => {
    handlers.routeChangeStart('/film', { shallow: false });
    handlers.routeChangeComplete('/film', { shallow: false });
    jest.advanceTimersByTime(500);
  });
  expect(window.scrollTo).toHaveBeenLastCalledWith(0, 0);
  act(() => {
    popHandler();
    handlers.routeChangeStart('/programming?project=peppy', { shallow: false });
    handlers.routeChangeComplete('/programming?project=peppy', { shallow: false });
    jest.advanceTimersByTime(500);
  });
  expect(window.scrollTo).toHaveBeenLastCalledWith(0, 230);
});

test.each(['server', 'running', 'small'] as const)('renders %s spinner and label', (variant) => {
  render(<LoadingSpinner variant={variant} label="Please wait" />);
  expect(screen.getByRole('status')).toHaveAttribute('data-spinner-variant', variant);
  expect(screen.getByText('Please wait')).toBeInTheDocument();
});

test('navigates back and forward through known pages', () => {
  const go = jest.spyOn(window.history, 'go').mockImplementation(() => {});
  const { container, rerender } = render(<AppShell><p>Home</p></AppShell>);
  expect(container.querySelector('#site-header')).not.toBeInTheDocument();
  trip(rerender, '/film', 'film');
  const back = within(screen.getByRole('navigation', { name: 'Previous page' })).getByRole('link', { name: 'Back to Home' });
  expect(back).toHaveAttribute('href', '/');
  fireEvent.click(back);
  expect(go).toHaveBeenCalledWith(-1);
  trip(rerender, '/server', 'server');
  document.title = 'Homelab';
  trip(rerender, '/film', 'film', { pop: true });
  fireEvent.click(screen.getByRole('link', { name: 'Forward to Homelab' }));
  expect(go).toHaveBeenCalledWith(1);
});

test('the landing page never shows a header, and the next page still names it', () => {
  const { container, rerender } = render(<AppShell><p>Home</p></AppShell>);
  expect(container.querySelector('#site-header')).not.toBeInTheDocument();
  trip(rerender, '/film', 'film');
  document.title = 'Film';
  trip(rerender, '/', 'home', { pop: true });
  expect(container.querySelector('#site-header')).not.toBeInTheDocument();
  trip(rerender, '/server', 'server');
  expect(within(screen.getByRole('navigation', { name: 'Previous page' })).getByRole('link', { name: 'Back to Home' })).toHaveAttribute('href', '/');
});

test('restoring from the browser cache drops only forward links', () => {
  const { rerender } = render(<AppShell><p>Home</p></AppShell>);
  trip(rerender, '/film', 'film');
  const back = within(screen.getByRole('navigation', { name: 'Previous page' })).getByRole('link');
  act(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  expect(back).toBeInTheDocument();
  trip(rerender, '/server', 'server');
  document.title = 'Homelab';
  trip(rerender, '/film', 'film', { pop: true });
  expect(screen.getByRole('link', { name: 'Forward to Homelab' })).toBeInTheDocument();
  act(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: false })));
  expect(screen.getByRole('link', { name: 'Forward to Homelab' })).toBeInTheDocument();
  act(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  expect(screen.queryByRole('link', { name: 'Forward to Homelab' })).not.toBeInTheDocument();
});

test('a quick return drops a forward target replaced by the new entry', () => {
  const { rerender } = render(<AppShell><p>Home</p></AppShell>);
  trip(rerender, '/film', 'film');
  trip(rerender, '/server', 'server');
  document.title = 'Homelab';
  trip(rerender, '/film', 'film', { pop: true });
  expect(screen.getByRole('link', { name: 'Forward to Homelab' })).toBeInTheDocument();
  trip(rerender, '/running', 'running', { wait: false });
  expect(screen.getByRole('link', { name: 'Forward to Homelab', hidden: true })).toBeInTheDocument();
  trip(rerender, '/film', 'film', { pop: true });
  expect(screen.queryByRole('navigation', { name: 'Previous page' })).not.toBeInTheDocument();
});

test('a quick return preserves a back target and its distance', () => {
  const go = jest.spyOn(window.history, 'go').mockImplementation(() => {});
  const { rerender } = render(<AppShell><p>Home</p></AppShell>);
  trip(rerender, '/film', 'film');
  expect(within(screen.getByRole('navigation', { name: 'Previous page' })).getByRole('link')).toHaveAttribute('href', '/');
  trip(rerender, '/server', 'server', { wait: false });
  trip(rerender, '/film', 'film', { pop: true });
  const link = within(screen.getByRole('navigation', { name: 'Previous page' })).getByRole('link', { name: 'Back to Home' });
  fireEvent.click(link);
  expect(go).toHaveBeenCalledWith(-1);
});

test('a shallow history jump between entries of the same page realigns the target', () => {
  const go = jest.spyOn(window.history, 'go').mockImplementation(() => {});
  const { rerender } = render(<AppShell><p>Home</p></AppShell>);
  trip(rerender, '/programming?project=trace', 'programming-a');
  trip(rerender, '/film', 'film');
  trip(rerender, '/engineering?project=garage-controller', 'engineering');
  document.title = 'Engineering';
  trip(rerender, '/programming?project=trace', 'programming-b');
  expect(screen.getByRole('link', { name: 'Back to Engineering' })).toBeInTheDocument();
  trip(rerender, '/programming?project=trace', 'programming-a', { pop: true, shallow: true });
  const link = screen.getByRole('link', { name: 'Forward to Engineering' });
  expect(link).toHaveAttribute('href', '/engineering?project=garage-controller');
  fireEvent.click(link);
  expect(go).toHaveBeenCalledWith(2);
});

test('opening and closing a project keeps the label and offset of the previous page', () => {
  const go = jest.spyOn(window.history, 'go').mockImplementation(() => {});
  const { rerender } = render(<AppShell><p>Home</p></AppShell>);
  trip(rerender, '/film', 'film');
  document.title = 'Film';
  trip(rerender, '/programming', 'programming');
  trip(rerender, '/programming?project=trace', 'programming', { shallow: true });
  trip(rerender, '/programming', 'programming', { shallow: true });
  const link = screen.getByRole('link', { name: 'Back to Film' });
  expect(link).toHaveAttribute('href', '/film');
  fireEvent.click(link);
  expect(go).toHaveBeenCalledWith(-1);
});

test('an in-page link moves the previous page one step further away', () => {
  const go = jest.spyOn(window.history, 'go').mockImplementation(() => {});
  const { rerender } = render(<AppShell><p>Home</p></AppShell>);
  trip(rerender, '/programming/trace', 'trace');
  hashTrip('/programming/trace#why', 'trace-why');
  const link = within(screen.getByRole('navigation', { name: 'Previous page' })).getByRole('link', { name: 'Back to Home' });
  fireEvent.click(link);
  expect(go).toHaveBeenLastCalledWith(-2);
  hashTrip('/programming/trace', 'trace', { pop: true });
  fireEvent.click(link);
  expect(go).toHaveBeenLastCalledWith(-1);
});

test('restores the position left after an in-page link', () => {
  const { rerender } = render(<AppShell><p>Home</p></AppShell>);
  trip(rerender, '/programming/trace', 'trace');
  hashTrip('/programming/trace#why', 'trace-why');
  Object.defineProperty(window, 'scrollY', { configurable: true, value: 700 });
  trip(rerender, '/engineering/open-tally', 'tally');
  trip(rerender, '/programming/trace#why', 'trace-why', { pop: true });
  expect(window.scrollTo).toHaveBeenLastCalledWith(0, 700);
});

test('a step back over an in-page link does not make the next link count as one', () => {
  const { rerender } = render(<AppShell><p>Home</p></AppShell>);
  trip(rerender, '/programming/trace', 'trace');
  hashTrip('/programming/trace#why', 'trace-why');
  hashTrip('/programming/trace', 'trace', { pop: true });
  document.title = 'Simulating a board';
  trip(rerender, '/engineering/open-tally', 'tally');
  expect(screen.getByRole('link', { name: 'Back to Simulating a board' })).toHaveAttribute('href', '/programming/trace');
  expect(window.scrollTo).toHaveBeenLastCalledWith(0, 0);
});

test('a second completion replaces the previous pending swap timer', () => {
  const { rerender } = render(<AppShell><p>Home</p></AppShell>);
  Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
  trip(rerender, '/film', 'film', { wait: false });
  (window.scrollTo as jest.Mock).mockClear();
  act(() => { handlers.routeChangeComplete('/film', { shallow: false }); jest.advanceTimersByTime(PAGE_TRANSITION_MS); });
  expect(window.scrollTo).toHaveBeenCalledTimes(1);
});

test('provides a normal section link on direct project visits', () => {
  router.pathname = router.asPath = '/engineering/open-tally';
  const go = jest.spyOn(window.history, 'go').mockImplementation(() => {});
  render(<AppShell><p>Project</p></AppShell>);
  const link = screen.getByRole('link', { name: 'Back to Engineering projects' });
  expect(link).toHaveAttribute('href', '/engineering');
  expect(fireEvent.click(link)).toBe(true);
  expect(go).not.toHaveBeenCalled();
});

test('does not follow history on modified clicks, double clicks, or while leaving', () => {
  const go = jest.spyOn(window.history, 'go').mockImplementation(() => {});
  const { rerender } = render(<AppShell><p>Home</p></AppShell>);
  trip(rerender, '/film', 'film');
  const link = within(screen.getByRole('navigation', { name: 'Previous page' })).getByRole('link', { name: 'Back to Home' });
  for (const modifier of ['ctrlKey', 'metaKey', 'shiftKey', 'altKey']) expect(fireEvent.click(link, { [modifier]: true })).toBe(true);
  expect(fireEvent.click(link, { detail: 2 })).toBe(false);
  act(() => handlers.routeChangeStart('/server', { shallow: false }));
  expect(fireEvent.click(link)).toBe(false);
  expect(go).not.toHaveBeenCalled();
});

test('restores on a shallow back to a different page', () => {
  const { container, rerender } = render(<AppShell><p>Home</p></AppShell>);
  Object.defineProperty(window, 'scrollY', { configurable: true, value: 150 });
  trip(rerender, '/film', 'film');
  Object.defineProperty(window, 'scrollY', { configurable: true, value: 20 });
  act(() => { popHandler(); handlers.routeChangeStart('/', { shallow: true }); });
  expect(container.querySelector('#page-content')).toHaveAttribute('data-transition-state', 'out');
  window.history.replaceState({ key: 'home' }, '');
  router.pathname = router.asPath = '/';
  rerender(<AppShell><p>Home</p></AppShell>);
  act(() => { handlers.routeChangeComplete('/', { shallow: true }); jest.advanceTimersByTime(500); });
  expect(window.scrollTo).toHaveBeenLastCalledWith(0, 150);
});

test('a second back after a cancelled first back still restores scroll', () => {
  const { rerender } = render(<AppShell><p>Home</p></AppShell>);
  trip(rerender, '/film', 'film');
  Object.defineProperty(window, 'scrollY', { configurable: true, value: 100 });
  trip(rerender, '/server', 'server');
  Object.defineProperty(window, 'scrollY', { configurable: true, value: 20 });
  document.title = 'Homelab';
  act(() => {
    popHandler();
    handlers.routeChangeStart('/film', { shallow: false });
    popHandler();
    handlers.routeChangeError('/film', { shallow: false });
    handlers.routeChangeStart('/film', { shallow: false });
  });
  window.history.replaceState({ key: 'film' }, '');
  router.pathname = router.asPath = '/film';
  rerender(<AppShell><p>Film</p></AppShell>);
  act(() => { handlers.routeChangeComplete('/film', { shallow: false }); jest.advanceTimersByTime(500); });
  expect(window.scrollTo).toHaveBeenLastCalledWith(0, 100);
  expect(screen.getByRole('link', { name: 'Forward to Homelab' })).toBeInTheDocument();
});

test('stops retrying a scroll restore when the shell unmounts', () => {
  const { unmount } = render(<AppShell><p>Home</p></AppShell>);
  Object.defineProperty(window, 'scrollY', { configurable: true, value: 100 });
  act(() => { handlers.routeChangeStart('/film', { shallow: false }); handlers.routeChangeComplete('/film', { shallow: false }); jest.advanceTimersByTime(500); });
  Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
  act(() => { popHandler(); handlers.routeChangeStart('/', { shallow: false }); handlers.routeChangeComplete('/', { shallow: false }); jest.advanceTimersByTime(500); });
  unmount();
  (window.scrollTo as jest.Mock).mockClear();
  act(() => jest.advanceTimersByTime(500));
  expect(window.scrollTo).not.toHaveBeenCalled();
});

test('keeps the earlier target when a redirect replaces the current entry', () => {
  const { rerender } = render(<AppShell><p>Home</p></AppShell>);
  trip(rerender, '/film', 'film');
  trip(rerender, '/server', 'film');
  expect(within(screen.getByRole('navigation', { name: 'Previous page' })).getByRole('link')).toHaveAttribute('href', '/');
});

test('an unknown back entry discards an earlier history target', () => {
  const { rerender } = render(<AppShell><p>Home</p></AppShell>);
  trip(rerender, '/film', 'film');
  trip(rerender, '/engineering/open-tally', 'unknown', { pop: true });
  expect(screen.getByRole('link', { name: 'Back to Engineering projects' })).toHaveAttribute('href', '/engineering');
});

test('clears the old history link if the next entry has no key', () => {
  const { rerender } = render(<AppShell><p>Home</p></AppShell>);
  trip(rerender, '/film', 'film');
  window.history.replaceState({}, '');
  act(() => handlers.routeChangeStart('/engineering/open-tally', { shallow: false }));
  router.pathname = router.asPath = '/engineering/open-tally';
  rerender(<AppShell><p>Project</p></AppShell>);
  act(() => { handlers.routeChangeComplete('/engineering/open-tally', { shallow: false }); jest.advanceTimersByTime(500); });
  expect(screen.getByRole('link', { name: 'Back to Engineering projects' })).toBeInTheDocument();
});

test('keeps the displayed page while another navigation interrupts the fade', () => {
  const { rerender } = render(<AppShell><p>Home page</p></AppShell>);
  act(() => handlers.routeChangeStart('/film', { shallow: false }));
  window.history.replaceState({ key: 'film' }, '');
  router.pathname = router.asPath = '/film';
  rerender(<AppShell><p>Film page</p></AppShell>);
  act(() => handlers.routeChangeComplete('/film', { shallow: false }));
  act(() => handlers.routeChangeStart('/server', { shallow: false }));
  expect(screen.getByText('Home page')).toBeInTheDocument();
  expect(screen.queryByText('Film page')).not.toBeInTheDocument();
});

test('a cancelled intermediate back retains the page actually displayed', () => {
  const go = jest.spyOn(window.history, 'go').mockImplementation(() => {});
  const { rerender } = render(<AppShell><p>Home</p></AppShell>);
  trip(rerender, '/resume', 'resume');
  trip(rerender, '/film', 'film');
  trip(rerender, '/server', 'server');
  trip(rerender, '/running', 'running');
  document.title = 'Running';
  trip(rerender, '/server', 'server', { pop: true, wait: false });
  act(() => { popHandler(); handlers.routeChangeStart('/film', { shallow: false }); popHandler(); cancelled(); });
  trip(rerender, '/resume', 'resume', { wait: true });
  const link = screen.getByRole('link', { name: 'Forward to Running' });
  expect(link).toHaveAttribute('href', '/running');
  fireEvent.click(link);
  expect(go).toHaveBeenCalledWith(3);
});

test('a cancelled navigation followed by a shallow change records the updated address', () => {
  const { rerender } = render(<AppShell><p>Home</p></AppShell>);
  trip(rerender, '/programming?project=trace', 'programming');
  document.title = 'Programming';
  act(() => { handlers.routeChangeStart('/film', { shallow: false }); cancelled(); });
  trip(rerender, '/programming', 'programming', { shallow: true });
  trip(rerender, '/server', 'server');
  expect(screen.getByRole('link', { name: 'Back to Programming' })).toHaveAttribute('href', '/programming');
});

function restoreOnShortPage({ range = 0, page }: { range?: number; page?: ReactNode } = {}) {
  const { rerender } = render(<AppShell><p>Home</p></AppShell>);
  let position = 120;
  Object.defineProperty(window, 'scrollY', { configurable: true, get: () => position });
  (window.scrollTo as jest.Mock).mockImplementation((_x: number, top: number) => { position = Math.min(top, range); });
  trip(rerender, '/film', 'film');
  trip(rerender, '/', 'home', { pop: true, page });
  return {
    setRange: (value: number) => { range = value; },
    setPosition: (value: number) => { position = value; },
  };
}

test('retries a short page until it reaches the restored position, then stops', () => {
  const page = restoreOnShortPage();
  const scroll = window.scrollTo as jest.Mock;
  scroll.mockClear();
  act(() => jest.advanceTimersByTime(48));
  expect(scroll.mock.calls.length).toBeGreaterThan(1);
  expect(window.scrollY).toBe(0);
  page.setRange(120);
  act(() => jest.advanceTimersByTime(32));
  expect(window.scrollY).toBe(120);
  const calls = scroll.mock.calls.length;
  act(() => jest.advanceTimersByTime(100));
  expect(scroll).toHaveBeenCalledTimes(calls);
});

test('stops retrying when the visitor scrolls', () => {
  const page = restoreOnShortPage();
  (window.scrollTo as jest.Mock).mockClear();
  page.setPosition(10);
  act(() => jest.advanceTimersByTime(48));
  expect(window.scrollTo).not.toHaveBeenCalled();
});

test('stops retrying after the transition deadline', () => {
  restoreOnShortPage();
  act(() => jest.advanceTimersByTime(PAGE_TRANSITION_MS + 32));
  const calls = (window.scrollTo as jest.Mock).mock.calls.length;
  expect(calls).toBeGreaterThan(1);
  act(() => jest.advanceTimersByTime(100));
  expect(window.scrollTo).toHaveBeenCalledTimes(calls);
});

test('stops retrying when another navigation starts', () => {
  restoreOnShortPage();
  (window.scrollTo as jest.Mock).mockClear();
  act(() => { handlers.routeChangeStart('/server', { shallow: false }); jest.advanceTimersByTime(48); });
  expect(window.scrollTo).not.toHaveBeenCalled();
});

function ScrollProbe({ onMeasure }: { onMeasure: (scrollY: number) => void }) {
  const arrivalScroll = useArrivalScroll();
  useLayoutEffect(() => onMeasure(window.scrollY), [arrivalScroll, onMeasure]);
  return null;
}

test('a returning page measures again once the window is scrolled', () => {
  const onMeasure = jest.fn();
  restoreOnShortPage({ range: 120, page: <ScrollProbe onMeasure={onMeasure} /> });
  expect(onMeasure).toHaveBeenLastCalledWith(120);
});

test('a returning page measures again when a retry reaches the restored position', () => {
  const onMeasure = jest.fn();
  const page = restoreOnShortPage({ page: <ScrollProbe onMeasure={onMeasure} /> });
  expect(onMeasure).toHaveBeenLastCalledWith(0);
  page.setRange(120);
  act(() => jest.advanceTimersByTime(48));
  expect(onMeasure).toHaveBeenLastCalledWith(120);
});

describe('still background on the Trace page', () => {
  const STILL_PATH = '/programming/trace';
  const POSTER_PATH = '/assets/videos/BGVideo_2_poster.jpg';
  const VIDEO_PATH = '/assets/videos/BGVideo_2.mp4';

  function openPage(pathname: string) {
    router.pathname = pathname;
    router.asPath = pathname;
    const { container, rerender } = render(<AppShell><p>Page</p></AppShell>);
    const goTo = (nextPathname: string) => {
      act(() => handlers.routeChangeStart(nextPathname, { shallow: false }));
      router.pathname = nextPathname;
      router.asPath = nextPathname;
      rerender(<AppShell><p>Next page</p></AppShell>);
      act(() => handlers.routeChangeComplete(nextPathname, { shallow: false }));
    };
    return { video: container.querySelector('video')!, getVideo: () => container.querySelector('video'), goTo };
  }

  test('a direct visit shows the poster without a source, fade or polling', () => {
    const setIntervalSpy = jest.spyOn(window, 'setInterval');
    const { video } = openPage(STILL_PATH);
    expect(video).toHaveAttribute('poster', POSTER_PATH);
    expect(video.querySelector('source')).toBeNull();
    expect(video).toHaveStyle({ opacity: '1' });
    expect(video.muted).toBe(true);
    expect(setIntervalSpy).not.toHaveBeenCalled();
  });

  test('leaving after a direct visit adds the source to the same visible video', () => {
    const setIntervalSpy = jest.spyOn(window, 'setInterval');
    const { video, getVideo, goTo } = openPage(STILL_PATH);
    goTo('/programming');
    expect(getVideo()).toBe(video);
    expect(video.querySelector('source')).toHaveAttribute('src', VIDEO_PATH);
    expect(video).toHaveStyle({ opacity: '1' });
    Object.defineProperty(video, 'readyState', { configurable: true, value: 4 });
    act(() => jest.advanceTimersByTime(2000));
    expect(video).toHaveStyle({ opacity: '1' });
    expect(setIntervalSpy).not.toHaveBeenCalled();
  });

  test('returning after the video was requested keeps its source', () => {
    const { video, goTo } = openPage(STILL_PATH);
    goTo('/programming');
    const source = video.querySelector('source');
    goTo(STILL_PATH);
    expect(source).toBeInTheDocument();
    expect(video).toContainElement(source);
  });

  test('arriving from another page keeps the loaded video and its source', () => {
    const { video, getVideo, goTo } = openPage('/programming');
    const source = video.querySelector('source');
    goTo(STILL_PATH);
    act(() => jest.advanceTimersByTime(500));
    expect(getVideo()).toBe(video);
    expect(source).toHaveAttribute('src', VIDEO_PATH);
    expect(video.querySelector('source')).toBe(source);
  });

  test.each([
    [STILL_PATH, false],
    ['/programming', true],
  ])('server HTML for %s requests the video: %s', (pathname, requestsVideo) => {
    router.pathname = pathname;
    const html = renderToString(<AppShell><p>Page</p></AppShell>);
    expect(html).toContain(POSTER_PATH);
    expect(html.includes(VIDEO_PATH)).toBe(requestsVideo);
  });
});
