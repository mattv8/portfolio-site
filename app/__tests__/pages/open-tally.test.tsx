import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import OpenTallyPage from '@/pages/engineering/open-tally';

jest.mock('next/dynamic', () => () => jest.requireActual('@/components/engineering/ModelViewer').default);
jest.mock('@/components/engineering/modelScene', () => ({
  createModelScene: () => () => {},
}));

afterEach(() => {
  delete window.YT;
  delete window.onYouTubeIframeAPIReady;
  document.querySelectorAll('script[src="https://www.youtube.com/iframe_api"]').forEach((script) => script.remove());
});

test('opens and closes the wired demonstration', async () => {
  const player = jest.fn().mockImplementation(() => ({ destroy: jest.fn() }));
  window.YT = { Player: player };
  render(<OpenTallyPage />);
  const trigger = screen.getByRole('button', { name: /watch.*demo/i });
  fireEvent.click(trigger);
  expect(screen.getByRole('dialog', { name: /wired demo/i })).toBeVisible();
  await waitFor(() => expect(player).toHaveBeenCalledWith(expect.any(HTMLElement), expect.objectContaining({ videoId: 'zPsItWoxoUQ' })));
  fireEvent.click(screen.getByRole('button', { name: 'Close video' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(trigger).toHaveFocus();
});

test('offers the original video when YouTube refuses embedded playback', async () => {
  const player = jest.fn().mockImplementation(() => ({ destroy: jest.fn() }));
  window.YT = { Player: player };
  render(<OpenTallyPage />);
  fireEvent.click(screen.getByRole('button', { name: /watch.*demo/i }));
  await waitFor(() => expect(player).toHaveBeenCalledTimes(1));
  act(() => player.mock.calls[0][1].events.onError({ data: 101 }));
  expect(screen.getByRole('link', { name: 'Watch on YouTube' })).toHaveAttribute('href', 'https://www.youtube.com/watch?v=zPsItWoxoUQ');
});

test('starts playback on readiness and ignores readiness after closing', async () => {
  const playVideo = jest.fn();
  const player = jest.fn().mockImplementation(() => ({ destroy: jest.fn() }));
  window.YT = { Player: player };
  render(<OpenTallyPage />);
  fireEvent.click(screen.getByRole('button', { name: /watch.*demo/i }));
  await waitFor(() => expect(player).toHaveBeenCalledTimes(1));
  const onReady = player.mock.calls[0][1].events.onReady;
  act(() => onReady({ target: { playVideo } }));
  expect(playVideo).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: 'Close video' }));
  act(() => onReady({ target: { playVideo } }));
  expect(playVideo).toHaveBeenCalledTimes(1);
});

test('keeps a player pending when the API script loads without its readiness callback', async () => {
  const player = jest.fn();
  render(<OpenTallyPage />);
  fireEvent.click(screen.getByRole('button', { name: /watch.*demo/i }));
  const script = document.querySelector<HTMLScriptElement>('script[src="https://www.youtube.com/iframe_api"]')!;
  expect(script).not.toBeNull();
  const onReady = window.onYouTubeIframeAPIReady;
  expect(onReady).toEqual(expect.any(Function));
  window.YT = { Player: player };
  fireEvent.load(script);
  await act(async () => {});
  expect(player).not.toHaveBeenCalled();
  expect(document.querySelector('#player')?.children).toHaveLength(1);
  expect(screen.queryByRole('link', { name: 'Watch on YouTube' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Close video' }));
  await act(async () => { onReady!(); });
  expect(player).not.toHaveBeenCalled();
});

test('keeps photo selections independent between galleries', () => {
  render(<OpenTallyPage />);
  const wired = within(screen.getByRole('region', { name: 'Wired lights gallery' }));
  const wireless = within(screen.getByRole('region', { name: 'Wireless prototype gallery' }));
  fireEvent.click(wired.getByRole('button', { name: /show .*OBS/i }));
  fireEvent.click(wireless.getByRole('button', { name: /show multimeter/i }));
  expect(wired.getByRole('img')).toHaveAttribute('src', '/assets/images/engineering/tally-obs.webp');
  expect(wireless.getByRole('img')).toHaveAttribute('src', '/assets/images/engineering/tally-meter.webp');
  expect(wired.getByRole('link', { name: /C# app/ })).toHaveAttribute('href', '/programming?project=open-tally');
});

test('shows the wireless block diagram and links the board design to Trace', () => {
  const { container } = render(<OpenTallyPage />);
  const wireless = within(screen.getByRole('region', { name: 'Wireless prototype gallery' }));
  fireEvent.click(wireless.getByRole('button', { name: /show hand-drawn block diagram/i }));
  expect(wireless.getByRole('img')).toHaveAttribute('src', '/assets/images/engineering/tally-block-diagram.webp');
  expect(wireless.getByText('The block diagram from my 2021 spec.')).toBeInTheDocument();
  const section = within(container.querySelector<HTMLElement>('#open-tally-wireless')!);
  expect(section.getByRole('link', { name: 'Trace' })).toHaveAttribute('href', '/programming/trace');
});

test('selects the wired 3D model and switches variants', () => {
  render(<OpenTallyPage />);
  const wired = within(screen.getByRole('region', { name: 'Wired lights gallery' }));
  fireEvent.click(wired.getByRole('button', { name: '3D model' }));
  expect(wired.getByRole('application')).toHaveAccessibleName(/Camera light/);
  fireEvent.click(wired.getByRole('button', { name: 'Arduino enclosure' }));
  expect(wired.getByRole('application')).toHaveAccessibleName(/Arduino enclosure/);
});
