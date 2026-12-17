import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, KeyRound, Laptop, Mail, Phone, ShieldCheck, UserRound } from 'lucide-react';
import { Card, CardBody, CardHeader } from '../../components/ui/Card.jsx';
import Button from '../../components/ui/Button.jsx';
import { Input } from '../../components/ui/Input.jsx';
import { Alert, Avatar, PageHeader } from '../../components/ui/Common.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { api, getErrorMessage, getFieldErrors } from '../../lib/api.js';
import { useToast } from '../../context/ToastContext.jsx';
import { formatDateTime, roleLabel } from '../../lib/format.js';

function describeDevice(userAgent) {
  if (!userAgent) return 'Unknown device';
  if (/mobile/i.test(userAgent)) return 'Mobile browser';
  if (/edg\//i.test(userAgent)) return 'Microsoft Edge';
  if (/firefox\//i.test(userAgent)) return 'Mozilla Firefox';
  if (/chrome\//i.test(userAgent)) return 'Google Chrome';
  if (/safari\//i.test(userAgent)) return 'Safari';
  return userAgent.slice(0, 60);
}

export default function ProfilePage() {
  const { user, updateProfile, changePassword } = useAuth();
  const toast = useToast();
  const [profile, setProfile] = useState({
    name: user?.name || '',
    email: user?.email || '',
    phone: user?.phone || '',
  });
  const [profileErrors, setProfileErrors] = useState({});
  const [profileMessage, setProfileMessage] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  const [passwords, setPasswords] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [passwordErrors, setPasswordErrors] = useState({});
  const [passwordMessage, setPasswordMessage] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  const [sessions, setSessions] = useState([]);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [sessionsError, setSessionsError] = useState('');
  const [revokingSession, setRevokingSession] = useState('');

  const loadSessions = useCallback(async () => {
    setSessionsLoading(true);
    setSessionsError('');
    try {
      const response = await api.get('/auth/sessions');
      setSessions(response.data.data.sessions || []);
    } catch (error) {
      setSessionsError(getErrorMessage(error, 'Unable to load your active sessions.'));
    } finally {
      setSessionsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  function updateProfileField(field, value) {
    setProfile((current) => ({ ...current, [field]: value }));
    if (profileErrors[field]) setProfileErrors((current) => ({ ...current, [field]: undefined }));
    if (profileMessage) setProfileMessage('');
  }

  function updatePasswordField(field, value) {
    setPasswords((current) => ({ ...current, [field]: value }));
    if (passwordErrors[field]) setPasswordErrors((current) => ({ ...current, [field]: undefined }));
    if (passwordMessage) setPasswordMessage('');
  }

  async function handleProfileSubmit(event) {
    event.preventDefault();
    const errors = {};
    if (profile.name.trim().length < 2) errors.name = 'Enter your full name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.email.trim())) {
      errors.email = 'Enter a valid email address.';
    }
    if (profile.phone.trim().length < 7) errors.phone = 'Enter a valid phone number.';
    setProfileErrors(errors);
    if (Object.keys(errors).length) return;

    setSavingProfile(true);
    setProfileMessage('');
    try {
      await updateProfile({
        name: profile.name.trim(),
        email: profile.email.trim(),
        phone: profile.phone.trim(),
      });
      toast.success('Profile updated', 'Your account details have been saved.');
    } catch (error) {
      setProfileMessage(getErrorMessage(error, 'Unable to update your profile.'));
      setProfileErrors(getFieldErrors(error));
    } finally {
      setSavingProfile(false);
    }
  }

  async function handlePasswordSubmit(event) {
    event.preventDefault();
    const errors = {};
    if (!passwords.currentPassword) errors.currentPassword = 'Enter your current password.';
    if (
      passwords.newPassword.length < 8 ||
      !/[A-Za-z]/.test(passwords.newPassword) ||
      !/[0-9]/.test(passwords.newPassword)
    ) {
      errors.newPassword = 'Use at least 8 characters, including a letter and a number.';
    }
    if (passwords.newPassword !== passwords.confirmPassword) {
      errors.confirmPassword = 'Passwords do not match.';
    }
    setPasswordErrors(errors);
    if (Object.keys(errors).length) return;

    setSavingPassword(true);
    setPasswordMessage('');
    try {
      await changePassword({
        currentPassword: passwords.currentPassword,
        newPassword: passwords.newPassword,
      });
      setPasswords({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setPasswordMessage(
        'Your password has been changed and other devices were signed out. Use the new password next time you sign in.',
      );
      toast.success('Password changed', 'Other devices were signed out to protect your account.');
      loadSessions();
    } catch (error) {
      setPasswordMessage(getErrorMessage(error, 'Unable to change your password.'));
      setPasswordErrors(getFieldErrors(error));
    } finally {
      setSavingPassword(false);
    }
  }

  async function handleRevokeSession(sessionId) {
    setRevokingSession(sessionId);
    try {
      await api.delete(`/auth/sessions/${sessionId}`);
      toast.success('Session revoked', 'That device has been signed out.');
      await loadSessions();
    } catch (error) {
      toast.error('Could not revoke session', getErrorMessage(error));
    } finally {
      setRevokingSession('');
    }
  }

  async function handleRevokeOtherSessions() {
    setRevokingSession('others');
    try {
      await api.delete('/auth/sessions');
      toast.success('Other devices signed out', 'Only this device remains signed in.');
      await loadSessions();
    } catch (error) {
      toast.error('Could not sign out other devices', getErrorMessage(error));
    } finally {
      setRevokingSession('');
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Account"
        title="Your profile"
        description="Keep your contact details accurate and rotate your password when needed."
      />

      <div className="grid gap-6 lg:grid-cols-[0.9fr_1.4fr]">
        <div className="space-y-6">
          <Card>
            <CardBody>
              <div className="flex flex-col items-center py-4 text-center">
                <Avatar name={user?.name} role={user?.role} size="xl" />
                <h2 className="mt-3 text-lg font-semibold text-navy-900">{user?.name}</h2>
                <p className="text-sm text-ink-soft">{user?.email}</p>
                <span className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-royal-200 bg-royal-50 px-3 py-1 text-[11px] font-semibold text-royal-700">
                  <ShieldCheck className="h-3.5 w-3.5" /> {roleLabel(user?.role)}
                </span>
              </div>
              <div className="mt-4 space-y-3 border-t border-slate-100 pt-4 text-[13px]">
                <Row label="Phone" value={user?.phone} />
                <Row label="Member since" value={formatDateTime(user?.createdAt)} />
                <Row label="Account status" value={user?.isActive ? 'Active' : 'Inactive'} />
              </div>
            </CardBody>
          </Card>

          <Alert variant="info" icon={ShieldCheck} title="Security tip">
            Use a unique password with at least eight characters, including a letter and a number.
            Never share your credentials with anyone.
          </Alert>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader
              icon={UserRound}
              title="Personal details"
              description="These details identify you to staff and administrators."
            />
            <CardBody>
              <form onSubmit={handleProfileSubmit} className="space-y-4" noValidate>
                {profileMessage && (
                  <Alert variant="error" icon={AlertCircle} title="Could not save profile">
                    {profileMessage}
                  </Alert>
                )}
                <Input
                  label="Full name"
                  value={profile.name}
                  onChange={(event) => updateProfileField('name', event.target.value)}
                  error={profileErrors.name}
                  leftIcon={<UserRound className="h-4 w-4" />}
                  autoComplete="name"
                  required
                />
                <div className="grid gap-4 sm:grid-cols-2">
                  <Input
                    label="Email address"
                    type="email"
                    value={profile.email}
                    onChange={(event) => updateProfileField('email', event.target.value)}
                    error={profileErrors.email}
                    leftIcon={<Mail className="h-4 w-4" />}
                    autoComplete="email"
                    required
                  />
                  <Input
                    label="Phone number"
                    type="tel"
                    value={profile.phone}
                    onChange={(event) => updateProfileField('phone', event.target.value)}
                    error={profileErrors.phone}
                    leftIcon={<Phone className="h-4 w-4" />}
                    autoComplete="tel"
                    required
                  />
                </div>
                <div className="flex justify-end">
                  <Button type="submit" loading={savingProfile}>
                    Save changes
                  </Button>
                </div>
              </form>
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              icon={KeyRound}
              title="Change password"
              description="Choose a strong password you do not use anywhere else."
            />
            <CardBody>
              <form onSubmit={handlePasswordSubmit} className="space-y-4" noValidate>
                {passwordMessage && (
                  <Alert
                    variant={passwordMessage.startsWith('Your password') ? 'success' : 'error'}
                    icon={passwordMessage.startsWith('Your password') ? CheckCircle2 : AlertCircle}
                    title={passwordMessage.startsWith('Your password') ? 'Password updated' : 'Could not change password'}
                  >
                    {passwordMessage}
                  </Alert>
                )}
                <Input
                  label="Current password"
                  type="password"
                  value={passwords.currentPassword}
                  onChange={(event) => updatePasswordField('currentPassword', event.target.value)}
                  error={passwordErrors.currentPassword}
                  autoComplete="current-password"
                  required
                />
                <div className="grid gap-4 sm:grid-cols-2">
                  <Input
                    label="New password"
                    type="password"
                    value={passwords.newPassword}
                    onChange={(event) => updatePasswordField('newPassword', event.target.value)}
                    error={passwordErrors.newPassword}
                    hint="At least 8 characters, a letter and a number."
                    autoComplete="new-password"
                    required
                  />
                  <Input
                    label="Confirm new password"
                    type="password"
                    value={passwords.confirmPassword}
                    onChange={(event) => updatePasswordField('confirmPassword', event.target.value)}
                    error={passwordErrors.confirmPassword}
                    autoComplete="new-password"
                    required
                  />
                </div>
                <div className="flex justify-end">
                  <Button type="submit" variant="navy" loading={savingPassword}>
                    Update password
                  </Button>
                </div>
              </form>
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              icon={Laptop}
              title="Active sessions"
              description="Devices currently signed in to your account. Revoke any session you do not recognise."
            />
            <CardBody className="space-y-4">
              {sessionsError && (
                <Alert variant="error" icon={AlertCircle} title="Could not load sessions">
                  {sessionsError}
                </Alert>
              )}

              {sessionsLoading ? (
                <p className="text-sm text-ink-soft">Checking your sessions…</p>
              ) : sessions.length ? (
                <ul className="divide-y divide-slate-100">
                  {sessions.map((session) => (
                    <li
                      key={session.id}
                      className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex items-start gap-3">
                        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-royal-50 text-royal-600">
                          <Laptop className="h-4 w-4" />
                        </span>
                        <div>
                          <p className="text-sm font-medium text-navy-900">
                            {describeDevice(session.userAgent)}
                            {session.current && (
                              <span className="ml-2 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-700">
                                This device
                              </span>
                            )}
                          </p>
                          <p className="text-xs text-ink-soft">
                            Last active {formatDateTime(session.lastUsedAt || session.createdAt)}
                            {session.ipAddress ? ` · ${session.ipAddress}` : ''}
                          </p>
                        </div>
                      </div>
                      {!session.current && (
                        <Button
                          size="sm"
                          variant="secondary"
                          loading={revokingSession === session.id}
                          onClick={() => handleRevokeSession(session.id)}
                        >
                          Revoke
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-ink-soft">No other active sessions were found.</p>
              )}

              {!sessionsLoading && sessions.some((session) => !session.current) && (
                <div className="flex justify-end border-t border-slate-100 pt-4">
                  <Button
                    variant="secondary"
                    loading={revokingSession === 'others'}
                    onClick={handleRevokeOtherSessions}
                  >
                    Sign out other devices
                  </Button>
                </div>
              )}
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}

function Row({ label, value }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <span className="text-ink-soft">{label}</span>
      <span className="text-right font-medium text-ink">{value || '—'}</span>
    </div>
  );
}
