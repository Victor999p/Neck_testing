import { normalizeAngle180 } from '../../utils/kinematics.js';

function classifyFlexion(deg) {
  if (deg >= 60) return 'GREEN';
  if (deg >= 45) return 'YELLOW';
  return 'RED';
}

export const flexionModule = {
  id: 'flexion',
  code: '1.1',
  name: 'Cervical Flexion',
  shortName: 'Flexion',
  subtitle: 'Chin-to-Chest (90° Side View)',
  viewMode: 'SIDE_VIEW',
  bilateral: false,
  unit: 'deg',
  instruction:
    'Keeping your torso upright and shoulders relaxed, slowly bring your chin toward your chest and hold steady at your maximum endpoint for 1.2 seconds.',
  setupCues: [
    'Position 1.0m–1.5m from the camera in a 90° side profile (Head-to-Hip in frame)',
    'Keep shoulders stacked and near-side ear and hip unobstructed (visibility > 0.60)',
    'Hold neutral upright posture looking straight ahead during the 3-second calibration',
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
  classifyTier: classifyFlexion,
  evaluate(snapshot, baseline) {
    const deltaAngleDeg = normalizeAngle180(
      snapshot.rawNeckGravityAngleDeg - baseline.theta0Deg
    );
    const flexionROM = deltaAngleDeg;
    const displayValue = Math.max(0, deltaAngleDeg);

    const guardrails = [];

    // 1. Trunk Sway Guard: |trunkAngle - trunkAngle_neutral| > 10°
    const trunkDelta = Math.abs(
      normalizeAngle180(snapshot.trunkAngleDeg - baseline.trunkAngleNeutral)
    );
    if (trunkDelta > 10) {
      guardrails.push({
        id: 'trunk_sway',
        label: 'Trunk Sway',
        message: 'Keep your back straight',
        severity: 'reject',
        measuredValue: Number(trunkDelta.toFixed(1)),
        threshold: 10,
        unit: '°',
        highlightSegment: 'trunk',
      });
    }

    // 2. Forward Head Protraction Guard: L_neck(t) / L_neck_neutral outside [0.80, 1.15]
    const neckRatio = snapshot.neckLengthPx / baseline.neckLengthNeutralPx;
    if (neckRatio < 0.8 || neckRatio > 1.15) {
      guardrails.push({
        id: 'forward_head_protraction',
        label: 'Head Protraction',
        message: 'Tuck your chin downward without jutting your head forward',
        severity: 'reject',
        measuredValue: Number((neckRatio * 100).toFixed(0)),
        threshold: 115,
        unit: '%',
        highlightSegment: 'neck',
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

    // 4. Shoulder Shrug Guard: L_trunk shifts > 8% from neutral
    const trunkShiftRatio =
      Math.abs(snapshot.trunkLengthPx - baseline.trunkLengthNeutralPx) /
      baseline.trunkLengthNeutralPx;
    if (trunkShiftRatio > 0.08) {
      guardrails.push({
        id: 'shoulder_shrug',
        label: 'Shoulder Shrug',
        message: 'Relax your shoulders',
        severity: 'reject',
        measuredValue: Number((trunkShiftRatio * 100).toFixed(1)),
        threshold: 8,
        unit: '%',
        highlightSegment: 'shoulders',
      });
    }

    return {
      primaryMetric: flexionROM,
      displayValue,
      unit: 'deg',
      tier: classifyFlexion(displayValue),
      guardrails,
      isValidFrame: guardrails.length === 0,
      extraTelemetry: {
        rawAngleDeg: Number(snapshot.rawNeckGravityAngleDeg.toFixed(1)),
        theta0Deg: Number(baseline.theta0Deg.toFixed(1)),
        deltaAngleDeg: Number(deltaAngleDeg.toFixed(1)),
        trunkDeltaDeg: Number(trunkDelta.toFixed(1)),
        neckLengthRatio: Number(neckRatio.toFixed(3)),
        shoulderSpreadRatio: Number(spreadRatio.toFixed(3)),
        trunkShiftPct: Number((trunkShiftRatio * 100).toFixed(1)),
      },
    };
  },
};
