import { clamp, normalizeAngle180 } from '../../utils/kinematics.js';

function classifyAxialRotation(deg) {
  if (deg >= 75) return 'GREEN';
  if (deg >= 56) return 'YELLOW';
  return 'RED';
}

export const axialRotationModule = {
  id: 'axialRotation',
  code: '2.2',
  name: 'Cervical Axial Rotation',
  shortName: 'Axial Rotation',
  subtitle: 'Left & Right Head Turn (0° Front View)',
  viewMode: 'FRONT_VIEW',
  bilateral: true,
  sides: ['LEFT', 'RIGHT'],
  sideLabels: { LEFT: 'Left', RIGHT: 'Right' },
  sideShortLabels: { LEFT: 'L', RIGHT: 'R' },
  unit: 'deg',
  instruction:
    'Facing the camera squarely at 1.0m–1.5m with shoulders locked forward, smoothly turn your head horizontally without side-bending. Capture Left and Right rotation.',
  setupCues: [
    'Position 1.0m–1.5m from the camera facing squarely forward (Head-to-Hip in frame)',
    'Keep both shoulders facing straight ahead — do not twist your torso',
    'Keep your chin level as you rotate smoothly to your endpoint',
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
  evaluate(snapshot, baseline, targetSide = 'LEFT') {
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

    const detectedDirection =
      degLeft > 6 ? 'LEFT' : degRight > 6 ? 'RIGHT' : 'NEUTRAL';

    const rotationROM = targetSide === 'LEFT' ? degLeft : degRight;
    const displayValue = Math.max(0, rotationROM);

    const guardrails = [];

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
};
