'use client';
import { useEffect, useState } from 'react';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { useToast } from '@/components/ui/ToastProvider';

export function DashboardShell({
  user,
  title,
  subtitle,
  orders = [],
  searchQuery,
  onSearchChange,
  onLivePublish,
  children,
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [liveEvents, setLiveEvents] = useState([]);
  const { toast } = useToast();

  useEffect(() => {
    const es = new EventSource('/api/stream');
    es.onmessage = (ev) => {
      try {
        const d = JSON.parse(ev.data);
        setLiveEvents((prev) => [{ ...d, at: Date.now() }, ...prev].slice(0, 10));
        toast({
          type: 'success',
          title: 'Order Published Live',
          message: `${d.number} — ${d.title}`,
        });
        onLivePublish?.(d);
      } catch {}
    };
    return () => es.close();
  }, [toast, onLivePublish]);

  const signOut = async () => {
    await fetch('/api/auth', { method: 'DELETE' });
    location.href = '/';
  };

  const reviewCount = orders.filter((o) => o.status === 'review').length;

  return (
    <div className="app-shell">
      <Sidebar
        user={user}
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((c) => !c)}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        onSignOut={signOut}
        reviewCount={reviewCount}
      />
      <div className={`shell-main ${collapsed ? 'collapsed' : ''}`}>
        <div className="tri" />
        <Topbar
          title={title}
          subtitle={subtitle}
          user={user}
          searchQuery={searchQuery}
          onSearchChange={onSearchChange}
          orders={orders}
          liveEvents={liveEvents}
          onOpenMobileMenu={() => setMobileOpen(true)}
        />
        <main className="shell-content fade-in">{children}</main>
      </div>
    </div>
  );
}
