import {
  AssessmentTier,
  ExerciseModuleConfig,
  FrameEvaluation,
  GuardrailViolation,
  KinematicsSnapshot,
  NeutralBaseline,
} from '../../types/assessment';
import { normalizeAngle180 } from '../../utils/kinematics';

function classifyProtraction(cm: number): AssessmentTier {
  if (cm > 7.0) return 'GREEN';
  if (cm >= 6.0) return 'YELLOW';
  return 'RED';
}

export const protractionModule: ExerciseModuleConfig = {
  id: 'protraction',
  code: '1.3',
  name: 'Cervical Protraction',
  shortName: 'Protraction',
  subtitle: 'Forward Head Translation (cm)',
  viewMode: 'SIDE_VIEW',
  bilateral: false,
  unit: 'cm',
  instruction:
    'Keeping your eyes level on the horizon and your torso completely still, glide your chin straight forward horizontally and hold steady for 1.2 seconds.',
  setupCues: [
    'Confirm your standing height (cm) before calibration (upperBodyCm = height × 0.48)',
    'Sit or stand 1.0m–1.5m away in a 90° side profile (head to hips visible)',
    'Glide straight forward on a horizontal rail — do not nod up or down',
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
  evaluate(snapshot: KinematicsSnapshot, baseline: NeutralBaseline): FrameEvaluation {
    const xCm = snapshot.xNoseToShoulderPx * baseline.pxToCm;
    const protractionCm = xCm - baseline.xCmNeutral;
    const displayValue = Math.max(0, protractionCm);

    const guardrails: GuardrailViolation[] = [];

    // 1. Nodding Substitution Guard: cranial pitch / neckAngle shifts > 15° from neutral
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
        message: 'Stay at a fixed distance from the camera',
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
  redPrescription: {
    title: 'Cervicothoracic Translation & Segmental Glide Protocol',
    clinicalRationale:
      'Restricted forward translation (< 6.0 cm) indicates reduced lower cervical flexion paired with upper cervical extension dissociation, often due to stiff cervicothoracic (C7–T2) joints.',
    targetStructures: [
      'Cervicothoracic junction (C6–T2)',
      'Upper cervical spine (C0–C2) coupled glide',
      'Cervical paraspinal stabilizers',
    ],
    citations: [
      'Quek et al. (2014) — Forward head posture & cervicothoracic translation biomechanics',
      'Apti et al. (2023) — Cervical mobility & posture exercise interventions',
    ],
    exercises: [
      {
        name: 'Controlled Horizontal Cervical Glides (Mirror Biofeedback)',
        dosage: '2 sets × 10 smooth reps',
        focus: 'Restoring pure horizontal translation without nodding',
        cues: [
          'Sit tall beside a mirror with eyes locked on a fixed point ahead.',
          'Glide your chin gently forward 2–4 cm, then smoothly retract back to neutral.',
          'Keep your nose and chin level throughout the entire movement.',
        ],
      },
      {
        name: 'Quadruped Cervicothoracic Mobility Cat-Camel',
        dosage: '2 sets × 10 reps',
        focus: 'Mobilizing the C7–T3 transition zone',
        cues: [
          'Start on hands and knees with wrists under shoulders.',
          'Smoothly round and flatten the upper back between your shoulder blades while keeping neck motion gentle and pain-free.',
        ],
      },
      {
        name: 'Side-Lying Thoracic Open-Book Rotation',
        dosage: '2 sets × 8 reps per side',
        focus: 'Reducing upper thoracic stiffness that limits cervical translation',
        cues: [
          'Lie on your side with knees bent 90° and stacked.',
          'Sweep your top arm open across your body while following your hand with your eyes.',
        ],
      },
    ],
  },
};
