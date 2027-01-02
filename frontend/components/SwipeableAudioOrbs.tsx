import React, { useState, useEffect } from 'react';
import { AudioOrb } from './AudioOrb';
import { Icon } from './ui';

interface OrbData {
  audioSrc: string;
  label: string;
}

interface SwipeableAudioOrbsProps {
  orbs: OrbData[];
  /**
   * Optional. When provided, a small "Remove this clip" control renders under
   * the current orb (used by the Media page for user uploads). Existing
   * read-only usages omit it and are unaffected.
   */
  onDelete?: (index: number) => void;
}

export const SwipeableAudioOrbs: React.FC<SwipeableAudioOrbsProps> = ({ orbs, onDelete }) => {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [touchStart, setTouchStart] = useState<number | null>(null);
  const [touchEnd, setTouchEnd] = useState<number | null>(null);

  // Keep the index in range when the orb list shrinks (e.g. after a delete).
  useEffect(() => {
    if (currentIndex > orbs.length - 1) {
      setCurrentIndex(Math.max(0, orbs.length - 1));
    }
  }, [orbs.length, currentIndex]);

  // Minimum swipe distance (in px) to trigger a page change
  const minSwipeDistance = 50;

  const onTouchStart = (e: React.TouchEvent) => {
    setTouchEnd(null);
    setTouchStart(e.targetTouches[0].clientX);
  };

  const onTouchMove = (e: React.TouchEvent) => {
    setTouchEnd(e.targetTouches[0].clientX);
  };

  const onTouchEnd = () => {
    if (!touchStart || !touchEnd) return;

    const distance = touchStart - touchEnd;
    const isLeftSwipe = distance > minSwipeDistance;
    const isRightSwipe = distance < -minSwipeDistance;

    if (isLeftSwipe && currentIndex < orbs.length - 1) {
      setCurrentIndex(currentIndex + 1);
    }

    if (isRightSwipe && currentIndex > 0) {
      setCurrentIndex(currentIndex - 1);
    }
  };

  const goToNext = () => {
    if (currentIndex < orbs.length - 1) {
      setCurrentIndex(currentIndex + 1);
    }
  };

  const goToPrevious = () => {
    if (currentIndex > 0) {
      setCurrentIndex(currentIndex - 1);
    }
  };

  if (orbs.length === 0) return null;

  const safeIndex = Math.min(currentIndex, orbs.length - 1);

  return (
    <div className="clips">
      <div onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd}>
        <AudioOrb key={orbs[safeIndex].audioSrc} audioSrc={orbs[safeIndex].audioSrc} label={orbs[safeIndex].label} />
      </div>

      {(orbs.length > 1 || onDelete) && (
        <div className="clips-nav">
          {orbs.length > 1 && <>
            <button type="button" className="icon-btn" onClick={goToPrevious} disabled={safeIndex === 0} aria-label="Previous clip"><Icon name="prev" /></button>
            <span>{safeIndex + 1} of {orbs.length}</span>
            <button type="button" className="icon-btn" onClick={goToNext} disabled={safeIndex === orbs.length - 1} aria-label="Next clip"><Icon name="next" /></button>
          </>}
          {onDelete && <button type="button" className="link-btn link-danger" onClick={() => onDelete(safeIndex)} aria-label={`Remove ${orbs[safeIndex].label}`}><Icon name="trash" size={16} /> Remove this clip</button>}
        </div>
      )}

      {orbs.length > 1 && (
        <ol className="playlist">
          {orbs.map((orb, index) => (
            <li key={orb.audioSrc}><button type="button" aria-current={index === safeIndex ? 'true' : undefined} onClick={() => setCurrentIndex(index)}><b className="num">{index + 1}</b>{orb.label}</button></li>
          ))}
        </ol>
      )}
    </div>
  );
};
