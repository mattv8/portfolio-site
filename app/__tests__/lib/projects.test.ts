import path from 'path';
import sharp from 'sharp';
import { PROJECTS, findProject } from '../../lib/projects';
import type { Project } from '../../types/project';

describe('projects', () => {
  it('lists projects in the approved order', () => {
    expect(PROJECTS.map(({ slug }) => slug)).toEqual([
      'ragtime', 'peppy', 'rescue-mission', 'textaurant', 'openchamber', 'post-portal', 'open-tally', 'inspection-software', 'trace',
    ]);
  });

  it('provides valid images, copy, and secure links', async () => {
    for (const project of PROJECTS) {
      expect(project.screenshots[0]).toBeDefined();
      const tile = await sharp(path.join(process.cwd(), 'public', project.tileImage)).metadata();
      expect([tile.width, tile.height]).toEqual([550, 476]);
      for (const screenshot of project.screenshots) {
        const image = await sharp(path.join(process.cwd(), 'public', screenshot.src)).metadata();
        expect([image.width, image.height]).toEqual([screenshot.width, screenshot.height]);
        expect(screenshot.alt.trim()).not.toBe('');
      }
      for (const text of [project.problem, project.decision, project.outcome]) {
        expect(text.length).toBeLessThanOrEqual(280);
      }
      for (const link of project.links) expect(link.href).toMatch(/^(https:\/\/|\/(?!\/))/);
    }
  });

  it('requires a screenshot in the project type', () => {
    const rejectsEmpty: [] extends Project['screenshots'] ? false : true = true;
    expect(rejectsEmpty).toBe(true);
  });

  it('finds only a known string slug', () => {
    expect(findProject('ragtime')).toBe(PROJECTS[0]);
    expect(findProject('unknown')).toBeUndefined();
    expect(findProject(undefined)).toBeUndefined();
    expect(findProject(['ragtime'])).toBeUndefined();
  });
});
