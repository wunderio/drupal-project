import { expect } from '@playwright/test';
import { test } from './helpers/drupal-test';

// DDEV turns Drupal's page caches off, so these check what Varnish needs, not cache hits.
const PAGES = ['/', '/user/login'];

test.describe('Anonymous cache', { tag: '@platform' }, () => {
  test('Anonymous pages are cacheable by Varnish', async ({ request }) => {
    for (const path of PAGES) {
      const headers = (await request.get(path)).headers();

      expect.soft(headers['cache-control'], `${path}: Cache-Control`).toMatch(/public/);
      expect.soft(headers['cache-control'], `${path}: Cache-Control`).toMatch(/max-age=[1-9]/);
      expect.soft(headers['set-cookie'], `${path}: a session cookie stops Varnish caching`).toBeUndefined();
      expect.soft(headers['cache-tags'], `${path}: Purge clears Varnish by these tags`).toBeTruthy();
    }
  });

  test('Front page is cleared from Varnish when content changes', async ({ request }) => {
    const tags = (await request.get('/')).headers()['cache-tags']?.split(' ');

    expect(tags).toContain('node_list');
  });
});
