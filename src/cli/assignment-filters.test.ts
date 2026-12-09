import { describe, expect, it } from 'vitest';
import { listAssignmentsTool, ListAssignmentsInputSchema } from '../tools/assignment-tools.js';
import { parseToolArgs } from './resolve.js';
import { renderToolHelp } from './help.js';

const tool = listAssignmentsTool.definition;
describe('assignment CLI filters', () => {
  it.each(['active', 'upcoming', 'overdue', 'today', 'week', 'completed', 'all'])('accepts positional and flag forms: %s', filter => {
    expect(parseToolArgs(tool, [filter]).args).toEqual({ statusFilter: filter });
    expect(parseToolArgs(tool, ['--status', filter]).args).toEqual({ statusFilter: filter });
    expect(ListAssignmentsInputSchema.safeParse({ statusFilter: filter }).success).toBe(true);
  });
  it('preserves the default and JSON output', () => {
    expect(parseToolArgs(tool, []).args).toEqual({});
    expect(ListAssignmentsInputSchema.parse({}).statusFilter).toBe('active');
    expect(parseToolArgs(tool, ['upcoming', '--json', '--top', '50'])).toEqual({ args: { statusFilter: 'upcoming', top: 50 }, json: true, help: false });
  });
  it('rejects unknown and conflicting filters', () => {
    expect(() => parseToolArgs(tool, ['invalid'])).toThrow();
    expect(() => parseToolArgs(tool, ['overdue', '--status', 'upcoming'])).toThrow();
  });
  it('documents the optional positional filter', () => {
    expect(renderToolHelp([tool], tool)).toContain('[active|completed|all|upcoming|overdue|today|week]');
  });
});
