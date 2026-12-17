import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Layers3,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Timer,
  Trash2,
  TriangleAlert,
  UsersRound,
} from 'lucide-react';
import Button from '../../components/ui/Button.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Modal from '../../components/ui/Modal.jsx';
import ConfirmDialog from '../../components/ui/ConfirmDialog.jsx';
import { Input, Textarea, Toggle } from '../../components/ui/Input.jsx';
import { StatusBadge } from '../../components/ui/Badge.jsx';
import { Alert, PageHeader } from '../../components/ui/Common.jsx';
import StatCard from '../../components/ui/StatCard.jsx';
import { api, getErrorMessage, getFieldErrors } from '../../lib/api.js';
import { useToast } from '../../context/ToastContext.jsx';
import { useLiveData } from '../../hooks/useLiveData.js';
import { formatMinutes } from '../../lib/format.js';

const EMPTY_FORM = {
  serviceName: '',
  description: '',
  prefix: '',
  avgServiceMinutes: 5,
  isActive: true,
};

export default function AdminServicesPage() {
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [toggleId, setToggleId] = useState(null);

  const loader = () => api.get('/admin/services').then((response) => response.data.data.services);
  const { data, loading, refreshing, error, refresh, reload } = useLiveData(loader, []);

  const services = useMemo(() => data || [], [data]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return services;
    return services.filter(
      (service) =>
        service.name.toLowerCase().includes(term) ||
        service.prefix.toLowerCase().includes(term) ||
        service.description.toLowerCase().includes(term),
    );
  }, [services, search]);

  const totals = useMemo(
    () => ({
      active: services.filter((service) => service.isActive).length,
      waiting: services.reduce((sum, service) => sum + (service.queue?.waitingCount || 0), 0),
      completed: services.reduce((sum, service) => sum + (service.queue?.completedToday || 0), 0),
      average: services.length
        ? Math.round(
            (services.reduce((sum, service) => sum + service.avgServiceMinutes, 0) / services.length) * 10,
          ) / 10
        : 0,
    }),
    [services],
  );

  function openCreate() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setErrors({});
    setFormError('');
    setFormOpen(true);
  }

  function openEdit(service) {
    setEditing(service);
    setForm({
      serviceName: service.name,
      description: service.description,
      prefix: service.prefix,
      avgServiceMinutes: service.avgServiceMinutes,
      isActive: service.isActive,
    });
    setErrors({});
    setFormError('');
    setFormOpen(true);
  }

  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
    if (errors[field]) setErrors((current) => ({ ...current, [field]: undefined }));
    if (formError) setFormError('');
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const nextErrors = {};
    if (form.serviceName.trim().length < 2) nextErrors.serviceName = 'Enter a service name.';
    if (form.description.trim().length < 10) {
      nextErrors.description = 'Write at least 10 characters describing the service.';
    }
    if (!/^[A-Za-z]{2,4}$/.test(form.prefix.trim())) {
      nextErrors.prefix = 'Use 2–4 letters, for example GEN.';
    }
    const minutes = Number(form.avgServiceMinutes);
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 240) {
      nextErrors.avgServiceMinutes = 'Enter a whole number between 1 and 240.';
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    setSaving(true);
    setFormError('');
    const payload = {
      serviceName: form.serviceName.trim(),
      description: form.description.trim(),
      prefix: form.prefix.trim().toUpperCase(),
      avgServiceMinutes: minutes,
      isActive: form.isActive,
    };
    try {
      if (editing) {
        const response = await api.patch(`/admin/services/${editing.id}`, payload);
        toast.success('Service updated', response.data.message);
      } else {
        const response = await api.post('/admin/services', payload);
        toast.success('Service created', response.data.message);
      }
      setFormOpen(false);
      reload();
    } catch (saveError) {
      setFormError(getErrorMessage(saveError, 'Unable to save this service.'));
      setErrors(getFieldErrors(saveError));
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(service) {
    setToggleId(service.id);
    try {
      const response = await api.patch(`/admin/services/${service.id}`, { isActive: !service.isActive });
      toast.success('Service updated', response.data.message);
      reload();
    } catch (toggleError) {
      toast.error('Could not update service', getErrorMessage(toggleError));
    } finally {
      setToggleId(null);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const response = await api.delete(`/admin/services/${deleteTarget.id}`);
      toast.success('Service deleted', response.data.message);
      setDeleteTarget(null);
      reload();
    } catch (deleteError) {
      toast.error('Could not delete service', getErrorMessage(deleteError));
    } finally {
      setDeleting(false);
    }
  }

  const columns = [
    {
      key: 'service',
      label: 'Service',
      render: (row) => (
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-navy-50 text-[10px] font-bold text-navy-800">
            {row.prefix}
          </span>
          <div className="min-w-0 max-w-md">
            <p className="font-semibold text-ink">{row.name}</p>
            <p className="line-clamp-2 text-[11px] leading-5 text-ink-soft">{row.description}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'avg',
      label: 'Avg handling',
      render: (row) => <span className="text-[13px] text-ink-muted">{formatMinutes(row.avgServiceMinutes)}</span>,
    },
    {
      key: 'queue',
      label: 'Queue today',
      render: (row) =>
        row.queue ? (
          <div>
            <StatusBadge status={row.queue.status} />
            <p className="mt-1 text-[10px] text-ink-soft">
              {row.queue.waitingCount} waiting · {row.queue.completedToday} done
            </p>
          </div>
        ) : (
          <StatusBadge status="NOT_OPENED" />
        ),
    },
    {
      key: 'active',
      label: 'Available',
      render: (row) => (
        <button
          type="button"
          onClick={() => toggleActive(row)}
          disabled={toggleId === row.id}
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
            row.isActive
              ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
              : 'border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          <span className={`h-1.5 w-1.5 rounded-full ${row.isActive ? 'bg-emerald-500' : 'bg-slate-400'}`} />
          {row.isActive ? 'Active' : 'Inactive'}
        </button>
      ),
    },
    {
      key: 'actions',
      label: '',
      headerClassName: 'text-right',
      className: 'text-right',
      render: (row) => (
        <div className="flex items-center justify-end gap-1">
          <Button variant="ghost" size="icon-sm" onClick={() => openEdit(row)} aria-label={`Edit ${row.name}`}>
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => setDeleteTarget(row)}
            aria-label={`Delete ${row.name}`}
            className="text-red-600 hover:bg-red-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Service catalogue"
        title="Services"
        description="Define what customers can queue for, how long service takes and whether the service is available."
        actions={
          <>
            <Button variant="secondary" onClick={refresh} loading={refreshing}>
              <RefreshCw className="h-4 w-4" /> Refresh
            </Button>
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" /> Add service
            </Button>
          </>
        }
      />

      {error && (
        <Alert variant="error" icon={TriangleAlert} title="Could not load services">
          {getErrorMessage(error)}
        </Alert>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Active services" value={totals.active} helper={`${services.length} configured`} icon={Layers3} tone="royal" loading={loading} />
        <StatCard label="Waiting tokens" value={totals.waiting} helper="Across open queues" icon={UsersRound} tone="amber" loading={loading} />
        <StatCard label="Completed today" value={totals.completed} helper="Across all services" icon={CheckCircle2} tone="emerald" loading={loading} />
        <StatCard label="Average handling" value={formatMinutes(totals.average)} helper="Weighted per service" icon={Timer} tone="navy" loading={loading} />
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search services…"
            className="input pl-10"
            aria-label="Search services"
          />
        </div>
        <p className="text-xs text-ink-soft">
          {filtered.length} of {services.length} services
        </p>
      </div>

      <DataTable
        columns={columns}
        rows={filtered}
        loading={loading}
        emptyIcon={Layers3}
        emptyTitle={search ? 'No services match your search' : 'No services configured yet'}
        emptyDescription={
          search
            ? 'Try a different service name, prefix or description.'
            : 'Add your first service so customers can start generating tokens.'
        }
        emptyAction={
          search ? (
            <Button variant="secondary" size="sm" onClick={() => setSearch('')}>
              Clear search
            </Button>
          ) : (
            <Button size="sm" onClick={openCreate}>
              <Plus className="h-3.5 w-3.5" /> Add service
            </Button>
          )
        }
      />

      <Modal
        open={formOpen}
        onClose={() => (saving ? null : setFormOpen(false))}
        title={editing ? `Edit ${editing.name}` : 'Add a service'}
        description="Customers see this information when choosing where to queue."
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" form="service-form" loading={saving}>
              {editing ? 'Save changes' : 'Create service'}
            </Button>
          </>
        }
      >
        <form id="service-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
          {formError && (
            <Alert variant="error" icon={TriangleAlert} title="Could not save service">
              {formError}
            </Alert>
          )}
          <div className="grid gap-4 sm:grid-cols-[1.6fr_0.7fr]">
            <Input
              label="Service name"
              value={form.serviceName}
              onChange={(event) => update('serviceName', event.target.value)}
              error={errors.serviceName}
              placeholder="e.g. Account Services"
              required
            />
            <Input
              label="Token prefix"
              value={form.prefix}
              onChange={(event) => update('prefix', event.target.value.toUpperCase())}
              error={errors.prefix}
              hint="2–4 letters"
              maxLength={4}
              placeholder="ACC"
              required
            />
          </div>
          <Textarea
            label="Description"
            value={form.description}
            onChange={(event) => update('description', event.target.value)}
            error={errors.description}
            rows={3}
            placeholder="Explain what this service handles and who it is for."
            required
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Average handling time (minutes)"
              type="number"
              min={1}
              max={240}
              value={form.avgServiceMinutes}
              onChange={(event) => update('avgServiceMinutes', event.target.value)}
              error={errors.avgServiceMinutes}
              hint="Used for estimated waits until real service history exists."
              required
            />
            <div className="flex items-end pb-1">
              <div className="w-full rounded-xl border border-slate-200 bg-surface-25 px-3.5 py-3">
                <Toggle
                  checked={form.isActive}
                  onChange={(value) => update('isActive', value)}
                  label="Available to customers"
                  description="Inactive services are hidden from the customer catalogue."
                />
              </div>
            </div>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={deleting}
        title={`Delete ${deleteTarget?.name || 'service'}?`}
        description="Services with counters or queue history cannot be deleted. Deactivate the service instead to hide it from customers."
        confirmLabel="Delete service"
        variant="danger"
      />
    </div>
  );
}
