import * as fs from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';

/**
 * Error codes a rename returns when the target is briefly held open by
 * another process (a scanner, a backup agent, or a process that has just
 * released the name). On Windows this is how a momentarily locked file
 * looks: EPERM or EACCES rather than a wait, plus EBUSY for a scanner.
 */
const TRANSIENT_RENAME_ERROR_CODES = new Set(['EPERM', 'EACCES', 'EBUSY']);

/** Total time (ms) to keep retrying a transiently refused rename. */
const RENAME_RETRY_BUDGET_MS = 2_000;

/** Delay (ms) between rename attempts. */
const RENAME_RETRY_DELAY_MS = 25;

/**
 * Renames the temporary file over the target, retrying transient
 * failures.
 *
 * A momentary external lock must not surface as a failed write: these
 * files are runtime state, and a refusal here used to abort the whole
 * router startup. A real permission problem still fails once the retry
 * budget is spent.
 *
 * @param tempPath - The fully written temporary sibling file.
 * @param filePath - The destination file.
 * @throws The last rename error when it is not transient, or when the
 *   retry budget is spent.
 */
async function renameWithRetry(tempPath: string, filePath: string): Promise<void> {
  const deadline = Date.now() + RENAME_RETRY_BUDGET_MS;

  for (;;) {
    try {
      await fs.rename(tempPath, filePath);
      return;
    } catch (err) {
      const code = err instanceof Error ? (err as NodeJS.ErrnoException).code : undefined;
      if (!code || !TRANSIENT_RENAME_ERROR_CODES.has(code) || Date.now() >= deadline) {
        throw err;
      }
    }
    await sleep(RENAME_RETRY_DELAY_MS);
  }
}

/**
 * Writes a file atomically: the content is first written to a unique
 * temporary sibling file, then renamed over the target. Renaming within
 * the same directory is atomic on POSIX, so a reader or a concurrent
 * writer can only ever observe the old complete file or the new complete
 * file — never a torn or empty one. The temporary file is removed when
 * the write or the rename fails.
 *
 * A rename the OS temporarily refuses (on Windows the target may be held
 * open for a moment) is retried for up to two seconds before the write
 * fails.
 *
 * The optional `mode` is applied to the temporary file (the rename
 * preserves it), so callers can keep a sensitive file's permissions —
 * e.g. `credentials.json` must stay owner-only across rewrites.
 *
 * @param filePath - Absolute path to the destination file.
 * @param content - The full content to write.
 * @param mode - Optional file mode (e.g. `0o600`); omitted to use the
 *   default umask-based mode.
 * @throws If writing the temporary file or renaming it over the target
 *   fails. The temporary file is removed before the error propagates.
 */
export async function atomicWriteFile(
  filePath: string,
  content: string,
  mode?: number,
): Promise<void> {
  const tempPath = `${filePath}.tmp-${process.pid}-${Math.random().toString(36).slice(2)}`;
  try {
    await fs.writeFile(tempPath, content, mode !== undefined ? { mode } : undefined);
    await renameWithRetry(tempPath, filePath);
  } catch (err) {
    await fs.unlink(tempPath).catch(() => {});
    throw err;
  }
}
