import fs from 'fs';
import postcss, { type Node } from 'postcss';

export function extractTopLevelRuleSelectors(css: string): string[] {
  const selectors: string[] = [];
  postcss.parse(css).walkRules((rule) => {
    for (let parent: Node | undefined = rule.parent; parent; parent = parent.parent) {
      if (parent.type === 'atrule' && 'name' in parent && typeof parent.name === 'string' &&
          /^(?:-\w+-)?keyframes$/i.test(parent.name)) return;
    }
    selectors.push(...rule.selectors);
  });
  return selectors;
}

export function assertScopedCssModule(
  cssPath: string,
  scopePrefix: string | readonly string[],
  exactAllowed: readonly string[] = [],
): string[] {
  const prefixes = typeof scopePrefix === 'string' ? [scopePrefix] : scopePrefix;
  expect(prefixes.length).toBeGreaterThan(0);
  for (const prefix of prefixes) expect(prefix).not.toBe('');
  const exact = new Set(exactAllowed);
  const selectors = extractTopLevelRuleSelectors(fs.readFileSync(cssPath, 'utf8'));
  expect(selectors.length).toBeGreaterThan(0);
  for (const selector of selectors) {
    expect(exact.has(selector) || prefixes.some((prefix) => selector.startsWith(prefix))).toBe(true);
  }
  return selectors;
}
