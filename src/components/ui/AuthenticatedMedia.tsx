import { useEffect, useState } from 'react';
import { ExternalLink, FileText, Loader2, Maximize2, X } from 'lucide-react';
import { useApp } from '../../context/AppContext.js';

/**
 * Displays uploaded journal photos or leave evidence safely.
 * Supports both legacy inline data URLs and authenticated `/api/uploads/:id` files
 * by fetching with Bearer auth and managing revocable object URLs.
 */
export function AuthenticatedMedia({
  url,
  fileName,
  alt = 'Lampiran bukti',
  className = 'w-full max-h-56 object-cover rounded-xl border border-slate-200',
}: {
  url?: string;
  fileName?: string;
  alt?: string;
  className?: string;
}) {
  const { getAuthToken } = useApp();
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(null);
  const [mimeType, setMimeType] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  useEffect(() => {
    if (!url) {
      setResolvedUrl(null);
      return;
    }

    if (url.startsWith('data:')) {
      const mimeMatch = /^data:([^;]+);/.exec(url);
      setMimeType(mimeMatch?.[1] ?? 'image/jpeg');
      setResolvedUrl(url);
      setFailed(false);
      return;
    }

    if (!url.startsWith('/api/uploads/')) {
      setResolvedUrl(url);
      setMimeType(fileName?.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg');
      setFailed(false);
      return;
    }

    let objectUrl: string | null = null;
    let cancelled = false;

    const load = async () => {
      setLoading(true);
      setFailed(false);
      try {
        const token = getAuthToken();
        const res = await fetch(url, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (!res.ok) throw new Error('Failed to load attachment');
        const blob = await res.blob();
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setMimeType(blob.type || 'application/octet-stream');
        setResolvedUrl(objectUrl);
      } catch {
        if (!cancelled) setFailed(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [url, fileName, getAuthToken]);

  if (!url) return null;

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 flex items-center justify-center gap-2 text-xs text-slate-500">
        <Loader2 className="w-4 h-4 animate-spin text-brand-600" />
        <span>Memuat lampiran...</span>
      </div>
    );
  }

  if (failed || !resolvedUrl) {
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-500 flex items-center gap-2">
        <FileText className="w-4 h-4 text-slate-400 shrink-0" />
        <span className="truncate">{fileName ?? 'Lampiran tidak dapat ditampilkan'}</span>
      </div>
    );
  }

  const isPdf = mimeType === 'application/pdf' || fileName?.toLowerCase().endsWith('.pdf');

  if (isPdf) {
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
            <FileText className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-slate-800 truncate">
              {fileName ?? 'Dokumen Lampiran.pdf'}
            </p>
            <p className="text-[11px] text-slate-500">Dokumen PDF tersimpan</p>
          </div>
        </div>
        <a
          href={resolvedUrl}
          download={fileName ?? 'lampiran.pdf'}
          className="min-h-[38px] px-3 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-xs font-semibold text-brand-700 inline-flex items-center gap-1.5 shrink-0"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          <span>Unduh PDF</span>
        </a>
      </div>
    );
  }

  return (
    <>
      <div className="relative group">
        <img
          src={resolvedUrl}
          alt={alt}
          referrerPolicy="no-referrer"
          className={className}
        />
        <button
          type="button"
          onClick={() => setLightboxOpen(true)}
          aria-label="Perbesar gambar lampiran"
          className="absolute top-2.5 right-2.5 min-w-[36px] min-h-[36px] rounded-lg bg-slate-900/70 hover:bg-slate-900 text-white flex items-center justify-center transition-colors"
        >
          <Maximize2 className="w-4 h-4" />
        </button>
      </div>

      {lightboxOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Pratinjau lampiran"
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setLightboxOpen(false)}
        >
          <button
            type="button"
            onClick={() => setLightboxOpen(false)}
            aria-label="Tutup pratinjau"
            className="absolute top-4 right-4 min-w-[44px] min-h-[44px] rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={resolvedUrl}
            alt={alt}
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[85vh] rounded-2xl object-contain shadow-2xl"
          />
        </div>
      )}
    </>
  );
}
