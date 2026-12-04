import React, { useState } from 'react';
import { ArrowLeftRight, Crosshair, Pencil, Power, ShieldCheck } from 'lucide-react';
import {
  getDirectReports,
  getDisplayEmployeeId,
  getEmployeeSupervisorName,
  getRoleTierLabel,
  getVisibleScopeForActor,
} from '../../organization/logic/organizationService';
import { OrganizationState } from '../../organization/types';
import { AvatarSwatch } from './AvatarSwatch';

interface EmployeeProfileViewProps {
  orgState: OrganizationState;
  employeeId: string | null;
  onSelectEmployee: (employeeId: string) => void;
  onEditEmployee: (employeeId: string) => void;
  onMoveDivision: (employeeId: string, targetDivisionId: string) => { ok: boolean; error?: string };
  onToggleActive: (employeeId: string) => { ok: boolean; error?: string };
  onFocusIn3D: (employeeId: string) => void;
}

export const EmployeeProfileView: React.FC<EmployeeProfileViewProps> = ({
  orgState,
  employeeId,
  onSelectEmployee,
  onEditEmployee,
  onMoveDivision,
  onToggleActive,
  onFocusIn3D,
}) => {
  const employee =
    orgState.employees.find((e) => e.id === employeeId) ?? orgState.employees[0];
  const [targetDivId, setTargetDivId] = useState(employee?.divisionId ?? orgState.divisions[0]?.id ?? '');
  const [feedback, setFeedback] = useState<string | null>(null);

  if (!employee) {
    return (
      <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-8 text-center text-xs text-[#6e6357]">
        No employee record selected.
      </div>
    );
  }

  const division = employee.divisionId
    ? orgState.divisions.find((d) => d.id === employee.divisionId)
    : undefined;
  const supervisorLabel = getEmployeeSupervisorName(orgState, employee);
  const directReports = getDirectReports(orgState, employee.id);
  const roleScope = getVisibleScopeForActor(orgState, employee.id);

  return (
    <div className="space-y-5">
      {/* Quick Member Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-4 py-2.5">
        <div className="flex items-center gap-2 text-xs">
          <span className="font-semibold text-[#6e6357]">Inspecting Profile:</span>
          <select
            value={employee.id}
            onChange={(e) => {
              const next = orgState.employees.find((item) => item.id === e.target.value);
              setFeedback(null);
              if (next?.divisionId) setTargetDivId(next.divisionId);
              onSelectEmployee(e.target.value);
            }}
            className="rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-2.5 py-1 text-xs font-semibold text-[#3b332b]"
          >
            {orgState.employees.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name} — {e.title}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onEditEmployee(employee.id)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-3 py-1.5 text-xs font-medium text-[#3b332b] hover:bg-[#f2e8d5] whitespace-nowrap shrink-0"
          >
            <Pencil className="h-3.5 w-3.5" />
            <span>Edit Intelligence</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const res = onToggleActive(employee.id);
              if (!res.ok) setFeedback(res.error ?? 'Action not allowed.');
              else setFeedback(null);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-3 py-1.5 text-xs font-medium text-[#3b332b] hover:bg-[#f2e8d5] whitespace-nowrap shrink-0"
          >
            <Power className="h-3.5 w-3.5" />
            <span>{employee.isActive ? 'Deactivate' : 'Activate'}</span>
          </button>
          {employee.isActive && (
            <button
              type="button"
              onClick={() => onFocusIn3D(employee.id)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#5c8d6d] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4e7a5d] whitespace-nowrap shrink-0"
            >
              <Crosshair className="h-3.5 w-3.5" />
              <span>Locate in 3D Office</span>
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div className="rounded-lg border border-[#e8bdb0] bg-[#fdf1ee] px-3 py-2 text-xs font-medium text-[#8d3826]">
          {feedback}
        </div>
      )}

      {/* Main Profile Sheet */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left Identity Column */}
        <div className="space-y-4 rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-5 lg:col-span-5">
          <div className="flex items-start gap-4">
            <AvatarSwatch
              name={employee.name}
              appearance={employee.appearance}
              outfit={employee.outfit}
              size="lg"
              inactive={!employee.isActive}
            />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-medium text-[#6e6357]">
                {getRoleTierLabel(employee.roleTier)} ·{' '}
                <span className={employee.isActive ? 'text-[#4c7f5d]' : 'text-[#9e9182]'}>
                  {employee.isActive ? 'Active' : 'Inactive'}
                </span>
              </div>
              <h2 className="mt-0.5 text-lg font-bold text-[#3b332b]">{employee.name}</h2>
              <div className="text-xs font-semibold text-[#5c5146]">{employee.title}</div>
              <div className="mt-1 font-mono text-[11px] text-[#8d8072]">ID: {getDisplayEmployeeId(employee)}</div>
            </div>
          </div>

          <div className="space-y-2 border-t border-[#ece3d2] pt-3 text-xs">
            <div className="flex justify-between gap-2">
              <span className="text-[#6e6357]">Division</span>
              <span className="font-semibold text-[#3b332b]">
                {division ? `${division.code} · ${division.name}` : 'All Divisions (Direktorat Pusat)'}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#6e6357]">Direct Supervisor</span>
              <span className="text-right font-semibold text-[#3b332b]">{supervisorLabel}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#6e6357]">Personality</span>
              <span className="font-semibold text-[#3b332b]">{employee.personalityLabel}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#6e6357]">Communication</span>
              <span className="text-right font-medium text-[#3b332b]">{employee.communicationStyle}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#6e6357]">3D Visual Outfit</span>
              <span className="font-medium text-[#3b332b]">{employee.outfit.label}</span>
            </div>
          </div>

          {employee.roleTier !== 'central_director' && (
            <div className="border-t border-[#ece3d2] pt-3 text-xs">
              <div className="mb-1.5 font-semibold text-[#3b332b]">Transfer to Another Division</div>
              <div className="flex items-center gap-2">
                <select
                  value={targetDivId || employee.divisionId || ''}
                  onChange={(e) => setTargetDivId(e.target.value)}
                  className="flex-1 rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1.5 text-xs text-[#3b332b]"
                >
                  {orgState.divisions.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.code} · {d.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    const divToMove = targetDivId || orgState.divisions[0]?.id;
                    if (!divToMove) return;
                    const res = onMoveDivision(employee.id, divToMove);
                    if (!res.ok) setFeedback(res.error ?? 'Failed to transfer.');
                    else setFeedback(null);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1.5 text-xs font-semibold text-[#3b332b] hover:bg-[#f2e8d5] whitespace-nowrap shrink-0"
                >
                  <ArrowLeftRight className="h-3 w-3" />
                  <span>Move</span>
                </button>
              </div>
            </div>
          )}

          {/* Direct Reports */}
          <div className="border-t border-[#ece3d2] pt-3 text-xs">
            <div className="mb-2 font-semibold text-[#3b332b]">Direct Reports ({directReports.length})</div>
            {directReports.length === 0 ? (
              <div className="text-[#8d8072]">No direct subordinates.</div>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {directReports.map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => onSelectEmployee(sub.id)}
                    className="rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1 text-[11px] font-medium text-[#3b332b] hover:bg-[#f2e8d5]"
                  >
                    {sub.name} · {sub.title}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Intelligence Dossier Column */}
        <div className="space-y-4 rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-5 lg:col-span-7">
          <div>
            <h3 className="text-xs font-bold text-[#6e6357]">Job Description</h3>
            <p className="mt-1 text-xs leading-relaxed text-[#3b332b]">{employee.jobDescription}</p>
          </div>

          <div className="border-t border-[#ece3d2] pt-3">
            <h3 className="text-xs font-bold text-[#6e6357]">Skills (Keahlian)</h3>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-semibold text-[#3b332b]">
              {employee.skills.map((skill, idx) => (
                <React.Fragment key={skill}>
                  {idx > 0 && <span className="text-[#b8ab99]">·</span>}
                  <span>{skill}</span>
                </React.Fragment>
              ))}
            </div>
          </div>

          <div className="border-t border-[#ece3d2] pt-3">
            <h3 className="text-xs font-bold text-[#6e6357]">Core Responsibilities</h3>
            <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-[#3b332b]">
              {employee.responsibilities.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl border border-[#dfd4c0] bg-[#faf4e8] p-4">
            <div className="text-xs font-bold text-[#3b332b]">Unique Work Instructions (AI Directive)</div>
            <p className="mt-1.5 text-xs leading-relaxed text-[#4f453b]">{employee.workInstructions}</p>
          </div>

          <div className="rounded-xl border border-[#ece3d2] bg-[#faf4e8]/60 p-4">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#3b332b]">
              <ShieldCheck className="h-3.5 w-3.5 text-[#5c8d6d]" />
              <span>Organizational Visibility &amp; Authority Scope</span>
            </div>
            <div className="mt-1 text-xs font-semibold text-[#5c8d6d]">{roleScope.scopeTitle}</div>
            <p className="mt-0.5 text-xs text-[#5c5146]">{roleScope.scopeSummary}</p>
          </div>
        </div>
      </div>
    </div>
  );
};
