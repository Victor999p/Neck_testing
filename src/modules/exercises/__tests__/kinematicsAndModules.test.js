import { describe, expect, it } from 'vitest';
import {
  buildNeutralBaseline,
  computeKinematicsSnapshot,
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
  flexionModule,
  protractionModule,
  retractionModule,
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

  it('Protraction (1.3): Head-to-Hip cm calibration, cut-offs, nodding & scale lock guardrails', () => {
    const green8 = runSimulatedEval(protractionModule, { excursion: 8.0 });
    expect(green8.evaluation.displayValue).toBeCloseTo(8.0, 0);
    expect(green8.evaluation.tier).toBe('GREEN');

    expect(runSimulatedEval(protractionModule, { excursion: 6.5 }).evaluation.tier).toBe('YELLOW');
    expect(runSimulatedEval(protractionModule, { excursion: 4.0 }).evaluation.tier).toBe('RED');

    expect(
      runSimulatedEval(protractionModule, { excursion: 7.5, secondaryCheatDeg: 18 }).evaluation.guardrails.some(
        (g) => g.id === 'nodding_substitution'
      )
    ).toBe(true);
    expect(
      runSimulatedEval(protractionModule, { excursion: 7.5, scaleDriftPct: 16 }).evaluation.guardrails.some(
        (g) => g.id === 'camera_scale_lock'
      )
    ).toBe(true);
  });

  it('Retraction (1.4): Head-to-Hip cm measurement, cut-offs, and guardrails', () => {
    const green5 = runSimulatedEval(retractionModule, { excursion: 5.0 });
    expect(green5.evaluation.displayValue).toBeCloseTo(5.0, 0);
    expect(green5.evaluation.tier).toBe('GREEN');

    expect(runSimulatedEval(retractionModule, { excursion: 3.5 }).evaluation.tier).toBe('YELLOW');
    expect(runSimulatedEval(retractionModule, { excursion: 2.0 }).evaluation.tier).toBe('RED');

    expect(
      runSimulatedEval(retractionModule, { excursion: 4.5, secondaryCheatDeg: 19 }).evaluation.guardrails.some(
        (g) => g.id === 'downward_nodding'
      )
    ).toBe(true);
  });

  it('Side Flexion (2.1): bilateral Left/Right tracking & guardrails', () => {
    const left48 = runSimulatedEval(sideFlexionModule, { excursion: 48 }, 'LEFT');
    expect(left48.evaluation.displayValue).toBeCloseTo(48, 0);
    expect(left48.evaluation.tier).toBe('GREEN');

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
});
