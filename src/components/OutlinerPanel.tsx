import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  Folder,
  FolderOpen,
  Group,
  Lock,
  Trash2,
  Ungroup,
  Unlock,
} from 'lucide-react';
import { PartGroup, ScenePart } from '../types/model';

interface OutlinerPanelProps {
  open: boolean;
  width: number;
  onToggleOpen: () => void;
  parts: ScenePart[];
  groups: PartGroup[];
  selectedIds: string[];
  onSelectPart: (id: string, additive: boolean) => void;
  onSelectGroup: (groupId: string) => void;
  onToggleVisible: (id: string) => void;
  onToggleLock: (id: string) => void;
  onRenamePart: (id: string, name: string) => void;
  onToggleGroupCollapse: (groupId: string) => void;
  onAction: (action: string) => void;
}

export const OutlinerPanel: React.FC<OutlinerPanelProps> = ({
  open,
  width,
  onToggleOpen,
  parts,
  groups,
  selectedIds,
  onSelectPart,
  onSelectGroup,
  onToggleVisible,
  onToggleLock,
  onRenamePart,
  onToggleGroupCollapse,
  onAction,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');

  if (!open) {
    return (
      <div
        className="w-9 border-r flex flex-col items-center py-2 shrink-0"
        style={{
          backgroundColor: 'var(--e3d-surface)',
          borderColor: 'var(--e3d-border)',
        }}
      >
        <button
          type="button"
          onClick={onToggleOpen}
          className="p-1.5 rounded hover:opacity-80 cursor-pointer"
          style={{ color: 'var(--e3d-text-muted)' }}
          title="Expand Scene Parts Panel"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
        <span
          className="mt-4 text-[10px] font-semibold tracking-wider"
          style={{ color: 'var(--e3d-text-muted)', writingMode: 'vertical-rl' }}
        >
          Scene ({parts.length})
        </span>
      </div>
    );
  }

  const ungrouped = parts.filter((p) => !p.groupId);
  const hiddenCount = parts.filter((p) => !p.visible).length;
  const hasGroupedSelected = parts.some((p) => selectedIds.includes(p.id) && p.groupId !== null);

  const renderPartRow = (part: ScenePart, indented = false) => {
    const selIndex = selectedIds.indexOf(part.id);
    const isSelected = selIndex !== -1;

    return (
      <div
        key={part.id}
        onClick={(e) => onSelectPart(part.id, e.shiftKey || e.ctrlKey || e.metaKey)}
        onDoubleClick={() => {
          setEditingId(part.id);
          setDraftName(part.name);
        }}
        className={`group flex items-center justify-between gap-1.5 py-1.5 pr-2 rounded-md text-xs cursor-pointer transition-colors ${
          indented ? 'pl-6' : 'pl-2'
        }`}
        style={{
          boxShadow: isSelected ? 'inset 3px 0 var(--e3d-accent)' : 'none',
          backgroundColor: isSelected ? 'color-mix(in srgb, var(--e3d-accent) 13%, var(--e3d-surface))' : 'transparent',
          color: part.visible ? 'var(--e3d-text)' : 'var(--e3d-text-muted)',
          outlineOffset: '2px',
        }}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <span
            className="w-2.5 h-2.5 rounded-sm shrink-0 border"
            style={{
              backgroundColor: part.color,
              borderColor: 'rgba(255,255,255,0.2)',
              opacity: part.visible ? 1 : 0.35,
            }}
          />
          {editingId === part.id ? (
            <input
              type="text"
              value={draftName}
              autoFocus
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => setDraftName(e.target.value)}
              onBlur={() => {
                onRenamePart(part.id, draftName.trim() || part.name);
                setEditingId(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  onRenamePart(part.id, draftName.trim() || part.name);
                  setEditingId(null);
                } else if (e.key === 'Escape') {
                  setEditingId(null);
                }
              }}
              className="w-full px-1 py-0.5 text-xs rounded border outline-none"
              style={{
                backgroundColor: 'var(--e3d-surface)',
                borderColor: 'var(--e3d-accent)',
                color: 'var(--e3d-text)',
              }}
            />
          ) : (
            <span className={`truncate ${!part.visible ? 'line-through opacity-60' : ''}`}>
              {part.name}
            </span>
          )}
          {selectedIds.length > 1 && isSelected && (
            <span
              className="text-[10px] font-mono shrink-0"
              style={{ color: selIndex === 0 ? 'var(--e3d-accent)' : 'var(--e3d-accent-secondary)' }}
              title={selIndex === 0 ? 'Base target for Boolean Subtract' : 'Cutter / secondary part'}
            >
              {selIndex === 0 ? '#1 Base' : `#${selIndex + 1}`}
            </span>
          )}
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleLock(part.id);
            }}
            className={`p-1 rounded transition-opacity cursor-pointer ${
              part.locked ? 'opacity-100' : 'opacity-0 group-hover:opacity-70'
            }`}
            style={{ color: part.locked ? 'var(--e3d-accent)' : 'var(--e3d-text-muted)' }}
            title={part.locked ? 'Unlock Part' : 'Lock Part'}
          >
            {part.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleVisible(part.id);
            }}
            className={`p-1 rounded transition-opacity cursor-pointer ${
              !part.visible ? 'opacity-100' : 'opacity-65 group-hover:opacity-100'
            }`}
            style={{ color: part.visible ? 'var(--e3d-text-muted)' : 'var(--e3d-accent)' }}
            title={part.visible ? 'Hide Part (H)' : 'Show Part (H)'}
          >
            {part.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>
    );
  };

  return (
    <aside
      className="border-r flex flex-col shrink-0 select-none"
      style={{
        width: `${width}px`,
        backgroundColor: 'var(--e3d-surface)',
        borderColor: 'var(--e3d-border)',
      }}
    >
      {/* Header */}
      <div
        className="h-9 px-3 flex items-center justify-between border-b shrink-0"
        style={{ borderColor: 'var(--e3d-border)' }}
      >
        <div className="flex items-center gap-1.5 text-xs font-semibold">
          <span>Scene Parts</span>
          <span className="font-mono text-[11px]" style={{ color: 'var(--e3d-text-muted)' }}>
            · {parts.length}
          </span>
        </div>
        <button
          type="button"
          onClick={onToggleOpen}
          className="p-1 rounded hover:opacity-80 cursor-pointer"
          style={{ color: 'var(--e3d-text-muted)' }}
          title="Collapse Panel"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
      </div>

      {/* Part & Group List */}
      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {parts.length === 0 && (
          <div className="px-2 py-8 text-center text-xs" style={{ color: 'var(--e3d-text-muted)' }}>
            Build plate is empty. Add a primitive or import an STL, OBJ, or 3MF model.
          </div>
        )}

        {/* Groups */}
        {groups.map((grp) => {
          const children = parts.filter((p) => p.groupId === grp.id);
          if (children.length === 0) return null;
          return (
            <div key={grp.id} className="space-y-0.5">
              <div
                onClick={() => onSelectGroup(grp.id)}
                className="flex items-center justify-between gap-1.5 px-1.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors"
                style={{ color: 'var(--e3d-text)' }}
                onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'var(--e3d-surface-2)')}
                onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleGroupCollapse(grp.id);
                    }}
                    className="p-0.5 cursor-pointer"
                    style={{ color: 'var(--e3d-text-muted)' }}
                  >
                    {grp.collapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                  {grp.collapsed ? (
                    <Folder className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--e3d-accent)' }} />
                  ) : (
                    <FolderOpen className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--e3d-accent)' }} />
                  )}
                  <span className="truncate">{grp.name}</span>
                </div>
                <span className="text-[10px] font-mono pr-1" style={{ color: 'var(--e3d-text-muted)' }}>
                  {children.length}
                </span>
              </div>
              {!grp.collapsed && children.map((c) => renderPartRow(c, true))}
            </div>
          );
        })}

        {/* Ungrouped Parts */}
        {ungrouped.map((p) => renderPartRow(p, false))}
      </div>

      {/* Multi-select Boolean Tip */}
      {selectedIds.length >= 2 && (
        <div
          className="px-3 py-1.5 border-t text-[11px]"
          style={{
            borderColor: 'var(--e3d-border)',
            backgroundColor: 'var(--e3d-surface-2)',
            color: 'var(--e3d-text-muted)',
          }}
        >
          {selectedIds.length} selected · Ready for Union, Subtract (#1 − #2), Intersect, or Group.
        </div>
      )}

      {/* Quick Outliner Footer Actions */}
      <div
        className="p-2 border-t flex items-center justify-between gap-1 shrink-0"
        style={{ borderColor: 'var(--e3d-border)' }}
      >
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={selectedIds.length < 2}
            onClick={() => onAction('edit:group')}
            className="p-1.5 rounded border transition-colors disabled:opacity-35 cursor-pointer"
            style={{
              backgroundColor: 'var(--e3d-surface-2)',
              borderColor: 'var(--e3d-border)',
              color: 'var(--e3d-text)',
            }}
            title="Group Selected (Ctrl+G)"
          >
            <Group className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={!hasGroupedSelected}
            onClick={() => onAction('edit:ungroup')}
            className="p-1.5 rounded border transition-colors disabled:opacity-35 cursor-pointer"
            style={{
              backgroundColor: 'var(--e3d-surface-2)',
              borderColor: 'var(--e3d-border)',
              color: 'var(--e3d-text)',
            }}
            title="Ungroup (Ctrl+Shift+G)"
          >
            <Ungroup className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={selectedIds.length === 0}
            onClick={() => onAction('edit:duplicate')}
            className="p-1.5 rounded border transition-colors disabled:opacity-35 cursor-pointer"
            style={{
              backgroundColor: 'var(--e3d-surface-2)',
              borderColor: 'var(--e3d-border)',
              color: 'var(--e3d-text)',
            }}
            title="Duplicate (Ctrl+D)"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          {hiddenCount > 0 && (
            <button
              type="button"
              onClick={() => onAction('edit:show-all')}
              className="px-2 py-1 text-[11px] rounded border transition-colors cursor-pointer"
              style={{
                backgroundColor: 'var(--e3d-surface-2)',
                borderColor: 'var(--e3d-border)',
                color: 'var(--e3d-accent)',
              }}
              title="Show All Hidden Parts"
            >
              Show {hiddenCount}
            </button>
          )}
        </div>

        <button
          type="button"
          disabled={selectedIds.length === 0}
          onClick={() => onAction('edit:delete')}
          className="p-1.5 rounded border transition-colors disabled:opacity-35 cursor-pointer text-red-500"
          style={{
            backgroundColor: 'var(--e3d-surface-2)',
            borderColor: 'var(--e3d-border)',
          }}
          title="Delete Selected (Del)"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </aside>
  );
};
