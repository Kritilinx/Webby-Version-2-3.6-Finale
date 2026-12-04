import React, { useState } from 'react';
import {
  Building2,
  GitBranch,
  Layers,
  RotateCcw,
  UserCheck,
  Users,
  UserCog,
  X,
} from 'lucide-react';
import { DivisionInput, EmployeeInput } from '../../organization/logic/organizationService';
import { OrganizationState } from '../../organization/types';
import { CompanyDirectoryView } from './CompanyDirectoryView';
import { DivisionManagementView } from './DivisionManagementView';
import { EmployeeManagementView } from './EmployeeManagementView';
import { EmployeeProfileView } from './EmployeeProfileView';
import { OrgHierarchyView } from './OrgHierarchyView';
import { OrgOverviewView } from './OrgOverviewView';

export type OrganizationTab =
  | 'overview'
  | 'hierarchy'
  | 'directory'
  | 'divisions'
  | 'employees'
  | 'profile';

interface OrganizationWorkspaceModalProps {
  isOpen: boolean;
  activeTab: OrganizationTab;
  selectedEmployeeId: string | null;
  orgState: OrganizationState;
  onClose: () => void;
  onChangeTab: (tab: OrganizationTab) => void;
  onSelectEmployee: (id: string | null) => void;
  onUpdateCompanyAndOwner: (
    companyPatch: { name: string; tagline: string; description: string },
    ownerPatch: { name: string; title: string; decisionMandate: string },
  ) => { ok: boolean; error?: string };
  onCreateDivision: (input: DivisionInput) => { ok: boolean; error?: string };
  onUpdateDivision: (divisionId: string, patch: Partial<DivisionInput>) => { ok: boolean; error?: string };
  onToggleDivisionActive: (divisionId: string) => { ok: boolean; error?: string };
  onCreateEmployee: (input: EmployeeInput) => { ok: boolean; error?: string };
  onUpdateEmployee: (employeeId: string, input: EmployeeInput) => { ok: boolean; error?: string };
  onMoveDivision: (employeeId: string, targetDivisionId: string) => { ok: boolean; error?: string };
  onToggleEmployeeActive: (employeeId: string) => { ok: boolean; error?: string };
  onResetOrganization: () => void;
  onFocusCharacterIn3D: (employeeId: string) => void;
}

const TABS: { id: OrganizationTab; label: string; icon: React.FC<{ className?: string }> }[] = [
  { id: 'overview', label: 'Overview', icon: Building2 },
  { id: 'hierarchy', label: 'Hierarchy', icon: GitBranch },
  { id: 'directory', label: 'Directory', icon: Users },
  { id: 'divisions', label: 'Divisions', icon: Layers },
  { id: 'employees', label: 'Employees', icon: UserCog },
  { id: 'profile', label: 'Profile', icon: UserCheck },
];

export const OrganizationWorkspaceModal: React.FC<OrganizationWorkspaceModalProps> = ({
  isOpen,
  activeTab,
  selectedEmployeeId,
  orgState,
  onClose,
  onChangeTab,
  onSelectEmployee,
  onUpdateCompanyAndOwner,
  onCreateDivision,
  onUpdateDivision,
  onToggleDivisionActive,
  onCreateEmployee,
  onUpdateEmployee,
  onMoveDivision,
  onToggleEmployeeActive,
  onResetOrganization,
  onFocusCharacterIn3D,
}) => {
  const [confirmReset, setConfirmReset] = useState(false);
  const [editTarget, setEditTarget] = useState<string | 'new' | null>(selectedEmployeeId);

  if (!isOpen) return null;

  const openProfile = (empId: string) => {
    onSelectEmployee(empId);
    onChangeTab('profile');
  };

  const openEditEmployee = (empId: string) => {
    onSelectEmployee(empId);
    setEditTarget(empId);
    onChangeTab('employees');
  };

  const openCreateEmployee = () => {
    setEditTarget('new');
    onChangeTab('employees');
  };

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#2c251e]/35 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Company Organization & Employee Intelligence"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-[#dfd4c0] bg-[#f7f1e4] shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#dfd4c0] bg-[#fffcf5] px-5 py-3.5">
          <div className="min-w-0">
            <h2 className="truncate text-base font-bold text-[#3b332b]">
              {orgState.company.name} — Organization &amp; Intelligence
            </h2>
            <p className="truncate text-xs text-[#6e6357]">
              Owner &rarr; 1 Central Director &rarr; Multi-Division Managers &rarr; Employees · Persistent Local Storage
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {confirmReset ? (
              <div className="inline-flex items-center gap-1.5 rounded-lg border border-[#e8bdb0] bg-[#fdf1ee] px-2.5 py-1 text-xs">
                <span className="font-medium text-[#8d3826]">Reset org defaults?</span>
                <button
                  type="button"
                  onClick={() => {
                    onResetOrganization();
                    setConfirmReset(false);
                  }}
                  className="rounded bg-[#c87653] px-2 py-0.5 font-semibold text-white hover:bg-[#b26241]"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="rounded px-1.5 py-0.5 text-[#5c5146] hover:text-[#3b332b]"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1 rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-3 py-1.5 text-xs font-medium text-[#5c5146] hover:bg-[#f2e8d5] hover:text-[#3b332b] whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset Defaults</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close organization workspace"
              className="rounded-xl border border-[#dfd4c0] bg-[#faf4e8] p-2 text-[#5c5146] hover:bg-[#f2e8d5] hover:text-[#3b332b]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Navigation Tab Bar */}
        <div className="flex items-center gap-1 overflow-x-auto border-b border-[#dfd4c0] bg-[#faf4e8] px-5 py-2">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  if (tab.id === 'employees' && editTarget === null) {
                    setEditTarget(selectedEmployeeId ?? orgState.employees[0]?.id ?? 'new');
                  }
                  onChangeTab(tab.id);
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#3b332b] text-[#fffcf5]'
                    : 'text-[#5c5146] hover:bg-[#f2e8d5] hover:text-[#3b332b]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Scrollable Content Viewport */}
        <div className="flex-1 overflow-y-auto p-5">
          {activeTab === 'overview' && (
            <OrgOverviewView
              orgState={orgState}
              onUpdateCompanyAndOwner={onUpdateCompanyAndOwner}
              onOpenEmployeeProfile={openProfile}
              onOpenDivisions={() => onChangeTab('divisions')}
              onOpenHierarchy={() => onChangeTab('hierarchy')}
            />
          )}

          {activeTab === 'hierarchy' && (
            <OrgHierarchyView
              orgState={orgState}
              onOpenEmployeeProfile={openProfile}
            />
          )}

          {activeTab === 'directory' && (
            <CompanyDirectoryView
              orgState={orgState}
              onOpenEmployeeProfile={openProfile}
              onEditEmployee={openEditEmployee}
              onCreateEmployee={openCreateEmployee}
              onFocusIn3D={(id) => {
                onClose();
                onFocusCharacterIn3D(id);
              }}
            />
          )}

          {activeTab === 'divisions' && (
            <DivisionManagementView
              orgState={orgState}
              onCreateDivision={onCreateDivision}
              onUpdateDivision={onUpdateDivision}
              onToggleDivisionActive={onToggleDivisionActive}
              onOpenEmployeeProfile={openProfile}
            />
          )}

          {activeTab === 'employees' && (
            <EmployeeManagementView
              orgState={orgState}
              initialSelectedEmployeeId={editTarget}
              onCreateEmployee={onCreateEmployee}
              onUpdateEmployee={onUpdateEmployee}
              onMoveDivision={onMoveDivision}
              onToggleActive={onToggleEmployeeActive}
              onOpenEmployeeProfile={openProfile}
            />
          )}

          {activeTab === 'profile' && (
            <EmployeeProfileView
              orgState={orgState}
              employeeId={selectedEmployeeId}
              onSelectEmployee={(id) => onSelectEmployee(id)}
              onEditEmployee={openEditEmployee}
              onMoveDivision={onMoveDivision}
              onToggleActive={onToggleEmployeeActive}
              onFocusIn3D={(id) => {
                onClose();
                onFocusCharacterIn3D(id);
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
};
