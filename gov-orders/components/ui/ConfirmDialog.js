'use client';
import { useEffect } from 'react';
import { AlertTriangleIcon, CloseIcon } from './Icons';

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'pri',
  busy = false,
  onConfirm,
  onCancel,
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape' && !busy) onCancel?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onCancel]);

  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      onClick={() => !busy && onCancel?.()}
    >
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{ alignItems: 'flex-start', justifyContent: 'space-between' }}>
          <div className="row" style={{ alignItems: 'flex-start', gap: '0.75rem' }}>
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: 10,
                background: variant === 'danger' ? 'var(--red-soft)' : 'var(--navy-tint)',
                color: variant === 'danger' ? 'var(--red)' : 'var(--navy)',
                display: 'grid',
                placeItems: 'center',
                flexShrink: 0,
              }}
            >
              <AlertTriangleIcon size={19} />
            </div>
            <div>
              <h3 id="confirm-dialog-title" style={{ margin: '0 0 0.25rem', fontSize: '1.05rem' }}>
                {title}
              </h3>
              {description && (
                <p className="mut" style={{ margin: 0, lineHeight: 1.5 }}>
                  {description}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            className="btn ghost sm"
            aria-label="Close dialog"
            disabled={busy}
            onClick={onCancel}
            style={{ padding: '0.3rem' }}
          >
            <CloseIcon size={16} />
          </button>
        </div>

        <div className="row" style={{ justifyContent: 'flex-end', marginTop: '1.35rem' }}>
          <button type="button" className="btn" disabled={busy} onClick={onCancel}>
            {cancelLabel}
          </button>
          <button type="button" className={`btn ${variant}`} disabled={busy} onClick={onConfirm}>
            {busy ? 'Processing…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
