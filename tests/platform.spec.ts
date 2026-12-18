import { expect } from '@playwright/test';
import { test } from './helpers/drupal-test';
import { drush, drushJson } from './helpers/drush';

// CI installs a fresh site and runs deploy, so these pass there; locally they catch a missing `drush deploy`.
test.describe('Platform health', { tag: '@platform' }, () => {
  test('No pending database updates or post-updates', () => {
    const pending = Object.keys(drushJson('updatedb:status'));

    expect(pending, 'Run: ddev drush deploy').toEqual([]);
  });

  test('No pending entity or field definition changes', () => {
    const changes = JSON.parse(
      drush('php:eval', 'echo json_encode(\\Drupal::entityDefinitionUpdateManager()->getChangeSummary());'),
    );

    expect(changes, 'A module changed an entity or field definition without an update hook').toEqual([]);
  });

  test('Active config matches config/sync', () => {
    const changed = Object.keys(drushJson('config:status'));

    expect(changed, 'Run: ddev drush deploy (imports config), or export your change with ddev drush cex').toEqual([]);
  });
});
