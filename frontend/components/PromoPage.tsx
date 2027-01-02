import React, { useEffect, useMemo, useState } from 'react';
import {
  MANAGED_SPORTS,
  saveHiddenSports,
  useHiddenSports,
  loadHiddenSports,
  type ManagedSport,
} from '../utils/sportVisibility';
import { Field, Icon, Loading, StateMessage } from './ui';

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || '';

type MediaType = 'link' | 'youtube' | 'vimeo' | 'iframe' | 'pdf' | 'ebook';

interface Promo {
  _id: string;
  title: string;
  description: string;
  mediaType: MediaType;
  embedUrl: string;
  ctaUrl: string;
  imageUrl?: string;
  createdAt: string;
  updatedAt: string;
}

interface PromoPageProps {
  user: { name?: string; email?: string; avatar?: string } | null;
}

interface PromoDraft {
  title: string;
  description: string;
  mediaType: MediaType;
  embedUrl: string;
  ctaUrl: string;
  imageUrl: string;
}

const ADMIN_EMAIL = 'cartercedrick35@gmail.com';
const normalizeEmail = (value?: string) => value?.trim().toLowerCase() ?? '';

const INITIAL_DRAFT: PromoDraft = {
  title: '',
  description: '',
  mediaType: 'link',
  embedUrl: '',
  ctaUrl: '',
  imageUrl: '',
};

export const PromoPage: React.FC<PromoPageProps> = ({ user }) => {
  const isAdmin = normalizeEmail(user?.email) === ADMIN_EMAIL;

  const hiddenSports = useHiddenSports();
  const [savingSport, setSavingSport] = useState<ManagedSport | null>(null);
  const [sportsMessage, setSportsMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const handleToggleSport = async (sport: ManagedSport) => {
    const next = hiddenSports.includes(sport)
      ? hiddenSports.filter((s) => s !== sport)
      : [...hiddenSports, sport];
    setSavingSport(sport);
    setSportsMessage(null);
    try {
      await saveHiddenSports(next);
      setSportsMessage({
        ok: true,
        text: `${sport} is now ${next.includes(sport) ? 'hidden from' : 'shown in'} the app.`,
      });
    } catch (err) {
      setSportsMessage({ ok: false, text: err instanceof Error ? err.message : 'Unable to update sports.' });
      void loadHiddenSports(true);
    } finally {
      setSavingSport(null);
    }
  };

  const [resetStatus, setResetStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [resetMessage, setResetMessage] = useState<string | null>(null);

  const [promos, setPromos] = useState<Promo[]>([]);
  const [loadingPromos, setLoadingPromos] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [promoError, setPromoError] = useState<string | null>(null);

  const [showAddForm, setShowAddForm] = useState(false);
  const [submittingPromo, setSubmittingPromo] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [newPromo, setNewPromo] = useState<PromoDraft>(INITIAL_DRAFT);

  // Promotions are sportsbook offers (link type). Video / PDF / e-book embeds
  // belong to the Media Library, so they are not rendered here.
  const offers = useMemo(() => promos.filter((p) => p.mediaType === 'link'), [promos]);
  const legacyMediaCount = promos.length - offers.length;

  const loadPromos = async () => {
    setLoadingPromos(true);
    setPromoError(null);
    setLoadFailed(false);

    try {
      const response = await fetch(`${BACKEND_URL}/api/promos`);
      if (!response.ok) {
        throw new Error('Unable to load promos');
      }

      const data = await response.json();
      setPromos(Array.isArray(data.promos) ? data.promos : []);
    } catch {
      setLoadFailed(true);
    } finally {
      setLoadingPromos(false);
    }
  };

  useEffect(() => {
    loadPromos();
  }, []);

  const handleAddPromo = async () => {
    if (!newPromo.title.trim()) {
      setFormError('Add a headline for the offer.');
      return;
    }

    if (!newPromo.ctaUrl.trim()) {
      setFormError('Add the link to the offer.');
      return;
    }

    setFormError(null);
    setSubmittingPromo(true);

    try {
      const response = await fetch(`${BACKEND_URL}/api/promos`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ ...newPromo, mediaType: 'link', embedUrl: '' }),
      });

      if (!response.ok) {
        throw new Error('Unable to save promo');
      }

      setNewPromo(INITIAL_DRAFT);
      setShowAddForm(false);
      await loadPromos();
    } catch {
      setFormError("Couldn't save the offer. Try again.");
    } finally {
      setSubmittingPromo(false);
    }
  };

  const handleDeletePromo = async (id: string) => {
    if (!confirm('Are you sure you want to delete this item?')) {
      return;
    }

    try {
      const response = await fetch(`${BACKEND_URL}/api/promos/${id}`, {
        method: 'DELETE',
        credentials: 'include',
      });

      if (!response.ok) {
        throw new Error('Delete failed');
      }

      setPromos((prev) => prev.filter((p) => p._id !== id));
    } catch {
      setPromoError("Couldn't delete that offer. Try again.");
    }
  };

  const handleResetFreeCalculations = async () => {
    setResetStatus('loading');
    setResetMessage(null);

    try {
      const response = await fetch(`${BACKEND_URL}/api/admin/reset-free-calculations`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json'
        }
      });

      if (!response.ok) {
        throw new Error('Reset failed');
      }

      const data = await response.json();
      setResetStatus('success');
      setResetMessage(`Reset free calculations for ${data.modified} users.`);
    } catch {
      setResetStatus('error');
      setResetMessage('Unable to reset free calculations.');
    }
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  };

  return (
    <div className="stack">
      {isAdmin && (
        <section className="panel" aria-label="Admin">
          <div className="section-head"><h2>Admin</h2><button type="button" className={showAddForm ? 'btn btn-quiet' : 'btn'} aria-expanded={showAddForm} onClick={() => setShowAddForm(!showAddForm)}>{showAddForm ? 'Cancel' : <><Icon name="plus" /> Add promotion</>}</button></div>

          {showAddForm && (
            <div className="admin-form">
              <Field label="Offer headline" htmlFor="promo-title"><input id="promo-title" type="text" className="input" placeholder="Bet $5, get $200 in bonus bets" value={newPromo.title} onChange={(e) => setNewPromo({ ...newPromo, title: e.target.value })} /></Field>
              <Field label="Details and key terms" htmlFor="promo-desc" hint="Eligible states, minimum deposit, wagering requirements, expiry."><textarea id="promo-desc" className="input" rows={3} value={newPromo.description} onChange={(e) => setNewPromo({ ...newPromo, description: e.target.value })} /></Field>
              <div className="field-row">
                <Field label="Offer link" htmlFor="promo-url"><input id="promo-url" type="url" className="input" placeholder="https://" value={newPromo.ctaUrl} onChange={(e) => setNewPromo({ ...newPromo, ctaUrl: e.target.value })} /></Field>
                <Field label="Banner image link (optional)" htmlFor="promo-img"><input id="promo-img" type="url" className="input" placeholder="https://" value={newPromo.imageUrl} onChange={(e) => setNewPromo({ ...newPromo, imageUrl: e.target.value })} /></Field>
              </div>
              {formError && <p className="alert" role="alert">{formError}</p>}
              <button type="button" className="btn" onClick={handleAddPromo} disabled={submittingPromo}>{submittingPromo ? 'Saving…' : 'Save promotion'}</button>
            </div>
          )}

          <div className="admin-cols">
            <div>
              <h3>Sports in the app</h3>
              <p className="muted">Hide a sport when its season is over. It disappears from the Matchup Lab, Today's Games, the estimator and Team Stats for everyone. Hiding CFB also hides Walters.</p>
              <ul className="switches">
                {MANAGED_SPORTS.map((sp) => {
                  const shown = !hiddenSports.includes(sp.key);
                  return (
                    <li key={sp.key}>
                      <span><Icon name={sp.key} /> {sp.label}</span>
                      <small>{savingSport === sp.key ? 'Saving…' : shown ? 'Shown' : 'Hidden'}</small>
                      <button type="button" className="switch" role="switch" aria-checked={shown} aria-label={`Show ${sp.label}`} disabled={savingSport !== null} onClick={() => handleToggleSport(sp.key)}><i /></button>
                    </li>
                  );
                })}
              </ul>
              {sportsMessage && <p className={`alert ${sportsMessage.ok ? 'alert-ok' : ''}`} role="status">{sportsMessage.text}</p>}
            </div>
            <div>
              <h3>Free probability checks</h3>
              <p className="muted">Clears this month's free calculations for every free-tier user.</p>
              <button type="button" className="btn btn-quiet" onClick={handleResetFreeCalculations} disabled={resetStatus === 'loading'}>{resetStatus === 'loading' ? 'Resetting…' : 'Reset for everyone'}</button>
              {resetMessage && <p className={`alert ${resetStatus === 'success' ? 'alert-ok' : ''}`} role="status">{resetMessage}</p>}
            </div>
          </div>
          {legacyMediaCount > 0 && (
            <p className="note">{legacyMediaCount} older media embed{legacyMediaCount === 1 ? ' is' : 's are'} stored here but hidden. Videos, PDFs and e-books belong in Media. Delete or re-add them as offers.</p>
          )}
        </section>
      )}

      <section className="panel" aria-label="Sportsbook offers">
        <h2>Current offers</h2>
        <p className="muted">Betgistics doesn't take bets. You claim each offer with the sportsbook, on its own terms.</p>
        {promoError && <p className="alert" role="alert">{promoError}</p>}
        {loadingPromos ? <Loading label="Loading promotions…" rows={3} />
          : loadFailed ? <StateMessage kind="error" title="Offers didn't load" action={<button type="button" className="btn" onClick={loadPromos}><Icon name="refresh" /> Try again</button>} />
          : offers.length === 0 ? <StateMessage title="No offers right now"><p>{isAdmin ? 'Use Add promotion to list one with its link and key terms.' : 'New sportsbook offers get listed here as they open.'}</p></StateMessage>
          : (
            <ul className="offers">
              {offers.map((promo) => (
                <li key={promo._id}>
                  {promo.imageUrl && <img src={promo.imageUrl} alt="" loading="lazy" />}
                  <div>
                    <h3>{promo.title}</h3>
                    {promo.description && <p>{promo.description}</p>}
                    <small>Added {formatDate(promo.createdAt)}. 21+. Terms apply and states vary; check the sportsbook's site.</small>
                  </div>
                  <div className="offers-actions">
                    {(promo.ctaUrl || promo.embedUrl) && <a className="btn" href={promo.ctaUrl || promo.embedUrl} target="_blank" rel="noopener noreferrer sponsored">View offer <Icon name="link" size={18} /></a>}
                    {isAdmin && <button type="button" className="icon-btn" onClick={() => handleDeletePromo(promo._id)} aria-label={`Delete ${promo.title}`}><Icon name="trash" /></button>}
                  </div>
                </li>
              ))}
            </ul>
          )}
      </section>
    </div>
  );
};
