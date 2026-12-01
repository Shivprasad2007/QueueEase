import { Link } from 'react-router-dom';
import { Compass, Home } from 'lucide-react';
import { buttonStyles } from '../components/ui/Button.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { roleHome } from '../lib/navigation.js';

export default function NotFoundPage({ inApp = false }) {
  const { user } = useAuth();
  const home = user ? roleHome[user.role] || '/' : '/';

  const content = (
    <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-royal-50 text-royal-700">
        <Compass className="h-7 w-7" />
      </span>
      <p className="mt-5 text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-soft">
        404 · Page not found
      </p>
      <h1 className="mt-2 text-2xl font-semibold tracking-[-0.02em] text-navy-900">
        This page has left the queue
      </h1>
      <p className="mt-2 max-w-md text-sm leading-6 text-ink-soft">
        The address may be incorrect, or the page may have moved. Your session and token data are
        unaffected.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <Link to={home} className={buttonStyles('primary', 'md')}>
          <Home className="h-4 w-4" /> {user ? 'Go to dashboard' : 'Go home'}
        </Link>
        <button type="button" onClick={() => window.history.back()} className={buttonStyles('secondary', 'md')}>
          Go back
        </button>
      </div>
    </div>
  );

  if (inApp) return <div className="card">{content}</div>;

  return (
    <div className="flex min-h-screen items-center justify-center bg-surface-50 p-6">
      <div className="w-full max-w-xl rounded-3xl border border-slate-200 bg-white shadow-card">
        {content}
      </div>
    </div>
  );
}
