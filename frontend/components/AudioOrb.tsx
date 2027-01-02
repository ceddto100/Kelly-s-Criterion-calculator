import React, { useEffect, useRef, useState } from 'react';
import { Icon } from './ui';

interface AudioOrbProps {
  audioSrc: string;
  label: string;
}

const time = (s: number) => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '0:00');

/** One audio clip: play/pause and a lane you can scrub. */
export const AudioOrb: React.FC<AudioOrbProps> = ({ audioSrc, label }) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const [at, setAt] = useState(0);
  const [length, setLength] = useState(NaN);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const audio = new Audio(audioSrc);
    audio.preload = 'metadata';
    audioRef.current = audio;
    setFailed(false); setAt(0); setLength(NaN); setIsPlaying(false);

    const onEnded = () => { setIsPlaying(false); setAt(0); };
    const onTime = () => setAt(audio.currentTime);
    const onMeta = () => setLength(audio.duration);
    const onError = () => { setFailed(true); setIsPlaying(false); };
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('timeupdate', onTime);
    audio.addEventListener('loadedmetadata', onMeta);
    audio.addEventListener('error', onError);

    return () => {
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('timeupdate', onTime);
      audio.removeEventListener('loadedmetadata', onMeta);
      audio.removeEventListener('error', onError);
      audio.pause();
    };
  }, [audioSrc]);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      audio.play().then(() => setIsPlaying(true)).catch(() => setFailed(true));
    }
  };

  const seek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = Number(e.target.value);
    setAt(v);
    if (audioRef.current) audioRef.current.currentTime = v;
  };

  return (
    <div className={`clip ${isPlaying ? 'is-playing' : ''}`}>
      <button type="button" className="clip-play" onClick={togglePlay} aria-label={`${isPlaying ? 'Pause' : 'Play'} ${label}`}>
        <Icon name={isPlaying ? 'pause' : 'play'} size={30} />
      </button>
      <div className="clip-body">
        <strong>{label}</strong>
        {failed ? <p className="field-error" role="alert">This clip didn't load.</p> : (
          <div className="clip-time">
            <input type="range" className="range" min={0} max={Number.isFinite(length) ? length : 1} step="0.1" value={at} onChange={seek} disabled={!Number.isFinite(length)}
              aria-label={`Position in ${label}`} aria-valuetext={time(at)} style={{ ['--at' as any]: `${Number.isFinite(length) && length > 0 ? (at / length) * 100 : 0}%` }} />
            <span className="num">{time(at)} / {time(length)}</span>
          </div>
        )}
      </div>
    </div>
  );
};
