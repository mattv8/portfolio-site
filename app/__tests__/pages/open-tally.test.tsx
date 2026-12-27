import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import OpenTallyPage from '@/pages/engineering/open-tally';

jest.mock('next/dynamic', () => () => jest.requireActual('@/components/engineering/ModelViewer').default);
jest.mock('@/components/engineering/modelScene', () => ({
  createModelScene: () => () => {},
}));

afterEach(() => { delete window.YT; });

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

test('selects the wired 3D model and switches variants', () => {
  render(<OpenTallyPage />);
  const wired = within(screen.getByRole('region', { name: 'Wired lights gallery' }));
  fireEvent.click(wired.getByRole('button', { name: '3D model' }));
  expect(wired.getByRole('application')).toHaveAccessibleName(/Camera light/);
  fireEvent.click(wired.getByRole('button', { name: 'Arduino enclosure' }));
  expect(wired.getByRole('application')).toHaveAccessibleName(/Arduino enclosure/);
});
