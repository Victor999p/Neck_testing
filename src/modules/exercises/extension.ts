import {
  AssessmentTier,
  ExerciseModuleConfig,
  FrameEvaluation,
  GuardrailViolation,
  KinematicsSnapshot,
  NeutralBaseline,
} from '../../types/assessment';
import { normalizeAngle180 } from '../../utils/kinematics';

function classifyExtension(deg: number): AssessmentTier {
  if (deg >= 60) return 'GREEN';
  if (deg >= 45) return 'YELLOW';
  return 'RED';
}

export const extensionModule: ExerciseModuleConfig = {
  id: 'extension',
  code: '1.2',
  name: 'Cervical Extension',
  shortName: 'Extension',
  subtitle: 'Looking Upward (Sagittal Plane)',
  viewMode: 'SIDE_VIEW',
  bilateral: false,
  unit: 'deg',
  instruction:
    'Keeping your upper back vertical and shoulders relaxed downward, smoothly tilt your head backward to look toward the ceiling and hold for 1.2 seconds.',
  setupCues: [
    'Sit or stand 1.0m–1.5m away in a 90° side profile with ears through hips clearly visible',
    'Avoid leaning your torso backward or arching your lower back',
    'Move smoothly without snapping the neck backward',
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
  evaluate(snapshot: KinematicsSnapshot, baseline: NeutralBaseline): FrameEvaluation {
    const deltaRelative = normalizeAngle180(
      baseline.relativeAngleNeutral - snapshot.relativeAngleDeg
    );
    const extensionROM = baseline.facingSign * deltaRelative;
    const displayValue = Math.max(0, extensionROM);

    const guardrails: GuardrailViolation[] = [];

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

    // 3. Lateral Alignment Guard: |x_11 - x_12| * videoWidth <= 0.35 * L_trunk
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
        trunkDeltaDeg: Number(trunkDelta.toFixed(1)),
        trunkShiftPct: Number((trunkShiftRatio * 100).toFixed(1)),
        shoulderSpreadRatio: Number(spreadRatio.toFixed(3)),
      },
    };
  },
  redPrescription: {
    title: 'Cervical Extension & Upper Thoracic Opening Protocol',
    clinicalRationale:
      'Cervical extension below 45° is frequently linked to thoracic kyphosis stiffness, anterior neck tightness, or posterior facet compression when extending without lower-cervical support.',
    targetStructures: [
      'Mid-to-upper thoracic spine (T1–T6)',
      'Mid-lower cervical facet joints (C4–C7)',
      'Sternocleidomastoid & anterior scalenes',
    ],
    citations: [
      'Satpute et al. (2024) — Cervical SNAG mobilization & extension ROM restoration',
      'Quek et al. (2014) — Thoracic kyphosis impact on cervical mobility',
    ],
    exercises: [
      {
        name: 'Towel-Supported Cervical Extension (Mulligan SNAG)',
        dosage: '2 sets × 8 slow reps',
        focus: 'Pain-free segmental cervical extension glide',
        cues: [
          'Loop the edge of a hand towel horizontally behind your mid-neck and hold both ends lightly forward.',
          'Gently pull the towel forward-and-upward along the plane of your eyes as you look up.',
          'Return smoothly to neutral without pinching at the base of the skull.',
        ],
        caution: 'Avoid forcing end-range if dizziness, nausea, or sharp posterior pinching occurs.',
      },
      {
        name: 'Seated Thoracic Extension Over Chair Back',
        dosage: '2 sets × 10 reps · 3s hold',
        focus: 'Restoring upper thoracic extension required for full neck lookup',
        cues: [
          'Sit with a mid-height chair backrest supporting your upper shoulder blades.',
          'Interlace fingers behind your head to support your neck, then gently arc your upper chest open.',
        ],
      },
      {
        name: 'Anterior Neck & Clavicular Fascia Stretch',
        dosage: '2 reps × 20s per side',
        focus: 'Releasing anterior soft-tissue tethering',
        cues: [
          'Place both palms flat just below your collarbones to gently anchor the skin downward.',
          'Slowly lift your chin upward and slightly away until a mild front-neck stretch is felt.',
        ],
      },
    ],
  },
};
