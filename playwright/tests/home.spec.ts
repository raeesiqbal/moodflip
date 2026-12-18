import { test, expect } from '@playwright/test';
import { monitorPage } from '../network-monitor';

test('homepage loads and navigation works', async ({ page }) => {
  const monitor = monitorPage(page);
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'About' }).first()).toBeVisible();
  await page.getByRole('link', { name: 'About' }).first().click();
  await expect(page).toHaveURL(/\/about(?:\/|$)/);
  const result = await monitor.snapshot();
  expect(result.requestCount).toBeGreaterThan(0);
  expect(Array.isArray(result.consoleErrors)).toBe(true);
});

test('the full mood tool stays in view on medium and larger screens', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => document.fonts.ready);
  const hero = page.locator('#hero-section');
  for (const [width, height] of [
    [768, 521], [768, 600], [800, 360], [844, 390], [1024, 768],
    [1280, 600], [1440, 589], [1440, 590], [1440, 591], [1366, 768], [1474, 974], [1920, 1080],
  ]) {
    await page.setViewportSize({ width, height });
    for (const mood of ['Sad', 'Angry', 'Disgusted']) {
      await page.getByRole('img', { name: mood + ' Purple Cartoon Cloud' }).click();
      const bounds = await hero.evaluate(element => {
        const rect = element.getBoundingClientRect();
        return { bottom: rect.bottom + window.scrollY, right: rect.right + window.scrollX };
      });
      expect(bounds.bottom, width + 'x' + height + ' ' + mood).toBeLessThanOrEqual(height + 1);
      expect(bounds.right).toBeLessThanOrEqual(width + 1);
      const footerTop = await page.locator('footer').evaluate(el => el.getBoundingClientRect().top + window.scrollY);
      expect(footerTop).toBeGreaterThanOrEqual(height - 1);
      expect(footerTop - bounds.bottom).toBeLessThanOrEqual(8);
    }
  }
});
