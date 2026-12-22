/* eslint-disable react/prop-types */
import { useEffect, useRef } from 'react';
import { Badge } from '../UI';

const GROUP_DESCRIPTIONS = {
  products: 'Catalog items, pricing, SKUs, and variant media',
  categories: 'Top, Parent, Child hierarchy and mega menu visibility',
  coupons: 'Promotional codes, discount rules, and limits',
  shipping: 'Delivery zones, shipping rules, and charges',
  sizes: 'Product size options and catalog attributes',
  reviews: 'Customer review visibility and moderation queue',
  admins: 'Internal staff accounts, role assignments, and status',
  roles: 'Dynamic roles and module-level permissions',
  auditLogs: 'Security audit trail and administrative activity history',
};

const getActionSlot = (key) => {
  const action = String(key || '').split('.')[1] || '';
  if (action === 'view') return 'view';
  if (action === 'create') return 'create';
  if (action === 'update' || action === 'manage') return 'edit';
  if (action === 'delete') return 'delete';
  return 'other';
};

const getShortLabel = (perm) => {
  const action = String(perm.key || '').split('.')[1] || '';
  if (action === 'view') return 'View';
  if (action === 'create') return 'Create';
  if (action === 'update') return 'Edit';
  if (action === 'manage') return 'Manage';
  if (action === 'delete') return 'Delete';
  if (action === 'approve') return 'Approve';
  if (action === 'reject') return 'Reject';
  return perm.label || action;
};

const StyledCheckbox = ({
  checked = false,
  indeterminate = false,
  disabled = false,
  ariaLabel,
  title,
  onChange,
  labelText = '',
}) => {
  const isFilled = checked || indeterminate;

  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={indeterminate ? 'mixed' : checked}
      aria-label={ariaLabel}
      disabled={disabled}
      title={title}
      onMouseDown={(e) => {
        if (e.shiftKey) e.preventDefault();
      }}
      onClick={(e) => {
        if (disabled || !onChange) return;
        onChange(Boolean(e.shiftKey));
      }}
      className={`group inline-flex items-center gap-2 p-1.5 -m-1.5 select-none rounded-[5px] focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface ${
        disabled ? 'cursor-default' : 'cursor-pointer'
      }`}
    >
      <span
        aria-hidden="true"
        className={`inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[5px] border-[1.5px] transition-colors ${
          isFilled
            ? 'border-primary bg-primary text-primary-fg'
            : 'border-border-strong bg-surface group-hover:border-primary/60'
        } ${disabled ? 'opacity-80' : ''}`}
      >
        {indeterminate ? (
          <svg
            viewBox="0 0 16 16"
            className="h-3 w-3"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.8"
            strokeLinecap="round"
          >
            <path d="M3.5 8h9" />
          </svg>
        ) : checked ? (
          <svg
            viewBox="0 0 16 16"
            className="h-3 w-3"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M3.2 8.4l3 3 6.6-6.8" />
          </svg>
        ) : null}
      </span>
      {labelText && (
        <span className="type-body-sm text-text-primary whitespace-nowrap">{labelText}</span>
      )}
    </button>
  );
};

const MatrixCheckbox = ({
  perm,
  checked,
  readOnly,
  disabled,
  onToggle,
  columnKey,
  showLabel = false,
}) => {
  if (!perm) {
    return (
      <span
        className="inline-flex h-5 w-5 items-center justify-center text-text-muted select-none"
        aria-hidden="true"
      >
        —
      </span>
    );
  }

  return (
    <StyledCheckbox
      checked={checked}
      disabled={readOnly || disabled}
      ariaLabel={`${perm.label} (${perm.key})`}
      title={`${perm.key}${perm.description ? ` — ${perm.description}` : ''}`}
      onChange={(isShift) => onToggle(perm.key, columnKey, isShift)}
      labelText={showLabel ? getShortLabel(perm) : ''}
    />
  );
};

const mapGroupSlots = (group) => {
  const perms = group.permissions || [];
  const slots = {
    view: null,
    create: null,
    edit: null,
    delete: null,
    other: [],
  };
  for (const perm of perms) {
    const slot = getActionSlot(perm.key);
    if (slot === 'other') {
      slots.other.push(perm);
    } else if (!slots[slot]) {
      slots[slot] = perm;
    } else {
      slots.other.push(perm);
    }
  }
  return slots;
};

const PermissionMatrix = ({
  groups = [],
  selectedPermissions = [],
  onChange,
  readOnly = false,
  disabled = false,
  roleName = '',
  modeBadge = '',
}) => {
  const anchorsRef = useRef({});
  const shiftPressedRef = useRef(false);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Shift') shiftPressedRef.current = true;
    };
    const handleKeyUp = (e) => {
      if (e.key === 'Shift') shiftPressedRef.current = false;
    };
    const handleBlur = () => {
      shiftPressedRef.current = false;
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, []);

  const selectedSet = new Set(selectedPermissions);
  const allKeys = groups.flatMap((g) => (g.permissions || []).map((p) => p.key));
  const totalCount = allKeys.length;
  const selectedCount = allKeys.filter((key) => selectedSet.has(key)).length;

  const groupSlotsList = groups.map((group) => mapGroupSlots(group));
  const columnKeys = {
    view: groupSlotsList.map((s) => s.view?.key).filter(Boolean),
    create: groupSlotsList.map((s) => s.create?.key).filter(Boolean),
    edit: groupSlotsList.map((s) => s.edit?.key).filter(Boolean),
    delete: groupSlotsList.map((s) => s.delete?.key).filter(Boolean),
    other: groupSlotsList.flatMap((s) => s.other.map((p) => p.key)),
  };

  const applyPermissionKeys = (keys, shouldSelect) => {
    onChange((prev = []) => {
      const next = new Set(prev);
      for (const key of keys) {
        if (shouldSelect) {
          next.add(key);
        } else {
          next.delete(key);
        }
      }
      return Array.from(next);
    });
  };

  const togglePermission = (key, columnKey, isShift = false) => {
    if (readOnly || disabled || !onChange) return;

    const effectiveShift = Boolean(isShift || shiftPressedRef.current);
    const keysInColumn = columnKeys[columnKey] || [];
    const anchor = anchorsRef.current[columnKey];
    const startIdx = anchor ? keysInColumn.indexOf(anchor.key) : -1;
    const endIdx = keysInColumn.indexOf(key);

    if (effectiveShift && anchor && startIdx !== -1 && endIdx !== -1) {
      const [low, high] = startIdx <= endIdx ? [startIdx, endIdx] : [endIdx, startIdx];
      applyPermissionKeys(keysInColumn.slice(low, high + 1), anchor.targetChecked);
      return;
    }

    const nextChecked = !selectedSet.has(key);
    anchorsRef.current[columnKey] = { key, targetChecked: nextChecked };
    applyPermissionKeys([key], nextChecked);
  };

  const setGroupSelection = (group, selectAll, isShift = false) => {
    if (readOnly || disabled || !onChange) return;

    const effectiveShift = Boolean(isShift || shiftPressedRef.current);
    const rowOrder = groups.map((g) => g.group);
    const anchor = anchorsRef.current.__row__;
    const startIdx = anchor ? rowOrder.indexOf(anchor.key) : -1;
    const endIdx = rowOrder.indexOf(group.group);

    if (effectiveShift && anchor && startIdx !== -1 && endIdx !== -1) {
      const [low, high] = startIdx <= endIdx ? [startIdx, endIdx] : [endIdx, startIdx];
      const rangeKeys = groups
        .slice(low, high + 1)
        .flatMap((g) => (g.permissions || []).map((p) => p.key));
      applyPermissionKeys(rangeKeys, anchor.targetChecked);
      return;
    }

    anchorsRef.current.__row__ = { key: group.group, targetChecked: selectAll };
    applyPermissionKeys(
      (group.permissions || []).map((p) => p.key),
      selectAll
    );
  };

  if (groups.length === 0) {
    return (
      <div className="rounded-xl border border-border bg-surface p-6 text-center type-body-sm text-text-secondary">
        No permission groups available.
      </div>
    );
  }

  const hasAnyOtherColumn = groupSlotsList.some((s) => s.other.length > 0);
  const titleText = roleName ? `${roleName} Permissions` : 'Module Permissions';

  return (
    <div className="space-y-4">
      {/* Desktop Matrix Table */}
      <div className="hidden md:block rounded-xl border border-border bg-surface overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <h3 className="truncate type-title-md text-text-primary">{titleText}</h3>
            {modeBadge && <Badge variant="info">{modeBadge}</Badge>}
          </div>
          <p className="type-body-sm text-text-secondary tabular-nums whitespace-nowrap">
            {groups.length} operational modules · {selectedCount} of {totalCount} permissions enabled
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-border bg-surface-muted/40">
                <th className="px-5 py-3 type-label-md text-text-secondary w-[34%]">Module</th>
                <th className="px-3 py-3 text-center type-label-md text-text-secondary">View</th>
                <th className="px-3 py-3 text-center type-label-md text-text-secondary">Create</th>
                <th className="px-3 py-3 text-center type-label-md text-text-secondary">
                  Edit / Manage
                </th>
                <th className="px-3 py-3 text-center type-label-md text-text-secondary">Delete</th>
                {hasAnyOtherColumn && (
                  <th className="px-4 py-3 text-center type-label-md text-text-secondary">
                    Moderation
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {groups.map((group, groupIndex) => {
                const perms = group.permissions || [];
                const slots = groupSlotsList[groupIndex];
                const groupSelected = perms.filter((p) => selectedSet.has(p.key)).length;
                const allSelected = perms.length > 0 && groupSelected === perms.length;
                const someSelected = groupSelected > 0 && groupSelected < perms.length;
                const desc = GROUP_DESCRIPTIONS[group.group] || '';
                const editIsManage = slots.edit?.key?.endsWith('.manage');

                return (
                  <tr
                    key={group.group}
                    className="hover:bg-surface-muted/20 transition-colors"
                  >
                    <td className="px-5 py-4 align-middle">
                      <div className="flex items-center gap-3.5 min-w-0">
                        <StyledCheckbox
                          checked={allSelected}
                          indeterminate={someSelected}
                          disabled={readOnly || disabled}
                          ariaLabel={`Select all ${group.label} permissions`}
                          title={
                            allSelected
                              ? `Clear all ${group.label} permissions`
                              : `Select all ${group.label} permissions`
                          }
                          onChange={(isShift) => setGroupSelection(group, !allSelected, isShift)}
                        />
                        <div className="min-w-0">
                          <p className="type-title-sm text-text-primary">{group.label}</p>
                          {desc && (
                            <p className="mt-0.5 type-body-sm text-text-secondary">{desc}</p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-4 text-center align-middle">
                      <MatrixCheckbox
                        perm={slots.view}
                        checked={slots.view ? selectedSet.has(slots.view.key) : false}
                        readOnly={readOnly}
                        disabled={disabled}
                        onToggle={togglePermission}
                        columnKey="view"
                      />
                    </td>
                    <td className="px-3 py-4 text-center align-middle">
                      <MatrixCheckbox
                        perm={slots.create}
                        checked={slots.create ? selectedSet.has(slots.create.key) : false}
                        readOnly={readOnly}
                        disabled={disabled}
                        onToggle={togglePermission}
                        columnKey="create"
                      />
                    </td>
                    <td className="px-3 py-4 text-center align-middle">
                      <div className="inline-flex flex-col items-center gap-0.5">
                        <MatrixCheckbox
                          perm={slots.edit}
                          checked={slots.edit ? selectedSet.has(slots.edit.key) : false}
                          readOnly={readOnly}
                          disabled={disabled}
                          onToggle={togglePermission}
                          columnKey="edit"
                        />
                        {slots.edit && editIsManage && (
                          <span className="text-[10px] leading-none text-text-muted">Manage</span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-4 text-center align-middle">
                      <MatrixCheckbox
                        perm={slots.delete}
                        checked={slots.delete ? selectedSet.has(slots.delete.key) : false}
                        readOnly={readOnly}
                        disabled={disabled}
                        onToggle={togglePermission}
                        columnKey="delete"
                      />
                    </td>
                    {hasAnyOtherColumn && (
                      <td className="px-4 py-4 text-center align-middle">
                        {slots.other.length > 0 ? (
                          <div className="inline-flex flex-wrap items-center justify-center gap-3">
                            {slots.other.map((perm) => (
                              <MatrixCheckbox
                                key={perm.key}
                                perm={perm}
                                checked={selectedSet.has(perm.key)}
                                readOnly={readOnly}
                                disabled={disabled}
                                onToggle={togglePermission}
                                columnKey="other"
                                showLabel
                              />
                            ))}
                          </div>
                        ) : (
                          <span className="text-text-muted select-none" aria-hidden="true">
                            —
                          </span>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile Stacked Module Cards */}
      <div className="space-y-3 md:hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2">
            <h3 className="type-title-sm text-text-primary">{titleText}</h3>
            {modeBadge && <Badge variant="info">{modeBadge}</Badge>}
          </div>
          <span className="type-body-sm text-text-secondary tabular-nums">
            {selectedCount} / {totalCount} enabled
          </span>
        </div>

        {groups.map((group) => {
          const perms = group.permissions || [];
          const groupSelected = perms.filter((p) => selectedSet.has(p.key)).length;
          const allSelected = perms.length > 0 && groupSelected === perms.length;
          const someSelected = groupSelected > 0 && groupSelected < perms.length;
          const desc = GROUP_DESCRIPTIONS[group.group] || '';

          return (
            <div
              key={group.group}
              className="rounded-xl border border-border bg-surface p-4 space-y-3"
            >
              <div className="flex items-center gap-3 border-b border-border pb-2.5">
                <StyledCheckbox
                  checked={allSelected}
                  indeterminate={someSelected}
                  disabled={readOnly || disabled}
                  ariaLabel={`Select all ${group.label} permissions`}
                  title={
                    allSelected
                      ? `Clear all ${group.label} permissions`
                      : `Select all ${group.label} permissions`
                  }
                  onChange={(isShift) => setGroupSelection(group, !allSelected, isShift)}
                />
                <div className="min-w-0">
                  <h4 className="type-title-sm text-text-primary">{group.label}</h4>
                  {desc && <p className="mt-0.5 type-body-sm text-text-secondary">{desc}</p>}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
                {perms.map((perm) => (
                  <MatrixCheckbox
                    key={perm.key}
                    perm={perm}
                    checked={selectedSet.has(perm.key)}
                    readOnly={readOnly}
                    disabled={disabled}
                    onToggle={togglePermission}
                    columnKey={getActionSlot(perm.key)}
                    showLabel
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default PermissionMatrix;
