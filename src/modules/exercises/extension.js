import { normalizeAngle180 } from '../../utils/kinematics.js';

function classifyExtension(deg) {
  if (deg >= 60) return 'GREEN';
  if (deg >= 45) return 'YELLOW';
  return 'RED';
}

export const extensionModule = {
  id: 'extension',
  code: '1.2',
  name: 'Cervical Extension',
  shortName: 'Extension',
  subtitle: 'Looking Upward (90° Side View)',
  viewMode: 'SIDE_VIEW',
  bilateral: false,
  unit: 'deg',
  instruction:
    'Keeping your upper back vertical and shoulders relaxed downward, smoothly tilt your head upward and hold steady at your endpoint for 1.2 seconds.',
  setupCues: [
    'Position 1.0m–1.5m from the camera in a 90° side profile (Head-to-Hip in frame)',
    'Keep shoulders stacked and avoid leaning your torso backward',
    'Move smoothly without exceeding 120°/s angular velocity',
  ],
  cutoffs: {
    greenMin: 60,
    yellowMin: 45,
    greenLabel: '≥ 60°',
    yellowLabel: '45° – < 60°',
    redLabel: '< 45°',
  },
  dwellConfig: {
    durationMs: 1200,
    maxVariance: 3.0,
    maxVelocityPerSec: 120,
    minExcursionToLock: 10,
  },
  classifyTier: classifyExtension,
  evaluate(snapshot, baseline) {
    const deltaAngleDeg = normalizeAngle180(
      snapshot.rawNeckGravityAngleDeg - baseline.theta0Deg
    );
    const extensionROM = -deltaAngleDeg;
    const displayValue = Math.max(0, extensionROM);

    const guardrails = [];

    // 1. Backward Trunk Lean Guard: |trunkAngle - trunkAngle_neutral| > 10°
    const trunkDelta = Math.abs(
      normalizeAngle180(snapshot.trunkAngleDeg - baseline.trunkAngleNeutral)
    );
    if (trunkDelta > 10) {
      guardrails.push({
        id: 'backward_trunk_lean',
        label: 'Backward Trunk Lean',
        message: 'Keep your upper back straight',
        severity: 'reject',
        measuredValue: Number(trunkDelta.toFixed(1)),
        threshold: 10,
        unit: '°',
        highlightSegment: 'trunk',
      });
    }

    // 2. Shoulder Shrug Guard: L_trunk shifts > 8% from neutral
    const trunkShiftRatio =
      Math.abs(snapshot.trunkLengthPx - baseline.trunkLengthNeutralPx) /
      baseline.trunkLengthNeutralPx;
    if (trunkShiftRatio > 0.08) {
      guardrails.push({
        id: 'shoulder_shrug',
        label: 'Shoulder Shrug',
        message: 'Relax your shoulders downward',
        severity: 'reject',
        measuredValue: Number((trunkShiftRatio * 100).toFixed(1)),
        threshold: 8,
        unit: '%',
        highlightSegment: 'shoulders',
      });
    }

    // 3. Lateral Alignment Guard: bilateral shoulder X-spread <= 0.35 * L_trunk
    const spreadRatio = snapshot.shoulderXSpreadPx / snapshot.trunkLengthPx;
    if (spreadRatio > 0.35) {
      guardrails.push({
        id: 'lateral_alignment',
        label: 'Lateral Alignment',
        message: 'Stay in full side view',
        severity: 'reject',
        measuredValue: Number((spreadRatio * 100).toFixed(0)),
        threshold: 35,
        unit: '%',
        highlightSegment: 'shoulders',
      });
    }

    return {
      primaryMetric: extensionROM,
      displayValue,
      unit: 'deg',
      tier: classifyExtension(displayValue),
      guardrails,
      isValidFrame: guardrails.length === 0,
      extraTelemetry: {
        rawAngleDeg: Number(snapshot.rawNeckGravityAngleDeg.toFixed(1)),
        theta0Deg: Number(baseline.theta0Deg.toFixed(1)),
        deltaAngleDeg: Number(deltaAngleDeg.toFixed(1)),
        trunkDeltaDeg: Number(trunkDelta.toFixed(1)),
        trunkShiftPct: Number((trunkShiftRatio * 100).toFixed(1)),
        shoulderSpreadRatio: Number(spreadRatio.toFixed(3)),
      },
    };
  },
};
