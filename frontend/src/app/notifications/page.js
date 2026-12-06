'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { fmt } from '@/lib/constants';
import { PublicLayout } from '@/components/portal/PublicLayout';
import { Breadcrumbs } from '@/components/portal/Breadcrumbs';
import { CategoryBadge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { CardGridSkeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/components/ui/ToastProvider';
import { ArrowRightIcon, BellIcon, FileTextIcon } from '@/components/ui/Icons';

export default function NotificationsPage() {
  const [data, setData] = useState({ announcements: [], recentOrders: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const { toast } = useToast();

  const load = useCallback(async () => {
    setError('');
    try {
      const r = await fetch('/api/public/announcements');
      if (!r.ok) throw new Error('Unable to load public notifications.');
      setData(await r.json());
    } catch (e) {
      setError(e.message || 'Failed to fetch notifications.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const es = new EventSource('/api/stream');
    es.onmessage = (ev) => {
      try {
        const d = JSON.parse(ev.data);
        toast({
          type: 'success',
          title: 'Live Gazette Update',
          message: `${d.number} · ${d.title}`,
        });
      } catch {}
      load();
    };
    return () => es.close();
  }, [load, toast]);

  return (
    <PublicLayout>
      <section className="public-hero" style={{ padding: '1.85rem 1.25rem' }}>
        <div className="public-hero-inner">
          <Breadcrumbs items={[{ label: 'Latest Notifications' }]} />
          <h1 style={{ margin: 0 }}>Latest Notifications &amp; Public Announcements</h1>
          <p className="mut" style={{ maxWidth: 660, margin: '0.45rem 0 0', fontSize: '0.95rem' }}>
            Real-time public notices, platform announcements, and recently released multilingual circulars.
          </p>
        </div>
      </section>

      <main className="public-container">
        {loading ? (
          <CardGridSkeleton count={4} />
        ) : error ? (
          <ErrorState title="Could not load notifications" message={error} onRetry={load} />
        ) : (
          <div className="split-wide" style={{ alignItems: 'start' }}>
            <div>
              <h2 style={{ fontSize: '1.15rem', marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: 8 }}>
                <BellIcon size={17} style={{ color: 'var(--saffron)' }} />
                Public Announcements ({data.announcements.length})
              </h2>

              {!data.announcements.length ? (
                <EmptyState
                  icon={<BellIcon size={22} />}
                  title="No active announcements"
                  description="Administrative notices and urgent public advisories posted by portal administrators will appear here."
                />
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                  {data.announcements.map((a) => (
                    <article key={a.id} className="card" style={{ borderLeft: '4px solid var(--saffron)' }}>
                      <div className="row" style={{ justifyContent: 'space-between', marginBottom: '0.35rem' }}>
                        <div className="row" style={{ gap: '0.45rem' }}>
                          <span className={`badge ${a.level === 'urgent' ? 'danger' : a.level === 'warning' ? 'warning' : 'info'}`}>
                            {a.level || 'Notice'}
                          </span>
                          {a.pinned && <span className="badge neutral">Pinned</span>}
                        </div>
                        <span className="mut num" style={{ fontSize: '0.78rem' }}>{fmt(a.publishedAt)}</span>
                      </div>
                      <h3 style={{ margin: '0.2rem 0 0.4rem', color: 'var(--navy)', fontSize: '1.04rem' }}>{a.title}</h3>
                      <p style={{ margin: 0, color: 'var(--ink-secondary)', lineHeight: 1.65 }}>{a.body}</p>
                      {a.linkUrl && (
                        <div style={{ marginTop: '0.65rem' }}>
                          <Link href={a.linkUrl} className="btn sm">
                            View Related Page <ArrowRightIcon size={13} />
                          </Link>
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h2 style={{ fontSize: '1.15rem', marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: 8 }}>
                <FileTextIcon size={17} style={{ color: 'var(--grn)' }} />
                Recently Published Orders ({data.recentOrders.length})
              </h2>

              {!data.recentOrders.length ? (
                <EmptyState
                  icon={<FileTextIcon size={22} />}
                  title="No recent orders yet"
                  description="Newly published circulars will appear here live."
                />
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  {data.recentOrders.map((o) => {
                    const title = o.versions?.en?.title || Object.values(o.versions || {})[0]?.title || o.number;
                    return (
                      <Link key={o.id} href={`/orders/${o.id}`} className="card card-hover" style={{ display: 'block' }}>
                        <div className="row" style={{ justifyContent: 'space-between', marginBottom: '0.3rem' }}>
                          <CategoryBadge category={o.category} />
                          <span className="mut num" style={{ fontSize: '0.76rem' }}>{fmt(o.publishedAt)}</span>
                        </div>
                        <div className="serif" style={{ fontWeight: 700, color: 'var(--navy)', marginBottom: '0.2rem' }}>
                          {title}
                        </div>
                        <div className="mut" style={{ fontSize: '0.78rem' }}>
                          {o.number} · {o.department}
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </PublicLayout>
  );
}
