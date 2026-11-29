/**
 * Deterministic unit tests for assessmentService.ts formulas.
 * Zero external test dependencies so tsc --noEmit compiles cleanly.
 */
import {
  FORMULA_VERSION,
  computeComplexity,
  computeEgress,
  computeSolar,
  computeFullAssessment,
  polygonAreaM2,
  estimateFloors,
} from './assessmentService';

function check(cond: boolean, msg: string) {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}

export function runAssessmentTests() {
  check(FORMULA_VERSION === '1.0.0', 'FORMULA_VERSION must be 1.0.0');

  const low = computeComplexity({
    floors: 1, footprintM2: 120, builtAreaM2: 120,
    estimatedOccupants: 4, numExits: 2, roofAreaM2: 120,
  });
  check(low.label === 'LOW' && low.score < 30, 'Low complexity check');

  const high = computeComplexity({
    floors: 10, footprintM2: 2000, builtAreaM2: 20000,
    estimatedOccupants: 30000, numExits: 0, roofAreaM2: 2000,
  });
  check(high.label === 'CRITICAL' && high.score === 100, 'Critical complexity cap check');

  const egress = computeEgress({
    floors: 2, footprintM2: 100, builtAreaM2: 200,
    estimatedOccupants: 26, numExits: 2, roofAreaM2: 100,
  });
  check(egress.label === 'GOOD' && egress.seconds > 20 && egress.seconds < 60, 'Egress GOOD check');

  const solar = computeSolar(1000, 1500);
  check(
    solar.roofPlateM2 === 1000 &&
      solar.usablePvM2 === 620 &&
      solar.installedKwp === 120.9 &&
      solar.annualKwh === 181350,
    'Solar potential check'
  );

  const full = computeFullAssessment({
    floors: 3, footprintM2: 400, builtAreaM2: 1200,
    estimatedOccupants: 60, numExits: 2, roofAreaM2: 400,
  }, 1400);
  check(full.formulaVersion === '1.0.0' && full.solar.homesPowered > 0, 'Full assessment check');

  const deg = 100 / 111320;
  const area = polygonAreaM2([[0, 0], [deg, 0], [deg, deg], [0, deg]]);
  check(area > 9800 && area < 10200, `Expected ~10000m2, got ${area}`);

  check(estimateFloors({ id: '1', coordinates: [], properties: { 'building:levels': 5 } }) === 5, 'Levels tag');
  check(estimateFloors({ id: '2', coordinates: [], properties: { height: 12 } }, 3) === 4, 'Height tag');
  check(estimateFloors({ id: '3', coordinates: [], properties: {} }) === 2, 'Fallback floors');

  return 'All assessmentService unit tests passed!';
}
