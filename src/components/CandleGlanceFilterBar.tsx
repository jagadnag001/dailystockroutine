import React from 'react';
import type { GlanceFilterKey, GlanceFilterMode } from '../types';
import { GLANCE_FILTER_OPTIONS } from '../engine/glanceFilters';

interface CandleGlanceFilterBarProps {
  activeFilters: GlanceFilterKey[];
  filterMode: GlanceFilterMode;
  counts: Record<GlanceFilterKey, number>;
  totalCount: number;
  matchedCount: number;
  onToggleFilter: (key: GlanceFilterKey | 'all') => void;
  onChangeMode: (mode: GlanceFilterMode) => void;
}

export const CandleGlanceFilterBar: React.FC<CandleGlanceFilterBarProps> = ({
  activeFilters,
  filterMode,
  counts,
  totalCount,
  matchedCount,
  onToggleFilter,
  onChangeMode,
}) => {
  const isAll = activeFilters.length === 0;

  return (
    <div
      className="cg-filter-grp"
      role="group"
      aria-label="CandleGlance setup and relative strength filters"
      data-testid="cg-filter-bar"
    >
      <span className="ctrl-lbl" style={{ marginLeft: 0 }}>
        Filter:
      </span>

      <label
        className={`cg-fchk tone-all${isAll ? ' is-checked' : ''}`}
        title={`Show all ${totalCount} symbols in this basket`}
      >
        <input
          type="checkbox"
          checked={isAll}
          onChange={() => onToggleFilter('all')}
        />
        <span>All</span>
        <span className="cg-fcnt">{totalCount}</span>
      </label>

      {GLANCE_FILTER_OPTIONS.map((opt) => {
        const checked = activeFilters.includes(opt.key);
        const cnt = counts[opt.key] ?? 0;
        return (
          <label
            key={opt.key}
            className={`cg-fchk tone-${opt.tone}${checked ? ' is-checked' : ''}${cnt === 0 && !checked ? ' is-zero' : ''}`}
            title={`${opt.title} (${cnt}/${totalCount})`}
          >
            <input
              type="checkbox"
              checked={checked}
              onChange={() => onToggleFilter(opt.key)}
            />
            <span>{opt.label}</span>
            <span className="cg-fcnt">{cnt}</span>
          </label>
        );
      })}

      {activeFilters.length >= 2 && (
        <div className="cg-fmode" role="group" aria-label="Multi-filter match logic">
          <button
            type="button"
            className={`cg-fmode-btn${filterMode === 'any' ? ' active' : ''}`}
            title="Match stocks satisfying ANY checked filter (OR)"
            onClick={() => onChangeMode('any')}
          >
            Any
          </button>
          <button
            type="button"
            className={`cg-fmode-btn${filterMode === 'all' ? ' active' : ''}`}
            title="Match stocks satisfying ALL checked filters (AND)"
            onClick={() => onChangeMode('all')}
          >
            All
          </button>
        </div>
      )}

      {!isAll && (
        <span className="cg-fmatch" data-testid="cg-filter-match-count">
          {matchedCount}/{totalCount}
        </span>
      )}
    </div>
  );
};
