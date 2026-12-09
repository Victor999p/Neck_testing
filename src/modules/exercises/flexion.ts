import {
  AssessmentTier,
  ExerciseModuleConfig,
  FrameEvaluation,
  GuardrailViolation,
  KinematicsSnapshot,
  NeutralBaseline,
} from '../../types/assessment';
import { normalizeAngle180 } from '../../utils/kinematics';

function classifyFlexion(deg: number): AssessmentTier {
  if (deg >= 60) return 'GREEN';
  if (deg >= 45) return 'YELLOW';
  return 'RED';
}

export const flexionModule: ExerciseModuleConfig = {
  id: 'flexion',
  code: '1.1',
  name: 'Cervical Flexion',
  shortName: 'Flexion',
  subtitle: 'Chin-to-Chest (Sagittal Plane)',
  viewMode: 'SIDE_VIEW',
  bilateral: false,
  unit: 'deg',
  instruction:
    'Keeping your spine upright and shoulders relaxed, slowly tuck your chin toward your chest and hold your comfortable maximum endpoint for 1.2 seconds.',
  setupCues: [
    'Sit or stand 1.0m–1.5m from the camera in a 90° side profile (head to hips visible)',
    'Keep shoulders stacked and arms resting naturally at sides',
    'Look straight ahead during the 3-second neutral calibration',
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
  evaluate(snapshot: KinematicsSnapshot, baseline: NeutralBaseline): FrameEvaluation {
    const deltaRelative = normalizeAngle180(
      snapshot.relativeAngleDeg - baseline.relativeAngleNeutral
    );
    const flexionROM = baseline.facingSign * deltaRelative;
    const displayValue = Math.max(0, flexionROM);

    const guardrails: GuardrailViolation[] = [];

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
        trunkDeltaDeg: Number(trunkDelta.toFixed(1)),
        neckLengthRatio: Number(neckRatio.toFixed(3)),
        shoulderSpreadRatio: Number(spreadRatio.toFixed(3)),
        trunkShiftPct: Number((trunkShiftRatio * 100).toFixed(1)),
      },
    };
  },
  redPrescription: {
    title: 'Posterior Cervical Mobility & Craniocervical Flexion Protocol',
    clinicalRationale:
      'Cervical flexion below 45° commonly reflects suboccipital and upper cervical extensor stiffness, posterior myofascial restriction, or guarded segmental motion.',
    targetStructures: [
      'Suboccipital muscle group',
      'Splenius capitis & semispinalis cervicis',
      'Deep cervical flexors (longus colli & capitis)',
    ],
    citations: [
      'Apti et al. (2023) — Cervical ROM & deep cervical flexor stretching outcomes',
      'Quek et al. (2014) — Upper cervical flexion & thoracic posture mechanics',
    ],
    exercises: [
      {
        name: 'Supine Craniocervical Flexion (Gentle Nod)',
        dosage: '2 sets × 10 reps · 5s hold',
        focus: 'Deep cervical flexor activation & upper cervical lengthening',
        cues: [
          'Lie on your back with knees bent and head resting on a thin folded towel.',
          'Gently glide your chin down in a small "yes" nod without lifting the back of your head.',
          'Keep superficial front-neck muscles soft while holding 5 seconds.',
        ],
      },
      {
        name: 'Seated Assisted Chin-to-Chest Stretch',
        dosage: '3 reps × 20–30s gentle hold',
        focus: 'Posterior cervical extensor & upper thoracic fascia release',
        cues: [
          'Sit tall with your upper back against a chair and shoulders dropped.',
          'Slowly lower your chin toward your sternum, then rest light fingertip weight on the crown of your head.',
          'Breathe smoothly into the mild stretch along the back of the neck.',
        ],
        caution: 'Stop immediately if you feel tingling, radiating arm pain, or sharp dizziness.',
      },
      {
        name: 'Suboccipital Release over Towel Roll',
        dosage: '1–2 minutes daily',
        focus: 'Decompressing C0–C2 suboccipital tension',
        cues: [
          'Rest the base of your skull on a tightly rolled hand towel while lying supine.',
          'Perform slow micro-nods (5–10°) to let the suboccipitals soften.',
        ],
      },
    ],
  },
};
