import { fireEvent, render, screen, within } from '@testing-library/react';
import OpticalInspectionPage from '@/pages/engineering/optical-inspection';

describe('OpticalInspectionPage', () => {
  it('provides the project heading and internal navigation', () => {
    render(<OpticalInspectionPage />);
    expect(screen.getByRole('heading', { level: 1, name: 'Optical inspection' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '← Engineering projects' })).toHaveAttribute('href', '/engineering');
    expect(screen.getByRole('link', { name: 'Read how the software works' })).toHaveAttribute('href', '/programming/machine-vision');
  });

  it('shows the lid-open drawing without an assembly viewer', () => {
    const { container } = render(<OpticalInspectionPage />);
    expect(container.querySelector('[data-figure="inspection-drawing"] img')).toHaveAttribute('src', '/assets/images/engineering/inspection-drawing.webp');
    expect(screen.queryByRole('slider', { name: 'Separate parts' })).not.toBeInTheDocument();
  });

  it('presents prototypes in chronological order', () => {
    render(<OpticalInspectionPage />);
    const section = screen.getByRole('heading', { name: 'Prototypes' }).closest('section')!;
    const items = within(section).getAllByRole('listitem');
    expect(items.map((item) => item.querySelector('time')?.textContent)).toEqual([
      'August 2017.', 'November 2017.', 'March 2018.', 'April 2018.',
    ]);
  });

  it('keeps the caption and image box but hides the full-size link after an image fails', () => {
    render(<OpticalInspectionPage />);
    const image = screen.getByRole('img', { name: 'Finished inspection fixture with a touchscreen, a sample door and one button' });
    const figure = image.closest('figure')!;
    fireEvent.error(image);
    expect(within(figure).getByRole('status')).toHaveTextContent('This image could not be loaded.');
    expect(within(figure).getByText('The finished fixture, November 2018')).toBeInTheDocument();
    expect(within(figure).queryByRole('link', { name: 'View full size' })).not.toBeInTheDocument();
  });
});
