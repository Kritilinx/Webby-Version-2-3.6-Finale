import { TaskStatus } from '../types';

export const ALL_TASK_STATUSES: TaskStatus[] = [
  'Draft',
  'Assigned',
  'In Progress',
  'Under Review',
  'Awaiting Approval',
  'Approved',
  'Revision',
  'Completed',
  'Rejected',
  'Failed',
];

/**
 * Validated finite state machine for operational task lifecycle.
 * Prevents illegal shortcuts such as Draft -> Completed, In Progress -> Completed,
 * Assigned -> Approved, or Rejected/Failed -> Completed/Approved.
 */
export const ALLOWED_STATUS_TRANSITIONS: Record<TaskStatus, TaskStatus[]> = {
  Draft: ['Assigned', 'Rejected'],
  Assigned: ['In Progress', 'Rejected', 'Draft'],
  'In Progress': ['Under Review', 'Awaiting Approval', 'Failed', 'Rejected'],
  'Under Review': ['Approved', 'Revision', 'Awaiting Approval', 'Rejected', 'Failed'],
  'Awaiting Approval': ['Approved', 'Revision', 'Rejected', 'In Progress'],
  Revision: ['In Progress', 'Under Review', 'Rejected', 'Failed'],
  Approved: ['Completed', 'Awaiting Approval', 'Revision'],
  Completed: ['Revision'],
  Rejected: ['Draft', 'Assigned'],
  Failed: ['Assigned', 'Revision'],
};

export function isStatusTransitionAllowed(from: TaskStatus, to: TaskStatus): boolean {
  if (from === to) return false;
  return ALLOWED_STATUS_TRANSITIONS[from].includes(to);
}

export function getAllowedNextStatuses(from: TaskStatus): TaskStatus[] {
  return [...ALLOWED_STATUS_TRANSITIONS[from]];
}

export function getStatusTone(status: TaskStatus): {
  textColor: string;
  bgColor: string;
  borderColor: string;
  dotColor: string;
} {
  switch (status) {
    case 'Completed':
    case 'Approved':
      return {
        textColor: '#255b38',
        bgColor: '#eaf5ee',
        borderColor: '#b9d6c1',
        dotColor: '#4c7f5d',
      };
    case 'In Progress':
      return {
        textColor: '#234c70',
        bgColor: '#ebf3fa',
        borderColor: '#bcd2e6',
        dotColor: '#4a7ba8',
      };
    case 'Under Review':
    case 'Awaiting Approval':
      return {
        textColor: '#824d0b',
        bgColor: '#fcf3df',
        borderColor: '#e5cd99',
        dotColor: '#d99b26',
      };
    case 'Revision':
      return {
        textColor: '#8d3f1e',
        bgColor: '#fcede7',
        borderColor: '#eabfb0',
        dotColor: '#d9825b',
      };
    case 'Rejected':
    case 'Failed':
      return {
        textColor: '#8d2d20',
        bgColor: '#fdf0ed',
        borderColor: '#e8b6ae',
        dotColor: '#c85a48',
      };
    case 'Assigned':
      return {
        textColor: '#3f4b6e',
        bgColor: '#eff1f8',
        borderColor: '#c9cfe3',
        dotColor: '#5b69a6',
      };
    case 'Draft':
    default:
      return {
        textColor: '#5c5146',
        bgColor: '#f5efe2',
        borderColor: '#dfd4c0',
        dotColor: '#8c7d6b',
      };
  }
}
