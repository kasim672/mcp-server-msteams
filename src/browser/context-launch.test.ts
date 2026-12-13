import * as fs from 'node:fs';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { chromium } from 'playwright';
import { CONFIG_DIR } from '../auth/private-storage.js';
import { createBrowserContext } from './context.js';

vi.mock('playwright', () => ({
  chromium: { launchPersistentContext: vi.fn() },
  firefox: { launchPersistentContext: vi.fn() },
}));

vi.mock('../auth/private-storage.js', async importOriginal => {
  const original = await importOriginal<typeof import('../auth/private-storage.js')>();
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  return { ...original, CONFIG_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'teams-mcp-browser-test-')) };
});

afterAll(() => fs.rmSync(CONFIG_DIR, { recursive: true, force: true }));

describe('Chromium launch', () => {
  it('keeps sandboxing enabled and downloads disabled for the login profile', async () => {
    vi.stubEnv('TEAMS_BROWSER_PATH', process.execPath);
    try {
      const context = { pages: () => [{}] } as unknown as Awaited<ReturnType<typeof chromium.launchPersistentContext>>;
      vi.mocked(chromium.launchPersistentContext).mockResolvedValue(context);
      await createBrowserContext();
      expect(chromium.launchPersistentContext).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          chromiumSandbox: true,
          acceptDownloads: false,
          args: expect.not.arrayContaining(['--no-sandbox']),
        }),
      );
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
