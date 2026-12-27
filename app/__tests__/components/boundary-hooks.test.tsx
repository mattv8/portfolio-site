import { fireEvent, render, within } from '@testing-library/react';
import { AssemblyView } from '@/components/engineering/AssemblyView';
import { PhotoFigure } from '@/components/engineering/PhotoFigure';
import { HeartRateZonesCard } from '@/components/running/HeartRateZonesCard';
import { MileSplitsCard } from '@/components/running/MileSplitsCard';

test('viewer hooks stay inside their figures across reorder and state changes', () => {
  const renderFigures = (reversed: boolean) => {
    const figures = [
      <AssemblyView key="sizer" name="sizer" />,
      <AssemblyView key="augment" name="augment" />,
      <PhotoFigure key="first" name="first" alt="First photo" width={100} height={80} caption="First" />,
      <PhotoFigure key="second" name="second" alt="Second photo" width={100} height={80} caption="Second" />,
    ];
    return reversed ? figures.reverse() : figures;
  };
  const { container, rerender } = render(<>{renderFigures(false)}</>);

  function checkFigures() {
    for (const name of ['sizer', 'augment']) {
      const figures = container.querySelectorAll(`[data-figure="${name}-explode"]`);
      expect(figures).toHaveLength(1);
      const viewports = figures[0].querySelectorAll('[data-assembly-viewport]');
      expect(viewports).toHaveLength(1);
      expect(within(viewports[0] as HTMLElement).getByRole('img')).toHaveAttribute('src', `/assets/images/engineering/${name}-assembly.webp`);
    }
    for (const name of ['first', 'second']) {
      const figures = container.querySelectorAll(`[data-figure="${name}"]`);
      expect(figures).toHaveLength(1);
      const viewports = figures[0].querySelectorAll('[data-photo-viewport]');
      expect(viewports).toHaveLength(1);
      expect(within(viewports[0] as HTMLElement).getByRole('img')).toHaveAttribute('src', `/assets/images/engineering/${name}.webp`);
    }
  }

  checkFigures();
  const sizer = container.querySelector('[data-figure="sizer-explode"]') as HTMLElement;
  fireEvent.load(within(sizer).getByRole('img'));
  fireEvent.change(within(sizer).getByRole('slider'), { target: { value: '12' } });
  rerender(<>{renderFigures(true)}</>);
  checkFigures();
  expect(within(sizer).getByRole('slider')).toHaveValue('12');
  expect(within(sizer.querySelector('[data-assembly-viewport]') as HTMLElement).getByRole('img')).toHaveAttribute('data-explode-frame', '12');
});

test('telemetry hooks scope updated split rows and zone entries', () => {
  const split = { mile: 1, distanceMeters: 1609, durationSeconds: 480, paceMinPerMile: 8, paceFormatted: '8:00' };
  const { container, rerender } = render(<>
    <MileSplitsCard splits={[split]} />
    <HeartRateZonesCard zones={{ lightSeconds: 30, moderateSeconds: 0, vigorousSeconds: 0, peakSeconds: 0 }} durationSeconds={30} />
  </>);
  rerender(<>
    <MileSplitsCard splits={[{ ...split, mile: 2, paceFormatted: '9:00' }]} />
    <HeartRateZonesCard zones={{ lightSeconds: 0, moderateSeconds: 45, vigorousSeconds: 0, peakSeconds: 0 }} durationSeconds={45} />
  </>);
  const tables = container.querySelectorAll('#running-splits-table');
  const legends = container.querySelectorAll('#running-zones-legend');
  expect(tables).toHaveLength(1);
  expect(legends).toHaveLength(1);
  expect(tables[0].querySelector('[data-split="2"]')).toHaveTextContent('9:00');
  expect(legends[0].querySelector('[data-zone="moderate"]')).toHaveTextContent('0:45');
});
