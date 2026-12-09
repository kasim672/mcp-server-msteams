/** Deadline views of active EDU assignments, independent of CLI transport. */
import type { Assignment, AssignmentStatusFilter, ListAssignmentsResult } from './assignments-api.js';
import { ErrorCode, createError } from '../types/errors.js';
import { type Result, ok, err } from '../types/result.js';

export const DEADLINE_FILTERS = ['upcoming', 'overdue', 'today', 'week'] as const;
export const ASSIGNMENT_FILTERS = ['active', 'completed', 'all', ...DEADLINE_FILTERS] as const;
export type DeadlineFilter = typeof DEADLINE_FILTERS[number];
export type AssignmentFilter = typeof ASSIGNMENT_FILTERS[number];

export function isDeadlineFilter(filter: AssignmentFilter): filter is DeadlineFilter {
  return (DEADLINE_FILTERS as readonly string[]).includes(filter);
}

export function filterAssignmentsByDeadline(assignments: Assignment[], filter: DeadlineFilter, now: Date): Assignment[] {
  const start = now.getTime();
  const tomorrow = new Date(now);
  tomorrow.setHours(24, 0, 0, 0);
  const weekEnd = start + 7 * 24 * 60 * 60 * 1000;
  return assignments.flatMap(assignment => {
    const due = Date.parse(assignment.dueDateTime ?? '');
    if (!Number.isFinite(due)) return [];
    const matches = filter === 'overdue' ? due < start
      : filter === 'upcoming' ? due >= start
      : filter === 'today' ? due >= start && due < tomorrow.getTime()
      : due >= start && due <= weekEnd;
    return matches ? [{ assignment, due }] : [];
  }).sort((a, b) => a.due - b.due || a.assignment.id.localeCompare(b.assignment.id))
    .map(item => item.assignment);
}

type FetchPage = (options: { statusFilter: AssignmentStatusFilter; top: number; nextLink?: string }) => Promise<Result<ListAssignmentsResult>>;

export interface DeadlineAssignmentsResult {
  statusFilter: DeadlineFilter;
  returned: number;
  assignments: Assignment[];
  withoutDeadline: number;
}

const MAX_PAGES = 1000;

export async function listAssignmentsByDeadline(
  filter: DeadlineFilter, top: number, fetchPage: FetchPage, now = new Date(),
): Promise<Result<DeadlineAssignmentsResult>> {
  const assignments = new Map<string, Assignment>();
  const seenLinks = new Set<string>();
  let nextLink: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const result = await fetchPage({ statusFilter: 'active', top, nextLink });
    if (!result.ok) return result;
    if (result.value.statusFilter !== 'active') {
      return err(createError(ErrorCode.API_ERROR, 'Unexpected assignment status slice while scanning deadlines.', { retryable: false }));
    }
    for (const assignment of result.value.assignments) {
      assignments.set(JSON.stringify([assignment.classId, assignment.id]), assignment);
    }
    nextLink = result.value.nextLink;
    if (!nextLink) {
      const all = [...assignments.values()];
      const filtered = filterAssignmentsByDeadline(all, filter, now);
      return ok({
        statusFilter: filter, returned: filtered.length, assignments: filtered,
        withoutDeadline: all.filter(a => !Number.isFinite(Date.parse(a.dueDateTime ?? ''))).length,
      });
    }
    if (seenLinks.has(nextLink)) {
      return err(createError(ErrorCode.API_ERROR, 'Repeated assignment continuation link; cannot complete deadline scan.', { retryable: false }));
    }
    seenLinks.add(nextLink);
  }
  return err(createError(ErrorCode.API_ERROR, 'Assignment deadline scan exceeded the page safety limit.', { retryable: false }));
}
