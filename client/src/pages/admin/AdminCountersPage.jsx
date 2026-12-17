import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  MonitorCog,
  Pencil,
  PhoneCall,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  TriangleAlert,
  UserRoundCog,
  UsersRound,
} from 'lucide-react';
import { Card, CardBody } from '../../components/ui/Card.jsx';
import Button from '../../components/ui/Button.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Modal from '../../components/ui/Modal.jsx';
import ConfirmDialog from '../../components/ui/ConfirmDialog.jsx';
import { Input, Select, Toggle } from '../../components/ui/Input.jsx';
import { StatusBadge } from '../../components/ui/Badge.jsx';
import { Alert, PageHeader } from '../../components/ui/Common.jsx';
import StatCard from '../../components/ui/StatCard.jsx';
import { api, getErrorMessage, getFieldErrors } from '../../lib/api.js';
import { useToast } from '../../context/ToastContext.jsx';
import { useLiveData } from '../../hooks/useLiveData.js';

const EMPTY_FORM = { counterName: '', serviceId: '', isAvailable: true, isActive: true };

export default function AdminCountersPage() {
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [serviceFilter, setServiceFilter] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [assignTarget, setAssignTarget] = useState(null);
  const [assignedIds, setAssignedIds] = useState([]);
  const [assignSearch, setAssignSearch] = useState('');
  const [assignSaving, setAssignSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [availabilityAction, setAvailabilityAction] = useState(null);

  const loader = async () => {
    const [countersResponse, servicesResponse, staffResponse] = await Promise.all([
      api.get('/admin/counters'),
      api.get('/admin/services'),
      api.get('/admin/users', { params: { role: 'STAFF', limit: 100 } }),
    ]);
    return {
      counters: countersResponse.data.data.counters,
      services: servicesResponse.data.data.services,
      staff: staffResponse.data.data.items,
    };
  };

  const { data, loading, refreshing, error, refresh, reload } = useLiveData(loader, []);

  const counters = useMemo(() => data?.counters || [], [data]);
  const services = useMemo(() => data?.services || [], [data]);
  const staff = useMemo(() => data?.staff || [], [data]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return counters.filter((counter) => {
      const matchesSearch =
        !term ||
        counter.name.toLowerCase().includes(term) ||
        counter.service.name.toLowerCase().includes(term) ||
        (counter.staff || []).some((member) => member.name.toLowerCase().includes(term));
      const matchesService = !serviceFilter || String(counter.service.id) === serviceFilter;
      return matchesSearch && matchesService;
    });
  }, [counters, search, serviceFilter]);

  const totals = useMemo(
    () => ({
      total: counters.length,
      active: counters.filter((counter) => counter.isActive).length,
      open: counters.filter((counter) => counter.isActive && counter.isAvailable).length,
      calls: counters.filter((counter) => counter.currentToken).length,
    }),
    [counters],
  );

  function openCreate() {
    setEditing(null);
    setForm({ ...EMPTY_FORM, serviceId: services[0]?.id ? String(services[0].id) : '' });
    setErrors({});
    setFormError('');
    setFormOpen(true);
  }

  function openEdit(counter) {
    setEditing(counter);
    setForm({
      counterName: counter.name,
      serviceId: String(counter.service.id),
      isAvailable: counter.isAvailable,
      isActive: counter.isActive,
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
    if (form.counterName.trim().length < 2) nextErrors.counterName = 'Enter a counter name.';
    if (!form.serviceId) nextErrors.serviceId = 'Choose the service this counter serves.';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    setSaving(true);
    setFormError('');
    const payload = {
      counterName: form.counterName.trim(),
      serviceId: Number(form.serviceId),
      isAvailable: form.isAvailable,
      isActive: form.isActive,
    };
    try {
      if (editing) {
        const response = await api.patch(`/admin/counters/${editing.id}`, payload);
        toast.success('Counter updated', response.data.message);
      } else {
        const response = await api.post('/admin/counters', payload);
        toast.success('Counter created', response.data.message);
      }
      setFormOpen(false);
      reload();
    } catch (saveError) {
      setFormError(getErrorMessage(saveError, 'Unable to save this counter.'));
      setErrors(getFieldErrors(saveError));
    } finally {
      setSaving(false);
    }
  }

  async function toggleAvailability(counter) {
    setAvailabilityAction(counter.id);
    try {
      const response = await api.patch(`/admin/counters/${counter.id}`, {
        isAvailable: !counter.isAvailable,
      });
      toast.success('Counter updated', response.data.message);
      reload();
    } catch (toggleError) {
      toast.error('Could not update counter', getErrorMessage(toggleError));
    } finally {
      setAvailabilityAction(null);
    }
  }

  function openAssign(counter) {
    setAssignTarget(counter);
    setAssignedIds((counter.staff || []).map((member) => member.id));
    setAssignSearch('');
  }

  async function saveAssignments() {
    if (!assignTarget) return;
    setAssignSaving(true);
    try {
      const response = await api.put(`/admin/counters/${assignTarget.id}/staff`, {
        staffIds: assignedIds,
      });
      toast.success('Assignments updated', response.data.message);
      setAssignTarget(null);
      reload();
    } catch (assignError) {
      toast.error('Could not update assignments', getErrorMessage(assignError));
    } finally {
      setAssignSaving(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const response = await api.delete(`/admin/counters/${deleteTarget.id}`);
      toast.success('Counter deleted', response.data.message);
      setDeleteTarget(null);
      reload();
    } catch (deleteError) {
      toast.error('Could not delete counter', getErrorMessage(deleteError));
    } finally {
      setDeleting(false);
    }
  }

  const filteredStaff = useMemo(() => {
    const term = assignSearch.trim().toLowerCase();
    if (!term) return staff;
    return staff.filter(
      (member) =>
        member.name.toLowerCase().includes(term) || member.email.toLowerCase().includes(term),
    );
  }, [staff, assignSearch]);

  const columns = [
    {
      key: 'counter',
      label: 'Counter',
      render: (row) => (
        <div>
          <p className="font-semibold text-ink">{row.name}</p>
          <p className="text-[11px] text-ink-soft">{row.service.name}</p>
        </div>
      ),
    },
    {
      key: 'staff',
      label: 'Assigned staff',
      render: (row) =>
        row.staff?.length ? (
          <div className="flex max-w-[220px] flex-wrap gap-1">
            {row.staff.slice(0, 3).map((member) => (
              <span
                key={member.id}
                className="rounded-full border border-slate-200 bg-surface-50 px-2 py-0.5 text-[10px] font-medium text-ink-muted"
              >
                {member.name}
              </span>
            ))}
            {row.staff.length > 3 && (
              <span className="text-[10px] text-ink-faint">+{row.staff.length - 3}</span>
            )}
          </div>
        ) : (
          <span className="text-[11px] text-ink-faint">Unassigned</span>
        ),
    },
    {
      key: 'queue',
      label: 'Queue',
      render: (row) => (
        <div>
          <StatusBadge status={row.queue?.status || 'NOT_OPENED'} />
          <p className="mt-1 text-[10px] text-ink-soft">
            {row.queue ? `${row.queue.waitingCount} waiting · ${row.queue.completedToday} done` : 'No queue today'}
          </p>
        </div>
      ),
    },
    {
      key: 'current',
      label: 'Now serving',
      render: (row) =>
        row.currentToken ? (
          <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-royal-700">
            <PhoneCall className="h-3.5 w-3.5" /> {row.currentToken.label}
          </span>
        ) : (
          <span className="text-[11px] text-ink-faint">Idle</span>
        ),
    },
    {
      key: 'availability',
      label: 'Open / active',
      render: (row) => (
        <div className="flex flex-col gap-1">
          <button
            type="button"
            onClick={() => toggleAvailability(row)}
            disabled={availabilityAction === row.id || !row.isActive}
            className={`inline-flex w-fit items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${
              row.isAvailable
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                : 'border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${row.isAvailable ? 'bg-emerald-500' : 'bg-slate-400'}`} />
            {row.isAvailable ? 'Open' : 'Closed'}
          </button>
          {!row.isActive && (
            <span className="text-[10px] font-medium text-red-600">Inactive counter</span>
          )}
        </div>
      ),
    },
    {
      key: 'actions',
      label: '',
      headerClassName: 'text-right',
      className: 'text-right',
      render: (row) => (
        <div className="flex items-center justify-end gap-1">
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => openAssign(row)}
            aria-label={`Assign staff to ${row.name}`}
            title="Assign staff"
          >
            <UserRoundCog className="h-3.5 w-3.5" />
          </Button>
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
        eyebrow="Service points"
        title="Counters"
        description="Configure physical service points, availability and the staff who can serve at each one."
        actions={
          <>
            <Button variant="secondary" onClick={refresh} loading={refreshing}>
              <RefreshCw className="h-4 w-4" /> Refresh
            </Button>
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" /> Add counter
            </Button>
          </>
        }
      />

      {error && (
        <Alert variant="error" icon={TriangleAlert} title="Could not load counters">
          {getErrorMessage(error)}
        </Alert>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Counters" value={totals.total} helper={`${totals.active} active`} icon={MonitorCog} tone="navy" loading={loading} />
        <StatCard label="Open now" value={totals.open} helper="Available and active" icon={CheckCircle2} tone="emerald" loading={loading} />
        <StatCard label="Active calls" value={totals.calls} helper="Tokens at a counter" icon={PhoneCall} tone="royal" loading={loading} />
        <StatCard label="Staff accounts" value={staff.length} helper="Eligible for assignment" icon={UsersRound} tone="amber" loading={loading} />
      </div>

      <Card>
        <CardBody className="grid gap-3 sm:grid-cols-[1.5fr_1fr]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search counters, services or staff…"
              className="input pl-10"
              aria-label="Search counters"
            />
          </div>
          <Select value={serviceFilter} onChange={(event) => setServiceFilter(event.target.value)}>
            <option value="">All services</option>
            {services.map((service) => (
              <option key={service.id} value={service.id}>
                {service.name}
              </option>
            ))}
          </Select>
        </CardBody>
      </Card>

      <DataTable
        columns={columns}
        rows={filtered}
        loading={loading}
        emptyIcon={MonitorCog}
        emptyTitle={search || serviceFilter ? 'No counters match these filters' : 'No counters configured yet'}
        emptyDescription={
          search || serviceFilter
            ? 'Clear the filters to see all counters.'
            : 'Add a counter and assign staff so they can serve customers.'
        }
        emptyAction={
          search || serviceFilter ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setSearch('');
                setServiceFilter('');
              }}
            >
              Clear filters
            </Button>
          ) : (
            <Button size="sm" onClick={openCreate}>
              <Plus className="h-3.5 w-3.5" /> Add counter
            </Button>
          )
        }
      />

      <Modal
        open={formOpen}
        onClose={() => (saving ? null : setFormOpen(false))}
        title={editing ? `Edit ${editing.name}` : 'Add a counter'}
        description="Counters belong to one service and can be opened or closed independently."
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" form="counter-form" loading={saving}>
              {editing ? 'Save changes' : 'Create counter'}
            </Button>
          </>
        }
      >
        <form id="counter-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
          {formError && (
            <Alert variant="error" icon={TriangleAlert} title="Could not save counter">
              {formError}
            </Alert>
          )}
          <Input
            label="Counter name"
            value={form.counterName}
            onChange={(event) => update('counterName', event.target.value)}
            error={errors.counterName}
            placeholder="e.g. Counter 5 — Billing"
            required
          />
          <Select
            label="Service"
            value={form.serviceId}
            onChange={(event) => update('serviceId', event.target.value)}
            error={errors.serviceId}
            required
          >
            <option value="">Select a service</option>
            {services.map((service) => (
              <option key={service.id} value={service.id}>
                {service.name}
              </option>
            ))}
          </Select>
          <div className="space-y-3 rounded-xl border border-slate-200 bg-surface-25 p-3.5">
            <Toggle
              checked={form.isAvailable}
              onChange={(value) => update('isAvailable', value)}
              label="Counter is open"
              description="Open counters can call the next waiting token."
            />
            <div className="border-t border-slate-200 pt-3">
              <Toggle
                checked={form.isActive}
                onChange={(value) => update('isActive', value)}
                label="Counter is active"
                description="Inactive counters cannot be used by staff until reactivated."
              />
            </div>
          </div>
          {editing?.currentToken && (
            <Alert variant="warning" icon={TriangleAlert} title="Active token at this counter">
              Token {editing.currentToken.label} is currently being served here. Complete or skip it
              before changing the service.
            </Alert>
          )}
        </form>
      </Modal>

      <Modal
        open={Boolean(assignTarget)}
        onClose={() => (assignSaving ? null : setAssignTarget(null))}
        title={`Assign staff · ${assignTarget?.name || ''}`}
        description="Select the staff members allowed to serve at this counter."
        footer={
          <>
            <Button variant="secondary" onClick={() => setAssignTarget(null)} disabled={assignSaving}>
              Cancel
            </Button>
            <Button onClick={saveAssignments} loading={assignSaving}>
              Save assignments
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" />
            <input
              type="search"
              value={assignSearch}
              onChange={(event) => setAssignSearch(event.target.value)}
              placeholder="Search staff by name or email…"
              className="input pl-10"
              aria-label="Search staff"
            />
          </div>
          <div className="max-h-72 space-y-1.5 overflow-y-auto rounded-xl border border-slate-200 p-2.5">
            {!filteredStaff.length && (
              <p className="py-6 text-center text-xs text-ink-soft">No staff accounts match your search.</p>
            )}
            {filteredStaff.map((member) => {
              const checked = assignedIds.includes(member.id);
              return (
                <label
                  key={member.id}
                  className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2.5 text-[12px] transition ${
                    checked
                      ? 'border-royal-300 bg-royal-50 text-royal-900'
                      : 'border-slate-200 bg-white text-ink-muted hover:bg-surface-25'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      setAssignedIds((current) =>
                        current.includes(member.id)
                          ? current.filter((id) => id !== member.id)
                          : [...current, member.id],
                      )
                    }
                    className="h-3.5 w-3.5 rounded border-slate-300 text-royal-600 focus:ring-royal-500"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{member.name}</p>
                    <p className="truncate text-[10px] opacity-75">{member.email}</p>
                  </div>
                  {!member.isActive && (
                    <span className="rounded-full bg-red-50 px-2 py-0.5 text-[9px] font-semibold text-red-600">
                      Inactive
                    </span>
                  )}
                </label>
              );
            })}
          </div>
          <p className="text-[11px] text-ink-soft">
            {assignedIds.length} staff member{assignedIds.length === 1 ? '' : 's'} selected. Staff
            can only serve at counters assigned to them.
          </p>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={deleting}
        title={`Delete ${deleteTarget?.name || 'counter'}?`}
        description="Counters referenced by token history cannot be deleted. Deactivate the counter instead to stop new service."
        confirmLabel="Delete counter"
        variant="danger"
      />
    </div>
  );
}
