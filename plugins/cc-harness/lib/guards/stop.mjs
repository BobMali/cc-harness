import path from 'node:path';
import { checksByName, loadConfig } from '../config.mjs';
import { block, warn } from '../hook-io.mjs';
import { runChecks, formatFailure } from '../checks.mjs';
import { readMarker, writeMarker, clearMarker } from '../session.mjs';

export const name = 'stop';
export const event = 'Stop';

export function evaluate({ input, config, projectDir, dataDir, exec, fs }) {
  const sid = input.session_id;
  if (!sid) return null;
  const marker = readMarker(dataDir, sid);
  if (!marker || !marker.dirty) return null;
  const { maxBlocks } = config.guards.stop;
  const failure = firstFailure(dirtiedProjects(marker, projectDir, config, fs), { projectDir, exec, fs });
  if (!failure) { clearMarker(dataDir, sid); return null; }
  const blocks = (marker.blocks ?? 0) + 1;
  if (blocks <= maxBlocks) {
    writeMarker(dataDir, sid, { ...marker, blocks });
    return block(`cc-harness stop gate (${blocks}/${maxBlocks}): the definition of done is not met${failure.where}.\n${formatFailure(failure.failed)}`);
  }
  clearMarker(dataDir, sid);
  return warn(`cc-harness: stop gate released after ${maxBlocks} blocks; check "${failure.failed.name}" is still failing${failure.where}.`);
}

// Every project the session edited, each with its own config. A marker from before roots were
// recorded names none, which means the hook's own project. A root whose config is gone (a
// removed worktree) has nothing left to check.
function dirtiedProjects(marker, projectDir, config, fs) {
  const roots = Array.isArray(marker.roots) && marker.roots.length ? marker.roots : [projectDir];
  const projects = [];
  for (const root of roots) {
    if (path.resolve(root) === path.resolve(projectDir)) { projects.push({ root, config }); continue; }
    if (!fs.existsSync(root)) continue;
    const loaded = loadConfig(root);
    if (loaded.status === 'ok') projects.push({ root, config: loaded.config });
  }
  return projects;
}

function firstFailure(projects, { projectDir, exec, fs }) {
  for (const { root, config } of projects) {
    const r = runChecks(checksByName(config, config.guards.stop.checks), { projectDir: root, exec, fs });
    if (!r.ok) return { failed: r.failed, where: path.resolve(root) === path.resolve(projectDir) ? '' : ` in ${root}` };
  }
  return null;
}
