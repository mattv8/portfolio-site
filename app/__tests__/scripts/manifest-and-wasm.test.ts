import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

test('URL rows have associated labels and adding a row does not submit the form', () => {
  const html = readFileSync(resolve(process.cwd(), 'public/pub/chrome-sign-builder.html'), 'utf8');
  document.body.innerHTML = html;
  const script = document.querySelector('script:not([src])')!;
  window.eval(script.textContent!);
  const form = document.querySelector('form')!;
  let submitted = false;
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submitted = true;
  });
  const button = Array.from(document.querySelectorAll('button')).find((item) => item.textContent === 'Add Another URL')!;
  expect(button.type).toBe('button');
  button.click();
  expect(submitted).toBe(false);
  for (const id of ['url1', 'duration1', 'url2', 'duration2']) {
    expect(document.querySelector(`label[for="${id}"]`)).not.toBeNull();
    expect(document.getElementById(id)).not.toBeNull();
  }
});
