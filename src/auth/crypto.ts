/**
 * Local AES-256-GCM credential encryption.
 *
 * v2 uses a random per-install key held in a user-only configuration directory,
 * rather than a predictable hostname/username-derived key. This is NOT
 * hardware-backed encryption: anyone who can read both the key file and
 * session files may still decrypt them. v1 decryption remains for migration.
 */
import * as crypto from 'node:crypto';
import * as os from 'node:os';
import { CONFIG_DIR, readPrivateFile, writePrivateFile } from './private-storage.js';
import * as path from 'node:path';

const ALGORITHM = 'aes-256-gcm';
const LEGACY_SALT = 'teams-mcp-credential-salt-v1';
const KEY_PATH = path.join(CONFIG_DIR, 'session.key');

/** Read the existing key or install a new one atomically. */
function getKey(create: boolean): Buffer {
  let key: Buffer;
  try {
    key = readPrivateFile(KEY_PATH);
  } catch (error) {
    if (!create || !(error instanceof Error) || !('code' in error) || error.code !== 'ENOENT') throw error;
    try {
      writePrivateFile(KEY_PATH, crypto.randomBytes(32), true);
    } catch (writeError) {
      if (!(writeError instanceof Error) || !('code' in writeError) || writeError.code !== 'EEXIST') throw writeError;
    }
    key = readPrivateFile(KEY_PATH);
  }
  if (key.length !== 32) throw new Error('Invalid local session key length');
  return key;
}

function legacyKey(): Buffer {
  return crypto.scryptSync(`${os.hostname()}:${os.userInfo().username}`, LEGACY_SALT, 32);
}

export interface EncryptedData {
  iv: string;
  content: string;
  tag: string;
  version: number;
}

export function encrypt(plaintext: string): EncryptedData {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, getKey(true), iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return {
    iv: iv.toString('hex'),
    content: ciphertext.toString('hex'),
    tag: cipher.getAuthTag().toString('hex'),
    version: 2,
  };
}

export function decrypt(data: EncryptedData): string {
  if (data.version !== 1 && data.version !== 2) {
    throw new Error(`Unsupported encryption version: ${data.version}`);
  }
  const key = data.version === 1 ? legacyKey() : getKey(false);
  const decipher = crypto.createDecipheriv(ALGORITHM, key, Buffer.from(data.iv, 'hex'), { authTagLength: 16 });
  decipher.setAuthTag(Buffer.from(data.tag, 'hex'));
  return Buffer.concat([
    decipher.update(Buffer.from(data.content, 'hex')),
    decipher.final(),
  ]).toString('utf8');
}
