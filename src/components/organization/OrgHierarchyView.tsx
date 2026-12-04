import React, { useMemo, useState } from 'react';
import { Eye, GitBranch, ShieldCheck } from 'lucide-react';
import {
  getCentralDirector,
  getDisplayEmployeeId,
  getRoleTierLabel,
  getVisibleScopeForActor,
} from '../../organization/logic/organizationService';
import { OrganizationState } from '../../organization/types';
import { AvatarSwatch } from './AvatarSwatch';

interface OrgHierarchyViewProps {
  orgState: OrganizationState;
  onOpenEmployeeProfile: (employeeId: string) => void;
}

export const OrgHierarchyView: React.FC<OrgHierarchyViewProps> = ({
  orgState,
  onOpenEmployeeProfile,
}) => {
  const centralDirector = getCentralDirector(orgState);
  const managers = orgState.employees.filter((e) => e.roleTier === 'division_manager');

  const [scopeActorId, setScopeActorId] = useState<string>(centralDirector?.id ?? orgState.owner.id);

  const scopePreview = useMemo(
    () => getVisibleScopeForActor(orgState, scopeActorId),
    [orgState, scopeActorId],
  );

  const visibleEmpIds = useMemo(
    () => new Set(scopePreview.visibleEmployees.map((e) => e.id)),
    [scopePreview],
  );

  return (
    <div className="space-y-5">
      {/* Interactive Role Visibility & Reporting Scope Inspector */}
      <div className="rounded-xl border border-[#dfd4c0] bg-[#faf4e8] p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <Eye className="mt-0.5 h-4 w-4 shrink-0 text-[#5c8d6d]" aria-hidden="true" />
            <div>
              <div className="text-xs font-bold text-[#3b332b]">Role Scope &amp; Visibility Preview</div>
              <div className="mt-0.5 text-xs text-[#5c5146]">{scopePreview.scopeSummary}</div>
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs shrink-0">
            <span className="font-medium text-[#6e6357] whitespace-nowrap">Preview As:</span>
            <select
              value={scopeActorId}
              onChange={(e) => setScopeActorId(e.target.value)}
              className="rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-2.5 py-1.5 text-xs font-medium text-[#3b332b] focus:border-[#5c8d6d] focus:outline-none"
            >
              <option value={orgState.owner.id}>Owner · {orgState.owner.name}</option>
              {centralDirector && (
                <option value={centralDirector.id}>Direktur Pusat · {centralDirector.name}</option>
              )}
              {managers.map((m) => {
                const divName = orgState.divisions.find((d) => d.id === m.divisionId)?.code ?? 'DIV';
                return (
                  <option key={m.id} value={m.id}>
                    Manager ({divName}) · {m.name}
                  </option>
                );
              })}
            </select>
          </label>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-[#e7decb] pt-2.5 text-xs text-[#6e6357] tabular-nums">
          <span>
            <strong className="text-[#3b332b]">Scope:</strong> {scopePreview.scopeTitle}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Divisions Visible: <strong className="text-[#3b332b]">{scopePreview.visibleDivisions.length}</strong> /{' '}
            {orgState.divisions.length}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Staff Visible: <strong className="text-[#3b332b]">{scopePreview.visibleEmployees.length}</strong> /{' '}
            {orgState.employees.length}
          </span>
          {scopePreview.canCommunicateWithCentralDirector && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-[#5c8d6d]">Direct line to Central Director</span>
            </>
          )}
        </div>
      </div>

      {/* Tier 1: Owner */}
      <div className="flex flex-col items-center">
        <div className="w-full max-w-md rounded-xl border border-[#d99d73] bg-[#fffcf5] p-4 text-center shadow-xs">
          <div className="flex items-center justify-center gap-1.5 text-xs font-medium text-[#c87653]">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Tier 1 · Final Decision &amp; Approval Authority</span>
          </div>
          <div className="mt-1 text-base font-bold text-[#3b332b]">{orgState.owner.name}</div>
          <div className="text-xs text-[#6e6357]">{orgState.owner.title}</div>
          <div className="mt-2 border-t border-[#ece3d2] pt-2 text-[11px] text-[#5c5146]">
            Product Approval &rarr; Content Production &nbsp;·&nbsp; Writing Approval &rarr; Publication
          </div>
        </div>

        <div className="h-5 w-px bg-[#cbbba2]" aria-hidden="true" />

        {/* Tier 2: Sole Central Director */}
        {centralDirector && (
          <button
            type="button"
            onClick={() => onOpenEmployeeProfile(centralDirector.id)}
            className={`w-full max-w-md rounded-xl border p-4 text-left transition-colors hover:border-[#5c8d6d] ${
              visibleEmpIds.has(centralDirector.id)
                ? 'border-[#8eb897] bg-[#fffcf5]'
                : 'border-[#dfd4c0] bg-[#faf4e8]/60 opacity-50'
            }`}
          >
            <div className="flex items-center gap-3">
              <AvatarSwatch
                name={centralDirector.name}
                appearance={centralDirector.appearance}
                outfit={centralDirector.outfit}
                size="md"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2 text-xs text-[#5c8d6d]">
                  <span className="font-semibold">Tier 2 · Sole {getRoleTierLabel('central_director')}</span>
                  <span className="text-[#6e6357]">All Divisions</span>
                </div>
                <div className="mt-0.5 truncate text-sm font-bold text-[#3b332b]">{centralDirector.name}</div>
                <div className="truncate text-xs text-[#6e6357]">
                  {centralDirector.title} · ID: <span className="font-mono">{getDisplayEmployeeId(centralDirector)}</span>
                </div>
              </div>
            </div>
          </button>
        )}

        <div className="h-5 w-px bg-[#cbbba2]" aria-hidden="true" />
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#6e6357]">
          <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Reports &amp; Oversight Across {orgState.divisions.length} Divisions</span>
        </div>
        <div className="mt-3 h-px w-full bg-[#dfd4c0]" aria-hidden="true" />
      </div>

      {/* Tier 3 & 4: Multi-Division Columns -> Division Manager -> Division Employees */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        {orgState.divisions.map((div) => {
          const manager = orgState.employees.find((e) => e.id === div.managerId);
          const staff = orgState.employees.filter(
            (e) => e.divisionId === div.id && e.roleTier === 'employee',
          );
          const divVisible = scopePreview.visibleDivisions.some((d) => d.id === div.id);

          return (
            <div
              key={div.id}
              className={`flex flex-col rounded-xl border p-4 transition-opacity ${
                divVisible ? 'border-[#dfd4c0] bg-[#fffcf5]' : 'border-[#e6dece] bg-[#faf4e8]/50 opacity-45'
              }`}
            >
              <div className="flex items-center justify-between gap-2 border-b border-[#ece3d2] pb-2.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm"
                      style={{ backgroundColor: div.accentColor }}
                    />
                    <span className="font-mono text-[11px] font-semibold text-[#6e6357]">{div.code}</span>
                    <span className="truncate text-xs font-bold text-[#3b332b]">{div.name}</span>
                  </div>
                </div>
                <span className={`text-[11px] font-medium shrink-0 ${div.isActive ? 'text-[#4c7f5d]' : 'text-[#9e9182]'}`}>
                  {div.isActive ? 'Active' : 'Inactive'}
                </span>
              </div>

              {/* Tier 3: Division Manager */}
              <div className="mt-3">
                <div className="mb-1.5 text-[11px] font-medium text-[#6e6357]">Tier 3 · Manager Divisi</div>
                {manager ? (
                  <button
                    type="button"
                    onClick={() => onOpenEmployeeProfile(manager.id)}
                    className={`flex w-full items-center gap-2.5 rounded-lg border border-[#dfd4c0] bg-[#faf4e8] p-2.5 text-left transition-colors hover:border-[#5c8d6d] ${
                      !manager.isActive ? 'opacity-60' : ''
                    }`}
                  >
                    <AvatarSwatch
                      name={manager.name}
                      appearance={manager.appearance}
                      outfit={manager.outfit}
                      size="sm"
                      inactive={!manager.isActive}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-bold text-[#3b332b]">{manager.name}</div>
                      <div className="truncate text-[11px] text-[#6e6357]">
                        {manager.title} {!manager.isActive ? '· Inactive' : ''}
                      </div>
                    </div>
                  </button>
                ) : (
                  <div className="rounded-lg border border-dashed border-[#dfd4c0] px-3 py-2.5 text-xs text-[#8d8072]">
                    No manager assigned (reports to Direktur Pusat)
                  </div>
                )}
              </div>

              {/* Tier 4: Division Employees */}
              <div className="mt-3 flex-1">
                <div className="mb-1.5 text-[11px] font-medium text-[#6e6357]">
                  Tier 4 · Karyawan ({staff.length})
                </div>
                {staff.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-[#ece3d2] px-3 py-2 text-[11px] text-[#9e9182]">
                    No additional staff in this division.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {staff.map((emp) => (
                      <button
                        key={emp.id}
                        type="button"
                        onClick={() => onOpenEmployeeProfile(emp.id)}
                        className={`flex w-full items-center gap-2.5 rounded-lg border border-[#ece3d2] bg-[#fffcf5] p-2 text-left transition-colors hover:border-[#5c8d6d] hover:bg-[#faf4e8] ${
                          !emp.isActive ? 'opacity-60' : ''
                        }`}
                      >
                        <AvatarSwatch
                          name={emp.name}
                          appearance={emp.appearance}
                          outfit={emp.outfit}
                          size="sm"
                          inactive={!emp.isActive}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-semibold text-[#3b332b]">{emp.name}</div>
                          <div className="truncate text-[11px] text-[#6e6357]">
                            {emp.title} {!emp.isActive ? '· Inactive' : ''}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
