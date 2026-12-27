import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import fs from 'fs';
import path from 'path';
import { renderToStaticMarkup } from 'react-dom/server';
import { assertScopedCssModule, extractTopLevelRuleSelectors } from '@/__tests__/support/css-isolation';
import { lastOptions, makeTurnstile, response, type FakeTurnstile } from '@/__tests__/support/turnstile-test-helpers';
import FilmPage from '@/pages/film';
import type { FilmResume } from '@/types/film-resume';
import fixture from '../fixtures/film-resume.sample.json';

const YOUTUBE_IFRAME_API_SRC = 'https://www.youtube.com/iframe_api';
const widgetScript = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const siteKey = 'test-site-key';
const unavailableText = "The full film resume isn't available right now.";
const originalFetch = global.fetch;
const fetchMock = jest.fn();

const film: FilmResume = {
  ...(fixture as FilmResume),
  projectGroups: [{
    id: 'film-group-example',
    title: 'Example projects',
    url: 'https://example.test/projects',
    projects: [
      { videoId: 'abcDEF_123-', title: 'Example film', role: 'Editor', date: '2024', note: 'Synthetic credit' },
      { videoId: 'ghiJKL_456-', title: 'Second example', role: 'Director', date: '2023' },
    ],
  }],
};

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

function scriptElement() {
  return document.querySelector<HTMLScriptElement>(`script[src="${widgetScript}"]`);
}

function status() {
  return document.getElementById('film-access-status')!;
}

async function startCheck() {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'View full film resume' }));
  });
}

async function pressTryAgain() {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  });
}

function sendToken(turnstile: FakeTurnstile, token = 'token-1') {
  act(() => lastOptions(turnstile).callback(token));
}

async function unlockFilm() {
  const turnstile = makeTurnstile();
  window.turnstile = turnstile;
  const view = render(<FilmPage siteKey={siteKey} />);
  await startCheck();
  await waitFor(() => expect(turnstile.render).toHaveBeenCalledTimes(1));
  sendToken(turnstile);
  await screen.findByRole('heading', { level: 3, name: 'Video Production Experience' });
  return { ...view, turnstile };
}

beforeEach(() => {
  youTubeScripts().forEach((script) => script.remove());
  delete window.onYouTubeIframeAPIReady;
  installYouTubeApi();
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(response(200, { data: film }));
  global.fetch = fetchMock as unknown as typeof fetch;
});

afterEach(() => {
  delete window.turnstile;
  document.head.querySelectorAll(`script[src="${widgetScript}"]`).forEach((element) => element.remove());
  global.fetch = originalFetch;
  jest.useRealTimers();
  jest.restoreAllMocks();
  removeYouTubeApi();
});

test('offers an external video link if the iframe API fails', async () => {
  removeYouTubeApi();
  await unlockFilm();
  openVideoFromButton('Example film');
  fireEvent.error(youTubeScripts()[0]);
  expect(await screen.findByRole('link', { name: 'Watch on YouTube' }))
    .toHaveAttribute('href', 'https://www.youtube.com/watch?v=abcDEF_123-');
  fireEvent.click(screen.getByRole('button', { name: 'Close video' }));
  openVideoFromButton('Second example');
  expect(screen.queryByRole('link', { name: 'Watch on YouTube' })).toBeNull();
  expect(youTubeScripts()).toHaveLength(1);
  installYouTubeApi();
  window.onYouTubeIframeAPIReady?.();
  await waitFor(() => expect(playerConstructor).toHaveBeenCalledTimes(1));
});

describe('locked film page', () => {
  test('shows the summary, public links, and the access gate only', () => {
    const { container } = render(<FilmPage siteKey={siteKey} />);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(container.querySelector('#film-summary')).not.toBeNull();
    expect(container.querySelector('#film-summary p')).toHaveTextContent("I've worked on film and video projects in most of the roles, including writing, directing, camera, editing and sound. I coordinated celebrity interviews for Salt Lake FanX, and multiple short films I worked on won awards at the Salt Lake 48 Hour Film Project.");
    expect(screen.getByRole('region', { name: /film resume/i })).toBeInTheDocument();
    expect(container.querySelector('#film-access h2, #film-access h3')).toBeNull();
    expect(screen.getByRole('link', { name: 'https://www.visnovsky.us' })).toHaveAttribute('href', 'https://www.visnovsky.us');
    expect(screen.getByRole('link', { name: 'https://www.linkedin.com/in/mattvisnovsky' })).toBeInTheDocument();
    expect(container.querySelector('a[href^="mailto:"]')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Print / PDF' })).toBeNull();
    expect(container.querySelector('[data-video-id]')).toBeNull();
    expect(container.querySelector('#film-experience-heading')).toBeNull();
    expect(screen.getByRole('button', { name: 'View full film resume' })).toBeInTheDocument();
  });

  test('does not contain any synthetic detail in the rendered markup', () => {
    const { container } = render(<FilmPage siteKey={siteKey} />);
    expect(container.innerHTML).not.toContain(film.contactEmail);
    expect(container.textContent).not.toContain(film.experience[0].text);
    expect(container.textContent).not.toContain(film.projectGroups[0].title);
    expect(container.textContent).not.toContain(film.projectGroups[0].projects[0].title);
    expect(container.textContent).not.toContain(film.projectGroups[0].projects[0].note);
    expect(container.textContent).not.toContain('Film Portfolio');
    expect(container.innerHTML).not.toContain(film.projectGroups[0].projects[0].videoId);
  });

  test('server-renders the gate without details, with the noscript fallback', () => {
    const html = renderToStaticMarkup(<FilmPage siteKey={siteKey} />);
    expect(html).toContain('View full film resume');
    expect(html).toContain('#film-access-button { display: none; }');
    expect(html).toContain('You&#x27;ll need JavaScript turned on to view the full film resume.');
    expect(html).not.toContain(film.contactEmail);
    expect(html).not.toContain(film.projectGroups[0].projects[0].videoId);
    expect(html).not.toContain(film.projectGroups[0].projects[0].title);
    expect(html).not.toContain(film.experience[0].text);
  });

  test('stays idle until the visitor asks, without loading the widget', () => {
    render(<FilmPage siteKey={siteKey} />);
    expect(screen.getByRole('button', { name: 'View full film resume' })).toBeInTheDocument();
    expect(scriptElement()).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('requests the film action from the film endpoint and unlocks on a verified response', async () => {
    const turnstile = makeTurnstile();
    window.turnstile = turnstile;
    render(<FilmPage siteKey={siteKey} />);
    await startCheck();
    await waitFor(() => expect(turnstile.render).toHaveBeenCalledWith(expect.any(HTMLElement), expect.objectContaining({
      sitekey: siteKey,
      action: 'view_film_resume',
      theme: 'light',
      appearance: 'always',
      retry: 'never',
      'refresh-expired': 'never',
      'refresh-timeout': 'never',
    })));
    sendToken(turnstile);
    expect(status()).toHaveTextContent('Verifying…');
    await screen.findByRole('heading', { level: 3, name: 'Video Production Experience' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/api/film-resume', expect.objectContaining({
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: 'token-1' }),
    }));
  });

  test('a rejected check removes the widget, then Try again renders a new one', async () => {
    const turnstile = makeTurnstile();
    fetchMock.mockResolvedValue(response(403, { error: 'Verification rejected' }));
    window.turnstile = turnstile;
    render(<FilmPage siteKey={siteKey} />);
    await startCheck();
    await waitFor(() => expect(turnstile.render).toHaveBeenCalledTimes(1));
    sendToken(turnstile);
    await screen.findByText("Verification didn't go through. Try again.");
    expect(document.getElementById('film-access')).toHaveAttribute('data-state', 'denied');
    expect(document.getElementById('film-turnstile')).toBeNull();
    expect(turnstile.remove).toHaveBeenCalledWith('widget-1');
    expect(document.activeElement).toBe(status());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await pressTryAgain();
    expect(turnstile.render).toHaveBeenCalledTimes(2);
    expect(status()).toHaveTextContent('Complete the check below.');
  });

  test('shows unavailable without a button or script when the site key is missing', () => {
    render(<FilmPage siteKey="" />);
    expect(screen.getByText(unavailableText)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /View full film resume|Try again/ })).toBeNull();
    expect(scriptElement()).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('inserts the canonical widget script once and reports a failed download as unavailable', async () => {
    render(<FilmPage siteKey={siteKey} />);
    await startCheck();
    expect(document.querySelectorAll(`script[src="${widgetScript}"]`)).toHaveLength(1);
    await act(async () => {
      scriptElement()!.dispatchEvent(new Event('error'));
    });
    expect(screen.getByText(unavailableText)).toBeInTheDocument();
    expect(scriptElement()).toBeNull();
  });
});

describe('unlocked film page', () => {
  test('encodes mailbox delimiters without changing the displayed address', async () => {
    fetchMock.mockResolvedValue(response(200, { data: { ...film, contactEmail: 'editor?tag@example.test' } }));
    await unlockFilm();
    expect(screen.getByRole('link', { name: 'editor?tag@example.test' }))
      .toHaveAttribute('href', 'mailto:editor%3Ftag@example.test?subject=Film%20Resume');
  });

  test('replaces the gate with the contact line, summary, and approved sections', async () => {
    const { container } = await unlockFilm();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(container.querySelector('#film-access')).toBeNull();
    expect(screen.getByRole('link', { name: film.contactEmail })).toHaveAttribute('href', `mailto:${film.contactEmail}?subject=Film%20Resume`);
    expect(screen.getByRole('link', { name: 'https://www.visnovsky.us' })).toHaveAttribute('href', 'https://www.visnovsky.us');
    expect(screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)).toEqual([
      'Summary',
      'Video Production Experience',
      'Editing Software Expertise',
      'Personal Equipment',
      'ProCamera Experience',
      'Example projects',
    ]);
    expect(screen.getByRole('heading', { level: 2, name: /Film Portfolio – Selected Works/ })).toBeInTheDocument();
    expect(container.querySelector('#film-experience-list')).not.toBeNull();
    expect(container.querySelector('table#film-editing-software')).not.toBeNull();
    expect(container.querySelector('table#film-personal-equipment')).not.toBeNull();
    expect(container.querySelector('table#film-professional-cameras')).not.toBeNull();
    expect(container.querySelector('#film-summary')).not.toBeNull();
    expect(container.querySelector('#divider')).not.toBeNull();
    expect(container.querySelector('#film-group-example')).not.toBeNull();
    const ids = Array.from(container.querySelectorAll('[id]')).map((element) => element.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test('separates experience lead and continuation text by a word gap, but not before punctuation', async () => {
    fetchMock.mockResolvedValue(response(200, {
      data: {
        ...film,
        experience: [
          { lead: 'Synthetic lead', text: 'continues with words' },
          { lead: 'Second lead', text: ', comma continuation' },
          { lead: 'Third lead', text: ' already spaced' },
        ],
      },
    }));
    const { container } = await unlockFilm();
    const headings = Array.from(container.querySelectorAll('#film-experience-list h4')).map((heading) => heading.textContent);
    expect(headings).toEqual([
      'Synthetic lead continues with words',
      'Second lead, comma continuation',
      'Third lead already spaced',
    ]);
  });

  test('renders the video buttons from the response data in order, with their credits', async () => {
    const { container } = await unlockFilm();
    const buttons = Array.from(container.querySelectorAll('button[data-video-id]'));
    expect(buttons.map((button) => button.getAttribute('data-video-id'))).toEqual(
      film.projectGroups[0].projects.map((project) => project.videoId),
    );
    expect(screen.getByText('Synthetic credit')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Example projects' })).toHaveAttribute('href', 'https://example.test/projects');
  });

  test('moves focus once to the experience heading and keeps the browser print action', async () => {
    const print = jest.spyOn(window, 'print').mockImplementation(() => {});
    await unlockFilm();
    await waitFor(() => expect(document.activeElement).toBe(document.getElementById('film-experience-heading')));
    expect(screen.queryByRole('button', { name: 'View full film resume' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Print / PDF' }));
    expect(print).toHaveBeenCalledTimes(1);
  });

  test('keeps the private details in React state only', async () => {
    await unlockFilm();
    expect(window.localStorage.length + window.sessionStorage.length).toBe(0);
    expect(window.location.search).toBe('');
  });
});

describe('film video modal', () => {
  it('isolates background keyboard access and restores the clicked trigger without prior focus', async () => {
    await unlockFilm();
    const trigger = screen.getByRole('button', { name: 'Example film' });
    fireEvent.click(trigger);
    expect(screen.getByRole('button', { name: 'Close video' })).toHaveFocus();
    expect(getFilm()).toHaveAttribute('inert');
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(screen.getByRole('button', { name: 'Close video' })).toHaveFocus();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(getFilm()).not.toHaveAttribute('inert');
    expect(trigger).toHaveFocus();
  });

  it('reopens with a fresh player after closing', async () => {
    await unlockFilm();
    openVideoFromButton('Example film');
    await waitFor(() => expect(playerConstructor).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('button', { name: 'Close video' }));
    openVideoFromButton('Second example');
    await waitFor(() => expect(playerConstructor).toHaveBeenCalledTimes(2));
    expect(fakePlayers[0].destroy).toHaveBeenCalledTimes(1);
    expect(playerConstructor).toHaveBeenLastCalledWith(expect.any(HTMLElement), expect.objectContaining({ videoId: 'ghiJKL_456-' }));
  });

  it('blurs #film while open and removes the blur and destroys the player on Escape', async () => {
    await unlockFilm();
    const trigger = openVideoFromButton('Example film');

    await waitFor(() => expect(playerConstructor).toHaveBeenCalledTimes(1));
    expect(getFilm()).toHaveClass('bodyBlur');
    expect(getModal()).toHaveClass('modalOpen');
    expect(playerConstructor).toHaveBeenCalledWith(
      expect.any(HTMLElement),
      expect.objectContaining({ videoId: 'abcDEF_123-' }),
    );

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(getFilm()).not.toHaveClass('bodyBlur');
    expect(getModal()).not.toHaveClass('modalOpen');
    expect(fakePlayers[0].destroy).toHaveBeenCalledTimes(1);
    expect(trigger).toHaveFocus();
  });

  it('closes through the accessible close button', async () => {
    await unlockFilm();
    openVideoFromButton('Second example');
    await waitFor(() => expect(playerConstructor).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole('button', { name: 'Close video' }));

    expect(getFilm()).not.toHaveClass('bodyBlur');
    expect(fakePlayers[0].destroy).toHaveBeenCalledTimes(1);
  });

  it('closes when the backdrop is clicked but not when the content is clicked', async () => {
    await unlockFilm();
    openVideoFromButton('Second example');
    await waitFor(() => expect(playerConstructor).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole('button', { name: 'Close video' }).parentElement as HTMLElement);
    expect(getModal()).toHaveClass('modalOpen');

    fireEvent.click(getModal());
    expect(getModal()).not.toHaveClass('modalOpen');
    expect(fakePlayers[0].destroy).toHaveBeenCalledTimes(1);
  });

  it('survives an unmount while open and a repeat visit without errors or duplicate scripts', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    const firstVisit = await unlockFilm();
    openVideoFromButton('Example film');
    await waitFor(() => expect(playerConstructor).toHaveBeenCalledTimes(1));

    firstVisit.unmount();
    expect(fakePlayers[0].destroy).toHaveBeenCalledTimes(1);

    delete window.turnstile;
    const secondVisit = await unlockFilm();
    openVideoFromButton('Second example');
    await waitFor(() => expect(playerConstructor).toHaveBeenCalledTimes(2));

    expect(fakePlayers[1].destroy).not.toHaveBeenCalled();
    expect(youTubeScripts().length).toBeLessThanOrEqual(1);
    expect(consoleError).not.toHaveBeenCalled();

    secondVisit.unmount();
    expect(fakePlayers[1].destroy).toHaveBeenCalledTimes(1);
  });

  it('loads the YouTube IFrame API script once across repeated mounts', async () => {
    removeYouTubeApi();

    const firstVisit = await unlockFilm();
    openVideoFromButton('Example film');
    expect(youTubeScripts()).toHaveLength(1);
    firstVisit.unmount();

    delete window.turnstile;
    const secondVisit = await unlockFilm();
    openVideoFromButton('Second example');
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

  it('scopes every selector under :where(.filmRoot)', () => {
    assertScopedCssModule(cssPath, scopePrefix);
  });

  it('has no bare h1, p, button, table or .container rule', () => {
    // Scope is asserted by the test above; this one only needs the parsed rules.
    const css = fs.readFileSync(cssPath, 'utf8');
    const selectors = extractTopLevelRuleSelectors(css);

    const bare = selectors.filter((selector) => /^(h1|h2|h3|h4|p|button|table|tbody|ul|a|td|tr|\.container)\b/.test(selector));
    expect(bare).toEqual([]);
    expect(css).not.toContain('#film');
  });
});
