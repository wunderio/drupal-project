import { execFileSync } from 'node:child_process';

/**
 * Runs drush and returns its output. Tests run in the DDEV web container, where drush is on PATH.
 */
export function drush(...args: string[]): string {
  // Pipe stderr so drush notices stay out of the test output; on failure it is in the thrown error.
  return execFileSync('drush', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

/**
 * Runs drush with JSON output: an object, or [] for some empty lists. Some commands print nothing: that is {}.
 */
export function drushJson(...args: string[]): object {
  const output = drush(...args, '--format=json').trim();
  return output ? JSON.parse(output) : {};
}
