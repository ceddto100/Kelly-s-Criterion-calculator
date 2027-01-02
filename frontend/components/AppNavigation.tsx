/**
 * AppNavigation
 * =============
 *  - Desktop (>=1080px): <TopNav/>, one row of destinations in the sticky bar.
 *  - Phone / tablet: <MobileNav/>, a bottom bar with the four everyday pages
 *    and a Menu that opens a full-screen index of every page.
 *
 * Tab keys must match CONSTANTS.TABS in index.tsx.
 */
import { useEffect, useRef, useState } from 'react';
import { useHiddenSports, type ManagedSport } from '../utils/sportVisibility';
import { Icon } from './ui';

export interface NavDestination {
  key: string;
  label: string;
  shortLabel: string;
  /** Headline shown on the page itself. */
  title: string;
  description: string;
  icon: string;
}

export const DESTINATIONS: NavDestination[] = [
  { key: 'predictions', label: 'Matchup Lab', shortLabel: 'Lab', title: 'Bet with a method, not a hunch', description: 'Pick two teams. See the projected score, the win probability and whether the line leaves you an edge.', icon: 'lab' },
  { key: 'daily_games', label: "Today's Games", shortLabel: 'Games', title: "Today's games", description: 'The live slate with lines and model projections. Tap a game to price it.', icon: 'games' },
  { key: 'estimator', label: 'Probability Estimator', shortLabel: 'Estimate', title: 'Price the game', description: 'Team stats and the line in, a cover probability out.', icon: 'estimator' },
  { key: 'walters', label: 'Walters Protocol', shortLabel: 'Walters', title: 'Walters Protocol', description: 'College football power ratings against the line.', icon: 'walters' },
  { key: 'kelly', label: 'Kelly Calculator', shortLabel: 'Kelly', title: 'Size the bet', description: 'Your bankroll, the odds and your edge, turned into a stake.', icon: 'kelly' },
  { key: 'bet_history', label: 'Bet History', shortLabel: 'Bets', title: 'Your bets', description: 'Every logged bet, its live score and how your bankroll is moving.', icon: 'bets' },
  { key: 'stats', label: 'Team Stats', shortLabel: 'Stats', title: 'Team stats', description: 'The NBA, NFL and NHL numbers that feed the models.', icon: 'stats' },
  { key: 'media', label: 'Media', shortLabel: 'Media', title: 'Listen and watch', description: 'Walkthroughs and clips.', icon: 'media' },
  { key: 'promo', label: 'Promos', shortLabel: 'Promos', title: 'Promos', description: 'Sportsbook offers and bonuses.', icon: 'promos' },
  { key: 'account', label: 'Settings', shortLabel: 'Settings', title: 'Settings', description: 'Your profile, your plan and your kit.', icon: 'account' },
];

export function findDestination(key: string): NavDestination | undefined {
  return DESTINATIONS.find((d) => d.key === key);
}

/* Destinations that only make sense while a given sport is shown. */
const SPORT_ONLY_DESTINATIONS: Record<string, ManagedSport> = { walters: 'CFB' };

function useVisibleDestinations(): NavDestination[] {
  const hidden = useHiddenSports();
  return DESTINATIONS.filter((d) => {
    const sport = SPORT_ONLY_DESTINATIONS[d.key];
    return !sport || !hidden.includes(sport);
  });
}

interface NavProps {
  activeTab: string;
  onTabChange: (tab: string) => void;
}

export function TopNav({ activeTab, onTabChange }: NavProps) {
  const items = useVisibleDestinations().filter((d) => d.key !== 'account');
  return (
    <nav className="topnav" aria-label="Main navigation">
      {items.map((d) => (
        <button key={d.key} type="button" title={d.label} aria-current={activeTab === d.key ? 'page' : undefined} onClick={() => onTabChange(d.key)}>
          {d.shortLabel}
        </button>
      ))}
    </nav>
  );
}

const MOBILE_PRIMARY_KEYS = ['predictions', 'daily_games', 'kelly', 'bet_history'];

export function MobileNav({ activeTab, onTabChange }: NavProps) {
  const [open, setOpen] = useState(false);
  const indexRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLButtonElement | null>(null);
  const all = useVisibleDestinations();

  // Close the index whenever navigation happens elsewhere.
  useEffect(() => { setOpen(false); }, [activeTab]);

  useEffect(() => {
    if (!open) return;
    indexRef.current?.querySelector<HTMLButtonElement>('button')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setOpen(false); menuRef.current?.focus(); }
    };
    document.documentElement.classList.add('menu-open');
    window.addEventListener('keydown', onKey);
    return () => {
      document.documentElement.classList.remove('menu-open');
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const select = (key: string) => { setOpen(false); onTabChange(key); };

  return (
    <>
      {open && (
        <div className="index" role="dialog" aria-modal="true" aria-label="All pages" ref={indexRef}>
          <ul>
            {all.map((d) => (
              <li key={d.key}>
                <button type="button" aria-current={activeTab === d.key ? 'page' : undefined} onClick={() => select(d.key)}>
                  <Icon name={d.icon} size={24} /><span>{d.label}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {/* id kept for BetLogger, which hides the bar while its modal is open */}
      <nav className="tabbar" id="bottom-navigation-bar" aria-label="Main navigation">
        {MOBILE_PRIMARY_KEYS.map((key) => findDestination(key)!).map((d) => (
          <button key={d.key} type="button" aria-current={activeTab === d.key && !open ? 'page' : undefined} onClick={() => select(d.key)}>
            <Icon name={d.icon} size={22} /><span>{d.shortLabel}</span>
          </button>
        ))}
        <button ref={menuRef} type="button" className={open || !MOBILE_PRIMARY_KEYS.includes(activeTab) ? 'is-on' : ''} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          <Icon name={open ? 'close' : 'menu'} size={22} /><span>{open ? 'Close' : 'Menu'}</span>
        </button>
      </nav>
    </>
  );
}
