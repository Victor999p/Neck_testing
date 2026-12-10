import { PoseLandmarkIndex as LM } from '../constants/assessment.js';

export const VISIBILITY_THRESHOLDS = Object.freeze({
  PRIMARY_SIDE_LANDMARK: 0.6, // Near-side ear (7/8) & near-side hip (23/24)
  BILATERAL_MIDPOINT: 0.5, // Bilateral shoulders (11/12) & hips (23/24)
  FAR_EAR_OCCLUSION: 0.4, // Smooth occlusion clamp threshold for axial rotation
  EYE_FALLBACK: 0.5, // Eyes (2/5) fallback for front-view side flexion
});

export const UPPER_BODY_HEIGHT_RATIO = 0.48;
export const SMOOTHING_WINDOW_FRAMES = 5;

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

function oneEuroAlpha(cutoffHz, dtSec) {
  const tau = 1 / (2 * Math.PI * cutoffHz);
  return 1 / (1 + tau / dtSec);
}

class ScalarOneEuroFilter {
  constructor(minCutoff = 1.0, beta = 0.007, dCutoff = 1.0) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
    this.prevValue = null;
    this.prevDeriv = 0;
  }

  filter(value, dtSec) {
    if (this.prevValue === null) {
      this.prevValue = value;
      this.prevDeriv = 0;
      return value;
    }

    const rawDeriv = (value - this.prevValue) / dtSec;
    const dAlpha = oneEuroAlpha(this.dCutoff, dtSec);
    const smoothedDeriv = dAlpha * rawDeriv + (1 - dAlpha) * this.prevDeriv;

    const cutoff = this.minCutoff + this.beta * Math.abs(smoothedDeriv);
    const alpha = oneEuroAlpha(cutoff, dtSec);
    const filtered = alpha * value + (1 - alpha) * this.prevValue;

    this.prevValue = filtered;
    this.prevDeriv = smoothedDeriv;
    return filtered;
  }

  reset() {
    this.prevValue = null;
    this.prevDeriv = 0;
  }
}

/**
 * One Euro Filter for 33-point MediaPipe landmarks (filters denormalized x, y pixel
 * coordinates before atan2 / distance math, plus EMA smoothing on visibility).
 */
export class LandmarkOneEuroFilter {
  constructor({ minCutoff = 1.5, beta = 0.015, dCutoff = 1.0 } = {}) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
    this.filters = [];
    this.lastTimestampMs = null;
  }

  smooth(points, timestampMs) {
    if (!points || points.length === 0) return [];

    let dtSec = 1 / 30;
    if (
      this.lastTimestampMs !== null &&
      typeof timestampMs === 'number' &&
      timestampMs > this.lastTimestampMs
    ) {
      dtSec = clamp((timestampMs - this.lastTimestampMs) / 1000, 0.004, 0.25);
    }
    if (typeof timestampMs === 'number') {
      this.lastTimestampMs = timestampMs;
    }

    while (this.filters.length < points.length) {
      this.filters.push({
        x: new ScalarOneEuroFilter(this.minCutoff, this.beta, this.dCutoff),
        y: new ScalarOneEuroFilter(this.minCutoff, this.beta, this.dCutoff),
        vis: null,
      });
    }

    const smoothed = new Array(points.length);
    for (let i = 0; i < points.length; i++) {
      const pt = points[i];
      const f = this.filters[i];
      const vis =
        f.vis === null ? pt.visibility : 0.4 * pt.visibility + 0.6 * f.vis;
      f.vis = vis;
      smoothed[i] = {
        x: f.x.filter(pt.x, dtSec),
        y: f.y.filter(pt.y, dtSec),
        visibility: vis,
      };
    }
    return smoothed;
  }

  reset() {
    for (const f of this.filters) {
      f.x.reset();
      f.y.reset();
      f.vis = null;
    }
    this.lastTimestampMs = null;
  }
}

/**
 * Computes Head-to-Hip vertical pixel height from near-side ear (or cranial reference)
 * down to hip reference. Paired with upperBodyCm = subjectHeightCm * 0.48.
 */
export function computeHeadToHipPixelHeight(cranialPt, hipPt) {
  return Math.max(1, Math.abs(hipPt.y - cranialPt.y));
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
  nearShoulderIndex,
  nearHipIndex,
  trunkLengthPx,
  headToHipHeightPx,
  shoulderXSpreadPx
) {
  const issues = [];

  const nose = points[LM.NOSE];
  const nearEar = points[nearEarIndex];
  const nearShoulder = points[nearShoulderIndex];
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
    viewMode === 'SIDE_VIEW'
      ? nearHip.visibility > VISIBILITY_THRESHOLDS.BILATERAL_MIDPOINT && inBounds(nearHip)
      : (leftHip.visibility > VISIBILITY_THRESHOLDS.BILATERAL_MIDPOINT && inBounds(leftHip)) ||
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

  // Tier 2: Side-view uses unilateral near-side shoulder & hip (> 0.50); front-view uses bilateral midpoints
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

  const usedShoulderFallback = viewMode === 'SIDE_VIEW' ? true : !bilateralShoulders && anyShoulder;
  const usedHipFallback = viewMode === 'SIDE_VIEW' ? true : !bilateralHips && anyHip;
  const bilateralMidpointsValid =
    viewMode === 'SIDE_VIEW'
      ? nearShoulder.visibility > VISIBILITY_THRESHOLDS.BILATERAL_MIDPOINT &&
        nearHip.visibility > VISIBILITY_THRESHOLDS.BILATERAL_MIDPOINT
      : anyShoulder && anyHip;

  if (!bilateralMidpointsValid) {
    issues.push('Keep near-side shoulder and hip visible for alignment');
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
  const pts = smoother ? smoother.smooth(denorm, timestampMs) : denorm;

  const nose = pts[LM.NOSE];
  const leftEye = pts[LM.LEFT_EYE];
  const rightEye = pts[LM.RIGHT_EYE];
  const leftEar = pts[LM.LEFT_EAR];
  const rightEar = pts[LM.RIGHT_EAR];
  const leftShoulder = pts[LM.LEFT_SHOULDER];
  const rightShoulder = pts[LM.RIGHT_SHOULDER];
  const leftHip = pts[LM.LEFT_HIP];
  const rightHip = pts[LM.RIGHT_HIP];

  // Near-side unilateral landmark selection (comparing visibility scores of ear 7 vs 8)
  const nearEarIndex = leftEar.visibility >= rightEar.visibility ? 7 : 8;
  const nearShoulderIndex = nearEarIndex === 7 ? 11 : 12;
  const nearHipIndex = nearEarIndex === 7 ? 23 : 24;

  const nearEar = pts[nearEarIndex];
  const nearShoulder = pts[nearShoulderIndex];
  const nearHip = pts[nearHipIndex];

  // In SIDE_VIEW (90° profile), use strictly unilateral near-side landmarks (no bilateral midpoints).
  // In FRONT_VIEW (0°), use bilateral midpoints (> 0.50) with near-side fallback.
  const bilateralShouldersOk =
    leftShoulder.visibility > VISIBILITY_THRESHOLDS.BILATERAL_MIDPOINT &&
    rightShoulder.visibility > VISIBILITY_THRESHOLDS.BILATERAL_MIDPOINT;
  const shoulderMid =
    viewMode === 'SIDE_VIEW'
      ? nearShoulder
      : bilateralShouldersOk
      ? midpoint(leftShoulder, rightShoulder)
      : nearShoulder;

  const bilateralHipsOk =
    leftHip.visibility > VISIBILITY_THRESHOLDS.BILATERAL_MIDPOINT &&
    rightHip.visibility > VISIBILITY_THRESHOLDS.BILATERAL_MIDPOINT;
  const hipMid =
    viewMode === 'SIDE_VIEW'
      ? nearHip
      : bilateralHipsOk
      ? midpoint(leftHip, rightHip)
      : nearHip;

  const activeEarAnchor = viewMode === 'SIDE_VIEW' ? nearEar : nearEar;
  const activeShoulderAnchor = viewMode === 'SIDE_VIEW' ? nearShoulder : shoulderMid;
  const activeHipAnchor = viewMode === 'SIDE_VIEW' ? nearHip : hipMid;

  // Facing direction sign from unmirrored raw coordinates (+1 if nose.x > nearEar.x, -1 if nose.x < nearEar.x)
  const isLeftFacing = nose.x < activeEarAnchor.x;
  const facingSign = nose.x > activeEarAnchor.x ? 1 : -1;

  // AAOS unilateral moving arm (nearShoulder -> nearEar) vs. pure vertical gravity upward (0, -1)
  const neckDx = activeEarAnchor.x - activeShoulderAnchor.x;
  const neckDy = activeEarAnchor.y - activeShoulderAnchor.y;
  const rawNeckGravityAngleDeg = radToDeg(Math.atan2(facingSign * neckDx, -neckDy));

  // Unilateral trunk vector (nearHip -> nearShoulder) for trunk sway guardrail & scale lock
  const trunkAngleDeg = radToDeg(
    Math.atan2(
      activeShoulderAnchor.y - activeHipAnchor.y,
      activeShoulderAnchor.x - activeHipAnchor.x
    )
  );
  const neckAngleDeg = radToDeg(Math.atan2(neckDy, neckDx));
  const relativeAngleDeg = normalizeAngle180(neckAngleDeg - trunkAngleDeg);

  const trunkLengthPx = Math.max(1, euclideanDistance(activeShoulderAnchor, activeHipAnchor));
  const neckLengthPx = Math.max(1, euclideanDistance(activeEarAnchor, activeShoulderAnchor));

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

  const headToHipHeightPx = computeHeadToHipPixelHeight(activeEarAnchor, activeHipAnchor);
  const xNoseToShoulderPx = facingSign * (nose.x - activeShoulderAnchor.x);
  const xEarToShoulderPx = facingSign * (activeEarAnchor.x - activeShoulderAnchor.x);

  // Raw top-left pixel vector from nose (0) to near-side ear (7|8) for flexion_NE
  const nosePx = { x: nose.x, y: nose.y };
  const neVectorPx = {
    x: activeEarAnchor.x - nose.x,
    y: activeEarAnchor.y - nose.y,
  };
  // Bottom-origin pixel coordinates (x = lm.x * videoWidth, y = (1 - lm.y) * videoHeight) for flexion_EP
  const nearEarBottomPx = {
    x: activeEarAnchor.x,
    y: videoHeight - activeEarAnchor.y,
  };

  const framing = evaluateFraming(
    pts,
    videoWidth,
    videoHeight,
    viewMode,
    nearEarIndex,
    nearShoulderIndex,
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
    isLeftFacing,
    facingSign,
    nearEar,
    nearShoulder,
    nearHip,
    earNear: nearEar,
    shoulderMid,
    hipMid,
    rawNeckGravityAngleDeg,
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
    xEarToShoulderPx,
    nosePx,
    neVectorPx,
    nearEarBottomPx,
    leftShoulderY: leftShoulder.y,
    rightShoulderY: rightShoulder.y,
    nearShoulderY: nearShoulder.y,
    nearHipVisibility: nearHip.visibility,
    framing,
  };
}

/**
 * Builds calibrated neutral baseline from 20-30 stable rolling frames using Head-to-Hip
 * pixel-to-cm calibration and AAOS gravity-referenced zero-point angle theta0Deg.
 */
export function buildNeutralBaseline(samples, subjectHeightCm) {
  const recent = samples.slice(-25);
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
    theta0Deg: circularAvg((s) => s.rawNeckGravityAngleDeg),
    trunkAngleNeutral: circularAvg((s) => s.trunkAngleDeg),
    neckAngleNeutral: circularAvg((s) => s.neckAngleDeg),
    relativeAngleNeutral: circularAvg((s) => s.relativeAngleDeg),
    trunkLengthNeutralPx: Math.max(1, avg((s) => s.trunkLengthPx)),
    neckLengthNeutralPx: Math.max(1, avg((s) => s.neckLengthPx)),
    xCmNeutral: avgXNoseToShoulderPx * pxToCm,
    xEarCmNeutral: avg((s) => s.xEarToShoulderPx) * pxToCm,
    correctedHeadAngleNeutral: circularAvg((s) => s.correctedHeadAngleDeg),
    headAngleNeutral: circularAvg((s) => s.headAngleDeg),
    shoulderAngleNeutral: circularAvg((s) => s.shoulderAngleDeg),
    axialScoreNeutral: avg((s) => s.axialScore),
    axialYawNeutral: avg((s) => s.axialYawDeg),
    shoulderWidthNeutralPx: Math.max(1, avg((s) => s.shoulderWidthPx)),
    leftShoulderYNeutralPx: avg((s) => s.leftShoulderY),
    rightShoulderYNeutralPx: avg((s) => s.rightShoulderY),
    nearShoulderYNeutralPx: avg((s) => s.nearShoulderY),
    noseNeutralPx: {
      x: avg((s) => s.nosePx.x),
      y: avg((s) => s.nosePx.y),
    },
    nearEarNeutralPx: {
      x: avg((s) => s.nearEar.x),
      y: avg((s) => s.nearEar.y),
    },
    nearShoulderXNeutralPx: avg((s) => s.nearShoulder.x),
    ne1VectorPx: {
      x: avg((s) => s.neVectorPx.x),
      y: avg((s) => s.neVectorPx.y),
    },
    nearEarBottomNeutralPx: {
      x: avg((s) => s.nearEarBottomPx.x),
      y: avg((s) => s.nearEarBottomPx.y),
    },
    ep1VectorPx: {
      x: 0,
      y: Math.max(1, avg((s) => s.nearEarBottomPx.y)),
    },
  };
}
