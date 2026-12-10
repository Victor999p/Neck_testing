import { PoseLandmarkIndex as LM } from '../constants/assessment.js';
import { UPPER_BODY_HEIGHT_RATIO } from './kinematics.js';

export const DEFAULT_SIMULATION_CONTROLS = Object.freeze({
  enabled: false,
  excursion: 0,
  facingSign: 1,
  neutralForwardHeadDeg: 0,
  trunkLeanDeg: 0,
  shoulderShrugPct: 0,
  secondaryCheatDeg: 0,
  torsoTwistPct: 0,
  scaleDriftPct: 0,
});

/**
 * Generates a synthetic 33-point MediaPipe Pose landmark array framed for
 * a 1.0m - 1.5m Head-to-Hip seated/standing viewport (ankles off-frame)
 * at 1280x720 for testing kinematics and anti-cheating guardrails without a webcam.
 */
export function generateSimulatedLandmarks(
  exerciseId,
  viewMode,
  controls,
  subjectHeightCm,
  videoWidth = 1280,
  videoHeight = 720
) {
  const pts = Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: 0.95,
  }));

  const setPx = (idx, xPx, yPx, visibility = 0.96, z = 0) => {
    pts[idx] = {
      x: xPx / videoWidth,
      y: yPx / videoHeight,
      z,
      visibility,
    };
  };

  const scaleFactor = 1 + controls.scaleDriftPct / 100;
  const cx = videoWidth * 0.5;
  const hipY = videoHeight * 0.86;
  const baseHeadToHipPx = videoHeight * 0.68 * scaleFactor;
  const baseTrunkLenPx = baseHeadToHipPx * 0.72;
  const baseNeckLenPx = baseHeadToHipPx * 0.28;

  const upperBodyCm = Math.max(120, subjectHeightCm) * UPPER_BODY_HEIGHT_RATIO;
  const neutralHeadToHipPx = baseTrunkLenPx + baseNeckLenPx;
  const pxPerCm = neutralHeadToHipPx / upperBodyCm;

  if (viewMode === 'SIDE_VIEW') {
    const sign = controls.facingSign;
    const isEP = exerciseId === 'flexion_EP';
    const hipX = isEP ? cx - sign * 330 : cx;
    const activeHipY = isEP ? videoHeight * 0.93 : hipY;

    const trunkRad = ((-90 + sign * controls.trunkLeanDeg) * Math.PI) / 180;
    const effectiveTrunkLen = baseTrunkLenPx * (1 + controls.shoulderShrugPct / 100);
    const shoulderShiftPx = isEP ? sign * (controls.secondaryCheatDeg / 100) * baseTrunkLenPx : 0;
    const shoulderX = hipX + Math.cos(trunkRad) * effectiveTrunkLen + shoulderShiftPx;
    const shoulderY = activeHipY + Math.sin(trunkRad) * effectiveTrunkLen;

    let neckOffsetDeg = 0;
    let neckLen = baseNeckLenPx;
    let extraForwardPx = 0;
    const fhpDeg = controls.neutralForwardHeadDeg ?? 0;
    let forwardPitchDeg = fhpDeg;

    let neckRad;
    let earX;
    let earY;
    if (exerciseId === 'flexion' || exerciseId === 'flexion_NE') {
      forwardPitchDeg = fhpDeg + controls.excursion;
      neckOffsetDeg = sign * forwardPitchDeg;
      neckLen =
        exerciseId === 'flexion'
          ? baseNeckLenPx * (1 + controls.secondaryCheatDeg / 100)
          : baseNeckLenPx;
      // Gravity-referenced absolute neck angle (independent of trunk lean)
      neckRad = (-90 * Math.PI) / 180 + (neckOffsetDeg * Math.PI) / 180;
      earX = shoulderX + Math.cos(neckRad) * neckLen;
      earY = shoulderY + Math.sin(neckRad) * neckLen;
    } else if (exerciseId === 'extension' || exerciseId === 'extension_NE') {
      forwardPitchDeg = fhpDeg - controls.excursion;
      neckOffsetDeg = sign * forwardPitchDeg;
      neckRad = (-90 * Math.PI) / 180 + (neckOffsetDeg * Math.PI) / 180;
      earX = shoulderX + Math.cos(neckRad) * neckLen;
      earY = shoulderY + Math.sin(neckRad) * neckLen;
    } else if (exerciseId === 'protractionRetraction') {
      extraForwardPx = sign * controls.excursion * pxPerCm;
      forwardPitchDeg = fhpDeg + controls.secondaryCheatDeg;
      neckOffsetDeg = sign * forwardPitchDeg;
      neckRad = (-90 * Math.PI) / 180 + (neckOffsetDeg * Math.PI) / 180;
      earX = shoulderX + Math.cos(neckRad) * neckLen + extraForwardPx * 0.15;
      earY = shoulderY + Math.sin(neckRad) * neckLen;
    } else if (isEP) {
      const earX0 = hipX;
      const earY0 = activeHipY - baseTrunkLenPx - baseNeckLenPx;
      const y0Bottom = videoHeight - earY0;
      const t = Math.min(1, Math.abs(controls.excursion) / 75);
      const y1Bottom = y0Bottom * (1 - t) + 235 * t;
      const epRad = (controls.excursion * Math.PI) / 180;
      earX = earX0 + sign * y1Bottom * Math.tan(epRad) + shoulderShiftPx;
      earY = videoHeight - y1Bottom;
      forwardPitchDeg = fhpDeg + Math.max(-45, Math.min(75, controls.excursion));
    } else {
      neckRad = trunkRad;
      earX = shoulderX + Math.cos(neckRad) * neckLen;
      earY = shoulderY + Math.sin(neckRad) * neckLen;
    }

    const headForwardDist = baseNeckLenPx * 0.62;
    const forwardPitchRad = (forwardPitchDeg * Math.PI) / 180;
    const rawNoseX =
      earX + sign * headForwardDist * Math.cos(forwardPitchRad) + extraForwardPx * 0.85;
    const noseX = Math.max(videoWidth * 0.04, Math.min(videoWidth * 0.96, rawNoseX));
    const noseY = earY + headForwardDist * Math.sin(forwardPitchRad);

    const nearEarIdx = sign === 1 ? LM.RIGHT_EAR : LM.LEFT_EAR;
    const farEarIdx = sign === 1 ? LM.LEFT_EAR : LM.RIGHT_EAR;
    const nearShoulderIdx = sign === 1 ? LM.RIGHT_SHOULDER : LM.LEFT_SHOULDER;
    const farShoulderIdx = sign === 1 ? LM.LEFT_SHOULDER : LM.RIGHT_SHOULDER;
    const nearHipIdx = sign === 1 ? LM.RIGHT_HIP : LM.LEFT_HIP;
    const farHipIdx = sign === 1 ? LM.LEFT_HIP : LM.RIGHT_HIP;

    // Unilateral near-side landmarks placed directly at true kinematic positions;
    // far-side landmarks offset slightly behind with occluded visibility (0.35 - 0.45).
    setPx(LM.NOSE, noseX, noseY, 0.98);
    setPx(LM.LEFT_EYE, earX + sign * 38, earY - 14, 0.92);
    setPx(LM.RIGHT_EYE, earX + sign * 40, earY - 14, 0.92);
    setPx(nearEarIdx, earX, earY, 0.97);
    setPx(farEarIdx, earX - sign * 10, earY + 2, 0.38);
    setPx(LM.MOUTH_LEFT, noseX - sign * 10, noseY + 18, 0.88);
    setPx(LM.MOUTH_RIGHT, noseX - sign * 8, noseY + 18, 0.88);

    setPx(nearShoulderIdx, shoulderX, shoulderY, 0.97);
    setPx(farShoulderIdx, shoulderX - sign * 12, shoulderY + 3, 0.42);
    setPx(LM.LEFT_ELBOW, shoulderX - sign * 8, shoulderY + baseTrunkLenPx * 0.5, 0.9);
    setPx(LM.RIGHT_ELBOW, shoulderX + sign * 6, shoulderY + baseTrunkLenPx * 0.5, 0.94);
    setPx(LM.LEFT_WRIST, shoulderX + sign * 12, shoulderY + baseTrunkLenPx * 0.95, 0.85);
    setPx(LM.RIGHT_WRIST, shoulderX + sign * 18, shoulderY + baseTrunkLenPx * 0.95, 0.9);

    setPx(nearHipIdx, hipX, activeHipY, 0.96);
    setPx(farHipIdx, hipX - sign * 10, activeHipY + 2, 0.42);

    // Lower limbs intentionally off-frame for Head-to-Hip verification
    setPx(LM.LEFT_KNEE, hipX + sign * 24, videoHeight * 1.15, 0.12);
    setPx(LM.RIGHT_KNEE, hipX + sign * 30, videoHeight * 1.15, 0.14);
    setPx(LM.LEFT_ANKLE, hipX, videoHeight * 1.48, 0.04);
    setPx(LM.RIGHT_ANKLE, hipX + sign * 8, videoHeight * 1.48, 0.05);
    setPx(LM.LEFT_HEEL, hipX - sign * 10, videoHeight * 1.5, 0.03);
    setPx(LM.RIGHT_HEEL, hipX - sign * 4, videoHeight * 1.5, 0.03);
    setPx(LM.LEFT_FOOT_INDEX, hipX + sign * 25, videoHeight * 1.52, 0.03);
    setPx(LM.RIGHT_FOOT_INDEX, hipX + sign * 30, videoHeight * 1.52, 0.03);
  } else {
    const hipHalfW = baseHeadToHipPx * 0.2;
    const baseShoulderHalfW = baseHeadToHipPx * 0.31;
    const twistFactor = Math.max(0.55, 1 - controls.torsoTwistPct / 100);
    const shoulderHalfW = baseShoulderHalfW * twistFactor;

    const trunkTiltRad = ((-90 + controls.trunkLeanDeg) * Math.PI) / 180;
    const shoulderMidX = cx + Math.cos(trunkTiltRad) * baseTrunkLenPx;
    const shoulderMidY = hipY + Math.sin(trunkTiltRad) * baseTrunkLenPx;

    const hikePx = (controls.shoulderShrugPct / 100) * baseTrunkLenPx;
    const leftShoulderX = shoulderMidX + shoulderHalfW;
    const leftShoulderY = shoulderMidY - hikePx;
    const rightShoulderX = shoulderMidX - shoulderHalfW;
    const rightShoulderY = shoulderMidY;

    const earHalfW = baseHeadToHipPx * 0.13;
    const eyeHalfW = earHalfW * 0.45;

    let headRollDeg = 0;
    let yawDeg = 0;

    if (exerciseId === 'sideFlexion') {
      headRollDeg = controls.excursion;
      yawDeg = controls.secondaryCheatDeg;
    } else if (exerciseId === 'axialRotation') {
      yawDeg = controls.excursion;
      headRollDeg = controls.secondaryCheatDeg;
    }

    // Rigid-body head rotation around neck pivot (shoulderMidX, shoulderMidY)
    const rollRad = (headRollDeg * Math.PI) / 180;
    const cosR = Math.cos(rollRad);
    const sinR = Math.sin(rollRad);
    const rotateHeadOffset = (dx, dy) => ({
      x: shoulderMidX + dx * cosR - dy * sinR,
      y: shoulderMidY + dx * sinR + dy * cosR,
    });

    const normalizedYaw = Math.max(-0.98, Math.min(0.98, yawDeg / 90));
    const noseOffsetX = normalizedYaw * earHalfW;

    const nosePt = rotateHeadOffset(noseOffsetX, -baseNeckLenPx);
    const leftEyePt = rotateHeadOffset(eyeHalfW, -baseNeckLenPx - 14);
    const rightEyePt = rotateHeadOffset(-eyeHalfW, -baseNeckLenPx - 14);
    const leftEarPt = rotateHeadOffset(earHalfW, -baseNeckLenPx);
    const rightEarPt = rotateHeadOffset(-earHalfW, -baseNeckLenPx);
    const mouthLeftPt = rotateHeadOffset(noseOffsetX + 14, -baseNeckLenPx + 18);
    const mouthRightPt = rotateHeadOffset(noseOffsetX - 14, -baseNeckLenPx + 18);

    // Simulate realistic far-ear visibility drop (< 0.40) at deep axial rotation (> 74°)
    const leftEarVis = yawDeg > 70 ? Math.max(0.18, 0.7 - (yawDeg - 70) * 0.05) : 0.95;
    const rightEarVis = yawDeg < -70 ? Math.max(0.18, 0.7 - (-yawDeg - 70) * 0.05) : 0.95;

    setPx(LM.NOSE, nosePt.x, nosePt.y, 0.98);
    setPx(LM.LEFT_EYE, leftEyePt.x, leftEyePt.y, 0.95);
    setPx(LM.RIGHT_EYE, rightEyePt.x, rightEyePt.y, 0.95);
    setPx(LM.LEFT_EAR, leftEarPt.x, leftEarPt.y, leftEarVis);
    setPx(LM.RIGHT_EAR, rightEarPt.x, rightEarPt.y, rightEarVis);
    setPx(LM.MOUTH_LEFT, mouthLeftPt.x, mouthLeftPt.y, 0.92);
    setPx(LM.MOUTH_RIGHT, mouthRightPt.x, mouthRightPt.y, 0.92);

    setPx(LM.LEFT_SHOULDER, leftShoulderX, leftShoulderY, 0.97);
    setPx(LM.RIGHT_SHOULDER, rightShoulderX, rightShoulderY, 0.97);
    setPx(LM.LEFT_ELBOW, leftShoulderX + 16, leftShoulderY + baseTrunkLenPx * 0.5, 0.92);
    setPx(LM.RIGHT_ELBOW, rightShoulderX - 16, rightShoulderY + baseTrunkLenPx * 0.5, 0.92);
    setPx(LM.LEFT_WRIST, leftShoulderX + 20, leftShoulderY + baseTrunkLenPx * 0.95, 0.88);
    setPx(LM.RIGHT_WRIST, rightShoulderX - 20, rightShoulderY + baseTrunkLenPx * 0.95, 0.88);

    setPx(LM.LEFT_HIP, cx + hipHalfW, hipY, 0.96);
    setPx(LM.RIGHT_HIP, cx - hipHalfW, hipY, 0.96);

    setPx(LM.LEFT_KNEE, cx + hipHalfW * 0.95, videoHeight * 1.15, 0.12);
    setPx(LM.RIGHT_KNEE, cx - hipHalfW * 0.95, videoHeight * 1.15, 0.12);
    setPx(LM.LEFT_ANKLE, cx + hipHalfW * 0.9, videoHeight * 1.48, 0.04);
    setPx(LM.RIGHT_ANKLE, cx - hipHalfW * 0.9, videoHeight * 1.48, 0.04);
    setPx(LM.LEFT_HEEL, cx + hipHalfW * 0.85, videoHeight * 1.5, 0.03);
    setPx(LM.RIGHT_HEEL, cx - hipHalfW * 0.85, videoHeight * 1.5, 0.03);
    setPx(LM.LEFT_FOOT_INDEX, cx + hipHalfW * 1.15, videoHeight * 1.52, 0.03);
    setPx(LM.RIGHT_FOOT_INDEX, cx - hipHalfW * 1.15, videoHeight * 1.52, 0.03);
  }

  return pts;
}
