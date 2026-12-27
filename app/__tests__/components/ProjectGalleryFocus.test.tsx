import { fireEvent, render, screen } from '@testing-library/react';
import { ProjectGallery } from '@/components/engineering/ProjectGallery';

jest.mock('next/dynamic', () => () => function MockModelViewer({ onShowPhotos }: { onShowPhotos: () => void }) {
  return <button type="button" onClick={onShowPhotos}>Show photos</button>;
});

test('returns focus to Photos after the model error fallback is activated', () => {
  render(<ProjectGallery project={{
    slug: 'example', title: 'Example', summary: '', description: '',
    images: [{ src: '/photo.webp', alt: 'Photo', caption: '' }],
    models: [{ label: 'Assembly', src: '/broken.glb' }],
  }} />);
  fireEvent.click(screen.getByRole('button', { name: '3D model' }));
  const fallback = screen.getByRole('button', { name: 'Show photos' });
  fallback.focus();
  fireEvent.click(fallback);
  expect(screen.getByRole('button', { name: 'Photos' })).toHaveFocus();
});
