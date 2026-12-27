/**
 * Keeps the server's CSV statistics current without a redeploy.
 *
 * The "Update Sports Stats" workflow commits fresh CSVs to the repository, but
 * the server reads the files that were on disk when it was deployed. This
 * downloads the committed CSVs, validates each sport with the same parser the
 * predictions use, and switches every reader to the new copy at once.
 *
 * - A sport that fails to download or validate keeps its current files.
 * - A sport whose current files are newer (an on-demand update_stats, a newer
 *   deploy, or a lagging CDN) is never moved backwards.
 * - Files are compared even when the timestamp is unchanged, so a download
 *   that caught the CDN mid-update is corrected by the next run.
 */
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { loadCatalog, parseCsv, type PredictionSport } from '../utils/predictionCore.js';
import { clearStatsCache } from '../utils/statsLoader.js';
import { readStatsManifest, setSyncedStatsDirectory, statsDirectory, type StatsManifest } from '../utils/statsDirectory.js';
import { clearPredictionCache } from './predictions.js';

export const DEFAULT_STATS_SOURCE =
  'https://raw.githubusercontent.com/ceddto100/Kelly-s-Criterion-calculator/main/frontend/public/stats/';
export const STATS_SYNC_INTERVAL_MS = 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 15_000;
/** A full league. Fewer rows means a broken file, not a real snapshot. */
const LEAGUE_SIZE: Record<PredictionSport, number> = { NBA: 30, NFL: 32, NHL: 32, MLB: 30 };

export type ReadText = (file: string) => Promise<string>;
export interface StatsSyncResult {
  ok: boolean;
  /** Sports whose files changed in this run. */
  updated: PredictionSport[];
  errors: string[];
  /** Snapshot time per sport now being served. */
  sports: Record<string, string>;
}

/** Where to download from (STATS_SOURCE_URL), or null when set to "off". */
export function statsSource(): string | null {
  const configured = process.env.STATS_SOURCE_URL?.trim();
  if (configured?.toLowerCase() === 'off') return null;
  return (configured || DEFAULT_STATS_SOURCE).replace(/\/*$/, '/');
}

async function download(base: string, file: string): Promise<string> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      const response = await fetch(base + file, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await response.text();
    } catch (error) {
      if (attempt >= 2) throw new Error(`${file}: ${message(error)}`);
    }
  }
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));
const time = (iso: string | undefined) => (iso ? Date.parse(iso) : NaN);

/** Download one sport; every file must arrive and the result must be a full league. */
async function fetchSport(sport: PredictionSport, manifestText: string, read: ReadText): Promise<Map<string, string>> {
  const files = new Map<string, string>();
  const failures: string[] = [];
  const catalog = await loadCatalog(sport, async (file) => {
    if (file === 'last_updated.json') return manifestText;
    try {
      const text = await read(file);
      files.set(file, text);
      return text;
    } catch (error) {
      failures.push(message(error)); // loadCatalog tolerates missing optional files; a sync must not
      throw error;
    }
  });
  if (failures.length) throw new Error(failures[0]);
  // Checked per file: teams missing from one CSV would otherwise be hidden by the others.
  const perTeam = sport === 'MLB' ? ['mlb/mlb_team_offense.csv'] : catalog.files;
  for (const file of perTeam) {
    const teams = parseCsv(files.get(file) ?? '').length;
    if (teams < LEAGUE_SIZE[sport]) throw new Error(`${file}: only ${teams} of ${LEAGUE_SIZE[sport]} teams`);
  }
  return files;
}

async function differs(directory: string, files: Map<string, string>): Promise<boolean> {
  for (const [file, text] of files) {
    const current = await readFile(resolve(directory, file), 'utf8').catch(() => null);
    if (current !== text) return true;
  }
  return false;
}

let previousDirectory: string | null = null;
let activeDirectory: string | null = null;

async function runSync(read: ReadText): Promise<StatsSyncResult> {
  const base = statsDirectory();
  const current = readStatsManifest(base);
  const sports: Record<string, string> = { ...current.sports };
  const errors: string[] = [];
  const updated: PredictionSport[] = [];
  const changedFiles = new Map<string, string>();

  let manifestText: string;
  let remote: StatsManifest;
  try {
    manifestText = await read('last_updated.json');
    remote = JSON.parse(manifestText) as StatsManifest;
  } catch (error) {
    return { ok: false, updated, errors: [`manifest: ${message(error)}`], sports };
  }

  await Promise.all((Object.keys(LEAGUE_SIZE) as PredictionSport[]).map(async (sport) => {
    const remoteAt = remote.sports?.[sport];
    if (!remoteAt || Number.isNaN(time(remoteAt))) {
      errors.push(`${sport}: no timestamp in the source manifest`);
      return;
    }
    if (time(sports[sport]) > time(remoteAt)) return;
    try {
      const files = await fetchSport(sport, manifestText, read);
      if (sports[sport] === remoteAt && !(await differs(base, files))) return;
      for (const [file, text] of files) changedFiles.set(file, text);
      sports[sport] = remoteAt;
      updated.push(sport);
    } catch (error) {
      errors.push(`${sport}: ${message(error)}`);
    }
  }));

  if (updated.length) {
    const next = await mkdtemp(join(tmpdir(), 'betgistics-stats-'));
    try {
      await cp(base, next, { recursive: true });
      for (const [file, text] of changedFiles) {
        await mkdir(dirname(resolve(next, file)), { recursive: true });
        await writeFile(resolve(next, file), text);
      }
      const updatedAt = Object.values(sports).sort((a, b) => time(b) - time(a))[0];
      await writeFile(resolve(next, 'last_updated.json'), JSON.stringify({ ...current, sports, updatedAt }, null, 2) + '\n');
    } catch (error) {
      await rm(next, { recursive: true, force: true }).catch(() => {});
      throw error;
    }
    setSyncedStatsDirectory(next);
    clearStatsCache();
    clearPredictionCache();
    // Keep the copy just replaced for reads still in flight; drop the one before.
    if (previousDirectory) await rm(previousDirectory, { recursive: true, force: true }).catch(() => {});
    previousDirectory = activeDirectory;
    activeDirectory = next;
  }
  return { ok: errors.length === 0, updated, errors, sports };
}

let inFlight: Promise<StatsSyncResult> | null = null;
let last: { at: string; ok: boolean; errors: string[] } | null = null;

/** Bring the server's CSVs up to date. Never throws; concurrent calls share one run. */
export function syncStats(read?: ReadText): Promise<StatsSyncResult> {
  if (inFlight) return inFlight;
  const source = statsSource();
  if (!read && !source) {
    return Promise.resolve({ ok: true, updated: [], errors: [], sports: { ...readStatsManifest().sports } });
  }
  inFlight = runSync(read ?? ((file) => download(source!, file)))
    .catch((error): StatsSyncResult => ({ ok: false, updated: [], errors: [message(error)], sports: {} }))
    .then((result) => {
      last = { at: new Date().toISOString(), ok: result.ok, errors: result.errors };
      if (result.updated.length) console.log(`[StatsSync] Updated ${result.updated.join(', ')}`);
      if (!result.ok) console.error(`[StatsSync] Kept existing stats: ${result.errors.join('; ')}`);
      return result;
    })
    .finally(() => { inFlight = null; });
  return inFlight;
}

/** Snapshot times being served and how the last sync went, for /health. */
export function statsStatus() {
  let sports: Record<string, string> = {};
  try {
    const served = readStatsManifest().sports ?? {};
    // Only the sports this server reads; the manifest also dates the browser-only CFB files.
    sports = Object.fromEntries(Object.entries(served).filter(([sport]) => sport in LEAGUE_SIZE));
  } catch { /* no stats directory */ }
  return { sports, sync: statsSource() ? last ?? 'pending' : 'off' };
}

/** Sync now and then hourly for as long as the server runs. */
export function startStatsSync(): void {
  if (!statsSource()) {
    console.log('[StatsSync] Off (STATS_SOURCE_URL=off)');
    return;
  }
  void syncStats();
  setInterval(() => void syncStats(), STATS_SYNC_INTERVAL_MS).unref();
}
