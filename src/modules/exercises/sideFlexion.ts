import {
  AssessmentTier,
  BilateralSide,
  ExerciseModuleConfig,
  FrameEvaluation,
  GuardrailViolation,
  KinematicsSnapshot,
  NeutralBaseline,
} from '../../types/assessment';
import { normalizeAngle180 } from '../../utils/kinematics';

function classifySideFlexion(deg: number): AssessmentTier {
  if (deg >= 45) return 'GREEN';
  if (deg >= 30) return 'YELLOW';
  return 'RED';
}

export const sideFlexionModule: ExerciseModuleConfig = {
  id: 'sideFlexion',
  code: '2.1',
  name: 'Cervical Side Flexion',
  shortName: 'Side Flexion',
  subtitle: 'Lateral Bending — Left & Right',
  viewMode: 'FRONT_VIEW',
  bilateral: true,
  unit: 'deg',
  instruction:
    'Facing the camera squarely, tilt your ear straight toward your shoulder without raising your shoulder or turning your nose. Capture both Left and Right sides.',
  setupCues: [
    'Sit or stand 1.0m–1.5m away facing the camera squarely (0° front view, head to hips visible)',
    'Keep both ears (or eyes) clearly visible and shoulders level',
    'Keep your nose pointing straight ahead throughout the lateral tilt',
  ],
  cutoffs: {
    greenMin: 45,
    yellowMin: 30,
    greenLabel: '≥ 45°',
    yellowLabel: '30° – < 45°',
    redLabel: '< 30°',
  },
  dwellConfig: {
    durationMs: 1200,
    maxVariance: 3.0,
    maxVelocityPerSec: 120,
    minExcursionToLock: 8,
  },
  classifyTier: classifySideFlexion,
  evaluate(
    snapshot: KinematicsSnapshot,
    baseline: NeutralBaseline,
    targetSide: BilateralSide = 'LEFT'
  ): FrameEvaluation {
    // Positive signedDelta = anatomical LEFT side flexion; negative = anatomical RIGHT side flexion
    const rawDelta = normalizeAngle180(
      snapshot.correctedHeadAngleDeg - baseline.correctedHeadAngleNeutral
    );
    const signedLeftBend = snapshot.frontPolarity * rawDelta;

    const detectedDirection: BilateralSide | 'NEUTRAL' =
      signedLeftBend > 5 ? 'LEFT' : signedLeftBend < -5 ? 'RIGHT' : 'NEUTRAL';

    const sideFlexionROM =
      targetSide === 'LEFT' ? signedLeftBend : -signedLeftBend;
    const displayValue = Math.max(0, sideFlexionROM);

    const guardrails: GuardrailViolation[] = [];

    // 1. Shoulder Hiking Guard: either shoulder Y hikes upward > 8% of torso length
    const leftHikeRatio =
      (baseline.leftShoulderYNeutralPx - snapshot.leftShoulderY) /
      baseline.trunkLengthNeutralPx;
    const rightHikeRatio =
      (baseline.rightShoulderYNeutralPx - snapshot.rightShoulderY) /
      baseline.trunkLengthNeutralPx;
    const maxHikeRatio = Math.max(leftHikeRatio, rightHikeRatio);

    if (maxHikeRatio > 0.08) {
      guardrails.push({
        id: 'shoulder_hiking',
        label: 'Shoulder Hiking',
        message: 'Keep both shoulders down and relaxed',
        severity: 'reject',
        measuredValue: Number((maxHikeRatio * 100).toFixed(1)),
        threshold: 8,
        unit: '%',
        highlightSegment: 'shoulders',
      });
    }

    // 2. Lateral Trunk Lean Guard: hip-to-shoulder midpoint lateral angle > 8° from vertical
    if (snapshot.lateralTrunkTiltDeg > 8) {
      guardrails.push({
        id: 'lateral_trunk_lean',
        label: 'Lateral Trunk Lean',
        message: 'Keep your torso upright',
        severity: 'reject',
        measuredValue: Number(snapshot.lateralTrunkTiltDeg.toFixed(1)),
        threshold: 8,
        unit: '°',
        highlightSegment: 'trunk',
      });
    }

    // 3. Head Rotation Substitution Guard: nose horizontal asymmetry indicates axial yaw > 10°
    const yawDelta = Math.abs(snapshot.axialYawDeg - baseline.axialYawNeutral);
    if (yawDelta > 10) {
      guardrails.push({
        id: 'head_rotation_substitution',
        label: 'Head Rotation Substitution',
        message: 'Tilt ear toward shoulder without turning your face',
        severity: 'reject',
        measuredValue: Number(yawDelta.toFixed(1)),
        threshold: 10,
        unit: '°',
        highlightSegment: 'head',
      });
    }

    return {
      primaryMetric: sideFlexionROM,
      displayValue,
      unit: 'deg',
      tier: classifySideFlexion(displayValue),
      guardrails,
      isValidFrame: guardrails.length === 0,
      detectedDirection,
      extraTelemetry: {
        targetSide,
        signedLeftBendDeg: Number(signedLeftBend.toFixed(1)),
        shoulderHikePct: Number((Math.max(0, maxHikeRatio) * 100).toFixed(1)),
        lateralTrunkTiltDeg: Number(snapshot.lateralTrunkTiltDeg.toFixed(1)),
        axialYawDeltaDeg: Number(yawDelta.toFixed(1)),
        usedEyeFallback: snapshot.usedEyeFallbackForHead,
      },
    };
  },
  redPrescription: {
    title: 'Lateral Cervical Lengthening & Scapular Depression Protocol',
    clinicalRationale:
      'Side flexion under 30° on either side typically reflects contralateral upper trapezius, levator scapulae, or scalene myofascial tightness, or mid-cervical uncovertebral restriction.',
    targetStructures: [
      'Upper trapezius',
      'Levator scapulae',
      'Anterior & middle scalenes',
    ],
    citations: [
      'Apti et al. (2023) — Lateral cervical stretching & upper trapezius mobility',
      'Severinsson et al. (2012) — Isometric lateral cervical stabilization & ROM',
    ],
    exercises: [
      {
        name: 'Anchored Seated Upper Trapezius Stretch',
        dosage: '3 reps × 30s per tight side',
        focus: 'Targeted lengthening of the contralateral upper trapezius',
        cues: [
          'Sit tall and hold the underside of your chair with the hand on the tight (stretched) side to keep the shoulder depressed.',
          'Gently tilt your opposite ear toward the opposite shoulder while keeping your nose pointed straight forward.',
          'Apply only light fingertip guidance — never pull forcefully.',
        ],
      },
      {
        name: 'Levator Scapulae ("Armpit Gaze") Stretch',
        dosage: '2 reps × 30s per side',
        focus: 'Releasing upper-medial scapular tension restricting lateral tilt',
        cues: [
          'Anchor the tight-side shoulder down, turn your nose 45° away, and gently look down toward your opposite pocket.',
          'Hold a gentle, comfortable stretch along the back-side corner of the neck.',
        ],
      },
      {
        name: 'Isometric Lateral Cervical Strengthening',
        dosage: '2 sets × 6 reps · 5s hold (30% effort)',
        focus: 'Building symmetrical lateral neck motor control',
        cues: [
          'Place your palm lightly above your ear and gently press your head sideways into your hand without letting your head move.',
          'Keep both shoulders relaxed downward throughout the isometric hold.',
        ],
      },
    ],
  },
};
