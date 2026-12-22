/* eslint-disable react/prop-types */
import { useCallback, useEffect, useState } from 'react';
import { getAdminAuditLogByIdRequest, getAdminAuditLogsRequest } from '../../Services/api';
import StitchIcon from '../../assets/icons/StitchIcon';
import {
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  ErrorAlert,
  Input,
  LoadingSpinner,
  Modal,
  Select,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../UI';

const ENTITY_TYPES = ['Admin', 'Role', 'Product', 'Category', 'Coupon', 'ShippingRule', 'Size'];

const formatDateTime = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const formatValuePreview = (val) => {
  if (val === null || val === undefined || val === '') return '—';
  if (typeof val === 'boolean') return val ? 'Yes' : 'No';
  if (Array.isArray(val)) return val.length > 0 ? val.join(', ') : 'None';
  if (typeof val === 'object') {
    if (val.name) return val.name;
    if (val.grant || val.deny) {
      return `grant: ${(val.grant || []).length}, deny: ${(val.deny || []).length}`;
    }
    return Object.entries(val)
      .map(([k, v]) => `${k}: ${String(v)}`)
      .join(', ');
  }
  return String(val);
};

const SnapshotList = ({ title, snapshot }) => {
  if (!snapshot || typeof snapshot !== 'object' || Object.keys(snapshot).length === 0) {
    return null;
  }

  return (
    <div className="rounded-lg border border-border bg-surface p-3.5 space-y-2">
      <p className="type-label-sm text-text-secondary">{title}</p>
      <dl className="space-y-1.5">
        {Object.entries(snapshot).map(([key, val]) => (
          <div key={key} className="flex flex-wrap items-baseline justify-between gap-2">
            <dt className="type-mono-sm text-text-muted">{key}</dt>
            <dd className="type-body-sm text-text-primary text-right break-all">
              {formatValuePreview(val)}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
};

const AuditLogs = () => {
  const [logs, setLogs] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 15, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [entityType, setEntityType] = useState('');
  const [outcome, setOutcome] = useState('');
  const [sortOrder, setSortOrder] = useState('desc');
  const [page, setPage] = useState(1);

  const [selectedLog, setSelectedLog] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await getAdminAuditLogsRequest({
        page,
        limit: 15,
        search,
        entityType,
        outcome,
        sortBy: 'createdAt',
        sortOrder,
      });
      setLogs(Array.isArray(res?.logs) ? res.logs : []);
      if (res?.pagination) {
        setPagination(res.pagination);
      }
    } catch (err) {
      setError(err.message || 'Unable to load audit logs.');
    } finally {
      setLoading(false);
    }
  }, [page, search, entityType, outcome, sortOrder]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const handleViewDetails = async (log) => {
    setSelectedLog(log);
    setDetailLoading(true);
    try {
      const res = await getAdminAuditLogByIdRequest(log._id);
      if (res?.log) {
        setSelectedLog(res.log);
      }
    } catch {
      // Keep initial row data if detail refresh fails
    } finally {
      setDetailLoading(false);
    }
  };

  const resetFilters = () => {
    setSearch('');
    setEntityType('');
    setOutcome('');
    setSortOrder('desc');
    setPage(1);
  };

  const hasFilters = Boolean(search.trim() || entityType || outcome || sortOrder !== 'desc');

  return (
    <div className="space-y-5">
      {/* Header */}
      <section className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="type-headline-md md:type-headline-lg text-text-primary">Audit Logs</h2>
          <p className="mt-0.5 type-body-md text-text-secondary">
            Security and administrative activity history across Marwar Shop.
          </p>
        </div>
        <Button variant="outline" onClick={loadLogs} disabled={loading} className="w-full sm:w-auto">
          Refresh
        </Button>
      </section>

      {/* Main Card */}
      <Card>
        <CardContent className="p-4 sm:p-5 space-y-4">
          {/* Filters */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-12 md:items-center">
            <div className="md:col-span-5">
              <Input
                type="search"
                aria-label="Search audit logs"
                placeholder="Search actor, action, entity, or ID..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                leadingIcon={<StitchIcon name="search" className="h-[16px] w-[16px]" />}
              />
            </div>
            <div className="md:col-span-3">
              <Select
                aria-label="Filter by entity type"
                value={entityType}
                onChange={(e) => {
                  setEntityType(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All Entities</option>
                {ENTITY_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </Select>
            </div>
            <div className="md:col-span-2">
              <Select
                aria-label="Filter by outcome"
                value={outcome}
                onChange={(e) => {
                  setOutcome(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All Outcomes</option>
                <option value="success">Success</option>
                <option value="failure">Failure</option>
              </Select>
            </div>
            <div className="md:col-span-2">
              <Select
                aria-label="Sort by timestamp"
                value={sortOrder}
                onChange={(e) => {
                  setSortOrder(e.target.value);
                  setPage(1);
                }}
              >
                <option value="desc">Newest First</option>
                <option value="asc">Oldest First</option>
              </Select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="type-body-sm text-text-secondary tabular-nums">
              {pagination.total} total {pagination.total === 1 ? 'event' : 'events'}
            </p>
            {hasFilters && (
              <Button variant="ghost" size="sm" onClick={resetFilters}>
                Clear Filters
              </Button>
            )}
          </div>

          {error && (
            <ErrorAlert
              title="Unable to load audit logs"
              message={error}
              onRetry={loadLogs}
              onDismiss={() => setError('')}
            />
          )}

          {loading ? (
            <div className="flex justify-center py-12">
              <LoadingSpinner size="lg" label="Loading audit logs..." />
            </div>
          ) : logs.length === 0 ? (
            <EmptyState
              icon="ri-file-list-3-line"
              title="No audit events found"
              description={
                hasFilters
                  ? 'No audit events match your current search or filters.'
                  : 'Administrative login and mutation events will appear here.'
              }
            />
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Timestamp</TableHead>
                      <TableHead>Actor</TableHead>
                      <TableHead>Action</TableHead>
                      <TableHead>Entity</TableHead>
                      <TableHead>Outcome</TableHead>
                      <TableHead className="text-right">Details</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {logs.map((log) => (
                      <TableRow key={log._id}>
                        <TableCell className="type-body-sm text-text-secondary whitespace-nowrap">
                          {formatDateTime(log.createdAt)}
                        </TableCell>
                        <TableCell className="max-w-[200px]">
                          <p className="truncate type-label-md text-text-primary">
                            {log.actorName || 'System / Unknown'}
                          </p>
                          {log.actorEmail && (
                            <p className="truncate type-body-sm text-text-secondary">
                              {log.actorEmail}
                            </p>
                          )}
                        </TableCell>
                        <TableCell>
                          <span className="type-mono-sm text-text-primary">{log.action}</span>
                        </TableCell>
                        <TableCell className="max-w-[180px]">
                          <p className="type-label-md text-text-primary">{log.entityType}</p>
                          {log.entityId && (
                            <p className="truncate type-mono-sm text-text-muted">{log.entityId}</p>
                          )}
                        </TableCell>
                        <TableCell>
                          <Badge variant={log.outcome === 'success' ? 'success' : 'danger'}>
                            {log.outcome === 'success' ? 'Success' : 'Failure'}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            iconOnly
                            aria-label={`View audit event ${log.action}`}
                            onClick={() => handleViewDetails(log)}
                          >
                            <StitchIcon name="eye" className="h-[16px] w-[16px]" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              {/* Mobile Cards */}
              <div className="space-y-3 md:hidden">
                {logs.map((log) => (
                  <div
                    key={log._id}
                    className="rounded-lg border border-border bg-surface p-4 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate type-mono-sm text-text-primary font-medium">
                          {log.action}
                        </p>
                        <p className="mt-0.5 type-body-sm text-text-secondary">
                          {log.actorName || log.actorEmail || 'Unknown actor'}
                        </p>
                      </div>
                      <Badge variant={log.outcome === 'success' ? 'success' : 'danger'}>
                        {log.outcome === 'success' ? 'Success' : 'Failure'}
                      </Badge>
                    </div>

                    <div className="flex items-center justify-between gap-2 border-t border-border pt-2">
                      <span className="type-body-sm text-text-muted">
                        {log.entityType} · {formatDateTime(log.createdAt)}
                      </span>
                      <Button variant="outline" size="sm" onClick={() => handleViewDetails(log)}>
                        Details
                      </Button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Pagination */}
              {pagination.totalPages > 1 && (
                <div className="flex items-center justify-between border-t border-border pt-4">
                  <p className="type-body-sm text-text-secondary tabular-nums">
                    Page {pagination.page} of {pagination.totalPages}
                  </p>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={pagination.page <= 1 || loading}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      Previous
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={pagination.page >= pagination.totalPages || loading}
                      onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {/* Event Details Modal */}
      <Modal
        isOpen={Boolean(selectedLog)}
        onClose={() => setSelectedLog(null)}
        title="Audit Event Details"
        size="lg"
        footer={
          <Button variant="outline" onClick={() => setSelectedLog(null)}>
            Close
          </Button>
        }
      >
        {selectedLog && (
          <div className="space-y-4">
            {detailLoading && <LoadingSpinner size="sm" label="Refreshing details..." />}

            <dl className="grid grid-cols-1 gap-3 rounded-lg border border-border bg-surface-muted/40 p-4 sm:grid-cols-2">
              <div>
                <dt className="type-label-sm text-text-secondary">Action</dt>
                <dd className="mt-0.5 type-mono-sm text-text-primary">{selectedLog.action}</dd>
              </div>
              <div>
                <dt className="type-label-sm text-text-secondary">Outcome</dt>
                <dd className="mt-0.5">
                  <Badge variant={selectedLog.outcome === 'success' ? 'success' : 'danger'}>
                    {selectedLog.outcome}
                  </Badge>
                </dd>
              </div>
              <div>
                <dt className="type-label-sm text-text-secondary">Actor</dt>
                <dd className="mt-0.5 type-body-sm text-text-primary">
                  {selectedLog.actorName || '—'} ({selectedLog.actorEmail || '—'})
                </dd>
              </div>
              <div>
                <dt className="type-label-sm text-text-secondary">Timestamp</dt>
                <dd className="mt-0.5 type-body-sm text-text-secondary">
                  {formatDateTime(selectedLog.createdAt)}
                </dd>
              </div>
              <div>
                <dt className="type-label-sm text-text-secondary">Entity</dt>
                <dd className="mt-0.5 type-body-sm text-text-primary">
                  {selectedLog.entityType}
                  {selectedLog.entityId ? ` (${selectedLog.entityId})` : ''}
                </dd>
              </div>
              <div>
                <dt className="type-label-sm text-text-secondary">Request ID</dt>
                <dd className="mt-0.5 type-mono-sm text-text-muted break-all">
                  {selectedLog.requestId || '—'}
                </dd>
              </div>
            </dl>

            {Array.isArray(selectedLog.changedFields) && selectedLog.changedFields.length > 0 && (
              <div className="space-y-1.5">
                <p className="type-label-sm text-text-secondary">Changed Fields</p>
                <div className="flex flex-wrap gap-1.5">
                  {selectedLog.changedFields.map((field) => (
                    <Badge key={field} variant="neutral" className="type-mono-sm">
                      {field}
                    </Badge>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <SnapshotList title="Before (Allowlisted)" snapshot={selectedLog.before} />
              <SnapshotList title="After (Allowlisted)" snapshot={selectedLog.after} />
            </div>

            <SnapshotList title="Metadata" snapshot={selectedLog.metadata} />
          </div>
        )}
      </Modal>
    </div>
  );
};

export default AuditLogs;
