import { clamp, cross2, dot2, normalizeAngle180, radToDeg } from '../../utils/kinematics.js';

function classifyExtensionNE(deg) {
  if (deg >= 60) return 'GREEN';
  if (deg >= 45) return 'YELLOW';
  return 'RED';
}

export const extensionNEModule = {
  id: 'extension_NE',
  code: '1.6',
  name: 'Extension (Nose-Ear / extension_NE)',
  shortName: 'Extension (NE)',
  subtitle: 'Nose-Ear Vector Extension (90° Side View)',
  viewMode: 'SIDE_VIEW',
  bilateral: false,
  unit: 'deg',
  instruction:
    'Keeping your upper back vertical and shoulders relaxed downward, smoothly tilt your head upward and hold steady at your maximum endpoint for 1.2 seconds.',
  setupCues: [
    'Position 1.0m–1.5m from the camera in a 90° side profile (Head-to-Hip in frame)',
    'Keep nose (0), near-side ear (7/8), and near-side hip (23/24) unobstructed (visibility > 0.60)',
    'Look straight ahead during the 3-second calibration to lock the neutral Nose-Ear vector (NE₁)',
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
  classifyTier: classifyExtensionNE,
  evaluate(snapshot, baseline) {
    const ne1 = baseline.ne1VectorPx;
    const ne2 = snapshot.neVectorPx;

    const mag1 = Math.max(1e-6, Math.hypot(ne1.x, ne1.y));
    const mag2 = Math.max(1e-6, Math.hypot(ne2.x, ne2.y));
    const dotProduct = dot2(ne1, ne2);
    const cosTheta = clamp(dotProduct / (mag1 * mag2), -1, 1);
    const rawAngleDeg = radToDeg(Math.acos(cosTheta));

    // Extension-only directional sign check in screen Y-down coordinates (+x right, +y down):
    // Right-facing (facingSign = +1): NE1 = (-L, 0), upward tilt gives NE2 = (-L cosθ, +L sinθ) -> crossZ < 0.
    // Left-facing (facingSign = -1): NE1 = (+L, 0), upward tilt gives NE2 = (+L cosθ, +L sinθ) -> crossZ > 0.
    const crossZ = cross2(ne1, ne2);
    const isExtension = crossZ * baseline.facingSign < 0;
    const extensionDeg = isExtension ? rawAngleDeg : 0;

    const guardrails = [];

    // 1. Backward Trunk Lean Guard: |trunkAngle - trunkAngle_neutral| > 10°
    const trunkDelta = Math.abs(
      normalizeAngle180(snapshot.trunkAngleDeg - baseline.trunkAngleNeutral)
    );
    if (trunkDelta > 10) {
      guardrails.push({
        id: 'backward_trunk_lean',
        label: 'Backward Trunk Lean',
        message: 'Keep your upper back straight — do not lean backward',
        severity: 'reject',
        measuredValue: Number(trunkDelta.toFixed(1)),
        threshold: 10,
        unit: '°',
        highlightSegment: 'trunk',
      });
    }

    // 2. Shoulder Shrug Guard: L_trunk shifts > 8% from neutral
    const trunkShiftRatio =
      Math.abs(snapshot.trunkLengthPx - baseline.trunkLengthNeutralPx) /
      baseline.trunkLengthNeutralPx;
    if (trunkShiftRatio > 0.08) {
      guardrails.push({
        id: 'shoulder_shrug',
        label: 'Shoulder Shrug',
        message: 'Relax your shoulders downward',
        severity: 'reject',
        measuredValue: Number((trunkShiftRatio * 100).toFixed(1)),
        threshold: 8,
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
        message: 'Stay in full 90° side view',
        severity: 'reject',
        measuredValue: Number((spreadRatio * 100).toFixed(0)),
        threshold: 35,
        unit: '%',
        highlightSegment: 'shoulders',
      });
    }

    return {
      primaryMetric: extensionDeg,
      displayValue: extensionDeg,
      unit: 'deg',
      tier: classifyExtensionNE(extensionDeg),
      guardrails,
      isValidFrame: guardrails.length === 0,
      extraTelemetry: {
        NE1: `[${ne1.x.toFixed(1)}, ${ne1.y.toFixed(1)}]`,
        NE2: `[${ne2.x.toFixed(1)}, ${ne2.y.toFixed(1)}]`,
        crossZ: Number(crossZ.toFixed(1)),
        facingSign: baseline.facingSign,
        extensionDeg: Number(extensionDeg.toFixed(1)),
        trunkDeltaDeg: Number(trunkDelta.toFixed(1)),
        trunkShiftPct: Number((trunkShiftRatio * 100).toFixed(1)),
        shoulderSpreadRatio: Number(spreadRatio.toFixed(3)),
      },
    };
  },
};
