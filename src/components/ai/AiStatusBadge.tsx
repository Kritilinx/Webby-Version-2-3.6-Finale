import React from 'react';
import { AiEmployeeStatus, AiProviderErrorCode } from '../../ai/types';

const STATUS_STYLES: Record<
  AiEmployeeStatus,
  { label: string; bg: string; border: string; text: string }
> = {
  idle: {
    label: 'Active / Ready',
    bg: 'bg-[#eef7f0]',
    border: 'border-[#b9d6c1]',
    text: 'text-[#255b38]',
  },
  thinking: {
    label: 'AI Thinking',
    bg: 'bg-[#fef6dc]',
    border: 'border-[#ebd084]',
    text: 'text-[#7c5008]',
  },
  working: {
    label: 'AI Working',
    bg: 'bg-[#e7f1fb]',
    border: 'border-[#aecae6]',
    text: 'text-[#1c4b75]',
  },
  waiting_quota: {
    label: 'Waiting Quota',
    bg: 'bg-[#fdf1e3]',
    border: 'border-[#e6c299]',
    text: 'text-[#874813]',
  },
  failed: {
    label: 'Failed',
    bg: 'bg-[#fdf1ee]',
    border: 'border-[#e8bdb0]',
    text: 'text-[#8d3826]',
  },
  awaiting_review: {
    label: 'Awaiting Review',
    bg: 'bg-[#f0eef9]',
    border: 'border-[#cbc5e6]',
    text: 'text-[#43367a]',
  },
};

export const AiEmployeeStatusBadge: React.FC<{ status?: AiEmployeeStatus }> = ({ status = 'idle' }) => {
  const s = STATUS_STYLES[status];
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${s.bg} ${s.border} ${s.text}`}
    >
      {s.label}
    </span>
  );
};

export function formatAiErrorLabel(code?: AiProviderErrorCode): string {
  if (!code) return 'Unknown error';
  return code.replace(/_/g, ' ');
}

export function formatTimeShort(ts: number | null | undefined): string {
  if (!ts) return '—';
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}
