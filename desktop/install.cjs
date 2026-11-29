// The Mac app replaces itself with the newer one it downloaded, and starts again (28 Nov 2026). Until now the rider
// was shown the disk image and had to drag the app into Applications and answer "Replace", with nothing to say it was
// done. Now the app opens the downloaded disk image out of sight, checks that the app inside is signed by the same
// developer as this one, copies it beside this app, and hands over to a small helper that waits for this app to
// close, swaps the two, and opens the new one. If any step cannot be done, nothing is changed and the rider is
// offered the disk image as before.
const path = require('path');

/** The developer's team in what codesign prints for an app; undefined when it is not signed by a team. */
function teamOf(text) {
  const m = /^TeamIdentifier=(.+)$/m.exec(String(text || ''));
  const t = m ? m[1].trim() : '';
  return t && t !== 'not set' ? t : undefined;
}

/** The app bundle a running program sits in: ".../Antogo.app" from ".../Antogo.app/Contents/MacOS/Antogo". */
function bundleOf(exe) {
  const m = /^(.*\.app)\/Contents\/MacOS\/[^/]+$/.exec(String(exe || ''));
  return m ? m[1] : undefined;
}

/** Why this app cannot replace itself where it is, in words; undefined when it can. */
function cannot({ platform, bundle, writable }) {
  if (platform !== 'darwin') return 'this is not a Mac';
  if (!bundle) return 'the app could not find itself';
  if (bundle.startsWith('/Volumes/')) return 'the app is running from the disk image, not from Applications';
  if (bundle.includes('/AppTranslocation/')) return 'the app has not been moved into Applications yet';
  if (!writable(path.dirname(bundle))) return 'the folder the app is in cannot be changed from this account';
  return undefined;
}

const q = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;

/**
 * The helper: wait for this app to close (up to a minute), move it aside, move the new one into its place, open it,
 * and remove the old one. If the new one cannot be moved in, the old one is put back and opened, so the rider is
 * never left without the app.
 */
function swapScript({ pid, bundle, staged, old }) {
  return [
    '#!/bin/sh',
    `n=0; while kill -0 ${Number(pid)} 2>/dev/null && [ $n -lt 300 ]; do sleep 0.2; n=$((n+1)); done`,
    // Still open after a minute: leave everything as it is.
    `if kill -0 ${Number(pid)} 2>/dev/null; then rm -rf ${q(staged)}; exit 1; fi`,
    `if ! mv ${q(bundle)} ${q(old)}; then rm -rf ${q(staged)}; open ${q(bundle)}; exit 1; fi`,
    `if ! mv ${q(staged)} ${q(bundle)}; then mv ${q(old)} ${q(bundle)}; rm -rf ${q(staged)}; open ${q(bundle)}; exit 1; fi`,
    `rm -rf ${q(old)}`,
    `open ${q(bundle)}`,
    '',
  ].join('\n');
}

/**
 * run(cmd, args) resolves { code, out } (both of the command's outputs together); fs: Node's; exe: this program;
 * pid: this program's; tmp(): a folder for the moment; launch(script): starts the helper so that it outlives this
 * app. `name` is the app's name inside the disk image.
 */
function createInstaller({ run, fs, exe, pid, platform, tmp, launch, name = 'Antogo.app' }) {
  const bundle = bundleOf(exe);
  const writable = (dir) => { try { fs.accessSync(dir, fs.constants.W_OK); return true; } catch { return false; } };
  const why = () => cannot({ platform, bundle, writable });
  const must = async (cmd, args, what) => { const r = await run(cmd, args); if (r.code !== 0) throw new Error(what); return r.out; };

  async function install(dmg) {
    const no = why();
    if (no) throw new Error(no);
    const dir = tmp();
    const mount = path.join(dir, 'image');
    const staged = path.join(path.dirname(bundle), `.${path.basename(bundle, '.app')}-newer-${pid}.app`);
    const old = path.join(path.dirname(bundle), `.${path.basename(bundle, '.app')}-older-${pid}.app`);
    let mounted = false;
    try {
      fs.mkdirSync(mount, { recursive: true });
      await must('/usr/bin/hdiutil', ['attach', dmg, '-nobrowse', '-readonly', '-noautoopen', '-mountpoint', mount], 'the downloaded disk image could not be opened');
      mounted = true;
      const src = path.join(mount, name);
      if (!fs.existsSync(src)) throw new Error('the downloaded disk image has no app in it');
      // The same developer as this app, and nothing in it altered since it was signed.
      await must('/usr/bin/codesign', ['--verify', '--deep', '--strict', src], 'the downloaded app failed its signature check');
      const mine = teamOf((await run('/usr/bin/codesign', ['-dv', '--verbose=2', bundle])).out);
      const theirs = teamOf((await run('/usr/bin/codesign', ['-dv', '--verbose=2', src])).out);
      if (!mine || mine !== theirs) throw new Error('the downloaded app is not signed by the same developer as this one');
      fs.rmSync(staged, { recursive: true, force: true });
      await must('/usr/bin/ditto', [src, staged], 'the newer app could not be copied beside this one');
      await must('/usr/bin/codesign', ['--verify', '--deep', '--strict', staged], 'the copy of the newer app failed its signature check');
    } catch (e) {
      try { fs.rmSync(staged, { recursive: true, force: true }); } catch { /* never made */ }
      throw e;
    } finally {
      if (mounted) await run('/usr/bin/hdiutil', ['detach', mount, '-force']);
    }
    const script = path.join(dir, 'swap.sh');
    fs.writeFileSync(script, swapScript({ pid, bundle, staged, old }), { mode: 0o700 });
    launch(script);
    return true;
  }

  return { can: () => !why(), why, install, bundle };
}

module.exports = { createInstaller, teamOf, bundleOf, cannot, swapScript };
