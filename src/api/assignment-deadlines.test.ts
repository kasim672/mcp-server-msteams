import { describe, expect, it, vi } from 'vitest';
import { filterAssignmentsByDeadline, listAssignmentsByDeadline } from './assignment-deadlines.js';
import type { Assignment, ListAssignmentsResult } from './assignments-api.js';
import { ok, err } from '../types/result.js';
import { ErrorCode, createError } from '../types/errors.js';

const now = new Date(2026, 11, 9, 12);
const at = (days: number, hours = 12) => new Date(2026, 11, 9 + days, hours).toISOString();
const assignment = (id: string, dueDateTime?: string): Assignment => ({ id, classId: 'c1', displayName: id, dueDateTime });
const old = assignment('old', at(-1));
const today = assignment('today', at(0, 18));
const exact = assignment('exact', now.toISOString());
const tomorrow = assignment('tomorrow', at(1));
const later = assignment('later', at(8));
const unknown = assignment('unknown');
const invalid = assignment('invalid', 'bad date');
const work = [later, old, today, unknown, invalid, tomorrow, exact];
const ids = (items: Assignment[]) => items.map(a => a.id);
const page = (assignments: Assignment[], nextLink?: string): ListAssignmentsResult => ({
  statusFilter: 'active', assignments, returned: assignments.length, nextLink,
});

describe('assignment deadline filters', () => {
  it('sorts upcoming work and excludes invalid deadlines', () => {
    expect(ids(filterAssignmentsByDeadline(work, 'upcoming', now))).toEqual(['exact', 'today', 'tomorrow', 'later']);
  });
  it('separates overdue work strictly before now', () => {
    expect(ids(filterAssignmentsByDeadline(work, 'overdue', now))).toEqual(['old']);
  });
  it('uses the local calendar day, excluding already overdue work', () => {
    expect(ids(filterAssignmentsByDeadline([...work, assignment('morning', at(0, 8))], 'today', now))).toEqual(['exact', 'today']);
  });
  it('includes deadlines exactly seven days away', () => {
    const boundary = assignment('boundary', new Date(now.getTime() + 7 * 86400000).toISOString());
    expect(ids(filterAssignmentsByDeadline([...work, boundary], 'week', now))).toEqual(['exact', 'today', 'tomorrow', 'boundary']);
  });
  it('scans short and empty pages and deduplicates assignments', async () => {
    const fetchPage = vi.fn()
      .mockResolvedValueOnce(ok(page([old], 'page2')))
      .mockResolvedValueOnce(ok(page([], 'page3')))
      .mockResolvedValueOnce(ok(page([today, today, unknown])));
    const result = await listAssignmentsByDeadline('upcoming', 25, fetchPage, now);
    expect(result).toEqual(ok({ statusFilter: 'upcoming', returned: 1, assignments: [today], withoutDeadline: 1 }));
    expect(fetchPage).toHaveBeenNthCalledWith(3, { statusFilter: 'active', top: 25, nextLink: 'page3' });
  });
  it('fails rather than reporting incomplete results if a page fails', async () => {
    const failure = err(createError(ErrorCode.API_ERROR, 'Page failed'));
    const fetchPage = vi.fn().mockResolvedValueOnce(ok(page([old], 'page2'))).mockResolvedValueOnce(failure);
    expect(await listAssignmentsByDeadline('overdue', 25, fetchPage, now)).toEqual(failure);
  });
  it('stops on repeated links', async () => {
    const fetchPage = vi.fn().mockResolvedValue(ok(page([], 'repeat')));
    const result = await listAssignmentsByDeadline('upcoming', 25, fetchPage, now);
    expect(result.ok).toBe(false);
    expect(fetchPage).toHaveBeenCalledTimes(2);
  });
});
