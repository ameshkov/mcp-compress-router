import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { atomicWriteFile } from './atomic-write.js';

// The transient rename failure this suite verifies is a Windows-only
// OS condition that cannot be produced deterministically from Node, so
// the rename is wrapped in a spy that delegates to the real one.
vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>();
  return {
    ...actual,
    rename: vi.fn(actual.rename),
  };
});

/** Builds a Node.js system error carrying the given errno code. */
function nodeError(code: string): NodeJS.ErrnoException {
  const err = new Error(`${code}: operation not permitted, rename`) as NodeJS.ErrnoException;
  err.code = code;
  return err;
}

describe('atomicWriteFile transient rename failures', () => {
  let tmpDir: string;
  let filePath: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'atomic-write-retry-test-'));
    filePath = path.join(tmpDir, 'target.json');
    const actual = await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises');
    vi.mocked(fs.rename).mockImplementation(actual.rename);
    vi.clearAllMocks();
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('retries a rename the OS refuses with EPERM', async () => {
    const renameMock = vi.mocked(fs.rename);
    renameMock.mockRejectedValueOnce(nodeError('EPERM')).mockRejectedValueOnce(nodeError('EPERM'));

    await atomicWriteFile(filePath, 'content');

    expect(await fs.readFile(filePath, 'utf-8')).toBe('content');
    expect(renameMock.mock.calls.length).toBe(3);
  });

  it('retries EACCES and EBUSY as well', async () => {
    const renameMock = vi.mocked(fs.rename);
    renameMock.mockRejectedValueOnce(nodeError('EACCES')).mockRejectedValueOnce(nodeError('EBUSY'));

    await atomicWriteFile(filePath, 'content');

    expect(await fs.readFile(filePath, 'utf-8')).toBe('content');
    expect(renameMock.mock.calls.length).toBe(3);
  });

  it('gives up on a non-transient error without retrying', async () => {
    const renameMock = vi.mocked(fs.rename);
    renameMock.mockRejectedValueOnce(nodeError('ENOENT'));

    await expect(atomicWriteFile(filePath, 'content')).rejects.toThrow(/ENOENT/);

    expect(renameMock.mock.calls.length).toBe(1);
    const leftovers = (await fs.readdir(tmpDir)).filter((name) => name.includes('.tmp-'));
    expect(leftovers).toEqual([]);
  });
});
