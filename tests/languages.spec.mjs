import { test, expect } from '@playwright/test';

test.use({ reducedMotion: 'reduce' });

test('switches languages in both directions while keeping the projects section', async ({ page }) => {
  await page.goto('/');
  const polish = page.locator('.languages a[hreflang="pl"]');
  const english = page.locator('.languages a[hreflang="en"]');
  await expect(polish).toHaveAttribute('aria-current', 'page');
  await page.locator('.chapter-nav a[href="#projekty"]').click();
  await expect(page.locator('#projects-title')).toBeInViewport();

  await english.click();
  await expect(page).toHaveURL(/\/en\.html#projekty$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(english).toHaveAttribute('aria-current', 'page');
  await expect(polish).not.toHaveAttribute('aria-current', 'page');
  await expect(page.locator('#projects-title')).toHaveText('Featured projects.');
  await expect(page.locator('#projects-title')).toBeInViewport();
  await expect(page.locator('.masthead [aria-current=location]')).toHaveText('Projects');
  await expect(page.locator('#contact-title')).toHaveText('Let’s talk.');
  await expect(page.locator('.project-results summary')).toHaveText('Results across 48 test tasks');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await polish.click();
  await expect(page).toHaveURL(/\/#projekty$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'pl');
  await expect(polish).toHaveAttribute('aria-current', 'page');
  await expect(english).not.toHaveAttribute('aria-current', 'page');
  await expect(page.locator('#projects-title')).toHaveText('Flagowe projekty.');
  await expect(page.locator('#projects-title')).toBeInViewport();
});

test('both language versions retain every engineering project and resource', async ({ page }) => {
  await page.goto('/engineering.html#projects');
  const archive = await page.locator('#projects a[href^="https://"]').evaluateAll((links) =>
    [...new Set(links.map((link) => link.href))],
  );
  expect(archive.length).toBeGreaterThanOrEqual(10);

  for (const path of ['/', '/en.html']) {
    await page.goto(path);
    const featured = page.locator('#projekty .folio-project h3 a');
    const additional = page.locator('#projekty .project-index li a');
    await expect(featured).toHaveText(['MCP Security Gateway', 'MeshKeep', 'Regulated AI Agent Platform']);
    await expect(additional).toHaveCount(7);
    const projects = await featured.or(additional).evaluateAll((links) => links.map((link) => link.href));
    expect(new Set(projects).size).toBe(10);
    const resources = await page.locator('#projekty a').evaluateAll((links) => links.map((link) => link.href));
    expect(resources).toEqual(expect.arrayContaining(archive));
  }
});

test('English 3D view offers the portrait, helmet and wireframe', async ({ page }) => {
  await page.goto('/en.html');
  await expect(page.locator('.hero-actions a')).toHaveText('Get to know me');
  await expect(page.locator('.portrait-stage')).toHaveAccessibleName('Interactive portrait of Daniel Danek');
  if (await page.locator('#portrait-canvas').evaluate((canvas) => !canvas.getContext('webgl2'))) {
    await expect(page.locator('.model-poster')).toHaveCSS('opacity', '1');
    await expect(page.locator('.viewer-toolbar')).toBeHidden();
    return;
  }
  const controls = page.getByRole('group', { name: 'Portrait view' });
  await expect(controls).toBeVisible({ timeout: 12000 });
  for (const name of ['Helmet', 'Wireframe', 'Portrait']) {
    const button = controls.getByRole('button', { name, exact: true });
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.orbit-help')).toContainText(name === 'Portrait' ? 'reveal the helmet' : 'Drag to rotate');
    await expect(controls.locator('[aria-pressed="true"]')).toHaveCount(1);
  }
});

test('keeps the role, client work and independent evaluation consistent', async ({ page }) => {
  for (const path of ['/', '/en.html', '/engineering.html']) {
    await page.goto(path);
    const archive = path === '/engineering.html';
    const polish = path === '/';
    await expect(page).toHaveTitle(/Agentic AI & Python Backend/);
    await expect(page.locator(archive ? '.role-label' : '.hero-role')).toHaveText('Agentic AI & Python Backend');
    const body = page.locator('main');
    const about = page.locator(archive ? '#about' : '#profil');
    for (const term of ['CTO', 'DANIELOZA.AI', 'voicebot', 'chatbot', 'C++', 'computer vision', 'Telegram']) {
      await expect(about).toContainText(term);
    }
    await expect(body).toContainText('Azure Container Registry');
    await expect(body).toContainText(polish ? 'w pełni zdalną' : 'fully remote');
    await expect(body).toContainText('B2B');
    const result = page.locator(archive ? '.project-card' : '.project-results').first();
    await expect(result).toContainText(polish ? 'z 23 do 29' : 'from 23 to 29');
    await expect(result).toContainText(polish ? /pięć razy/i : /five (times|wrong reads)/i);
    await expect(page.locator('a[download], a[href$=".pdf"]')).toHaveCount(0);
  }
});
