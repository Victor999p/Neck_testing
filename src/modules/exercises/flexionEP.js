import { clamp, dot2, normalizeAngle180, radToDeg } from '../../utils/kinematics.js';

function classifyFlexionEP(deg) {
  if (deg >= 60) return 'GREEN';
  if (deg >= 45) return 'YELLOW';
  return 'RED';
}

export const flexionEPModule = {
  id: 'flexion_EP',
  code: '1.5',
  name: 'Flexion (Ear Projection / flexion_EP)',
  shortName: 'Flexion (EP)',
  subtitle: 'Bottom-Origin Ear Projection Angle (90° Side View)',
  viewMode: 'SIDE_VIEW',
  bilateral: false,
  unit: 'deg',
  instruction:
    'Keeping your shoulders completely stationary in 90° profile, slowly flex your head forward and downward and hold steady at your maximum endpoint for 1.2 seconds.',
  setupCues: [
    'Position 1.0m–1.5m from the camera in a 90° side profile (Head-to-Hip in frame)',
    'Keep near-side ear (7/8), shoulder (11/12), and hip (23/24) unobstructed (visibility > 0.60)',
    'Hold neutral upright posture during the 3-second calibration to lock bottom-origin Ear position (x, y)',
  ],
  cutoffs: {
    greenMin: 60,
    yellowMin: 45,
    greenLabel: '≥ 60°',
    yellowLabel: '45° – < 60°',
    redLabel: '< 45°',
  },
  dwellConfig: {
    durationMs: 1200,
    maxVariance: 3.0,
    maxVelocityPerSec: 120,
    minExcursionToLock: 10,
  },
  classifyTier: classifyFlexionEP,
  evaluate(snapshot, baseline) {
    const x0 = baseline.nearEarBottomNeutralPx.x;
    const y0 = baseline.nearEarBottomNeutralPx.y;
    const ep1 = { x: 0, y: Math.max(1e-6, y0) };

    const x1 = snapshot.nearEarBottomPx.x;
    const y1 = snapshot.nearEarBottomPx.y;
    const dx = x1 - x0;
    const ep2 = { x: dx, y: y1 };

    const mag1 = Math.max(1e-6, Math.hypot(ep1.x, ep1.y));
    const mag2 = Math.max(1e-6, Math.hypot(ep2.x, ep2.y));
    const dotProduct = dot2(ep1, ep2);
    const cosTheta = clamp(dotProduct / (mag1 * mag2), -1, 1);
    const unsignedDeg = radToDeg(Math.acos(cosTheta));

    // Directional check: only forward/downward flexion produces positive angles
    const isForwardFlexion = dx * baseline.facingSign >= 0;
    const angleDeg = isForwardFlexion ? unsignedDeg : 0;

    const guardrails = [];

    // 1. Trunk Sway Guard: |trunkAngle - trunkAngle_neutral| > 10°
    const trunkDelta = Math.abs(
      normalizeAngle180(snapshot.trunkAngleDeg - baseline.trunkAngleNeutral)
    );
    if (trunkDelta > 10) {
      guardrails.push({
        id: 'trunk_sway',
        label: 'Trunk Sway',
        message: 'Keep your back straight',
        severity: 'reject',
        measuredValue: Number(trunkDelta.toFixed(1)),
        threshold: 10,
        unit: '°',
        highlightSegment: 'trunk',
      });
    }

    // 2. Shoulder Horizontal Shift Guard: prevent whole-body forward translation from shifting ear x1
    const shoulderShiftRatio =
      Math.abs(snapshot.nearShoulder.x - baseline.nearShoulderXNeutralPx) /
      baseline.trunkLengthNeutralPx;
    if (shoulderShiftRatio > 0.1) {
      guardrails.push({
        id: 'shoulder_horizontal_shift',
        label: 'Shoulder Horizontal Shift',
        message: 'Keep your shoulders stationary — do not lean your body forward',
        severity: 'reject',
        measuredValue: Number((shoulderShiftRatio * 100).toFixed(1)),
        threshold: 10,
        unit: '%',
        highlightSegment: 'shoulders',
      });
    }

    // 3. Lateral Profile Alignment Guard: |x_11 - x_12| * videoWidth <= 0.35 * L_trunk
    const spreadRatio = snapshot.shoulderXSpreadPx / snapshot.trunkLengthPx;
    if (spreadRatio > 0.35) {
      guardrails.push({
        id: 'lateral_alignment',
        label: 'Lateral Alignment',
        message: 'Stay in full side view',
        severity: 'reject',
        measuredValue: Number((spreadRatio * 100).toFixed(0)),
        threshold: 35,
        unit: '%',
        highlightSegment: 'shoulders',
      });
    }

    return {
      primaryMetric: angleDeg,
      displayValue: angleDeg,
      unit: 'deg',
      tier: classifyFlexionEP(angleDeg),
      guardrails,
      isValidFrame: guardrails.length === 0,
      extraTelemetry: {
        neutralXY: `(${x0.toFixed(1)}, ${y0.toFixed(1)})`,
        liveX1Y1: `(${x1.toFixed(1)}, ${y1.toFixed(1)})`,
        EP1: `[0.0, ${ep1.y.toFixed(1)}]`,
        EP2: `[${ep2.x.toFixed(1)}, ${ep2.y.toFixed(1)}]`,
        dotProduct: Number(dotProduct.toFixed(1)),
        angleDeg: Number(angleDeg.toFixed(1)),
        shoulderShiftPct: Number((shoulderShiftRatio * 100).toFixed(1)),
        trunkDeltaDeg: Number(trunkDelta.toFixed(1)),
        shoulderSpreadRatio: Number(spreadRatio.toFixed(3)),
      },
    };
  },
};
