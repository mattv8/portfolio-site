import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import ResumeGate from '@/components/resume/ResumeGate';
import { lastOptions, makeTurnstile, response, type FakeTurnstile } from '@/__tests__/support/turnstile-test-helpers';
import ResumePage from '@/pages/resume';
import type { FullResume } from '@/types/resume';
import fixture from '../fixtures/resume.sample.json';

jest.mock('next/head', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));

const resume = fixture as FullResume;
const siteKey = 'test-site-key';
const widgetScript = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const unavailableText = "The full resume isn't available right now.";
const originalFetch = global.fetch;
const fetchMock = jest.fn();

function gate(props: Partial<React.ComponentProps<typeof ResumeGate>> = {}) {
  return (
    <ResumeGate
      document="personal"
      classNames={{ access: 'access', accessButton: 'accessButton' }}
      siteKey={siteKey}
      onUnlock={jest.fn()}
      {...props}
    />
  );
}

function scriptElement() {
  return document.querySelector<HTMLScriptElement>(`script[src="${widgetScript}"]`);
}

function status() {
  return document.getElementById('resume-access-status')!;
}

async function startCheck() {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'View full resume' }));
  });
}

async function pressTryAgain() {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  });
}

async function loadScript(turnstile: FakeTurnstile) {
  window.turnstile = turnstile;
  await act(async () => {
    scriptElement()!.dispatchEvent(new Event('load'));
  });
}

function sendToken(turnstile: FakeTurnstile, token = 'token-1') {
  act(() => lastOptions(turnstile).callback(token));
}

async function unlockPage() {
  const turnstile = makeTurnstile();
  const view = render(<ResumePage siteKey={siteKey} />);
  await startCheck();
  await loadScript(turnstile);
  sendToken(turnstile);
  await screen.findByRole('heading', { level: 2, name: 'Professional Experience' });
  return { ...view, turnstile };
}

test('the tab title stays the name used for the saved PDF', () => {
  render(<ResumePage siteKey={siteKey} />);
  expect(document.title).toBe('Matthew P. Visnovsky – Resume');
});

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(response(200, { data: resume }));
  global.fetch = fetchMock as unknown as typeof fetch;
});

afterEach(() => {
  delete window.turnstile;
  document.head.querySelectorAll(`script[src="${widgetScript}"]`).forEach((element) => element.remove());
  global.fetch = originalFetch;
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('locked page', () => {
  test('shows the public summary, contact links, and the access gate only', async () => {
    const { container } = render(<ResumePage siteKey={siteKey} />);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual(['Summary']);
    expect(screen.getByRole('link', { name: 'github.com/mattv8' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'linkedin.com/in/mattvisnovsky' })).toBeInTheDocument();
    expect(container.querySelector('a[href^="mailto:"]')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Print / PDF' })).toBeNull();
    expect(container.querySelector('#resume-experience')).toBeNull();
    const gate = screen.getByRole('region', { name: 'Full resume' });
    expect(within(gate).getByRole('button', { name: 'View full resume' })).toBeVisible();
    expect(within(gate).queryByRole('status')).toBeNull();
    expect(gate).not.toHaveTextContent('quick automated check');
  });

  test('does not contain any fixture résumé detail', async () => {
    const { container } = render(<ResumePage siteKey={siteKey} />);
    expect(container.innerHTML).not.toContain(resume.contactEmail);
    expect(container.textContent).not.toContain(resume.jobs[0].title);
    expect(container.textContent).not.toContain(resume.projectGroups[0].projects[0].description);
    expect(container.textContent).not.toContain(resume.education.title);
  });
});

describe('unlocked page', () => {
  test('renders synthetic bullet continuations and parses a reserved-character address', async () => {
    const bullets = [
      { lead: 'Built', text: 'Example' },
      { lead: 'Designed', text: ', tested' },
      { lead: 'Shipped', text: ' safely' },
    ];
    const contactEmail = 'person?tag@example.test';
    fetchMock.mockResolvedValue(response(200, { data: {
      ...resume, contactEmail, jobs: [{ ...resume.jobs[0], bullets }],
    } }));
    const { container } = await unlockPage();
    expect([...container.querySelectorAll('#resume-experience li')].map((item) => item.textContent))
      .toEqual(['BuiltExample', 'Designed, tested', 'Shipped safely']);
    const href = screen.getByRole('link', { name: contactEmail }).getAttribute('href')!;
    const parsed = new URL(href);
    expect(parsed.pathname).toBe('person');
    expect(parsed.search).toBe('?tag@example.test?subject=Resume');
  });

  test('keeps the approved sections, IDs, email link, and project link', async () => {
    const { container } = await unlockPage();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual([
      'Summary', 'Professional Experience', 'Technical Skills', 'Education', 'Software Portfolio – Selected Works',
    ]);
    expect([...container.querySelectorAll('#resume-content > header, #resume-content > section')].map((section) => section.id)).toEqual([
      'resume-header', 'resume-summary', 'resume-experience', 'resume-skills', 'resume-education', 'resume-portfolio',
    ]);
    const entryIds = [...container.querySelectorAll(`div[id^="job-"], div[id^="project-"], div#${resume.education.id}`)].map((entry) => entry.id);
    expect(entryIds).toEqual([
      ...resume.jobs.map((job) => job.id),
      resume.education.id,
      ...resume.projectGroups.flatMap((group) => group.projects.map((project) => project.id)),
    ]);
    expect(container.querySelector('#skills-list')).not.toBeNull();
    expect(container.querySelector(`#resume-bullets-${resume.jobs[0].id}`)).not.toBeNull();
    const ids = [...container.querySelectorAll('[id]')].map((element) => element.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(screen.getByRole('link', { name: resume.contactEmail })).toHaveAttribute('href', `mailto:${resume.contactEmail}?subject=Resume`);
    expect(screen.getByRole('link', { name: 'Example' })).toHaveAttribute('href', 'https://example.test/');
    expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(resume.jobs.length + resume.projectGroups.length + 1);
    expect(screen.getAllByRole('heading', { level: 4 })).toHaveLength(resume.projectGroups.flatMap((group) => group.projects).length);
  });

  test('moves focus to the experience heading and keeps the browser print action', async () => {
    const print = jest.spyOn(window, 'print').mockImplementation(() => {});
    await unlockPage();
    await waitFor(() => expect(document.activeElement).toBe(document.getElementById('experience-heading')));
    expect(screen.queryByRole('button', { name: 'View full resume' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Print / PDF' }));
    expect(print).toHaveBeenCalledTimes(1);
  });

  test('keeps the private details in React state only', async () => {
    await unlockPage();
    expect(window.localStorage.length + window.sessionStorage.length).toBe(0);
    expect(window.location.search).toBe('');
  });
});

describe('ResumeGate', () => {
  test('stays idle until the visitor asks, without loading the widget', async () => {
    const turnstile = makeTurnstile();
    render(gate());
    expect(screen.getByRole('button', { name: 'View full resume' })).toBeInTheDocument();
    expect(scriptElement()).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(turnstile.render).not.toHaveBeenCalled();
  });

  test('inserts the canonical script once and renders the managed widget with retry disabled', async () => {
    const turnstile = makeTurnstile();
    const { rerender } = render(gate());
    await startCheck();
    rerender(gate());
    expect(document.querySelectorAll(`script[src="${widgetScript}"]`)).toHaveLength(1);
    await loadScript(turnstile);
    expect(turnstile.render).toHaveBeenCalledTimes(1);
    expect(turnstile.render).toHaveBeenCalledWith(expect.any(HTMLElement), expect.objectContaining({
      sitekey: siteKey,
      action: 'view_resume',
      theme: 'light',
      appearance: 'always',
      retry: 'never',
      'refresh-expired': 'never',
      'refresh-timeout': 'never',
    }));
  });

  test('reuses an already available window.turnstile without inserting a script', async () => {
    const turnstile = makeTurnstile();
    window.turnstile = turnstile;
    render(gate());
    await startCheck();
    await waitFor(() => expect(turnstile.render).toHaveBeenCalledTimes(1));
    expect(scriptElement()).toBeNull();
  });

  test('announces the check, focuses the status line, and keeps aria-busy off the live region', async () => {
    await installAndStart();
    const section = document.getElementById('resume-access')!;
    expect(status()).toHaveAttribute('role', 'status');
    expect(status()).toHaveTextContent('Complete the check below.');
    expect(document.activeElement).toBe(status());
    expect(section).toHaveAttribute('data-state', 'loading');
    expect(section).not.toHaveAttribute('aria-busy');
    expect(document.getElementById('resume-turnstile')).not.toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByRole('button')).toBeNull();
  });

  test('posts one token to the resume endpoint and reports the returned details', async () => {
    const turnstile = makeTurnstile();
    const onUnlock = jest.fn();
    render(gate({ onUnlock }));
    await startCheck();
    await loadScript(turnstile);
    sendToken(turnstile);
    expect(status()).toHaveTextContent('Verifying…');
    await waitFor(() => expect(onUnlock).toHaveBeenCalledWith(resume));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/api/resume', expect.objectContaining({
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: 'token-1' }),
    }));
  });

  test('ignores stale widget events and duplicate tokens while the request is pending, then removes the widget on failure', async () => {
    const turnstile = makeTurnstile();
    let resolveRequest!: (value: Response) => void;
    fetchMock.mockReturnValue(new Promise<Response>((resolve) => {
      resolveRequest = resolve;
    }));
    render(gate());
    await startCheck();
    await loadScript(turnstile);
    const options = lastOptions(turnstile);
    act(() => options.callback('token-1'));
    act(() => {
      options.callback('token-2');
      options['error-callback']();
      options['expired-callback']();
      options['timeout-callback']();
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(status()).toHaveTextContent('Verifying…');
    expect(turnstile.remove).not.toHaveBeenCalled();

    await act(async () => {
      resolveRequest(response(503, { error: 'Service unavailable' }));
    });
    await screen.findByText(unavailableText);
    expect(turnstile.remove).toHaveBeenCalledWith('widget-1');
    act(() => {
      options.callback('late-token');
      options['error-callback']();
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(status()).toHaveTextContent(unavailableText);
    expect(turnstile.render).toHaveBeenCalledTimes(1);
  });

  test('a rejected check removes the widget, then Try again renders a new one', async () => {
    const turnstile = makeTurnstile();
    fetchMock.mockResolvedValue(response(403, { error: 'Verification rejected' }));
    render(gate());
    await startCheck();
    await loadScript(turnstile);
    const loadedScript = scriptElement();
    sendToken(turnstile);
    await screen.findByText("Verification didn't go through. Try again.");
    expect(document.getElementById('resume-access')).toHaveAttribute('data-state', 'denied');
    expect(document.getElementById('resume-turnstile')).toBeNull();
    expect(turnstile.remove).toHaveBeenCalledWith('widget-1');
    expect(document.activeElement).toBe(status());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await pressTryAgain();
    expect(turnstile.render).toHaveBeenCalledTimes(2);
    expect(status()).toHaveTextContent('Complete the check below.');
    expect(Array.from(document.querySelectorAll(`script[src="${widgetScript}"]`))).toEqual([loadedScript]);
  });

  test('a widget error removes that widget and retries with a new one, ignoring its old callbacks', async () => {
    const turnstile = makeTurnstile();
    render(gate());
    await startCheck();
    await loadScript(turnstile);
    const firstOptions = lastOptions(turnstile);
    act(() => firstOptions['error-callback']());
    expect(screen.getByText("Verification didn't go through. Try again.")).toBeInTheDocument();
    expect(turnstile.remove).toHaveBeenCalledWith('widget-1');
    await pressTryAgain();
    expect(turnstile.render).toHaveBeenCalledTimes(2);
    act(() => firstOptions.callback('stale-token'));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('uses distinct copy for expiry and for a timed-out challenge', async () => {
    const turnstile = makeTurnstile();
    render(gate());
    await startCheck();
    await loadScript(turnstile);
    act(() => lastOptions(turnstile)['expired-callback']());
    expect(status()).toHaveTextContent('The check expired. Try again.');
    await pressTryAgain();
    act(() => lastOptions(turnstile)['timeout-callback']());
    expect(status()).toHaveTextContent('The check timed out. Try again.');
  });

  test('retries a failed script download with a new network request', async () => {
    render(gate());
    await startCheck();
    const first = scriptElement()!;
    await act(async () => {
      first.dispatchEvent(new Event('error'));
    });
    expect(screen.getByText(unavailableText)).toBeInTheDocument();
    expect(scriptElement()).toBeNull();
    await pressTryAgain();
    const second = scriptElement();
    expect(second).not.toBeNull();
    expect(second).not.toBe(first);
    const turnstile = makeTurnstile();
    await loadScript(turnstile);
    expect(turnstile.render).toHaveBeenCalledTimes(1);
  });

  test('treats a script that loads without defining turnstile as unavailable', async () => {
    render(gate());
    await startCheck();
    await act(async () => {
      scriptElement()!.dispatchEvent(new Event('load'));
    });
    expect(screen.getByText(unavailableText)).toBeInTheDocument();
    expect(scriptElement()).toBeNull();
  });

  test('gives up on a stalled script download after ten seconds', async () => {
    jest.useFakeTimers();
    render(gate());
    await startCheck();
    await act(async () => {
      jest.advanceTimersByTime(10000);
    });
    expect(screen.getByText(unavailableText)).toBeInTheDocument();
    expect(scriptElement()).toBeNull();
  });

  test('shows unavailable without a button or script when the site key is missing', async () => {
    render(gate({ siteKey: '' }));
    expect(screen.getByText(unavailableText)).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
    expect(scriptElement()).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('server-renders a noscript fallback that hides the dead control', async () => {
    const html = renderToStaticMarkup(gate());
    expect(html).toContain('View full resume');
    expect(html).toContain('<noscript>');
    expect(html).toContain('#resume-access-button { display: none; }');
    expect(html).toMatch(/You(?:&#x27;|')ll need JavaScript turned on to view the full resume\./);
  });

  test('removes the widget and cancels a pending script on unmount, ignoring late callbacks', async () => {
    const turnstile = makeTurnstile();
    const { unmount } = render(gate());
    await startCheck();
    const pending = scriptElement()!;
    unmount();
    expect(pending.isConnected).toBe(false);

    const mounted = makeTurnstile();
    const second = render(gate());
    await startCheck();
    await loadScript(mounted);
    const options = lastOptions(mounted);
    second.unmount();
    expect(mounted.remove).toHaveBeenCalledWith('widget-1');
    act(() => options.callback('late-token'));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(turnstile.render).not.toHaveBeenCalled();
  });
});

async function installAndStart() {
  const turnstile = makeTurnstile();
  window.turnstile = turnstile;
  render(gate());
  await startCheck();
  return turnstile;
}

test('links each published project to its exact destination', async () => {
  const { container } = await unlockPage();
  expect(within(container.querySelector('#resume-portfolio')! as HTMLElement).getByRole('link', { name: 'Example' })).toHaveAttribute('href', 'https://example.test/');
});
