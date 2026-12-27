/**
 * Which directory the server reads its CSV statistics from.
 *
 * Every consumer (statsLoader for the daily picks, the prediction catalog, the
 * on-demand updater) resolves the directory here, so they cannot disagree. The
 * checkout's own copy is only as new as the last deploy; tools/statsSync.ts
 * downloads the current CSVs and points this at the newer copy.
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

let syncedDirectory: string | null = null;

/** STATS_DIR when set, otherwise the checkout's frontend/public/stats. */
export function bundledStatsDirectory(): string {
  if (process.env.STATS_DIR) return resolve(process.env.STATS_DIR);
  const candidates = [
    fileURLToPath(new URL('../../../frontend/public/stats/', import.meta.url)),
    fileURLToPath(new URL('../../../../frontend/public/stats/', import.meta.url)),
    resolve(process.cwd(), 'frontend/public/stats'),
    resolve(process.cwd(), '../frontend/public/stats'),
  ];
  const found = candidates.find((path) => existsSync(path));
  if (!found) throw new Error('CSV statistics directory is unavailable; configure STATS_DIR');
  return resolve(found);
}

/** The synced copy when there is one, otherwise the bundled directory. */
export function statsDirectory(): string {
  if (syncedDirectory && existsSync(syncedDirectory)) return syncedDirectory;
  return bundledStatsDirectory();
}

export function setSyncedStatsDirectory(path: string | null): void {
  syncedDirectory = path;
}

export type StatsManifest = { updatedAt?: string | null; sports?: Record<string, string>; [key: string]: unknown };

/** last_updated.json of a stats directory; empty when missing or unreadable. */
export function readStatsManifest(directory: string = statsDirectory()): StatsManifest {
  try {
    return JSON.parse(readFileSync(resolve(directory, 'last_updated.json'), 'utf8')) as StatsManifest;
  } catch {
    return {};
  }
}
