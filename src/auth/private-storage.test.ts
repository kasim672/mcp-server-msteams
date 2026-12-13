import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readPrivateFile, writePrivateFile } from './private-storage.js';

describe('application-managed session files', () => {
  let directory: string;
  let file: string;

  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'teams-mcp-storage-test-'));
    file = path.join(directory, 'state.json');
  });

  afterEach(() => fs.rmSync(directory, { recursive: true, force: true }));

  it('atomically replaces a session file and keeps only the current version', () => {
    writePrivateFile(file, 'first');
    writePrivateFile(file, 'second');
    expect(readPrivateFile(file).toString()).toBe('second');
    expect(fs.readdirSync(directory)).toEqual(['state.json']);
    if (process.platform !== 'win32') expect(fs.statSync(file).mode & 0o777).toBe(0o600);
  });

  it('does not replace an existing encryption key during initialization', () => {
    writePrivateFile(file, 'first', true);
    expect(() => writePrivateFile(file, 'second', true)).toThrow();
    expect(readPrivateFile(file).toString()).toBe('first');
  });

  it.skipIf(process.platform === 'win32')('rejects session files with permissions beyond the owner', () => {
    fs.writeFileSync(file, 'fixture', { mode: 0o644 });
    expect(() => readPrivateFile(file)).toThrow('private');
  });
});
