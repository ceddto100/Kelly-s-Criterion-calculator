// scripts/checkStatsFreshness.js
// =============================================================================
// Fails (exit 1) if the committed stats manifest shows any NBA/NFL/NHL CSVs
// older than a threshold. Run by .github/workflows/check_stats_freshness.yml on
// a daily schedule so a silently-stalled updater produces a failed run (and the
// repo owner gets GitHub's automatic failure email) instead of going unnoticed.
//
// It also asks the live pick server (MCP_SERVER_URL) which snapshot it is
// serving: fresh CSVs in the repository are no use if the server still reads
// the ones it was deployed with.
//
// Threshold (hours): --hours=<n> arg, or STATS_MAX_AGE_HOURS env, default 48.
// =============================================================================
const fs = require('fs');
const path = require('path');

const MANIFEST = path.join(__dirname, '..', 'frontend', 'public', 'stats', 'last_updated.json');
const CFB_DIR = path.join(__dirname, '..', 'frontend', 'public', 'stats', 'cfb');

const argHours = process.argv.find((a) => a.startsWith('--hours='));
const THRESHOLD_HOURS = Number(
  (argHours && argHours.split('=')[1]) || process.env.STATS_MAX_AGE_HOURS || 48,
);

function ageHours(iso) {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return Infinity;
  return (Date.now() - t) / 36e5;
}

/** Minimal quoted-CSV reader (the generators quote every cell). */
function readCsv(file) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8').replace(/\r/g, '').trim();
  } catch {
    return [];
  }
  const parseLine = (line) => {
    const cells = [];
    let value = '';
    let quoted = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"' && quoted && line[i + 1] === '"') { value += '"'; i += 1; }
      else if (ch === '"') quoted = !quoted;
      else if (ch === ',' && !quoted) { cells.push(value); value = ''; }
      else value += ch;
    }
    cells.push(value);
    return cells;
  };
  const [header, ...lines] = text.split('\n');
  if (!header || !lines.length) return [];
  const names = parseLine(header);
  return lines.map((line) => Object.fromEntries(parseLine(line).map((v, i) => [names[i], v])));
}

/**
 * College football, in season (Aug 20 – Jan 31): the CFB data must keep
 * refreshing, and FBS games kicking off within 48 hours must have lines.
 * No CFB data at all means the CFBD_API_KEY secret was never added — a setup
 * warning, not a stalled updater. Returns false when the check fails.
 */
function checkCollegeFootball(now) {
  const month = now.getUTCMonth(); // 0 = January
  if (!((month === 7 && now.getUTCDate() >= 20) || month >= 8 || month === 0)) {
    console.log('CFB  offseason — not checked');
    return true;
  }
  let meta;
  try {
    meta = JSON.parse(fs.readFileSync(path.join(CFB_DIR, 'last_updated.json'), 'utf8'));
  } catch {
    console.warn('⚠️  CFB  no data generated yet — add the CFBD_API_KEY repository secret.');
    return true;
  }
  let ok = true;
  const age = ageHours(meta.updatedAt);
  console.log(`CFB  ${age.toFixed(1)}h since last refresh (${meta.seasonType} week ${meta.week})`);
  if (age > THRESHOLD_HOURS) {
    console.error(
      `\n❌ College football data is ${age.toFixed(0)}h old. Check the college football step of ` +
        '"Update Sports Stats" and the CFBD_API_KEY secret.',
    );
    ok = false;
  }
  const soon = readCsv(path.join(CFB_DIR, 'cfb_slate.csv')).filter((g) => {
    const kickoff = Date.parse(g.start_date);
    return (
      g.completed !== 'yes' &&
      g.home_classification === 'fbs' &&
      g.away_classification === 'fbs' &&
      kickoff > now.getTime() &&
      kickoff - now.getTime() <= 48 * 3600e3
    );
  });
  const withLines = soon.filter((g) => g.spread_home !== '').length;
  if (soon.length && !withLines) {
    const games = soon.length === 1 ? '1 FBS game kicks' : `${soon.length} FBS games kick`;
    console.error(`\n❌ ${games} off within 48h without a betting line.`);
    ok = false;
  } else if (soon.length) {
    console.log(`CFB  ${withLines}/${soon.length} FBS games inside 48h have lines`);
  }
  return ok;
}

// The server syncs hourly and the updater runs about every 12 hours, so a
// healthy server is never more than one update behind for long.
const SERVER_MAX_LAG_HOURS = 18;
const SERVER_SYNC_GRACE_HOURS = 2;
const SERVER_SPORTS = ['NBA', 'NFL', 'NHL']; // the sports the daily picks bet

/**
 * How one sport's snapshot on the server compares with the committed one.
 * Being behind is fine while the committed snapshot is too new to have synced.
 */
function serverLag(serverAt, repoAt, now = Date.now()) {
  const server = Date.parse(serverAt);
  const repo = Date.parse(repoAt);
  if (Number.isNaN(repo)) return { ok: true, lagHours: 0 };
  if (Number.isNaN(server)) return { ok: false, lagHours: Infinity };
  const lagHours = Math.max(0, (repo - server) / 36e5);
  const settled = (now - repo) / 36e5 > SERVER_SYNC_GRACE_HOURS;
  return { ok: !(settled && lagHours > SERVER_MAX_LAG_HOURS), lagHours };
}

/** Retries, because a sleeping host can take a minute to answer. */
async function fetchJson(url, attempts = 4, waitMs = 20e3) {
  for (let i = 1; ; i += 1) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(60e3) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (e) {
      if (i >= attempts) throw e;
      await new Promise((r) => setTimeout(r, waitMs));
    }
  }
}

/** Returns false when the live server is unreachable or serving old stats. */
async function checkServer(sports) {
  const base = (process.env.MCP_SERVER_URL || '').trim().replace(/\/+$/, '');
  if (!base) {
    console.warn('\n⚠️  MCP_SERVER_URL is not set — the live server was not checked.');
    return true;
  }
  console.log('\nLive server:');
  let ok = true;
  for (const sport of SERVER_SPORTS) {
    let servedAt;
    try {
      servedAt = (await fetchJson(`${base}/api/predictions/catalog?sport=${sport}`)).updatedAt;
    } catch (e) {
      console.error(`❌ ${sport}: could not read the server's stats (${e.message}).`);
      return false; // the other sports would only repeat the same wait
    }
    const { ok: current, lagHours } = serverLag(servedAt, sports[sport]);
    console.log(`${sport.padEnd(4)} serving ${servedAt || 'unknown'} (${lagHours.toFixed(1)}h behind the repository)`);
    if (!current) {
      console.error(`❌ ${sport}: the server is not picking up new stats. Check "stats" in its /health response and its logs.`);
      ok = false;
    }
  }
  return ok;
}

async function main() {
  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
  } catch (e) {
    console.error(`❌ Cannot read stats manifest (${MANIFEST}): ${e.message}`);
    process.exit(1);
  }

  // Per-sport content-change times are informational only: in the offseason a
  // sport's CSVs legitimately don't change for days, so they are NOT a health
  // signal on their own.
  const sports = manifest.sports || {};
  for (const key of ['NBA', 'NFL', 'NHL']) {
    const ts = sports[key];
    const label = ts ? `${ageHours(ts).toFixed(1)}h since last change` : 'never updated';
    console.log(`${key.padEnd(4)} ${label}`);
  }

  // The real health signal: did the "Update Sports Stats" workflow actually RUN
  // recently? writeStatsManifest.js stamps lastCheckedAt every run regardless of
  // whether data changed, so this catches a stalled/disabled updater without
  // false-alarming when stats are simply static (offseason).
  const heartbeat = manifest.lastCheckedAt || manifest.updatedAt;
  const heartbeatAge = heartbeat ? ageHours(heartbeat) : Infinity;
  console.log(
    `\nUpdater last ran: ${heartbeat ? `${heartbeatAge.toFixed(1)}h ago` : 'unknown'} ` +
      `(threshold ${THRESHOLD_HOURS}h)`,
  );

  let failed = false;
  if (heartbeatAge > THRESHOLD_HOURS) {
    console.error(
      `\n❌ The "Update Sports Stats" workflow has not run in over ${THRESHOLD_HOURS}h.`,
    );
    console.error(
      'It may be disabled or failing. Open the Actions tab and re-enable / re-run it.',
    );
    failed = true;
  } else {
    console.log(`\n✅ Updater ran within ${THRESHOLD_HOURS}h.`);
  }

  if (!checkCollegeFootball(new Date())) failed = true;
  if (!(await checkServer(sports))) failed = true;
  if (failed) process.exitCode = 1;
}

if (require.main === module) {
  main().catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
}

module.exports = { serverLag };
