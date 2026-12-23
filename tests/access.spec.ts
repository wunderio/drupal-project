import { expect } from '@playwright/test';
import { test } from './helpers/drupal-test';
import { drush } from './helpers/drush';

// A site that redirects anonymous visitors to a login page (SSO) expects 302 here instead.
const ANONYMOUS_403 = ['/admin', '/admin/people', '/admin/config', '/admin/reports/status', '/node/add', '/user/1', '/update.php', '/core/authorize.php'];

// Admin-level, but core does not mark them "restrict access".
const ADMIN_LEVEL = ['administer modules'];

// Admin-level permissions a non-admin role has on purpose: role => permissions. Add the reason.
const ALLOWED: Record<string, string[]> = {};

test.describe('Access', { tag: '@platform' }, () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('Anonymous gets 403 on admin pages, user profiles and scripts', async ({ request }) => {
    const statuses = Object.fromEntries(
      await Promise.all(ANONYMOUS_403.map(async (path) => [path, (await request.get(path, { maxRedirects: 0 })).status()])),
    );

    expect(statuses).toEqual(Object.fromEntries(ANONYMOUS_403.map((path) => [path, 403])));
  });

  test('install.php does not run the installer', async ({ request }) => {
    expect(await (await request.get('/core/install.php')).text()).toContain('Drupal already installed');
  });

  test('Only admin roles have admin-level permissions', () => {
    const php = String.raw`
      $all = \Drupal::service('user.permissions')->getPermissions();
      $roles = array_filter(\Drupal\user\Entity\Role::loadMultiple(), fn ($role) => !$role->isAdmin());
      echo json_encode([
        'all' => array_keys($all),
        'restricted' => array_keys(array_filter($all, fn ($permission) => !empty($permission['restrict access']))),
        'roles' => (object) array_map(fn ($role) => $role->getPermissions(), $roles),
      ]);
    `;
    const { all, restricted, roles }: { all: string[]; restricted: string[]; roles: Record<string, string[]> } =
      JSON.parse(drush('php:eval', php));

    const unknown = [...ADMIN_LEVEL, ...Object.values(ALLOWED).flat()].filter((name) => !all.includes(name));
    expect(unknown, 'Renamed or removed permission in ADMIN_LEVEL or ALLOWED: update the list').toEqual([]);

    const admin = [...restricted, ...ADMIN_LEVEL];
    const granted = Object.fromEntries(
      Object.entries(roles)
        .map(([role, permissions]) => [role, permissions.filter((name) => admin.includes(name) && !ALLOWED[role]?.includes(name))])
        .filter(([, permissions]) => permissions.length),
    );
    expect(granted, 'Non-admin role with admin-level permissions: remove them, or add to ALLOWED with the reason').toEqual({});
  });

  test('Text formats of non-admin roles remove scripts', () => {
    const php = String.raw`
      $admins = array_filter(\Drupal\user\Entity\Role::loadMultiple(), fn ($role) => $role->isAdmin());
      $payload = '<script>alert(1)</script><img src="/core/misc/druplicon.png" onerror="alert(1)"><a href="javascript:alert(1)">x</a>';
      $unsafe = [];
      foreach (\Drupal\filter\Entity\FilterFormat::loadMultiple() as $id => $format) {
        $build = ['#type' => 'processed_text', '#text' => $payload, '#format' => $id];
        $html = (string) \Drupal::service('renderer')->renderInIsolation($build);
        $found = new \DOMXPath(\Drupal\Component\Utility\Html::load($html))
          ->query('//script | //@*[starts-with(name(), "on")] | //@href[starts-with(., "javascript:")]');
        $roles = array_keys(array_diff_key($format->getRoles(), $admins));
        if ($format->status() && $roles && $found->length) {
          $unsafe[$id] = ['roles' => $roles, 'html' => $html];
        }
      }
      echo json_encode((object) $unsafe);
    `;

    expect(JSON.parse(drush('php:eval', php)), 'Non-admin role can use a text format that keeps scripts: filter HTML in it, or remove the role').toEqual({});
  });
});
