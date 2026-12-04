import React, { useMemo, useState } from 'react';
import { Crosshair, Pencil, Search, UserPlus } from 'lucide-react';
import {
  getDisplayEmployeeId,
  getEmployeeSupervisorName,
  getRoleTierLabel,
} from '../../organization/logic/organizationService';
import { EmployeeRoleTier, OrganizationState } from '../../organization/types';
import { AvatarSwatch } from './AvatarSwatch';

interface CompanyDirectoryViewProps {
  orgState: OrganizationState;
  onOpenEmployeeProfile: (employeeId: string) => void;
  onEditEmployee: (employeeId: string) => void;
  onCreateEmployee: () => void;
  onFocusIn3D: (employeeId: string) => void;
}

export const CompanyDirectoryView: React.FC<CompanyDirectoryViewProps> = ({
  orgState,
  onOpenEmployeeProfile,
  onEditEmployee,
  onCreateEmployee,
  onFocusIn3D,
}) => {
  const [query, setQuery] = useState('');
  const [divisionFilter, setDivisionFilter] = useState<string>('all');
  const [tierFilter, setTierFilter] = useState<'all' | EmployeeRoleTier>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  const divMap = useMemo(
    () => new Map(orgState.divisions.map((d) => [d.id, d])),
    [orgState.divisions],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return orgState.employees.filter((emp) => {
      if (statusFilter === 'active' && !emp.isActive) return false;
      if (statusFilter === 'inactive' && emp.isActive) return false;
      if (tierFilter !== 'all' && emp.roleTier !== tierFilter) return false;
      if (divisionFilter === 'central' && emp.divisionId !== null) return false;
      if (divisionFilter !== 'all' && divisionFilter !== 'central' && emp.divisionId !== divisionFilter) {
        return false;
      }
      if (!q) return true;
      return (
        emp.name.toLowerCase().includes(q) ||
        getDisplayEmployeeId(emp).toLowerCase().includes(q) ||
        emp.id.toLowerCase().includes(q) ||
        emp.title.toLowerCase().includes(q) ||
        emp.jobDescription.toLowerCase().includes(q) ||
        emp.skills.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [orgState.employees, query, divisionFilter, tierFilter, statusFilter]);

  return (
    <div className="space-y-4">
      {/* Filter & Search Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#dfd4c0] bg-[#faf4e8] p-3.5">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8c7d6b]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name, ID, title, or skill..."
              className="w-full rounded-lg border border-[#dfd4c0] bg-[#fffcf5] py-1.5 pl-8 pr-3 text-xs text-[#3b332b] focus:border-[#5c8d6d] focus:outline-none"
            />
          </div>

          <select
            value={divisionFilter}
            onChange={(e) => setDivisionFilter(e.target.value)}
            aria-label="Filter by division"
            className="rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-2.5 py-1.5 text-xs font-medium text-[#3b332b] focus:border-[#5c8d6d] focus:outline-none"
          >
            <option value="all">All Divisions</option>
            <option value="central">Direktorat Pusat</option>
            {orgState.divisions.map((div) => (
              <option key={div.id} value={div.id}>
                {div.code} · {div.name}
              </option>
            ))}
          </select>

          <select
            value={tierFilter}
            onChange={(e) => setTierFilter(e.target.value as 'all' | EmployeeRoleTier)}
            aria-label="Filter by role tier"
            className="rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-2.5 py-1.5 text-xs font-medium text-[#3b332b] focus:border-[#5c8d6d] focus:outline-none"
          >
            <option value="all">All Role Tiers</option>
            <option value="central_director">Direktur Pusat</option>
            <option value="division_manager">Manager Divisi</option>
            <option value="employee">Karyawan</option>
          </select>

          <div className="inline-flex items-center rounded-lg border border-[#dfd4c0] bg-[#fffcf5] p-0.5">
            {(['all', 'active', 'inactive'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === status
                    ? 'bg-[#3b332b] text-[#fffcf5]'
                    : 'text-[#5c5146] hover:text-[#3b332b]'
                }`}
              >
                {status}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={onCreateEmployee}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#5c8d6d] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#4e7a5d] transition-colors whitespace-nowrap shrink-0"
        >
          <UserPlus className="h-3.5 w-3.5" />
          <span>Add Employee</span>
        </button>
      </div>

      {/* Directory Table */}
      <div className="overflow-hidden rounded-xl border border-[#dfd4c0] bg-[#fffcf5]">
        {filtered.length === 0 ? (
          <div className="p-8 text-center">
            <div className="text-sm font-semibold text-[#3b332b]">No matching employees found</div>
            <p className="mt-1 text-xs text-[#6e6357]">
              Adjust your search filters or add a new employee to the directory.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#ece3d2] bg-[#faf4e8]/65 text-[#6e6357]">
                  <th className="px-4 py-2.5 font-semibold">Employee</th>
                  <th className="px-3 py-2.5 font-semibold">Jabatan &amp; Tier</th>
                  <th className="px-3 py-2.5 font-semibold">Division</th>
                  <th className="px-3 py-2.5 font-semibold">Supervisor</th>
                  <th className="px-3 py-2.5 font-semibold">Key Skills</th>
                  <th className="px-3 py-2.5 font-semibold">Status</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f2eadb]">
                {filtered.map((emp) => {
                  const div = emp.divisionId ? divMap.get(emp.divisionId) : undefined;
                  return (
                    <tr key={emp.id} className="hover:bg-[#faf4e8]/60">
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2.5">
                          <AvatarSwatch
                            name={emp.name}
                            appearance={emp.appearance}
                            outfit={emp.outfit}
                            size="sm"
                            inactive={!emp.isActive}
                          />
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => onOpenEmployeeProfile(emp.id)}
                              className="block truncate font-bold text-[#3b332b] hover:text-[#5c8d6d] hover:underline"
                            >
                              {emp.name}
                            </button>
                            <span className="font-mono text-[11px] text-[#8d8072]">{getDisplayEmployeeId(emp)}</span>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-[#3b332b]">{emp.title}</div>
                        <div className="text-[11px] text-[#6e6357]">{getRoleTierLabel(emp.roleTier)}</div>
                      </td>
                      <td className="px-3 py-2.5">
                        {div ? (
                          <div className="flex items-center gap-1.5 text-[#3b332b]">
                            <span
                              className="inline-block h-2 w-2 shrink-0 rounded-sm"
                              style={{ backgroundColor: div.accentColor }}
                            />
                            <span className="font-medium">{div.name}</span>
                          </div>
                        ) : (
                          <span className="font-medium text-[#5c8d6d]">All Divisions (Central)</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-[#5c5146]">
                        {getEmployeeSupervisorName(orgState, emp)}
                      </td>
                      <td className="px-3 py-2.5 text-[#5c5146]">
                        <div className="max-w-[220px] truncate">{emp.skills.join(' · ')}</div>
                      </td>
                      <td className="px-3 py-2.5 font-medium">
                        <span className={emp.isActive ? 'text-[#4c7f5d]' : 'text-[#9e9182]'}>
                          {emp.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenEmployeeProfile(emp.id)}
                            className="rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1 text-[11px] font-medium text-[#3b332b] hover:bg-[#f2e8d5] whitespace-nowrap shrink-0"
                          >
                            Profile
                          </button>
                          <button
                            type="button"
                            onClick={() => onEditEmployee(emp.id)}
                            title="Edit employee intelligence"
                            className="rounded-lg border border-[#dfd4c0] bg-[#faf4e8] p-1.5 text-[#5c5146] hover:bg-[#f2e8d5] hover:text-[#3b332b]"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                          {emp.isActive && (
                            <button
                              type="button"
                              onClick={() => onFocusIn3D(emp.id)}
                              title="Focus character in 3D Office"
                              className="rounded-lg border border-[#dfd4c0] bg-[#faf4e8] p-1.5 text-[#5c8d6d] hover:bg-[#eef7f0]"
                            >
                              <Crosshair className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
