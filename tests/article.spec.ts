import { readFileSync } from 'node:fs';
import { expect } from '@playwright/test';
import { faker } from '@faker-js/faker';
import { test } from './helpers/drupal-test';
import { deleteNode } from './helpers/content';

test.describe('Article round trip', { tag: '@crud' }, () => {
  let path = '';

  // Only after a failure: a passed test has deleted its article.
  test.afterEach(async ({ page }) => {
    if (path) {
      await deleteNode(page, path);
    }
  });

  test('Values reach anonymous visitors, survive a save, and unpublish and delete hide them', async ({ page, browser, playwright, baseURL }) => {
    // Many page loads: over the default 30 s on a busy machine.
    test.slow();

    // Accents, & and quotes catch double escaping and encoding bugs.
    const title = `${faker.lorem.sentence(3)} äöå & "quotes"`;
    const body = `${faker.lorem.sentence()} äöå & "quotes"`;
    const alt = `${faker.lorem.words(3)} äöå`;
    // One tag per worker: two workers creating the same tag leave a duplicate, and Drupal then rejects the name.
    const tag = `E2E äöå ${test.info().parallelIndex}`;
    // New contexts get the project's admin session unless told otherwise.
    const anonymousState = { cookies: [], origins: [] };

    await test.step('Create the article', async () => {
      await page.goto('/node/add/article');
      await page.locator('input[name="title[0][value]"]').fill(title);
      await page.locator('.ck-editor__editable').fill(body);
      await page.locator('input[name="field_tags[target_id]"]').fill(tag);
      // A unique file name: Drupal locks the target file, so parallel uploads of one name fail.
      const image = { name: `e2e-${faker.string.alphanumeric(8)}.png`, mimeType: 'image/png', buffer: readFileSync('web/core/misc/druplicon.png') };
      await page.locator('input[name="files[field_image_0]"]').setInputFiles(image);
      await page.locator('input[name="field_image[0][alt]"]').fill(alt);
      await page.getByRole('button', { name: 'Save' }).click();
      await expect(page.locator('h1')).toHaveText(title);
      const shortlink = await page.locator('link[rel="shortlink"]').getAttribute('href');
      path = new URL(shortlink ?? '', page.url()).pathname;
    });

    const expectVisible = () => test.step('Anonymous visitor sees every value', async () => {
      // A new anonymous browser each time: it would cache the page (Cache-Control: public).
      const context = await browser.newContext({ baseURL, storageState: anonymousState });
      const visitor = await context.newPage();
      await visitor.goto(path);
      await expect(visitor.locator('h1')).toHaveText(title);
      await expect(visitor.getByText(body)).toBeVisible();
      await expect(visitor.getByRole('link', { name: tag })).toBeVisible();
      const src = await visitor.getByRole('img', { name: alt }).getAttribute('src');
      expect(src, 'Image is shown through an image style').toContain('/styles/');
      const derivative = await visitor.request.get(src ?? '');
      expect(derivative.headers()['content-type'], 'Image style derivative').toMatch(/^image\//);
      await context.close();
    });
    await expectVisible();

    await test.step('Save the edit form unchanged', async () => {
      await page.goto(`${path}/edit`);
      await page.getByRole('button', { name: 'Save' }).click();
      await expect(page.locator('h1')).toHaveText(title);
    });
    await expectVisible();

    const anonymous = await playwright.request.newContext({ baseURL, storageState: anonymousState });

    await test.step('Unpublish hides the article', async () => {
      await page.goto(`${path}/edit`);
      await page.locator('input[name="status[value]"]').uncheck();
      await page.getByRole('button', { name: 'Save' }).click();
      await expect(page.locator('h1')).toHaveText(title);
      expect((await anonymous.get(path)).status(), 'Unpublished article for anonymous').toBe(403);
    });

    await test.step('Delete removes the article', async () => {
      const deleted = path;
      await deleteNode(page, deleted);
      path = '';
      expect((await anonymous.get(deleted)).status(), 'Deleted article').toBe(404);
    });
    await anonymous.dispose();
  });
});
