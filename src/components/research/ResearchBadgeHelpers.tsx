import React from 'react';
import {
  ConfidenceLevel,
  DataProvenance,
  ProductLifecycleStatus,
  TrackedField,
} from '../../research/types';

export const ProvenanceBadge: React.FC<{ provenance: DataProvenance }> = ({ provenance }) => {
  const styles: Record<DataProvenance, { label: string; cls: string }> = {
    verified_fact: {
      label: 'Verified Fact',
      cls: 'border-[#b9d6c1] bg-[#eef7f0] text-[#255b38]',
    },
    user_provided: {
      label: 'User Provided',
      cls: 'border-[#bfd3e6] bg-[#eef5fb] text-[#22507a]',
    },
    public_source: {
      label: 'Public Source',
      cls: 'border-[#cbe0d0] bg-[#f2faf4] text-[#2f6845]',
    },
    ai_inference: {
      label: 'AI Inference',
      cls: 'border-[#e6c299] bg-[#fdf1e3] text-[#874813]',
    },
    unknown: {
      label: 'Unknown',
      cls: 'border-[#dfd4c0] bg-[#f5efe2] text-[#6e6357]',
    },
  };
  const cfg = styles[provenance];
  return (
    <span
      className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap ${cfg.cls}`}
    >
      {cfg.label}
    </span>
  );
};

export const ProductStatusBadge: React.FC<{ status: ProductLifecycleStatus }> = ({ status }) => {
  const clsMap: Record<ProductLifecycleStatus, string> = {
    Candidate: 'border-[#dfd4c0] bg-[#faf4e8] text-[#5c5146]',
    Researching: 'border-[#bfd3e6] bg-[#eef5fb] text-[#22507a]',
    'Under Review': 'border-[#e6d099] bg-[#fcf6e3] text-[#7a5a11]',
    Recommended: 'border-[#c5d9b5] bg-[#f1f7ec] text-[#356322]',
    'Awaiting Owner Approval': 'border-[#e6b899] bg-[#fdf1e8] text-[#914317]',
    Approved: 'border-[#9ecaa9] bg-[#e5f5ea] text-[#1d5a32]',
    Rejected: 'border-[#e8bdb0] bg-[#fdf1ee] text-[#8d3826]',
    'Revision Requested': 'border-[#e6c299] bg-[#fdf1e3] text-[#874813]',
    Archived: 'border-[#d5ccc0] bg-[#efebe4] text-[#6e6357]',
  };
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${clsMap[status]}`}
    >
      {status}
    </span>
  );
};

export const ConfidenceBadge: React.FC<{ level: ConfidenceLevel; score?: number }> = ({
  level,
  score,
}) => {
  const cls =
    level === 'High'
      ? 'border-[#9ecaa9] bg-[#e5f5ea] text-[#1d5a32]'
      : level === 'Medium'
        ? 'border-[#e6c299] bg-[#fdf1e3] text-[#874813]'
        : 'border-[#e8bdb0] bg-[#fdf1ee] text-[#8d3826]';
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap tabular-nums ${cls}`}
    >
      Confidence: {level}
      {typeof score === 'number' ? ` (${score}%)` : ''}
    </span>
  );
};

export function formatTrackedValue<T>(
  field: TrackedField<T>,
  formatter?: (val: T) => string,
  emptyLabel = 'Tidak tersedia',
): string {
  if (field.value === null || field.value === undefined || field.provenance === 'unknown') {
    return emptyLabel;
  }
  if (formatter) return formatter(field.value);
  if (Array.isArray(field.value)) return field.value.join(', ') || emptyLabel;
  return String(field.value);
}

export function formatTimestampId(ts: number | null | undefined): string {
  if (!ts) return '—';
  return new Date(ts).toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
