import { act, fireEvent, render, screen } from '@testing-library/react';
import Router, { useRouter } from 'next/router';
import AppShell from '@/components/layout/AppShell';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';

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

beforeEach(() => {
  jest.useFakeTimers();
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
