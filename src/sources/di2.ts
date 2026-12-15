/**
 * Shimano Di2 buttons (4 Dec, build 5, a trial). A button the rider has set to a D-Fly channel in Shimano's E-Tube app
 * is reported over Bluetooth as five bytes: a counter, then one byte for each of the four channels. A channel's high
 * four bits say how it was pressed (1 short, 2 long, 4 double; F means the channel has no button); its low four bits
 * change with each press. Shimano publishes none of this: it is as several open projects found it, written here afresh.
 */

export const DI2_BUTTONS = '00002ac2-5348-494d-414e-4f5f424c4500';
export type Press = 'short' | 'long' | 'double';
export interface Di2Press { ch: 1 | 2 | 3 | 4; press: Press }
const KIND: Record<number, Press> = { 0x1: 'short', 0x2: 'long', 0x4: 'double' };

export class Di2Decoder {
  private counter?: number;
  private chans?: number[];
  /** The presses in one report. The first report after connecting only repeats the last press from before, so it is not a press. */
  packet(b: Uint8Array): Di2Press[] {
    if (b.length < 5) return [];
    const counter = b[0], chans = [b[1], b[2], b[3], b[4]];
    const first = this.counter == null;
    const same = counter === this.counter;
    const was = this.chans;
    this.counter = counter; this.chans = chans;
    if (first || same) return [];
    const out: Di2Press[] = [];
    chans.forEach((v, i) => {
      if ((v & 0xf0) === 0xf0) return; // no button on this channel
      if (was && was[i] === v) return; // this channel did not change
      const press = KIND[v >> 4];
      if (press) out.push({ ch: (i + 1) as Di2Press['ch'], press });
    });
    return out;
  }
}

/** The jobs a Di2 button can be given: the twelve of board 193 (5 Dec). A press does the same job on every screen. */
export type Di2Job = 'none' | 'nextPage' | 'prevPage' | 'lap' | 'pauseResume' | 'dismissAlert' | 'nextLightSet' | 'playPause' | 'nextSong' | 'prevSong' | 'louder' | 'softer' | 'cameraPhoto' | 'cameraRecording' | 'cameraClip';
export const DI2_JOBS: Array<[Di2Job, string]> = [
  ['nextPage', 'Next page'], ['prevPage', 'Previous page'], ['lap', 'Lap'], ['pauseResume', 'Pause or resume'], ['dismissAlert', 'Dismiss alert'], ['nextLightSet', 'Next light set'],
  ['playPause', 'Play or pause'], ['nextSong', 'Next song'], ['prevSong', 'Previous song'], ['louder', 'Louder'], ['softer', 'Softer'],
  // A camera (addendum of 14 Dec, part 7). Cockpit never does any of these by itself.
  ['cameraPhoto', 'Camera: photo'], ['cameraRecording', 'Camera: recording on/off'], ['cameraClip', 'Camera: clip start/stop'], ['none', 'Nothing'],
];
/** How much one press of Louder or Softer changes the volume. */
export const DI2_VOLUME_STEP = 0.1;
/** Unless the rider changes them: channel 1 forward, channel 2 back; a long press plays or pauses, or marks a lap. */
export const DI2_DEFAULT: Record<string, Di2Job> = {
  '1.short': 'nextPage', '1.long': 'playPause', '1.double': 'nextSong',
  '2.short': 'prevPage', '2.long': 'lap', '2.double': 'prevSong',
  '3.short': 'none', '3.long': 'none', '3.double': 'none',
  '4.short': 'none', '4.long': 'none', '4.double': 'none',
};
