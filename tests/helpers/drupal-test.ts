import { Drupal, DrupalSite } from '@drupal/playwright';
import { expect, test as base } from '@playwright/test';
import { watchErrors } from './errors';

export const test = base.extend<
  { drupal: Drupal; ignoreErrors: RegExp[]; errorWatcher: void },
  { drupalSite: DrupalSite }
>({
  drupalSite: [
    async ({}, use) => {
      const drupalSite: DrupalSite = {
        dbPrefix: '',
        userAgent: 'Playwright',
        sitePath: 'sites/default',
        url: process.env.TEST_BASE_URL || '',
        teardown: async () => {
          return 'Teardown complete';
        }
      }
      await use(drupalSite);
    },
    { scope: 'worker', auto: true },
  ],
  drupal: [
    async ({ page, drupalSite }, use) => {
      const drupal = new Drupal({ page, drupalSite });
      await drupal.setTestCookie();
      await use(drupal);
    },
    { auto: true },
  ],
  /* Errors a test expects, e.g. test.use({ ignoreErrors: [/HTTP 403 \(fetch\)/] }). See README. */
  ignoreErrors: [[], { option: true }],
  errorWatcher: [
    async ({ page, ignoreErrors }, use) => {
      const errors = watchErrors(page);
      await use();
      expect(errors(ignoreErrors), 'Errors during the test').toEqual([]);
    },
    { auto: true },
  ],
});
