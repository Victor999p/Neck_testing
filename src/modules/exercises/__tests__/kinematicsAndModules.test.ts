import { describe, expect, it } from 'vitest';
import {
  buildNeutralBaseline,
  computeKinematicsSnapshot,
  UPPER_BODY_HEIGHT_RATIO,
} from '../../../utils/kinematics';
import {
  DEFAULT_SIMULATION_CONTROLS,
  generateSimulatedLandmarks,
  SimulationControls,
} from '../../../utils/poseSimulator';
import {
  axialRotationModule,
  EXERCISE_MODULES,
  extensionModule,
  flexionModule,
  protractionModule,
  retractionModule,
  sideFlexionModule,
} from '../index';
import { ExerciseModuleConfig, PoseLandmarkIndex as LM } from '../../../types/assessment';

function runSimulatedEval(
  mod: ExerciseModuleConfig,
  override: Partial<SimulationControls>,
  targetSide?: 'LEFT' | 'RIGHT',
  facingSign: 1 | -1 = 1
) {
  const neutralCtrl: SimulationControls = {
    ...DEFAULT_SIMULATION_CONTROLS,
    enabled: true,
    facingSign,
  };
  const neutralLm = generateSimulatedLandmarks(mod.id, mod.viewMode, neutralCtrl, 170, 1280, 720);
  const neutralSnap = computeKinematicsSnapshot(neutralLm, 1280, 720, mod.viewMode, 1000)!;
  const baseline = buildNeutralBaseline([neutralSnap, neutralSnap, neutralSnap], 170);

  const testCtrl: SimulationControls = {
    ...neutralCtrl,
    ...override,
  };
  const testLm = generateSimulatedLandmarks(mod.id, mod.viewMode, testCtrl, 170, 1280, 720);
  const testSnap = computeKinematicsSnapshot(testLm, 1280, 720, mod.viewMode, 2000)!;

  return {
    baseline,
    snapshot: testSnap,
    neutralSnapshot: neutralSnap,
    evaluation: mod.evaluate(testSnap, baseline, targetSide),
  };
}

describe('Cervical ROM & Posture Assessment Suite v2.0 — Head-to-Hip Kinematics & Guardrails', () => {
  it('Head-to-Hip framing (1.0m-1.5m): passes without ankles and computes upperBodyCm = 0.48 * height', () => {
    const res = runSimulatedEval(flexionModule, { excursion: 0 });
    expect(res.neutralSnapshot.framing.headToHipVisible).toBe(true);
    expect(res.neutralSnapshot.framing.nearEarValid).toBe(true);
    expect(res.neutralSnapshot.framing.nearHipValid).toBe(true);
    expect(res.neutralSnapshot.framing.ready).toBe(true);
    // Verify ankles are indeed off-frame / low visibility in Head-to-Hip simulator
    expect(res.neutralSnapshot.landmarksPx[LM.LEFT_ANKLE].visibility).toBeLessThan(0.1);
    expect(res.neutralSnapshot.landmarksPx[LM.RIGHT_ANKLE].visibility).toBeLessThan(0.1);

    // Verify upperBodyCm & pxToCm calibration
    expect(res.baseline.upperBodyCm).toBeCloseTo(170 * UPPER_BODY_HEIGHT_RATIO, 2);
    expect(res.baseline.pxToCm).toBeCloseTo(
      res.baseline.upperBodyCm / res.baseline.headToHipPixelHeightAtNeutral,
      5
    );
  });

  it('Two-Tier Visibility Gate: fails side-view alignment if near-side hip visibility <= 0.60', () => {
    const lm = generateSimulatedLandmarks(
      'flexion',
      'SIDE_VIEW',
      { ...DEFAULT_SIMULATION_CONTROLS, enabled: true, facingSign: 1 },
      170,
      1280,
      720
    );
    lm[LM.RIGHT_HIP].visibility = 0.55;
    const snap = computeKinematicsSnapshot(lm, 1280, 720, 'SIDE_VIEW', 1000)!;
    expect(snap.framing.nearHipValid).toBe(false);
    expect(snap.framing.ready).toBe(false);
  });

  it('Flexion (1.1): facingSign invariance (+1 right & -1 left) and cut-offs', () => {
    const right62 = runSimulatedEval(flexionModule, { excursion: 62 }, undefined, 1);
    const left62 = runSimulatedEval(flexionModule, { excursion: 62 }, undefined, -1);
    expect(right62.evaluation.displayValue).toBeCloseTo(62, 0);
    expect(left62.evaluation.displayValue).toBeCloseTo(62, 0);
    expect(right62.evaluation.tier).toBe('GREEN');
    expect(left62.evaluation.tier).toBe('GREEN');
    expect(right62.evaluation.isValidFrame).toBe(true);

    expect(runSimulatedEval(flexionModule, { excursion: 50 }).evaluation.tier).toBe('YELLOW');
    expect(runSimulatedEval(flexionModule, { excursion: 35 }).evaluation.tier).toBe('RED');
  });

  it('Flexion (1.1): triggers Trunk Sway, Forward Head Protraction, and Shoulder Shrug guardrails', () => {
    const trunkCheat = runSimulatedEval(flexionModule, { excursion: 50, trunkLeanDeg: 14 });
    expect(trunkCheat.evaluation.isValidFrame).toBe(false);
    expect(trunkCheat.evaluation.guardrails.some((g) => g.id === 'trunk_sway')).toBe(true);

    const protractCheat = runSimulatedEval(flexionModule, {
      excursion: 50,
      secondaryCheatDeg: 22,
    });
    expect(protractCheat.evaluation.isValidFrame).toBe(false);
    expect(
      protractCheat.evaluation.guardrails.some((g) => g.id === 'forward_head_protraction')
    ).toBe(true);

    const shrugCheat = runSimulatedEval(flexionModule, {
      excursion: 50,
      shoulderShrugPct: 12,
    });
    expect(shrugCheat.evaluation.isValidFrame).toBe(false);
    expect(shrugCheat.evaluation.guardrails.some((g) => g.id === 'shoulder_shrug')).toBe(true);
  });

  it('Extension (1.2): cut-offs and Backward Trunk Lean guardrail', () => {
    const green65 = runSimulatedEval(extensionModule, { excursion: 65 });
    expect(green65.evaluation.displayValue).toBeCloseTo(65, 0);
    expect(green65.evaluation.tier).toBe('GREEN');
    expect(green65.evaluation.isValidFrame).toBe(true);

    const leanCheat = runSimulatedEval(extensionModule, { excursion: 65, trunkLeanDeg: -15 });
    expect(leanCheat.evaluation.isValidFrame).toBe(false);
    expect(leanCheat.evaluation.guardrails.some((g) => g.id === 'backward_trunk_lean')).toBe(
      true
    );
  });

  it('Protraction (1.3): Head-to-Hip cm calibration, cut-offs, nodding & scale lock guardrails', () => {
    const green8 = runSimulatedEval(protractionModule, { excursion: 8.0 });
    expect(green8.evaluation.displayValue).toBeCloseTo(8.0, 0);
    expect(green8.evaluation.tier).toBe('GREEN');
    expect(green8.evaluation.isValidFrame).toBe(true);

    expect(runSimulatedEval(protractionModule, { excursion: 6.5 }).evaluation.tier).toBe('YELLOW');
    expect(runSimulatedEval(protractionModule, { excursion: 4.0 }).evaluation.tier).toBe('RED');

    const nodCheat = runSimulatedEval(protractionModule, {
      excursion: 7.5,
      secondaryCheatDeg: 18,
    });
    expect(nodCheat.evaluation.guardrails.some((g) => g.id === 'nodding_substitution')).toBe(
      true
    );

    const scaleCheat = runSimulatedEval(protractionModule, {
      excursion: 7.5,
      scaleDriftPct: 16,
    });
    expect(scaleCheat.evaluation.guardrails.some((g) => g.id === 'camera_scale_lock')).toBe(
      true
    );
  });

  it('Retraction (1.4): Head-to-Hip cm measurement, cut-offs, and guardrails', () => {
    const green5 = runSimulatedEval(retractionModule, { excursion: 5.0 });
    expect(green5.evaluation.displayValue).toBeCloseTo(5.0, 0);
    expect(green5.evaluation.tier).toBe('GREEN');

    expect(runSimulatedEval(retractionModule, { excursion: 3.5 }).evaluation.tier).toBe('YELLOW');
    expect(runSimulatedEval(retractionModule, { excursion: 2.0 }).evaluation.tier).toBe('RED');

    const nodCheat = runSimulatedEval(retractionModule, {
      excursion: 4.5,
      secondaryCheatDeg: 19,
    });
    expect(nodCheat.evaluation.guardrails.some((g) => g.id === 'downward_nodding')).toBe(true);
  });

  it('Side Flexion (2.1): bilateral Left/Right tracking & guardrails', () => {
    const left48 = runSimulatedEval(sideFlexionModule, { excursion: 48 }, 'LEFT');
    expect(left48.evaluation.displayValue).toBeCloseTo(48, 0);
    expect(left48.evaluation.tier).toBe('GREEN');
    expect(left48.evaluation.isValidFrame).toBe(true);

    const right25 = runSimulatedEval(sideFlexionModule, { excursion: -25 }, 'RIGHT');
    expect(right25.evaluation.displayValue).toBeCloseTo(25, 0);
    expect(right25.evaluation.tier).toBe('RED');

    const hikeCheat = runSimulatedEval(
      sideFlexionModule,
      { excursion: 40, shoulderShrugPct: 11 },
      'LEFT'
    );
    expect(hikeCheat.evaluation.guardrails.some((g) => g.id === 'shoulder_hiking')).toBe(true);

    const leanCheat = runSimulatedEval(
      sideFlexionModule,
      { excursion: 40, trunkLeanDeg: 12 },
      'LEFT'
    );
    expect(leanCheat.evaluation.guardrails.some((g) => g.id === 'lateral_trunk_lean')).toBe(
      true
    );

    const yawCheat = runSimulatedEval(
      sideFlexionModule,
      { excursion: 40, secondaryCheatDeg: 18 },
      'LEFT'
    );
    expect(
      yawCheat.evaluation.guardrails.some((g) => g.id === 'head_rotation_substitution')
    ).toBe(true);
  });

  it('Axial Rotation (2.2): normalized score formula, 75/56 cut-offs, far-ear occlusion clamp & guardrails', () => {
    const left78 = runSimulatedEval(axialRotationModule, { excursion: 78 }, 'LEFT');
    expect(left78.evaluation.displayValue).toBeGreaterThanOrEqual(75);
    expect(left78.evaluation.tier).toBe('GREEN');
    expect(left78.evaluation.isValidFrame).toBe(true);
    // At 78° simulated rotation, far-ear visibility drops below 0.40 and occlusion clamp engages
    expect(left78.snapshot.farEarOcclusionClamped).toBe(true);

    const yellow62 = runSimulatedEval(axialRotationModule, { excursion: 62 }, 'LEFT');
    expect(yellow62.evaluation.displayValue).toBeCloseTo(62, 0);
    expect(yellow62.evaluation.tier).toBe('YELLOW');

    const right48 = runSimulatedEval(axialRotationModule, { excursion: -48 }, 'RIGHT');
    expect(right48.evaluation.displayValue).toBeCloseTo(48, 0);
    expect(right48.evaluation.tier).toBe('RED');

    const twistCheat = runSimulatedEval(
      axialRotationModule,
      { excursion: 65, torsoTwistPct: 22 },
      'LEFT'
    );
    expect(twistCheat.evaluation.guardrails.some((g) => g.id === 'torso_twist')).toBe(true);

    const sideBendCheat = runSimulatedEval(
      axialRotationModule,
      { excursion: 65, secondaryCheatDeg: 15 },
      'LEFT'
    );
    expect(
      sideBendCheat.evaluation.guardrails.some((g) => g.id === 'side_bending_substitution')
    ).toBe(true);

    const shrugCheat = runSimulatedEval(
      axialRotationModule,
      { excursion: 65, shoulderShrugPct: 12 },
      'LEFT'
    );
    expect(shrugCheat.evaluation.guardrails.some((g) => g.id === 'shoulder_shrug')).toBe(true);
  });

  it('Red-tier prescriptions include clinical citations and Rotation stays rotation-specific', () => {
    for (const mod of EXERCISE_MODULES) {
      expect(mod.redPrescription.citations.length).toBeGreaterThan(0);
      expect(mod.redPrescription.exercises.length).toBeGreaterThan(0);
    }

    const allCitations = EXERCISE_MODULES.flatMap((m) => m.redPrescription.citations).join(' ');
    expect(allCitations).toContain('Apti et al. (2023)');
    expect(allCitations).toContain('Satpute et al. (2024)');
    expect(allCitations).toContain('Quek et al. (2014)');
    expect(allCitations).toContain('Severinsson et al. (2012)');

    const rotationText = JSON.stringify(axialRotationModule.redPrescription).toLowerCase();
    expect(rotationText).toContain('rotation');
    expect(rotationText).not.toContain('side flexion');
  });
});
