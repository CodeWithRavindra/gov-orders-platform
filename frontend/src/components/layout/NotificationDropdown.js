'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { AlertCircleIcon, BellIcon, CheckCircleIcon, ClockIcon } from '@/components/ui/Icons';

export function NotificationDropdown({ orders = [], liveEvents = [] }) {
  const [open, setOpen] = useState(false);
  const [readIds, setReadIds] = useState([]);
  const wrapRef = useRef(null);

  useEffect(() => {
    const onDoc = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  const notifications = useMemo(() => {
    const list = [];

    for (const ev of liveEvents) {
      list.push({
        id: `live-${ev.id}-${ev.at}`,
        type: 'published',
        title: `Published live: ${ev.title}`,
        meta: `${ev.number} · ${ev.states?.length || 0} state(s)`,
        href: `/dashboard/${ev.id}`,
      });
    }

    for (const o of orders) {
      const vals = Object.values(o.translations || {});
      const failedCount = vals.filter((t) => t.status === 'failed').length;
      const approvedCount = vals.filter((t) => t.status === 'approved').length;

      if (failedCount > 0) {
        list.push({
          id: `fail-${o.id}`,
          type: 'failed',
          title: `${failedCount} failed translation(s) on ${o.number}`,
          meta: o.title,
          href: `/dashboard/${o.id}`,
        });
      } else if (o.status === 'review' && vals.length > 0 && approvedCount === vals.length) {
        list.push({
          id: `ready-${o.id}`,
          type: 'ready',
          title: `Ready to publish: ${o.number}`,
          meta: `${o.title} · all ${vals.length} languages approved`,
          href: `/dashboard/${o.id}`,
        });
      } else if (o.status === 'review') {
        list.push({
          id: `rev-${o.id}`,
          type: 'review',
          title: `Awaiting review: ${o.number}`,
          meta: `${approvedCount}/${vals.length} languages approved`,
          href: `/dashboard/${o.id}`,
        });
      }
    }

    return list.slice(0, 10);
  }, [orders, liveEvents]);

  const unread = notifications.filter((n) => !readIds.includes(n.id)).length;

  const markAllRead = () => {
    setReadIds(notifications.map((n) => n.id));
  };

  return (
    <div className="dropdown-wrap" ref={wrapRef}>
      <button
        type="button"
        className="btn ghost"
        aria-label={`Notifications (${unread} unread)`}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        style={{ position: 'relative', padding: '0.45rem 0.55rem' }}
      >
        <BellIcon size={18} />
        {unread > 0 && (
          <span
            className="num"
            style={{
              position: 'absolute',
              top: 2,
              right: 2,
              minWidth: 17,
              height: 17,
              padding: '0 4px',
              borderRadius: 99,
              background: 'var(--red-bright)',
              color: '#FFFFFF',
              fontSize: '0.68rem',
              fontWeight: 700,
              display: 'grid',
              placeItems: 'center',
              border: '2px solid var(--surface)',
            }}
          >
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="dropdown-panel" role="menu">
          <div
            className="row"
            style={{
              justifyContent: 'space-between',
              padding: '0.75rem 1rem',
              borderBottom: '1px solid var(--line)',
              background: 'var(--surface-muted)',
            }}
          >
            <strong style={{ fontSize: '0.88rem' }}>Workflow Alerts ({notifications.length})</strong>
            {unread > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                style={{
                  border: 'none',
                  background: 'none',
                  color: 'var(--navy)',
                  fontSize: '0.78rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Mark all read
              </button>
            )}
          </div>

          <div style={{ maxHeight: 340, overflowY: 'auto' }}>
            {!notifications.length ? (
              <div style={{ padding: '1.75rem 1rem', textAlign: 'center' }}>
                <p className="mut" style={{ margin: 0 }}>
                  All caught up. No pending alerts.
                </p>
              </div>
            ) : (
              notifications.map((n) => {
                const isRead = readIds.includes(n.id);
                return (
                  <Link
                    key={n.id}
                    href={n.href}
                    onClick={() => {
                      setReadIds((prev) => (prev.includes(n.id) ? prev : [...prev, n.id]));
                      setOpen(false);
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: '0.65rem',
                      padding: '0.75rem 1rem',
                      borderBottom: '1px solid var(--line)',
                      background: isRead ? 'var(--surface)' : 'var(--surface-muted)',
                    }}
                  >
                    {n.type === 'failed' ? (
                      <AlertCircleIcon size={16} style={{ color: 'var(--red)', marginTop: 2 }} />
                    ) : n.type === 'ready' || n.type === 'published' ? (
                      <CheckCircleIcon size={16} style={{ color: 'var(--grn)', marginTop: 2 }} />
                    ) : (
                      <ClockIcon size={16} style={{ color: 'var(--amber)', marginTop: 2 }} />
                    )}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: '0.84rem', fontWeight: isRead ? 500 : 700, color: 'var(--ink)' }}>
                        {n.title}
                      </div>
                      <div className="mut" style={{ fontSize: '0.78rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {n.meta}
                      </div>
                    </div>
                  </Link>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
