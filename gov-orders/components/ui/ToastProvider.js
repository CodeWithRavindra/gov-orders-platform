'use client';
import { createContext, useCallback, useContext, useState } from 'react';
import { AlertCircleIcon, AlertTriangleIcon, CheckCircleIcon, CloseIcon, InfoIcon } from './Icons';

const ToastContext = createContext({
  toast: () => {},
  dismiss: () => {},
});

export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);

  const dismiss = useCallback((id) => {
    setItems((prev) => prev.filter((x) => x.id !== id));
  }, []);

  const toast = useCallback(
    ({ title, message, type = 'info', duration = 4500 }) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setItems((prev) => [...prev.slice(-4), { id, title, message, type }]);
      if (duration > 0) {
        setTimeout(() => {
          setItems((prev) => prev.filter((x) => x.id !== id));
        }, duration);
      }
      return id;
    },
    []
  );

  const iconFor = (type) => {
    if (type === 'success') return <CheckCircleIcon size={18} style={{ color: 'var(--grn)', marginTop: 1 }} />;
    if (type === 'error') return <AlertCircleIcon size={18} style={{ color: 'var(--red-bright)', marginTop: 1 }} />;
    if (type === 'warning') return <AlertTriangleIcon size={18} style={{ color: 'var(--amber)', marginTop: 1 }} />;
    return <InfoIcon size={18} style={{ color: 'var(--navy)', marginTop: 1 }} />;
  };

  return (
    <ToastContext.Provider value={{ toast, dismiss }}>
      {children}
      <div className="toast-stack" role="region" aria-label="Notifications" aria-live="polite">
        {items.map((item) => (
          <div key={item.id} className={`toast-item ${item.type}`} role="status">
            {iconFor(item.type)}
            <div style={{ flex: 1, minWidth: 0 }}>
              {item.title && <div style={{ fontWeight: 700, fontSize: '0.86rem' }}>{item.title}</div>}
              {item.message && (
                <div className="mut" style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)' }}>
                  {item.message}
                </div>
              )}
            </div>
            <button
              type="button"
              className="btn ghost sm"
              onClick={() => dismiss(item.id)}
              aria-label="Dismiss notification"
              style={{ padding: '0.2rem' }}
            >
              <CloseIcon size={14} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);
