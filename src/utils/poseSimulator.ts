import {
  CameraViewMode,
  ExerciseId,
  NormalizedLandmark,
  PoseLandmarkIndex as LM,
} from '../types/assessment';
import { UPPER_BODY_HEIGHT_RATIO } from './kinematics';

export interface SimulationControls {
  enabled: boolean;
  /** Primary excursion: deg for angular exercises, cm for protraction/retraction. Negative = right side for bilateral. */
  excursion: number;
  /** Simulated facing direction for side view (+1 right, -1 left) */
  facingSign: 1 | -1;
  /** Simulated trunk sway / lean in degrees */
  trunkLeanDeg: number;
  /** Simulated shoulder shrug / hike as % of torso length (0..16) */
  shoulderShrugPct: number;
  /** Simulated nodding pitch (protraction/retraction), head yaw (sideFlexion), head tilt (axialRotation), or neck elongation (flexion) */
  secondaryCheatDeg: number;
  /** Simulated torso twist % foreshortening (for axial rotation, 0..30) */
  torsoTwistPct: number;
  /** Simulated scale / distance change % (-20..20) */
  scaleDriftPct: number;
}

export const DEFAULT_SIMULATION_CONTROLS: SimulationControls = {
  enabled: false,
  excursion: 0,
  facingSign: 1,
  trunkLeanDeg: 0,
  shoulderShrugPct: 0,
  secondaryCheatDeg: 0,
  torsoTwistPct: 0,
  scaleDriftPct: 0,
};

/**
 * Generates a biomechanically accurate 33-point MediaPipe Pose landmark array
 * framed for a 1.0m - 1.5m Head-to-Hip seated/standing shot (ankles intentionally off-frame)
 * in normalized [0..1] coordinates for a 1280x720 viewport.
 */
export function generateSimulatedLandmarks(
  exerciseId: ExerciseId,
  viewMode: CameraViewMode,
  controls: SimulationControls,
  subjectHeightCm: number,
  videoWidth = 1280,
  videoHeight = 720
): NormalizedLandmark[] {
  const pts: Array<{ x: number; y: number; z: number; visibility: number }> =
    Array.from({ length: 33 }, () => ({
      x: 0.5,
      y: 0.5,
      z: 0,
      visibility: 0.95,
    }));

  const setPx = (idx: number, xPx: number, yPx: number, visibility = 0.96, z = 0) => {
    pts[idx] = {
      x: xPx / videoWidth,
      y: yPx / videoHeight,
      z,
      visibility,
    };
  };

  // Head-to-Hip close framing (~1.0m - 1.5m distance): ears near ~17% Y, hips near ~86% Y
  const scaleFactor = 1 + controls.scaleDriftPct / 100;
  const cx = videoWidth * 0.5;
  const hipY = videoHeight * 0.86;
  const baseHeadToHipPx = videoHeight * 0.68 * scaleFactor;
  const baseTrunkLenPx = baseHeadToHipPx * 0.72;
  const baseNeckLenPx = baseHeadToHipPx * 0.28;

  // Match buildNeutralBaseline pxToCm = (subjectHeightCm * 0.48) / headToHipPixelHeightAtNeutral
  const upperBodyCm = Math.max(120, subjectHeightCm) * UPPER_BODY_HEIGHT_RATIO;
  // Average of earY and two eyeYs (-14px above ear) yields cranialY ≈ earY - 9.33px
  const neutralHeadToHipPx = baseTrunkLenPx + baseNeckLenPx + 9.33;
  const pxPerCm = neutralHeadToHipPx / upperBodyCm;

  if (viewMode === 'SIDE_VIEW') {
    const sign = controls.facingSign;
    const hipX = cx;

    const trunkRad = ((-90 + sign * controls.trunkLeanDeg) * Math.PI) / 180;
    const effectiveTrunkLen = baseTrunkLenPx * (1 + controls.shoulderShrugPct / 100);
    const shoulderX = hipX + Math.cos(trunkRad) * effectiveTrunkLen;
    const shoulderY = hipY + Math.sin(trunkRad) * effectiveTrunkLen;

    let neckOffsetDeg = 0;
    let neckLen = baseNeckLenPx;
    let extraForwardPx = 0;

    if (exerciseId === 'flexion') {
      neckOffsetDeg = sign * controls.excursion;
      neckLen = baseNeckLenPx * (1 + controls.secondaryCheatDeg / 100);
    } else if (exerciseId === 'extension') {
      neckOffsetDeg = -sign * controls.excursion;
    } else if (exerciseId === 'protraction') {
      extraForwardPx = sign * controls.excursion * pxPerCm;
      neckOffsetDeg = sign * controls.secondaryCheatDeg;
    } else if (exerciseId === 'retraction') {
      extraForwardPx = -sign * controls.excursion * pxPerCm;
      neckOffsetDeg = sign * controls.secondaryCheatDeg;
    }

    const neckRad = trunkRad + (neckOffsetDeg * Math.PI) / 180;
    const earX = shoulderX + Math.cos(neckRad) * neckLen + extraForwardPx * 0.15;
    const earY = shoulderY + Math.sin(neckRad) * neckLen;

    const headForwardBase = sign * (baseNeckLenPx * 0.62);
    const noseX = earX + headForwardBase + extraForwardPx * 0.85;
    const noseY = earY + Math.sin((neckOffsetDeg * Math.PI) / 180) * 18;

    const nearEarIdx = sign === 1 ? LM.RIGHT_EAR : LM.LEFT_EAR;
    const farEarIdx = sign === 1 ? LM.LEFT_EAR : LM.RIGHT_EAR;
    const nearShoulderIdx = sign === 1 ? LM.RIGHT_SHOULDER : LM.LEFT_SHOULDER;
    const farShoulderIdx = sign === 1 ? LM.LEFT_SHOULDER : LM.RIGHT_SHOULDER;
    const nearHipIdx = sign === 1 ? LM.RIGHT_HIP : LM.LEFT_HIP;
    const farHipIdx = sign === 1 ? LM.LEFT_HIP : LM.RIGHT_HIP;

    // Head
    setPx(LM.NOSE, noseX, noseY, 0.98);
    setPx(LM.LEFT_EYE, earX + sign * 38, earY - 14, 0.92);
    setPx(LM.RIGHT_EYE, earX + sign * 40, earY - 14, 0.92);
    setPx(nearEarIdx, earX, earY, 0.97);
    setPx(farEarIdx, earX - sign * 10, earY, 0.42);
    setPx(LM.MOUTH_LEFT, noseX - sign * 10, noseY + 18, 0.88);
    setPx(LM.MOUTH_RIGHT, noseX - sign * 8, noseY + 18, 0.88);

    // Shoulders & arms symmetrically centered so ShoulderMid === (shoulderX, shoulderY)
    setPx(nearShoulderIdx, shoulderX + sign * 8, shoulderY, 0.97);
    setPx(farShoulderIdx, shoulderX - sign * 8, shoulderY, 0.78);
    setPx(LM.LEFT_ELBOW, shoulderX - sign * 8, shoulderY + baseTrunkLenPx * 0.5, 0.9);
    setPx(LM.RIGHT_ELBOW, shoulderX + sign * 6, shoulderY + baseTrunkLenPx * 0.5, 0.94);
    setPx(LM.LEFT_WRIST, shoulderX + sign * 12, shoulderY + baseTrunkLenPx * 0.95, 0.85);
    setPx(LM.RIGHT_WRIST, shoulderX + sign * 18, shoulderY + baseTrunkLenPx * 0.95, 0.9);

    // Hips symmetrically centered so HipMid === (hipX, hipY)
    setPx(nearHipIdx, hipX + sign * 6, hipY, 0.96);
    setPx(farHipIdx, hipX - sign * 6, hipY, 0.74);

    // Lower body below frame (Head-to-Hip seated/standing framing — ankles not visible)
    setPx(LM.LEFT_KNEE, hipX + sign * 24, videoHeight * 1.15, 0.12);
    setPx(LM.RIGHT_KNEE, hipX + sign * 30, videoHeight * 1.15, 0.14);
    setPx(LM.LEFT_ANKLE, hipX, videoHeight * 1.48, 0.04);
    setPx(LM.RIGHT_ANKLE, hipX + sign * 8, videoHeight * 1.48, 0.05);
    setPx(LM.LEFT_HEEL, hipX - sign * 10, videoHeight * 1.5, 0.03);
    setPx(LM.RIGHT_HEEL, hipX - sign * 4, videoHeight * 1.5, 0.03);
    setPx(LM.LEFT_FOOT_INDEX, hipX + sign * 25, videoHeight * 1.52, 0.03);
    setPx(LM.RIGHT_FOOT_INDEX, hipX + sign * 30, videoHeight * 1.52, 0.03);
  } else {
    // FRONT VIEW (0° facing camera: anatomical RIGHT = smaller x, anatomical LEFT = larger x)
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

    const headCenterX = shoulderMidX;
    const headCenterY = shoulderMidY - baseNeckLenPx;
    const earHalfW = baseHeadToHipPx * 0.13;

    let headRollDeg = 0; // positive = anatomical LEFT side flexion
    let yawDeg = 0; // positive = anatomical LEFT rotation

    if (exerciseId === 'sideFlexion') {
      headRollDeg = controls.excursion;
      yawDeg = controls.secondaryCheatDeg;
    } else if (exerciseId === 'axialRotation') {
      yawDeg = controls.excursion;
      headRollDeg = controls.secondaryCheatDeg;
    }

    const rollRad = (headRollDeg * Math.PI) / 180;
    const leftEarX = headCenterX + Math.cos(rollRad) * earHalfW;
    const leftEarY = headCenterY + Math.sin(rollRad) * earHalfW;
    const rightEarX = headCenterX - Math.cos(rollRad) * earHalfW;
    const rightEarY = headCenterY - Math.sin(rollRad) * earHalfW;

    // Linear nose displacement proportional to yawDeg/90 matches score = (d_R - d_L) / (d_R + d_L) = yawDeg / 90
    const normalizedYaw = Math.max(-0.98, Math.min(0.98, yawDeg / 90));
    const noseOffsetX = normalizedYaw * earHalfW;
    const noseX = headCenterX + noseOffsetX * Math.cos(rollRad);
    const noseY = headCenterY + noseOffsetX * Math.sin(rollRad);

    // Simulate realistic far-ear visibility drop (< 0.40) at deep axial rotation (> 74°)
    const leftEarVis = yawDeg > 70 ? Math.max(0.18, 0.70 - (yawDeg - 70) * 0.05) : 0.95;
    const rightEarVis = yawDeg < -70 ? Math.max(0.18, 0.70 - (-yawDeg - 70) * 0.05) : 0.95;

    const eyeHalfW = earHalfW * 0.45;
    setPx(LM.NOSE, noseX, noseY, 0.98);
    setPx(
      LM.LEFT_EYE,
      headCenterX + eyeHalfW * Math.cos(rollRad),
      headCenterY - 14 + eyeHalfW * Math.sin(rollRad),
      0.95
    );
    setPx(
      LM.RIGHT_EYE,
      headCenterX - eyeHalfW * Math.cos(rollRad),
      headCenterY - 14 - eyeHalfW * Math.sin(rollRad),
      0.95
    );
    setPx(LM.LEFT_EAR, leftEarX, leftEarY, leftEarVis);
    setPx(LM.RIGHT_EAR, rightEarX, rightEarY, rightEarVis);
    setPx(LM.MOUTH_LEFT, noseX + 14, noseY + 18, 0.92);
    setPx(LM.MOUTH_RIGHT, noseX - 14, noseY + 18, 0.92);

    // Shoulders & arms
    setPx(LM.LEFT_SHOULDER, leftShoulderX, leftShoulderY, 0.97);
    setPx(LM.RIGHT_SHOULDER, rightShoulderX, rightShoulderY, 0.97);
    setPx(LM.LEFT_ELBOW, leftShoulderX + 16, leftShoulderY + baseTrunkLenPx * 0.5, 0.92);
    setPx(LM.RIGHT_ELBOW, rightShoulderX - 16, rightShoulderY + baseTrunkLenPx * 0.5, 0.92);
    setPx(LM.LEFT_WRIST, leftShoulderX + 20, leftShoulderY + baseTrunkLenPx * 0.95, 0.88);
    setPx(LM.RIGHT_WRIST, rightShoulderX - 20, rightShoulderY + baseTrunkLenPx * 0.95, 0.88);

    // Hips
    setPx(LM.LEFT_HIP, cx + hipHalfW, hipY, 0.96);
    setPx(LM.RIGHT_HIP, cx - hipHalfW, hipY, 0.96);

    // Lower body below frame (Head-to-Hip framing)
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
