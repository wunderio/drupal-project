import { expect } from '@playwright/test';
import { test } from './helpers/drupal-test';
import { watchErrors } from './helpers/errors';

// Self-test of the error watcher (tests/helpers/errors.ts): without it, a broken watcher weakens every test unnoticed.
test.describe('Error watcher', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'Same watcher code in every browser');

  test.describe('Collected errors', () => {
    // The fixture must not fail this test for the errors it makes.
    test.use({ ignoreErrors: [/error.watcher.self-test/i] });

    test('Reports a console error and a missing asset', async ({ page }) => {
      const errors = watchErrors(page);
      await page.goto('/');
      await page.evaluate(async () => {
        console.error('Error watcher self-test');
        await fetch('/core/misc/error-watcher-self-test.js');
      });

      expect(errors([])).toEqual([
        expect.stringContaining('Console error: Error watcher self-test'),
        expect.stringMatching(/^HTTP 404 \(fetch\): .*error-watcher-self-test\.js$/),
      ]);
    });
  });

  // Any failure counts as the expected one, so the test above checks what is reported.
  test('Fails a test that has an error', async ({ page }) => {
    test.fail();
    await page.goto('/');
    await page.evaluate(() => console.error('Error watcher self-test'));
  });
});
