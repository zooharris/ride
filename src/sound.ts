/**
 * Cockpit's voice and tones (corrections of 10 Dec, item 2). In the iPhone app they are played by the app's own side
 * (ios/App/App/RideSound.swift), which goes on playing with the phone locked in a pocket, over music (which dips and
 * comes back) and through headphones or a speaker, as iOS routes any sound. In a browser they play in the page.
 *
 * Nothing is played while the rider has sounds off, and nothing is held open between sounds: each spoken line or set
 * of tones asks for the sound, and lets it go when done. Which sounds play stays with the rider's Sound settings,
 * checked by the hub before it asks; this module only adds the one rule every sound shares (Sounds off is silence).
 */
export interface Note { hz: number; at: number; len: number; loud: number }

/** The app's own side, as the pages see it (in a browser there is none). */
export interface SoundPort {
  soundSay(o: { words: string }): Promise<void>;
  soundNotes(o: { notes: Note[] }): Promise<void>;
}

/** The page's own sound, for a browser. */
export const webSound = {
  audio: undefined as AudioContext | undefined,
  say(words: string): void {
    try { speechSynthesis.cancel(); speechSynthesis.speak(new SpeechSynthesisUtterance(words)); } catch { /* no voice here */ }
  },
  notes(notes: Note[]): void {
    try {
      const a = (this.audio ??= new AudioContext());
      void a.resume();
      for (const n of notes) {
        const o = a.createOscillator(), g = a.createGain(), at = a.currentTime + n.at;
        o.frequency.value = n.hz; o.connect(g); g.connect(a.destination);
        g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(n.loud, at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, at + n.len);
        o.start(at); o.stop(at + n.len + 0.02);
      }
    } catch { /* no sound here */ }
  },
  /** Called from a tap, when a browser lets a page make sound. */
  ready(): void { try { void (this.audio ??= new AudioContext()).resume(); } catch { /* no sound here */ } },
};

export class Sound {
  constructor(private port: SoundPort | undefined, private muted: () => boolean, private web: Pick<typeof webSound, 'say' | 'notes'> = webSound) {}

  /** Speaks a line (a turn, a workout cue, a car behind). */
  say(words: string): void {
    if (this.muted() || !words.trim()) return;
    if (this.port) void this.port.soundSay({ words }).catch(() => undefined);
    else this.web.say(words);
  }

  /** Plays tones, each a pitch at its own moment (seconds from now), for its length, at its loudness (0 to 1). */
  notes(notes: Note[]): void {
    if (this.muted() || !notes.length) return;
    if (this.port) void this.port.soundNotes({ notes }).catch(() => undefined);
    else this.web.notes(notes);
  }

  /** Evenly spaced tones, as the workout and route chimes are. */
  chime(hz: number[], len: number, gap = 0.2, loud = 0.45): void {
    this.notes(hz.map((h, i) => ({ hz: h, at: i * gap, len, loud })));
  }
}
