/**
 * An amount rounded to a whole number first and split into sixties after: minutes into hours and minutes, seconds into
 * minutes and seconds (25 Dec 2026, the third tester's fault 8). Rounding what is left over instead turned 2 hours,
 * 59 minutes and 40 seconds into "2h60". Everything that writes a length of time splits it here.
 */
export const sixties = (x: number): [number, number] => { const r = Math.round(x); return [Math.floor(r / 60), r % 60]; };
const two = (n: number) => String(n).padStart(2, '0');
/** Hours into "2h", "2h05" or "45 min". */
export const hoursShort = (hours: number, under = ' min'): string => { const [h, m] = sixties(hours * 60); return h ? `${h}h${m ? two(m) : ''}` : `${m}${under}`; };
/** Hours into "2h05", "2h00", "0h45". */
export const hoursFull = (hours: number): string => { const [h, m] = sixties(hours * 60); return `${h}h${two(m)}`; };
/** Hours into "2 h 05". */
export const hoursSpaced = (hours: number): string => { const [h, m] = sixties(hours * 60); return `${h} h ${two(m)}`; };
