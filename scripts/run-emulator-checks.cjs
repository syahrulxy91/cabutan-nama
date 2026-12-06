const { spawnSync } = require('node:child_process');
const path = require('node:path');

const suites = ['emulator-test.mjs', 'seating-emulator-test.mjs', 'awards-emulator-test.mjs'];
const webNode = process.env.CABUT_WEB_NODE;

if (!process.versions.node.startsWith('22.')) {
  throw new Error('Start the Firebase Emulator CLI with Node.js 22 on PATH.');
}
if (!webNode || !path.isAbsolute(webNode)) {
  throw new Error('Set CABUT_WEB_NODE to the absolute path of the Node.js 24 executable.');
}

const version = spawnSync(webNode, ['--version'], { encoding: 'utf8' });
if (version.error) throw version.error;
const nodeVersion = /^v24\.(\d+)\.\d+$/.exec(version.stdout.trim());
if (version.status !== 0 || !nodeVersion || Number(nodeVersion[1]) < 12) {
  throw new Error('CABUT_WEB_NODE must be Node.js 24.12.0 or newer in the 24 series.');
}

const requested = process.argv[2];
if (requested !== undefined && requested !== 'performance') {
  throw new Error('Use no argument for the integrated suites, or performance for the benchmark.');
}

console.log(`Node.js ${process.versions.node} (emulator launcher), ${version.stdout.trim()} (web SDK fixtures)`);
for (const suite of requested === 'performance' ? ['performance-benchmark.mjs'] : suites) {
  const result = spawnSync(webNode, [path.join(__dirname, suite)], { stdio: 'inherit' });
  if (result.error) throw result.error;
  console.log(`${suite}: exit=${result.status ?? result.signal}`);
  if (result.status !== 0) process.exit(result.status ?? 1);
}
