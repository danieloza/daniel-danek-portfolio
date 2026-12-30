import { test, expect } from '@playwright/test';

test.use({ reducedMotion: 'reduce' });

const app = 'https://bazarek-cfd.danieloza.workers.dev/';
const code = 'https://github.com/danieloza/bazarek-2027';
const versions = [
  {
    path: '/', lang: 'pl', title: 'Interaktywne demo.', tag: 'Interaktywne demo', free: 'Bez rejestracji',
    open: 'Otwórz demo', launch: 'Uruchom symulator', solo: 'Niezależna koncepcja', other: /sign-up|risk simulation/i,
  },
  {
    path: '/en.html', lang: 'en', title: 'Interactive demos.', tag: 'Interactive Demo', free: 'No sign-up required',
    open: 'Live Demo', launch: 'Launch Simulator', solo: 'An independent redesign concept', other: /[ąćęłńóśźż]/i,
  },
];

for (const { path, lang, title, tag, free, open, launch, solo, other } of versions) {
  test(`shows both interactive demos with links in the page language: ${lang}`, async ({ page }) => {
    await page.goto(path);
    const list = page.locator('#projekty .folio-demo');
    await expect(page.locator('#demos-title')).toHaveText(title);
    await expect(list.locator('h4')).toHaveText(['Bazarek 2.0', 'CFD Trading Simulator']);
    for (const card of await list.all()) {
      await expect(card.getByText(tag, { exact: true })).toHaveCount(0);
      await expect(card).toContainText(free);
      expect(await card.innerText()).not.toMatch(other);
    }
    const [bazarek, cfd] = [list.nth(0), list.nth(1)];
    const home = `${app}?demo=true&lang=${lang}`;
    await expect(bazarek.getByRole('link', { name: open })).toHaveAttribute('href', home);
    await expect(cfd.getByRole('link', { name: launch })).toHaveAttribute('href', `${home}#cfd`);
    await expect(bazarek.getByRole('link', { name: 'GitHub' })).toHaveAttribute('href', `${code}#bazarek-20`);
    await expect(cfd.getByRole('link', { name: 'GitHub' })).toHaveAttribute('href', `${code}#cfd-trading-simulator`);
    await expect(bazarek).toContainText(solo);
    // The picture leads to the same place as the button and shows the app in the page language.
    for (const [card, href, picture] of [[bazarek, home, 'bazarek-atlas'], [cfd, `${home}#cfd`, 'cfd-simulator']]) {
      await expect(card.locator('.demo-art')).toHaveAttribute('href', href);
      await expect(card.locator('.demo-art img')).toHaveAttribute('src', `./assets/work/${picture}-${lang}.webp`);
    }
  });

  test(`demo cards fit the screen and explain the engineering: ${lang}`, async ({ page }) => {
    await page.goto(path + '#projekty');
    const cards = page.locator('.folio-demo');
    for (const card of await cards.all()) {
      await card.scrollIntoViewIfNeeded();
      const notes = card.locator('.demo-notes');
      await expect(notes.locator('li').first()).toBeHidden();
      await notes.locator('summary').click();
      await expect(notes.locator('li')).toHaveCount(3);
      await expect(notes.locator('li').first()).toBeVisible();
      const picture = card.locator('.demo-art img');
      await expect.poll(() => picture.evaluate((image) => image.complete && image.naturalWidth)).toBe(1440);
      for (const button of await card.locator('.demo-actions a').all()) {
        expect((await button.boundingBox()).height).toBeGreaterThanOrEqual(44);
      }
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}
