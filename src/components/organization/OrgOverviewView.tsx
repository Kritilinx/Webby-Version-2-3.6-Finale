import React, { useEffect, useState } from 'react';
import { Check, Lock, ShieldCheck, Building2, ArrowRight } from 'lucide-react';
import {
  getCentralDirector,
  getDirectReports,
  getDisplayEmployeeId,
} from '../../organization/logic/organizationService';
import { Division, EmployeeRecord, OrganizationState } from '../../organization/types';
import { AvatarSwatch } from './AvatarSwatch';

interface OrgOverviewViewProps {
  orgState: OrganizationState;
  onUpdateCompanyAndOwner: (
    companyPatch: { name: string; tagline: string; description: string },
    ownerPatch: { name: string; title: string; decisionMandate: string },
  ) => { ok: boolean; error?: string };
  onOpenEmployeeProfile: (employeeId: string) => void;
  onOpenDivisions: () => void;
  onOpenHierarchy: () => void;
}

export const OrgOverviewView: React.FC<OrgOverviewViewProps> = ({
  orgState,
  onUpdateCompanyAndOwner,
  onOpenEmployeeProfile,
  onOpenDivisions,
  onOpenHierarchy,
}) => {
  const [companyName, setCompanyName] = useState(orgState.company.name);
  const [tagline, setTagline] = useState(orgState.company.tagline);
  const [description, setDescription] = useState(orgState.company.description);
  const [ownerName, setOwnerName] = useState(orgState.owner.name);
  const [ownerTitle, setOwnerTitle] = useState(orgState.owner.title);
  const [ownerMandate, setOwnerMandate] = useState(orgState.owner.decisionMandate);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setCompanyName(orgState.company.name);
    setTagline(orgState.company.tagline);
    setDescription(orgState.company.description);
    setOwnerName(orgState.owner.name);
    setOwnerTitle(orgState.owner.title);
    setOwnerMandate(orgState.owner.decisionMandate);
  }, [orgState]);

  const centralDirector: EmployeeRecord | undefined = getCentralDirector(orgState);
  const activeDivisions = orgState.divisions.filter((d) => d.isActive).length;
  const activeEmployees = orgState.employees.filter((e) => e.isActive).length;
  const inactiveEmployees = orgState.employees.length - activeEmployees;
  const managerCount = orgState.employees.filter((e) => e.roleTier === 'division_manager').length;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const res = onUpdateCompanyAndOwner(
      { name: companyName, tagline, description },
      { name: ownerName, title: ownerTitle, decisionMandate: ownerMandate },
    );
    setFeedback(
      res.ok
        ? { type: 'ok', text: 'Company identity and Owner governance saved persistently.' }
        : { type: 'err', text: res.error ?? 'Failed to save changes.' },
    );
  };

  const countDivisionStaff = (div: Division) => orgState.employees.filter((e) => e.divisionId === div.id);

  return (
    <div className="space-y-6">
      {/* 4-column KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-4 py-3">
          <div className="text-xs font-medium text-[#6e6357]">Divisions Active</div>
          <div className="mt-1 text-2xl font-bold text-[#3b332b] tabular-nums">
            {activeDivisions}
            <span className="ml-1 text-sm font-normal text-[#6e6357]">/ {orgState.divisions.length}</span>
          </div>
        </div>
        <div className="rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-4 py-3">
          <div className="text-xs font-medium text-[#6e6357]">Direktur Pusat</div>
          <div className="mt-1 text-2xl font-bold text-[#3b332b] tabular-nums">
            {centralDirector ? 1 : 0}
            <span className="ml-1.5 text-xs font-normal text-[#5c8d6d]">Single Central</span>
          </div>
        </div>
        <div className="rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-4 py-3">
          <div className="text-xs font-medium text-[#6e6357]">Active Staff</div>
          <div className="mt-1 text-2xl font-bold text-[#3b332b] tabular-nums">
            {activeEmployees}
            <span className="ml-1.5 text-xs font-normal text-[#6e6357]">({managerCount} Managers)</span>
          </div>
        </div>
        <div className="rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-4 py-3">
          <div className="text-xs font-medium text-[#6e6357]">Inactive Staff</div>
          <div className="mt-1 text-2xl font-bold text-[#3b332b] tabular-nums">{inactiveEmployees}</div>
        </div>
      </div>

      {/* Main 2-column Overview Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Company Identity & Owner Profile Form */}
        <form
          onSubmit={handleSave}
          className="space-y-4 rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-5 lg:col-span-7"
        >
          <div className="flex items-center justify-between gap-2 border-b border-[#ece3d2] pb-3">
            <div className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-[#5c8d6d]" aria-hidden="true" />
              <h3 className="text-sm font-bold text-[#3b332b]">Company &amp; Owner Governance</h3>
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#5c8d6d] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#4e7a5d] transition-colors whitespace-nowrap shrink-0"
            >
              <Check className="h-3.5 w-3.5" />
              <span>Save Overview</span>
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

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block text-xs">
              <span className="font-semibold text-[#3b332b]">Company Name</span>
              <input
                type="text"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-2 text-xs text-[#3b332b] focus:border-[#5c8d6d] focus:outline-none"
              />
            </label>
            <label className="block text-xs">
              <span className="font-semibold text-[#3b332b]">Studio Tagline</span>
              <input
                type="text"
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-2 text-xs text-[#3b332b] focus:border-[#5c8d6d] focus:outline-none"
              />
            </label>
          </div>

          <label className="block text-xs">
            <span className="font-semibold text-[#3b332b]">Company Purpose</span>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-2 text-xs text-[#3b332b] focus:border-[#5c8d6d] focus:outline-none"
            />
          </label>

          <div className="border-t border-[#ece3d2] pt-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block text-xs">
                <span className="font-semibold text-[#3b332b]">Owner Name</span>
                <input
                  type="text"
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-2 text-xs text-[#3b332b] focus:border-[#5c8d6d] focus:outline-none"
                />
              </label>
              <label className="block text-xs">
                <span className="font-semibold text-[#3b332b]">Owner Title</span>
                <input
                  type="text"
                  value={ownerTitle}
                  onChange={(e) => setOwnerTitle(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-2 text-xs text-[#3b332b] focus:border-[#5c8d6d] focus:outline-none"
                />
              </label>
            </div>
            <label className="mt-3 block text-xs">
              <span className="font-semibold text-[#3b332b]">Owner Decision Mandate</span>
              <textarea
                rows={2}
                value={ownerMandate}
                onChange={(e) => setOwnerMandate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-2 text-xs text-[#3b332b] focus:border-[#5c8d6d] focus:outline-none"
              />
            </label>
          </div>
        </form>

        {/* Right: Locked Owner Approval Gates + Central Director Card */}
        <div className="space-y-4 lg:col-span-5">
          <div className="rounded-xl border border-[#dfd4c0] bg-[#faf4e8] p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#c87653]" aria-hidden="true" />
                <h3 className="text-sm font-bold text-[#3b332b]">Owner Final Approval Rules</h3>
              </div>
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#6e6357]">
                <Lock className="h-3 w-3" aria-hidden="true" />
                <span>Enforced</span>
              </span>
            </div>
            <ul className="mt-3 space-y-2.5 text-xs text-[#4f453b]">
              <li className="flex items-start gap-2">
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#5c8d6d]" aria-hidden="true" />
                <span>
                  <strong className="font-semibold text-[#3b332b]">Product Sign-Off:</strong> Owner wajib menyetujui
                  produk sebelum proses produksi konten dimulai.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#5c8d6d]" aria-hidden="true" />
                <span>
                  <strong className="font-semibold text-[#3b332b]">Publication Sign-Off:</strong> Owner wajib
                  menyetujui setiap hasil tulisan sebelum publikasi.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#c87653]" aria-hidden="true" />
                <span>
                  <strong className="font-semibold text-[#3b332b]">No Auto-Publish:</strong> Tidak boleh ada publikasi
                  otomatis tanpa persetujuan eksplisit Owner.
                </span>
              </li>
            </ul>
          </div>

          {centralDirector && (
            <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#6e6357]">Sole Central Director · Company-Wide</span>
                <button
                  type="button"
                  onClick={() => onOpenEmployeeProfile(centralDirector.id)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#5c8d6d] hover:underline whitespace-nowrap shrink-0"
                >
                  <span>View Profile</span>
                  <ArrowRight className="h-3 w-3" />
                </button>
              </div>
              <div className="mt-3 flex items-center gap-3">
                <AvatarSwatch
                  name={centralDirector.name}
                  appearance={centralDirector.appearance}
                  outfit={centralDirector.outfit}
                  size="md"
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-bold text-[#3b332b]">{centralDirector.name}</div>
                  <div className="text-xs text-[#6e6357]">
                    {centralDirector.title} · ID: <span className="font-mono">{getDisplayEmployeeId(centralDirector)}</span> · Reports to {orgState.owner.name}
                  </div>
                </div>
              </div>
              <p className="mt-2.5 text-xs leading-relaxed text-[#5c5146]">{centralDirector.jobDescription}</p>
              <div className="mt-3 flex items-center justify-between border-t border-[#ece3d2] pt-2.5 text-xs text-[#6e6357]">
                <span>Direct Manager Reports: {getDirectReports(orgState, centralDirector.id).length}</span>
                <button
                  type="button"
                  onClick={onOpenHierarchy}
                  className="font-medium text-[#3b332b] hover:underline whitespace-nowrap shrink-0"
                >
                  Open Hierarchy Tree
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Divisions Summary Table */}
      <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-5">
        <div className="flex items-center justify-between gap-2 pb-3">
          <div>
            <h3 className="text-sm font-bold text-[#3b332b]">Divisions Summary</h3>
            <p className="text-xs text-[#6e6357]">
              Multi-division units supervised centrally by {centralDirector?.name ?? 'Direktur Pusat'}.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenDivisions}
            className="rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-1.5 text-xs font-medium text-[#3b332b] hover:bg-[#f2e8d5] transition-colors whitespace-nowrap shrink-0"
          >
            Manage Divisions
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-y border-[#ece3d2] text-[#6e6357]">
                <th className="py-2 pr-3 font-semibold">Code / Division</th>
                <th className="py-2 pr-3 font-semibold">Division Manager</th>
                <th className="py-2 pr-3 font-semibold">Office Zone</th>
                <th className="py-2 pr-3 text-right font-semibold">Staff</th>
                <th className="py-2 text-right font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f2eadb]">
              {orgState.divisions.map((div) => {
                const mgr = orgState.employees.find((e) => e.id === div.managerId);
                const staff = countDivisionStaff(div);
                const activeCount = staff.filter((s) => s.isActive).length;
                return (
                  <tr key={div.id} className="hover:bg-[#faf4e8]/60">
                    <td className="py-2.5 pr-3">
                      <div className="flex items-center gap-2">
                        <span
                          className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm"
                          style={{ backgroundColor: div.accentColor }}
                        />
                        <span className="font-mono text-[11px] font-semibold text-[#6e6357]">{div.code}</span>
                        <span className="font-semibold text-[#3b332b]">{div.name}</span>
                      </div>
                    </td>
                    <td className="py-2.5 pr-3 text-[#4f453b]">
                      {mgr ? (
                        <button
                          type="button"
                          onClick={() => onOpenEmployeeProfile(mgr.id)}
                          className="font-medium text-[#3b332b] hover:text-[#5c8d6d] hover:underline"
                        >
                          {mgr.name}
                        </button>
                      ) : (
                        <span className="text-[#9e9182]">Vacant (Reports to Central Director)</span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 capitalize text-[#6e6357]">{div.zoneId}</td>
                    <td className="py-2.5 pr-3 text-right tabular-nums text-[#3b332b]">
                      {activeCount} / {staff.length}
                    </td>
                    <td className="py-2.5 text-right font-medium">
                      <span className={div.isActive ? 'text-[#4c7f5d]' : 'text-[#9e9182]'}>
                        {div.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
