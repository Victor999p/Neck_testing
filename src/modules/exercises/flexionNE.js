import { clamp, cross2, dot2, normalizeAngle180, radToDeg } from '../../utils/kinematics.js';

function classifyFlexionNE(deg) {
  if (deg >= 60) return 'GREEN';
  if (deg >= 45) return 'YELLOW';
  return 'RED';
}

export const flexionNEModule = {
  id: 'flexion_NE',
  code: '1.4',
  name: 'Flexion (Nose-Ear / flexion_NE)',
  shortName: 'Flexion (NE)',
  subtitle: 'Nose-Ear Vector Angle (90° Side View)',
  viewMode: 'SIDE_VIEW',
  bilateral: false,
  unit: 'deg',
  instruction:
    'Keeping your torso upright and shoulders stacked in 90° profile, slowly tuck your chin downward toward your chest and hold steady at your maximum endpoint for 1.2 seconds.',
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
  classifyTier: classifyFlexionNE,
  evaluate(snapshot, baseline) {
    const ne1 = baseline.ne1VectorPx;
    const ne2 = snapshot.neVectorPx;

    const mag1 = Math.max(1e-6, Math.hypot(ne1.x, ne1.y));
    const mag2 = Math.max(1e-6, Math.hypot(ne2.x, ne2.y));
    const dotProduct = dot2(ne1, ne2);
    const cosTheta = clamp(dotProduct / (mag1 * mag2), -1, 1);
    const unsignedDeg = radToDeg(Math.acos(cosTheta));

    // Directional check (image Y-down): facingSign * cross(NE1, NE2) >= 0 for downward flexion
    const isDownwardFlexion = baseline.facingSign * cross2(ne1, ne2) >= 0;
    const angleDeg = isDownwardFlexion ? unsignedDeg : 0;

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

    // 2. Lateral Profile Alignment Guard: |x_11 - x_12| * videoWidth <= 0.35 * L_trunk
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
      tier: classifyFlexionNE(angleDeg),
      guardrails,
      isValidFrame: guardrails.length === 0,
      extraTelemetry: {
        NE1: `[${ne1.x.toFixed(1)}, ${ne1.y.toFixed(1)}]`,
        NE2: `[${ne2.x.toFixed(1)}, ${ne2.y.toFixed(1)}]`,
        dotProduct: Number(dotProduct.toFixed(1)),
        angleDeg: Number(angleDeg.toFixed(1)),
        trunkDeltaDeg: Number(trunkDelta.toFixed(1)),
        shoulderSpreadRatio: Number(spreadRatio.toFixed(3)),
      },
    };
  },
};
