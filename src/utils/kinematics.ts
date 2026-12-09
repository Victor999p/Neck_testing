import {
  CameraViewMode,
  FramingStatus,
  KinematicsSnapshot,
  NeutralBaseline,
  NormalizedLandmark,
  PixelPoint,
  PoseLandmarkIndex as LM,
} from '../types/assessment';

export const VISIBILITY_THRESHOLDS = {
  PRIMARY_SIDE_LANDMARK: 0.6, // Near-side ear (7/8) & near-side hip (23/24)
  BILATERAL_MIDPOINT: 0.5, // Bilateral shoulders (11/12) & hips (23/24)
  FAR_EAR_OCCLUSION: 0.4, // Smooth occlusion clamp threshold for axial rotation
  EYE_FALLBACK: 0.5, // Eyes (2/5) fallback for front-view side flexion
} as const;

export const UPPER_BODY_HEIGHT_RATIO = 0.48;
export const SMOOTHING_WINDOW_FRAMES = 12;

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function normalizeAngle180(angleDeg: number): number {
  let a = (((angleDeg + 180) % 360) + 360) % 360 - 180;
  if (a === -180) a = 180;
  return a;
}

export function radToDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

export function euclideanDistance(a: PixelPoint, b: PixelPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function midpoint(a: PixelPoint, b: PixelPoint): PixelPoint {
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
    visibility: Math.min(a.visibility, b.visibility),
  };
}

/**
 * Aspect-ratio denormalization: scales MediaPipe normalized [0, 1] landmarks
 * by true videoWidth & videoHeight prior to any angular or Euclidean calculation.
 */
export function denormalizeLandmarks(
  landmarks: NormalizedLandmark[],
  videoWidth: number,
  videoHeight: number
): PixelPoint[] {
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
  private readonly capacity: number;
  private values: number[] = [];

  constructor(capacity = SMOOTHING_WINDOW_FRAMES) {
    this.capacity = capacity;
  }

  push(value: number): number {
    this.values.push(value);
    if (this.values.length > this.capacity) {
      this.values.shift();
    }
    return this.mean();
  }

  mean(): number {
    if (this.values.length === 0) return 0;
    let sum = 0;
    for (let i = 0; i < this.values.length; i++) {
      sum += this.values[i];
    }
    return sum / this.values.length;
  }

  min(): number {
    if (this.values.length === 0) return 0;
    return Math.min(...this.values);
  }

  max(): number {
    if (this.values.length === 0) return 0;
    return Math.max(...this.values);
  }

  range(): number {
    if (this.values.length < 2) return 0;
    return this.max() - this.min();
  }

  stdDev(): number {
    if (this.values.length < 2) return 0;
    const avg = this.mean();
    let sq = 0;
    for (let i = 0; i < this.values.length; i++) {
      const diff = this.values[i] - avg;
      sq += diff * diff;
    }
    return Math.sqrt(sq / this.values.length);
  }

  size(): number {
    return this.values.length;
  }

  reset(): void {
    this.values = [];
  }
}

/**
 * Circular rolling mean buffer for angular values in degrees [-180, 180].
 */
export class CircularAngleBuffer {
  private readonly capacity: number;
  private sinValues: number[] = [];
  private cosValues: number[] = [];

  constructor(capacity = SMOOTHING_WINDOW_FRAMES) {
    this.capacity = capacity;
  }

  push(angleDeg: number): number {
    const rad = (angleDeg * Math.PI) / 180;
    this.sinValues.push(Math.sin(rad));
    this.cosValues.push(Math.cos(rad));
    if (this.sinValues.length > this.capacity) {
      this.sinValues.shift();
      this.cosValues.shift();
    }
    return this.mean();
  }

  mean(): number {
    if (this.sinValues.length === 0) return 0;
    let s = 0;
    let c = 0;
    for (let i = 0; i < this.sinValues.length; i++) {
      s += this.sinValues[i];
      c += this.cosValues[i];
    }
    return radToDeg(Math.atan2(s / this.sinValues.length, c / this.cosValues.length));
  }

  reset(): void {
    this.sinValues = [];
    this.cosValues = [];
  }
}

/**
 * Multi-frame landmark smoother (rolling average across last N frames).
 */
export class LandmarkRollingSmoother {
  private readonly windowSize: number;
  private history: PixelPoint[][] = [];

  constructor(windowSize = SMOOTHING_WINDOW_FRAMES) {
    this.windowSize = windowSize;
  }

  smooth(points: PixelPoint[]): PixelPoint[] {
    if (points.length === 0) return [];
    this.history.push(points);
    if (this.history.length > this.windowSize) {
      this.history.shift();
    }

    const count = this.history.length;
    const len = points.length;
    const smoothed: PixelPoint[] = new Array(len);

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

  reset(): void {
    this.history = [];
  }
}

/**
 * Computes Head-to-Hip vertical pixel height from ear/eye level down to HipMid.
 * Paired with upperBodyCm = subjectHeightCm * 0.48 to compute pxToCm for
 * seated or standing assessments at 1.0m - 1.5m distance.
 */
export function computeHeadToHipPixelHeight(
  points: PixelPoint[],
  hipMid: PixelPoint,
  nearEarIndex: 7 | 8
): number {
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
 * and view-mode orientation alignment. Ankles are NOT required.
 */
export function evaluateFraming(
  points: PixelPoint[],
  videoWidth: number,
  videoHeight: number,
  viewMode: CameraViewMode,
  nearEarIndex: 7 | 8,
  nearHipIndex: 23 | 24,
  trunkLengthPx: number,
  headToHipHeightPx: number,
  shoulderXSpreadPx: number
): FramingStatus {
  const issues: string[] = [];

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

  const inBounds = (pt: PixelPoint) =>
    pt.x >= videoWidth * 0.02 &&
    pt.x <= videoWidth * 0.98 &&
    pt.y >= videoHeight * 0.02 &&
    pt.y <= videoHeight * 0.98;

  const headInFrame = nose.visibility > 0.5 && inBounds(nose) && inBounds(nearEar);
  const hipsInFrame =
    (leftHip.visibility > VISIBILITY_THRESHOLDS.BILATERAL_MIDPOINT && inBounds(leftHip)) ||
    (rightHip.visibility > VISIBILITY_THRESHOLDS.BILATERAL_MIDPOINT && inBounds(rightHip));

  // Head-to-hip span should occupy a reasonable vertical portion of frame (seated/standing 1.0m - 1.5m)
  const headToHipVisible =
    headInFrame &&
    hipsInFrame &&
    headToHipHeightPx > videoHeight * 0.25 &&
    trunkLengthPx > videoHeight * 0.16;

  if (!headToHipVisible) {
    issues.push(
      'Position yourself 1.0m–1.5m away so your Head-to-Hip region (ears down to hips) is clearly framed'
    );
  }

  // Two-tier visibility gate:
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
        ? 'Ensure your near-side hip is clearly visible in frame (visibility > 0.60)'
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
    issues.push('Keep shoulders and hips clearly visible for trunk alignment');
  }

  // View orientation check (90° side profile vs 0° frontal view)
  let orientationValid = true;
  if (viewMode === 'SIDE_VIEW') {
    if (trunkLengthPx > 1 && shoulderXSpreadPx > 0.35 * trunkLengthPx) {
      orientationValid = false;
      issues.push('Turn into a full 90° side profile (shoulders stacked)');
    }
  } else {
    if (trunkLengthPx > 1 && shoulderXSpreadPx < 0.32 * trunkLengthPx) {
      orientationValid = false;
      issues.push('Turn to face the camera squarely (0° front view)');
    }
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
 * Computes complete Head-to-Hip biomechanical snapshot from a single frame of landmarks.
 */
export function computeKinematicsSnapshot(
  rawLandmarks: NormalizedLandmark[],
  videoWidth: number,
  videoHeight: number,
  viewMode: CameraViewMode,
  timestampMs: number,
  smoother?: LandmarkRollingSmoother
): KinematicsSnapshot | null {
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
  const nearEarIndex: 7 | 8 = leftEar.visibility >= rightEar.visibility ? 7 : 8;
  const nearShoulderIndex: 11 | 12 = nearEarIndex === 7 ? 11 : 12;
  const nearHipIndex: 23 | 24 = nearEarIndex === 7 ? 23 : 24;

  const earNear = pts[nearEarIndex];
  const shoulderNear = pts[nearShoulderIndex];
  const hipNear = pts[nearHipIndex];

  // Two-tier bilateral midpoints with automatic fallback to single near-side landmark when far-side visibility <= 0.50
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

  // Facing direction sign (+1 facing right if x_nose > x_ear_near, -1 facing left)
  const facingSign: 1 | -1 = nose.x >= earNear.x ? 1 : -1;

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

  // Shoulder horizontal spread (for lateral alignment guard & front-view check)
  const shoulderXSpreadPx = Math.abs(leftShoulder.x - rightShoulder.x);
  const shoulderWidthPx = euclideanDistance(leftShoulder, rightShoulder);

  // Front-view angles (ears 7 & 8, with automatic fallback to eyes 2 & 5 if ear visibility < 0.60)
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
  const correctedHeadAngleDeg = normalizeAngle180(headAngleDeg - shoulderAngleDeg);
  const frontPolarity: 1 | -1 = headRightPt.x < headLeftPt.x ? 1 : -1;

  // Lateral trunk lean relative to true vertical (-90 deg in image coordinates)
  const lateralTrunkTiltDeg = Math.abs(normalizeAngle180(trunkAngleDeg - -90));

  // Front-view axial rotation: 2D pixel distances d_L, d_R with smooth far-ear occlusion clamp when visibility < 0.40
  const rawDistLeft = euclideanDistance(nose, leftEar);
  const rawDistRight = euclideanDistance(nose, rightEar);
  let noseLeftEarDistPx = rawDistLeft;
  let noseRightEarDistPx = rawDistRight;
  let farEarOcclusionClamped = false;

  if (
    leftEar.visibility < VISIBILITY_THRESHOLDS.FAR_EAR_OCCLUSION &&
    rightEar.visibility >= VISIBILITY_THRESHOLDS.FAR_EAR_OCCLUSION
  ) {
    // Deep Left turn: anatomical left ear rotates behind head; smoothly attenuate occluded distance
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
    // Deep Right turn: anatomical right ear rotates behind head; smoothly attenuate occluded distance
    const occlusionWeight = clamp(
      rightEar.visibility / VISIBILITY_THRESHOLDS.FAR_EAR_OCCLUSION,
      0,
      1
    );
    noseRightEarDistPx = rawDistRight * occlusionWeight;
    farEarOcclusionClamped = true;
  }

  // Normalized score = (d_R - d_L) / (d_R + d_L); positive = Left turn, negative = Right turn
  const distSum = Math.max(1e-6, noseRightEarDistPx + noseLeftEarDistPx);
  const axialScore = clamp((noseRightEarDistPx - noseLeftEarDistPx) / distSum, -1, 1);
  const axialYawDeg = axialScore * 90;

  // Head-to-Hip vertical pixel height & protraction/retraction horizontal offset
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
 * Builds a calibrated NeutralBaseline from 10-15 rolling neutral frames using
 * Head-to-Hip scale calibration: upperBodyCm = subjectHeightCm * 0.48,
 * pxToCm = upperBodyCm / headToHipPixelHeightAtNeutral.
 */
export function buildNeutralBaseline(
  samples: KinematicsSnapshot[],
  subjectHeightCm: number
): NeutralBaseline {
  const recent = samples.slice(-15);
  const n = Math.max(1, recent.length);

  const avg = (fn: (s: KinematicsSnapshot) => number) =>
    recent.reduce((acc, s) => acc + fn(s), 0) / n;

  const circularAvg = (fn: (s: KinematicsSnapshot) => number) => {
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

  // Majority vote for facing sign during calibration
  const facingSum = recent.reduce((acc, s) => acc + s.facingSign, 0);
  const facingSign: 1 | -1 = facingSum >= 0 ? 1 : -1;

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
