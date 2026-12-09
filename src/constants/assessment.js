export const PoseLandmarkIndex = Object.freeze({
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
});

export const SOP_STAGES = Object.freeze({
  IDLE_ALIGNMENT: 'IDLE_ALIGNMENT',
  CALIBRATING_NEUTRAL: 'CALIBRATING_NEUTRAL',
  ACTIVE_EXECUTION: 'ACTIVE_EXECUTION',
  ENDPOINT_LOCKED: 'ENDPOINT_LOCKED',
});

export const VIEW_MODES = Object.freeze({
  SIDE_VIEW: 'SIDE_VIEW',
  FRONT_VIEW: 'FRONT_VIEW',
});

export const TIERS = Object.freeze({
  GREEN: 'GREEN',
  YELLOW: 'YELLOW',
  RED: 'RED',
});

export const DEFAULT_IDLE_TIMEOUT_MS = 180000; // 3 minutes

export const IDLE_TIMEOUT_OPTIONS = Object.freeze([
  { label: '15s (Demo)', ms: 15000 },
  { label: '1 min', ms: 60000 },
  { label: '3 min (Default)', ms: 180000 },
  { label: '5 min', ms: 300000 },
  { label: '10 min', ms: 600000 },
]);

