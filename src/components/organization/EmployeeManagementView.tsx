import React, { useEffect, useState } from 'react';
import { ArrowLeftRight, Check, Plus, Power, UserPlus, X } from 'lucide-react';
import {
  APPEARANCE_PRESETS,
  DESK_SLOT_OPTIONS,
  OUTFIT_PRESETS,
  PERSONALITY_OPTIONS,
} from '../../organization/data/defaultOrganization';
import {
  EmployeeInput,
  getCentralDirector,
  getDisplayEmployeeId,
  getRoleTierLabel,
} from '../../organization/logic/organizationService';
import { EmployeeRecord, EmployeeRoleTier, OrganizationState } from '../../organization/types';
import { CharacterAppearance, CharacterOutfit, PersonalityTrait } from '../../simulation/types';
import { AvatarSwatch } from './AvatarSwatch';

interface EmployeeManagementViewProps {
  orgState: OrganizationState;
  initialSelectedEmployeeId: string | 'new' | null;
  onCreateEmployee: (input: EmployeeInput) => { ok: boolean; error?: string };
  onUpdateEmployee: (employeeId: string, input: EmployeeInput) => { ok: boolean; error?: string };
  onMoveDivision: (employeeId: string, targetDivisionId: string) => { ok: boolean; error?: string };
  onToggleActive: (employeeId: string) => { ok: boolean; error?: string };
  onOpenEmployeeProfile: (employeeId: string) => void;
}

export const EmployeeManagementView: React.FC<EmployeeManagementViewProps> = ({
  orgState,
  initialSelectedEmployeeId,
  onCreateEmployee,
  onUpdateEmployee,
  onMoveDivision,
  onToggleActive,
  onOpenEmployeeProfile,
}) => {
  const [selectedId, setSelectedId] = useState<string | 'new'>(
    initialSelectedEmployeeId ?? orgState.employees[0]?.id ?? 'new',
  );

  useEffect(() => {
    if (initialSelectedEmployeeId) {
      setSelectedId(initialSelectedEmployeeId);
    }
  }, [initialSelectedEmployeeId]);

  const [name, setName] = useState('');
  const [title, setTitle] = useState('');
  const [roleTier, setRoleTier] = useState<EmployeeRoleTier>('employee');
  const [divisionId, setDivisionId] = useState<string>(orgState.divisions[0]?.id ?? '');
  const [jobDescription, setJobDescription] = useState('');
  const [personality, setPersonality] = useState<PersonalityTrait>('active');
  const [communicationStyle, setCommunicationStyle] = useState('');
  const [skills, setSkills] = useState<string[]>([]);
  const [skillDraft, setSkillDraft] = useState('');
  const [responsibilitiesText, setResponsibilitiesText] = useState('');
  const [workInstructions, setWorkInstructions] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [homeDeskSlotId, setHomeDeskSlotId] = useState('ws_nw');
  const [outfit, setOutfit] = useState<CharacterOutfit>(OUTFIT_PRESETS[1]);
  const [appearance, setAppearance] = useState<CharacterAppearance>(APPEARANCE_PRESETS[1]);
  const [moveTargetDivId, setMoveTargetDivId] = useState<string>(orgState.divisions[0]?.id ?? '');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const selectedEmployee: EmployeeRecord | undefined =
    selectedId === 'new' ? undefined : orgState.employees.find((e) => e.id === selectedId);
  const centralDirector = getCentralDirector(orgState);

  useEffect(() => {
    if (selectedId === 'new') {
      const idx = orgState.employees.length;
      const defaultDiv = orgState.divisions[0]?.id ?? '';
      setName('');
      setTitle('');
      setRoleTier('employee');
      setDivisionId(defaultDiv);
      setMoveTargetDivId(defaultDiv);
      setJobDescription('');
      setPersonality('active');
      setCommunicationStyle('Clear, structured division updates');
      setSkills(['Research', 'Documentation']);
      setResponsibilitiesText('Execute division-assigned tasks cleanly\nReport progress to Division Manager');
      setWorkInstructions('');
      setIsActive(true);
      setHomeDeskSlotId(DESK_SLOT_OPTIONS[(idx % 7) + 1]?.id ?? 'ws_nw');
      setOutfit({ ...OUTFIT_PRESETS[idx % OUTFIT_PRESETS.length] });
      setAppearance({ ...APPEARANCE_PRESETS[idx % APPEARANCE_PRESETS.length] });
      return;
    }

    const emp = orgState.employees.find((e) => e.id === selectedId);
    if (emp) {
      setName(emp.name);
      setTitle(emp.title);
      setRoleTier(emp.roleTier);
      setDivisionId(emp.divisionId ?? orgState.divisions[0]?.id ?? '');
      setMoveTargetDivId(emp.divisionId ?? orgState.divisions[0]?.id ?? '');
      setJobDescription(emp.jobDescription);
      setPersonality(emp.personality);
      setCommunicationStyle(emp.communicationStyle);
      setSkills([...emp.skills]);
      setResponsibilitiesText(emp.responsibilities.join('\n'));
      setWorkInstructions(emp.workInstructions);
      setIsActive(emp.isActive);
      setHomeDeskSlotId(emp.homeDeskSlotId);
      setOutfit({ ...emp.outfit });
      setAppearance({ ...emp.appearance });
    }
  }, [selectedId, orgState.employees, orgState.divisions]);

  const handleAddSkill = () => {
    const trimmed = skillDraft.trim();
    if (!trimmed) return;
    if (!skills.some((s) => s.toLowerCase() === trimmed.toLowerCase())) {
      setSkills((prev) => [...prev, trimmed]);
    }
    setSkillDraft('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const responsibilities = responsibilitiesText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    const payload: EmployeeInput = {
      employeeId: selectedId === 'new' ? undefined : selectedEmployee?.employeeId,
      name,
      title,
      roleTier,
      divisionId: roleTier === 'central_director' ? null : divisionId,
      jobDescription,
      personality,
      communicationStyle,
      skills,
      workInstructions,
      responsibilities,
      isActive,
      homeDeskSlotId,
      outfit,
      appearance,
    };

    if (selectedId === 'new') {
      const res = onCreateEmployee(payload);
      if (res.ok) {
        setFeedback({
          type: 'ok',
          text: `${name.trim()} hired with unique intelligence profile and persisted.`,
        });
        setSelectedId('new');
      } else {
        setFeedback({ type: 'err', text: res.error ?? 'Failed to add employee.' });
      }
    } else if (selectedEmployee) {
      const res = onUpdateEmployee(selectedEmployee.id, payload);
      setFeedback(
        res.ok
          ? { type: 'ok', text: `Saved intelligence configuration for ${name.trim()}.` }
          : { type: 'err', text: res.error ?? 'Failed to update employee.' },
      );
    }
  };

  const handleQuickMove = () => {
    if (!selectedEmployee || !moveTargetDivId) return;
    const res = onMoveDivision(selectedEmployee.id, moveTargetDivId);
    if (res.ok) {
      const divName = orgState.divisions.find((d) => d.id === moveTargetDivId)?.name ?? 'target division';
      setFeedback({ type: 'ok', text: `${selectedEmployee.name} moved to ${divName}.` });
    } else {
      setFeedback({ type: 'err', text: res.error ?? 'Cannot move employee.' });
    }
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* Left: Employee Selector List */}
      <div className="space-y-3 lg:col-span-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#3b332b]">Staff Roster ({orgState.employees.length})</h3>
            <p className="text-xs text-[#6e6357]">Select a member to edit or move divisions.</p>
          </div>
          <button
            type="button"
            onClick={() => {
              setFeedback(null);
              setSelectedId('new');
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#5c8d6d] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4e7a5d] transition-colors whitespace-nowrap shrink-0"
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>Hire Staff</span>
          </button>
        </div>

        <div className="max-h-[540px] space-y-2 overflow-y-auto pr-1">
          {orgState.employees.map((emp) => {
            const div = orgState.divisions.find((d) => d.id === emp.divisionId);
            const activeRow = selectedId === emp.id;
            return (
              <div
                key={emp.id}
                className={`flex items-center gap-2.5 rounded-xl border p-2.5 transition-colors ${
                  activeRow
                    ? 'border-[#5c8d6d] bg-[#fffcf5]'
                    : 'border-[#dfd4c0] bg-[#faf4e8]/75 hover:bg-[#fffcf5]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setFeedback(null);
                    setSelectedId(emp.id);
                  }}
                  className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                >
                  <AvatarSwatch
                    name={emp.name}
                    appearance={emp.appearance}
                    outfit={emp.outfit}
                    size="sm"
                    inactive={!emp.isActive}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-bold text-[#3b332b]">{emp.name}</div>
                    <div className="truncate text-[11px] text-[#6e6357]">
                      {emp.title} · {div ? div.code : 'CENTRAL'} {!emp.isActive ? '· Off' : ''}
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const res = onToggleActive(emp.id);
                    if (!res.ok) {
                      setFeedback({ type: 'err', text: res.error ?? 'Cannot change status.' });
                    }
                  }}
                  title={emp.isActive ? 'Deactivate employee' : 'Activate employee'}
                  className={`rounded-lg border p-1.5 shrink-0 ${
                    emp.isActive
                      ? 'border-[#dfd4c0] bg-[#fffcf5] text-[#5c8d6d] hover:bg-[#f2e8d5]'
                      : 'border-[#dfd4c0] bg-[#ebe3d3] text-[#7c6e5e] hover:bg-[#fffcf5]'
                  }`}
                >
                  <Power className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Right: Employee Intelligence Editor */}
      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-5 lg:col-span-8"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#ece3d2] pb-3">
          <div className="flex items-center gap-3">
            <AvatarSwatch name={name || 'New Staff'} appearance={appearance} outfit={outfit} size="md" inactive={!isActive} />
            <div>
              <h3 className="text-sm font-bold text-[#3b332b]">
                {selectedId === 'new' ? 'Create Employee & Intelligence' : `Edit · ${selectedEmployee?.name ?? ''}`}
              </h3>
              <div className="text-xs text-[#6e6357]">
                {selectedEmployee ? `Unique ID: ${getDisplayEmployeeId(selectedEmployee)}` : 'Unique AI directive & identity'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {selectedEmployee && (
              <button
                type="button"
                onClick={() => onOpenEmployeeProfile(selectedEmployee.id)}
                className="rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-1.5 text-xs font-medium text-[#3b332b] hover:bg-[#f2e8d5] whitespace-nowrap shrink-0"
              >
                View Full Profile
              </button>
            )}
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#5c8d6d] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4e7a5d] transition-colors whitespace-nowrap shrink-0"
            >
              <Check className="h-3.5 w-3.5" />
              <span>{selectedId === 'new' ? 'Create Employee' : 'Save Intelligence'}</span>
            </button>
          </div>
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

        {/* Quick Move Division Bar when editing non-Director */}
        {selectedEmployee && selectedEmployee.roleTier !== 'central_director' && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#e7decb] bg-[#faf4e8] px-3 py-2 text-xs">
            <span className="font-medium text-[#4f453b]">
              Quick Transfer Division (auto-updates Supervisor &amp; Desk Zone):
            </span>
            <div className="flex items-center gap-2">
              <select
                value={moveTargetDivId}
                onChange={(e) => setMoveTargetDivId(e.target.value)}
                className="rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-2.5 py-1 text-xs text-[#3b332b]"
              >
                {orgState.divisions.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.code} · {d.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleQuickMove}
                className="inline-flex items-center gap-1 rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-2.5 py-1 text-xs font-semibold text-[#3b332b] hover:bg-[#f2e8d5] whitespace-nowrap shrink-0"
              >
                <ArrowLeftRight className="h-3 w-3" />
                <span>Move</span>
              </button>
            </div>
          </div>
        )}

        {/* Identity & Org Placement */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block text-xs">
            <span className="font-semibold text-[#3b332b]">Full Name</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Raka Pratama"
              className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-2 text-xs text-[#3b332b] focus:border-[#5c8d6d] focus:outline-none"
            />
          </label>
          <label className="block text-xs">
            <span className="font-semibold text-[#3b332b]">Jabatan (Job Title)</span>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Content Strategist"
              className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-2 text-xs text-[#3b332b] focus:border-[#5c8d6d] focus:outline-none"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className="block text-xs">
            <span className="font-semibold text-[#3b332b]">Role Tier</span>
            <select
              value={roleTier}
              onChange={(e) => setRoleTier(e.target.value as EmployeeRoleTier)}
              disabled={Boolean(selectedEmployee && selectedEmployee.roleTier === 'central_director')}
              className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-2 text-xs text-[#3b332b] disabled:opacity-65 focus:border-[#5c8d6d] focus:outline-none"
            >
              <option value="employee">{getRoleTierLabel('employee')}</option>
              <option value="division_manager">{getRoleTierLabel('division_manager')}</option>
              {(!centralDirector || selectedEmployee?.id === centralDirector.id) && (
                <option value="central_director">{getRoleTierLabel('central_director')}</option>
              )}
            </select>
          </label>

          <label className="block text-xs">
            <span className="font-semibold text-[#3b332b]">Division</span>
            <select
              value={roleTier === 'central_director' ? '' : divisionId}
              onChange={(e) => setDivisionId(e.target.value)}
              disabled={roleTier === 'central_director'}
              className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-2 text-xs text-[#3b332b] disabled:opacity-65 focus:border-[#5c8d6d] focus:outline-none"
            >
              {roleTier === 'central_director' ? (
                <option value="">All Divisions (Direktorat Pusat)</option>
              ) : (
                orgState.divisions.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.code} · {d.name}
                  </option>
                ))
              )}
            </select>
          </label>

          <label className="block text-xs">
            <span className="font-semibold text-[#3b332b]">3D Workstation</span>
            <select
              value={homeDeskSlotId}
              onChange={(e) => setHomeDeskSlotId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-2 text-xs text-[#3b332b] focus:border-[#5c8d6d] focus:outline-none"
            >
              {DESK_SLOT_OPTIONS.map((desk) => (
                <option key={desk.id} value={desk.id}>
                  {desk.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Personality & Communication */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block text-xs">
            <span className="font-semibold text-[#3b332b]">Personality Profile</span>
            <select
              value={personality}
              onChange={(e) => setPersonality(e.target.value as PersonalityTrait)}
              className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-2 text-xs text-[#3b332b] focus:border-[#5c8d6d] focus:outline-none"
            >
              {PERSONALITY_OPTIONS.map((p) => (
                <option key={p.trait} value={p.trait}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs">
            <span className="font-semibold text-[#3b332b]">Communication Style</span>
            <input
              type="text"
              value={communicationStyle}
              onChange={(e) => setCommunicationStyle(e.target.value)}
              placeholder="e.g., Analytical, structured weekly memos"
              className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-2 text-xs text-[#3b332b] focus:border-[#5c8d6d] focus:outline-none"
            />
          </label>
        </div>

        {/* Job Description */}
        <label className="block text-xs">
          <span className="font-semibold text-[#3b332b]">Job Description</span>
          <textarea
            rows={2}
            value={jobDescription}
            onChange={(e) => setJobDescription(e.target.value)}
            placeholder="Role summary and domain focus..."
            className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-2 text-xs text-[#3b332b] focus:border-[#5c8d6d] focus:outline-none"
          />
        </label>

        {/* Unique Per-Employee Work Instructions */}
        <label className="block text-xs">
          <span className="font-semibold text-[#3b332b]">
            Work Instructions (Unique Per-Employee AI Directive)
          </span>
          <textarea
            rows={3}
            value={workInstructions}
            onChange={(e) => setWorkInstructions(e.target.value)}
            placeholder="Write distinct role-specific instructions, tone, quality checks, and escalation rules..."
            className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-2 text-xs text-[#3b332b] focus:border-[#5c8d6d] focus:outline-none"
          />
        </label>

        {/* Skills & Responsibilities */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="text-xs">
            <span className="font-semibold text-[#3b332b]">Skills (Keahlian)</span>
            <div className="mt-1 flex gap-1.5">
              <input
                type="text"
                value={skillDraft}
                onChange={(e) => setSkillDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddSkill();
                  }
                }}
                placeholder="Add skill & press Enter"
                className="flex-1 rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1.5 text-xs text-[#3b332b] focus:border-[#5c8d6d] focus:outline-none"
              />
              <button
                type="button"
                onClick={handleAddSkill}
                className="rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1.5 text-xs font-medium text-[#3b332b] hover:bg-[#f2e8d5]"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {skills.map((skill) => (
                <button
                  key={skill}
                  type="button"
                  onClick={() => setSkills((prev) => prev.filter((s) => s !== skill))}
                  title="Remove skill"
                  className="inline-flex items-center gap-1 rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2 py-1 text-[11px] font-medium text-[#3b332b] hover:bg-[#f2e8d5]"
                >
                  <span>{skill}</span>
                  <X className="h-3 w-3 text-[#7c6e5e]" />
                </button>
              ))}
            </div>
          </div>

          <label className="block text-xs">
            <span className="font-semibold text-[#3b332b]">Responsibilities (1 per line)</span>
            <textarea
              rows={4}
              value={responsibilitiesText}
              onChange={(e) => setResponsibilitiesText(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-2 text-xs text-[#3b332b] focus:border-[#5c8d6d] focus:outline-none"
            />
          </label>
        </div>

        {/* 3D Visual Character Customization */}
        <div className="border-t border-[#ece3d2] pt-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold text-[#3b332b]">3D Character Visual Identity</span>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[#3b332b]">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                disabled={Boolean(selectedEmployee && selectedEmployee.roleTier === 'central_director')}
                className="h-4 w-4 rounded border-[#dfd4c0] accent-[#5c8d6d]"
              />
              <span>Active in Virtual Office</span>
            </label>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="block text-xs">
              <span className="text-[#6e6357]">Outfit Preset</span>
              <select
                value={outfit.label}
                onChange={(e) => {
                  const found = OUTFIT_PRESETS.find((o) => o.label === e.target.value);
                  if (found) setOutfit({ ...found });
                }}
                className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1.5 text-xs text-[#3b332b]"
              >
                {OUTFIT_PRESETS.map((o) => (
                  <option key={o.label} value={o.label}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs">
              <span className="text-[#6e6357]">Hair Style</span>
              <select
                value={appearance.hairStyle}
                onChange={(e) =>
                  setAppearance((prev) => ({
                    ...prev,
                    hairStyle: e.target.value as CharacterAppearance['hairStyle'],
                  }))
                }
                className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1.5 text-xs text-[#3b332b]"
              >
                <option value="bob">Bob</option>
                <option value="short">Short</option>
                <option value="ponytail">Ponytail</option>
                <option value="bun">Bun</option>
                <option value="parted">Parted</option>
              </select>
            </label>
            <label className="block text-xs">
              <span className="text-[#6e6357]">Accessory</span>
              <select
                value={outfit.accessory}
                onChange={(e) =>
                  setOutfit((prev) => ({
                    ...prev,
                    accessory: e.target.value as CharacterOutfit['accessory'],
                  }))
                }
                className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1.5 text-xs text-[#3b332b]"
              >
                <option value="none">None</option>
                <option value="glasses">Glasses</option>
                <option value="beret">Beret</option>
                <option value="tie">Tie</option>
              </select>
            </label>
          </div>
        </div>
      </form>
    </div>
  );
};
