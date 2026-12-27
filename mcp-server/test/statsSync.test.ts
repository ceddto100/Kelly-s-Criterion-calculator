import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { bundledStatsDirectory, setSyncedStatsDirectory, statsDirectory } from '../src/utils/statsDirectory.js';
import { clearStatsCache, getNBATeamStats } from '../src/utils/statsLoader.js';
import { clearPredictionCache, getCatalog } from '../src/tools/predictions.js';
import { statsStatus, syncStats } from '../src/tools/statsSync.js';

const { serverLag } = createRequire(import.meta.url)('../../scripts/checkStatsFreshness.js');
const OLD = '2026-12-22T18:44:41.000Z', NEW = '2026-12-27T04:12:08.000Z';
const stamp = (at: string) => JSON.stringify({ updatedAt: at, sports: { NBA: at, NFL: at, NHL: at, MLB: at } });
const setBoston = (csv: string, ppg: string) => csv.replace(/("Boston Celtics","BOS",)[\d.]+/, `$1${ppg}`);

const saved = process.env.STATS_DIR;
const real = resolve(bundledStatsDirectory());
let local: string, remote: string;
const read = (file: string) => readFile(resolve(remote, file), 'utf8');

beforeEach(async () => {
  [local, remote] = await Promise.all(['local', 'remote'].map((n) => mkdtemp(join(tmpdir(), `sync-${n}-`))));
  await Promise.all([local, remote].map((d) => cp(real, d, { recursive: true })));
  const ppg = await readFile(resolve(real, 'nba/ppg.csv'), 'utf8');
  await writeFile(resolve(local, 'nba/ppg.csv'), setBoston(ppg, '101.1'));
  await writeFile(resolve(remote, 'nba/ppg.csv'), setBoston(ppg, '122.2'));
  await writeFile(resolve(local, 'last_updated.json'), stamp(OLD));
  await writeFile(resolve(remote, 'last_updated.json'), stamp(NEW));
  process.env.STATS_DIR = local;
  setSyncedStatsDirectory(null); clearStatsCache(); clearPredictionCache();
});
afterEach(async () => {
  if (saved === undefined) delete process.env.STATS_DIR; else process.env.STATS_DIR = saved;
  const copy = statsDirectory();
  setSyncedStatsDirectory(null); clearStatsCache(); clearPredictionCache();
  if (copy.includes('betgistics-stats-')) await rm(copy, { recursive: true, force: true });
  await Promise.all([local, remote].map((d) => rm(d, { recursive: true, force: true })));
});
const served = async () => {
  const catalog = await getCatalog('NBA');
  return {
    picks: getNBATeamStats('Boston Celtics')!.ppg,
    catalog: catalog.teams.find((t) => t.abbreviation === 'BOS')!.stats.ppg,
    updatedAt: catalog.updatedAt,
  };
};

describe('stats sync', () => {
  it('moves the daily picks and the catalog to the committed stats together', async () => {
    expect(await served()).toEqual({ picks: 101.1, catalog: 101.1, updatedAt: OLD });
    const result = await syncStats(read);
    expect(result.ok).toBe(true); expect(result.updated).toContain('NBA');
    expect(await served()).toEqual({ picks: 122.2, catalog: 122.2, updatedAt: NEW });
    expect(statsStatus().sports.NBA).toBe(NEW);
    // The deployed files are left alone.
    expect(await readFile(resolve(local, 'last_updated.json'), 'utf8')).toBe(stamp(OLD));
  });
  it('does nothing when the stats are already current', async () => {
    await syncStats(read);
    const directory = statsDirectory();
    expect((await syncStats(read)).updated).toEqual([]);
    expect(statsDirectory()).toBe(directory);
  });
  it('corrects a file that changed under an unchanged timestamp', async () => {
    await syncStats(read);
    const ppg = await read('nba/ppg.csv');
    await writeFile(resolve(remote, 'nba/ppg.csv'), setBoston(ppg, '123.3'));
    expect((await syncStats(read)).updated).toEqual(['NBA']);
    expect((await served()).picks).toBe(123.3);
  });
  it('keeps a sport whose files are incomplete or missing, and still updates the others', async () => {
    const ppg = await read('nba/ppg.csv');
    await writeFile(resolve(remote, 'nba/ppg.csv'), ppg.replace(/"Boston Celtics","BOS",[\d.]+/, '"Boston Celtics","BOS",abc'));
    await rm(resolve(remote, 'mlb/mlb_bullpen.csv'));
    const result = await syncStats(read);
    expect(result.ok).toBe(false);
    expect(result.errors.join()).toMatch(/NBA: .*invalid number/); expect(result.errors.join()).toMatch(/MLB: /);
    expect(result.sports).toMatchObject({ NBA: OLD, MLB: OLD, NFL: NEW, NHL: NEW });
    expect(await served()).toEqual({ picks: 101.1, catalog: 101.1, updatedAt: OLD });
  });
  it('rejects a sport when one file is cut short', async () => {
    await writeFile(resolve(remote, 'nba/pace.csv'), (await read('nba/pace.csv')).split('\n').slice(0, 11).join('\n'));
    const result = await syncStats(read);
    expect(result.errors.join()).toMatch(/NBA: nba\/pace.csv: only 10 of 30 teams/);
    expect((await served()).picks).toBe(101.1);
  });
  it('never replaces newer stats with older ones', async () => {
    await writeFile(resolve(local, 'last_updated.json'), stamp('2026-12-28T00:00:00.000Z'));
    expect((await syncStats(read)).updated).toEqual([]);
    expect((await served()).picks).toBe(101.1);
  });
  it('keeps serving the existing files when the source is down', async () => {
    const result = await syncStats(async () => { throw new Error('offline'); });
    expect(result.ok).toBe(false); expect(result.errors[0]).toMatch(/offline/);
    expect((await served()).picks).toBe(101.1);
  });
});

describe('live server freshness check', () => {
  const now = Date.parse('2026-12-27T09:00:00Z');
  it('fails the snapshot the server was really serving on Dec 27', () => {
    expect(serverLag(OLD, NEW, now).ok).toBe(false);
  });
  it('passes a current server and one waiting for its next sync', () => {
    expect(serverLag(NEW, NEW, now).ok).toBe(true);
    expect(serverLag('2026-12-26T17:18:00Z', NEW, now).ok).toBe(true);
    expect(serverLag(OLD, '2026-12-27T08:30:00Z', now).ok).toBe(true);
  });
  it('fails a server that reports no snapshot', () => expect(serverLag(null, NEW, now).ok).toBe(false));
});
