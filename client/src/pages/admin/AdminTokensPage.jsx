import { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  FilterX,
  RefreshCw,
  Search,
  Ticket,
  TriangleAlert,
} from 'lucide-react';
import { Card, CardBody } from '../../components/ui/Card.jsx';
import Button from '../../components/ui/Button.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Pagination from '../../components/ui/Pagination.jsx';
import { Input, Select } from '../../components/ui/Input.jsx';
import { StatusBadge } from '../../components/ui/Badge.jsx';
import { Alert, PageHeader } from '../../components/ui/Common.jsx';
import TokenDetailModal from '../../components/domain/TokenDetailModal.jsx';
import { api, getErrorMessage } from '../../lib/api.js';
import { useLiveData } from '../../hooks/useLiveData.js';
import { useSearchParams } from 'react-router-dom';
import { formatDateTime } from '../../lib/format.js';

const STATUSES = ['WAITING', 'CALLED', 'COMPLETED', 'CANCELLED', 'SKIPPED'];

export default function AdminTokensPage() {
  const [searchParams] = useSearchParams();
  const initialService = searchParams.get('serviceId') || '';
  const [status, setStatus] = useState('');
  const [serviceId, setServiceId] = useState(initialService);
  const [date, setDate] = useState('');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [selectedToken, setSelectedToken] = useState(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [search]);

  const loader = async () => {
    const [tokensResponse, servicesResponse] = await Promise.all([
      api.get('/admin/tokens', {
        params: {
          page,
          limit: 20,
          ...(status ? { status } : {}),
          ...(serviceId ? { serviceId } : {}),
          ...(date ? { date } : {}),
          ...(debouncedSearch ? { search: debouncedSearch } : {}),
        },
      }),
      api.get('/admin/services'),
    ]);
    return {
      tokens: tokensResponse.data.data,
      services: servicesResponse.data.data.services,
    };
  };

  const { data, loading, refreshing, error, refresh, reload } = useLiveData(loader, [
    page,
    status,
    serviceId,
    date,
    debouncedSearch,
  ]);

  const services = data?.services || [];
  const tokens = data?.tokens?.items || [];
  const pagination = data?.tokens?.pagination;

  const hasFilters = Boolean(status || serviceId || date || search);

  const columns = useMemo(
    () => [
      {
        key: 'token',
        label: 'Token',
        render: (row) => (
          <div>
            <p className="font-semibold text-ink">{row.label}</p>
            <p className="text-[11px] text-ink-soft">{row.service.name}</p>
          </div>
        ),
      },
      {
        key: 'customer',
        label: 'Customer',
        render: (row) => (
          <div>
            <p className="text-[13px] font-medium text-ink">{row.customer.name}</p>
            <p className="text-[11px] text-ink-soft">{row.customer.email}</p>
          </div>
        ),
      },
      { key: 'status', label: 'Status', render: (row) => <StatusBadge status={row.status} /> },
      {
        key: 'generated',
        label: 'Generated',
        render: (row) => <span className="text-[12px] text-ink-muted">{formatDateTime(row.createdAt)}</span>,
      },
      {
        key: 'counter',
        label: 'Counter',
        render: (row) => (
          <div>
            <p className="text-[12px] text-ink-muted">{row.counter?.name || '—'}</p>
            {row.calledBy && <p className="text-[10px] text-ink-faint">by {row.calledBy.name}</p>}
          </div>
        ),
      },
      {
        key: 'actions',
        label: '',
        headerClassName: 'text-right',
        className: 'text-right',
        render: (row) => (
          <Button variant="ghost" size="xs" onClick={() => setSelectedToken(row.id)}>
            Details
          </Button>
        ),
      },
    ],
    [],
  );

  function clearFilters() {
    setStatus('');
    setServiceId('');
    setDate('');
    setSearch('');
    setDebouncedSearch('');
    setPage(1);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Token registry"
        title="All tokens"
        description="Search every token by label, customer, service or date, and inspect the full status timeline."
        actions={
          <Button variant="secondary" onClick={refresh} loading={refreshing}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        }
      />

      {error && (
        <Alert variant="error" icon={TriangleAlert} title="Could not load tokens">
          {getErrorMessage(error)}
        </Alert>
      )}

      <Card>
        <CardBody className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[1.4fr_0.9fr_0.9fr_0.8fr_auto]">
          <Input
            label="Search"
            placeholder="Token, customer name, email or phone"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            leftIcon={<Search className="h-4 w-4" />}
          />
          <Select
            label="Status"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
          >
            <option value="">All statuses</option>
            {STATUSES.map((item) => (
              <option key={item} value={item}>
                {item.charAt(0) + item.slice(1).toLowerCase()}
              </option>
            ))}
          </Select>
          <Select
            label="Service"
            value={serviceId}
            onChange={(event) => {
              setServiceId(event.target.value);
              setPage(1);
            }}
          >
            <option value="">All services</option>
            {services.map((service) => (
              <option key={service.id} value={service.id}>
                {service.name}
              </option>
            ))}
          </Select>
          <Input
            label="Queue date"
            type="date"
            value={date}
            onChange={(event) => {
              setDate(event.target.value);
              setPage(1);
            }}
            leftIcon={<CalendarDays className="h-4 w-4" />}
          />
          <div className="flex items-end">
            <Button variant="secondary" className="w-full xl:w-auto" onClick={clearFilters} disabled={!hasFilters}>
              <FilterX className="h-4 w-4" /> Clear
            </Button>
          </div>
        </CardBody>
      </Card>

      <DataTable
        columns={columns}
        rows={tokens}
        loading={loading}
        emptyIcon={Ticket}
        emptyTitle={hasFilters ? 'No tokens match these filters' : 'No tokens generated yet'}
        emptyDescription={
          hasFilters
            ? 'Adjust the filters above to broaden your search.'
            : 'Tokens will appear here as soon as customers generate them.'
        }
        emptyAction={
          hasFilters ? (
            <Button variant="secondary" size="sm" onClick={clearFilters}>
              Clear filters
            </Button>
          ) : null
        }
      />

      {!loading && tokens.length > 0 && pagination && (
        <Pagination
          page={pagination.page}
          totalPages={pagination.totalPages}
          total={pagination.total}
          onChange={setPage}
        />
      )}

      <TokenDetailModal
        open={Boolean(selectedToken)}
        tokenId={selectedToken}
        scope="admin"
        onClose={() => setSelectedToken(null)}
        onChanged={reload}
      />
    </div>
  );
}
