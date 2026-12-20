import { test, expect } from '@playwright/test';

// The portrait is drawn by software WebGL in headless Chromium. With several test pages drawing at
// once, one animation frame can take seconds (up to 4.5 s measured), and the model can take 17 s to
// appear. Tests that wait on the portrait therefore get triple the test time (test.slow) and these
// waits, so they measure behaviour rather than how busy the machine is.
const MODEL_READY = { timeout: 30_000 };
const NEXT_FRAMES = { timeout: 15_000 };

test('leads with Daniel and his work, then three flagship projects and contact', async ({ page }) => {
  const issues = [];
  page.on('pageerror', (err) => issues.push(err.message));
  page.on('response', (r) => {
    if (!r.ok()) issues.push(r.url());
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName('DANIELOZA');
  await expect(page.locator('main h2')).toHaveText(['Daniel Danek.', 'Flagowe projekty.', 'Porozmawiajmy.']);
  await expect(page.locator('body')).not.toContainText(/Billennium/i);
  await expect(page.locator('a[download], a[href$=".pdf"]')).toHaveCount(0);
  await page.getByRole('link', { name: 'Poznaj mnie' }).click();
  await expect(page).toHaveURL(/#profil$/);
  // On a software-rendered CI runner the emblem's first WebGL frame takes seconds; let it land first.
  await expect(page.locator('.emblem')).toHaveClass(/rendered/, { timeout: 15_000 });
  await expect(page.locator('#profile-title')).toBeInViewport();
  await page.getByText('Wyszukiwanie i agenci AI', { exact: true }).click();
  await expect(page.locator('.expertise-rows details').nth(1)).toHaveAttribute('open', '');
  await page.getByRole('navigation').getByText('Projekty').click();
  await expect(page.locator('#projects-title')).toBeInViewport();
  await expect(page.locator('#projekty .folio-project h3')).toHaveText([
    'MCP Security Gateway',
    'MeshKeep',
    'Regulated AI Agent Platform',
  ]);
  await page.locator('.project-results summary').click();
  await expect(page.locator('.project-results p')).toContainText('z 23 do 29');
  await page.locator('.contact-nav').click();
  await expect(page.locator('.folio-email')).toBeInViewport();
  await expect(page.locator('.folio-email')).toHaveAttribute('href', 'mailto:kontakt.danieldanek@gmail.com');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(
    await page.evaluate(() =>
      performance.getEntriesByType('resource').every((e) => new URL(e.name).origin === location.origin),
    ),
  ).toBe(true);
  expect(issues).toEqual([]);
});

test('the 3D emblem starts only after the jump to the profile has finished', async ({ page }) => {
  // Its first render compiles shaders and builds reflection maps in one long task. Started mid-scroll,
  // it froze the "Poznaj mnie" jump halfway through the hero.
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...options) {
      if (this.id === 'emblem-canvas' && type === 'webgl2') window.emblemStartedAt ??= scrollY;
      return getContext.call(this, type, ...options);
    };
  });
  await page.goto('/');
  await page.getByRole('link', { name: 'Poznaj mnie' }).click();
  await expect(page.locator('.emblem')).toHaveClass(/rendered/, { timeout: 15_000 });
  const [startedAt, settledAt] = await page.evaluate(() => [window.emblemStartedAt, scrollY]);
  expect(startedAt).toBe(settledAt);
});

test('WebGL portrait, helmet controls and scroll sequence', async ({ page }) => {
  test.slow();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.goto('/');
  const stage = page.locator('.portrait-stage');
  const canvas = page.locator('#portrait-canvas');
  if (await canvas.evaluate((element) => !element.getContext('webgl2'))) {
    await expect(page.locator('.model-poster')).toHaveCSS('opacity', '1');
    return;
  }
  await expect(stage).toHaveClass(/has-model/, MODEL_READY);
  await expect(canvas).toHaveCSS('opacity', '1');
  for (const name of ['Kask', 'Siatka', 'Portret']) {
    const button = page.getByRole('button', { name, exact: true });
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.mode-group [aria-pressed=true]')).toHaveCount(1);
  }
  await page.locator('.model-pad').press('ArrowRight');
  await page.locator('.model-pad').press('Home');
  await page.evaluate(() => window.scrollTo({ top: innerHeight * 0.6, behavior: 'instant' }));
  // The scale changes in requestAnimationFrame, so it can lag the scroll by a slow frame.
  await expect
    .poll(
      () => page.locator('.hero-scene').evaluate((node) => new DOMMatrix(getComputedStyle(node).transform).a),
      NEXT_FRAMES,
    )
    .toBeLessThan(0.8);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await expect(page.locator('#intro-name')).toHaveCSS('opacity', '1');
  expect(errors).toEqual([]);
});

test('the helmet wireframe pulses over the portrait and holds still for reduced motion', async ({ page }) => {
  test.slow();
  const canvas = page.locator('#portrait-canvas');
  async function settledPortrait() {
    await page.goto('/');
    test.skip(await canvas.evaluate((element) => !element.getContext('webgl2')), 'needs WebGL2');
    await expect(page.locator('.portrait-stage')).toHaveClass(/has-model/, MODEL_READY);
    await expect(page.locator('.model-poster')).toHaveCSS('opacity', '0');
    await expect(canvas).toHaveCSS('opacity', '1');
    // Let the intro animations around the portrait finish first.
    await page.waitForFunction(() =>
      [...document.querySelectorAll('.model-plane, .orbital-plate')].every((element) =>
        element.getAnimations().every((animation) => animation.playState === 'finished'),
      ),
    );
    const first = await canvas.screenshot();
    await page.waitForTimeout(900);
    return first.equals(await canvas.screenshot());
  }
  expect(await settledPortrait(), 'the wireframe should move without any input').toBe(false);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await settledPortrait(), 'reduced motion should keep the wireframe still').toBe(true);
});

test('profile, contact and portrait survive missing WebGL and reduced motion', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type === 'webgl2' ? null : original.call(this, type, ...args);
    };
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.locator('.model-poster')).toHaveCSS('opacity', '1');
  expect(await page.locator('.model-poster').evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
  await expect(page.locator('.viewer-toolbar')).toBeHidden();
  await expect(page.locator('html')).not.toHaveClass(/motion-on/);
  await page.locator('.chapter-nav a[href="#profil"]').click();
  await expect(page.locator('#profile-title')).toBeInViewport();
  await page.locator('.contact-nav').click();
  await expect(page.locator('.folio-email')).toBeInViewport();
});

test('without JavaScript the page and English project archive are reachable', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({ baseURL, javaScriptEnabled: false, reducedMotion: 'reduce' });
  try {
    const page = await context.newPage();
    await page.goto('/');
    await expect(page.locator('.model-poster')).toHaveCSS('opacity', '1');
    await expect(page.locator('.viewer-toolbar')).toBeHidden();
    await page.locator('.languages a[hreflang=en]').click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('.project-index li')).toHaveCount(7);
    await page.locator('.folio-quiet-link').click();
    await expect(page).toHaveURL(/engineering.html#projects$/);
    await expect(page.locator('.project-card')).toHaveCount(6);
  } finally {
    await context.close();
  }
});
