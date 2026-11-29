// On the Mac that builds the app (28 Nov 2026): prove that an installed Antogo can replace itself from the signed
// disk image just built, with the very code the app uses. A copy of the app stands in for the one in Applications,
// marked so the old one can be told from the new; a short-lived process stands in for the app closing.
// Usage: node scripts/prove-self-update.cjs <Antogo.app> <Antogo.dmg> <folder to work in>
const fs = require('fs');
const path = require('path');
const { execFile, execFileSync, spawn } = require('child_process');
const { createInstaller } = require('../desktop/install.cjs');

const [app, dmg, work] = process.argv.slice(2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const home = path.join(work, 'Applications');
  const bundle = path.join(home, 'Antogo.app');
  fs.rmSync(home, { recursive: true, force: true });
  fs.mkdirSync(home, { recursive: true });
  execFileSync('/usr/bin/ditto', [app, bundle]);
  const marker = path.join(bundle, 'Contents', 'Resources', 'the-older-one');
  fs.writeFileSync(marker, 'this is the app being replaced');
  const closing = spawn('/bin/sleep', ['3'], { stdio: 'ignore' });
  const installer = createInstaller({
    run: (cmd, args) => new Promise((ok) => execFile(cmd, args, { maxBuffer: 8e6 }, (err, out, errOut) => ok({ code: err ? (typeof err.code === 'number' ? err.code : 1) : 0, out: `${out || ''}${errOut || ''}` }))),
    fs, exe: path.join(bundle, 'Contents', 'MacOS', 'Antogo'), pid: closing.pid, platform: process.platform,
    tmp: () => fs.mkdtempSync(path.join(work, 'update-')),
    launch: (script) => { spawn('/bin/sh', [script], { detached: true, stdio: 'ignore' }).unref(); },
  });
  if (!installer.can()) throw new Error(`cannot install: ${installer.why()}`);
  await installer.install(dmg);
  console.log('Copied beside the app and checked; waiting for the swap.');
  if (!fs.existsSync(marker)) throw new Error('the app was replaced before the old one had closed');
  let swapped = false;
  for (let i = 0; i < 150 && !swapped; i++) { await sleep(200); swapped = fs.existsSync(bundle) && !fs.existsSync(marker); }
  if (!swapped) throw new Error('the app was not replaced within 30 seconds');
  execFileSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', bundle]);
  const left = fs.readdirSync(home);
  if (left.length !== 1) throw new Error(`something was left behind beside the app: ${left.join(', ')}`);
  // The new one was opened.
  let running = '';
  for (let i = 0; i < 100 && !running; i++) { await sleep(200); try { running = execFileSync('/usr/bin/pgrep', ['-f', path.join(bundle, 'Contents', 'MacOS', 'Antogo')]).toString().trim(); } catch { /* not yet */ } }
  if (!running) throw new Error('the newer app was not opened after the swap');
  console.log(`Replaced, signature intact, and running (process ${running.split('\n')[0]}).`);
  try { execFileSync('/usr/bin/pkill', ['-f', path.join(bundle, 'Contents', 'MacOS', 'Antogo')]); } catch { /* already gone */ }
})().catch((e) => { console.error(`SELF-UPDATE NOT PROVEN: ${e.message}`); process.exit(1); });
