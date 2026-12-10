import { describe, expect, it } from 'vitest';
import {
  buildNeutralBaseline,
  computeKinematicsSnapshot,
  LandmarkOneEuroFilter,
  LandmarkRollingSmoother,
  signedAngleBetweenDeg,
  SMOOTHING_WINDOW_FRAMES,
  UPPER_BODY_HEIGHT_RATIO,
} from '../../../utils/kinematics.js';
import {
  DEFAULT_SIMULATION_CONTROLS,
  generateSimulatedLandmarks,
} from '../../../utils/poseSimulator.js';
import {
  axialRotationModule,
  EXERCISE_MODULES,
  extensionModule,
  extensionNEModule,
  flexionEPModule,
  flexionModule,
  flexionNEModule,
  protractionRetractionModule,
  sideFlexionModule,
} from '../index.js';
import {
  DEFAULT_IDLE_TIMEOUT_MS,
  IDLE_TIMEOUT_OPTIONS,
  PoseLandmarkIndex as LM,
} from '../../../constants/assessment.js';

function runSimulatedEval(mod, override, targetSide, facingSign = 1) {
  const neutralCtrl = {
    ...DEFAULT_SIMULATION_CONTROLS,
    enabled: true,
    facingSign,
  };
  const neutralLm = generateSimulatedLandmarks(mod.id, mod.viewMode, neutralCtrl, 170, 1280, 720);
  const neutralSnap = computeKinematicsSnapshot(neutralLm, 1280, 720, mod.viewMode, 1000);
  const baseline = buildNeutralBaseline([neutralSnap, neutralSnap, neutralSnap], 170);

  const testCtrl = {
    ...neutralCtrl,
    ...override,
  };
  const testLm = generateSimulatedLandmarks(mod.id, mod.viewMode, testCtrl, 170, 1280, 720);
  const testSnap = computeKinematicsSnapshot(testLm, 1280, 720, mod.viewMode, 2000);

  return {
    baseline,
    snapshot: testSnap,
    neutralSnapshot: neutralSnap,
    evaluation: mod.evaluate(testSnap, baseline, targetSide),
  };
}

describe('dresio-pose-js — Head-to-Hip Kinematics, Guardrails & ROM Scoring', () => {
  it('Head-to-Hip framing (1.0m-1.5m): passes without ankles and computes upperBodyCm = 0.48 * height', () => {
    const res = runSimulatedEval(flexionModule, { excursion: 0 });
    expect(res.neutralSnapshot.framing.headToHipVisible).toBe(true);
    expect(res.neutralSnapshot.framing.nearEarValid).toBe(true);
    expect(res.neutralSnapshot.framing.nearHipValid).toBe(true);
    expect(res.neutralSnapshot.framing.ready).toBe(true);
    expect(res.neutralSnapshot.landmarksPx[LM.LEFT_ANKLE].visibility).toBeLessThan(0.1);
    expect(res.neutralSnapshot.landmarksPx[LM.RIGHT_ANKLE].visibility).toBeLessThan(0.1);

    expect(res.baseline.upperBodyCm).toBeCloseTo(170 * UPPER_BODY_HEIGHT_RATIO, 2);
    expect(res.baseline.pxToCm).toBeCloseTo(
      res.baseline.upperBodyCm / res.baseline.headToHipPixelHeightAtNeutral,
      5
    );
  });

  it('Two-Tier Visibility Gate: fails side-view alignment when near-side hip visibility <= 0.60', () => {
    const lm = generateSimulatedLandmarks(
      'flexion',
      'SIDE_VIEW',
      { ...DEFAULT_SIMULATION_CONTROLS, enabled: true, facingSign: 1 },
      170,
      1280,
      720
    );
    lm[LM.RIGHT_HIP].visibility = 0.55;
    const snap = computeKinematicsSnapshot(lm, 1280, 720, 'SIDE_VIEW', 1000);
    expect(snap.framing.nearHipValid).toBe(false);
    expect(snap.framing.ready).toBe(false);
  });

  it('Flexion (1.1): facingSign invariance (+1 & -1), cut-offs, and anti-cheating guardrails', () => {
    const right62 = runSimulatedEval(flexionModule, { excursion: 62 }, undefined, 1);
    const left62 = runSimulatedEval(flexionModule, { excursion: 62 }, undefined, -1);
    expect(right62.evaluation.displayValue).toBeCloseTo(62, 0);
    expect(left62.evaluation.displayValue).toBeCloseTo(62, 0);
    expect(right62.evaluation.tier).toBe('GREEN');
    expect(left62.evaluation.tier).toBe('GREEN');
    expect(right62.evaluation.isValidFrame).toBe(true);

    expect(runSimulatedEval(flexionModule, { excursion: 50 }).evaluation.tier).toBe('YELLOW');
    expect(runSimulatedEval(flexionModule, { excursion: 35 }).evaluation.tier).toBe('RED');

    expect(
      runSimulatedEval(flexionModule, { excursion: 50, trunkLeanDeg: 14 }).evaluation.guardrails.some(
        (g) => g.id === 'trunk_sway'
      )
    ).toBe(true);
    expect(
      runSimulatedEval(flexionModule, { excursion: 50, secondaryCheatDeg: 22 }).evaluation.guardrails.some(
        (g) => g.id === 'forward_head_protraction'
      )
    ).toBe(true);
    expect(
      runSimulatedEval(flexionModule, { excursion: 50, shoulderShrugPct: 12 }).evaluation.guardrails.some(
        (g) => g.id === 'shoulder_shrug'
      )
    ).toBe(true);
  });

  it('Extension (1.2): cut-offs and Backward Trunk Lean guardrail', () => {
    const green65 = runSimulatedEval(extensionModule, { excursion: 65 });
    expect(green65.evaluation.displayValue).toBeCloseTo(65, 0);
    expect(green65.evaluation.tier).toBe('GREEN');
    expect(green65.evaluation.isValidFrame).toBe(true);

    const leanCheat = runSimulatedEval(extensionModule, { excursion: 65, trunkLeanDeg: -15 });
    expect(leanCheat.evaluation.isValidFrame).toBe(false);
    expect(leanCheat.evaluation.guardrails.some((g) => g.id === 'backward_trunk_lean')).toBe(true);
  });

  it('Protraction & Retraction (1.3): unified two-phase cm calibration, cut-offs, and shared guardrails', () => {
    const pro8 = runSimulatedEval(protractionRetractionModule, { excursion: 8.0 }, 'PROTRACTION');
    expect(pro8.evaluation.displayValue).toBeCloseTo(8.0, 0);
    expect(pro8.evaluation.tier).toBe('GREEN');
    expect(pro8.evaluation.isValidFrame).toBe(true);

    expect(
      runSimulatedEval(protractionRetractionModule, { excursion: 6.5 }, 'PROTRACTION').evaluation.tier
    ).toBe('YELLOW');
    expect(
      runSimulatedEval(protractionRetractionModule, { excursion: 4.0 }, 'PROTRACTION').evaluation.tier
    ).toBe('RED');

    // Retraction phase uses negative excursion from same shared X_neutral
    const ret5 = runSimulatedEval(protractionRetractionModule, { excursion: -5.0 }, 'RETRACTION');
    expect(ret5.evaluation.displayValue).toBeCloseTo(5.0, 0);
    expect(ret5.evaluation.tier).toBe('GREEN');
    expect(ret5.evaluation.isValidFrame).toBe(true);
    // Protraction side reads 0 during retraction and vice versa
    expect(
      runSimulatedEval(protractionRetractionModule, { excursion: -5.0 }, 'PROTRACTION').evaluation
        .displayValue
    ).toBe(0);
    expect(
      runSimulatedEval(protractionRetractionModule, { excursion: 8.0 }, 'RETRACTION').evaluation
        .displayValue
    ).toBe(0);

    expect(
      runSimulatedEval(protractionRetractionModule, { excursion: -3.5 }, 'RETRACTION').evaluation
        .tier
    ).toBe('YELLOW');
    expect(
      runSimulatedEval(protractionRetractionModule, { excursion: -2.0 }, 'RETRACTION').evaluation
        .tier
    ).toBe('RED');

    // Shared guardrails across both phases
    expect(
      runSimulatedEval(
        protractionRetractionModule,
        { excursion: 7.5, secondaryCheatDeg: 18 },
        'PROTRACTION'
      ).evaluation.guardrails.some((g) => g.id === 'nodding_substitution')
    ).toBe(true);
    expect(
      runSimulatedEval(
        protractionRetractionModule,
        { excursion: -4.5, secondaryCheatDeg: 19 },
        'RETRACTION'
      ).evaluation.guardrails.some((g) => g.id === 'nodding_substitution')
    ).toBe(true);
    expect(
      runSimulatedEval(
        protractionRetractionModule,
        { excursion: 7.5, scaleDriftPct: 16 },
        'PROTRACTION'
      ).evaluation.guardrails.some((g) => g.id === 'camera_scale_lock')
    ).toBe(true);
    expect(
      runSimulatedEval(
        protractionRetractionModule,
        { excursion: -4.0, trunkLeanDeg: 14 },
        'RETRACTION'
      ).evaluation.guardrails.some((g) => g.id === 'trunk_sway')
    ).toBe(true);
  });

  it('signedAngleBetweenDeg: wrap-free signed angle across ±75° and near-antiparallel vectors', () => {
    const vRef = { x: -1, y: 0 };
    const rot75 = { x: -Math.cos((75 * Math.PI) / 180), y: -Math.sin((75 * Math.PI) / 180) };
    const rotNeg75 = { x: -Math.cos((-75 * Math.PI) / 180), y: -Math.sin((-75 * Math.PI) / 180) };
    expect(signedAngleBetweenDeg(vRef, rot75)).toBeCloseTo(75, 4);
    expect(signedAngleBetweenDeg(vRef, rotNeg75)).toBeCloseTo(-75, 4);

    // Near-antiparallel stays cleanly within [-180, 180]
    const almostAnti = { x: 1, y: 0.01 };
    const ang = signedAngleBetweenDeg(vRef, almostAnti);
    expect(ang).toBeGreaterThanOrEqual(-180);
    expect(ang).toBeLessThanOrEqual(180);
  });

  it('Side Flexion (2.1): rigid head ±45°/±75° single-frame, smoothed, sweep, & guardrails', () => {
    for (const [ex, side, expectedTier] of [
      [45, 'LEFT', 'GREEN'],
      [75, 'LEFT', 'GREEN'],
      [-45, 'RIGHT', 'GREEN'],
      [-75, 'RIGHT', 'GREEN'],
    ]) {
      const opposite = side === 'LEFT' ? 'RIGHT' : 'LEFT';
      const res = runSimulatedEval(sideFlexionModule, { excursion: ex }, side);
      expect(res.evaluation.displayValue).toBeCloseTo(Math.abs(ex), 1);
      expect(res.evaluation.tier).toBe(expectedTier);
      expect(res.evaluation.isValidFrame).toBe(true);

      const oppRes = runSimulatedEval(sideFlexionModule, { excursion: ex }, opposite);
      expect(oppRes.evaluation.displayValue).toBe(0);

      // 20 identical frames through LandmarkRollingSmoother
      const smoother = new LandmarkRollingSmoother(12);
      const neutralCtrl = { ...DEFAULT_SIMULATION_CONTROLS, enabled: true };
      let nSnap = null;
      for (let i = 0; i < 15; i++) {
        nSnap = computeKinematicsSnapshot(
          generateSimulatedLandmarks('sideFlexion', 'FRONT_VIEW', neutralCtrl, 170),
          1280,
          720,
          'FRONT_VIEW',
          i * 33,
          smoother
        );
      }
      const baseline = buildNeutralBaseline([nSnap], 170);

      let testSnap = null;
      for (let i = 0; i < 20; i++) {
        testSnap = computeKinematicsSnapshot(
          generateSimulatedLandmarks('sideFlexion', 'FRONT_VIEW', { ...neutralCtrl, excursion: ex }, 170),
          1280,
          720,
          'FRONT_VIEW',
          1000 + i * 33,
          smoother
        );
      }
      const smoothedEval = sideFlexionModule.evaluate(testSnap, baseline, side);
      const smoothedOppEval = sideFlexionModule.evaluate(testSnap, baseline, opposite);
      expect(smoothedEval.displayValue).toBeCloseTo(Math.abs(ex), 0.5);
      expect(smoothedOppEval.displayValue).toBe(0);
    }

    // Sweep 0 -> +75 -> 0 -> -75 in 5° steps through smoother: always in [0, 90]
    const sweepSmoother = new LandmarkRollingSmoother(12);
    const baseCtrl = { ...DEFAULT_SIMULATION_CONTROLS, enabled: true };
    const nSnap = computeKinematicsSnapshot(
      generateSimulatedLandmarks('sideFlexion', 'FRONT_VIEW', baseCtrl, 170),
      1280,
      720,
      'FRONT_VIEW',
      0,
      sweepSmoother
    );
    const sweepBaseline = buildNeutralBaseline([nSnap], 170);
    const steps = [];
    for (let a = 0; a <= 75; a += 5) steps.push(a);
    for (let a = 70; a >= -75; a -= 5) steps.push(a);

    steps.forEach((a, idx) => {
      const snap = computeKinematicsSnapshot(
        generateSimulatedLandmarks('sideFlexion', 'FRONT_VIEW', { ...baseCtrl, excursion: a }, 170),
        1280,
        720,
        'FRONT_VIEW',
        (idx + 1) * 33,
        sweepSmoother
      );
      const evL = sideFlexionModule.evaluate(snap, sweepBaseline, 'LEFT');
      const evR = sideFlexionModule.evaluate(snap, sweepBaseline, 'RIGHT');
      expect(evL.displayValue).toBeGreaterThanOrEqual(0);
      expect(evL.displayValue).toBeLessThanOrEqual(90);
      expect(evR.displayValue).toBeGreaterThanOrEqual(0);
      expect(evR.displayValue).toBeLessThanOrEqual(90);
    });

    const right25 = runSimulatedEval(sideFlexionModule, { excursion: -25 }, 'RIGHT');
    expect(right25.evaluation.displayValue).toBeCloseTo(25, 0);
    expect(right25.evaluation.tier).toBe('RED');

    expect(
      runSimulatedEval(sideFlexionModule, { excursion: 40, shoulderShrugPct: 11 }, 'LEFT').evaluation.guardrails.some(
        (g) => g.id === 'shoulder_hiking'
      )
    ).toBe(true);
    expect(
      runSimulatedEval(sideFlexionModule, { excursion: 40, trunkLeanDeg: 12 }, 'LEFT').evaluation.guardrails.some(
        (g) => g.id === 'lateral_trunk_lean'
      )
    ).toBe(true);
    expect(
      runSimulatedEval(sideFlexionModule, { excursion: 40, secondaryCheatDeg: 18 }, 'LEFT').evaluation.guardrails.some(
        (g) => g.id === 'head_rotation_substitution'
      )
    ).toBe(true);
  });

  it('Axial Rotation (2.2): normalized score formula, 75/56 cut-offs, far-ear occlusion clamp & guardrails', () => {
    const left78 = runSimulatedEval(axialRotationModule, { excursion: 78 }, 'LEFT');
    expect(left78.evaluation.displayValue).toBeGreaterThanOrEqual(75);
    expect(left78.evaluation.tier).toBe('GREEN');
    expect(left78.snapshot.farEarOcclusionClamped).toBe(true);

    expect(runSimulatedEval(axialRotationModule, { excursion: 62 }, 'LEFT').evaluation.tier).toBe(
      'YELLOW'
    );
    expect(runSimulatedEval(axialRotationModule, { excursion: -48 }, 'RIGHT').evaluation.tier).toBe(
      'RED'
    );

    expect(
      runSimulatedEval(axialRotationModule, { excursion: 65, torsoTwistPct: 22 }, 'LEFT').evaluation.guardrails.some(
        (g) => g.id === 'torso_twist'
      )
    ).toBe(true);
    expect(
      runSimulatedEval(axialRotationModule, { excursion: 65, secondaryCheatDeg: 15 }, 'LEFT').evaluation.guardrails.some(
        (g) => g.id === 'side_bending_substitution'
      )
    ).toBe(true);
    expect(
      runSimulatedEval(axialRotationModule, { excursion: 65, shoulderShrugPct: 12 }, 'LEFT').evaluation.guardrails.some(
        (g) => g.id === 'shoulder_shrug'
      )
    ).toBe(true);
  });

  it('Pure CV scope: exercise modules contain no clinical stretch prescriptions or academic citations', () => {
    for (const mod of EXERCISE_MODULES) {
      expect(mod).not.toHaveProperty('redPrescription');
      expect(mod).not.toHaveProperty('citations');
    }
  });

  it('Idle camera auto-stop constants default to 3 minutes (180,000 ms) with configurable options', () => {
    expect(DEFAULT_IDLE_TIMEOUT_MS).toBe(180000);
    expect(IDLE_TIMEOUT_OPTIONS.some((o) => o.ms === 180000)).toBe(true);
    expect(IDLE_TIMEOUT_OPTIONS.some((o) => o.ms === 15000)).toBe(true);
  });

  it('AAOS Unilateral Side Profile: ignores jittery occluded far-side ear & shoulder completely', () => {
    const lm = generateSimulatedLandmarks(
      'flexion',
      'SIDE_VIEW',
      { ...DEFAULT_SIMULATION_CONTROLS, enabled: true, facingSign: 1, excursion: 45 },
      170,
      1280,
      720
    );
    const cleanSnap = computeKinematicsSnapshot(lm, 1280, 720, 'SIDE_VIEW', 1000);

    // Corrupt occluded far-side ear (7) & shoulder (11) with wild jitter
    const jitteredLm = lm.map((p) => ({ ...p }));
    jitteredLm[LM.LEFT_EAR] = { x: 0.1, y: 0.9, z: 0, visibility: 0.35 };
    jitteredLm[LM.LEFT_SHOULDER] = { x: 0.5, y: 0.9, z: 0, visibility: 0.35 };
    const jitteredSnap = computeKinematicsSnapshot(jitteredLm, 1280, 720, 'SIDE_VIEW', 1000);

    expect(jitteredSnap.nearEarIndex).toBe(8);
    expect(jitteredSnap.nearShoulderIndex).toBe(12);
    expect(jitteredSnap.rawNeckGravityAngleDeg).toBeCloseTo(cleanSnap.rawNeckGravityAngleDeg, 5);
  });

  it('AAOS Gravity Axis Math: flexion (+°), extension (-°), torso-lean independence & facingSign invariance', () => {
    for (const facingSign of [1, -1]) {
      const flex = runSimulatedEval(flexionModule, { excursion: 50 }, undefined, facingSign);
      expect(flex.evaluation.extraTelemetry.deltaAngleDeg).toBeCloseTo(50, 0);
      expect(flex.evaluation.displayValue).toBeCloseTo(50, 0);

      const ext = runSimulatedEval(extensionModule, { excursion: 50 }, undefined, facingSign);
      expect(ext.evaluation.extraTelemetry.deltaAngleDeg).toBeCloseTo(-50, 0);
      expect(ext.evaluation.displayValue).toBeCloseTo(50, 0);
    }

    // Torso lean does NOT corrupt rawNeckGravityAngleDeg when nearShoulder -> nearEar stays vertical
    const upright = runSimulatedEval(flexionModule, { excursion: 0, trunkLeanDeg: 0 });
    const leaned = runSimulatedEval(flexionModule, { excursion: 0, trunkLeanDeg: 8 });
    expect(leaned.snapshot.rawNeckGravityAngleDeg).toBeCloseTo(
      upright.snapshot.rawNeckGravityAngleDeg,
      3
    );
  });

  it('Zero-Point Baseline Calibration (theta_0): removes 15° forward-head posture offset', () => {
    const fhpNeutralCtrl = {
      ...DEFAULT_SIMULATION_CONTROLS,
      enabled: true,
      facingSign: 1,
      neutralForwardHeadDeg: 15,
      excursion: 0,
    };
    const neutralSamples = Array.from({ length: 25 }, (_, i) =>
      computeKinematicsSnapshot(
        generateSimulatedLandmarks('flexion', 'SIDE_VIEW', fhpNeutralCtrl, 170),
        1280,
        720,
        'SIDE_VIEW',
        i * 33
      )
    );
    const baseline = buildNeutralBaseline(neutralSamples, 170);
    expect(baseline.theta0Deg).toBeCloseTo(15, 1);

    // At neutral, deltaAngle is 0.0°
    const atNeutral = flexionModule.evaluate(neutralSamples[24], baseline);
    expect(atNeutral.displayValue).toBeCloseTo(0, 1);

    // Flexing 50° beyond the 15° FHP neutral outputs +50.0° (not 65.0°)
    const flex50Snap = computeKinematicsSnapshot(
      generateSimulatedLandmarks(
        'flexion',
        'SIDE_VIEW',
        { ...fhpNeutralCtrl, excursion: 50 },
        170
      ),
      1280,
      720,
      'SIDE_VIEW',
      2000
    );
    const ev = flexionModule.evaluate(flex50Snap, baseline);
    expect(ev.displayValue).toBeCloseTo(50, 1);
    expect(ev.extraTelemetry.rawAngleDeg).toBeCloseTo(65, 1);
    expect(ev.extraTelemetry.theta0Deg).toBeCloseTo(15, 1);
  });

  it('LandmarkOneEuroFilter smooths noisy coordinate jitter before atan2 and converges cleanly', () => {
    const filter = new LandmarkOneEuroFilter({ minCutoff: 1.0, beta: 0.007 });
    const ctrl = { ...DEFAULT_SIMULATION_CONTROLS, enabled: true, excursion: 40 };
    let lastSnap = null;
    for (let i = 0; i < 30; i++) {
      const lm = generateSimulatedLandmarks('flexion', 'SIDE_VIEW', ctrl, 170);
      // Inject alternating +/- noise on nearEar
      lm[LM.RIGHT_EAR].x += i % 2 === 0 ? 0.005 : -0.005;
      lm[LM.RIGHT_EAR].y += i % 2 === 0 ? -0.004 : 0.004;
      lastSnap = computeKinematicsSnapshot(lm, 1280, 720, 'SIDE_VIEW', i * 33, filter);
    }
    expect(lastSnap.rawNeckGravityAngleDeg).toBeGreaterThan(36);
    expect(lastSnap.rawNeckGravityAngleDeg).toBeLessThan(44);
  });

  it('ProtractionRetraction reports unilateral nearShoulder -> Nose(0) & nearEarShiftCm telemetry', () => {
    const res = runSimulatedEval(protractionRetractionModule, { excursion: 7.5 }, 'PROTRACTION');
    expect(res.evaluation.extraTelemetry).toHaveProperty('nearEarShiftCm');
    expect(typeof res.evaluation.extraTelemetry.nearEarShiftCm).toBe('number');
  });

  it('Low-latency smoothing window is 4–6 frames and aspect-ratio denormalization is invariant across 640x480 vs 1280x720', () => {
    expect(SMOOTHING_WINDOW_FRAMES).toBeGreaterThanOrEqual(4);
    expect(SMOOTHING_WINDOW_FRAMES).toBeLessThanOrEqual(6);

    // Same physical 45° flexion geometry expressed in 640x480 vs 1280x720 normalized coords
    const lm720 = generateSimulatedLandmarks(
      'flexion',
      'SIDE_VIEW',
      { ...DEFAULT_SIMULATION_CONTROLS, enabled: true, excursion: 45 },
      170,
      1280,
      720
    );
    const lm480 = generateSimulatedLandmarks(
      'flexion',
      'SIDE_VIEW',
      { ...DEFAULT_SIMULATION_CONTROLS, enabled: true, excursion: 45 },
      170,
      640,
      480
    );

    const snap720 = computeKinematicsSnapshot(lm720, 1280, 720, 'SIDE_VIEW', 1000);
    const snap480 = computeKinematicsSnapshot(lm480, 640, 480, 'SIDE_VIEW', 1000);
    expect(snap720.rawNeckGravityAngleDeg).toBeCloseTo(45, 0);
    expect(snap480.rawNeckGravityAngleDeg).toBeCloseTo(45, 0);
    expect(snap720.facingSign).toBe(1);
    expect(snap480.facingSign).toBe(1);

    // Front-view anatomical LEFT_EAR [7] vs RIGHT_EAR [8] axialScore is resolution-invariant
    const front720 = generateSimulatedLandmarks(
      'axialRotation',
      'FRONT_VIEW',
      { ...DEFAULT_SIMULATION_CONTROLS, enabled: true, excursion: 55 },
      170,
      1280,
      720
    );
    const front480 = generateSimulatedLandmarks(
      'axialRotation',
      'FRONT_VIEW',
      { ...DEFAULT_SIMULATION_CONTROLS, enabled: true, excursion: 55 },
      170,
      640,
      480
    );
    const frontSnap720 = computeKinematicsSnapshot(front720, 1280, 720, 'FRONT_VIEW', 1000);
    const frontSnap480 = computeKinematicsSnapshot(front480, 640, 480, 'FRONT_VIEW', 1000);
    expect(frontSnap720.axialScore).toBeCloseTo(frontSnap480.axialScore, 2);
    expect(frontSnap720.axialScore).toBeGreaterThan(0);
  });

  it('Flexion (Nose-Ear / flexion_NE, 1.4): NE1/NE2 dot-product angle, cut-offs, directional clamp & guardrails', () => {
    for (const facingSign of [1, -1]) {
      const g62 = runSimulatedEval(flexionNEModule, { excursion: 62 }, undefined, facingSign);
      expect(g62.evaluation.displayValue).toBeCloseTo(62, 0);
      expect(g62.evaluation.tier).toBe('GREEN');
      expect(g62.evaluation.extraTelemetry).toHaveProperty('NE1');
      expect(g62.evaluation.extraTelemetry).toHaveProperty('NE2');
      expect(g62.evaluation.extraTelemetry).toHaveProperty('dotProduct');
      expect(g62.evaluation.extraTelemetry).toHaveProperty('angleDeg');

      const y50 = runSimulatedEval(flexionNEModule, { excursion: 50 }, undefined, facingSign);
      expect(y50.evaluation.displayValue).toBeCloseTo(50, 0);
      expect(y50.evaluation.tier).toBe('YELLOW');

      const r35 = runSimulatedEval(flexionNEModule, { excursion: 35 }, undefined, facingSign);
      expect(r35.evaluation.displayValue).toBeCloseTo(35, 0);
      expect(r35.evaluation.tier).toBe('RED');

      // Backward extension clamps to 0.0° via cross2 directional check
      const backExt = runSimulatedEval(flexionNEModule, { excursion: -25 }, undefined, facingSign);
      expect(backExt.evaluation.displayValue).toBe(0);
    }

    const sway = runSimulatedEval(flexionNEModule, { excursion: 50, trunkLeanDeg: 14 });
    expect(sway.evaluation.guardrails.some((g) => g.id === 'trunk_sway')).toBe(true);
  });

  it('Flexion (Ear Projection / flexion_EP, 1.5): bottom-origin EP1/EP2 angle, cut-offs, directional clamp & guardrails', () => {
    for (const facingSign of [1, -1]) {
      const g62 = runSimulatedEval(flexionEPModule, { excursion: 62 }, undefined, facingSign);
      expect(g62.evaluation.displayValue).toBeCloseTo(62, 0);
      expect(g62.evaluation.tier).toBe('GREEN');
      expect(g62.evaluation.extraTelemetry).toHaveProperty('neutralXY');
      expect(g62.evaluation.extraTelemetry).toHaveProperty('liveX1Y1');
      expect(g62.evaluation.extraTelemetry).toHaveProperty('EP1');
      expect(g62.evaluation.extraTelemetry).toHaveProperty('EP2');
      expect(g62.evaluation.extraTelemetry).toHaveProperty('angleDeg');

      const y50 = runSimulatedEval(flexionEPModule, { excursion: 50 }, undefined, facingSign);
      expect(y50.evaluation.displayValue).toBeCloseTo(50, 0);
      expect(y50.evaluation.tier).toBe('YELLOW');

      const r35 = runSimulatedEval(flexionEPModule, { excursion: 35 }, undefined, facingSign);
      expect(r35.evaluation.displayValue).toBeCloseTo(35, 0);
      expect(r35.evaluation.tier).toBe('RED');

      // Backward ear translation clamps to 0.0°
      const backMove = runSimulatedEval(flexionEPModule, { excursion: -20 }, undefined, facingSign);
      expect(backMove.evaluation.displayValue).toBe(0);
    }

    const sway = runSimulatedEval(flexionEPModule, { excursion: 50, trunkLeanDeg: 14 });
    expect(sway.evaluation.guardrails.some((g) => g.id === 'trunk_sway')).toBe(true);

    const shoulderShift = runSimulatedEval(flexionEPModule, {
      excursion: 50,
      secondaryCheatDeg: 15,
    });
    expect(
      shoulderShift.evaluation.guardrails.some((g) => g.id === 'shoulder_horizontal_shift')
    ).toBe(true);
  });

  it('Extension (Nose-Ear / extension_NE, 1.6): NE1/NE2 dot-product angle, crossZ * facingSign < 0 filter, cut-offs & guardrails', () => {
    for (const facingSign of [1, -1]) {
      const g65 = runSimulatedEval(extensionNEModule, { excursion: 65 }, undefined, facingSign);
      expect(g65.evaluation.displayValue).toBeCloseTo(65, 0);
      expect(g65.evaluation.tier).toBe('GREEN');
      expect(g65.evaluation.extraTelemetry).toHaveProperty('NE1');
      expect(g65.evaluation.extraTelemetry).toHaveProperty('NE2');
      expect(g65.evaluation.extraTelemetry).toHaveProperty('crossZ');
      expect(g65.evaluation.extraTelemetry.facingSign).toBe(facingSign);
      expect(g65.evaluation.extraTelemetry).toHaveProperty('extensionDeg');
      expect(g65.evaluation.extraTelemetry.crossZ * facingSign).toBeLessThan(0);

      const g80 = runSimulatedEval(extensionNEModule, { excursion: 80 }, undefined, facingSign);
      expect(g80.evaluation.displayValue).toBeCloseTo(80, 0);
      expect(g80.evaluation.tier).toBe('GREEN');

      const y50 = runSimulatedEval(extensionNEModule, { excursion: 50 }, undefined, facingSign);
      expect(y50.evaluation.displayValue).toBeCloseTo(50, 0);
      expect(y50.evaluation.tier).toBe('YELLOW');

      const r35 = runSimulatedEval(extensionNEModule, { excursion: 35 }, undefined, facingSign);
      expect(r35.evaluation.displayValue).toBeCloseTo(35, 0);
      expect(r35.evaluation.tier).toBe('RED');

      // Accidental downward flexion clamps to 0.0°
      const downFlex = runSimulatedEval(extensionNEModule, { excursion: -25 }, undefined, facingSign);
      expect(downFlex.evaluation.displayValue).toBe(0);
    }

    const lean = runSimulatedEval(extensionNEModule, { excursion: 50, trunkLeanDeg: -14 });
    expect(lean.evaluation.guardrails.some((g) => g.id === 'backward_trunk_lean')).toBe(true);

    const shrug = runSimulatedEval(extensionNEModule, { excursion: 50, shoulderShrugPct: 11 });
    expect(shrug.evaluation.guardrails.some((g) => g.id === 'shoulder_shrug')).toBe(true);
  });
});
