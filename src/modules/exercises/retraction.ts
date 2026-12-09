import {
  AssessmentTier,
  ExerciseModuleConfig,
  FrameEvaluation,
  GuardrailViolation,
  KinematicsSnapshot,
  NeutralBaseline,
} from '../../types/assessment';
import { normalizeAngle180 } from '../../utils/kinematics';

function classifyRetraction(cm: number): AssessmentTier {
  if (cm >= 4.5) return 'GREEN';
  if (cm >= 3.0) return 'YELLOW';
  return 'RED';
}

export const retractionModule: ExerciseModuleConfig = {
  id: 'retraction',
  code: '1.4',
  name: 'Cervical Retraction',
  shortName: 'Retraction',
  subtitle: 'Backward Chin Tuck (cm)',
  viewMode: 'SIDE_VIEW',
  bilateral: false,
  unit: 'cm',
  instruction:
    'Keeping your gaze level ahead and torso upright, pull your head straight backward into a gentle double chin and hold steadily for 1.2 seconds.',
  setupCues: [
    'Confirm your standing height (cm) before calibration (upperBodyCm = height × 0.48)',
    'Sit or stand 1.0m–1.5m away in a 90° side profile (head to hips visible)',
    'Pull straight back along a level track — avoid tilting your chin down',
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
  evaluate(snapshot: KinematicsSnapshot, baseline: NeutralBaseline): FrameEvaluation {
    const xCm = snapshot.xNoseToShoulderPx * baseline.pxToCm;
    const retractionCm = baseline.xCmNeutral - xCm;
    const displayValue = Math.max(0, retractionCm);

    const guardrails: GuardrailViolation[] = [];

    // 1. Downward Nodding Substitution Guard: downward neckAngle shifts > 15°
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
  redPrescription: {
    title: 'Forward Head Posture Reversal & Deep Neck Flexor Protocol',
    clinicalRationale:
      'Cervical retraction below 3.0 cm is a hallmark sign of habitual forward head posture, suboccipital shortening, deep cervical flexor deconditioning, and lower cervical extension stiffness.',
    targetStructures: [
      'Deep cervical flexors (longus colli & longus capitis)',
      'Suboccipital extensors',
      'Lower cervical extensors & scapular retractors',
    ],
    citations: [
      'Quek et al. (2014) — Forward head posture correction & cervical retraction',
      'Severinsson et al. (2012) — Deep cervical flexor & isometric neck stabilization',
    ],
    exercises: [
      {
        name: 'Wall-Supported McKenzie Chin Tuck',
        dosage: '3 sets × 10 reps · 5s hold',
        focus: 'Restoring full posterior head glide & upper cervical flexion',
        cues: [
          'Stand with heels 10 cm from a wall, buttocks and shoulder blades resting lightly against the wall.',
          'Keep eyes fixed straight ahead and glide the back of your head straight back toward the wall.',
          'Hold 5 seconds with relaxed jaw and shoulders, then release smoothly.',
        ],
      },
      {
        name: 'Prone or Banded Scapular Retraction ("W" Pulls)',
        dosage: '3 sets × 12 reps',
        focus: 'Countering rounded shoulders that limit cervical retraction',
        cues: [
          'Draw your shoulder blades gently back and down without shrugging toward your ears.',
          'Maintain a light chin tuck throughout each repetition.',
        ],
      },
      {
        name: 'Doorway Pectoralis Minor & Anterior Chest Stretch',
        dosage: '2 reps × 30s per side',
        focus: 'Opening anterior shoulder tightness driving forward head posture',
        cues: [
          'Place forearm against a doorframe with elbow just above shoulder height.',
          'Step forward gently until you feel a broad stretch across the front of the chest.',
        ],
      },
    ],
  },
};
