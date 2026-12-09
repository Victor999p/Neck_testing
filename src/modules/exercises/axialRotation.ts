import {
  AssessmentTier,
  BilateralSide,
  ExerciseModuleConfig,
  FrameEvaluation,
  GuardrailViolation,
  KinematicsSnapshot,
  NeutralBaseline,
} from '../../types/assessment';
import { clamp, normalizeAngle180 } from '../../utils/kinematics';

function classifyAxialRotation(deg: number): AssessmentTier {
  if (deg >= 75) return 'GREEN';
  if (deg >= 56) return 'YELLOW';
  return 'RED';
}

export const axialRotationModule: ExerciseModuleConfig = {
  id: 'axialRotation',
  code: '2.2',
  name: 'Cervical Axial Rotation',
  shortName: 'Axial Rotation',
  subtitle: 'Left & Right Head Turn (0° Front View)',
  viewMode: 'FRONT_VIEW',
  bilateral: true,
  unit: 'deg',
  instruction:
    'Facing the camera squarely at 1.0m–1.5m with shoulders locked forward, smoothly turn your head horizontally to look over your shoulder without side-bending. Capture both Left and Right rotation.',
  setupCues: [
    'Sit or stand 1.0m–1.5m away facing the camera squarely (0° front view, head to hips visible)',
    'Keep both shoulders facing straight ahead — do not twist your torso',
    'Keep your chin level as you rotate smoothly to your comfortable end range',
  ],
  cutoffs: {
    greenMin: 75,
    yellowMin: 56,
    greenLabel: '≥ 75°',
    yellowLabel: '56° – < 75°',
    redLabel: '< 56°',
  },
  dwellConfig: {
    durationMs: 1200,
    maxVariance: 3.0,
    maxVelocityPerSec: 120,
    minExcursionToLock: 12,
  },
  classifyTier: classifyAxialRotation,
  evaluate(
    snapshot: KinematicsSnapshot,
    baseline: NeutralBaseline,
    targetSide: BilateralSide = 'LEFT'
  ): FrameEvaluation {
    // 2D pixel distances d_L, d_R (with smooth far-ear occlusion clamp when visibility < 0.40)
    // score = (d_R - d_L) / (d_R + d_L)
    const scoreEnd = snapshot.axialScore;
    const scoreNeutral = baseline.axialScoreNeutral;

    const degLeft = clamp(
      (90 * (scoreEnd - scoreNeutral)) / Math.max(1 - scoreNeutral, 0.05),
      0,
      90
    );
    const degRight = clamp(
      (90 * (scoreNeutral - scoreEnd)) / Math.max(1 + scoreNeutral, 0.05),
      0,
      90
    );

    const detectedDirection: BilateralSide | 'NEUTRAL' =
      degLeft > 6 ? 'LEFT' : degRight > 6 ? 'RIGHT' : 'NEUTRAL';

    const rotationROM = targetSide === 'LEFT' ? degLeft : degRight;
    const displayValue = Math.max(0, rotationROM);

    const guardrails: GuardrailViolation[] = [];

    // 1. Torso / Shoulder Twist Guard: shoulder pixel width drop > 15%
    const shoulderWidthRatio =
      snapshot.shoulderWidthPx / baseline.shoulderWidthNeutralPx;
    if (shoulderWidthRatio < 0.85) {
      guardrails.push({
        id: 'torso_twist',
        label: 'Torso / Shoulder Twist',
        message: 'Keep your shoulders facing straight ahead',
        severity: 'reject',
        measuredValue: Number(((1 - shoulderWidthRatio) * 100).toFixed(1)),
        threshold: 15,
        unit: '%',
        highlightSegment: 'shoulders',
      });
    }

    // 2. Side-Bending Substitution Guard: lateral head roll > 10°
    const sideBendDelta = Math.abs(
      normalizeAngle180(
        snapshot.correctedHeadAngleDeg - baseline.correctedHeadAngleNeutral
      )
    );
    if (sideBendDelta > 10) {
      guardrails.push({
        id: 'side_bending_substitution',
        label: 'Side-Bending Substitution',
        message: 'Keep your chin level — turn horizontally without tilting your head',
        severity: 'reject',
        measuredValue: Number(sideBendDelta.toFixed(1)),
        threshold: 10,
        unit: '°',
        highlightSegment: 'head',
      });
    }

    // 3. Shoulder Shrug / Hike Guard: > 8% of neutral torso length
    const leftHikeRatio =
      (baseline.leftShoulderYNeutralPx - snapshot.leftShoulderY) /
      baseline.trunkLengthNeutralPx;
    const rightHikeRatio =
      (baseline.rightShoulderYNeutralPx - snapshot.rightShoulderY) /
      baseline.trunkLengthNeutralPx;
    const maxHikeRatio = Math.max(leftHikeRatio, rightHikeRatio);

    if (maxHikeRatio > 0.08) {
      guardrails.push({
        id: 'shoulder_shrug',
        label: 'Shoulder Shrug',
        message: 'Keep both shoulders down and relaxed',
        severity: 'reject',
        measuredValue: Number((maxHikeRatio * 100).toFixed(1)),
        threshold: 8,
        unit: '%',
        highlightSegment: 'shoulders',
      });
    }

    return {
      primaryMetric: rotationROM,
      displayValue,
      unit: 'deg',
      tier: classifyAxialRotation(displayValue),
      guardrails,
      isValidFrame: guardrails.length === 0,
      detectedDirection,
      extraTelemetry: {
        targetSide,
        dLeftPx: Number(snapshot.noseLeftEarDistPx.toFixed(1)),
        dRightPx: Number(snapshot.noseRightEarDistPx.toFixed(1)),
        axialScore: Number(scoreEnd.toFixed(3)),
        degLeft: Number(degLeft.toFixed(1)),
        degRight: Number(degRight.toFixed(1)),
        farEarOccluded: snapshot.farEarOcclusionClamped,
        shoulderWidthPct: Number((shoulderWidthRatio * 100).toFixed(1)),
        sideBendDeltaDeg: Number(sideBendDelta.toFixed(1)),
      },
    };
  },
  redPrescription: {
    title: 'Atlanto-Axial (C1–C2) & Cervical Rotation Restoration Protocol',
    clinicalRationale:
      'Axial rotation below 56° on either side indicates clinically meaningful restriction at the C1–C2 atlanto-axial complex (which accounts for ~50% of cervical rotation) or unilateral rotator myofascial/facet stiffness.',
    targetStructures: [
      'Atlanto-axial joint (C1–C2) rotational complex',
      'Obliquus capitis inferior & suboccipital rotators',
      'Sternocleidomastoid & splenius capitis',
    ],
    citations: [
      'Satpute et al. (2024) — C1–C2 Self-SNAG rotation mobilization effectiveness',
      'Quek et al. (2014) — Upper cervical rotation & thoracic mobility interaction',
      'Severinsson et al. (2012) — Isometric cervical rotation motor control & ROM',
    ],
    exercises: [
      {
        name: 'C1–C2 Towel-Assisted Cervical Rotation Self-SNAG',
        dosage: '2 sets × 8 slow reps · 3s end-range hold (restricted side)',
        focus: 'Targeted pain-free atlanto-axial (C1–C2) horizontal rotation glide',
        cues: [
          'Place the edge of a narrow hand towel high behind your upper neck (C1–C2 level, just below the skull base).',
          'Anchor the downward strap across your chest, and gently guide the upper strap horizontally across your cheekbone to assist smooth head rotation toward the restricted side.',
          'Hold the pain-free rotational endpoint for 3 seconds, then return to neutral.',
        ],
        caution: 'Stop immediately if dizziness, visual disturbance, or sharp neck pain occurs.',
      },
      {
        name: 'Active Seated Cervical Rotation with Horizon Gaze Tracking',
        dosage: '3 sets × 10 smooth reps per side · 2s hold',
        focus: 'Restoring pure horizontal cervical rotation without side-bending compensation',
        cues: [
          'Sit tall with a light 10% chin tuck and shoulders anchored squarely forward.',
          'Follow an imaginary level horizontal line across the room as you rotate your head smoothly left and right.',
        ],
      },
      {
        name: 'Isometric Cervical Rotation Stabilization Holds',
        dosage: '2 sets × 6 reps · 5s hold per side (25–30% effort)',
        focus: 'Activating deep cervical rotators and reducing protective muscle guarding',
        cues: [
          'Place two fingers gently against your temple/cheekbone and resist gentle horizontal head rotation without letting your head move.',
          'Keep shoulders dropped and breathe evenly between holds.',
        ],
      },
    ],
  },
};
