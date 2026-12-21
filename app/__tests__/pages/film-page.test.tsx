import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import fs from 'fs';
import path from 'path';
import FilmPage from '@/pages/film';

const YOUTUBE_IFRAME_API_SRC = 'https://www.youtube.com/iframe_api';

const VIDEO_IDS = [
  'Oy8YZKSneH0',
  'p-_2k1WGwX8',
  'nKGkWedlFfI',
  '4AjFg09xkpQ',
  'X-1Tl6a5oTM',
  'l9GNPfLrXcI',
  'NUAljXljsqk',
  'f7pznag24yc',
  'szaH8YHdlq8',
  'Sd4aT3uFVhM',
  'GtR9ga4UDOo',
  'EQirPnQhOSI',
  'KVlcLL_dktQ',
  'KXYDb8Tby_E',
  'LFKdSNt_qDE',
  'a80MI0UfYQQ',
];

interface FakePlayer {
  destroy: jest.Mock;
}

let fakePlayers: FakePlayer[];
let playerConstructor: jest.Mock;

function installYouTubeApi(): void {
  fakePlayers = [];
  playerConstructor = jest.fn(function FakePlayerCtor(): FakePlayer {
    const player = { destroy: jest.fn() };
    fakePlayers.push(player);
    return player;
  });
  window.YT = { Player: playerConstructor as unknown as NonNullable<Window['YT']>['Player'] };
}

function removeYouTubeApi(): void {
  delete window.YT;
}

function youTubeScripts(): HTMLScriptElement[] {
  return Array.from(document.querySelectorAll<HTMLScriptElement>(`script[src="${YOUTUBE_IFRAME_API_SRC}"]`));
}

function getFilm(): HTMLElement {
  const film = document.getElementById('film');
  if (!film) {
    throw new Error('#film missing');
  }
  return film;
}

function getModal(): HTMLElement {
  const modal = document.getElementById('video-modal');
  if (!modal) {
    throw new Error('#video-modal missing');
  }
  return modal;
}

function openVideoFromButton(label: string): HTMLElement {
  const trigger = screen.getByRole('button', { name: label });
  trigger.focus();
  fireEvent.click(trigger);
  return trigger;
}

beforeEach(() => {
  youTubeScripts().forEach((script) => script.remove());
  delete window.onYouTubeIframeAPIReady;
  installYouTubeApi();
});

afterEach(() => {
  jest.restoreAllMocks();
  removeYouTubeApi();
});

test('offers an external video link if the iframe API fails', async () => {
  removeYouTubeApi();
  render(<FilmPage />);
  openVideoFromButton('FanX TV');
  fireEvent.error(youTubeScripts()[0]);
  expect(await screen.findByRole('link', { name: 'Watch on YouTube' }))
    .toHaveAttribute('href', 'https://www.youtube.com/watch?v=Oy8YZKSneH0');
});

describe('film page content parity', () => {
  it('renders all 16 YouTube video buttons with the legacy IDs in order', () => {
    render(<FilmPage />);

    const buttons = Array.from(document.querySelectorAll('button[data-video-id]'));
    expect(buttons.map((button) => button.getAttribute('data-video-id'))).toEqual(VIDEO_IDS);
  });

  it('renders an unlinked decorative header logo without a duplicate home link', () => {
    const { container } = render(<FilmPage />);
    const logo = container.querySelector('#film .left img');
    expect(logo).toHaveAttribute('alt', '');
    expect(logo?.closest('a')).toBeNull();
    expect(container.querySelector('#film a[aria-label="Back to Home"]')).toBeNull();
  });

  it('renders the Selected Works heading as a single h2 with no nested heading', () => {
    const { container } = render(<FilmPage />);

    expect(container.querySelectorAll('h2 h2')).toHaveLength(0);
    expect(
      screen.getAllByRole('heading', { level: 2, name: /Film Portfolio – Selected Works/ }),
    ).toHaveLength(1);
  });

  it('keeps the external contact and project links', () => {
    const { container } = render(<FilmPage />);

    expect(container.querySelector('a[href="mailto:matt%40visnovsky.us?subject=Film%20Resume"]')).not.toBeNull();
    expect(container.querySelector('a[href="https://visnovsky.us"]')).not.toBeNull();
    expect(container.querySelector('a[href="https://www.linkedin.com/in/mattvisnovsky"]')).not.toBeNull();
    expect(container.querySelector('a[href="https://bounty.sonic-server.net/"]')).not.toBeNull();
  });
});

describe('film video modal', () => {
  it('blurs #film while open and removes the blur and destroys the player on Escape', async () => {
    render(<FilmPage />);
    const trigger = openVideoFromButton('FanX TV');

    await waitFor(() => expect(playerConstructor).toHaveBeenCalledTimes(1));
    expect(getFilm()).toHaveClass('bodyBlur');
    expect(getModal()).toHaveClass('modalOpen');
    expect(playerConstructor).toHaveBeenCalledWith(
      expect.any(HTMLElement),
      expect.objectContaining({ videoId: 'Oy8YZKSneH0' }),
    );

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(getFilm()).not.toHaveClass('bodyBlur');
    expect(getModal()).not.toHaveClass('modalOpen');
    expect(fakePlayers[0].destroy).toHaveBeenCalledTimes(1);
    expect(trigger).toHaveFocus();
  });

  it('closes through the accessible close button', async () => {
    render(<FilmPage />);
    openVideoFromButton('Claves');
    await waitFor(() => expect(playerConstructor).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole('button', { name: 'Close video' }));

    expect(getFilm()).not.toHaveClass('bodyBlur');
    expect(fakePlayers[0].destroy).toHaveBeenCalledTimes(1);
  });

  it('closes when the backdrop is clicked but not when the content is clicked', async () => {
    render(<FilmPage />);
    openVideoFromButton('Claves');
    await waitFor(() => expect(playerConstructor).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole('button', { name: 'Close video' }).parentElement as HTMLElement);
    expect(getModal()).toHaveClass('modalOpen');

    fireEvent.click(getModal());
    expect(getModal()).not.toHaveClass('modalOpen');
    expect(fakePlayers[0].destroy).toHaveBeenCalledTimes(1);
  });

  it('survives an unmount while open and a repeat visit without errors or duplicate scripts', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    const firstVisit = render(<FilmPage />);
    openVideoFromButton('FanX TV');
    await waitFor(() => expect(playerConstructor).toHaveBeenCalledTimes(1));

    firstVisit.unmount();
    expect(fakePlayers[0].destroy).toHaveBeenCalledTimes(1);

    const secondVisit = render(<FilmPage />);
    openVideoFromButton('Claves');
    await waitFor(() => expect(playerConstructor).toHaveBeenCalledTimes(2));

    expect(fakePlayers[1].destroy).not.toHaveBeenCalled();
    expect(youTubeScripts().length).toBeLessThanOrEqual(1);
    expect(consoleError).not.toHaveBeenCalled();

    secondVisit.unmount();
    expect(fakePlayers[1].destroy).toHaveBeenCalledTimes(1);
  });

  it('loads the YouTube IFrame API script once across repeated mounts', async () => {
    removeYouTubeApi();

    const firstVisit = render(<FilmPage />);
    openVideoFromButton('FanX TV');
    expect(youTubeScripts()).toHaveLength(1);
    firstVisit.unmount();

    const secondVisit = render(<FilmPage />);
    openVideoFromButton('Claves');
    expect(youTubeScripts()).toHaveLength(1);

    installYouTubeApi();
    window.onYouTubeIframeAPIReady?.();

    await waitFor(() => expect(playerConstructor).toHaveBeenCalledTimes(1));
    secondVisit.unmount();
  });
});

describe('film page CSS isolation', () => {
  const cssPath = path.join(__dirname, '..', '..', 'styles', 'Film.module.css');
  const scopePrefix = ':where(.filmRoot)';

  function extractSelectors(css: string): string[] {
    const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
    const blocks = withoutComments.match(/([^{}]+)\{[^{}]*\}/g) ?? [];
    return blocks.flatMap((block) => {
      const selectorText = block.slice(0, block.indexOf('{'));
      return selectorText.split(',').map((selector) => selector.trim()).filter(Boolean);
    });
  }

  it('scopes every selector under :where(.filmRoot)', () => {
    const selectors = extractSelectors(fs.readFileSync(cssPath, 'utf8'));

    expect(selectors.length).toBeGreaterThan(0);
    const unscoped = selectors.filter((selector) => !selector.startsWith(scopePrefix));
    expect(unscoped).toEqual([]);
  });

  it('has no bare h1, p, button, table or .container rule', () => {
    const css = fs.readFileSync(cssPath, 'utf8');
    const selectors = extractSelectors(css);

    const bare = selectors.filter((selector) => /^(h1|h2|h3|h4|p|button|table|tbody|ul|a|td|tr|\.container)\b/.test(selector));
    expect(bare).toEqual([]);
    expect(css).not.toContain('#film');
  });
});
