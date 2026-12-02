/** Sunrise and sunset for a place and day, from the standard almanac approximation: good to a minute or two, which is all a rider needs. */
const rad = Math.PI / 180;
export function sunTimes(lat: number, lon: number, day: Date): { rise: Date; set: Date } | undefined {
  const start = Date.UTC(day.getUTCFullYear(), 0, 0);
  const n = Math.floor((Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate()) - start) / 86400000);
  const at = (rising: boolean) => {
    const t = n + ((rising ? 6 : 18) - lon / 15) / 24;
    const M = 0.9856 * t - 3.289;
    let L = M + 1.916 * Math.sin(M * rad) + 0.02 * Math.sin(2 * M * rad) + 282.634;
    L = ((L % 360) + 360) % 360;
    let RA = Math.atan(0.91764 * Math.tan(L * rad)) / rad;
    RA = ((RA % 360) + 360) % 360;
    RA = (RA + Math.floor(L / 90) * 90 - Math.floor(RA / 90) * 90) / 15;
    const sinDec = 0.39782 * Math.sin(L * rad), cosDec = Math.cos(Math.asin(sinDec));
    const cosH = (Math.cos(90.833 * rad) - sinDec * Math.sin(lat * rad)) / (cosDec * Math.cos(lat * rad));
    if (cosH > 1 || cosH < -1) return undefined;
    const H = (rising ? 360 - Math.acos(cosH) / rad : Math.acos(cosH) / rad) / 15;
    const UT = (((H + RA - 0.06571 * t - 6.622 - lon / 15) % 24) + 24) % 24;
    return new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate()) + UT * 3600000);
  };
  const rise = at(true), set = at(false);
  if (!rise || !set) return undefined;
  // Either may fall on the neighbouring UTC day; they are brought to the pair that brackets local noon.
  const noon = day.getTime();
  const near = (d: Date) => new Date(d.getTime() + Math.round((noon - d.getTime()) / 86400000) * 86400000);
  return { rise: near(rise), set: near(set) };
}
