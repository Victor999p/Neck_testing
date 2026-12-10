import { PoseLandmarkIndex as LM } from '../constants/assessment.js';

export const VISIBILITY_THRESHOLDS = Object.freeze({
  PRIMARY_SIDE_LANDMARK: 0.6, // Near-side ear (7/8) & near-side hip (23/24)
  BILATERAL_MIDPOINT: 0.5, // Bilateral shoulders (11/12) & hips (23/24)
  FAR_EAR_OCCLUSION: 0.4, // Smooth occlusion clamp threshold for axial rotation
  EYE_FALLBACK: 0.5, // Eyes (2/5) fallback for front-view side flexion
});

export const UPPER_BODY_HEIGHT_RATIO = 0.48;
export const SMOOTHING_WINDOW_FRAMES = 12;

export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function normalizeAngle180(angleDeg) {
  let a = (((angleDeg + 180) % 360) + 360) % 360 - 180;
  if (a === -180) a = 180;
  return a;
}

export function radToDeg(rad) {
  return (rad * 180) / Math.PI;
}

export function euclideanDistance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function cross2(a, b) {
  return a.x * b.y - a.y * b.x;
}

export function dot2(a, b) {
  return a.x * b.x + a.y * b.y;
}

export function signedAngleBetweenDeg(vRef, v) {
  return radToDeg(Math.atan2(cross2(vRef, v), dot2(vRef, v)));
}

export function midpoint(a, b) {
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
    visibility: Math.min(a.visibility, b.visibility),
  };
}

/**
 * Aspect-ratio denormalization: scales MediaPipe normalized [0, 1] landmarks
 * by videoWidth and videoHeight prior to computing angles or distances.
 */
export function denormalizeLandmarks(landmarks, videoWidth, videoHeight) {
  return landmarks.map((lm) => ({
    x: lm.x * videoWidth,
    y: lm.y * videoHeight,
    visibility: lm.visibility ?? 0,
  }));
}

/**
 * Rolling 10-15 frame smoothing buffer for scalar telemetry & baseline averaging.
 */
export class RollingBuffer {
  constructor(capacity = SMOOTHING_WINDOW_FRAMES) {
    this.capacity = capacity;
    this.values = [];
  }

  push(value) {
    this.values.push(value);
    if (this.values.length > this.capacity) {
      this.values.shift();
    }
    return this.mean();
  }

  mean() {
    if (this.values.length === 0) return 0;
    let sum = 0;
    for (let i = 0; i < this.values.length; i++) {
      sum += this.values[i];
    }
    return sum / this.values.length;
  }

  min() {
    if (this.values.length === 0) return 0;
    return Math.min(...this.values);
  }

  max() {
    if (this.values.length === 0) return 0;
    return Math.max(...this.values);
  }

  range() {
    if (this.values.length < 2) return 0;
    return this.max() - this.min();
  }

  size() {
    return this.values.length;
  }

  reset() {
    this.values = [];
  }
}

/**
 * Multi-frame landmark smoother (rolling average across last N frames).
 */
export class LandmarkRollingSmoother {
  constructor(windowSize = SMOOTHING_WINDOW_FRAMES) {
    this.windowSize = windowSize;
    this.history = [];
  }

  smooth(points) {
    if (!points || points.length === 0) return [];
    this.history.push(points);
    if (this.history.length > this.windowSize) {
      this.history.shift();
    }

    const count = this.history.length;
    const len = points.length;
    const smoothed = new Array(len);

    for (let i = 0; i < len; i++) {
      let sx = 0;
      let sy = 0;
      let sv = 0;
      for (let f = 0; f < count; f++) {
        const pt = this.history[f][i];
        sx += pt.x;
        sy += pt.y;
        sv += pt.visibility;
      }
      smoothed[i] = {
        x: sx / count,
        y: sy / count,
        visibility: sv / count,
      };
    }

    return smoothed;
  }

  reset() {
    this.history = [];
  }
}

/**
 * Computes Head-to-Hip vertical pixel height from ear/eye level down to HipMid.
 * Paired with upperBodyCm = subjectHeightCm * 0.48 to compute pxToCm for
 * 1.0m - 1.5m seated or standing assessments.
 */
export function computeHeadToHipPixelHeight(points, hipMid, nearEarIndex) {
  const cranialCandidates = [
    points[nearEarIndex],
    points[LM.LEFT_EYE],
    points[LM.RIGHT_EYE],
  ].filter((p) => p && p.visibility > 0.45);

  const cranialY =
    cranialCandidates.length > 0
      ? cranialCandidates.reduce((sum, p) => sum + p.y, 0) / cranialCandidates.length
      : points[LM.NOSE].y;

  return Math.max(1, hipMid.y - cranialY);
}

/**
 * Evaluates Head-to-Hip framing (1.0m - 1.5m seated/standing), two-tier visibility gate,
 * and view-mode orientation alignment. Ankle landmarks are not required.
 */
export function evaluateFraming(
  points,
  videoWidth,
  videoHeight,
  viewMode,
  nearEarIndex,
  nearHipIndex,
  trunkLengthPx,
  headToHipHeightPx,
  shoulderXSpreadPx
) {
  const issues = [];

  const nose = points[LM.NOSE];
  const nearEar = points[nearEarIndex];
  const nearHip = points[nearHipIndex];
  const leftEar = points[LM.LEFT_EAR];
  const rightEar = points[LM.RIGHT_EAR];
  const leftEye = points[LM.LEFT_EYE];
  const rightEye = points[LM.RIGHT_EYE];
  const leftShoulder = points[LM.LEFT_SHOULDER];
  const rightShoulder = points[LM.RIGHT_SHOULDER];
  const leftHip = points[LM.LEFT_HIP];
  const rightHip = points[LM.RIGHT_HIP];

  const inBounds = (pt) =>
    pt.x >= videoWidth * 0.02 &&
    pt.x <= videoWidth * 0.98 &&
    pt.y >= videoHeight * 0.02 &&
    pt.y <= videoHeight * 0.98;

  const headInFrame = nose.visibility > 0.5 && inBounds(nose) && inBounds(nearEar);
  const hipsInFrame =
    (leftHip.visibility > VISIBILITY_THRESHOLDS.BILATERAL_MIDPOINT && inBounds(leftHip)) ||
    (rightHip.visibility > VISIBILITY_THRESHOLDS.BILATERAL_MIDPOINT && inBounds(rightHip));

  const headToHipVisible =
    headInFrame &&
    hipsInFrame &&
    headToHipHeightPx > videoHeight * 0.25 &&
    trunkLengthPx > videoHeight * 0.16;

  if (!headToHipVisible) {
    issues.push(
      'Position yourself 1.0m–1.5m away so your Head-to-Hip region (ears down to hips) is framed'
    );
  }

  // Tier 1: Primary side-view landmarks (near-side ear & near-side hip) require visibility > 0.60
  const nearEarPrimaryOk = nearEar.visibility > VISIBILITY_THRESHOLDS.PRIMARY_SIDE_LANDMARK;
  const nearHipPrimaryOk = nearHip.visibility > VISIBILITY_THRESHOLDS.PRIMARY_SIDE_LANDMARK;

  const bothEarsOrEyesFront =
    (leftEar.visibility > VISIBILITY_THRESHOLDS.PRIMARY_SIDE_LANDMARK &&
      rightEar.visibility > VISIBILITY_THRESHOLDS.PRIMARY_SIDE_LANDMARK) ||
    (leftEye.visibility > VISIBILITY_THRESHOLDS.EYE_FALLBACK &&
      rightEye.visibility > VISIBILITY_THRESHOLDS.EYE_FALLBACK);

  const cranialOk = viewMode === 'SIDE_VIEW' ? nearEarPrimaryOk : bothEarsOrEyesFront;
  const hipPrimaryOk =
    viewMode === 'SIDE_VIEW'
      ? nearHipPrimaryOk
      : leftHip.visibility > VISIBILITY_THRESHOLDS.BILATERAL_MIDPOINT ||
        rightHip.visibility > VISIBILITY_THRESHOLDS.BILATERAL_MIDPOINT;

  if (!cranialOk) {
    issues.push(
      viewMode === 'SIDE_VIEW'
        ? 'Keep your near-side ear unobstructed (visibility > 0.60)'
        : 'Face the camera squarely with both ears or eyes clearly visible'
    );
  }

  if (!hipPrimaryOk) {
    issues.push(
      viewMode === 'SIDE_VIEW'
        ? 'Ensure your near-side hip is visible in frame (visibility > 0.60)'
        : 'Ensure your hips are visible in the lower frame'
    );
  }

  // Tier 2: Bilateral midpoints (> 0.50) with automatic single near-side fallback
  const bilateralShoulders =
    leftShoulder.visibility > VISIBILITY_THRESHOLDS.BILATERAL_MIDPOINT &&
    rightShoulder.visibility > VISIBILITY_THRESHOLDS.BILATERAL_MIDPOINT;
  const bilateralHips =
    leftHip.visibility > VISIBILITY_THRESHOLDS.BILATERAL_MIDPOINT &&
    rightHip.visibility > VISIBILITY_THRESHOLDS.BILATERAL_MIDPOINT;

  const anyShoulder =
    leftShoulder.visibility > VISIBILITY_THRESHOLDS.BILATERAL_MIDPOINT ||
    rightShoulder.visibility > VISIBILITY_THRESHOLDS.BILATERAL_MIDPOINT;
  const anyHip =
    leftHip.visibility > VISIBILITY_THRESHOLDS.BILATERAL_MIDPOINT ||
    rightHip.visibility > VISIBILITY_THRESHOLDS.BILATERAL_MIDPOINT;

  const usedShoulderFallback = !bilateralShoulders && anyShoulder;
  const usedHipFallback = !bilateralHips && anyHip;
  const bilateralMidpointsValid = anyShoulder && anyHip;

  if (!bilateralMidpointsValid) {
    issues.push('Keep shoulders and hips visible for trunk alignment');
  }

  // Orientation alignment (90° side profile vs 0° frontal view)
  let orientationValid = true;
  if (viewMode === 'SIDE_VIEW') {
    if (trunkLengthPx > 1 && shoulderXSpreadPx > 0.35 * trunkLengthPx) {
      orientationValid = false;
      issues.push('Turn into a full 90° side profile (shoulders stacked)');
    }
  } else if (trunkLengthPx > 1 && shoulderXSpreadPx < 0.32 * trunkLengthPx) {
    orientationValid = false;
    issues.push('Turn to face the camera squarely (0° front view)');
  }

  return {
    headToHipVisible,
    nearEarValid: cranialOk,
    nearHipValid: hipPrimaryOk,
    bilateralMidpointsValid,
    usedShoulderFallback,
    usedHipFallback,
    orientationValid,
    issues,
    ready:
      headToHipVisible &&
      cranialOk &&
      hipPrimaryOk &&
      bilateralMidpointsValid &&
      orientationValid,
  };
}

/**
 * Computes complete Head-to-Hip kinematic snapshot from raw MediaPipe landmarks.
 */
export function computeKinematicsSnapshot(
  rawLandmarks,
  videoWidth,
  videoHeight,
  viewMode,
  timestampMs,
  smoother
) {
  if (!rawLandmarks || rawLandmarks.length < 33 || videoWidth <= 0 || videoHeight <= 0) {
    return null;
  }

  const denorm = denormalizeLandmarks(rawLandmarks, videoWidth, videoHeight);
  const pts = smoother ? smoother.smooth(denorm) : denorm;

  const nose = pts[LM.NOSE];
  const leftEye = pts[LM.LEFT_EYE];
  const rightEye = pts[LM.RIGHT_EYE];
  const leftEar = pts[LM.LEFT_EAR];
  const rightEar = pts[LM.RIGHT_EAR];
  const leftShoulder = pts[LM.LEFT_SHOULDER];
  const rightShoulder = pts[LM.RIGHT_SHOULDER];
  const leftHip = pts[LM.LEFT_HIP];
  const rightHip = pts[LM.RIGHT_HIP];

  // Near-side landmark selection (higher visibility between 7 and 8)
  const nearEarIndex = leftEar.visibility >= rightEar.visibility ? 7 : 8;
  const nearShoulderIndex = nearEarIndex === 7 ? 11 : 12;
  const nearHipIndex = nearEarIndex === 7 ? 23 : 24;

  const earNear = pts[nearEarIndex];
  const shoulderNear = pts[nearShoulderIndex];
  const hipNear = pts[nearHipIndex];

  // Bilateral midpoints (> 0.50) with automatic single near-side fallback
  const bilateralShouldersOk =
    leftShoulder.visibility > VISIBILITY_THRESHOLDS.BILATERAL_MIDPOINT &&
    rightShoulder.visibility > VISIBILITY_THRESHOLDS.BILATERAL_MIDPOINT;
  const shoulderMid = bilateralShouldersOk
    ? midpoint(leftShoulder, rightShoulder)
    : shoulderNear;

  const bilateralHipsOk =
    leftHip.visibility > VISIBILITY_THRESHOLDS.BILATERAL_MIDPOINT &&
    rightHip.visibility > VISIBILITY_THRESHOLDS.BILATERAL_MIDPOINT;
  const hipMid = bilateralHipsOk ? midpoint(leftHip, rightHip) : hipNear;

  // Facing direction sign (+1 facing right if x_nose >= x_ear_near, -1 facing left)
  const facingSign = nose.x >= earNear.x ? 1 : -1;

  // Side-view trunk & neck vectors
  const trunkAngleDeg = radToDeg(
    Math.atan2(shoulderMid.y - hipMid.y, shoulderMid.x - hipMid.x)
  );
  const neckAngleDeg = radToDeg(
    Math.atan2(earNear.y - shoulderMid.y, earNear.x - shoulderMid.x)
  );
  const relativeAngleDeg = normalizeAngle180(neckAngleDeg - trunkAngleDeg);

  const trunkLengthPx = Math.max(1, euclideanDistance(shoulderMid, hipMid));
  const neckLengthPx = Math.max(1, euclideanDistance(earNear, shoulderMid));

  const shoulderXSpreadPx = Math.abs(leftShoulder.x - rightShoulder.x);
  const shoulderWidthPx = euclideanDistance(leftShoulder, rightShoulder);

  // Front-view angles (ears 7 & 8, fallback to eyes 2 & 5 when ear visibility < 0.60)
  const useEarLine =
    leftEar.visibility >= VISIBILITY_THRESHOLDS.PRIMARY_SIDE_LANDMARK &&
    rightEar.visibility >= VISIBILITY_THRESHOLDS.PRIMARY_SIDE_LANDMARK;
  const headLeftPt = useEarLine ? leftEar : leftEye;
  const headRightPt = useEarLine ? rightEar : rightEye;

  const headAngleDeg = radToDeg(
    Math.atan2(headRightPt.y - headLeftPt.y, headRightPt.x - headLeftPt.x)
  );
  const shoulderAngleDeg = radToDeg(
    Math.atan2(rightShoulder.y - leftShoulder.y, rightShoulder.x - leftShoulder.x)
  );
  const vHead = {
    x: headRightPt.x - headLeftPt.x,
    y: headRightPt.y - headLeftPt.y,
  };
  const vShoulder = {
    x: rightShoulder.x - leftShoulder.x,
    y: rightShoulder.y - leftShoulder.y,
  };
  const headShoulderSignedAngleDeg = signedAngleBetweenDeg(vShoulder, vHead);
  const correctedHeadAngleDeg = headShoulderSignedAngleDeg;
  const frontPolarity = headRightPt.x < headLeftPt.x ? 1 : -1;

  // Lateral trunk lean relative to vertical (-90 deg in pixel coordinates)
  const lateralTrunkTiltDeg = Math.abs(normalizeAngle180(trunkAngleDeg - -90));

  // Front-view axial rotation: 2D pixel distances d_L, d_R with smooth far-ear occlusion clamp (< 0.40)
  const rawDistLeft = euclideanDistance(nose, leftEar);
  const rawDistRight = euclideanDistance(nose, rightEar);
  let noseLeftEarDistPx = rawDistLeft;
  let noseRightEarDistPx = rawDistRight;
  let farEarOcclusionClamped = false;

  if (
    leftEar.visibility < VISIBILITY_THRESHOLDS.FAR_EAR_OCCLUSION &&
    rightEar.visibility >= VISIBILITY_THRESHOLDS.FAR_EAR_OCCLUSION
  ) {
    const occlusionWeight = clamp(
      leftEar.visibility / VISIBILITY_THRESHOLDS.FAR_EAR_OCCLUSION,
      0,
      1
    );
    noseLeftEarDistPx = rawDistLeft * occlusionWeight;
    farEarOcclusionClamped = true;
  } else if (
    rightEar.visibility < VISIBILITY_THRESHOLDS.FAR_EAR_OCCLUSION &&
    leftEar.visibility >= VISIBILITY_THRESHOLDS.FAR_EAR_OCCLUSION
  ) {
    const occlusionWeight = clamp(
      rightEar.visibility / VISIBILITY_THRESHOLDS.FAR_EAR_OCCLUSION,
      0,
      1
    );
    noseRightEarDistPx = rawDistRight * occlusionWeight;
    farEarOcclusionClamped = true;
  }

  const distSum = Math.max(1e-6, noseRightEarDistPx + noseLeftEarDistPx);
  const axialScore = clamp((noseRightEarDistPx - noseLeftEarDistPx) / distSum, -1, 1);
  const axialYawDeg = axialScore * 90;

  const headToHipHeightPx = computeHeadToHipPixelHeight(pts, hipMid, nearEarIndex);
  const xNoseToShoulderPx = facingSign * (nose.x - shoulderNear.x);

  const framing = evaluateFraming(
    pts,
    videoWidth,
    videoHeight,
    viewMode,
    nearEarIndex,
    nearHipIndex,
    trunkLengthPx,
    headToHipHeightPx,
    shoulderXSpreadPx
  );

  return {
    timestampMs,
    videoWidth,
    videoHeight,
    landmarksPx: pts,
    nearEarIndex,
    nearShoulderIndex,
    nearHipIndex,
    facingSign,
    shoulderMid,
    hipMid,
    earNear,
    trunkAngleDeg,
    neckAngleDeg,
    relativeAngleDeg,
    trunkLengthPx,
    neckLengthPx,
    shoulderXSpreadPx,
    shoulderWidthPx,
    shoulderAngleDeg,
    headAngleDeg,
    usedEyeFallbackForHead: !useEarLine,
    headShoulderSignedAngleDeg,
    correctedHeadAngleDeg,
    frontPolarity,
    lateralTrunkTiltDeg,
    noseLeftEarDistPx,
    noseRightEarDistPx,
    farEarOcclusionClamped,
    axialScore,
    axialYawDeg,
    headToHipHeightPx,
    xNoseToShoulderPx,
    leftShoulderY: leftShoulder.y,
    rightShoulderY: rightShoulder.y,
    nearShoulderY: shoulderNear.y,
    nearHipVisibility: hipNear.visibility,
    framing,
  };
}

/**
 * Builds calibrated neutral baseline from 10-15 rolling frames using Head-to-Hip
 * pixel-to-cm calibration: upperBodyCm = subjectHeightCm * 0.48,
 * pxToCm = upperBodyCm / headToHipPixelHeightAtNeutral.
 */
export function buildNeutralBaseline(samples, subjectHeightCm) {
  const recent = samples.slice(-15);
  const n = Math.max(1, recent.length);

  const avg = (fn) => recent.reduce((acc, s) => acc + fn(s), 0) / n;

  const circularAvg = (fn) => {
    let sSum = 0;
    let cSum = 0;
    for (const sample of recent) {
      const r = (fn(sample) * Math.PI) / 180;
      sSum += Math.sin(r);
      cSum += Math.cos(r);
    }
    return radToDeg(Math.atan2(sSum / n, cSum / n));
  };

  const upperBodyCm = subjectHeightCm * UPPER_BODY_HEIGHT_RATIO;
  const headToHipPixelHeightAtNeutral = Math.max(1, avg((s) => s.headToHipHeightPx));
  const pxToCm = upperBodyCm / headToHipPixelHeightAtNeutral;

  const facingSum = recent.reduce((acc, s) => acc + s.facingSign, 0);
  const facingSign = facingSum >= 0 ? 1 : -1;

  const avgXNoseToShoulderPx = avg((s) => s.xNoseToShoulderPx);

  return {
    capturedAt: Date.now(),
    sampleCount: recent.length,
    subjectHeightCm,
    upperBodyCm,
    headToHipPixelHeightAtNeutral,
    pxToCm,
    facingSign,
    trunkAngleNeutral: circularAvg((s) => s.trunkAngleDeg),
    neckAngleNeutral: circularAvg((s) => s.neckAngleDeg),
    relativeAngleNeutral: circularAvg((s) => s.relativeAngleDeg),
    trunkLengthNeutralPx: Math.max(1, avg((s) => s.trunkLengthPx)),
    neckLengthNeutralPx: Math.max(1, avg((s) => s.neckLengthPx)),
    xCmNeutral: avgXNoseToShoulderPx * pxToCm,
    correctedHeadAngleNeutral: circularAvg((s) => s.correctedHeadAngleDeg),
    headAngleNeutral: circularAvg((s) => s.headAngleDeg),
    shoulderAngleNeutral: circularAvg((s) => s.shoulderAngleDeg),
    axialScoreNeutral: avg((s) => s.axialScore),
    axialYawNeutral: avg((s) => s.axialYawDeg),
    shoulderWidthNeutralPx: Math.max(1, avg((s) => s.shoulderWidthPx)),
    leftShoulderYNeutralPx: avg((s) => s.leftShoulderY),
    rightShoulderYNeutralPx: avg((s) => s.rightShoulderY),
    nearShoulderYNeutralPx: avg((s) => s.nearShoulderY),
  };
}
