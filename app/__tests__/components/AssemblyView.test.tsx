import { fireEvent, render, screen } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import GapBalancingSizerPage from '@/pages/engineering/gap-balancing-sizer';
import OpticalInspectionPage from '@/pages/engineering/optical-inspection';
import { AssemblyView } from '@/components/engineering/AssemblyView';

test('inspection has its own assembled view and separation control', () => {
  render(<OpticalInspectionPage />);
  const image = screen.getByAltText('Optical inspection fixture, assembled');
  expect(image).toHaveAttribute('src', '/assets/images/engineering/inspection-assembly.webp');
  fireEvent.load(image);
  fireEvent.change(screen.getByRole('slider', { name: 'Separate parts' }), { target: { value: '24' } });
  expect(image).toHaveAccessibleName(/touchscreen.*tray.*camera.*base/i);
});

test('compact augment view uses its own sprite and controls', () => {
  render(<AssemblyView name="augment" compact />);
  const image = screen.getByAltText('Augment assembly tool, assembled');
  expect(image).toHaveAttribute('src', '/assets/images/engineering/augment-assembly.webp');
  fireEvent.load(image);
  fireEvent.change(screen.getByRole('slider', { name: 'Separate parts' }), { target: { value: '24' } });
  expect(image).toHaveAccessibleName(/cup.*jaws.*handles/i);
});

test('server renders the assembled view without an interactive control', () => {
  const html = renderToStaticMarkup(<GapBalancingSizerPage />);
  expect(html).toContain('Gap balancing sizer, assembled');
  expect(html).not.toContain('type="range"');
});

test('shows the control after load and switches sprite frames', () => {
  render(<GapBalancingSizerPage />);
  const image = screen.getByAltText('Gap balancing sizer, assembled');
  expect(screen.queryByRole('slider', { name: 'Separate parts' })).not.toBeInTheDocument();
  fireEvent.load(image);
  const slider = screen.getByRole('slider', { name: 'Separate parts' });
  fireEvent.change(slider, { target: { value: '12' } });
  expect(slider).toHaveAttribute('aria-valuetext', 'Partly separated, step 12 of 24');
  expect(image).toHaveAttribute('data-explode-frame', '12');
  expect(image).toHaveStyle({ transform: 'translate(-40%, -40%)' });
  fireEvent.change(slider, { target: { value: '24' } });
  expect(slider).toHaveAttribute('aria-valuetext', 'Fully separated');
  expect(image).toHaveAccessibleName(/arm.*body.*base/i);
  expect(image).toHaveStyle({ transform: 'translate(-80%, -80%)' });
  fireEvent.change(slider, { target: { value: '0' } });
  expect(image).toHaveAttribute('alt', 'Gap balancing sizer, assembled');
});

test('shows an error instead of a control when the sprite fails', () => {
  render(<GapBalancingSizerPage />);
  fireEvent.error(screen.getByAltText('Gap balancing sizer, assembled'));
  expect(screen.getByRole('status')).toHaveTextContent('This image could not be loaded.');
  expect(screen.queryByRole('slider', { name: 'Separate parts' })).not.toBeInTheDocument();
});

test('shows the control if the sprite loaded before hydration', () => {
  const complete = jest.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(true);
  const naturalWidth = jest.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(4000);
  try {
    render(<GapBalancingSizerPage />);
    expect(screen.getByRole('slider', { name: 'Separate parts' })).toBeInTheDocument();
  } finally {
    complete.mockRestore();
    naturalWidth.mockRestore();
  }
});

test('shows an error if the sprite failed before hydration', () => {
  const complete = jest.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(true);
  const naturalWidth = jest.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(0);
  try {
    render(<AssemblyView name="inspection" />);
    expect(screen.getByRole('status')).toHaveTextContent('This image could not be loaded.');
    expect(screen.queryByRole('slider')).not.toBeInTheDocument();
  } finally {
    complete.mockRestore();
    naturalWidth.mockRestore();
  }
});
