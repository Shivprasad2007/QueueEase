import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, Eye, EyeOff, LockKeyhole, Mail } from 'lucide-react';
import AuthShell from '../../components/auth/AuthShell.jsx';
import Button from '../../components/ui/Button.jsx';
import { Input } from '../../components/ui/Input.jsx';
import { Alert } from '../../components/ui/Common.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { getErrorMessage, getFieldErrors } from '../../lib/api.js';
import { roleHome } from '../../lib/navigation.js';

export default function LoginPage() {
  const { login, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    if (user) navigate(roleHome[user.role] || '/', { replace: true });
  }, [user, navigate]);

  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
    if (errors[field]) setErrors((current) => ({ ...current, [field]: undefined }));
    if (formError) setFormError('');
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const nextErrors = {};
    if (!form.email.trim()) nextErrors.email = 'Enter your email address.';
    if (!form.password) nextErrors.password = 'Enter your password.';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    setLoading(true);
    setFormError('');
    try {
      const nextUser = await login({ email: form.email.trim(), password: form.password });
      navigate(location.state?.from || roleHome[nextUser.role] || '/', { replace: true });
    } catch (error) {
      setFormError(getErrorMessage(error, 'Unable to sign in.'));
      setErrors(getFieldErrors(error));
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell
      title="Welcome back"
      subtitle="Sign in to track your tokens, serve a queue or manage the operation."
      badge="Secure sign in"
      footer={
        <>
          New to QueueEase?{' '}
          <Link to="/register" className="font-semibold text-royal-700 hover:text-royal-800">
            Create a customer account
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {formError && (
          <Alert variant="error" icon={AlertCircle} title="Sign-in failed">
            {formError}
          </Alert>
        )}
        <Input
          label="Email address"
          type="email"
          name="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={form.email}
          onChange={(event) => update('email', event.target.value)}
          error={errors.email}
          leftIcon={<Mail className="h-4 w-4" />}
          required
        />
        <Input
          label="Password"
          type={showPassword ? 'text' : 'password'}
          name="password"
          autoComplete="current-password"
          placeholder="Enter your password"
          value={form.password}
          onChange={(event) => update('password', event.target.value)}
          error={errors.password}
          leftIcon={<LockKeyhole className="h-4 w-4" />}
          required
          rightElement={
            <button
              type="button"
              onClick={() => setShowPassword((value) => !value)}
              className="rounded-lg p-1.5 text-ink-faint transition hover:bg-slate-100 hover:text-ink"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          }
        />
        <div className="flex items-center justify-between text-xs">
          <span className="text-ink-soft">Roles are detected from your account.</span>
          <span className="font-medium text-ink-muted">JWT secured</span>
        </div>
        <Button type="submit" size="lg" className="w-full" loading={loading}>
          Sign in <ArrowRight className="h-4 w-4" />
        </Button>
      </form>
      <div className="mt-5 rounded-xl border border-slate-200 bg-white px-4 py-3 text-[11px] leading-5 text-ink-soft">
        <span className="font-semibold text-ink-muted">Evaluation build:</span> demo customer, staff
        and admin credentials are listed in the project README. Do not reuse demo passwords in a real
        deployment.
      </div>
    </AuthShell>
  );
}
