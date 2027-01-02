import React, { useState, useEffect } from 'react';
import { useHiddenSports } from '../utils/sportVisibility';
import { AutoTeamLogo } from './TeamLogo';
import { Field, Icon, Loading, Segmented, StateMessage } from './ui';

const STATS_SPORTS: { key: 'NBA' | 'NFL' | 'NHL'; label: string; defaultCategory: string }[] = [
  { key: 'NBA', label: 'NBA', defaultCategory: 'ppg' },
  { key: 'NFL', label: 'NFL', defaultCategory: 'ppg' },
  { key: 'NHL', label: 'NHL', defaultCategory: 'xgf60' },
];

interface StatsData {
  [key: string]: string | number;
}

interface StatsPageProps {}

type SortDirection = 'asc' | 'desc' | null;

export const StatsPage: React.FC<StatsPageProps> = () => {
  const [sport, setSport] = useState<'NBA' | 'NFL' | 'NHL'>('NBA');
  const [statCategory, setStatCategory] = useState<string>('ppg');
  const hiddenSports = useHiddenSports();
  const visibleSports = STATS_SPORTS.filter((sp) => !hiddenSports.includes(sp.key));

  // If the admin hides the selected sport, jump to the first one still shown.
  useEffect(() => {
    if (visibleSports.length && !visibleSports.some((sp) => sp.key === sport)) {
      setSport(visibleSports[0].key);
      setStatCategory(visibleSports[0].defaultCategory);
    }
  }, [hiddenSports]); // eslint-disable-line react-hooks/exhaustive-deps
  const [statsData, setStatsData] = useState<StatsData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortColumn, setSortColumn] = useState<string | null>(null);
  const [sortDirection, setSortDirection] = useState<SortDirection>(null);

  const nbaCategories = [
    { id: 'ppg', label: 'Points Per Game', file: '/stats/nba/ppg.csv', higherIsBetter: true },
    { id: 'allowed', label: 'Points Allowed', file: '/stats/nba/allowed.csv', higherIsBetter: false },
    { id: 'fieldgoal', label: 'Field Goal %', file: '/stats/nba/fieldgoal.csv', higherIsBetter: true },
    { id: 'rebound', label: 'Rebound Margin', file: '/stats/nba/rebound_margin.csv', higherIsBetter: true },
    { id: 'turnover', label: 'Turnover Margin', file: '/stats/nba/turnover_margin.csv', higherIsBetter: true },
    { id: 'pace', label: 'Pace (Poss/Game)', file: '/stats/nba/pace.csv', higherIsBetter: true },
    { id: 'three_pct', label: '3-Point %', file: '/stats/nba/three_pct.csv', higherIsBetter: true },
    { id: 'three_rate', label: '3-Point Rate', file: '/stats/nba/three_rate.csv', higherIsBetter: true },
    { id: 'off_rtg', label: 'Offensive Rating', file: '/stats/nba/off_rtg.csv', higherIsBetter: true },
    { id: 'def_rtg', label: 'Defensive Rating', file: '/stats/nba/def_rtg.csv', higherIsBetter: false },
    { id: 'net_rtg', label: 'Net Rating', file: '/stats/nba/net_rtg.csv', higherIsBetter: true },
  ];

  const nflCategories = [
    { id: 'ppg', label: 'Points Per Game', file: '/stats/nfl/nfl_ppg.csv', higherIsBetter: true },
    { id: 'allowed', label: 'Points Allowed', file: '/stats/nfl/nfl_allowed.csv', higherIsBetter: false },
    { id: 'off_yards', label: 'Offensive Yards', file: '/stats/nfl/nfl_off_yards.csv', higherIsBetter: true },
    { id: 'def_yards', label: 'Defensive Yards', file: '/stats/nfl/nfl_def_yards.csv', higherIsBetter: false },
    { id: 'turnover', label: 'Turnover Differential', file: '/stats/nfl/nfl_turnover_diff.csv', higherIsBetter: true },
  ];

  const nhlCategories = [
    { id: 'xgf60', label: 'xGF/60 (Expected Goals For)', file: '/stats/nhl/nhl_xgf60.csv', higherIsBetter: true },
    { id: 'xga60', label: 'xGA/60 (Expected Goals Against)', file: '/stats/nhl/nhl_xga60.csv', higherIsBetter: false },
    { id: 'gsax60', label: 'GSAx/60 (Goals Saved Above Expected)', file: '/stats/nhl/nhl_gsax60.csv', higherIsBetter: true },
    { id: 'hdcf60', label: 'HDCF/60 (High Danger Chances For)', file: '/stats/nhl/nhl_hdcf60.csv', higherIsBetter: true },
    { id: 'pp', label: 'Power Play %', file: '/stats/nhl/nhl_pp.csv', higherIsBetter: true },
    { id: 'pk', label: 'Penalty Kill %', file: '/stats/nhl/nhl_pk.csv', higherIsBetter: true },
    { id: 'times_shorthanded', label: 'Times Shorthanded/Game', file: '/stats/nhl/nhl_times_shorthanded.csv', higherIsBetter: false },
  ];

  const categories = sport === 'NBA' ? nbaCategories : sport === 'NFL' ? nflCategories : nhlCategories;
  const currentCategory = categories.find((c) => c.id === statCategory);

  useEffect(() => {
    loadStats();
  }, [sport, statCategory]);

  const loadStats = async () => {
    setLoading(true);
    setError(null);

    try {
      const category = categories.find((c) => c.id === statCategory);
      if (!category) {
        throw new Error('Category not found');
      }

      const response = await fetch(category.file);
      if (!response.ok) {
        throw new Error('Failed to load stats');
      }

      const csvText = await response.text();
      const parsed = parseCSV(csvText);
      setStatsData(parsed);
      setSortColumn(null);
      setSortDirection(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load stats');
      setStatsData([]);
    } finally {
      setLoading(false);
    }
  };

  // The stat feeds quote their text columns.
  const unquote = (cell: string) => cell.trim().replace(/^"(.*)"$/, '$1');

  const parseCSV = (csvText: string): StatsData[] => {
    const lines = csvText.trim().split('\n');
    if (lines.length === 0) return [];

    const headers = lines[0].split(',').map(unquote);
    const data: StatsData[] = [];

    for (let i = 1; i < lines.length; i++) {
      const values = lines[i].split(',').map(unquote);
      if (values.length === headers.length) {
        const row: StatsData = {};
        headers.forEach((header, index) => {
          const value = values[index];
          row[header] = isNaN(Number(value)) ? value : Number(value);
        });
        data.push(row);
      }
    }

    return data;
  };

  const getTableHeaders = () => {
    if (statsData.length === 0) return [];
    return Object.keys(statsData[0]);
  };

  const getStatColumn = () => {
    const headers = getTableHeaders();
    // The stat value is always the last column in the CSV
    return headers[headers.length - 1] || headers[0];
  };

  const getSortedAndFilteredData = () => {
    let filteredData = [...statsData];

    // Apply search filter
    if (searchQuery) {
      filteredData = filteredData.filter((row) => {
        return Object.values(row).some((value) =>
          String(value).toLowerCase().includes(searchQuery.toLowerCase())
        );
      });
    }

    // Apply sorting
    if (sortColumn && sortDirection) {
      filteredData.sort((a, b) => {
        const aVal = a[sortColumn];
        const bVal = b[sortColumn];

        if (typeof aVal === 'number' && typeof bVal === 'number') {
          return sortDirection === 'asc' ? aVal - bVal : bVal - aVal;
        }

        const aStr = String(aVal).toLowerCase();
        const bStr = String(bVal).toLowerCase();
        if (sortDirection === 'asc') {
          return aStr.localeCompare(bStr);
        } else {
          return bStr.localeCompare(aStr);
        }
      });
    }

    return filteredData;
  };

  const handleSort = (column: string) => {
    if (sortColumn === column) {
      if (sortDirection === 'asc') {
        setSortDirection('desc');
      } else if (sortDirection === 'desc') {
        setSortColumn(null);
        setSortDirection(null);
      }
    } else {
      setSortColumn(column);
      setSortDirection('asc');
    }
  };

  const getTopPerformers = () => {
    if (statsData.length === 0) return [];
    const statColumn = getStatColumn();
    const higherIsBetter = currentCategory?.higherIsBetter ?? true;

    const sorted = [...statsData].sort((a, b) => {
      const aVal = Number(a[statColumn]) || 0;
      const bVal = Number(b[statColumn]) || 0;
      return higherIsBetter ? bVal - aVal : aVal - bVal;
    });

    return sorted.slice(0, 3);
  };

  /** 0 (worst in the league) to 1 (best), respecting stats where low is good. */
  const statRange = (() => {
    const values = statsData.map((row) => Number(row[getStatColumn()]) || 0);
    return { min: Math.min(...values), max: Math.max(...values) };
  })();
  const strength = (value: number): number | null => {
    const range = statRange.max - statRange.min;
    if (!Number.isFinite(range) || range === 0) return null;
    const normalized = (value - statRange.min) / range;
    return currentCategory?.higherIsBetter ?? true ? normalized : 1 - normalized;
  };

  const fmt = (value: string | number) => (typeof value === 'number' ? value.toLocaleString(undefined, { maximumFractionDigits: 2 }) : value);

  const displayData = getSortedAndFilteredData();
  const topPerformers = getTopPerformers();

  const headers = getTableHeaders();
  const statColumn = getStatColumn();
  const columnName = (h: string) => (h === statColumn && currentCategory ? currentCategory.label.replace(/ \(.*\)$/, '') : h.replace(/_/g, ' '));
  const clearSearch = <button type="button" className="btn btn-quiet" onClick={() => setSearchQuery('')}>Clear search</button>;

  return (
    <div className="stack">
      <section className="panel" aria-label="Choose a stat">
        <div className="stats-controls">
          <Segmented label="Sport" value={sport} options={visibleSports.map((sp) => ({ value: sp.key, label: <><Icon name={sp.key} size={18} />{sp.label}</> }))}
            onChange={(key) => { setSport(key); setStatCategory(STATS_SPORTS.find((sp) => sp.key === key)!.defaultCategory); }} />
          <Field label="Stat" htmlFor="stat-category">
            <select id="stat-category" className="input" value={statCategory} onChange={(e) => setStatCategory(e.target.value)}>
              {categories.map((cat) => <option key={cat.id} value={cat.id}>{cat.label}</option>)}
            </select>
          </Field>
          <Field label="Find a team" htmlFor="stat-search">
            <input id="stat-search" type="search" className="input" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder="Team name" />
          </Field>
        </div>

        {loading && <Loading label="Loading stats…" rows={8} />}
        {!loading && error && (
          <StateMessage kind="error" title="Stats didn't load" action={<button type="button" className="btn" onClick={loadStats}><Icon name="refresh" /> Try again</button>}><p>{error}</p></StateMessage>
        )}
        {!loading && !error && statsData.length === 0 && <StateMessage title="No numbers for this stat yet"><p>Try another stat from the list.</p></StateMessage>}

        {!loading && !error && topPerformers.length > 0 && (
          <ol className="podium" aria-label={`Top three, ${currentCategory?.label}`}>
            {topPerformers.map((team, index) => (
              <li key={index}>
                <AutoTeamLogo sport={sport} name={String(team[headers[0]])} abbr={team.abbreviation ? String(team.abbreviation) : undefined} size={44} />
                <span>{String(team[headers[0]])}</span>
                <div><b className="num">{fmt(team[statColumn])}</b><i className="num" aria-hidden="true">{index + 1}</i></div>
              </li>
            ))}
          </ol>
        )}
      </section>

      {!loading && !error && statsData.length > 0 && (
        <section className="panel" aria-label="Rankings">
          <div className="section-head">
            <h2>{currentCategory?.label}</h2>
            <span className="count">{displayData.length} of {statsData.length} teams</span>
          </div>
          {displayData.length === 0 ? <StateMessage title={`No team matches "${searchQuery}"`} action={clearSearch} /> : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">#</th>
                    {headers.map((header) => (
                      <th key={header} scope="col" aria-sort={sortColumn === header ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'} className={header === statColumn ? 'is-stat' : ''}>
                        <button type="button" onClick={() => handleSort(header)}>{columnName(header)}<Icon name="chevron" size={14} className={sortColumn === header ? (sortDirection === 'asc' ? 'is-asc' : 'is-desc') : 'is-off'} /></button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {displayData.map((row, rowIndex) => (
                    <tr key={rowIndex}>
                      <td className="num">{rowIndex + 1}</td>
                      {headers.map((header, colIndex) => {
                        const value = row[header];
                        const s = header === statColumn && typeof value === 'number' ? strength(value) : null;
                        if (colIndex === 0) {
                          return <th key={header} scope="row"><span className="with-logo"><AutoTeamLogo sport={sport} name={String(value)} abbr={row.abbreviation ? String(row.abbreviation) : undefined} size={26} />{value}</span></th>;
                        }
                        return (
                          <td key={header} className={`num ${header === statColumn ? 'is-stat' : ''}`}>
                            <span className="stat-value">{fmt(value)}</span>
                            {s !== null && <span className={`stat-bar ${s >= 0.7 ? 'is-good' : s >= 0.4 ? '' : 'is-poor'}`} aria-hidden="true"><i style={{ width: `${Math.max(4, s * 100)}%` }} /></span>}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="field-hint">A longer bar is better for that stat, even where a low number is good. Tap a column heading to sort.</p>
        </section>
      )}
    </div>
  );
};
