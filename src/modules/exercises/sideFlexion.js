import { clamp, normalizeAngle180 } from '../../utils/kinematics.js';

function classifySideFlexion(deg) {
  if (deg >= 45) return 'GREEN';
  if (deg >= 30) return 'YELLOW';
  return 'RED';
}

export const sideFlexionModule = {
  id: 'sideFlexion',
  code: '2.1',
  name: 'Cervical Side Flexion',
  shortName: 'Side Flexion',
  subtitle: 'Lateral Bending — Left & Right (0° Front View)',
  viewMode: 'FRONT_VIEW',
  bilateral: true,
  sides: ['LEFT', 'RIGHT'],
  sideLabels: { LEFT: 'Left', RIGHT: 'Right' },
  sideShortLabels: { LEFT: 'L', RIGHT: 'R' },
  unit: 'deg',
  instruction:
    'Facing the camera squarely at 1.0m–1.5m, tilt your ear toward your shoulder without raising your shoulder or rotating your face. Capture Left and Right sides.',
  setupCues: [
    'Position 1.0m–1.5m from the camera facing squarely forward (Head-to-Hip in frame)',
    'Keep both ears (or eyes for automatic fallback) clearly visible and shoulders level',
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
  evaluate(snapshot, baseline, targetSide = 'LEFT') {
    const signedDelta = normalizeAngle180(
      snapshot.headShoulderSignedAngleDeg - baseline.correctedHeadAngleNeutral
    );
    const degLeft = clamp(signedDelta, 0, 90);
    const degRight = clamp(-signedDelta, 0, 90);

    const detectedDirection =
      degLeft > 5 ? 'LEFT' : degRight > 5 ? 'RIGHT' : 'NEUTRAL';

    const sideFlexionROM = targetSide === 'LEFT' ? degLeft : degRight;
    const displayValue = sideFlexionROM;

    const guardrails = [];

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

    // 2. Lateral Trunk Lean Guard: hip-to-shoulder lateral angle > 8° from vertical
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

    // 3. Head Rotation Substitution Guard: axial yaw > 10°
    const yawDelta = Math.abs(snapshot.axialYawDeg - baseline.axialYawNeutral);
    if (yawDelta > 10) {
      guardrails.push({
        id: 'head_rotation_substitution',
        label: 'Head Yaw Substitution',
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
        signedDeltaDeg: Number(signedDelta.toFixed(1)),
        degLeft: Number(degLeft.toFixed(1)),
        degRight: Number(degRight.toFixed(1)),
        shoulderHikePct: Number((Math.max(0, maxHikeRatio) * 100).toFixed(1)),
        lateralTrunkTiltDeg: Number(snapshot.lateralTrunkTiltDeg.toFixed(1)),
        axialYawDeltaDeg: Number(yawDelta.toFixed(1)),
        usedEyeFallback: snapshot.usedEyeFallbackForHead,
      },
    };
  },
};
