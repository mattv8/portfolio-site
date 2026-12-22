import { fireEvent, render, screen } from '@testing-library/react';
import MachineVisionPage from '@/pages/programming/machine-vision';

afterEach(() => jest.restoreAllMocks());

test('updates the accessible result when the threshold changes without a canvas context', () => {
  jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  render(<MachineVisionPage />);
  const slider = screen.getByRole('slider', { name: 'Threshold' });
  expect(slider).toHaveAttribute('aria-valuetext', '50. Too low: it misses the broken wall.');
  fireEvent.change(slider, { target: { value: '100' } });
  expect(slider).toHaveAttribute('aria-valuetext', '100. About right: it only flags the broken cell.');
  expect(screen.getByText('About right: it only flags the broken cell.')).toBeVisible();
});
