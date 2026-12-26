// Fetches the calculation engine of Path of Building for PoE2 into engine/, without its window and pictures.
//   npm run engine            the version named in engine.json
//   npm run engine -- latest  the newest release. engine.json changes only if the engine tests pass with it.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = 'https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2.git';
const FILES = ['/src/Launch.lua', '/src/GameVersions.lua', '/src/HeadlessWrapper.lua', '/src/_SimpleGraphic.def.lua', '/src/Modules/**/*.lua', '/src/Classes/**/*.lua', '/src/Data/**/*.lua', '/src/TreeData/*/tree.lua', '/runtime/lua/', '/runtime/lua51.dll', '/manifest.xml', '/LICENSE.md'];

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const pin = path.join(root, 'engine.json'), out = path.join(root, 'engine'), next = path.join(root, 'engine.new'), old = path.join(root, 'engine.old');
const git = (...a) => execFileSync('git', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();
const want = JSON.parse(readFileSync(pin, 'utf8')), latest = process.argv[2] === 'latest';

let { version } = want;
if (latest) {
  const tags = [...git('ls-remote', '--tags', REPO).matchAll(/refs\/tags\/v(\d+)\.(\d+)\.(\d+)$/gm)].map((m) => m.slice(1).map(Number));
  version = tags.sort((a, b) => b[0] - a[0] || b[1] - a[1] || b[2] - a[2])[0].join('.');
}
const tmp = mkdtempSync(path.join(tmpdir(), 'pob-engine-'));
try {
  git('-c', 'advice.detachedHead=false', 'clone', '-q', '--depth', '1', '--branch', `v${version}`, '--filter=blob:none', '--no-checkout', REPO, tmp);
  const commit = git('-C', tmp, 'rev-parse', 'HEAD');
  if (version === want.version && commit !== want.commit) throw new Error(`v${version} is not the commit named in engine.json. Nothing was changed.`);
  git('-C', tmp, 'sparse-checkout', 'set', '--no-cone', ...FILES);
  git('-C', tmp, 'checkout', '-q', commit);
  // Only the newest passive tree is needed, and it is the one new builds use.
  const tree = /latestTreeVersion\s*=\s*"([^"]+)"/.exec(readFileSync(path.join(tmp, 'src/GameVersions.lua'), 'utf8'))?.[1]
    ?? readdirSync(path.join(tmp, 'src/TreeData')).sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))[0];
  for (const d of readdirSync(path.join(tmp, 'src/TreeData'))) if (d !== tree) rmSync(path.join(tmp, 'src/TreeData', d), { recursive: true });
  for (const d of [next, old]) rmSync(d, { recursive: true, force: true });
  for (const d of ['src', 'runtime', 'manifest.xml', 'LICENSE.md']) cpSync(path.join(tmp, d), path.join(next, d), { recursive: true });
  writeFileSync(path.join(next, 'version.json'), JSON.stringify({ version, commit }));
  if (existsSync(out)) renameSync(out, old);
  renameSync(next, out);
  try {
    execFileSync(process.execPath, ['--test', path.join(root, 'test/engine.test.js')], { stdio: 'inherit', cwd: root });
  } catch (e) {
    rmSync(out, { recursive: true, force: true });
    if (existsSync(old)) renameSync(old, out);
    throw new Error(`The engine tests fail with v${version}, so the engine was left as it was.`, { cause: e });
  }
  rmSync(old, { recursive: true, force: true });
  if (version !== want.version) writeFileSync(pin, `${JSON.stringify({ version, commit }, null, 2)}\n`);
  console.log(`Path of Building engine v${version}${version === want.version ? '' : `, was v${want.version}`}, passive tree ${tree}`);
} finally { rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }); }
