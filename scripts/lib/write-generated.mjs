import { execFileSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const vp = fileURLToPath(new URL('../../node_modules/vite-plus/bin/vp', import.meta.url));

/**
 * Writes a generated file and runs the pre-commit hook's formatter on it, so
 * regenerating leaves no diff. Runs the local `vp` through Node because it may
 * not be on PATH, and Windows cannot execute the `.cmd` shim directly.
 */
export async function writeGenerated(outputPath, contents) {
  await writeFile(outputPath, contents, 'utf8');
  execFileSync(process.execPath, [vp, 'fmt', outputPath], {
    stdio: ['ignore', 'ignore', 'inherit'],
  });
}
