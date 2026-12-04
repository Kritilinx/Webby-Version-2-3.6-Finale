import { ZoneId } from '../scene/constants/officeData';
import { CharacterAppearance, CharacterOutfit, PersonalityTrait } from '../simulation/types';

export type OrgRoleTier = 'owner' | 'central_director' | 'division_manager' | 'employee';
export type EmployeeRoleTier = Exclude<OrgRoleTier, 'owner'>;

export interface ApprovalPolicies {
  /** Owner must approve every product concept before content production begins */
  productApprovalBeforeContent: true;
  /** Owner must approve every written deliverable before publication */
  writingApprovalBeforePublish: true;
  /** Automatic publishing without explicit Owner approval is strictly forbidden */
  forbidAutoPublishWithoutOwner: true;
}

export interface CompanyConfig {
  id: string;
  name: string;
  tagline: string;
  description: string;
  approvalPolicies: ApprovalPolicies;
  updatedAt: number;
}

export interface OwnerProfile {
  id: string;
  name: string;
  title: string;
  decisionMandate: string;
  updatedAt: number;
}

export interface Division {
  id: string;
  name: string;
  code: string;
  description: string;
  accentColor: string;
  zoneId: ZoneId;
  managerId: string | null;
  isActive: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface EmployeeRecord {
  id: string;
  /** Human-visible Employee ID (kept distinct from stable internal primary key id) */
  employeeId?: string;
  name: string;
  title: string;
  roleTier: EmployeeRoleTier;
  /** Null strictly for the sole Central Director; required for Division Managers and Employees */
  divisionId: string | null;
  /** Direct reporting supervisor ID (Owner -> Central Director -> Division Manager -> Employee) */
  supervisorId: string;
  jobDescription: string;
  personality: PersonalityTrait;
  personalityLabel: string;
  communicationStyle: string;
  skills: string[];
  /** Distinct per-employee AI behavioral & work directive */
  workInstructions: string;
  responsibilities: string[];
  isActive: boolean;
  /** 3D Virtual Office physical integration */
  homeDeskSlotId: string;
  preferredSecondarySlotIds: string[];
  outfit: CharacterOutfit;
  appearance: CharacterAppearance;
  createdAt: number;
  updatedAt: number;
}

export interface OrganizationState {
  schemaVersion: number;
  company: CompanyConfig;
  owner: OwnerProfile;
  divisions: Division[];
  employees: EmployeeRecord[];
  lastSavedAt: number;
}

export interface OrganizationMutationResult {
  ok: boolean;
  state: OrganizationState;
  error?: string;
}

export interface RoleVisibilityScope {
  actorId: string;
  actorName: string;
  actorTier: OrgRoleTier;
  scopeTitle: string;
  scopeSummary: string;
  canApproveProductsAndPublish: boolean;
  canSeeAllDivisions: boolean;
  canCommunicateWithCentralDirector: boolean;
  visibleDivisions: Division[];
  visibleEmployees: EmployeeRecord[];
}
