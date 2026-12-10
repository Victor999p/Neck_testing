import { normalizeAngle180 } from '../../utils/kinematics.js';

function classifyProtraction(cm) {
  if (cm > 7.0) return 'GREEN';
  if (cm >= 6.0) return 'YELLOW';
  return 'RED';
}

function classifyRetraction(cm) {
  if (cm >= 4.5) return 'GREEN';
  if (cm >= 3.0) return 'YELLOW';
  return 'RED';
}

function classifyPhase(cm, side = 'PROTRACTION') {
  return side === 'RETRACTION' ? classifyRetraction(cm) : classifyProtraction(cm);
}

export const protractionRetractionModule = {
  id: 'protractionRetraction',
  code: '1.3',
  name: 'Cervical Protraction & Retraction',
  shortName: 'Protraction & Retraction',
  subtitle: 'Sagittal Translation · Two-Phase (cm · 90° Side View)',
  viewMode: 'SIDE_VIEW',
  bilateral: true,
  sides: ['PROTRACTION', 'RETRACTION'],
  sideLabels: {
    PROTRACTION: 'Protraction',
    RETRACTION: 'Retraction',
  },
  sideShortLabels: {
    PROTRACTION: 'P',
    RETRACTION: 'R',
  },
  unit: 'cm',
  instruction:
    'Share one 3-second neutral calibration (X_neutral). First glide your chin straight forward for Protraction (hold 1.2s), return briefly toward neutral, then glide straight backward into a chin tuck for Retraction (hold 1.2s).',
  setupCues: [
    'Set subject height (cm) before calibration (upperBodyCm = height × 0.48)',
    'Position 1.0m–1.5m from the camera in a 90° side profile (Head-to-Hip in frame)',
    'Phase 1: 3s Neutral (X_neutral) → Phase 2: Forward Protraction → Phase 3: Backward Retraction',
  ],
  cutoffs: {
    greenMin: 7.0,
    yellowMin: 6.0,
    greenLabel: 'P > 7.0 · R ≥ 4.5 cm',
    yellowLabel: 'P 6.0–7.0 · R 3.0–<4.5 cm',
    redLabel: 'P < 6.0 · R < 3.0 cm',
  },
  sideCutoffs: {
    PROTRACTION: {
      greenLabel: '> 7.0 cm',
      yellowLabel: '6.0 – 7.0 cm',
      redLabel: '< 6.0 cm',
    },
    RETRACTION: {
      greenLabel: '≥ 4.5 cm',
      yellowLabel: '3.0 – < 4.5 cm',
      redLabel: '< 3.0 cm',
    },
  },
  dwellConfig: {
    durationMs: 1200,
    maxVariance: 0.5,
    minExcursionToLock: 1.0,
  },
  classifyTier: classifyPhase,
  evaluate(snapshot, baseline, targetSide = 'PROTRACTION') {
    const xCm = snapshot.xNoseToShoulderPx * baseline.pxToCm;
    const protractionCm = xCm - baseline.xCmNeutral;
    const retractionCm = baseline.xCmNeutral - xCm;
    const nearEarShiftCm =
      snapshot.xEarToShoulderPx * baseline.pxToCm - baseline.xEarCmNeutral;

    const activeMetric = targetSide === 'RETRACTION' ? retractionCm : protractionCm;
    const displayValue = Math.max(0, activeMetric);

    const detectedDirection =
      protractionCm > 0.8
        ? 'PROTRACTION'
        : retractionCm > 0.8
        ? 'RETRACTION'
        : 'NEUTRAL';

    const guardrails = [];

    // 1. Shared Nodding Substitution Guard: gravity-referenced cranial pitch shift > 15°
    const neckPitchDelta = Math.abs(
      normalizeAngle180(snapshot.rawNeckGravityAngleDeg - baseline.theta0Deg)
    );
    if (neckPitchDelta > 15) {
      guardrails.push({
        id: 'nodding_substitution',
        label: 'Nodding Substitution',
        message:
          targetSide === 'RETRACTION'
            ? 'Pull your head straight back into a gentle chin tuck, do not nod down'
            : 'Slide your chin straight forward, do not nod',
        severity: 'reject',
        measuredValue: Number(neckPitchDelta.toFixed(1)),
        threshold: 15,
        unit: '°',
        highlightSegment: 'neck',
      });
    }

    // 2. Shared Trunk Sway Guard: |trunkAngle - trunkAngle_neutral| > 10°
    const trunkDelta = Math.abs(
      normalizeAngle180(snapshot.trunkAngleDeg - baseline.trunkAngleNeutral)
    );
    if (trunkDelta > 10) {
      guardrails.push({
        id: 'trunk_sway',
        label: 'Trunk Sway',
        message: 'Keep your torso upright — do not lean forward or backward',
        severity: 'reject',
        measuredValue: Number(trunkDelta.toFixed(1)),
        threshold: 10,
        unit: '°',
        highlightSegment: 'trunk',
      });
    }

    // 3. Shared Camera Scale Lock: trunk pixel length changes > 12%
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

    // 4. Lateral Alignment Guard: |x_11 - x_12| * videoWidth <= 0.35 * L_trunk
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
      primaryMetric: activeMetric,
      displayValue,
      unit: 'cm',
      tier: classifyPhase(displayValue, targetSide),
      guardrails,
      isValidFrame: guardrails.length === 0,
      detectedDirection,
      extraTelemetry: {
        targetSide,
        xCm: Number(xCm.toFixed(2)),
        xCmNeutral: Number(baseline.xCmNeutral.toFixed(2)),
        nearEarShiftCm: Number(nearEarShiftCm.toFixed(2)),
        protractionCm: Number(protractionCm.toFixed(2)),
        retractionCm: Number(retractionCm.toFixed(2)),
        neckPitchDeltaDeg: Number(neckPitchDelta.toFixed(1)),
        trunkDeltaDeg: Number(trunkDelta.toFixed(1)),
        scaleDriftPct: Number((scaleDriftRatio * 100).toFixed(1)),
      },
    };
  },
};
