/**
 * <TeamLogo> / <AutoTeamLogo> / <LeagueLogo>
 *
 * TeamLogo renders a known logo URL and falls back to a colored initials badge
 * when there is no URL or the image fails to load. AutoTeamLogo looks the team
 * up by name/abbreviation/id in the league's directory first.
 */
import { useEffect, useState } from 'react';
import {
  cdnLogoUrl,
  findTeam,
  logoFor,
  toLeague,
  useTeamDirectory,
} from '../utils/teamLogos';

function initials(name: string, abbr?: string | null): string {
  if (abbr) return abbr.slice(0, 4).toUpperCase();
  const words = name.replace(/[^A-Za-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
  return words.slice(0, 3).map((w) => w[0]).join('').toUpperCase();
}

export interface TeamLogoProps {
  src?: string | null;
  name: string;
  abbr?: string | null;
  color?: string | null;
  size?: number;
}

export function TeamLogo({ src, name, abbr, color, size = 28 }: TeamLogoProps) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={`${name} logo`}
        title={name}
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="team-logo"
        style={{ width: size, height: size }}
      />
    );
  }

  const label = initials(name, abbr);
  return (
    <span
      role="img"
      aria-label={name}
      title={name}
      className="team-badge"
      style={{
        width: size, height: size,
        borderColor: color || undefined,
        fontSize: Math.max(8, Math.round(size * (label.length > 2 ? 0.34 : 0.42))),
      }}
    >
      {label}
    </span>
  );
}

export interface AutoTeamLogoProps {
  sport: string | null | undefined;
  name: string;
  abbr?: string | null;
  /** ESPN team id — required for college logos when there's no directory match. */
  id?: string | number | null;
  /** Use this URL when the caller already has one (e.g. from the scoreboard). */
  src?: string | null;
  color?: string | null;
  size?: number;
}

export function AutoTeamLogo({ sport, name, abbr, id, src, color, size }: AutoTeamLogoProps) {
  const league = toLeague(sport);
  // College logos are keyed by ESPN id, so with an id we can skip the (large) directory.
  const idIsEnough = !!id && (league === 'CFB' || league === 'CBB');
  const dir = useTeamDirectory(src || idIsEnough ? null : sport);
  let url = src || '';
  let teamColor = color || '';
  if (!url && league) {
    const team = (id && dir.find((t) => t.id === String(id))) || findTeam(dir, name, abbr);
    url = logoFor(team) || cdnLogoUrl(league, { abbr: team?.abbreviation || abbr, id: team?.id || id });
    teamColor = teamColor || team?.color || '';
  }
  return <TeamLogo src={url} name={name} abbr={abbr} color={teamColor} size={size} />;
}

export default TeamLogo;
