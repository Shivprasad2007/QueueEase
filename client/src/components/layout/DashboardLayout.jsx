import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  ChevronDown,
  CircleHelp,
  LogOut,
  Menu,
  Settings2,
  UserRound,
  X,
} from 'lucide-react';
import Logo from './Logo.jsx';
import { navigation, pageTitles, roleHome } from '../../lib/navigation.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useSocket } from '../../context/SocketContext.jsx';
import { useAppConfig } from '../../context/AppConfigContext.jsx';
import { api } from '../../lib/api.js';
import { Avatar, LiveDot } from '../ui/Common.jsx';
import { cn, roleLabel } from '../../lib/format.js';

export default function DashboardLayout() {
  const { user, logout } = useAuth();
  const { connected, notificationVersion } = useSocket();
  const { supportEmail, systemName } = useAppConfig();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const menuRef = useRef(null);

  const groups = navigation[user?.role] || [];
  const [title, subtitle] = pageTitles[location.pathname] || ['Workspace', ''];
  const profilePath = `/app/${String(user?.role || 'customer').toLowerCase()}/profile`;
  const notificationsPath = '/app/customer/notifications';

  useEffect(() => {
    setMobileOpen(false);
    setMenuOpen(false);
    document.title = `${title} · ${systemName}`;
  }, [location.pathname, title, systemName]);

  useEffect(() => {
    if (mobileOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [mobileOpen]);

  useEffect(() => {
    if (!user || user.role !== 'CUSTOMER') return undefined;
    let active = true;
    api
      .get('/customer/notifications', { params: { limit: 1 } })
      .then((response) => {
        if (active) setUnread(response.data.data.unreadCount || 0);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user, notificationVersion, location.pathname]);

  useEffect(() => {
    function handleClick(event) {
      if (menuRef.current && !menuRef.current.contains(event.target)) setMenuOpen(false);
    }
    if (menuOpen) document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [menuOpen]);

  function handleLogout() {
    logout();
    navigate('/login', { replace: true });
  }

  const sidebar = (
    <div className="flex h-full flex-col bg-navy-950">
      <div className="flex h-16 shrink-0 items-center justify-between px-5">
        <Logo variant="light" to={roleHome[user?.role] || '/'} />
        <button
          type="button"
          className="rounded-lg p-1.5 text-navy-200 hover:bg-white/10 lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-label="Close menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="scrollbar-thin flex-1 overflow-y-auto px-3 py-4" aria-label="Workspace navigation">
        {groups.map((group, index) => (
          <div key={group.label || `group-${index}`} className={cn(index > 0 && 'mt-6')}>
            {group.label && (
              <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-navy-400/70">
                {group.label}
              </p>
            )}
            <div className="space-y-1">
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    className={({ isActive }) =>
                      cn('nav-link', isActive && 'nav-link-active')
                    }
                  >
                    <Icon className="h-[18px] w-[18px] shrink-0" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="shrink-0 border-t border-white/10 p-3">
        <div className="flex items-center gap-3 rounded-xl px-2 py-2">
          <Avatar name={user?.name} role={user?.role} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-semibold text-white">{user?.name}</p>
            <p className="truncate text-[11px] text-navy-300/70">{roleLabel(user?.role)}</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="rounded-lg p-2 text-navy-300 transition hover:bg-white/10 hover:text-white"
            aria-label="Sign out"
            title="Sign out"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
        <a
          href={`mailto:${supportEmail}`}
          className="mt-2 flex items-center gap-2 rounded-lg px-3 py-2 text-[11px] text-navy-300/70 transition hover:bg-white/5 hover:text-white"
        >
          <CircleHelp className="h-3.5 w-3.5" />
          Help &amp; support
        </a>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-surface-50">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[260px] lg:block">{sidebar}</aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-navy-950/55 backdrop-blur-[2px]"
            aria-label="Close navigation"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative h-full w-[276px] animate-slide-in shadow-pop">{sidebar}</aside>
        </div>
      )}

      <div className="lg:pl-[260px]">
        <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/85 backdrop-blur-xl">
          <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="rounded-lg p-2 text-ink-muted hover:bg-slate-100 lg:hidden"
                aria-label="Open navigation"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-navy-900">{title}</p>
                <p className="hidden truncate text-[11px] text-ink-soft sm:block">{subtitle}</p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2.5">
              <div className="hidden rounded-full border border-slate-200 bg-white px-2.5 py-1.5 sm:block">
                <LiveDot connected={connected} />
              </div>
              {user?.role === 'CUSTOMER' && (
                <Link
                  to={notificationsPath}
                  className="relative rounded-lg p-2 text-ink-muted transition hover:bg-slate-100 hover:text-ink"
                  aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}
                >
                  <Bell className="h-5 w-5" />
                  {unread > 0 && (
                    <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-royal-600 px-1 text-[9px] font-bold text-white">
                      {unread > 9 ? '9+' : unread}
                    </span>
                  )}
                </Link>
              )}
              <div className="relative" ref={menuRef}>
                <button
                  type="button"
                  onClick={() => setMenuOpen((open) => !open)}
                  className="flex items-center gap-2 rounded-xl border border-transparent p-1 transition hover:border-slate-200 hover:bg-white"
                  aria-label="Open account menu"
                  aria-expanded={menuOpen}
                >
                  <Avatar name={user?.name} role={user?.role} size="sm" />
                  <div className="hidden text-left md:block">
                    <p className="max-w-[130px] truncate text-xs font-semibold text-ink">{user?.name}</p>
                    <p className="text-[10px] text-ink-soft">{roleLabel(user?.role)}</p>
                  </div>
                  <ChevronDown className="hidden h-4 w-4 text-ink-faint md:block" />
                </button>
                {menuOpen && (
                  <div className="absolute right-0 mt-2 w-56 animate-slide-up rounded-xl border border-slate-200 bg-white p-1.5 shadow-raised">
                    <div className="border-b border-slate-100 px-3 py-2.5">
                      <p className="truncate text-sm font-semibold text-ink">{user?.name}</p>
                      <p className="truncate text-[11px] text-ink-soft">{user?.email}</p>
                    </div>
                    <Link
                      to={profilePath}
                      className="mt-1 flex items-center gap-2 rounded-lg px-3 py-2 text-[13px] font-medium text-ink-muted hover:bg-slate-50 hover:text-ink"
                    >
                      <UserRound className="h-4 w-4" /> Profile
                    </Link>
                    {user?.role === 'ADMIN' && (
                      <Link
                        to="/app/admin/settings"
                        className="flex items-center gap-2 rounded-lg px-3 py-2 text-[13px] font-medium text-ink-muted hover:bg-slate-50 hover:text-ink"
                      >
                        <Settings2 className="h-4 w-4" /> Settings
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[13px] font-medium text-red-600 hover:bg-red-50"
                    >
                      <LogOut className="h-4 w-4" /> Sign out
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
