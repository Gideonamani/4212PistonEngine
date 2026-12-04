import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, Share2, X } from 'lucide-react';
import { IconButton } from './ui';

type ShareDialogProps = {
  /** What is being shared, for the heading: "Share this view", "Share this lesson". */
  heading: string;
  /** One sentence on what the person who opens the link will see. */
  description: string;
  /** The title a phone's share sheet gives the link. */
  title: string;
  url: string;
  onClose: () => void;
};

/**
 * The link to share, in a small modal sheet: the address itself (selectable, for anyone who would rather copy it by hand), a Copy button,
 * and, where the device has one, its own share sheet. It takes focus when it opens and closes on Escape or a tap outside; `onClose` is
 * where the caller puts focus back. It is drawn where it is rendered, not in a portal, so it still shows over a viewer in browser fullscreen.
 */
export const ShareDialog: React.FC<ShareDialogProps> = ({ heading, description, title, url, onClose }) => {
  const copyRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  useEffect(() => {
    copyRef.current?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.stopPropagation(); onCloseRef.current(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setStatus('copied');
    } catch {
      // No clipboard permission (an embedded page, an old browser): select the address so a long-press or Ctrl+C copies it.
      inputRef.current?.select();
      setStatus(document.execCommand?.('copy') ? 'copied' : 'failed');
    }
  };

  const share = async () => {
    try {
      await navigator.share({ title, url });
    } catch (error) {
      // Closing the share sheet is not a failure; anything else leaves the address here to copy.
      if (!(error instanceof DOMException && error.name === 'AbortError')) setStatus('failed');
    }
  };

  return <div className="fixed inset-0 z-[120] flex items-end justify-center bg-black/65 p-3 backdrop-blur-sm sm:items-center" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section role="dialog" aria-modal="true" aria-labelledby="share-dialog-title" aria-describedby="share-dialog-description" className="w-full max-w-md rounded-2xl border border-teal-500/30 bg-panel p-4 text-slate-200 shadow-2xl sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <h2 id="share-dialog-title" className="pt-2 text-base font-bold text-white">{heading}</h2>
        <button type="button" onClick={onClose} aria-label="Close" className="-mr-1.5 -mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-slate-300 outline-none hover:bg-slate-800 hover:text-white focus-visible:ring-2 focus-visible:ring-teal-300"><X className="h-4 w-4" aria-hidden="true" /></button>
      </div>
      <p id="share-dialog-description" className="mt-1 text-xs leading-relaxed text-slate-300">{description}</p>
      <label className="mt-3 block">
        <span className="sr-only">Link</span>
        <input ref={inputRef} readOnly value={url} onFocus={(event) => event.currentTarget.select()} data-testid="share-link" className="min-h-11 w-full rounded-xl border border-slate-700 bg-inset px-3 font-mono text-[12px] text-slate-200 outline-none focus-visible:border-teal-400" />
      </label>
      <div className="mt-3 flex flex-wrap gap-2">
        <button ref={copyRef} type="button" onClick={copy} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-teal-400 px-4 text-xs font-bold text-slate-950 outline-none hover:bg-teal-300 focus-visible:ring-2 focus-visible:ring-teal-200 focus-visible:ring-offset-2 focus-visible:ring-offset-panel">
          {status === 'copied' ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}{status === 'copied' ? 'Copied' : 'Copy link'}
        </button>
        {canShare && <button type="button" onClick={share} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-600 px-4 text-xs font-semibold text-slate-100 outline-none hover:border-teal-400 focus-visible:ring-2 focus-visible:ring-teal-300">
          <Share2 className="h-4 w-4" aria-hidden="true" />Share…
        </button>}
      </div>
      <p role="status" className="mt-2 min-h-4 text-[11.5px] text-slate-400">{status === 'copied' ? 'Link copied.' : status === 'failed' ? 'Could not copy automatically. Select the link above and copy it.' : ''}</p>
    </section>
  </div>;
};

/**
 * A round Share button that opens the ShareDialog. `link` is called when it is pressed, so the link describes the screen at that moment;
 * focus returns to the button when the dialog closes.
 */
export const ShareButton: React.FC<Omit<ShareDialogProps, 'url' | 'onClose'> & { label: string; link: () => string; size?: 'sm' | 'md' }> = ({ label, link, size = 'sm', ...dialog }) => {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [url, setUrl] = useState('');
  return <>
    <IconButton ref={buttonRef} size={size} label={label} aria-haspopup="dialog" onClick={() => setUrl(link())}><Share2 className="h-4 w-4" /></IconButton>
    {url && <ShareDialog {...dialog} url={url} onClose={() => { setUrl(''); buttonRef.current?.focus(); }} />}
  </>;
};
