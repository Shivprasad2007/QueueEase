import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, Eye, EyeOff, LockKeyhole, Mail, Phone, UserRound } from 'lucide-react';
import AuthShell from '../../components/auth/AuthShell.jsx';
import Button from '../../components/ui/Button.jsx';
import { Input } from '../../components/ui/Input.jsx';
import { Alert } from '../../components/ui/Common.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { getErrorMessage, getFieldErrors } from '../../lib/api.js';
import { roleHome } from '../../lib/navigation.js';

const initialForm = { name: '', email: '', phone: '', password: '', confirmPassword: '' };

export default function RegisterPage() {
  const { register, user } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState(initialForm);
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

  function validate() {
    const next = {};
    if (form.name.trim().length < 2) next.name = 'Enter your full name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) next.email = 'Enter a valid email address.';
    if (form.phone.trim().length < 7) next.phone = 'Enter a valid phone number.';
    if (form.password.length < 8 || !/[A-Za-z]/.test(form.password) || !/[0-9]/.test(form.password)) {
      next.password = 'Use at least 8 characters, including a letter and a number.';
    }
    if (form.password !== form.confirmPassword) next.confirmPassword = 'Passwords do not match.';
    return next;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const nextErrors = validate();
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    setLoading(true);
    setFormError('');
    try {
      const nextUser = await register({
        name: form.name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        password: form.password,
      });
      navigate(roleHome[nextUser.role] || '/', { replace: true });
    } catch (error) {
      setFormError(getErrorMessage(error, 'Unable to create your account.'));
      setErrors(getFieldErrors(error));
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell
      title="Create your account"
      subtitle="Take a token, follow the live queue and keep every visit in one place."
      badge="Customer registration"
      footer={
        <>
          Already have an account?{' '}
          <Link to="/login" className="font-semibold text-royal-700 hover:text-royal-800">
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {formError && (
          <Alert variant="error" icon={AlertCircle} title="Could not create account">
            {formError}
          </Alert>
        )}
        <Input
          label="Full name"
          name="name"
          autoComplete="name"
          placeholder="Your full name"
          value={form.name}
          onChange={(event) => update('name', event.target.value)}
          error={errors.name}
          leftIcon={<UserRound className="h-4 w-4" />}
          required
        />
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
          label="Phone number"
          name="phone"
          type="tel"
          autoComplete="tel"
          placeholder="+91 90000 00000"
          value={form.phone}
          onChange={(event) => update('phone', event.target.value)}
          error={errors.phone}
          leftIcon={<Phone className="h-4 w-4" />}
          required
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Password"
            type={showPassword ? 'text' : 'password'}
            name="password"
            autoComplete="new-password"
            placeholder="At least 8 characters"
            value={form.password}
            onChange={(event) => update('password', event.target.value)}
            error={errors.password}
            leftIcon={<LockKeyhole className="h-4 w-4" />}
            required
            rightElement={
              <button
                type="button"
                onClick={() => setShowPassword((value) => !value)}
                className="rounded-lg p-1.5 text-ink-faint hover:bg-slate-100"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            }
          />
          <Input
            label="Confirm password"
            type={showPassword ? 'text' : 'password'}
            name="confirmPassword"
            autoComplete="new-password"
            placeholder="Repeat password"
            value={form.confirmPassword}
            onChange={(event) => update('confirmPassword', event.target.value)}
            error={errors.confirmPassword}
            leftIcon={<LockKeyhole className="h-4 w-4" />}
            required
          />
        </div>
        <p className="text-[11px] leading-5 text-ink-soft">
          By creating an account you agree to use the queue fairly. One active token is allowed per
          service queue, and waiting tokens can be cancelled from your dashboard.
        </p>
        <Button type="submit" size="lg" className="w-full" loading={loading}>
          Create account <ArrowRight className="h-4 w-4" />
        </Button>
      </form>
    </AuthShell>
  );
}
