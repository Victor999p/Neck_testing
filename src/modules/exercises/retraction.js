import { normalizeAngle180 } from '../../utils/kinematics.js';

function classifyRetraction(cm) {
  if (cm >= 4.5) return 'GREEN';
  if (cm >= 3.0) return 'YELLOW';
  return 'RED';
}

export const retractionModule = {
  id: 'retraction',
  code: '1.4',
  name: 'Cervical Retraction',
  shortName: 'Retraction',
  subtitle: 'Backward Chin Tuck (cm · 90° Side View)',
  viewMode: 'SIDE_VIEW',
  bilateral: false,
  unit: 'cm',
  instruction:
    'Keeping your gaze level and torso upright, pull your head straight backward into a level chin tuck and hold steadily for 1.2 seconds.',
  setupCues: [
    'Set subject height (cm) before calibration (upperBodyCm = height × 0.48)',
    'Position 1.0m–1.5m from the camera in a 90° side profile (Head-to-Hip in frame)',
    'Pull straight backward without nodding downward',
  ],
  cutoffs: {
    greenMin: 4.5,
    yellowMin: 3.0,
    greenLabel: '≥ 4.5 cm',
    yellowLabel: '3.0 – < 4.5 cm',
    redLabel: '< 3.0 cm',
  },
  dwellConfig: {
    durationMs: 1200,
    maxVariance: 0.5,
    minExcursionToLock: 1.0,
  },
  classifyTier: classifyRetraction,
  evaluate(snapshot, baseline) {
    const xCm = snapshot.xNoseToShoulderPx * baseline.pxToCm;
    const retractionCm = baseline.xCmNeutral - xCm;
    const displayValue = Math.max(0, retractionCm);

    const guardrails = [];

    // 1. Downward Nodding Substitution Guard: neckAngle shifts > 15°
    const neckPitchDelta = Math.abs(
      normalizeAngle180(snapshot.neckAngleDeg - baseline.neckAngleNeutral)
    );
    if (neckPitchDelta > 15) {
      guardrails.push({
        id: 'downward_nodding',
        label: 'Downward Nodding',
        message: 'Pull your head straight back into a gentle double chin, do not nod down',
        severity: 'reject',
        measuredValue: Number(neckPitchDelta.toFixed(1)),
        threshold: 15,
        unit: '°',
        highlightSegment: 'neck',
      });
    }

    // 2. Backward Trunk Lean Guard: |trunkAngle - trunkAngle_neutral| > 10°
    const trunkDelta = Math.abs(
      normalizeAngle180(snapshot.trunkAngleDeg - baseline.trunkAngleNeutral)
    );
    if (trunkDelta > 10) {
      guardrails.push({
        id: 'backward_trunk_lean',
        label: 'Backward Trunk Lean',
        message: 'Keep your torso upright — do not lean backward',
        severity: 'reject',
        measuredValue: Number(trunkDelta.toFixed(1)),
        threshold: 10,
        unit: '°',
        highlightSegment: 'trunk',
      });
    }

    // 3. Shoulder Shrug Guard: vertical shoulder position shifts > 8%
    const shoulderYShiftRatio =
      Math.abs(snapshot.nearShoulderY - baseline.nearShoulderYNeutralPx) /
      baseline.trunkLengthNeutralPx;
    const trunkShiftRatio =
      Math.abs(snapshot.trunkLengthPx - baseline.trunkLengthNeutralPx) /
      baseline.trunkLengthNeutralPx;
    const maxShoulderShift = Math.max(shoulderYShiftRatio, trunkShiftRatio);

    if (maxShoulderShift > 0.08) {
      guardrails.push({
        id: 'shoulder_shrug',
        label: 'Shoulder Shrug',
        message: 'Relax your shoulders downward',
        severity: 'reject',
        measuredValue: Number((maxShoulderShift * 100).toFixed(1)),
        threshold: 8,
        unit: '%',
        highlightSegment: 'shoulders',
      });
    }

    // 4. Lateral Alignment Guard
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
      primaryMetric: retractionCm,
      displayValue,
      unit: 'cm',
      tier: classifyRetraction(displayValue),
      guardrails,
      isValidFrame: guardrails.length === 0,
      extraTelemetry: {
        xCm: Number(xCm.toFixed(2)),
        xCmNeutral: Number(baseline.xCmNeutral.toFixed(2)),
        neckPitchDeltaDeg: Number(neckPitchDelta.toFixed(1)),
        trunkDeltaDeg: Number(trunkDelta.toFixed(1)),
        shoulderShiftPct: Number((maxShoulderShift * 100).toFixed(1)),
      },
    };
  },
};
