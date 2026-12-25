// The folder the rider chose to keep their devices in step (2 Dec 2026), as the Mac app's own side offers it to the
// pages. The pages never name a place on the computer: they ask for the folder to be chosen (the Mac's own "choose a
// folder" window), and from then on only for files inside it, by a path relative to it. Which folder it is, is kept
// in a small file of the app's own, so it is still held the next time the app opens.
const path = require('path');

/** A path inside the folder, or an error: never one that climbs out of it. */
function inside(root, rel) {
  if (typeof rel !== 'string' || rel.includes('\0')) throw new Error('Not a file name.');
  const full = path.resolve(root, rel);
  if (full !== root && !full.startsWith(root + path.sep)) throw new Error('Outside the folder you chose.');
  return full;
}
/**
 * Which storage service a folder on this Mac is in, from where it is (10 Dec 2026), never from the folder's own name:
 * each service keeps its folders in a place of its own. iCloud Drive: ~/Library/Mobile Documents/com~apple~CloudDocs.
 * Dropbox, OneDrive and Google Drive on a current Mac: ~/Library/CloudStorage/<service>-<account>. Before that, each
 * had a folder of its own in the home folder (~/Dropbox, "~/Dropbox (Team)", ~/OneDrive, "~/OneDrive - Company",
 * "~/Google Drive"), and Google Drive's own drive under /Volumes. 'none' for a folder in none of these.
 */
function serviceOf(r) {
  const segs = String(r).split(path.sep).filter(Boolean);
  if (/\/Library\/Mobile Documents\/com~apple~CloudDocs(\/|$)/.test(`/${segs.join('/')}`)) return 'iCloud Drive';
  const byName = (n) => (/^Dropbox(\b|-|$)/i.test(n) ? 'Dropbox' : /^OneDrive(\b|-|$)/i.test(n) ? 'OneDrive' : /^(GoogleDrive|Google Drive)(\b|-|$)/i.test(n) ? 'Google Drive' : null);
  // ~/Library/CloudStorage/<service>-<account>/…
  const cs = segs.findIndex((x, i) => x === 'CloudStorage' && segs[i - 1] === 'Library');
  if (cs > 0 && segs[cs + 1]) return byName(segs[cs + 1]) ?? 'none';
  // /Users/<name>/<the service's own folder>/…
  if (segs[0] === 'Users' && segs.length >= 3) { const s = byName(segs[2]); if (s) return s; }
  // Google Drive's own drive: /Volumes/GoogleDrive/…
  if (segs[0] === 'Volumes' && segs[1] && /^GoogleDrive/i.test(segs[1])) return 'Google Drive';
  return 'none';
}

/** iCloud Drive lists a file it has taken off this Mac as ".name.icloud": the name it stands for. */
const standsFor = (name) => { const m = /^\.(.+)\.icloud$/.exec(name); return m ? m[1] : null; };

function createFolder({ fs, keptFile, choose, download }) {
  const kept = () => { try { const k = JSON.parse(fs.readFileSync(keptFile, 'utf8')); return typeof k.root === 'string' ? k.root : null; } catch { return null; } };
  const root = () => {
    const r = kept();
    if (!r) { const e = new Error('You have not chosen your Antogo folder on this Mac yet.'); e.kind = 'unreachable'; throw e; }
    try { if (!fs.statSync(r).isDirectory()) throw new Error(); } catch { const e = new Error('Your Antogo folder could not be found. It may have been moved or renamed, or you may be signed out of its storage app.'); e.kind = 'unreachable'; throw e; }
    return r;
  };
  // The folder as the pages are told of it: its name, with the service it is in, and that service on its own.
  const about = (r) => {
    const parts = r.split(path.sep);
    const service = serviceOf(r);
    return { label: service === 'none' ? parts[parts.length - 1] : `${parts[parts.length - 1]}, in ${service}`, service };
  };
  return {
    async choose() {
      const picked = await choose();
      if (!picked) return null;
      fs.writeFileSync(keptFile, JSON.stringify({ root: picked, at: new Date().toISOString() }), { mode: 0o600 });
      return about(picked);
    },
    held() { const r = kept(); return r ? about(r) : null; },
    forget() { try { fs.unlinkSync(keptFile); } catch { /* none kept */ } return true; },
    /** The folder this hold keeps, as a place on the computer: for the app's own side only, never given to the pages. */
    keptRoot: kept,
    /**
     * Take up the folder another hold has chosen (15 Dec 2026): this hold now keeps it, and the other lets go. A folder
     * chosen for the devices is held apart until the rider has gone on with it, so a Mac already in step keeps its folder
     * when the rider says "Not now", or the new folder fails its check.
     */
    adopt(from) {
      const picked = from.keptRoot();
      if (!picked) { const e = new Error('The folder you chose is no longer available. Choose your Antogo folder again.'); e.kind = 'unreachable'; throw e; }
      fs.writeFileSync(keptFile, JSON.stringify({ root: picked, at: new Date().toISOString() }), { mode: 0o600 });
      from.forget();
      return about(picked);
    },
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
      } catch (e) { const err = new Error(`Your Antogo folder could not be written to. The reason given was ${e.code || e.message}.`); err.kind = 'unwritable'; throw err; }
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
      } catch (e) { const err = new Error(`Your Antogo folder could not be written to. The reason given was ${e.code || e.message}.`); err.kind = 'unwritable'; throw err; }
      return true;
    },
  };
}

module.exports = { createFolder, inside, standsFor, serviceOf };
