import { normalizeAngle180 } from '../../utils/kinematics.js';

function classifyProtraction(cm) {
  if (cm > 7.0) return 'GREEN';
  if (cm >= 6.0) return 'YELLOW';
  return 'RED';
}

export const protractionModule = {
  id: 'protraction',
  code: '1.3',
  name: 'Cervical Protraction',
  shortName: 'Protraction',
  subtitle: 'Forward Head Translation (cm · 90° Side View)',
  viewMode: 'SIDE_VIEW',
  bilateral: false,
  unit: 'cm',
  instruction:
    'Keeping your eyes level and torso upright, glide your chin straight forward horizontally and hold steadily for 1.2 seconds.',
  setupCues: [
    'Set subject height (cm) before calibration (upperBodyCm = height × 0.48)',
    'Position 1.0m–1.5m from the camera in a 90° side profile (Head-to-Hip in frame)',
    'Translate straight forward without nodding up or down',
  ],
  cutoffs: {
    greenMin: 7.0,
    yellowMin: 6.0,
    greenLabel: '> 7.0 cm',
    yellowLabel: '6.0 – 7.0 cm',
    redLabel: '< 6.0 cm',
  },
  dwellConfig: {
    durationMs: 1200,
    maxVariance: 0.5,
    minExcursionToLock: 1.0,
  },
  classifyTier: classifyProtraction,
  evaluate(snapshot, baseline) {
    const xCm = snapshot.xNoseToShoulderPx * baseline.pxToCm;
    const protractionCm = xCm - baseline.xCmNeutral;
    const displayValue = Math.max(0, protractionCm);

    const guardrails = [];

    // 1. Nodding Substitution Guard: neckAngle shifts > 15° from neutral
    const neckPitchDelta = Math.abs(
      normalizeAngle180(snapshot.neckAngleDeg - baseline.neckAngleNeutral)
    );
    if (neckPitchDelta > 15) {
      guardrails.push({
        id: 'nodding_substitution',
        label: 'Nodding Substitution',
        message: 'Slide your chin straight forward, do not nod',
        severity: 'reject',
        measuredValue: Number(neckPitchDelta.toFixed(1)),
        threshold: 15,
        unit: '°',
        highlightSegment: 'neck',
      });
    }

    // 2. Forward Trunk Sway Guard: |trunkAngle - trunkAngle_neutral| > 10°
    const trunkDelta = Math.abs(
      normalizeAngle180(snapshot.trunkAngleDeg - baseline.trunkAngleNeutral)
    );
    if (trunkDelta > 10) {
      guardrails.push({
        id: 'forward_trunk_sway',
        label: 'Forward Trunk Sway',
        message: 'Keep your torso upright — do not lean forward',
        severity: 'reject',
        measuredValue: Number(trunkDelta.toFixed(1)),
        threshold: 10,
        unit: '°',
        highlightSegment: 'trunk',
      });
    }

    // 3. Camera Distance / Scale Lock: trunk pixel length changes > 12%
    const scaleDriftRatio =
      Math.abs(snapshot.trunkLengthPx - baseline.trunkLengthNeutralPx) /
      baseline.trunkLengthNeutralPx;
    if (scaleDriftRatio > 0.12) {
      guardrails.push({
        id: 'camera_scale_lock',
        label: 'Scale / Distance Drift',
        message: 'Maintain a constant distance from the camera',
        severity: 'reject',
        measuredValue: Number((scaleDriftRatio * 100).toFixed(1)),
        threshold: 12,
        unit: '%',
        highlightSegment: 'scale',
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
      primaryMetric: protractionCm,
      displayValue,
      unit: 'cm',
      tier: classifyProtraction(displayValue),
      guardrails,
      isValidFrame: guardrails.length === 0,
      extraTelemetry: {
        xCm: Number(xCm.toFixed(2)),
        xCmNeutral: Number(baseline.xCmNeutral.toFixed(2)),
        neckPitchDeltaDeg: Number(neckPitchDelta.toFixed(1)),
        trunkDeltaDeg: Number(trunkDelta.toFixed(1)),
        scaleDriftPct: Number((scaleDriftRatio * 100).toFixed(1)),
      },
    };
  },
};
