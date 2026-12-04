import React, { useEffect, useState } from 'react';
import { Check, FolderPlus, Power } from 'lucide-react';
import { OFFICE_ZONES, ZoneId } from '../../scene/constants/officeData';
import { DIVISION_COLORS } from '../../organization/data/defaultOrganization';
import { DivisionInput } from '../../organization/logic/organizationService';
import { Division, OrganizationState } from '../../organization/types';

interface DivisionManagementViewProps {
  orgState: OrganizationState;
  onCreateDivision: (input: DivisionInput) => { ok: boolean; error?: string };
  onUpdateDivision: (divisionId: string, patch: Partial<DivisionInput>) => { ok: boolean; error?: string };
  onToggleDivisionActive: (divisionId: string) => { ok: boolean; error?: string };
  onOpenEmployeeProfile: (employeeId: string) => void;
}

export const DivisionManagementView: React.FC<DivisionManagementViewProps> = ({
  orgState,
  onCreateDivision,
  onUpdateDivision,
  onToggleDivisionActive,
  onOpenEmployeeProfile,
}) => {
  const [selectedId, setSelectedId] = useState<string | 'new'>(orgState.divisions[0]?.id ?? 'new');

  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [zoneId, setZoneId] = useState<ZoneId>('workspace');
  const [accentColor, setAccentColor] = useState(DIVISION_COLORS[0]);
  const [managerId, setManagerId] = useState<string>('');
  const [isActive, setIsActive] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const selectedDivision: Division | undefined =
    selectedId === 'new' ? undefined : orgState.divisions.find((d) => d.id === selectedId);

  useEffect(() => {
    if (selectedId === 'new') {
      setName('');
      setCode('');
      setDescription('');
      setZoneId('workspace');
      setAccentColor(DIVISION_COLORS[orgState.divisions.length % DIVISION_COLORS.length]);
      setManagerId('');
      setIsActive(true);
      return;
    }

    const div = orgState.divisions.find((d) => d.id === selectedId);
    if (div) {
      setName(div.name);
      setCode(div.code);
      setDescription(div.description);
      setZoneId(div.zoneId);
      setAccentColor(div.accentColor);
      setManagerId(div.managerId ?? '');
      setIsActive(div.isActive);
    }
  }, [selectedId, orgState.divisions]);

  // Eligible managers: active non-Central-Director employees
  const eligibleManagers = orgState.employees.filter((e) => e.roleTier !== 'central_director');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const payload: DivisionInput = {
      name,
      code,
      description,
      zoneId,
      accentColor,
      managerId: managerId || null,
      isActive,
    };

    if (selectedId === 'new') {
      const res = onCreateDivision(payload);
      if (res.ok) {
        setFeedback({ type: 'ok', text: `Division "${name.trim()}" created and persisted.` });
        setSelectedId('new');
        setName('');
        setCode('');
        setDescription('');
        setManagerId('');
      } else {
        setFeedback({ type: 'err', text: res.error ?? 'Failed to create division.' });
      }
    } else if (selectedDivision) {
      const res = onUpdateDivision(selectedDivision.id, payload);
      setFeedback(
        res.ok
          ? { type: 'ok', text: `Division "${name.trim()}" updated.` }
          : { type: 'err', text: res.error ?? 'Failed to update division.' },
      );
    }
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* Left: Division List */}
      <div className="space-y-3 lg:col-span-5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#3b332b]">Divisions ({orgState.divisions.length})</h3>
            <p className="text-xs text-[#6e6357]">Each division has 1 Manager &amp; reports to Direktur Pusat.</p>
          </div>
          <button
            type="button"
            onClick={() => {
              setFeedback(null);
              setSelectedId('new');
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#5c8d6d] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4e7a5d] transition-colors whitespace-nowrap shrink-0"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            <span>New Division</span>
          </button>
        </div>

        <div className="space-y-2">
          {orgState.divisions.map((div) => {
            const isSelected = selectedId === div.id;
            const mgr = orgState.employees.find((e) => e.id === div.managerId);
            const staffCount = orgState.employees.filter((e) => e.divisionId === div.id).length;

            return (
              <div
                key={div.id}
                className={`rounded-xl border p-3.5 transition-colors ${
                  isSelected
                    ? 'border-[#5c8d6d] bg-[#fffcf5]'
                    : 'border-[#dfd4c0] bg-[#faf4e8]/75 hover:bg-[#fffcf5]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setFeedback(null);
                      setSelectedId(div.id);
                    }}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm"
                        style={{ backgroundColor: div.accentColor }}
                      />
                      <span className="font-mono text-[11px] font-semibold text-[#6e6357]">{div.code}</span>
                      <span className="truncate text-xs font-bold text-[#3b332b]">{div.name}</span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] text-[#6e6357] tabular-nums">
                      <span>Manager: {mgr ? mgr.name : 'Vacant'}</span>
                      <span aria-hidden="true">·</span>
                      <span>{staffCount} Staff</span>
                      <span aria-hidden="true">·</span>
                      <span className={div.isActive ? 'font-medium text-[#4c7f5d]' : 'text-[#9e9182]'}>
                        {div.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const res = onToggleDivisionActive(div.id);
                      if (!res.ok) {
                        setFeedback({ type: 'err', text: res.error ?? 'Cannot toggle division status.' });
                      } else {
                        setFeedback({
                          type: 'ok',
                          text: `${div.name} marked ${div.isActive ? 'Inactive' : 'Active'}.`,
                        });
                      }
                    }}
                    title={div.isActive ? 'Deactivate division' : 'Activate division'}
                    className={`rounded-lg border p-1.5 transition-colors shrink-0 ${
                      div.isActive
                        ? 'border-[#dfd4c0] bg-[#fffcf5] text-[#5c8d6d] hover:bg-[#f2e8d5]'
                        : 'border-[#dfd4c0] bg-[#ebe3d3] text-[#7c6e5e] hover:bg-[#fffcf5]'
                    }`}
                  >
                    <Power className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Right: Division Editor Form */}
      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-5 lg:col-span-7"
      >
        <div className="flex items-center justify-between gap-2 border-b border-[#ece3d2] pb-3">
          <div>
            <h3 className="text-sm font-bold text-[#3b332b]">
              {selectedId === 'new' ? 'Create New Division' : `Edit Division · ${selectedDivision?.name ?? ''}`}
            </h3>
            <p className="text-xs text-[#6e6357]">
              Division-level Directors are disallowed; assign at most one Division Manager.
            </p>
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#5c8d6d] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4e7a5d] transition-colors whitespace-nowrap shrink-0"
          >
            <Check className="h-3.5 w-3.5" />
            <span>{selectedId === 'new' ? 'Create Division' : 'Save Division'}</span>
          </button>
        </div>

        {feedback && (
          <div
            className={`rounded-lg border px-3 py-2 text-xs font-medium ${
              feedback.type === 'ok'
                ? 'border-[#b9d6c1] bg-[#eef7f0] text-[#2f5d3e]'
                : 'border-[#e8bdb0] bg-[#fdf1ee] text-[#8d3826]'
            }`}
          >
            {feedback.text}
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className="block text-xs sm:col-span-2">
            <span className="font-semibold text-[#3b332b]">Division Name</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Product Marketing"
              className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-2 text-xs text-[#3b332b] focus:border-[#5c8d6d] focus:outline-none"
            />
          </label>
          <label className="block text-xs">
            <span className="font-semibold text-[#3b332b]">Short Code</span>
            <input
              type="text"
              maxLength={5}
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="MKT"
              className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-2 font-mono text-xs uppercase text-[#3b332b] focus:border-[#5c8d6d] focus:outline-none"
            />
          </label>
        </div>

        <label className="block text-xs">
          <span className="font-semibold text-[#3b332b]">Description &amp; Scope</span>
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe this division's operational responsibility..."
            className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-2 text-xs text-[#3b332b] focus:border-[#5c8d6d] focus:outline-none"
          />
        </label>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block text-xs">
            <span className="font-semibold text-[#3b332b]">Primary 3D Office Zone</span>
            <select
              value={zoneId}
              onChange={(e) => setZoneId(e.target.value as ZoneId)}
              className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-2 text-xs text-[#3b332b] focus:border-[#5c8d6d] focus:outline-none"
            >
              {OFFICE_ZONES.filter((z) => z.id !== 'director').map((z) => (
                <option key={z.id} value={z.id}>
                  {z.name}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-xs">
            <span className="font-semibold text-[#3b332b]">Division Manager (Max 1)</span>
            <select
              value={managerId}
              onChange={(e) => setManagerId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-2 text-xs text-[#3b332b] focus:border-[#5c8d6d] focus:outline-none"
            >
              <option value="">Vacant (Staff report directly to Central Director)</option>
              {eligibleManagers.map((emp) => {
                const currentDiv = orgState.divisions.find((d) => d.id === emp.divisionId);
                return (
                  <option key={emp.id} value={emp.id}>
                    {emp.name} ({currentDiv?.code ?? 'Unassigned'} · {emp.title})
                  </option>
                );
              })}
            </select>
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#ece3d2] pt-3">
          <div className="flex items-center gap-2 text-xs">
            <span className="font-semibold text-[#3b332b]">Accent Color:</span>
            {DIVISION_COLORS.map((col) => (
              <button
                key={col}
                type="button"
                onClick={() => setAccentColor(col)}
                aria-label={`Select color ${col}`}
                className={`h-6 w-6 rounded-lg border transition-transform ${
                  accentColor === col ? 'scale-110 border-[#3b332b] ring-2 ring-[#3b332b]/20' : 'border-[#dfd4c0]'
                }`}
                style={{ backgroundColor: col }}
              />
            ))}
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[#3b332b]">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-4 w-4 rounded border-[#dfd4c0] accent-[#5c8d6d]"
            />
            <span>Division Active</span>
          </label>
        </div>

        {/* Assigned Staff Preview inside Selected Division */}
        {selectedDivision && (
          <div className="border-t border-[#ece3d2] pt-3">
            <div className="mb-2 text-xs font-semibold text-[#3b332b]">Assigned Members</div>
            <div className="flex flex-wrap gap-2">
              {orgState.employees
                .filter((e) => e.divisionId === selectedDivision.id)
                .map((emp) => (
                  <button
                    key={emp.id}
                    type="button"
                    onClick={() => onOpenEmployeeProfile(emp.id)}
                    className="rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1.5 text-xs text-[#3b332b] hover:bg-[#f2e8d5]"
                  >
                    <span className="font-semibold">{emp.name}</span>
                    <span className="ml-1.5 text-[#6e6357]">
                      · {emp.roleTier === 'division_manager' ? 'Manager' : emp.title}
                    </span>
                  </button>
                ))}
              {orgState.employees.filter((e) => e.divisionId === selectedDivision.id).length === 0 && (
                <span className="text-xs text-[#8d8072]">No staff assigned to this division yet.</span>
              )}
            </div>
          </div>
        )}
      </form>
    </div>
  );
};
