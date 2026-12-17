import { useEffect, useMemo, useState } from 'react';
import {
  BriefcaseBusiness,
  CheckCircle2,
  FilterX,
  Mail,
  MonitorCog,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Search,
  ShieldOff,
  Trash2,
  TriangleAlert,
  UserCheck,
  UserRound,
  UsersRound,
} from 'lucide-react';
import { Card, CardBody } from '../../components/ui/Card.jsx';
import Button from '../../components/ui/Button.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Pagination from '../../components/ui/Pagination.jsx';
import Modal from '../../components/ui/Modal.jsx';
import ConfirmDialog from '../../components/ui/ConfirmDialog.jsx';
import { Input, Select } from '../../components/ui/Input.jsx';
import { Alert, Avatar, PageHeader } from '../../components/ui/Common.jsx';
import StatCard from '../../components/ui/StatCard.jsx';
import { api, getErrorMessage, getFieldErrors } from '../../lib/api.js';
import { useToast } from '../../context/ToastContext.jsx';
import { useLiveData } from '../../hooks/useLiveData.js';
import { formatDate } from '../../lib/format.js';

const EMPTY_FORM = {
  name: '',
  email: '',
  phone: '',
  password: '',
  counterIds: [],
};

export default function AdminUsersPage({ mode = 'CUSTOMER' }) {
  const isStaff = mode === 'STAFF';
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [active, setActive] = useState('');
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [statusActionId, setStatusActionId] = useState(null);

  useEffect(() => {
    setSearch('');
    setDebouncedSearch('');
    setActive('');
    setPage(1);
    setFormOpen(false);
    setEditing(null);
  }, [mode]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [search]);

  const loader = async () => {
    const [usersResponse, countersResponse] = await Promise.all([
      api.get('/admin/users', {
        params: {
          role: mode,
          page,
          limit: 15,
          ...(active ? { active } : {}),
          ...(debouncedSearch ? { search: debouncedSearch } : {}),
        },
      }),
      api.get('/admin/counters'),
    ]);
    return {
      users: usersResponse.data.data,
      counters: countersResponse.data.data.counters,
    };
  };

  const { data, loading, refreshing, error, refresh, reload } = useLiveData(loader, [
    mode,
    page,
    active,
    debouncedSearch,
  ]);

  const users = data?.users?.items || [];
  const summary = data?.users?.summary || {};
  const pagination = data?.users?.pagination;
  const counters = useMemo(() => data?.counters || [], [data]);

  const hasFilters = Boolean(search || active);

  const title = isStaff ? 'Staff accounts' : 'Customer accounts';
  const eyebrow = isStaff ? 'Team management' : 'Customer management';
  const description = isStaff
    ? 'Create staff accounts, assign service counters and control workspace access.'
    : 'Search customer accounts, review token activity and manage account access.';

  function openCreate() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setErrors({});
    setFormError('');
    setFormOpen(true);
  }

  function openEdit(user) {
    setEditing(user);
    setForm({
      name: user.name,
      email: user.email,
      phone: user.phone,
      password: '',
      counterIds: (user.counters || []).map((counter) => counter.id),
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

  function toggleCounter(counterId) {
    setForm((current) => ({
      ...current,
      counterIds: current.counterIds.includes(counterId)
        ? current.counterIds.filter((id) => id !== counterId)
        : [...current.counterIds, counterId],
    }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const nextErrors = {};
    if (form.name.trim().length < 2) nextErrors.name = 'Enter the full name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      nextErrors.email = 'Enter a valid email address.';
    }
    if (form.phone.trim().length < 7) nextErrors.phone = 'Enter a valid phone number.';
    if (!editing) {
      if (
        form.password.length < 8 ||
        !/[A-Za-z]/.test(form.password) ||
        !/[0-9]/.test(form.password)
      ) {
        nextErrors.password = 'At least 8 characters, including a letter and a number.';
      }
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    setSaving(true);
    setFormError('');
    try {
      if (editing) {
        const payload = {
          name: form.name.trim(),
          email: form.email.trim(),
          phone: form.phone.trim(),
          ...(isStaff ? { counterIds: form.counterIds } : {}),
        };
        const response = await api.patch(`/admin/users/${editing.id}`, payload);
        toast.success('Account updated', response.data.message);
      } else {
        const response = await api.post('/admin/users', {
          role: mode,
          name: form.name.trim(),
          email: form.email.trim(),
          phone: form.phone.trim(),
          password: form.password,
          counterIds: isStaff ? form.counterIds : [],
        });
        toast.success('Account created', response.data.message);
      }
      setFormOpen(false);
      reload();
    } catch (saveError) {
      setFormError(getErrorMessage(saveError, 'Unable to save this account.'));
      setErrors(getFieldErrors(saveError));
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(user) {
    setStatusActionId(user.id);
    try {
      const response = await api.patch(`/admin/users/${user.id}`, { isActive: !user.isActive });
      toast.success('Account updated', response.data.message);
      reload();
    } catch (statusError) {
      toast.error('Could not update account', getErrorMessage(statusError));
    } finally {
      setStatusActionId(null);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const response = await api.delete(`/admin/users/${deleteTarget.id}`);
      toast.success('Account deleted', response.data.message);
      setDeleteTarget(null);
      reload();
    } catch (deleteError) {
      toast.error('Could not delete account', getErrorMessage(deleteError));
    } finally {
      setDeleting(false);
    }
  }

  const columns = [
      {
        key: 'user',
        label: isStaff ? 'Staff member' : 'Customer',
        render: (row) => (
          <div className="flex items-center gap-3">
            <Avatar name={row.name} role={row.role} size="sm" />
            <div className="min-w-0">
              <p className="truncate font-semibold text-ink">{row.name}</p>
              <p className="truncate text-[11px] text-ink-soft">{row.email}</p>
            </div>
          </div>
        ),
      },
      {
        key: 'phone',
        label: 'Phone',
        render: (row) => <span className="text-[12px] text-ink-muted">{row.phone}</span>,
      },
      {
        key: 'activity',
        label: isStaff ? 'Served' : 'Tokens',
        render: (row) => (
          <div className="text-[12px]">
            <p className="font-semibold text-ink">{row.tokenCount}</p>
            <p className="text-[10px] text-ink-soft">{row.activeTokenCount} active now</p>
          </div>
        ),
      },
      ...(isStaff
        ? [
            {
              key: 'counters',
              label: 'Counters',
              render: (row) =>
                row.counters?.length ? (
                  <div className="flex max-w-[220px] flex-wrap gap-1">
                    {row.counters.slice(0, 2).map((counter) => (
                      <span
                        key={counter.id}
                        className="rounded-full border border-slate-200 bg-surface-50 px-2 py-0.5 text-[10px] font-medium text-ink-muted"
                      >
                        {counter.name}
                      </span>
                    ))}
                    {row.counters.length > 2 && (
                      <span className="text-[10px] text-ink-faint">+{row.counters.length - 2}</span>
                    )}
                  </div>
                ) : (
                  <span className="text-[11px] text-ink-faint">Unassigned</span>
                ),
            },
          ]
        : []),
      {
        key: 'joined',
        label: 'Joined',
        render: (row) => <span className="text-[12px] text-ink-muted">{formatDate(row.createdAt)}</span>,
      },
      {
        key: 'status',
        label: 'Status',
        render: (row) => (
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
              row.isActive
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : 'border-slate-200 bg-slate-100 text-slate-600'
            }`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${row.isActive ? 'bg-emerald-500' : 'bg-slate-400'}`} />
            {row.isActive ? 'Active' : 'Inactive'}
          </span>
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
              loading={statusActionId === row.id}
              onClick={() => toggleActive(row)}
              aria-label={row.isActive ? `Deactivate ${row.name}` : `Activate ${row.name}`}
              title={row.isActive ? 'Deactivate account' : 'Activate account'}
            >
              {row.isActive ? <ShieldOff className="h-3.5 w-3.5" /> : <UserCheck className="h-3.5 w-3.5" />}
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

  const groupedCounters = useMemo(() => {
    const map = new Map();
    for (const counter of counters) {
      if (!map.has(counter.service.name)) map.set(counter.service.name, []);
      map.get(counter.service.name).push(counter);
    }
    return [...map.entries()];
  }, [counters]);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={eyebrow}
        title={title}
        description={description}
        actions={
          <>
            <Button variant="secondary" onClick={refresh} loading={refreshing}>
              <RefreshCw className="h-4 w-4" /> Refresh
            </Button>
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" /> Add {isStaff ? 'staff' : 'customer'}
            </Button>
          </>
        }
      />

      {error && (
        <Alert variant="error" icon={TriangleAlert} title="Could not load accounts">
          {getErrorMessage(error)}
        </Alert>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label={isStaff ? 'Staff accounts' : 'Customer accounts'}
          value={isStaff ? summary.staff ?? 0 : summary.customers ?? 0}
          helper="All time"
          icon={isStaff ? BriefcaseBusiness : UsersRound}
          tone="navy"
          loading={loading}
        />
        <StatCard
          label={isStaff ? 'Active staff' : 'Active customers'}
          value={isStaff ? summary.activeStaff ?? 0 : summary.activeCustomers ?? 0}
          helper="Can sign in now"
          icon={UserCheck}
          tone="emerald"
          loading={loading}
        />
        <StatCard
          label="On this page"
          value={users.length}
          helper={pagination ? `of ${pagination.total} matches` : 'Loading'}
          icon={UserRound}
          tone="royal"
          loading={loading}
        />
        <StatCard
          label={isStaff ? 'Counters configured' : 'Inactive on page'}
          value={isStaff ? counters.length : users.filter((user) => !user.isActive).length}
          helper={isStaff ? 'Across all services' : 'Accounts without access'}
          icon={isStaff ? MonitorCog : ShieldOff}
          tone={isStaff ? 'amber' : 'slate'}
          loading={loading}
        />
      </div>

      <Card>
        <CardBody className="grid gap-3 sm:grid-cols-[1.6fr_0.8fr_auto]">
          <Input
            label="Search accounts"
            placeholder="Name, email or phone"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            leftIcon={<Search className="h-4 w-4" />}
          />
          <Select
            label="Account status"
            value={active}
            onChange={(event) => {
              setActive(event.target.value);
              setPage(1);
            }}
          >
            <option value="">All accounts</option>
            <option value="true">Active only</option>
            <option value="false">Inactive only</option>
          </Select>
          <div className="flex items-end">
            <Button
              variant="secondary"
              className="w-full"
              onClick={() => {
                setSearch('');
                setActive('');
                setPage(1);
              }}
              disabled={!hasFilters}
            >
              <FilterX className="h-4 w-4" /> Clear
            </Button>
          </div>
        </CardBody>
      </Card>

      <DataTable
        columns={columns}
        rows={users}
        loading={loading}
        emptyIcon={isStaff ? BriefcaseBusiness : UsersRound}
        emptyTitle={hasFilters ? 'No accounts match these filters' : `No ${isStaff ? 'staff' : 'customer'} accounts yet`}
        emptyDescription={
          hasFilters
            ? 'Clear or adjust the filters to see more accounts.'
            : isStaff
              ? 'Create a staff account to give someone access to a counter workspace.'
              : 'Customer accounts will appear here after they register or are created by an administrator.'
        }
        emptyAction={
          hasFilters ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setSearch('');
                setActive('');
              }}
            >
              Clear filters
            </Button>
          ) : (
            <Button size="sm" onClick={openCreate}>
              <Plus className="h-3.5 w-3.5" /> Add {isStaff ? 'staff' : 'customer'}
            </Button>
          )
        }
      />

      {!loading && users.length > 0 && pagination && (
        <Pagination
          page={pagination.page}
          totalPages={pagination.totalPages}
          total={pagination.total}
          onChange={setPage}
        />
      )}

      <Modal
        open={formOpen}
        onClose={() => (saving ? null : setFormOpen(false))}
        title={editing ? `Edit ${editing.name}` : `Add ${isStaff ? 'staff member' : 'customer'}`}
        description={
          editing
            ? 'Update account details, access and counter assignments.'
            : isStaff
              ? 'Create a staff login and optionally assign counters immediately.'
              : 'Create a customer account with a temporary password.'
        }
        size={isStaff ? 'lg' : 'md'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" form="user-form" loading={saving}>
              {editing ? 'Save changes' : 'Create account'}
            </Button>
          </>
        }
      >
        <form id="user-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
          {formError && (
            <Alert variant="error" icon={TriangleAlert} title="Could not save account">
              {formError}
            </Alert>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Full name"
              value={form.name}
              onChange={(event) => update('name', event.target.value)}
              error={errors.name}
              leftIcon={<UserRound className="h-4 w-4" />}
              required
            />
            <Input
              label="Phone number"
              type="tel"
              value={form.phone}
              onChange={(event) => update('phone', event.target.value)}
              error={errors.phone}
              leftIcon={<Phone className="h-4 w-4" />}
              required
            />
          </div>
          <Input
            label="Email address"
            type="email"
            value={form.email}
            onChange={(event) => update('email', event.target.value)}
            error={errors.email}
            leftIcon={<Mail className="h-4 w-4" />}
            required
          />
          {!editing ? (
            <Input
              label="Temporary password"
              type="password"
              value={form.password}
              onChange={(event) => update('password', event.target.value)}
              error={errors.password}
              hint="At least 8 characters, including a letter and a number. Share it securely."
              required
            />
          ) : (
            <p className="rounded-xl border border-slate-200 bg-surface-25 px-3.5 py-2.5 text-[11px] leading-5 text-ink-soft">
              Passwords cannot be viewed. The account holder can change it from their own profile.
            </p>
          )}

          {isStaff && (
            <div>
              <div className="flex items-center justify-between">
                <p className="text-[13px] font-semibold text-ink">Counter assignments</p>
                <span className="text-[11px] text-ink-soft">{form.counterIds.length} selected</span>
              </div>
              <p className="mt-0.5 text-[11px] text-ink-soft">
                Staff can only serve at counters assigned here. You can change this later.
              </p>
              <div className="mt-3 max-h-56 space-y-3 overflow-y-auto rounded-xl border border-slate-200 p-3">
                {!groupedCounters.length && (
                  <p className="py-4 text-center text-xs text-ink-soft">No counters are configured yet.</p>
                )}
                {groupedCounters.map(([serviceName, items]) => (
                  <div key={serviceName}>
                    <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-faint">
                      {serviceName}
                    </p>
                    <div className="grid gap-1.5 sm:grid-cols-2">
                      {items.map((counter) => {
                        const checked = form.counterIds.includes(counter.id);
                        return (
                          <label
                            key={counter.id}
                            className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2 text-[12px] transition ${
                              checked
                                ? 'border-royal-300 bg-royal-50 text-royal-900'
                                : 'border-slate-200 bg-white text-ink-muted hover:bg-surface-25'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleCounter(counter.id)}
                              className="h-3.5 w-3.5 rounded border-slate-300 text-royal-600 focus:ring-royal-500"
                            />
                            <span className="truncate">{counter.name}</span>
                            {counter.isActive ? (
                              <CheckCircle2 className="ml-auto h-3 w-3 shrink-0 text-emerald-500" />
                            ) : (
                              <ShieldOff className="ml-auto h-3 w-3 shrink-0 text-slate-400" />
                            )}
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={deleting}
        title={`Delete ${deleteTarget?.name || 'account'}?`}
        description={
          isStaff
            ? 'Staff with served-token history cannot be deleted; deactivate the account instead. This action cannot be undone.'
            : 'Customers with token history cannot be deleted; deactivate the account instead. This action cannot be undone.'
        }
        confirmLabel="Delete account"
        variant="danger"
      />
    </div>
  );
}
