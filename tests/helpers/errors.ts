import { Page } from '@playwright/test';
import { drush } from './drush';

/**
 * Errors that are not ours, e.g. third-party script noise. One pattern per line, with the reason.
 */
const IGNORED: RegExp[] = [];

/**
 * Collects console errors, uncaught exceptions, failed responses and Drupal log errors
 * while a test runs. Call the returned function after the test to get them.
 */
export function watchErrors(page: Page) {
  const errors: string[] = [];
  const paths = new Set<string>();
  const since = Math.floor(Date.now() / 1000);

  page.on('console', (message) => {
    // Failed loads are checked on the response below: the same in every browser (Firefox logs none).
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) {
      errors.push(`Console error: ${message.text()} ${message.location().url}`.trim());
    }
  });
  page.on('pageerror', (error) => errors.push(`Uncaught exception: ${error.message}`));
  page.on('request', (request) => paths.add(path(request.url())));
  // Any 5xx; 4xx only for assets and XHR, as a test may open a 403 or 404 page on purpose.
  page.on('response', (response) => {
    const type = response.request().resourceType();
    if (response.status() >= 500 || (response.status() >= 400 && type !== 'document')) {
      errors.push(`HTTP ${response.status()} (${type}): ${response.url()}`);
    }
  });

  return (ignore: RegExp[]) => {
    if (paths.size) {
      const logged = logErrors(since).filter((entry) => paths.has(path(entry.location)));
      errors.push(...logged.map((entry) => `Drupal log (${entry.type}) on ${path(entry.location)}: ${entry.message}`));
    }
    return errors.filter((error) => ![...IGNORED, ...ignore].some((pattern) => pattern.test(error)));
  };
}

// Path only: Drupal logs the query string sorted and encoded, so it would not match the browser URL.
function path(url: string) {
  return new URL(url).pathname;
}

/**
 * Drupal log entries since a timestamp: errors and worse, plus PHP warnings (not shown on pages
 * when error display is off). The caller keeps only this test's paths, as workers share the log.
 */
function logErrors(since: number): { location: string; type: string; message: string }[] {
  const php = String.raw`
    use Drupal\Core\Logger\RfcLogLevel;
    use Drupal\dblog\Controller\DbLogController;

    if (!\Drupal::moduleHandler()->moduleExists('dblog')) { echo '[]'; return; }
    $rows = \Drupal::database()->query(
      "SELECT * FROM {watchdog} WHERE timestamp >= :since AND (severity <= :error OR (type = 'php' AND severity <= :warning))",
      [':since' => ${since}, ':error' => RfcLogLevel::ERROR, ':warning' => RfcLogLevel::WARNING],
    )->fetchAll();
    $dblog = \Drupal::classResolver(DbLogController::class);
    echo json_encode(array_map(fn ($row) => [
      'location' => $row->location,
      'type' => $row->type,
      'message' => html_entity_decode(strip_tags((string) $dblog->formatMessage($row))),
    ], $rows));
  `;
  const output = drush('php:eval', php);
  try {
    return JSON.parse(output);
  } catch {
    throw new Error(`Drupal log check: drush did not return JSON:\n${output}`);
  }
}
