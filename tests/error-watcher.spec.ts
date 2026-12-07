import { expect } from '@playwright/test';
import { test } from './helpers/drupal-test';

// Self-test of the error watcher (tests/helpers/errors.ts): each test makes an error and must fail.
// If one passes, the watcher no longer fails tests and every other test is weaker without showing it.
test.describe('Error watcher', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'Same watcher code in every browser');

  test('Fails a test on a console error', async ({ page }) => {
    test.fail();
    expect((await page.goto('/'))?.ok()).toBe(true);
    await page.evaluate(() => console.error('Error watcher self-test'));
  });

  test('Fails a test on a missing asset', async ({ page }) => {
    test.fail();
    expect((await page.goto('/'))?.ok()).toBe(true);
    expect(await page.evaluate(async () => (await fetch('/core/misc/error-watcher-self-test.js')).status)).toBe(404);
  });
});
