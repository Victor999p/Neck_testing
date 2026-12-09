export interface NormalizedLandmark {
  x: number;
  y: number;
  z: number;
  visibility?: number;
}

export interface PixelPoint {
  x: number;
  y: number;
  visibility: number;
}

export const PoseLandmarkIndex = {
  NOSE: 0,
  LEFT_EYE_INNER: 1,
  LEFT_EYE: 2,
  LEFT_EYE_OUTER: 3,
  RIGHT_EYE_INNER: 4,
  RIGHT_EYE: 5,
  RIGHT_EYE_OUTER: 6,
  LEFT_EAR: 7,
  RIGHT_EAR: 8,
  MOUTH_LEFT: 9,
  MOUTH_RIGHT: 10,
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
  LEFT_ELBOW: 13,
  RIGHT_ELBOW: 14,
  LEFT_WRIST: 15,
  RIGHT_WRIST: 16,
  LEFT_HIP: 23,
  RIGHT_HIP: 24,
  LEFT_KNEE: 25,
  RIGHT_KNEE: 26,
  LEFT_ANKLE: 27,
  RIGHT_ANKLE: 28,
  LEFT_HEEL: 29,
  RIGHT_HEEL: 30,
  LEFT_FOOT_INDEX: 31,
  RIGHT_FOOT_INDEX: 32,
} as const;

export type CameraViewMode = 'SIDE_VIEW' | 'FRONT_VIEW';

export type ExerciseId =
  | 'flexion'
  | 'extension'
  | 'protraction'
  | 'retraction'
  | 'sideFlexion'
  | 'axialRotation';

export type AssessmentTier = 'GREEN' | 'YELLOW' | 'RED';

export type SOPStage =
  | 'IDLE_ALIGNMENT'
  | 'CALIBRATING_NEUTRAL'
  | 'ACTIVE_EXECUTION'
  | 'ENDPOINT_LOCKED';

export type BilateralSide = 'LEFT' | 'RIGHT';

export type MetricUnit = 'deg' | 'cm';

export type HighlightSegment =
  | 'trunk'
  | 'neck'
  | 'shoulders'
  | 'head'
  | 'scale';

export interface GuardrailViolation {
  id: string;
  label: string;
  message: string;
  severity: 'warning' | 'reject';
  measuredValue?: number;
  threshold?: number;
  unit?: string;
  highlightSegment?: HighlightSegment;
}

export interface FramingStatus {
  headToHipVisible: boolean;
  nearEarValid: boolean;
  nearHipValid: boolean;
  bilateralMidpointsValid: boolean;
  usedShoulderFallback: boolean;
  usedHipFallback: boolean;
  orientationValid: boolean;
  issues: string[];
  ready: boolean;
}

export interface KinematicsSnapshot {
  timestampMs: number;
  videoWidth: number;
  videoHeight: number;
  landmarksPx: PixelPoint[];
  nearEarIndex: 7 | 8;
  nearShoulderIndex: 11 | 12;
  nearHipIndex: 23 | 24;
  facingSign: 1 | -1;
  shoulderMid: PixelPoint;
  hipMid: PixelPoint;
  earNear: PixelPoint;
  trunkAngleDeg: number;
  neckAngleDeg: number;
  relativeAngleDeg: number;
  trunkLengthPx: number;
  neckLengthPx: number;
  shoulderXSpreadPx: number;
  shoulderWidthPx: number;
  shoulderAngleDeg: number;
  headAngleDeg: number;
  usedEyeFallbackForHead: boolean;
  correctedHeadAngleDeg: number;
  frontPolarity: 1 | -1;
  lateralTrunkTiltDeg: number;
  noseLeftEarDistPx: number;
  noseRightEarDistPx: number;
  farEarOcclusionClamped: boolean;
  axialScore: number;
  axialYawDeg: number;
  headToHipHeightPx: number;
  xNoseToShoulderPx: number;
  leftShoulderY: number;
  rightShoulderY: number;
  nearShoulderY: number;
  nearHipVisibility: number;
  framing: FramingStatus;
}

export interface NeutralBaseline {
  capturedAt: number;
  sampleCount: number;
  subjectHeightCm: number;
  upperBodyCm: number;
  headToHipPixelHeightAtNeutral: number;
  pxToCm: number;
  facingSign: 1 | -1;
  trunkAngleNeutral: number;
  neckAngleNeutral: number;
  relativeAngleNeutral: number;
  trunkLengthNeutralPx: number;
  neckLengthNeutralPx: number;
  xCmNeutral: number;
  correctedHeadAngleNeutral: number;
  headAngleNeutral: number;
  shoulderAngleNeutral: number;
  axialScoreNeutral: number;
  axialYawNeutral: number;
  shoulderWidthNeutralPx: number;
  leftShoulderYNeutralPx: number;
  rightShoulderYNeutralPx: number;
  nearShoulderYNeutralPx: number;
}

export interface PrescribedExerciseItem {
  name: string;
  dosage: string;
  focus: string;
  cues: string[];
  caution?: string;
}

export interface ExercisePrescription {
  title: string;
  clinicalRationale: string;
  targetStructures: string[];
  citations: string[];
  exercises: PrescribedExerciseItem[];
}

export interface FrameEvaluation {
  primaryMetric: number;
  displayValue: number;
  unit: MetricUnit;
  tier: AssessmentTier;
  guardrails: GuardrailViolation[];
  isValidFrame: boolean;
  detectedDirection?: BilateralSide | 'NEUTRAL';
  extraTelemetry: Record<string, number | string | boolean>;
}

export interface DwellGateConfig {
  durationMs: number;
  maxVariance: number;
  maxVelocityPerSec?: number;
  minExcursionToLock: number;
}

export interface ExerciseCutoffs {
  greenMin: number;
  yellowMin: number;
  greenLabel: string;
  yellowLabel: string;
  redLabel: string;
}

export interface ExerciseModuleConfig {
  id: ExerciseId;
  code: string;
  name: string;
  shortName: string;
  subtitle: string;
  viewMode: CameraViewMode;
  bilateral: boolean;
  unit: MetricUnit;
  instruction: string;
  setupCues: string[];
  cutoffs: ExerciseCutoffs;
  dwellConfig: DwellGateConfig;
  classifyTier: (value: number) => AssessmentTier;
  evaluate: (
    snapshot: KinematicsSnapshot,
    baseline: NeutralBaseline,
    targetSide?: BilateralSide
  ) => FrameEvaluation;
  redPrescription: ExercisePrescription;
}

export interface SideMeasurement {
  value: number;
  tier: AssessmentTier;
  lockedAt: number;
}

export interface ModuleAssessmentResult {
  exerciseId: ExerciseId;
  completedAt: number;
  unit: MetricUnit;
  overallTier: AssessmentTier;
  singleValue?: number;
  bilateralValues?: {
    LEFT?: SideMeasurement;
    RIGHT?: SideMeasurement;
  };
  peakValue: number;
  baseline: NeutralBaseline;
}

export interface TelemetryDebugState {
  fps: number;
  inferenceMs: number;
  stage: SOPStage;
  viewMode: CameraViewMode;
  facingSign: 1 | -1;
  upperBodyCm: number;
  headToHipPx: number;
  pxToCm: number;
  videoWidth: number;
  videoHeight: number;
  trunkAngleDeg: number;
  neckAngleDeg: number;
  relativeAngleDeg: number;
  trunkLengthPx: number;
  neckLengthPx: number;
  shoulderXSpreadRatio: number;
  primaryMetric: number;
  metricUnit: MetricUnit;
  angularVelocityPerSec: number;
  dwellProgress: number;
  dwellVariance: number;
  nearEarVisibility: number;
  nearHipVisibility: number;
  farEarOcclusionClamped: boolean;
  usedShoulderFallback: boolean;
  usedHipFallback: boolean;
  usedEyeFallbackForHead: boolean;
  activeGuardrails: GuardrailViolation[];
  extra: Record<string, number | string | boolean>;
}
