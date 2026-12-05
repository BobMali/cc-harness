import fs from 'node:fs';
import path from 'node:path';
import { configPath } from './config.mjs';

// The project a hook acts on. CLAUDE_PROJECT_DIR names the directory the session started in,
// which stays the main checkout while the session edits a linked worktree of it. The project
// is therefore the nearest directory above the edited file (or the session's cwd) that holds a
// .claude/harness.json, as long as it belongs to the same repository as the session's
// directory; anything else falls back to that directory, so an edit in an unrelated project
// never runs that project's commands.
export function resolveProjectDir({ envDir, input = {}, cwd = process.cwd(), fsx = fs } = {}) {
  const sessionDir = envDir || input.cwd || cwd;
  const anchor = anchorOf(input, sessionDir);
  const found = nearestConfigDir(anchor, fsx);
  if (!found || samePath(found, sessionDir, fsx)) return sessionDir;
  return sameRepository(found, sessionDir, fsx) ? found : sessionDir;
}

function anchorOf(input, sessionDir) {
  const base = input.cwd || sessionDir;
  const fp = input.tool_input?.file_path;
  if (typeof fp === 'string' && fp) return path.dirname(path.resolve(base, fp));
  return base;
}

function nearestConfigDir(start, fsx) {
  let dir = path.resolve(start);
  for (;;) {
    if (fsx.existsSync(configPath(dir))) return dir;
    const up = path.dirname(dir);
    if (up === dir) return null;
    dir = up;
  }
}

// The common git directory of a checkout: its .git directory, or for a linked worktree the
// directory its .git file points into, followed to the commondir. null when not a git checkout.
export function gitCommonDir(dir, fsx = fs) {
  const dotGit = path.join(dir, '.git');
  let stat;
  try { stat = fsx.statSync(dotGit); } catch { return null; }
  if (stat.isDirectory()) return real(dotGit, fsx);
  const m = /^gitdir:\s*(.+?)\s*$/m.exec(readOr(dotGit, fsx));
  if (!m) return null;
  const gitDir = path.resolve(dir, m[1]);
  const common = readOr(path.join(gitDir, 'commondir'), fsx).trim();
  return real(common ? path.resolve(gitDir, common) : gitDir, fsx);
}

function sameRepository(a, b, fsx) {
  const ca = gitCommonDir(a, fsx);
  return ca !== null && ca === gitCommonDir(b, fsx);
}

function samePath(a, b, fsx) { return real(a, fsx) === real(b, fsx); }
function real(p, fsx) { try { return fsx.realpathSync(p); } catch { return path.resolve(p); } }
function readOr(p, fsx) { try { return fsx.readFileSync(p, 'utf8'); } catch { return ''; } }
