import { useEffect, useMemo, useState } from 'react';
import {
  BellRing,
  Building2,
  CheckCircle2,
  Mail,
  RotateCcw,
  Save,
  Settings2,
  SlidersHorizontal,
  Timer,
  TriangleAlert,
} from 'lucide-react';
import { Card, CardBody, CardHeader } from '../../components/ui/Card.jsx';
import Button from '../../components/ui/Button.jsx';
import { Input, Toggle } from '../../components/ui/Input.jsx';
import { Alert, PageHeader } from '../../components/ui/Common.jsx';
import { api, getErrorMessage } from '../../lib/api.js';
import { useToast } from '../../context/ToastContext.jsx';
import { useAppConfig } from '../../context/AppConfigContext.jsx';
import { useLiveData } from '../../hooks/useLiveData.js';
import { formatDateTime } from '../../lib/format.js';

const DEFAULT_FORM = {
  system_name: 'QueueEase',
  support_email: 'support@queueease.local',
  default_service_minutes: '5',
  queue_refresh_seconds: '20',
  allow_customer_cancel: true,
};

export default function AdminSettingsPage() {
  const toast = useToast();
  const { reload: reloadConfig } = useAppConfig();
  const [form, setForm] = useState(DEFAULT_FORM);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const loader = () => api.get('/admin/settings').then((response) => response.data.data.settings);
  const { data, loading, refreshing, error, refresh, reload } = useLiveData(loader, []);

  const settings = useMemo(() => data || [], [data]);
  const updatedAt = settings[0]?.updatedAt;

  useEffect(() => {
    if (!settings.length) return;
    const map = Object.fromEntries(settings.map((setting) => [setting.key, setting.value]));
    setForm({
      system_name: map.system_name ?? DEFAULT_FORM.system_name,
      support_email: map.support_email ?? DEFAULT_FORM.support_email,
      default_service_minutes: map.default_service_minutes ?? DEFAULT_FORM.default_service_minutes,
      queue_refresh_seconds: map.queue_refresh_seconds ?? DEFAULT_FORM.queue_refresh_seconds,
      allow_customer_cancel: (map.allow_customer_cancel ?? 'true') === 'true',
    });
  }, [settings]);

  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
    if (errors[field]) setErrors((current) => ({ ...current, [field]: undefined }));
    if (formError) setFormError('');
  }

  function validate() {
    const next = {};
    if (form.system_name.trim().length < 2 || form.system_name.trim().length > 80) {
      next.system_name = 'Use between 2 and 80 characters.';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.support_email.trim())) {
      next.support_email = 'Enter a valid support email address.';
    }
    const minutes = Number(form.default_service_minutes);
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 240) {
      next.default_service_minutes = 'Enter a whole number between 1 and 240.';
    }
    const refresh = Number(form.queue_refresh_seconds);
    if (!Number.isInteger(refresh) || refresh < 5 || refresh > 300) {
      next.queue_refresh_seconds = 'Enter a whole number between 5 and 300 seconds.';
    }
    return next;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const nextErrors = validate();
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    setSaving(true);
    setFormError('');
    try {
      const response = await api.put('/admin/settings', {
        settings: {
          system_name: form.system_name.trim(),
          support_email: form.support_email.trim(),
          default_service_minutes: String(Number(form.default_service_minutes)),
          queue_refresh_seconds: String(Number(form.queue_refresh_seconds)),
          allow_customer_cancel: form.allow_customer_cancel ? 'true' : 'false',
        },
      });
      toast.success('Settings saved', response.data.message);
      reload();
      reloadConfig();
    } catch (saveError) {
      setFormError(getErrorMessage(saveError, 'Unable to save settings.'));
    } finally {
      setSaving(false);
    }
  }

  const settingMeta = useMemo(
    () => Object.fromEntries(settings.map((setting) => [setting.key, setting])),
    [settings],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Configuration"
        title="System settings"
        description="Control branding, customer cancellation and the fallback live-refresh interval."
        actions={
          <>
            <Button variant="secondary" onClick={refresh} loading={refreshing}>
              <RotateCcw className="h-4 w-4" /> Refresh
            </Button>
            <Button type="submit" form="settings-form" loading={saving}>
              <Save className="h-4 w-4" /> Save settings
            </Button>
          </>
        }
      />

      {error && (
        <Alert variant="error" icon={TriangleAlert} title="Could not load settings">
          {getErrorMessage(error)}
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
        <form id="settings-form" onSubmit={handleSubmit} className="space-y-6" noValidate>
          {formError && (
            <Alert variant="error" icon={TriangleAlert} title="Could not save settings">
              {formError}
            </Alert>
          )}

          <Card>
            <CardHeader
              icon={Building2}
              title="Branding & support"
              description="Shown in navigation, page titles and customer support links."
            />
            <CardBody className="space-y-4">
              <Input
                label="System name"
                value={form.system_name}
                onChange={(event) => update('system_name', event.target.value)}
                error={errors.system_name}
                hint={settingMeta.system_name?.description}
                maxLength={80}
                required
              />
              <Input
                label="Support email"
                type="email"
                value={form.support_email}
                onChange={(event) => update('support_email', event.target.value)}
                error={errors.support_email}
                leftIcon={<Mail className="h-4 w-4" />}
                hint={settingMeta.support_email?.description}
                required
              />
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              icon={SlidersHorizontal}
              title="Queue operations"
              description="Defaults applied when real service history is not yet available."
            />
            <CardBody className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="Default handling time (minutes)"
                  type="number"
                  min={1}
                  max={240}
                  value={form.default_service_minutes}
                  onChange={(event) => update('default_service_minutes', event.target.value)}
                  error={errors.default_service_minutes}
                  leftIcon={<Timer className="h-4 w-4" />}
                  hint={settingMeta.default_service_minutes?.description}
                  required
                />
                <Input
                  label="Live refresh interval (seconds)"
                  type="number"
                  min={5}
                  max={300}
                  value={form.queue_refresh_seconds}
                  onChange={(event) => update('queue_refresh_seconds', event.target.value)}
                  error={errors.queue_refresh_seconds}
                  hint="Fallback polling interval, between 5 and 300 seconds."
                  required
                />
              </div>

              <div className="rounded-xl border border-slate-200 bg-surface-25 p-3.5">
                <Toggle
                  checked={form.allow_customer_cancel}
                  onChange={(value) => update('allow_customer_cancel', value)}
                  label="Allow customers to cancel waiting tokens"
                  description="When disabled, only administrators can cancel tokens. Customers keep the token until it is served."
                />
              </div>

              <Alert variant="info" icon={BellRing} title="Live updates">
                Queue changes are broadcast immediately over Socket.IO. The refresh interval is only
                a fallback for clients that cannot maintain a realtime connection.
              </Alert>
            </CardBody>
          </Card>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setErrors({});
                setFormError('');
                if (settings.length) {
                  const map = Object.fromEntries(settings.map((setting) => [setting.key, setting.value]));
                  setForm({
                    system_name: map.system_name ?? DEFAULT_FORM.system_name,
                    support_email: map.support_email ?? DEFAULT_FORM.support_email,
                    default_service_minutes:
                      map.default_service_minutes ?? DEFAULT_FORM.default_service_minutes,
                    queue_refresh_seconds:
                      map.queue_refresh_seconds ?? DEFAULT_FORM.queue_refresh_seconds,
                    allow_customer_cancel: (map.allow_customer_cancel ?? 'true') === 'true',
                  });
                }
              }}
              disabled={saving}
            >
              Reset changes
            </Button>
            <Button type="submit" loading={saving}>
              <Save className="h-4 w-4" /> Save settings
            </Button>
          </div>
        </form>

        <div className="space-y-6">
          <Card className="overflow-hidden">
            <div className="relative overflow-hidden bg-navy-950 px-5 py-5 text-white">
              <div className="absolute inset-0 bg-grid opacity-[0.14]" aria-hidden="true" />
              <div className="relative">
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-navy-300">
                  Live preview
                </p>
                <p className="mt-2 text-2xl font-semibold tracking-[-0.03em]">
                  {form.system_name || 'QueueEase'}
                </p>
                <p className="mt-1 text-[12px] text-navy-200/75">
                  Digital token generation &amp; queue management
                </p>
              </div>
            </div>
            <CardBody className="space-y-3 pt-4">
              <PreviewRow label="Support email" value={form.support_email || '—'} />
              <PreviewRow label="Fallback refresh" value={`${form.queue_refresh_seconds} seconds`} />
              <PreviewRow
                label="Customer cancellation"
                value={form.allow_customer_cancel ? 'Allowed' : 'Administrator only'}
              />
              <PreviewRow
                label="Default handling"
                value={`${form.default_service_minutes} minutes`}
              />
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              icon={Settings2}
              title="Setting details"
              description="Descriptions come directly from the database."
            />
            <CardBody className="space-y-3">
              {loading && <div className="skeleton h-32 w-full" />}
              {!loading && !settings.length && (
                <p className="text-xs text-ink-soft">No settings were returned by the server.</p>
              )}
              {!loading &&
                settings.map((setting) => (
                  <div key={setting.key} className="border-b border-slate-100 pb-2.5 last:border-0 last:pb-0">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[12px] font-semibold text-ink">{setting.label}</p>
                      <code className="rounded bg-surface-100 px-1.5 py-0.5 text-[10px] text-ink-soft">
                        {setting.key}
                      </code>
                    </div>
                    <p className="mt-0.5 text-[11px] leading-5 text-ink-soft">{setting.description}</p>
                  </div>
                ))}
              {updatedAt && (
                <p className="flex items-center gap-1.5 pt-1 text-[10px] text-ink-faint">
                  <CheckCircle2 className="h-3 w-3" /> Last updated {formatDateTime(updatedAt)}
                </p>
              )}
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}

function PreviewRow({ label, value }) {
  return (
    <div className="flex items-center justify-between gap-3 text-[12px]">
      <span className="text-ink-soft">{label}</span>
      <span className="text-right font-medium text-ink">{value}</span>
    </div>
  );
}
