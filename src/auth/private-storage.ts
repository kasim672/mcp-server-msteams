import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

export const CONFIG_DIR = process.platform === 'win32'
  ? path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'teams-mcp-server')
  : path.join(os.homedir(), '.teams-mcp-server');

function requirePrivateOwnership(stats: fs.Stats): void {
  // On Windows the profile directory's inherited ACL controls access.
  if (process.platform !== 'win32' &&
      (stats.uid !== process.getuid?.() || (stats.mode & 0o077) !== 0)) {
    throw new Error('Teams session storage must be owned by the current user and private.');
  }
}

export function ensurePrivateDirectory(directory: string): void {
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const stats = fs.lstatSync(directory);
  if (!stats.isDirectory()) throw new Error('Teams session directory must be a real directory.');
  requirePrivateOwnership(stats);
}

export function readPrivateFile(file: string): Buffer {
  ensurePrivateDirectory(path.dirname(file));
  const before = fs.lstatSync(file);
  if (!before.isFile()) throw new Error('Teams session storage must be a regular file.');
  requirePrivateOwnership(before);
  const flags = fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0) | (fs.constants.O_NONBLOCK ?? 0);
  const descriptor = fs.openSync(file, flags);
  try {
    const after = fs.fstatSync(descriptor);
    if (!after.isFile() || after.dev !== before.dev || after.ino !== before.ino) {
      throw new Error('Teams session storage changed while opening it.');
    }
    requirePrivateOwnership(after);
    return fs.readFileSync(descriptor);
  } finally {
    fs.closeSync(descriptor);
  }
}

export function writePrivateFile(file: string, data: Buffer | string, createOnly = false): void {
  const directory = path.dirname(file);
  ensurePrivateDirectory(directory);
  const staging = fs.mkdtempSync(path.join(directory, '.session-write-'));
  const temporary = path.join(staging, 'data');
  try {
    fs.writeFileSync(temporary, data, { flag: 'wx', mode: 0o600 });
    if (createOnly) fs.linkSync(temporary, file);
    else fs.renameSync(temporary, file);
  } finally {
    fs.rmSync(staging, { recursive: true, force: true });
  }
}
