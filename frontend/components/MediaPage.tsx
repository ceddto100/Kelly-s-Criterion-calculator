/**
 * MediaPage
 * =========
 * A media hub reached from "More". Two sections:
 *   1. Betgistics Library — curated media hosted with the app
 *      (config/mediaLibrary.ts), available to everyone.
 *   2. Your Uploads — audio/video the user adds from this device, stored
 *      locally in the browser (utils/mediaStore.ts, IndexedDB). Files play
 *      inline and persist across reloads; they live on this device only.
 *
 * Audio plays in the SwipeableAudioOrbs player; video uses standard inline
 * players.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MEDIA_LIBRARY, type LibraryItem } from '../config/mediaLibrary';
import { SwipeableAudioOrbs } from './SwipeableAudioOrbs';
import { Icon, Loading, StateMessage } from './ui';
import {
  addMedia,
  deleteMedia,
  getMediaBlob,
  isMediaSupported,
  listMedia,
  formatBytes,
  type MediaMeta,
} from '../utils/mediaStore';

/* Inline video player for an uploaded file (resolves its Blob to an object URL). */
function UploadedVideo({
  item,
  onDelete,
  canDelete,
}: {
  item: MediaMeta;
  onDelete: (id: string) => void;
  canDelete: boolean;
}) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let created: string | null = null;
    getMediaBlob(item.id).then((blob) => {
      if (!active || !blob) return;
      created = URL.createObjectURL(blob);
      setUrl(created);
    });
    return () => {
      active = false;
      if (created) URL.revokeObjectURL(created);
    };
  }, [item.id]);

  return (
    <figure className="video">
      {url ? <video src={url} controls preload="metadata" /> : <Loading label="Loading video…" rows={1} />}
      <figcaption>
        <strong>{item.name}</strong>
        <small>{formatBytes(item.size)}, added {new Date(item.addedAt).toLocaleDateString()}</small>
        {canDelete && <button type="button" className="link-btn link-danger" aria-label={`Delete ${item.name}`} onClick={() => onDelete(item.id)}><Icon name="trash" size={16} /> Remove</button>}
      </figcaption>
    </figure>
  );
}

function LibraryVideo({ item }: { item: LibraryItem }) {
  return (
    <figure className="video">
      {item.kind === 'youtube' ? (
        <iframe
          src={`https://www.youtube.com/embed/${item.src}`}
          title={item.title}
          loading="lazy"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
        />
      ) : (
        <video src={item.src} controls preload="metadata" />
      )}
      <figcaption><strong>{item.title}</strong>{item.description && <small>{item.description}</small>}</figcaption>
    </figure>
  );
}

export function MediaPage({ isAdmin = false }: { isAdmin?: boolean }) {
  const supported = isMediaSupported();
  const [uploads, setUploads] = useState<MediaMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [audioUrls, setAudioUrls] = useState<Record<string, string>>({});
  const inputRef = useRef<HTMLInputElement | null>(null);

  const refresh = useCallback(async () => {
    if (!supported) {
      setLoading(false);
      return;
    }
    try {
      setUploads(await listMedia());
    } catch {
      setError('Could not read your saved media on this device.');
    } finally {
      setLoading(false);
    }
  }, [supported]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Split library and uploads by kind.
  const libraryAudio = useMemo(() => MEDIA_LIBRARY.filter((i) => i.kind === 'audio'), []);
  const libraryVideo = useMemo(() => MEDIA_LIBRARY.filter((i) => i.kind !== 'audio'), []);
  const audioUploads = useMemo(() => uploads.filter((u) => u.kind === 'audio'), [uploads]);
  const videoUploads = useMemo(() => uploads.filter((u) => u.kind === 'video'), [uploads]);

  // Resolve object URLs for uploaded audio so it can feed the orb carousel.
  const audioUploadKey = audioUploads.map((a) => a.id).join(',');
  useEffect(() => {
    let cancelled = false;
    const created: string[] = [];
    (async () => {
      const map: Record<string, string> = {};
      for (const a of audioUploads) {
        const blob = await getMediaBlob(a.id);
        if (blob) {
          const url = URL.createObjectURL(blob);
          map[a.id] = url;
          created.push(url);
        }
      }
      if (cancelled) {
        created.forEach((u) => URL.revokeObjectURL(u));
      } else {
        setAudioUrls(map);
      }
    })();
    return () => {
      cancelled = true;
      created.forEach((u) => URL.revokeObjectURL(u));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioUploadKey]);

  const handleFiles = useCallback(
    async (files: FileList | null) => {
      if (!files || files.length === 0) return;
      setError(null);
      setBusy(true);
      let added = 0;
      let rejected = 0;
      for (const file of Array.from(files)) {
        try {
          await addMedia(file);
          added += 1;
        } catch {
          rejected += 1;
        }
      }
      await refresh();
      setBusy(false);
      if (rejected > 0) {
        setError(
          added > 0
            ? `Added ${added} file${added === 1 ? '' : 's'}; skipped ${rejected} unsupported file${rejected === 1 ? '' : 's'} (audio/video only).`
            : 'Only audio and video files are supported.',
        );
      }
    },
    [refresh],
  );

  const onDelete = useCallback(async (id: string) => {
    await deleteMedia(id);
    setUploads((prev) => prev.filter((m) => m.id !== id));
  }, []);

  // Orbs for the carousels.
  const libraryAudioOrbs = useMemo(
    () => libraryAudio.map((a) => ({ audioSrc: a.src, label: a.title })),
    [libraryAudio],
  );
  const readyAudioUploads = useMemo(
    () => audioUploads.filter((a) => audioUrls[a.id]),
    [audioUploads, audioUrls],
  );
  const uploadAudioOrbs = useMemo(
    () => readyAudioUploads.map((a) => ({ audioSrc: audioUrls[a.id], label: a.name })),
    [readyAudioUploads, audioUrls],
  );

  const hasUploads = uploads.length > 0;
  // Uploads (and their delete controls) are an admin-only capability.
  const showUploadsSection = isAdmin || hasUploads;

  return (
    <div className="stack">
      {libraryAudioOrbs.length > 0 && (
        <section className="panel" aria-label="Audio guides">
          <h2>Audio guides</h2>
          <SwipeableAudioOrbs orbs={libraryAudioOrbs} />
        </section>
      )}

      {libraryVideo.length > 0 && (
        <section className="panel" aria-label="Videos">
          <h2>Videos</h2>
          <div className="videos">{libraryVideo.map((item) => <LibraryVideo key={item.id} item={item} />)}</div>
        </section>
      )}

      {/* Uploads: admin, or anyone who already has local files */}
      {showUploadsSection && (
        <section className="panel" aria-label="Your uploads">
          <div className="section-head"><h2>Your uploads</h2>{hasUploads && <span className="count">{uploads.length} {uploads.length === 1 ? 'file' : 'files'}</span>}</div>

          {isAdmin && (supported ? (
            <div
              className={`dropzone ${dragOver ? 'is-drag' : ''}`}
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => { e.preventDefault(); setDragOver(false); handleFiles(e.dataTransfer.files); }}
            >
              <p>Drop audio or video files here</p>
              <button type="button" className="btn" disabled={busy} onClick={() => inputRef.current?.click()}><Icon name="upload" /> {busy ? 'Uploading…' : 'Choose files'}</button>
              <input ref={inputRef} type="file" accept="audio/*,video/*" multiple hidden onChange={(e) => { handleFiles(e.target.files); e.target.value = ''; }} />
            </div>
          ) : (
            <p className="alert" role="alert">This browser can't store uploads. The Betgistics library above still plays.</p>
          ))}
          {error && <p className="alert" role="alert">{error}</p>}

          {loading ? <Loading label="Loading your media…" rows={2} />
            : !hasUploads ? <StateMessage title="No uploads yet"><p>Add an audio or video file to play it here.</p></StateMessage>
            : <>
              {uploadAudioOrbs.length > 0 && <SwipeableAudioOrbs orbs={uploadAudioOrbs} onDelete={isAdmin ? (i) => onDelete(readyAudioUploads[i].id) : undefined} />}
              {videoUploads.length > 0 && <div className="videos">{videoUploads.map((item) => <UploadedVideo key={item.id} item={item} onDelete={onDelete} canDelete={isAdmin} />)}</div>}
            </>}
          <p className="field-hint">Files stay in this browser on this device. They're never sent to a server.</p>
        </section>
      )}
    </div>
  );
}

export default MediaPage;
