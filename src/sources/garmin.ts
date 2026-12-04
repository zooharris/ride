/**
 * Opening a session with a Garmin Varia radar or camera light, so that the radar sends its fuller stream and the light
 * accepts a change of mode. The device expects a fixed exchange first; it is neither secret nor worked out from a key,
 * and nothing here comes from the maker. The order and the bytes follow other riders' published notes and a published
 * reference (github.com/partymola/bike-radar-docs and the overlay app beside it); the code is Antogo's own.
 *
 * What matters most, from those notes: the radar's plain stream must NOT be listened to first (that holds the radar to
 * the plain stream until it is next switched off and on), and the battery level must be read and listened to before
 * the session opens.
 */
export const G = (tail: string) => `6a4e${tail}-667b-11e3-949a-0800200c9a66`;
export const SETUP = G('2800'), CONTROL = G('2f00'), CONTROL_IO = G('2f11'), CONTROL_STATE = G('2f14');
export const BATTERY_SERVICE = '180f', BATTERY = '2a19', INFO_SERVICE = '180a';

/** The few things the exchange needs of a held device. The hub supplies them; a test supplies pretend ones. */
export interface Link {
  write(service: string, characteristic: string, bytes: Uint8Array, noReply?: boolean): Promise<void>;
  listen(service: string, characteristic: string): Promise<void>;
  read(service: string, characteristic: string): Promise<void>;
  wait(ms: number): Promise<void>;
  /** The next packet from one place that passes the test and has not been taken before, or nothing once the time is up. */
  reply(characteristic: string, test: (b: Uint8Array) => boolean, ms: number): Promise<Uint8Array | undefined>;
}

export const hex = (s: string): Uint8Array => Uint8Array.from(s.match(/../g) ?? [], (h) => parseInt(h, 16));
const join = (...parts: Uint8Array[]) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };

/** The part every device of the family shares. Returns the byte the device hands out for what follows, or nothing if it did not answer. */
async function open(l: Link, tx: string, rx: string): Promise<number | undefined> {
  await l.listen(SETUP, rx);
  await l.listen(CONTROL, CONTROL_IO);
  await l.wait(400);
  await l.read(BATTERY_SERVICE, BATTERY);
  await l.wait(250);
  await l.listen(BATTERY_SERVICE, BATTERY);
  await l.wait(400);
  const say = (bytes: Uint8Array) => l.write(SETUP, tx, bytes, true);
  await say(hex('00050000000000414d560000'));
  if (!(await l.reply(rx, (b) => b.length > 1 && b[1] === 0x06, 2500))) return undefined;
  await l.wait(400);
  await say(hex('00000000000000414d56040000'));
  const a = await l.reply(rx, (b) => b.length >= 14 && b[1] === 0x01 && b[10] === 0x04, 2500);
  if (!a) return undefined;
  const p = a[13];
  await l.wait(50);
  for (const [n, ms] of [[0, 80], [1, 180], [2, 90], [3, 100], [4, 170]]) { await say(Uint8Array.from([p, n])); await l.wait(ms); }
  return p;
}

const text = (s: string) => { const t = s.replace(/[^\x20-\x7e]/g, '').slice(0, 32); return Uint8Array.from([t.length, ...Array.from(t, (c) => c.charCodeAt(0))]); };

/** Ask the newest radar for its fuller stream. True once the radar has been asked in full; whether it then sends is for the caller to see. */
export async function openRadar(l: Link, radarFull: string, radarService: string): Promise<boolean> {
  const tx = G('2821'), rx = G('2811');
  if ((await open(l, tx, rx)) == null) return false;
  const say = (bytes: Uint8Array) => l.write(SETUP, tx, bytes, true);
  await say(hex('00000000000000414d56010002'));
  await l.wait(5);
  await say(hex('00000000000000414d56160000'));
  const b = await l.reply(rx, (r) => r.length >= 11 && r[1] === 0x01 && r[10] === 0x16, 2500);
  if (!b) return false;
  const cmd = b.length > 13 ? b[13] : 0;
  const push = await l.reply(rx, (r) => r.length > 20 && r[0] >= 0x80, 2500);
  if (!push) return false;
  const e0 = push[0], e1 = (e0 + 1) & 0xff;
  await l.wait(20);
  await say(join(Uint8Array.from([cmd]), hex('0119000000')));
  await l.wait(15);
  // What this app is, as the radar expects to be told: who is asking, and on what.
  const who = join(text('Antogo Cockpit'), text('Apple'), text('iPhone'), hex('01148400'));
  const frames: Array<[number, string, number, Uint8Array?]> = [
    [e0, '4000023f058813a013029608ffffffffffff9b2fffff', 180, who],
    [e0, '81000209010481ba13039de900', 130],
    [e0, '820002130432800c010101010101010380100404f66a00', 110],
    [e0, 'c3000218032b8101010101010204010102040101046a024203d21000', 85],
    [e1, '44000211010482b41301010101010101010398dd00', 60],
  ];
  for (const [lead, body, ms, tail] of frames) { await say(join(Uint8Array.from([lead]), hex(body), tail ?? new Uint8Array())); await l.wait(ms); }
  await l.wait(20);
  await l.read(INFO_SERVICE, '2a24');
  await l.wait(140);
  await l.listen(radarService, radarFull);
  await l.wait(140);
  await l.read(INFO_SERVICE, '2a26');
  await l.wait(90);
  await l.read(INFO_SERVICE, '2a25');
  // The tail light's state is safe to listen to once the fuller stream has been asked for.
  await l.listen(CONTROL, CONTROL_STATE);
  return true;
}

/** Open the camera light at the front, so that it accepts a change of mode and reports the mode it is in. */
export async function openCameraLight(l: Link): Promise<boolean> {
  const tx = G('2820'), rx = G('2810');
  if ((await open(l, tx, rx)) == null) return false;
  const say = (bytes: Uint8Array) => l.write(SETUP, tx, bytes, true);
  const answered = (r: Uint8Array) => r.length >= 12 && r[8] === 0x41 && r[9] === 0x4d && r[10] === 0x56 && r[11] === 0x18;
  for (const frame of ['0000000000000000414d561802', '0002000000000000414d561882', '0000000000000000414d561802']) {
    await say(hex(frame));
    if (!(await l.reply(rx, answered, 2500))) return false;
  }
  await l.listen(CONTROL, CONTROL_STATE);
  return true;
}

/** The bytes that set the camera light's mode (1 High … 5 Day flash, 6 Off), and the tail light's (by its type byte). */
export const cameraLightCommand = (mode: number) => Uint8Array.from([0x07, 0x00, mode]);
export const tailLightCommand = (type: number) => Uint8Array.from([0x06, 0x09, 0x01, type]);
