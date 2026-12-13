import { constants } from 'node:fs';
import { open, realpath, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, sep } from 'node:path';
import { CONFIG_DIR } from '../auth/session-store.js';

function containsPath(root: string, target: string): boolean {
  const child = relative(root, target);
  return child !== '..' && !child.startsWith(`..${sep}`) && !isAbsolute(child);
}

async function getTransferDirectory(): Promise<string> {
  const configured = process.env.TEAMS_FILE_TRANSFER_DIR;
  if (!configured || !isAbsolute(configured)) {
    throw new Error('Set TEAMS_FILE_TRANSFER_DIR to an absolute path to a dedicated file transfer directory.');
  }
  const root = await realpath(configured);
  const home = await realpath(homedir());
  if (containsPath(root, home) || containsPath(root, CONFIG_DIR) || containsPath(CONFIG_DIR, root) ||
      !(await stat(root)).isDirectory()) {
    throw new Error('Choose a dedicated file transfer directory outside the Teams session directory.');
  }
  return root;
}

// Stay below Playwright's limit for transferring files in memory.
const MAX_UPLOAD_BYTES = 49 * 1024 * 1024;

export async function readApprovedUpload(filePath: string) {
  if (!isAbsolute(filePath)) throw new Error('The upload path must be absolute.');
  const root = await getTransferDirectory();
  const approvedPath = await realpath(filePath);
  if (!containsPath(root, approvedPath)) {
    throw new Error('Choose an upload file inside TEAMS_FILE_TRANSFER_DIR.');
  }

  const metadata = await stat(approvedPath);
  if (!metadata.isFile() || metadata.nlink !== 1 || metadata.size > MAX_UPLOAD_BYTES) {
    throw new Error('The upload must be a regular, single-link file no larger than 49 MiB.');
  }
  const flags = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);
  const handle = await open(approvedPath, flags);
  try {
    const opened = await handle.stat();
    if (!opened.isFile() || opened.nlink !== 1 || opened.dev !== metadata.dev ||
        opened.ino !== metadata.ino || opened.size !== metadata.size ||
        await realpath(approvedPath) !== approvedPath) {
      throw new Error('The upload file changed while it was being opened.');
    }
    const buffer = Buffer.alloc(opened.size);
    let offset = 0;
    while (offset < buffer.length) {
      const { bytesRead } = await handle.read(buffer, offset, buffer.length - offset);
      if (!bytesRead) throw new Error('The upload file changed while it was being read.');
      offset += bytesRead;
    }
    return {
      approvedPath,
      payload: { name: basename(filePath), mimeType: 'application/octet-stream', buffer },
    };
  } finally {
    await handle.close();
  }
}

export async function resolveApprovedDownload(outputPath: string): Promise<string> {
  if (!isAbsolute(outputPath)) throw new Error('The download path must be absolute.');
  const root = await getTransferDirectory();
  const parent = await realpath(dirname(outputPath));
  if (!containsPath(root, parent)) {
    throw new Error('Choose a download destination inside TEAMS_FILE_TRANSFER_DIR.');
  }
  return join(parent, basename(outputPath));
}
