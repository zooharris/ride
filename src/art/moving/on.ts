/**
 * THE SWITCH (25 Dec 2026): the new exercise pictures and their loop, on the app's own screens. Off until the owner has
 * accepted the pictures: with it off every screen shows what it showed before. A build made for looking at them sets
 * VITE_MOVING=1. The sample page at #/dev/moving shows the loop either way; nothing links to it.
 */
export const MOVING_ON: boolean = import.meta.env.VITE_MOVING === '1';
