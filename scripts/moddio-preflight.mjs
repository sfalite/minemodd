import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const root = process.cwd();
const failures = [];
const checks = [];
function pass(message) { checks.push(message); }
function fail(message) { failures.push(message); }
function read(relativePath) {
  const target = path.join(root, relativePath);
  if (!fs.existsSync(target)) { fail(`Missing required file: ${relativePath}`); return ''; }
  return fs.readFileSync(target, 'utf8');
}
function parseJson(relativePath) {
  const raw = read(relativePath);
  if (!raw) return null;
  try { const value = JSON.parse(raw); pass(`Valid JSON: ${relativePath}`); return value; }
  catch (error) { fail(`Invalid JSON in ${relativePath}: ${error.message}`); return null; }
}

const manifest = parseJson('moddio.json');
const projectPackage = parseJson('package.json');
const npmPackage = parseJson('npm/package.json');
const npmLock = parseJson('npm/package-lock.json');
parseJson('tsconfig.json');
const sim = read('sim.ts');
const server = read('server.ts');
const worldgen = read('worldgen.ts');
const indexHtml = read('client/index.html');
read('client/main.ts');
read('client/renderer.ts');
read('client/ui.ts');
read('client/items.ts');

if (manifest) {
  for (const key of ['sim', 'server', 'client']) {
    if (typeof manifest[key] !== 'string' || !fs.existsSync(path.join(root, manifest[key]))) fail(`moddio.json: '${key}' does not point to an existing file.`);
    else pass(`moddio.json ${key} path exists`);
  }
  if (manifest.game !== 'minemodd') fail('moddio.json game slug changed unexpectedly; stop before publishing to avoid creating/updating the wrong game.');
  if (!Number.isInteger(manifest.tickRate) || manifest.tickRate < 1 || manifest.tickRate > 120) fail('moddio.json tickRate is invalid.');
}
if (projectPackage) {
  if (!projectPackage.devDependencies?.moddio) fail('Root package.json must pin the official moddio CLI in devDependencies.');
  if (Number.parseInt(String(projectPackage.engines?.node || '').replace(/[^0-9].*$/, ''), 10) < 22) fail('Root package.json must require Node.js 22 or newer for the current modd.io SDK.');
  for (const scriptName of ['preflight', 'security-check', 'publish']) if (!projectPackage.scripts?.[scriptName]) fail(`Root package.json is missing the '${scriptName}' script.`);
}
if (npmPackage && npmLock) {
  const lockRoot = npmLock.packages?.[''];
  if (!lockRoot) fail('npm/package-lock.json is missing packages[""] root metadata.');
  else {
    const declared = npmPackage.dependencies || {};
    const locked = lockRoot.dependencies || {};
    for (const [name, version] of Object.entries(declared)) {
      if (locked[name] !== version) fail(`npm lock mismatch for ${name}: package.json=${version}, lock=${locked[name] ?? 'missing'}.`);
    }
    for (const name of Object.keys(locked)) if (!(name in declared)) fail(`npm lock has undeclared root dependency: ${name}.`);
    if (Object.keys(declared).length === Object.keys(locked).length && Object.entries(declared).every(([name, version]) => locked[name] === version)) pass('npm/package-lock.json root dependency versions match npm/package.json');
  }
}

// The SDK scans the built sim/server bundle. Catch the most common restricted APIs at source level.
const stripped = (source) => source
  .replace(/\/\*[\s\S]*?\*\//g, ' ')
  .replace(/(^|[^:])\/\/.*$/gm, '$1 ')
  .replace(/(['"`])(?:\\.|(?!\1)[^\\])*?\1/g, ' ');
const simCode = stripped(sim);
const serverCode = stripped(server);
const simForbidden = [
  [/\bMath\s*\.\s*random\s*\(/, 'Math.random()'],
  [/\bnew\s+Date\b|\bDate\s*\.\s*now\s*\(/, 'Date/time access'],
  [/\b(?:setTimeout|setInterval|clearTimeout|clearInterval|requestAnimationFrame)\s*\(/, 'timer/frame API'],
  [/\bperformance\s*\./, 'performance API'],
  [/\bIntl\s*\./, 'Intl API'],
  [/\bcrypto\s*\./, 'crypto API'],
  [/\bWeakRef\b|\bFinalizationRegistry\b|\bSharedArrayBuffer\b|\bAtomics\s*\./, 'restricted shared/weak reference API'],
  [/\btoLocaleString\s*\(|\blocaleCompare\s*\(/, 'locale-dependent API'],
  [/\beval\s*\(|\bFunction\s*\(|\bimport\s*\(/, 'dynamic code/import API'],
  [/\bimport\s*\.\s*meta\b/, 'import.meta'],
];
for (const [pattern, label] of simForbidden) if (pattern.test(simCode)) fail(`sim.ts uses a restricted/non-deterministic API: ${label}.`);
if (!simForbidden.some(([pattern]) => pattern.test(simCode))) pass('sim.ts source scan found no common forbidden/non-deterministic APIs');
const serverForbidden = [
  [/\brequire\s*\(|\beval\s*\(|\bFunction\s*\(|\bimport\s*\(/, 'dynamic code/import API'],
  [/\bprocess\s*\.|\bfetch\s*\(|\bXMLHttpRequest\b|\bWebSocket\b|\bEventSource\b/, 'network/process API'],
  [/\bimportScripts\s*\(|\bdocument\s*\.|\bwindow\s*\.|\bnavigator\s*\.|\blocalStorage\b|\bsessionStorage\b|\blocation\s*\./, 'browser-only API'],
  [/\bimport\s*\.\s*meta\b/, 'import.meta'],
];
for (const [pattern, label] of serverForbidden) if (pattern.test(serverCode)) fail(`server.ts uses a restricted API: ${label}.`);
if (!serverForbidden.some(([pattern]) => pattern.test(serverCode))) pass('server.ts source scan found no common forbidden APIs');

if (indexHtml && !/<script\s+type=["']module["']\s+src=["']main\.js["']\s*>/i.test(indexHtml)) fail('client/index.html must load the bundled client entry (main.js) as a module.');
else pass('client HTML references the bundled main.js entry');
if (!/export\s+default\s+defineSim\s*\(/.test(sim)) fail('sim.ts does not export the default defineSim simulation.');
else pass('sim.ts exports the default modd.io simulation');
if (!/export\s+default\s+defineServer\s*\(/.test(server)) fail('server.ts does not export the default defineServer server.');
else pass('server.ts exports the default modd.io server');
if (!/function\s+generateTerrainChunk\s*\(/.test(worldgen)) fail('worldgen.ts is missing generateTerrainChunk.');
else pass('worldgen.ts contains the deterministic chunk generator');

console.log('Moddcraft source preflight (not the platform Security Check)');
for (const item of checks) console.log(`PASS  ${item}`);
for (const item of failures) console.error(`FAIL  ${item}`);
if (failures.length) {
  console.error(`\nPreflight failed with ${failures.length} issue(s). The official modd.io test/review has not been run.`);
  process.exitCode = 1;
} else {
  console.log('\nPreflight passed. This does not replace `moddio test` or the platform review.');
}
