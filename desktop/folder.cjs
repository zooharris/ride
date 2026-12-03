// The folder the rider chose to keep their devices in step (2 Dec 2026), as the Mac app's own side offers it to the
// pages. The pages never name a place on the computer: they ask for the folder to be chosen (the Mac's own "choose a
// folder" window), and from then on only for files inside it, by a path relative to it. Which folder it is, is kept
// in a small file of the app's own, so it is still held the next time the app opens.
const path = require('path');

/** A path inside the folder, or an error: never one that climbs out of it. */
function inside(root, rel) {
  if (typeof rel !== 'string' || rel.includes('\0')) throw new Error('Not a file name.');
  const full = path.resolve(root, rel);
  if (full !== root && !full.startsWith(root + path.sep)) throw new Error('Outside the chosen folder.');
  return full;
}
/** iCloud Drive lists a file it has taken off this Mac as ".name.icloud": the name it stands for. */
const standsFor = (name) => { const m = /^\.(.+)\.icloud$/.exec(name); return m ? m[1] : null; };

function createFolder({ fs, keptFile, choose, download }) {
  const kept = () => { try { const k = JSON.parse(fs.readFileSync(keptFile, 'utf8')); return typeof k.root === 'string' ? k.root : null; } catch { return null; } };
  const root = () => {
    const r = kept();
    if (!r) { const e = new Error('No folder is chosen on this Mac.'); e.kind = 'unreachable'; throw e; }
    try { if (!fs.statSync(r).isDirectory()) throw new Error(); } catch { const e = new Error('The folder cannot be found. It may have been moved or renamed, or its storage app may be signed out.'); e.kind = 'unreachable'; throw e; }
    return r;
  };
  const label = (r) => {
    const parts = r.split(path.sep);
    const where = r.includes('com~apple~CloudDocs') ? 'iCloud Drive' : /Dropbox/i.test(r) ? 'Dropbox' : /OneDrive/i.test(r) ? 'OneDrive' : /GoogleDrive|Google Drive/i.test(r) ? 'Google Drive' : null;
    return where ? `${parts[parts.length - 1]}, in ${where}` : parts[parts.length - 1];
  };
  return {
    async choose() {
      const picked = await choose();
      if (!picked) return null;
      fs.writeFileSync(keptFile, JSON.stringify({ root: picked, at: new Date().toISOString() }), { mode: 0o600 });
      return { label: label(picked) };
    },
    held() { const r = kept(); return r ? { label: label(r) } : null; },
    forget() { try { fs.unlinkSync(keptFile); } catch { /* none kept */ } return true; },
    list(dir) {
      const full = inside(root(), dir || '.');
      let names;
      try { names = fs.readdirSync(full, { withFileTypes: true }); } catch (e) { if (e.code === 'ENOENT') return []; throw e; }
      const out = [];
      for (const d of names) {
        const stand = standsFor(d.name);
        if (stand) { out.push({ name: stand, cloudOnly: true }); continue; }
        if (d.name.startsWith('.') || d.name.endsWith('.tmp')) continue;
        if (d.isDirectory()) { out.push({ name: d.name, dir: true }); continue; }
        let st; try { st = fs.statSync(path.join(full, d.name)); } catch { continue; }
        out.push({ name: d.name, size: st.size, modified: st.mtimeMs });
      }
      return out;
    },
    read(rel) {
      const full = inside(root(), rel);
      try { return fs.readFileSync(full, 'utf8'); }
      catch (e) {
        if (e.code !== 'ENOENT') throw e;
        // Listed by iCloud Drive but not on this Mac: ask for it, and say it is still arriving.
        const stub = path.join(path.dirname(full), `.${path.basename(full)}.icloud`);
        if (fs.existsSync(stub)) { try { download(full); } catch { /* asked again next round */ } const err = new Error('This file has not arrived on this Mac yet.'); err.kind = 'arriving'; throw err; }
        return null;
      }
    },
    /** A file's bytes (a ride's original file), or null when there is no such file. */
    readBytes(rel) {
      const full = inside(root(), rel);
      try { return new Uint8Array(fs.readFileSync(full)); }
      catch (e) {
        if (e.code !== 'ENOENT') throw e;
        const stub = path.join(path.dirname(full), `.${path.basename(full)}.icloud`);
        if (fs.existsSync(stub)) { try { download(full); } catch { /* asked again next round */ } const err = new Error('This file has not arrived on this Mac yet.'); err.kind = 'arriving'; throw err; }
        return null;
      }
    },
    writeBytes(rel, bytes) {
      if (!bytes || typeof bytes.byteLength !== 'number') throw new Error('Nothing to write.');
      const full = inside(root(), rel);
      try {
        fs.mkdirSync(path.dirname(full), { recursive: true });
        const tmp = `${full}.tmp`;
        fs.writeFileSync(tmp, Buffer.from(bytes.buffer ? new Uint8Array(bytes.buffer, bytes.byteOffset || 0, bytes.byteLength) : bytes));
        fs.renameSync(tmp, full);
      } catch (e) { const err = new Error(`The folder cannot be written to (${e.code || e.message}).`); err.kind = 'unwritable'; throw err; }
      return true;
    },
    write(rel, text) {
      if (typeof text !== 'string') throw new Error('Nothing to write.');
      const full = inside(root(), rel);
      try {
        fs.mkdirSync(path.dirname(full), { recursive: true });
        // Written beside itself and moved into place, so no other device is ever handed half a file. Storage
        // services do not carry ".tmp" files.
        const tmp = `${full}.tmp`;
        fs.writeFileSync(tmp, text);
        fs.renameSync(tmp, full);
      } catch (e) { const err = new Error(`The folder cannot be written to (${e.code || e.message}).`); err.kind = 'unwritable'; throw err; }
      return true;
    },
  };
}

module.exports = { createFolder, inside, standsFor };
