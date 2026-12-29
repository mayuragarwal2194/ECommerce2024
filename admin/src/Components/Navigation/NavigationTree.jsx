/* eslint-disable react/prop-types */
import { useMemo, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  defaultDropAnimationSideEffects,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import StitchIcon from '../../assets/icons/StitchIcon';
import { Badge, Button } from '../UI';

const dropAnimationConfig = {
  sideEffects: defaultDropAnimationSideEffects({
    styles: {
      active: {
        opacity: '0.45',
      },
    },
  }),
};

const countDescendants = (rootId, byParent) => {
  let total = 0;
  const seen = new Set([String(rootId)]);
  const stack = [...(byParent.get(String(rootId)) || [])];

  while (stack.length > 0) {
    const current = stack.pop();
    const idStr = String(current._id);
    if (seen.has(idStr)) continue;
    seen.add(idStr);
    total += 1;
    (byParent.get(idStr) || []).forEach((child) => stack.push(child));
  }

  return total;
};

const resolveItemTargetText = (item, categoryMap, pageMap) => {
  const cat = item.referenceId ? categoryMap.get(String(item.referenceId)) : null;
  const page = item.referenceId ? pageMap.get(String(item.referenceId)) : null;

  if (item.linkType === 'category') {
    if (!cat) return 'Missing or trashed category';
    return cat.status === 'archived' || cat.isActive === false
      ? `/c/${cat.slug} (Archived — hidden on storefront)`
      : `/c/${cat.slug}`;
  }
  if (item.linkType === 'page' && item.referenceId) {
    if (!page) return 'Missing page';
    return page.status === 'published'
      ? `/pages/${page.slug}`
      : `/pages/${page.slug} (${page.status})`;
  }
  return item.url || '—';
};

const SortableTreeNode = ({
  item,
  parentKey,
  siblingIndex,
  siblingCount,
  depth,
  byParent,
  expandedIds,
  canManage,
  reordering,
  activeId,
  overId,
  activeParentKey,
  siblings,
  categoryMap,
  pageMap,
  linkTypeLabels,
  onToggleExpand,
  onMoveOrder,
  onAddChild,
  onEdit,
  onDelete,
}) => {
  const itemId = String(item._id);
  const children = byParent.get(itemId) || [];
  const hasChildren = children.length > 0;
  const isExpanded = hasChildren && expandedIds.has(itemId);
  const isDraggingThis = activeId === itemId;
  const isSameSiblingGroupDragging = Boolean(activeId) && activeParentKey === parentKey;

  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
  } = useSortable({
    id: itemId,
    disabled: !canManage || reordering,
    data: {
      parentKey,
      label: item.label,
      siblingIndex,
      siblingCount,
    },
  });

  const style = {
    transform: CSS.Translate.toString(transform),
    transition,
  };

  let insertionPosition = null;
  if (isSameSiblingGroupDragging && overId === itemId && activeId !== itemId) {
    const activeIndex = siblings.findIndex((s) => String(s._id) === activeId);
    if (activeIndex > -1 && activeIndex !== siblingIndex) {
      insertionPosition = activeIndex > siblingIndex ? 'top' : 'bottom';
    }
  }

  const targetText = resolveItemTargetText(item, categoryMap, pageMap);
  const descendantCount = hasChildren ? countDescendants(itemId, byParent) : 0;

  return (
    <li
      ref={setNodeRef}
      style={style}
      role="treeitem"
      aria-expanded={hasChildren ? isExpanded : undefined}
      aria-level={depth + 1}
      data-item-id={itemId}
      data-parent-key={parentKey}
      className="relative list-none"
    >
      {insertionPosition === 'top' && (
        <div
          className="pointer-events-none absolute -top-[3px] left-2 right-2 z-10 flex items-center"
          aria-hidden="true"
        >
          <span className="h-2 w-2 rounded-full bg-primary" />
          <span className="h-0.5 flex-1 bg-primary" />
        </div>
      )}

      <div
        className={`group flex flex-col gap-2.5 rounded-md border px-3 py-2.5 transition-colors sm:flex-row sm:items-center sm:justify-between ${
          isDraggingThis
            ? 'border-dashed border-primary/60 bg-accent-soft/25 opacity-45'
            : 'border-border bg-surface hover:bg-surface-muted/50'
        }`}
      >
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {canManage && (
            <button
              ref={setActivatorNodeRef}
              type="button"
              {...attributes}
              {...listeners}
              disabled={reordering}
              aria-label={`Reorder ${item.label}`}
              title="Drag to reorder within this level"
              data-drag-handle={itemId}
              className="touch-none inline-flex h-8 w-7 shrink-0 cursor-grab items-center justify-center rounded text-text-muted transition-colors hover:bg-surface-muted hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-40"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                drag_indicator
              </span>
            </button>
          )}

          {hasChildren ? (
            <button
              type="button"
              onClick={() => onToggleExpand(itemId)}
              aria-label={isExpanded ? `Collapse ${item.label}` : `Expand ${item.label}`}
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded text-text-secondary transition-colors hover:bg-surface-muted hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <StitchIcon
                name={isExpanded ? 'expand-more' : 'chevron-right'}
                className="h-4 w-4"
              />
            </button>
          ) : (
            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center text-border-strong" aria-hidden="true">
              <span className="h-1.5 w-1.5 rounded-full bg-current" />
            </span>
          )}

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="truncate type-title-sm text-text-primary">{item.label}</span>
              <Badge variant={item.isActive !== false ? 'success' : 'neutral'} dot>
                {item.isActive !== false ? 'Active' : 'Hidden'}
              </Badge>
              {item.displaySettings?.isMegaMenu && depth === 0 && (
                <Badge variant="neutral">Mega Menu</Badge>
              )}
              {hasChildren && (
                <span className="type-label-sm text-text-muted">
                  ({descendantCount} {descendantCount === 1 ? 'sub-item' : 'sub-items'})
                </span>
              )}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <Badge variant="neutral">{linkTypeLabels[item.linkType] || item.linkType}</Badge>
              <span className="truncate type-mono-sm text-text-secondary">{targetText}</span>
            </div>
          </div>
        </div>

        {canManage && (
          <div className="flex flex-wrap items-center justify-end gap-1 pl-9 sm:pl-0 shrink-0">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onMoveOrder(item, -1)}
              disabled={reordering || siblingIndex === 0}
              aria-label={`Move ${item.label} up`}
              title="Move up"
            >
              ↑
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onMoveOrder(item, 1)}
              disabled={reordering || siblingIndex >= siblingCount - 1}
              aria-label={`Move ${item.label} down`}
              title="Move down"
            >
              ↓
            </Button>
            <Button variant="ghost" size="sm" onClick={() => onAddChild(item._id)}>
              + Child
            </Button>
            <Button variant="ghost" size="sm" onClick={() => onEdit(item)}>
              Edit
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onDelete({ ...item, childCount: descendantCount })}
            >
              Delete
            </Button>
          </div>
        )}
      </div>

      {insertionPosition === 'bottom' && (
        <div
          className="pointer-events-none absolute -bottom-[3px] left-2 right-2 z-10 flex items-center"
          aria-hidden="true"
        >
          <span className="h-2 w-2 rounded-full bg-primary" />
          <span className="h-0.5 flex-1 bg-primary" />
        </div>
      )}

      {hasChildren && isExpanded && (
        <div className="mt-2 ml-3 border-l border-border pl-3 sm:ml-6 sm:pl-4">
          <SortableSiblingList
            parentKey={itemId}
            siblings={children}
            depth={depth + 1}
            byParent={byParent}
            expandedIds={expandedIds}
            canManage={canManage}
            reordering={reordering}
            activeId={activeId}
            overId={overId}
            activeParentKey={activeParentKey}
            categoryMap={categoryMap}
            pageMap={pageMap}
            linkTypeLabels={linkTypeLabels}
            onToggleExpand={onToggleExpand}
            onMoveOrder={onMoveOrder}
            onAddChild={onAddChild}
            onEdit={onEdit}
            onDelete={onDelete}
          />
        </div>
      )}
    </li>
  );
};

const SortableSiblingList = ({
  parentKey,
  siblings,
  depth,
  byParent,
  expandedIds,
  canManage,
  reordering,
  activeId,
  overId,
  activeParentKey,
  categoryMap,
  pageMap,
  linkTypeLabels,
  onToggleExpand,
  onMoveOrder,
  onAddChild,
  onEdit,
  onDelete,
}) => {
  const itemIds = useMemo(() => siblings.map((s) => String(s._id)), [siblings]);
  const isGroupHighlighted = Boolean(activeId) && activeParentKey === parentKey && siblings.length > 1;

  return (
    <SortableContext items={itemIds} strategy={verticalListSortingStrategy}>
      <ul
        role={depth === 0 ? undefined : 'group'}
        className={`space-y-2 rounded-md transition-colors ${
          isGroupHighlighted ? 'bg-surface-muted/35 p-1 -m-1' : ''
        }`}
      >
        {siblings.map((sibling, index) => (
          <SortableTreeNode
            key={String(sibling._id)}
            item={sibling}
            parentKey={parentKey}
            siblingIndex={index}
            siblingCount={siblings.length}
            depth={depth}
            byParent={byParent}
            expandedIds={expandedIds}
            canManage={canManage}
            reordering={reordering}
            activeId={activeId}
            overId={overId}
            activeParentKey={activeParentKey}
            siblings={siblings}
            categoryMap={categoryMap}
            pageMap={pageMap}
            linkTypeLabels={linkTypeLabels}
            onToggleExpand={onToggleExpand}
            onMoveOrder={onMoveOrder}
            onAddChild={onAddChild}
            onEdit={onEdit}
            onDelete={onDelete}
          />
        ))}
      </ul>
    </SortableContext>
  );
};

const NavigationTree = ({
  items,
  byParent,
  expandedIds,
  canManage,
  reordering,
  categoryMap,
  pageMap,
  linkTypeLabels,
  onToggleExpand,
  onMoveOrder,
  onReorderSiblings,
  onAddChild,
  onEdit,
  onDelete,
}) => {
  const [activeId, setActiveId] = useState(null);
  const [overId, setOverId] = useState(null);

  const itemMap = useMemo(
    () => new Map(items.map((item) => [String(item._id), item])),
    [items]
  );

  const rootItems = byParent.get('root') || [];
  const activeItem = activeId ? itemMap.get(activeId) || null : null;
  const activeParentKey = activeItem
    ? activeItem.parent
      ? String(activeItem.parent)
      : 'root'
    : null;

  const sensors = useSensors(
    useSensor(MouseSensor, {
      activationConstraint: { distance: 6 },
    }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 150, tolerance: 5 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  // Enforce sibling-only collisions so pointers moving over other parents/levels cannot target them
  const siblingScopedCollision = (args) => {
    const draggingParentKey = args.active?.data?.current?.parentKey;
    if (!draggingParentKey) {
      return closestCenter(args);
    }
    const siblingContainers = args.droppableContainers.filter(
      (container) => container.data?.current?.parentKey === draggingParentKey
    );
    return closestCenter({
      ...args,
      droppableContainers: siblingContainers,
    });
  };

  const announcements = useMemo(
    () => ({
      onDragStart({ active }) {
        const label = active?.data?.current?.label || 'menu item';
        return `Picked up ${label}. Use up and down arrow keys to reorder within this level, or Escape to cancel.`;
      },
      onDragOver({ active, over }) {
        const label = active?.data?.current?.label || 'menu item';
        if (!over) {
          return `${label} is not over a valid sibling position.`;
        }
        const overIndex = over.data?.current?.siblingIndex;
        const count = over.data?.current?.siblingCount;
        if (typeof overIndex === 'number' && typeof count === 'number') {
          return `${label} is at position ${overIndex + 1} of ${count}.`;
        }
        return `${label} moved.`;
      },
      onDragEnd({ active, over }) {
        const label = active?.data?.current?.label || 'menu item';
        if (!over) {
          return `Reordering cancelled for ${label}.`;
        }
        const overIndex = over.data?.current?.siblingIndex;
        const count = over.data?.current?.siblingCount;
        if (typeof overIndex === 'number' && typeof count === 'number') {
          return `Dropped ${label} at position ${overIndex + 1} of ${count}.`;
        }
        return `Dropped ${label}.`;
      },
      onDragCancel({ active }) {
        const label = active?.data?.current?.label || 'menu item';
        return `Reordering cancelled for ${label}.`;
      },
    }),
    []
  );

  const handleDragStart = (event) => {
    setActiveId(String(event.active.id));
    setOverId(String(event.active.id));
  };

  const handleDragOver = (event) => {
    setOverId(event.over ? String(event.over.id) : null);
  };

  const resetDragState = () => {
    setActiveId(null);
    setOverId(null);
  };

  const handleDragEnd = (event) => {
    const { active, over } = event;
    resetDragState();

    if (!over || String(active.id) === String(over.id)) {
      return;
    }

    const dragged = itemMap.get(String(active.id));
    const target = itemMap.get(String(over.id));
    if (!dragged || !target) return;

    const draggedParentKey = dragged.parent ? String(dragged.parent) : 'root';
    const targetParentKey = target.parent ? String(target.parent) : 'root';
    if (draggedParentKey !== targetParentKey) return;

    const siblings = byParent.get(draggedParentKey) || [];
    const oldIndex = siblings.findIndex((s) => String(s._id) === String(dragged._id));
    const newIndex = siblings.findIndex((s) => String(s._id) === String(target._id));
    if (oldIndex < 0 || newIndex < 0 || oldIndex === newIndex) return;

    const nextOrderedIds = arrayMove(
      siblings.map((s) => String(s._id)),
      oldIndex,
      newIndex
    );

    onReorderSiblings(draggedParentKey === 'root' ? null : draggedParentKey, nextOrderedIds);
  };

  const activeDescendantCount = activeItem ? countDescendants(activeItem._id, byParent) : 0;

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={siblingScopedCollision}
      accessibility={{ announcements }}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
      onDragCancel={resetDragState}
    >
      <div role="tree" aria-label="Navigation menu items" className="p-3 sm:p-4">
        <SortableSiblingList
          parentKey="root"
          siblings={rootItems}
          depth={0}
          byParent={byParent}
          expandedIds={expandedIds}
          canManage={canManage}
          reordering={reordering}
          activeId={activeId}
          overId={overId}
          activeParentKey={activeParentKey}
          categoryMap={categoryMap}
          pageMap={pageMap}
          linkTypeLabels={linkTypeLabels}
          onToggleExpand={onToggleExpand}
          onMoveOrder={onMoveOrder}
          onAddChild={onAddChild}
          onEdit={onEdit}
          onDelete={onDelete}
        />
      </div>

      <DragOverlay dropAnimation={dropAnimationConfig}>
        {activeItem ? (
          <div className="rounded-md border border-primary/50 bg-surface px-3.5 py-2.5 shadow-[var(--theme-shadow-floating)]">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">
                drag_indicator
              </span>
              <span className="type-title-sm text-text-primary">{activeItem.label}</span>
              <Badge variant="neutral">
                {linkTypeLabels[activeItem.linkType] || activeItem.linkType}
              </Badge>
            </div>
            {activeDescendantCount > 0 && (
              <p className="mt-1 pl-6 type-label-sm text-on-accent-soft">
                Moves with {activeDescendantCount}{' '}
                {activeDescendantCount === 1 ? 'nested sub-item' : 'nested sub-items'}
              </p>
            )}
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
};

export default NavigationTree;
