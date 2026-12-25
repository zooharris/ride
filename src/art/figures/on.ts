/**
 * THE SWITCH (24 Dec 2026): the figures that the app draws, on the app's own screens. Off until the owner has seen them:
 * with it off every screen shows the pictures it showed before. A build made for looking at them sets VITE_FIGURES=1.
 * The sample page at #/dev/figures shows them either way; nothing links to it.
 */
export const FIGURES_ON: boolean = import.meta.env.VITE_FIGURES === '1';
