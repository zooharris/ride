// Made-up texts for src/words.test.ts. A comment that says TSS, NP and strap is not counted.
import x from './strap';
type T = 'strap' | 'normalizedPower';
export const normalizedPower = x as T;
export const Sample = ({ tss, k }: { tss: number; k: string }) => (
  <div class="strap" title="Normalized power">
    {`${tss} TSS`} <b>NP</b> <i>IF</i> <p>Your intensity factor today.</p> <p>Training stress that day</p>
    <span>Efficiency factor</span> <span>W′ left</span> <span>FTP (estimated)</span> <p>Check the strap is snug.</p>
    <p>This is estimated from your rides over the last six weeks.</p> <p>Circulation, with almost no training stress.</p>
    <p>Hamstring stretch with strap</p> {k === 'strap' ? 'normalizedPower' : ''} <p>If you ride, W is for watts.</p>
    <p>Pedalling, and its color.</p>
  </div>
);
