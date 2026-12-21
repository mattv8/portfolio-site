import { fireEvent, render, screen, within } from '@testing-library/react';
import ResumePage from '@/pages/resume';

jest.mock('next/head', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));

test('presents the approved sections and contact information', () => {
  const { container } = render(<ResumePage />);
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual([
    'Summary', 'Professional Experience', 'Technical Skills', 'Education', 'Software Portfolio – Selected Works',
  ]);
  expect(screen.getByRole('link', { name: 'matt@visnovsky.us' })).toHaveAttribute('href', 'mailto:matt@visnovsky.us?subject=Resume');
  expect(container.textContent).not.toMatch(/694-4617|\$/);
  expect([...container.querySelectorAll('#resume-content > header, #resume-content > section')].map((section) => section.id)).toEqual([
    'resume-header', 'resume-summary', 'resume-experience', 'resume-skills', 'resume-education', 'resume-portfolio',
  ]);
  expect([...container.querySelectorAll('[id^="job-"], [id^="edu-"], [id^="project-"]')].map((entry) => entry.id)).toEqual([
    'job-hammerton', 'job-webguy-internet', 'job-ortho-development', 'edu-university-of-utah',
    'project-ragtime', 'project-trace', 'project-openchamber-plugins', 'project-peppy',
    'project-rescue-mission', 'project-textaurant', 'project-garage-door-controller', 'project-opentally',
  ]);
  expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(7);
  expect(screen.getAllByRole('heading', { level: 4 })).toHaveLength(8);
  expect(container.textContent).toContain('5,565');
  expect(container.textContent).toContain('5,843');
  expect(container.textContent).toContain('Not yet launched.');
});

test('links each published project to its exact destination', () => {
  render(<ResumePage />);
  const projects = [
    ['RAGtime', 'https://github.com/mattv8/ragtime'],
    ['Trace', 'https://github.com/mattv8/trace'],
    ['OpenChamber Plugins', 'https://github.com/mattv8/openchamber-plugins'],
    ['Peppy', 'https://peppy.pro'],
    ['Textaurant', 'https://app.textaurant.app'],
    ['Garage Door Controller', 'https://github.com/mattv8/garage-door-opener'],
    ['OpenTally', 'https://github.com/mattv8/open-tally'],
  ];
  for (const [name, url] of projects) {
    expect(screen.getByRole('link', { name })).toHaveAttribute('href', url);
  }
  expect(within(document.getElementById('project-rescue-mission')!).queryByRole('link')).toBeNull();
});

test('opens the browser print dialog', () => {
  const print = jest.spyOn(window, 'print').mockImplementation(() => {});
  render(<ResumePage />);
  fireEvent.click(screen.getByRole('button', { name: 'Print / PDF' }));
  expect(print).toHaveBeenCalledTimes(1);
  print.mockRestore();
});
