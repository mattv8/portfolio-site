import { fireEvent, render, screen } from '@testing-library/react';
import { ProjectGallery } from '@/components/engineering/ProjectGallery';
import { projects, type EngineeringProject } from '@/lib/engineering/projects';

const project: EngineeringProject = {
  slug: 'example',
  title: 'Example',
  summary: 'Summary',
  description: 'Description',
  images: [
    { src: '/first.webp', alt: 'First view', caption: 'First caption' },
    { src: '/second.webp', alt: 'Second view', caption: 'Second caption' },
  ],
  links: [{ label: 'Source', href: 'https://example.com' }],
};

describe('ProjectGallery', () => {
  it('switches the augment assembly view and restores the selected photo', () => {
    const augment = projects.find((item) => item.slug === 'augment-assembly-tool')!;
    render(<ProjectGallery project={augment} />);
    fireEvent.click(screen.getByRole('button', { name: /blue 3d-printed prototype/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Exploded view' }));
    const assembly = screen.getByRole('img', { name: /augment assembly tool/i }).closest('figure')!;
    fireEvent.load(screen.getByRole('img', { name: /augment assembly tool/i }));
    fireEvent.change(screen.getByRole('slider'), { target: { value: '12' } });
    expect(assembly.parentElement?.closest('figure')).toBeNull();
    expect(screen.queryByRole('group', { name: 'Choose an image' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /full size/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Photos' }));
    expect(screen.getByText('3D-printed prototype, January 2017')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Exploded view' }));
    fireEvent.load(screen.getByRole('img', { name: /augment assembly tool/i }));
    expect(screen.getByRole('slider')).toHaveValue('0');
  });
  it('preserves the selected photo when switching to a model and back', async () => {
    render(<ProjectGallery project={{ ...project, models: [{ label: 'Assembly', src: '/assembly.glb' }] }} />);
    expect(screen.getByRole('button', { name: 'Photos' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: /second view/i }));
    fireEvent.click(screen.getByRole('button', { name: '3D model' }));
    expect(screen.getByRole('button', { name: '3D model' })).toHaveAttribute('aria-pressed', 'true');
    expect(document.querySelector('figure')).not.toHaveAttribute('data-gallery-image');
    expect(screen.queryByRole('group', { name: 'Choose an image' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Photos' }));
    expect(screen.getByText('Second caption')).toBeInTheDocument();
  });
  it('omits the mode control for projects without models', () => {
    render(<ProjectGallery project={project} />);
    expect(screen.queryByRole('group', { name: 'View' })).not.toBeInTheDocument();
  });
  it('allows viewing a model when no photos are supplied', () => {
    render(<ProjectGallery project={{ ...project, images: [], models: [{ label: 'Assembly', src: '/assembly.glb' }] }} />);
    fireEvent.click(screen.getByRole('button', { name: '3D model' }));
    expect(screen.queryByText('No images available.')).not.toBeInTheDocument();
  });
  it('opens internal links in the same tab and external links in a new tab', () => {
    render(<ProjectGallery project={{ ...project, links: [
      { label: 'Trace case study', href: '/programming?project=trace' },
      { label: 'Source', href: 'https://example.com' },
      { label: 'Protocol-relative', href: '//example.com' },
    ] }} />);
    expect(screen.getByRole('link', { name: 'Trace case study' })).toHaveAttribute('href', '/programming?project=trace');
    expect(screen.getByRole('link', { name: 'Trace case study' })).not.toHaveAttribute('target');
    expect(screen.getByRole('link', { name: /Source/ })).toHaveAttribute('target', '_blank');
    expect(screen.getByRole('link', { name: /Protocol-relative/ })).toHaveAttribute('target', '_blank');
  });

  it('selects images by thumbnail and updates the caption and full-size link', () => {
    render(<ProjectGallery project={project} />);
    fireEvent.click(screen.getByRole('button', { name: /second view/i }));
    expect(screen.getByText('Second caption')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /full size/i })).toHaveAttribute('href', '/second.webp');
    expect(screen.getByRole('button', { name: /second view/i })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('link', { name: 'Source (opens in new tab)' })).toHaveAttribute('href', 'https://example.com');
  });

  it('navigates with arrow keys while leaving Escape unhandled', () => {
    const onKeyDown = jest.fn();
    render(<div onKeyDown={onKeyDown}><ProjectGallery project={project} /></div>);
    const thumbnail = screen.getByRole('button', { name: /first view/i });
    const second = screen.getByRole('button', { name: /second view/i });
    expect(thumbnail).toHaveAttribute('tabindex', '0');
    expect(second).toHaveAttribute('tabindex', '-1');
    thumbnail.focus();
    fireEvent.keyDown(thumbnail, { key: 'ArrowLeft' });
    expect(screen.getByText('Second caption')).toBeInTheDocument();
    expect(second).toHaveFocus();
    expect(second).toHaveAttribute('tabindex', '0');
    expect(thumbnail).toHaveAttribute('tabindex', '-1');
    fireEvent.keyDown(second, { key: 'ArrowRight' });
    expect(screen.getByText('First caption')).toBeInTheDocument();
    expect(thumbnail).toHaveFocus();
    fireEvent.keyDown(thumbnail, { key: 'Escape' });
    expect(onKeyDown).toHaveBeenCalledWith(expect.objectContaining({ key: 'Escape' }));
  });

  it('does not navigate or prevent arrow keys on gallery links', () => {
    render(<ProjectGallery project={project} />);
    const fullSize = screen.getByRole('link', { name: /full size/i });
    const source = screen.getByRole('link', { name: 'Source (opens in new tab)' });
    expect(fireEvent.keyDown(fullSize, { key: 'ArrowRight' })).toBe(true);
    expect(fireEvent.keyDown(source, { key: 'ArrowLeft' })).toBe(true);
    expect(screen.getByText('First caption')).toBeInTheDocument();
  });

  it('handles missing and failed images without hiding source links', () => {
    const { rerender } = render(<ProjectGallery project={{ ...project, images: [] }} />);
    expect(screen.getByRole('link', { name: 'Source (opens in new tab)' })).toBeInTheDocument();
    rerender(<ProjectGallery project={project} />);
    fireEvent.error(screen.getByRole('img', { name: 'First view' }));
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /full size/i })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Source (opens in new tab)' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /second view/i }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /full size/i })).toHaveAttribute('href', '/second.webp');
  });
});
