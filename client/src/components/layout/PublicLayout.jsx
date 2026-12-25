import { useEffect, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { ArrowRight, Menu, X } from 'lucide-react';
import Logo from './Logo.jsx';
import { buttonStyles } from '../ui/Button.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useAppConfig } from '../../context/AppConfigContext.jsx';
import { roleHome } from '../../lib/navigation.js';

export default function PublicLayout() {
  const [menuOpen, setMenuOpen] = useState(false);
  const { user } = useAuth();
  const { systemName, supportEmail } = useAppConfig();
  const location = useLocation();

  useEffect(() => {
    setMenuOpen(false);
    if (location.hash) {
      const element = document.getElementById(location.hash.slice(1));
      if (element) {
        window.setTimeout(() => element.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
      }
    } else {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }, [location.pathname, location.hash]);

  return (
    <div className="min-h-screen bg-white">
      <header className="sticky top-0 z-40 border-b border-slate-200/70 bg-white/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Logo />
          <nav className="hidden items-center gap-7 md:flex" aria-label="Main navigation">
            <Link to="/#services" className="text-sm font-medium text-ink-muted transition hover:text-ink">
              Services
            </Link>
            <Link to="/#how-it-works" className="text-sm font-medium text-ink-muted transition hover:text-ink">
              How it works
            </Link>
            <Link to="/#roles" className="text-sm font-medium text-ink-muted transition hover:text-ink">
              For teams
            </Link>
            <Link to="/queue-display" className="text-sm font-medium text-ink-muted transition hover:text-ink">
              Live display
            </Link>
          </nav>
          <div className="hidden items-center gap-2 md:flex">
            {user ? (
              <Link to={roleHome[user.role]} className={buttonStyles('primary', 'md')}>
                Go to dashboard <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <>
                <Link to="/login" className={buttonStyles('ghost', 'md')}>
                  Sign in
                </Link>
                <Link to="/register" className={buttonStyles('primary', 'md')}>
                  Get started
                </Link>
              </>
            )}
          </div>
          <button
            type="button"
            className="rounded-lg p-2 text-ink-muted md:hidden"
            onClick={() => setMenuOpen((open) => !open)}
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={menuOpen}
          >
            {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
        {menuOpen && (
          <div className="border-t border-slate-100 bg-white px-4 py-4 md:hidden">
            <div className="flex flex-col gap-1">
              {[
                ['Services', '/#services'],
                ['How it works', '/#how-it-works'],
                ['For teams', '/#roles'],
                ['Live display', '/queue-display'],
              ].map(([label, href]) => (
                <Link
                  key={label}
                  to={href}
                  className="rounded-lg px-3 py-2.5 text-sm font-medium text-ink-muted hover:bg-slate-50"
                >
                  {label}
                </Link>
              ))}
            </div>
            <div className="mt-3 flex flex-col gap-2 border-t border-slate-100 pt-3">
              {user ? (
                <Link to={roleHome[user.role]} className={buttonStyles('primary', 'md')}>
                  Go to dashboard
                </Link>
              ) : (
                <>
                  <Link to="/login" className={buttonStyles('secondary', 'md')}>
                    Sign in
                  </Link>
                  <Link to="/register" className={buttonStyles('primary', 'md')}>
                    Create customer account
                  </Link>
                </>
              )}
            </div>
          </div>
        )}
      </header>

      <main>
        <Outlet />
      </main>

      <footer className="border-t border-slate-200 bg-navy-950 text-white">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr] lg:px-8">
          <div>
            <Logo variant="light" />
            <p className="mt-4 max-w-sm text-sm leading-6 text-navy-200/70">
              A calmer way to wait. Generate a digital token, follow the live queue and arrive
              when it is actually your turn.
            </p>
            <p className="mt-5 text-xs text-navy-300/60">{systemName} · Digital token &amp; queue management</p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-navy-300">Product</p>
            <div className="mt-4 flex flex-col gap-2.5 text-sm text-navy-100/70">
              <Link to="/#services" className="hover:text-white">
                Live services
              </Link>
              <Link to="/#how-it-works" className="hover:text-white">
                How it works
              </Link>
              <Link to="/login" className="hover:text-white">
                Sign in
              </Link>
              <Link to="/register" className="hover:text-white">
                Create account
              </Link>
              <Link to="/queue-display" className="hover:text-white">
                Live queue display
              </Link>
            </div>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-navy-300">Support</p>
            <div className="mt-4 flex flex-col gap-2.5 text-sm text-navy-100/70">
              <a href={`mailto:${supportEmail}`} className="break-all hover:text-white">
                {supportEmail}
              </a>
              <span>Academic project · VTU</span>
              <span>Software Engineering &amp; Project Management</span>
            </div>
          </div>
        </div>
        <div className="border-t border-white/10">
          <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-5 text-[11px] text-navy-300/60 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
            <span>© {new Date().getFullYear()} {systemName}. Built for faster service.</span>
            <span>React · Node.js · MySQL · Socket.IO</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
