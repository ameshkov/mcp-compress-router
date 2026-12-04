import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { withFileLock } from './file-lock.js';

// The transient create failure this suite verifies is a Windows-only OS
// condition (a name that is still being deleted answers the exclusive
// create with EPERM/EACCES) that cannot be produced deterministically
// from Node, so the open call is wrapped in a spy that delegates to the
// real one.
vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>();
  return {
    ...actual,
    open: vi.fn(actual.open),
    stat: vi.fn(actual.stat),
  };
});

/** Builds a Node.js system error carrying the given errno code. */
function nodeError(code: string): NodeJS.ErrnoException {
  const err = new Error(`${code}: operation not permitted, open`) as NodeJS.ErrnoException;
  err.code = code;
  return err;
}

describe('withFileLock transient create failures', () => {
  let tmpDir: string;
  let lockPath: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mcp-file-lock-transient-'));
    lockPath = path.join(tmpDir, 'test.lock');
    const actual = await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises');
    vi.mocked(fs.open).mockImplementation(actual.open);
    vi.mocked(fs.stat).mockImplementation(actual.stat);
    vi.clearAllMocks();
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('retries a create the OS refuses with EPERM', async () => {
    const openMock = vi.mocked(fs.open);
    openMock.mockRejectedValueOnce(nodeError('EPERM')).mockRejectedValueOnce(nodeError('EACCES'));

    await expect(
      withFileLock(lockPath, async () => 'ok', { timeoutMs: 2_000, retryDelayMs: 5 }),
    ).resolves.toBe('ok');

    expect(openMock.mock.calls.length).toBe(3);
    await expect(fs.access(lockPath)).rejects.toThrow();
  });

  it('still fails fast on a non-transient error', async () => {
    const openMock = vi.mocked(fs.open);
    openMock.mockRejectedValueOnce(nodeError('ENOENT'));

    await expect(
      withFileLock(lockPath, async () => 'never', { timeoutMs: 2_000, retryDelayMs: 5 }),
    ).rejects.toThrow(/ENOENT/);

    expect(openMock.mock.calls.length).toBe(1);
  });

  it('does not treat a failed token write as contention', async () => {
    // The catch wraps only the create: a refusal while writing the token
    // belongs to this attempt's own file and must surface at once
    // instead of being retried against it.
    const fakeHandle = {
      writeFile: vi.fn().mockRejectedValue(nodeError('EPERM')),
      close: vi.fn().mockResolvedValue(undefined),
    };
    vi.mocked(fs.open).mockResolvedValueOnce(
      fakeHandle as unknown as Awaited<ReturnType<typeof fs.open>>,
    );

    const started = Date.now();
    await expect(
      withFileLock(lockPath, async () => 'never', {
        timeoutMs: 5_000,
        staleMs: 100,
        retryDelayMs: 5,
      }),
    ).rejects.toThrow(/EPERM/);

    expect(Date.now() - started).toBeLessThan(1_000);
    expect(vi.mocked(fs.open).mock.calls.length).toBe(1);
  });

  it('treats a lock it cannot stat as live and takes it on the next attempt', async () => {
    await fs.writeFile(lockPath, '99999 0 abandoned\n');
    const old = new Date(Date.now() - 60_000);
    await fs.utimes(lockPath, old, old);
    vi.mocked(fs.stat).mockRejectedValueOnce(nodeError('EPERM'));

    await expect(
      withFileLock(lockPath, async () => 'ok', { timeoutMs: 5_000, staleMs: 100, retryDelayMs: 5 }),
    ).resolves.toBe('ok');
  });

  it('fails with the real error when a refusal outlives the settle window', async () => {
    // A directory that cannot be written refuses every create with
    // EACCES; the waiter must surface that error instead of waiting out
    // the whole lock timeout once per credential entry.
    vi.mocked(fs.open).mockRejectedValue(nodeError('EACCES'));

    const started = Date.now();
    await expect(
      withFileLock(lockPath, async () => 'never', { timeoutMs: 10_000, retryDelayMs: 5 }),
    ).rejects.toThrow(/EACCES/);
    expect(Date.now() - started).toBeLessThan(5_000);
  });
});
