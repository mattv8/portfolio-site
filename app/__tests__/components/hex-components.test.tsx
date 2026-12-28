import { act, fireEvent, render, screen } from '@testing-library/react';
import { HexGrid } from '@/components/hex/HexGrid';
import { HexTile } from '@/components/hex/HexTile';
import { SquaredModalPanel } from '@/components/hex/SquaredModalPanel';

const slot = { x: 10, y: 20, width: 200, height: 100 };

beforeEach(() => {
  jest.useFakeTimers();
  (window.matchMedia as jest.Mock).mockReturnValue({ matches: true, addEventListener: jest.fn(), removeEventListener: jest.fn() });
});
afterEach(() => jest.useRealTimers());

test('grid orders visible mobile tiles and reports layout', () => {
  const onLayoutChange = jest.fn();
  render(<HexGrid desktopWidth={708} settings={{ hexWidth: 200, margin: 10 }}
    items={[{ id: 'a' }, { id: 'hidden', isInvisible: true }, { id: 'logo', isLogo: true }]}
    onLayoutChange={onLayoutChange} renderTile={({ id }) => <span key={id}>{id}</span>} />);
  expect(screen.getByText('logo').compareDocumentPosition(screen.getByText('a')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.queryByText('hidden')).not.toBeInTheDocument();
  expect(onLayoutChange).toHaveBeenLastCalledWith(expect.objectContaining({ maxCols: 2, isMobile: true }));
});

test('tile flips on hover and activates after midpoint', () => {
  const midpoint = jest.fn();
  const activate = jest.fn();
  const { container } = render(<HexTile id="tile" slot={slot} title="Tile" backContent="Back"
    loadState="loading" onMidpointForward={midpoint} onActivate={activate} />);
  const button = screen.getByRole('button');
  expect(button.style.pointerEvents).toBe('');
  expect(container.querySelector('.hex_hit_area')).toBeInTheDocument();
  expect(container.querySelector('.hex_flipper .hex_back .inner-text-flipped')).toHaveTextContent('Back');
  expect((container.querySelector('.hex') as HTMLElement).style.transform).toBe('');
  expect((container.querySelector('.inner-text-flipped') as HTMLElement).style.transform).toBe('');
  fireEvent.mouseEnter(button);
  expect(container.querySelector('.hex')).toHaveClass('flipping', 'hex-loading');
  expect(container.querySelector('.hex_inner')).not.toHaveClass('flipping');
  act(() => jest.advanceTimersByTime(250));
  expect(midpoint).toHaveBeenCalledTimes(1);
  fireEvent.click(button);
  expect(activate).toHaveBeenCalledTimes(1);
});

test('link tile flips before allowing navigation', () => {
  const { container } = render(<HexTile id="tile" slot={slot} href="/project" linkLabel="Project details" backContent="Back" />);
  const link = screen.getByRole('link', { name: 'Project details' });
  expect(link).toHaveAttribute('href', '/project');
  const firstClick = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
  fireEvent(link, firstClick);
  expect(firstClick.defaultPrevented).toBe(true);
  expect(container.querySelector('.hex')).toHaveClass('flipping');
  act(() => jest.advanceTimersByTime(250));
  const secondClick = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
  fireEvent(link, secondClick);
  expect(secondClick.defaultPrevented).toBe(false);
});

test.each([{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }])(
  'link tile preserves modified click defaults: %o', (modifiers) => {
    const { container } = render(<HexTile id="tile" slot={slot} href="/project" linkLabel="Project details" />);
    const click = new MouseEvent('click', { bubbles: true, cancelable: true, ...modifiers });
    fireEvent(screen.getByRole('link', { name: 'Project details' }), click);
    expect(click.defaultPrevented).toBe(false);
    expect(container.querySelector('.hex')).not.toHaveClass('flipping');
  },
);

test('link tile responds to focus and blur and supports inert and squared states', () => {
  const { container, rerender } = render(<HexTile id="tile" slot={slot} href="/project" linkLabel="Project details" />);
  const link = screen.getByRole('link', { name: 'Project details' });
  fireEvent.focus(link);
  expect(container.querySelector('.hex')).toHaveClass('flipping');
  fireEvent.blur(link);
  expect(container.querySelector('.hex')).toHaveClass('flip-back');
  rerender(<HexTile id="tile" slot={slot} href="/project" isInertBackground />);
  expect(screen.getByRole('link', { hidden: true })).toHaveAttribute('tabindex', '-1');
  rerender(<HexTile id="tile" slot={slot} href="/project" isSquared />);
  expect(screen.queryByRole('link', { hidden: true })).not.toBeInTheDocument();
});

test('focus flips; logo activates directly; retry does not activate', () => {
  const activate = jest.fn();
  const retry = jest.fn();
  const { rerender, container } = render(<HexTile id="tile" slot={slot} title="Tile" onActivate={activate} />);
  fireEvent.focus(screen.getByRole('button'));
  expect(container.querySelector('.hex')).toHaveClass('flipping');
  rerender(<HexTile id="tile" slot={slot} title="Tile" isLogo onActivate={activate} loadState="error" onRetry={retry} />);
  fireEvent.click(screen.getByRole('button', { name: /retry/i }));
  expect(screen.getByRole('button', { name: /retry/i }).querySelector('svg')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /retry/i })).toHaveStyle({ translate: '-50% -50%' });
  expect(retry).toHaveBeenCalledTimes(1);
  expect(activate).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Tile' }));
  expect(activate).toHaveBeenCalledTimes(1);
});

test('tile exposes text for fitting and supports radius and dialog', () => {
  const { container, rerender } = render(<HexTile id="tile" slot={slot} title="Tile" backContent="Back" roundedRadius={10} />);
  expect(container.querySelector('.rounded-10')).toBeInTheDocument();
  const title = container.querySelector<HTMLElement>('.inner-title span[data-hex-text="title"]')!;
  const back = container.querySelector<HTMLElement>('.inner-text-flipped > div[data-hex-text="back"]')!;
  expect(title).toHaveTextContent('Tile');
  expect(back).toHaveTextContent('Back');
  for (const element of [title, back]) {
    expect(element.style.fontSize).toBe('');
    expect(element.style.width).toBe('');
    expect(element).not.toHaveAttribute('data-hex-text-fitted');
  }
  rerender(<HexTile id="tile" slot={slot} backContent="Back" roundedRadius={5} />);
  expect(container.querySelector('.rounded-5')).toBeInTheDocument();
  rerender(<HexTile id="tile" slot={slot} isSquared squaredContent={<SquaredModalPanel title="Details" onClose={() => {}}>Content</SquaredModalPanel>} />);
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  expect(container.querySelector('.hex')).toHaveStyle({ transform: 'scaleX(-1)' });
});

test('tile preserves externally fitted text styles on rerender', () => {
  const { container, rerender } = render(<HexTile id="tile" slot={slot} title={<b>Tile</b>} />);
  const title = container.querySelector<HTMLElement>('[data-hex-text="title"]')!;
  title.style.fontSize = '12px';
  title.style.width = '100px';
  title.setAttribute('data-hex-text-fitted', '');
  rerender(<HexTile id="tile" slot={slot} title={<b>Tile</b>} />);
  expect(title.style.fontSize).toBe('12px');
  expect(title.style.width).toBe('100px');
  expect(title).toHaveAttribute('data-hex-text-fitted');
});

test('logo hover and focus do not flip and button does not override pointer events', () => {
  const { container } = render(<HexTile id="logo" slot={slot} title="Logo" isLogo />);
  const button = screen.getByRole('button');
  expect(button.style.pointerEvents).toBe('');
  fireEvent.mouseEnter(button);
  fireEvent.focus(button);
  act(() => jest.advanceTimersByTime(500));
  expect(container.querySelector('.hex')).not.toHaveClass('flipping');
  expect(container.querySelector('.hex')).not.toHaveClass('flipped');
});

test('landing transitions omit height', () => {
  const { container, rerender } = render(<HexTile id="tile" slot={slot} backContent="Back" />);
  rerender(<HexTile id="tile" slot={slot} isSquared squaredMode="landing-instant" />);
  expect((container.querySelector('.hex') as HTMLElement).style.transition).toBe(
    'left 500ms ease-in-out, top 500ms ease-in-out, width 500ms ease-in-out, translate 500ms ease-in-out',
  );
});

test('untitled panel forces header text color onto dialog root, titled panel does not', () => {
  const { unmount } = render(<SquaredModalPanel ariaLabel="About Me" headerTextColor="white" onClose={() => {}}>Content</SquaredModalPanel>);
  expect(screen.getByRole('dialog', { name: 'About Me' })).toHaveStyle({ color: 'rgb(255, 255, 255)' });
  unmount();
  render(<SquaredModalPanel title="Details" headerTextColor="white" onClose={() => {}}>Content</SquaredModalPanel>);
  expect(screen.getByRole('dialog', { name: 'Details' }).style.color).toBe('');
});

test('panel labels dialog, focuses close button and keeps it outside the heading', () => {
  render(<SquaredModalPanel title="Details" ariaLabel="Ignored" headerBackground="red" onClose={() => {}}>Content</SquaredModalPanel>);
  const dialog = screen.getByRole('dialog', { name: 'Details' });
  const heading = screen.getByRole('heading', { name: 'Details' });
  const button = screen.getByRole('button', { name: 'Close panel' });
  expect(dialog).toHaveAttribute('aria-modal', 'true');
  expect(dialog).not.toHaveAttribute('aria-label');
  expect(dialog.querySelector('[data-dialog-body]')).not.toBeInTheDocument();
  const header = dialog.querySelector('[data-dialog-header]') as HTMLElement;
  const scroll = dialog.querySelector('[data-dialog-scroll]') as HTMLElement;
  expect(dialog).toHaveStyle({ overflow: 'hidden' });
  expect(header).toHaveStyle({ flex: 'none' });
  expect(header.nextElementSibling).toBe(scroll);
  expect(scroll).toHaveClass('hex_dialog_scroll');
  expect(scroll).toHaveAttribute('tabindex', '0');
  expect(scroll).toHaveTextContent('Content');
  expect(heading).toHaveStyle({ background: 'red' });
  expect(heading).not.toContainElement(button);
  expect(button).toHaveFocus();
  expect(button.querySelector('svg')).toBeInTheDocument();
  expect(button.parentElement).not.toHaveClass('hex_dialog_close_rail');
});

test('hover grace is cancelled on re-entry and blur reverses immediately', () => {
  const { container } = render(<HexTile id="tile" slot={slot} title="Tile" />);
  const button = screen.getByRole('button');
  const hex = container.querySelector('.hex');
  fireEvent.mouseEnter(button);
  fireEvent.mouseLeave(button);
  act(() => jest.advanceTimersByTime(34));
  expect(hex).toHaveClass('flipping');
  fireEvent.mouseEnter(button);
  act(() => jest.advanceTimersByTime(35));
  expect(hex).toHaveClass('flipping');
  fireEvent.blur(button);
  expect(hex).toHaveClass('flip-back');
  fireEvent.mouseEnter(button);
  fireEvent.mouseLeave(button);
  act(() => jest.advanceTimersByTime(35));
  expect(hex).toHaveClass('flip-back');
});

test('inert tile blocks hover and disables its hit area', () => {
  const { container } = render(<HexTile id="tile" slot={slot} title="Tile" isInertBackground />);
  const button = screen.getByRole('button', { hidden: true });
  expect(button).toHaveAttribute('tabindex', '-1');
  expect(container.querySelector('.hex')).toHaveAttribute('aria-hidden', 'true');
  fireEvent.mouseEnter(button);
  expect(container.querySelector('.hex')).not.toHaveClass('flipping');
  expect(container.querySelector('.hex_hit_area')).toHaveStyle({ pointerEvents: 'none' });
});

test('image crossfade retains outgoing image until animation or timeout', () => {
  const { container, rerender } = render(<HexTile id="tile" slot={slot} backgroundImage="/one.jpg" />);
  rerender(<HexTile id="tile" slot={slot} backgroundImage="/two.jpg" />);
  expect(container.querySelector('.hex_inner')).toHaveStyle({ backgroundImage: 'url("/two.jpg")' });
  expect(container.querySelector('.hex_bg_fade')).toHaveStyle({ backgroundImage: 'url("/one.jpg")' });
  fireEvent.animationEnd(container.querySelector('.hex_bg_fade')!);
  expect(container.querySelector('.hex_bg_fade')).not.toBeInTheDocument();
  rerender(<HexTile id="tile" slot={slot} backgroundImage="/three.jpg" />);
  act(() => jest.advanceTimersByTime(550));
  expect(container.querySelector('.hex_bg_fade')).not.toBeInTheDocument();
});

test('untitled panel closes outside but not for inside drag or home navigation', () => {
  const close = jest.fn();
  const propagated = jest.fn();
  const { container } = render(<div onClick={propagated}><header id="site-header"><a id="home-hex-link" href="#home">Home</a><a id="previous-page-link" href="#previous">Previous</a></header><div data-hex-grid><button>Outside</button></div>
    <div className="hex_dialog_shell"><SquaredModalPanel ariaLabel="Programming" headerTextColor="white" onClose={close}>Content</SquaredModalPanel></div></div>);
  const dialog = screen.getByRole('dialog', { name: 'Programming' });
  expect(dialog.querySelector('.hex_dialog_body[data-dialog-body]')).toHaveTextContent('Content');
  expect(dialog).toHaveStyle({ overflow: 'auto' });
  expect(dialog.querySelector('[data-dialog-scroll]')).not.toBeInTheDocument();
  const button = screen.getByRole('button', { name: 'Close panel' });
  expect(button.parentElement).toHaveClass('hex_dialog_close_rail');
  expect(button.querySelector('svg')).toBeInTheDocument();
  fireEvent.mouseDown(screen.getByText('Content'));
  fireEvent.click(screen.getByText('Outside'));
  expect(close).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Content'));
  expect(close).not.toHaveBeenCalled();
  fireEvent.click(container.querySelector('#home-hex-link')!);
  expect(close).not.toHaveBeenCalled();
  expect(propagated).toHaveBeenCalled();
  propagated.mockClear();
  fireEvent.click(container.querySelector('#previous-page-link')!);
  expect(close).not.toHaveBeenCalled();
  expect(propagated).toHaveBeenCalled();
  fireEvent.mouseDown(screen.getByText('Outside'));
  fireEvent.click(screen.getByText('Outside'));
  expect(close).toHaveBeenCalledTimes(1);
});

test('closing a squared tile restores focus without flipping forward', () => {
  const { rerender, container } = render(<HexTile id="tile" slot={slot} title="Tile" />);
  rerender(<HexTile id="tile" slot={slot} isSquared squaredContent={<SquaredModalPanel title="Details" onClose={() => {}}>Content</SquaredModalPanel>} />);
  rerender(<HexTile id="tile" slot={slot} title="Tile" />);
  expect(screen.getByRole('button', { name: 'Tile' })).toHaveFocus();
  expect(container.querySelector('.hex')).not.toHaveClass('flipping');
  expect(container.querySelector('.hex')).not.toHaveClass('flipped');
});

test.each(['#FFA533', '#FF5733'])('uses black unshadowed back text on %s', (flipColor) => {
  const { container } = render(<HexTile id="tile" slot={slot} backContent="Back" flipColor={flipColor} />);
  const back = container.querySelector('.inner-text-flipped') as HTMLElement;
  expect(back.style.color).toBe('black');
  expect((back.querySelector('[data-hex-text="back"]') as HTMLElement).style.textShadow).toBe('none');
});

test('animates a spread tile into its landing dialog and cancels pending frames', () => {
  const { container, rerender } = render(<HexTile id="tile" slot={slot} offsetOverride={{ x: 35, y: 5 }} />);
  rerender(<HexTile id="tile" slot={slot} isSquared squaredMode="landing-instant" />);
  const shell = container.querySelector('.hex_dialog_shell') as HTMLElement;
  expect(shell.style.transform).toBe('translate(-25px, -15px)');
  expect(shell.style.transition).toBe('none');
  act(() => jest.advanceTimersToNextFrame());
  expect(shell.style.transform).toBe('translate(0px, 0px)');
  expect(shell.style.transition).toBe('transform 500ms ease-in-out');
  rerender(<HexTile id="tile" slot={slot} offsetOverride={{ x: 35, y: 5 }} />);
  rerender(<HexTile id="tile" slot={slot} isSquared squaredMode="landing-instant" />);
  const pendingShell = container.querySelector('.hex_dialog_shell') as HTMLElement;
  const cancel = jest.spyOn(window, 'cancelAnimationFrame');
  rerender(<HexTile id="tile" slot={slot} />);
  expect(cancel).toHaveBeenCalled();
  expect(pendingShell.style.transform).toBe('');
  expect(pendingShell.style.transition).toBe('');
  cancel.mockRestore();
});

test('tab and shift-tab wrap focus inside the panel', () => {
  render(<SquaredModalPanel title="Title" onClose={() => {}}><button>Middle action</button><button>Last action</button></SquaredModalPanel>);
  const close = screen.getByRole('button', { name: 'Close panel' });
  const last = screen.getByRole('button', { name: 'Last action' });
  const scroll = screen.getByRole('dialog').querySelector<HTMLElement>('[data-dialog-scroll]')!;
  expect(close.compareDocumentPosition(scroll) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(scroll.compareDocumentPosition(screen.getByRole('button', { name: 'Middle action' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  last.focus();
  fireEvent.keyDown(window, { key: 'Tab' });
  expect(close).toHaveFocus();
  fireEvent.keyDown(window, { key: 'Tab', shiftKey: true });
  expect(last).toHaveFocus();
});

test('panel counter-mirrors and closes by escape or button', () => {
  const close = jest.fn();
  const { container } = render(<SquaredModalPanel title="Title" onClose={close}>Content</SquaredModalPanel>);
  expect(container.firstChild).toHaveStyle({ transform: 'scaleX(-1)' });
  fireEvent.keyDown(window, { key: 'Escape' });
  fireEvent.click(screen.getByRole('button', { name: 'Close panel' }));
  expect(close).toHaveBeenCalledTimes(2);
});

test('panel keeps listeners stable while using the replacement close callback', () => {
  const windowListener = jest.spyOn(window, 'addEventListener');
  const documentListener = jest.spyOn(document, 'addEventListener');
  try {
    const initial = jest.fn();
    const replacement = jest.fn();
    const { rerender } = render(<SquaredModalPanel title="Title" onClose={initial}>Content</SquaredModalPanel>);
    windowListener.mockClear();
    documentListener.mockClear();
    rerender(<SquaredModalPanel title="Title" onClose={replacement}>Content</SquaredModalPanel>);
    expect(windowListener).not.toHaveBeenCalled();
    expect(documentListener).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.mouseDown(document.body);
    fireEvent.click(document.body);
    expect(replacement).toHaveBeenCalledTimes(2);
    expect(initial).not.toHaveBeenCalled();
  } finally {
    windowListener.mockRestore();
    documentListener.mockRestore();
  }
});
