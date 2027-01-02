import React, { useState } from 'react';
import { openUpgradeCheckout } from '../utils/stripeCheckout';
import { GoogleMark, Icon, StateMessage } from './ui';

interface User {
  name?: string;
  email?: string;
  avatar?: string;
}

interface AccountSettingsProps {
  user: User | null;
  onLogout: () => void;
  onLogin: () => void;
  theme: string;
  themeOptions: readonly { key: string; label: string; description: string; field: string; bib: string; paper: string }[];
  onThemeChange: (theme: string) => void;
}

export const AccountSettings: React.FC<AccountSettingsProps> = ({
  user,
  onLogout,
  onLogin,
  theme,
  themeOptions,
  onThemeChange,
}) => {
  const [upgradeStatus, setUpgradeStatus] = useState<'idle' | 'loading' | 'error'>('idle');
  const [upgradeError, setUpgradeError] = useState<string | null>(null);

  const handleUpgrade = async () => {
    setUpgradeStatus('loading');
    setUpgradeError(null);

    try {
      await openUpgradeCheckout(user?.email);
    } catch (error) {
      setUpgradeStatus('error');
      setUpgradeError(error instanceof Error ? error.message : 'Checkout failed');
    }
  };

  // Kits work signed out too: the choice is stored on this device.
  const kits = (
    <section className="panel" aria-label="Kit">
      <h2>Kit</h2>
      <p className="muted">Changes the colors everywhere. Saved on this device.</p>
      <div className="kits">
        {themeOptions.map((option) => (
          <button key={option.key} type="button" onClick={() => onThemeChange(option.key)} aria-pressed={theme === option.key}
            style={{ ['--kit-field' as any]: option.field, ['--kit-bib' as any]: option.bib, ['--kit-paper' as any]: option.paper }}>
            <span className="kit-art" aria-hidden="true"><i /><i /><i /><b className="num">{themeOptions.indexOf(option) + 1}</b></span>
            <strong>{option.label}{theme === option.key && <Icon name="check" size={18} />}</strong>
            <small>{option.description}</small>
          </button>
        ))}
      </div>
    </section>
  );

  if (!user) {
    return (
      <div className="stack">
        <section className="panel">
          <StateMessage title="You're signed out" action={<button type="button" className="btn" onClick={onLogin}><GoogleMark /> Sign in with Google</button>}>
            <p>Sign in to save your bankroll, log bets and manage your plan.</p>
          </StateMessage>
        </section>
        {kits}
      </div>
    );
  }

  return (
    <div className="stack">
      <section className="panel profile" aria-label="Profile">
        {user.avatar
          ? <img src={user.avatar} alt="" width="72" height="72" loading="lazy" referrerPolicy="no-referrer" />
          : <span className="profile-blank"><Icon name="account" size={36} /></span>}
        <div><h2>{user.name || 'No name set'}</h2><p className="muted">{user.email || 'No email set'}</p></div>
        <button type="button" className="btn btn-quiet" onClick={onLogout}>Sign out</button>
      </section>

      <section className="panel plan" aria-label="Plan">
        <div>
          <h2>Core Access</h2>
          <p className="muted">Unlimited calculations, billed monthly.</p>
        </div>
        <button type="button" className="btn" onClick={handleUpgrade} disabled={upgradeStatus === 'loading'}>
          {upgradeStatus === 'loading' ? 'Redirecting…' : 'Upgrade to Core Access'}
        </button>
        {upgradeStatus === 'error' && upgradeError && <p className="alert" role="alert">{upgradeError}</p>}
      </section>

      {kits}

      <section className="panel plan" aria-label="Notifications">
        <div><h2>Notifications</h2><p className="muted">Updates about your bets.</p></div>
        <span className="chip chip-pending">Coming soon</span>
      </section>
    </div>
  );
};
