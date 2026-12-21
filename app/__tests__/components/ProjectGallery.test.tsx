import { fireEvent, render, screen } from '@testing-library/react';
import { ProjectGallery } from '@/components/engineering/ProjectGallery';
import type { EngineeringProject } from '@/lib/engineering/projects';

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
  it('selects images by thumbnail and updates the caption and full-size link', () => {
    render(<ProjectGallery project={project} />);
    fireEvent.click(screen.getByRole('button', { name: /second view/i }));
    expect(screen.getByText('Second caption')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /full size/i })).toHaveAttribute('href', '/second.webp');
    expect(screen.getByRole('button', { name: /second view/i })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('link', { name: 'Source' })).toHaveAttribute('href', 'https://example.com');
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
    const source = screen.getByRole('link', { name: 'Source' });
    expect(fireEvent.keyDown(fullSize, { key: 'ArrowRight' })).toBe(true);
    expect(fireEvent.keyDown(source, { key: 'ArrowLeft' })).toBe(true);
    expect(screen.getByText('First caption')).toBeInTheDocument();
  });

  it('handles missing and failed images without hiding source links', () => {
    const { rerender } = render(<ProjectGallery project={{ ...project, images: [] }} />);
    expect(screen.getByRole('link', { name: 'Source' })).toBeInTheDocument();
    rerender(<ProjectGallery project={project} />);
    fireEvent.error(screen.getByRole('img', { name: 'First view' }));
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /full size/i })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Source' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /second view/i }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /full size/i })).toHaveAttribute('href', '/second.webp');
  });
});
