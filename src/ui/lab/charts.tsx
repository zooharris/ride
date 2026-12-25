import type { LabChart } from './types';
import { durabilityChart, fitnessChart, powerChart, recordsChart } from './chartsA';
import { recoveryChart, weightChart, yearChart, zonesChart } from './chartsB';
import { breathChart, compareChart, heartChart, pedalChart } from './chartsC';
import { aerobicChart, keyChart, overlayChart, testsChart, totalsChart, weekLoadChart } from './chartsD';

import { ftpChart } from './chartsE';

export type { LabChart, Ready } from './types';

/** The Lab's designed charts, in the order their tiles are shown. */
export const LAB_CHARTS: LabChart[] = [overlayChart, fitnessChart, ftpChart, powerChart, recordsChart, zonesChart, heartChart, compareChart, breathChart, durabilityChart, yearChart, recoveryChart, weightChart, pedalChart, weekLoadChart, aerobicChart, totalsChart, keyChart, testsChart];

/** Those offered to this rider. */
export const chartsShown = () => LAB_CHARTS.filter((c) => !c.hidden?.());

// Heart-rate records are a group of Records now (29 Nov 2026): an old link or pin to their own page lands there.
export const chartById = (id: string) => LAB_CHARTS.find((c) => c.id === (id === 'hrrecords' ? 'records' : id));
