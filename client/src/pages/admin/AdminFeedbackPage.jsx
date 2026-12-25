import { useEffect, useState } from 'react';
import {
  FilterX,
  MessageSquareText,
  RefreshCw,
  Search,
  ShieldCheck,
  Star,
  TriangleAlert,
} from 'lucide-react';
import { Card, CardBody, CardHeader } from '../../components/ui/Card.jsx';
import Button from '../../components/ui/Button.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Pagination from '../../components/ui/Pagination.jsx';
import { Input, Select } from '../../components/ui/Input.jsx';
import { Alert, PageHeader } from '../../components/ui/Common.jsx';
import StatCard from '../../components/ui/StatCard.jsx';
import { StarRating } from '../../components/domain/TokenFeedback.jsx';
import { api, getErrorMessage } from '../../lib/api.js';
import { useLiveData } from '../../hooks/useLiveData.js';
import { formatDateTime } from '../../lib/format.js';

const RATING_OPTIONS = [
  { value: '', label: 'All ratings' },
  { value: '5', label: '5 stars' },
  { value: '4', label: '4 stars' },
  { value: '3', label: '3 stars' },
  { value: '2', label: '2 stars' },
  { value: '1', label: '1 star' },
];

export default function AdminFeedbackPage() {
  const [page, setPage] = useState(1);
  const [rating, setRating] = useState('');
  const [serviceId, setServiceId] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [services, setServices] = useState([]);

  useEffect(() => {
    let active = true;
    api
      .get('/public/services')
      .then((response) => {
        if (active) setServices(response.data.data.services || []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const loader = () =>
    api
      .get('/admin/feedback', {
        params: {
          page,
          limit: 15,
          ...(rating ? { rating } : {}),
          ...(serviceId ? { serviceId } : {}),
          ...(search ? { search } : {}),
        },
      })
      .then((response) => response.data.data);

  const { data, loading, refreshing, error, refresh } = useLiveData(loader, [
    page,
    rating,
    serviceId,
    search,
  ]);

  const items = data?.items || [];
  const summary = data?.summary || { total: 0, averageRating: 0, distribution: [] };
  const distribution = summary.distribution || [];
  const pagination = data?.pagination;
  const hasFilters = Boolean(rating || serviceId || search);
  const maxDistribution = Math.max(1, ...distribution.map((entry) => entry.count));

  function clearFilters() {
    setRating('');
    setServiceId('');
    setSearchInput('');
    setSearch('');
    setPage(1);
  }

  const columns = [
    {
      key: 'token',
      label: 'Token / service',
      render: (row) => (
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-royal-50 text-[10px] font-bold text-royal-700">
            {row.service?.prefix || 'QE'}
          </span>
          <div className="min-w-0">
            <p className="font-semibold text-ink">{row.tokenLabel}</p>
            <p className="truncate text-[11px] text-ink-soft">{row.service?.name || '—'}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'customer',
      label: 'Customer',
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate text-[13px] font-medium text-ink">{row.customer?.name || '—'}</p>
          <p className="truncate text-[11px] text-ink-soft">{row.customer?.email || ''}</p>
        </div>
      ),
    },
    {
      key: 'rating',
      label: 'Rating',
      render: (row) => (
        <div className="flex items-center gap-2">
          <StarRating value={row.rating} size="sm" />
          <span className="text-[12px] font-semibold text-ink">{row.rating}/5</span>
        </div>
      ),
    },
    {
      key: 'comment',
      label: 'Comment',
      render: (row) => (
        <p className="max-w-[320px] whitespace-pre-line text-[12px] leading-5 text-ink-muted">
          {row.comment || <span className="text-ink-faint">No comment</span>}
        </p>
      ),
    },
    {
      key: 'submitted',
      label: 'Submitted',
      render: (row) => (
        <span className="whitespace-nowrap text-[12px] text-ink-soft">
          {formatDateTime(row.createdAt)}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Customer voice"
        title="Feedback monitoring"
        description="Review 1–5 star ratings and optional comments submitted by customers after completed service."
        actions={
          <Button variant="secondary" onClick={refresh} loading={refreshing}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        }
      />

      {error && (
        <Alert variant="error" icon={TriangleAlert} title="Feedback unavailable">
          {getErrorMessage(error)}
        </Alert>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total reviews"
          value={summary.total ?? 0}
          helper="One per completed token"
          icon={MessageSquareText}
          tone="royal"
          loading={loading}
        />
        <StatCard
          label="Average rating"
          value={summary.total ? `${summary.averageRating} / 5` : '—'}
          helper="Across all feedback"
          icon={Star}
          tone="amber"
          loading={loading}
        />
        <StatCard
          label="5-star reviews"
          value={distribution.find((entry) => entry.rating === 5)?.count ?? 0}
          helper="Highest satisfaction"
          icon={ShieldCheck}
          tone="emerald"
          loading={loading}
        />
        <StatCard
          label="Ratings 1–2"
          value={
            (distribution.find((entry) => entry.rating === 1)?.count ?? 0) +
            (distribution.find((entry) => entry.rating === 2)?.count ?? 0)
          }
          helper="Needs follow-up"
          icon={TriangleAlert}
          tone="navy"
          loading={loading}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_1.6fr]">
        <Card>
          <CardHeader
            icon={Star}
            title="Rating distribution"
            description="All submitted customer ratings."
          />
          <CardBody className="space-y-3">
            {loading && <div className="skeleton h-40 w-full" />}
            {!loading &&
              [5, 4, 3, 2, 1].map((star) => {
                const entry = distribution.find((row) => row.rating === star);
                const count = entry?.count ?? 0;
                return (
                  <div key={star} className="flex items-center gap-3">
                    <span className="flex w-12 items-center gap-1 text-xs font-medium text-ink-muted">
                      {star}
                      <Star className="h-3 w-3 fill-amber-400 text-amber-500" aria-hidden="true" />
                    </span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-amber-400"
                        style={{ width: `${Math.round((count / maxDistribution) * 100)}%` }}
                      />
                    </div>
                    <span className="w-8 text-right text-xs font-semibold text-ink">{count}</span>
                  </div>
                );
              })}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            icon={MessageSquareText}
            title="Filter reviews"
            description="Narrow feedback by rating, service or customer keyword."
          />
          <CardBody className="space-y-4">
            <form
              className="grid gap-3 sm:grid-cols-[1.4fr_1fr_1fr_auto] sm:items-end"
              onSubmit={(event) => {
                event.preventDefault();
                setSearch(searchInput.trim());
                setPage(1);
              }}
            >
              <Input
                label="Search"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Token, customer, comment…"
                maxLength={100}
              />
              <Select
                label="Rating"
                value={rating}
                onChange={(event) => {
                  setRating(event.target.value);
                  setPage(1);
                }}
              >
                {RATING_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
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
              <Button type="submit" variant="secondary" className="sm:mb-[1px]">
                <Search className="h-4 w-4" /> Apply
              </Button>
            </form>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
              <p className="text-[11px] text-ink-soft">
                {pagination
                  ? `${pagination.total} feedback record${pagination.total === 1 ? '' : 's'} match the current filters.`
                  : 'Loading feedback…'}
              </p>
              {hasFilters && (
                <Button variant="ghost" size="xs" onClick={clearFilters}>
                  <FilterX className="h-3.5 w-3.5" /> Clear filters
                </Button>
              )}
            </div>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader
          icon={MessageSquareText}
          title="Recent feedback"
          description="Newest submissions first."
        />
        <CardBody className="p-0 sm:p-0">
          <DataTable
            columns={columns}
            rows={items}
            loading={loading}
            rowKey={(row) => row.id}
            emptyIcon={MessageSquareText}
            emptyTitle={hasFilters ? 'No matching feedback' : 'No feedback yet'}
            emptyDescription={
              hasFilters
                ? 'Try clearing a filter or searching for another keyword.'
                : 'Customers can rate completed tokens from their token history.'
            }
            emptyAction={
              hasFilters ? (
                <Button variant="secondary" size="sm" onClick={clearFilters}>
                  Clear filters
                </Button>
              ) : null
            }
            className="rounded-none border-0 shadow-none"
          />
        </CardBody>
      </Card>

      {!loading && items.length > 0 && (
        <Pagination
          page={pagination?.page || 1}
          totalPages={pagination?.totalPages || 1}
          total={pagination?.total}
          onChange={(nextPage) => {
            setPage(nextPage);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />
      )}
    </div>
  );
}
