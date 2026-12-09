import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AssessmentTier,
  BilateralSide,
  ExerciseModuleConfig,
  FrameEvaluation,
  KinematicsSnapshot,
  ModuleAssessmentResult,
  NeutralBaseline,
  NormalizedLandmark,
  SOPStage,
  SideMeasurement,
  TelemetryDebugState,
} from '../types/assessment';
import {
  LandmarkRollingSmoother,
  SMOOTHING_WINDOW_FRAMES,
  buildNeutralBaseline,
  computeKinematicsSnapshot,
} from '../utils/kinematics';

const CALIBRATION_DURATION_MS = 3000;
const AUTO_ALIGN_HOLD_MS = 1000;
const OUT_OF_FRAME_RECALIBRATE_MS = 2500;
const SCALE_DRIFT_RECALIBRATE_MS = 2000;
const FACING_FLIP_RECALIBRATE_MS = 1000;

interface DwellSample {
  timestampMs: number;
  value: number;
}

function worstTier(a?: AssessmentTier, b?: AssessmentTier): AssessmentTier {
  const rank: Record<AssessmentTier, number> = { RED: 3, YELLOW: 2, GREEN: 1 };
  if (!a && !b) return 'GREEN';
  if (!a) return b!;
  if (!b) return a;
  return rank[a] >= rank[b] ? a : b;
}

export interface UseAssessmentEngineOptions {
  moduleConfig: ExerciseModuleConfig;
  subjectHeightCm: number;
  autoAdvanceAlignment?: boolean;
  onModuleComplete?: (result: ModuleAssessmentResult) => void;
}

export interface AssessmentEngineState {
  stage: SOPStage;
  activeSide: BilateralSide;
  calibrationProgress: number; // 0..1
  calibrationRemainingSec: number;
  alignmentHoldProgress: number; // 0..1
  dwellProgress: number; // 0..1
  baseline: NeutralBaseline | null;
  latestSnapshot: KinematicsSnapshot | null;
  latestEvaluation: FrameEvaluation | null;
  bilateralProgress: {
    LEFT?: SideMeasurement;
    RIGHT?: SideMeasurement;
  };
  lockedResult: ModuleAssessmentResult | null;
  telemetry: TelemetryDebugState | null;
  statusBanner: string | null;
  autoRecalibrationNotice: string | null;
}

export function useAssessmentEngine({
  moduleConfig,
  subjectHeightCm,
  autoAdvanceAlignment = true,
  onModuleComplete,
}: UseAssessmentEngineOptions) {
  const [stage, setStage] = useState<SOPStage>('IDLE_ALIGNMENT');
  const [activeSide, setActiveSide] = useState<BilateralSide>('LEFT');
  const [calibrationProgress, setCalibrationProgress] = useState(0);
  const [calibrationRemainingSec, setCalibrationRemainingSec] = useState(3.0);
  const [alignmentHoldProgress, setAlignmentHoldProgress] = useState(0);
  const [dwellProgress, setDwellProgress] = useState(0);
  const [baseline, setBaseline] = useState<NeutralBaseline | null>(null);
  const [latestSnapshot, setLatestSnapshot] = useState<KinematicsSnapshot | null>(null);
  const [latestEvaluation, setLatestEvaluation] = useState<FrameEvaluation | null>(null);
  const [bilateralProgress, setBilateralProgress] = useState<{
    LEFT?: SideMeasurement;
    RIGHT?: SideMeasurement;
  }>({});
  const [lockedResult, setLockedResult] = useState<ModuleAssessmentResult | null>(null);
  const [telemetry, setTelemetry] = useState<TelemetryDebugState | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [autoRecalibrationNotice, setAutoRecalibrationNotice] = useState<string | null>(null);

  // Refs for synchronous frame processing without React stale closures
  const stageRef = useRef<SOPStage>('IDLE_ALIGNMENT');
  const activeSideRef = useRef<BilateralSide>('LEFT');
  const baselineRef = useRef<NeutralBaseline | null>(null);
  const bilateralRef = useRef<{ LEFT?: SideMeasurement; RIGHT?: SideMeasurement }>({});
  const smootherRef = useRef<LandmarkRollingSmoother>(
    new LandmarkRollingSmoother(SMOOTHING_WINDOW_FRAMES)
  );
  const calibrationStartRef = useRef<number | null>(null);
  const calibrationSamplesRef = useRef<KinematicsSnapshot[]>([]);
  const alignStartRef = useRef<number | null>(null);
  const dwellWindowRef = useRef<DwellSample[]>([]);
  const prevMetricRef = useRef<{ value: number; timestampMs: number } | null>(null);
  const outOfFrameStartRef = useRef<number | null>(null);
  const scaleDriftStartRef = useRef<number | null>(null);
  const facingFlipStartRef = useRef<number | null>(null);
  const awaitingReturnToNeutralRef = useRef<boolean>(false);

  const onModuleCompleteRef = useRef(onModuleComplete);
  useEffect(() => {
    onModuleCompleteRef.current = onModuleComplete;
  }, [onModuleComplete]);

  const resetAll = useCallback((notice?: string) => {
    smootherRef.current.reset();
    stageRef.current = 'IDLE_ALIGNMENT';
    activeSideRef.current = 'LEFT';
    baselineRef.current = null;
    bilateralRef.current = {};
    calibrationStartRef.current = null;
    calibrationSamplesRef.current = [];
    alignStartRef.current = null;
    dwellWindowRef.current = [];
    prevMetricRef.current = null;
    outOfFrameStartRef.current = null;
    scaleDriftStartRef.current = null;
    facingFlipStartRef.current = null;
    awaitingReturnToNeutralRef.current = false;

    setStage('IDLE_ALIGNMENT');
    setActiveSide('LEFT');
    setBaseline(null);
    setBilateralProgress({});
    setLockedResult(null);
    setCalibrationProgress(0);
    setCalibrationRemainingSec(3.0);
    setAlignmentHoldProgress(0);
    setDwellProgress(0);
    setLatestEvaluation(null);
    setStatusBanner(null);
    setAutoRecalibrationNotice(notice ?? null);
  }, []);

  // Reset engine whenever the selected independent exercise module changes
  useEffect(() => {
    resetAll();
  }, [moduleConfig.id, resetAll]);

  const startCalibration = useCallback(() => {
    stageRef.current = 'CALIBRATING_NEUTRAL';
    calibrationStartRef.current = null;
    calibrationSamplesRef.current = [];
    alignStartRef.current = null;
    dwellWindowRef.current = [];
    bilateralRef.current = {};
    awaitingReturnToNeutralRef.current = false;

    setStage('CALIBRATING_NEUTRAL');
    setBilateralProgress({});
    setLockedResult(null);
    setCalibrationProgress(0);
    setCalibrationRemainingSec(3.0);
    setDwellProgress(0);
    setAutoRecalibrationNotice(null);
    setStatusBanner('Hold relaxed, neutral upright posture for 3 seconds…');
  }, []);

  const selectBilateralSide = useCallback((side: BilateralSide) => {
    if (!moduleConfig.bilateral) return;
    activeSideRef.current = side;
    dwellWindowRef.current = [];
    awaitingReturnToNeutralRef.current = false;
    setActiveSide(side);
    setDwellProgress(0);
    if (stageRef.current === 'ENDPOINT_LOCKED' && baselineRef.current) {
      stageRef.current = 'ACTIVE_EXECUTION';
      setStage('ACTIVE_EXECUTION');
      setLockedResult(null);
    }
  }, [moduleConfig.bilateral]);

  const retestWithSameBaseline = useCallback(() => {
    if (!baselineRef.current) {
      resetAll();
      return;
    }
    stageRef.current = 'ACTIVE_EXECUTION';
    activeSideRef.current = 'LEFT';
    bilateralRef.current = {};
    dwellWindowRef.current = [];
    awaitingReturnToNeutralRef.current = false;

    setStage('ACTIVE_EXECUTION');
    setActiveSide('LEFT');
    setBilateralProgress({});
    setLockedResult(null);
    setDwellProgress(0);
    setStatusBanner(null);
  }, [resetAll]);

  const processFrame = useCallback(
    (
      rawLandmarks: NormalizedLandmark[],
      videoWidth: number,
      videoHeight: number,
      timestampMs: number,
      fps: number,
      inferenceMs: number
    ) => {
      // Handle missing pose
      if (!rawLandmarks || rawLandmarks.length < 33) {
        if (stageRef.current === 'ACTIVE_EXECUTION') {
          if (outOfFrameStartRef.current === null) {
            outOfFrameStartRef.current = timestampMs;
          } else if (timestampMs - outOfFrameStartRef.current > OUT_OF_FRAME_RECALIBRATE_MS) {
            resetAll('Auto-recalibration triggered: subject left the camera frame.');
          }
        }
        return;
      }

      const snapshot = computeKinematicsSnapshot(
        rawLandmarks,
        videoWidth,
        videoHeight,
        moduleConfig.viewMode,
        timestampMs,
        smootherRef.current
      );
      if (!snapshot) return;

      setLatestSnapshot(snapshot);

      const currentStage = stageRef.current;

      // Base telemetry shell
      let primaryMetric = 0;
      let velocityPerSec = 0;
      let dwellVar = 0;
      let dwellProg = 0;
      let evaluation: FrameEvaluation | null = null;

      // STEP 1: IDLE_ALIGNMENT
      if (currentStage === 'IDLE_ALIGNMENT') {
        if (snapshot.framing.ready) {
          if (alignStartRef.current === null) {
            alignStartRef.current = timestampMs;
          }
          const heldMs = timestampMs - alignStartRef.current;
          const prog = Math.min(1, heldMs / AUTO_ALIGN_HOLD_MS);
          setAlignmentHoldProgress(prog);
          setStatusBanner('Alignment verified — preparing neutral calibration…');

          if (autoAdvanceAlignment && heldMs >= AUTO_ALIGN_HOLD_MS) {
            stageRef.current = 'CALIBRATING_NEUTRAL';
            calibrationStartRef.current = timestampMs;
            calibrationSamplesRef.current = [snapshot];
            setStage('CALIBRATING_NEUTRAL');
            setCalibrationProgress(0);
            setCalibrationRemainingSec(3.0);
            setAutoRecalibrationNotice(null);
            setStatusBanner('Hold still in neutral upright posture (3.0s)…');
          }
        } else {
          alignStartRef.current = null;
          setAlignmentHoldProgress(0);
          setStatusBanner(snapshot.framing.issues[0] ?? 'Align your full body in frame');
        }
      }

      // STEP 2: CALIBRATING_NEUTRAL (3-second neutral rolling baseline capture)
      else if (currentStage === 'CALIBRATING_NEUTRAL') {
        if (!snapshot.framing.ready) {
          // Restart 3s calibration window if alignment breaks
          calibrationStartRef.current = null;
          calibrationSamplesRef.current = [];
          setCalibrationProgress(0);
          setCalibrationRemainingSec(3.0);
          setStatusBanner(
            snapshot.framing.issues[0] ?? 'Alignment lost — hold neutral posture in frame'
          );
        } else {
          if (calibrationStartRef.current === null) {
            calibrationStartRef.current = timestampMs;
          }
          calibrationSamplesRef.current.push(snapshot);
          // Keep last 45 frames (~1.5s) and compute neutral from final 15-frame rolling window
          if (calibrationSamplesRef.current.length > 45) {
            calibrationSamplesRef.current.shift();
          }

          const elapsed = timestampMs - calibrationStartRef.current;
          const progress = Math.min(1, elapsed / CALIBRATION_DURATION_MS);
          const remaining = Math.max(0, (CALIBRATION_DURATION_MS - elapsed) / 1000);
          setCalibrationProgress(progress);
          setCalibrationRemainingSec(Number(remaining.toFixed(1)));
          setStatusBanner(
            `Calibrating neutral baseline… keep looking straight ahead (${remaining.toFixed(1)}s)`
          );

          if (elapsed >= CALIBRATION_DURATION_MS && calibrationSamplesRef.current.length >= 10) {
            const calibrated = buildNeutralBaseline(
              calibrationSamplesRef.current,
              subjectHeightCm
            );
            baselineRef.current = calibrated;
            stageRef.current = 'ACTIVE_EXECUTION';
            dwellWindowRef.current = [];
            prevMetricRef.current = null;
            outOfFrameStartRef.current = null;
            scaleDriftStartRef.current = null;
            facingFlipStartRef.current = null;

            setBaseline(calibrated);
            setStage('ACTIVE_EXECUTION');
            setCalibrationProgress(1);
            setCalibrationRemainingSec(0);
            setStatusBanner(
              moduleConfig.bilateral
                ? `Calibration locked. Perform ${activeSideRef.current} ${moduleConfig.shortName} and hold steady.`
                : `Calibration locked. Perform ${moduleConfig.shortName} and hold endpoint for 1.2s.`
            );
          }
        }
      }

      // STEP 3: ACTIVE_EXECUTION
      else if (currentStage === 'ACTIVE_EXECUTION' && baselineRef.current) {
        const currentBaseline = baselineRef.current;

        // Auto-recalibration trigger 1: Lost Head-to-Hip framing persistently (> 2.5s)
        if (!snapshot.framing.headToHipVisible || !snapshot.framing.bilateralMidpointsValid) {
          if (outOfFrameStartRef.current === null) {
            outOfFrameStartRef.current = timestampMs;
          } else if (timestampMs - outOfFrameStartRef.current > OUT_OF_FRAME_RECALIBRATE_MS) {
            resetAll('Auto-recalibration triggered: Head-to-Hip visibility was lost.');
            return;
          }
        } else {
          outOfFrameStartRef.current = null;
        }

        // Auto-recalibration trigger 2: Extreme persistent scale drift (> 25% for > 2s)
        const scaleShift =
          Math.abs(snapshot.trunkLengthPx - currentBaseline.trunkLengthNeutralPx) /
          currentBaseline.trunkLengthNeutralPx;
        if (scaleShift > 0.25) {
          if (scaleDriftStartRef.current === null) {
            scaleDriftStartRef.current = timestampMs;
          } else if (timestampMs - scaleDriftStartRef.current > SCALE_DRIFT_RECALIBRATE_MS) {
            resetAll(
              'Auto-recalibration triggered: camera distance changed significantly (>25%).'
            );
            return;
          }
        } else {
          scaleDriftStartRef.current = null;
        }

        // Auto-recalibration trigger 3: Side-view facing direction flip (> 1s)
        if (
          moduleConfig.viewMode === 'SIDE_VIEW' &&
          snapshot.facingSign !== currentBaseline.facingSign
        ) {
          if (facingFlipStartRef.current === null) {
            facingFlipStartRef.current = timestampMs;
          } else if (timestampMs - facingFlipStartRef.current > FACING_FLIP_RECALIBRATE_MS) {
            resetAll('Auto-recalibration triggered: facing direction changed.');
            return;
          }
        } else {
          facingFlipStartRef.current = null;
        }

        const evalResult = moduleConfig.evaluate(
          snapshot,
          currentBaseline,
          activeSideRef.current
        );
        evaluation = evalResult;
        setLatestEvaluation(evalResult);
        primaryMetric = evalResult.displayValue;

        // Compute instantaneous velocity
        if (prevMetricRef.current) {
          const dtSec = Math.max(
            0.008,
            (timestampMs - prevMetricRef.current.timestampMs) / 1000
          );
          velocityPerSec =
            Math.abs(evalResult.displayValue - prevMetricRef.current.value) / dtSec;
        }
        prevMetricRef.current = {
          value: evalResult.displayValue,
          timestampMs,
        };

        // For bilateral tests, wait for subject to briefly pass back near neutral before capturing second side
        if (awaitingReturnToNeutralRef.current) {
          if (evalResult.displayValue < moduleConfig.dwellConfig.minExcursionToLock * 0.65) {
            awaitingReturnToNeutralRef.current = false;
            setStatusBanner(
              `Now perform ${activeSideRef.current} ${moduleConfig.shortName} and hold endpoint steadily.`
            );
          } else {
            dwellWindowRef.current = [];
            setDwellProgress(0);
            setStatusBanner(
              `Return head to neutral center, then perform ${activeSideRef.current} ${moduleConfig.shortName}.`
            );
          }
        } else {
          const { durationMs, maxVariance, maxVelocityPerSec, minExcursionToLock } =
            moduleConfig.dwellConfig;

          const velocityOk =
            maxVelocityPerSec === undefined || velocityPerSec <= maxVelocityPerSec;
          const excursionOk = evalResult.displayValue >= minExcursionToLock;

          if (!evalResult.isValidFrame) {
            // Active guardrail violation pauses/resets endpoint dwell lock
            dwellWindowRef.current = [];
            dwellProg = 0;
            setDwellProgress(0);
            setStatusBanner(`Guardrail active: ${evalResult.guardrails[0]?.message ?? ''}`);
          } else if (!velocityOk) {
            dwellWindowRef.current = [];
            dwellProg = 0;
            setDwellProgress(0);
            setStatusBanner('Move slowly and smoothly — velocity exceeded 120°/s');
          } else if (!excursionOk) {
            dwellWindowRef.current = [];
            dwellProg = 0;
            setDwellProgress(0);
            setStatusBanner(
              moduleConfig.bilateral
                ? `Perform ${activeSideRef.current} ${moduleConfig.shortName} smoothly to your endpoint`
                : `Move smoothly into ${moduleConfig.shortName} and hold your endpoint`
            );
          } else {
            // Accumulate dwell samples
            const window = dwellWindowRef.current;
            window.push({ timestampMs, value: evalResult.displayValue });

            // Trim samples older than durationMs
            while (window.length > 0 && timestampMs - window[0].timestampMs > durationMs + 150) {
              window.shift();
            }

            // Compute variance (range = max - min) across current dwell window
            let minV = Infinity;
            let maxV = -Infinity;
            let sumV = 0;
            for (let i = 0; i < window.length; i++) {
              const v = window[i].value;
              if (v < minV) minV = v;
              if (v > maxV) maxV = v;
              sumV += v;
            }
            dwellVar = window.length >= 2 ? maxV - minV : 0;

            if (dwellVar > maxVariance) {
              // Keep only most recent sample to restart steady hold smoothly
              dwellWindowRef.current = [window[window.length - 1]];
              dwellProg = 0;
              setDwellProgress(0);
              setStatusBanner('Hold your endpoint steadily without bobbing…');
            } else {
              const spanMs =
                window.length >= 2
                  ? window[window.length - 1].timestampMs - window[0].timestampMs
                  : 0;
              dwellProg = Math.min(1, spanMs / durationMs);
              setDwellProgress(dwellProg);
              setStatusBanner(
                `Endpoint steady — locking in ${Math.max(
                  0,
                  (durationMs - spanMs) / 1000
                ).toFixed(1)}s…`
              );

              if (spanMs >= durationMs && window.length >= 5) {
                const lockedMean = Number((sumV / window.length).toFixed(1));
                const lockedTier = moduleConfig.classifyTier(lockedMean);

                if (moduleConfig.bilateral) {
                  const side = activeSideRef.current;
                  const updatedBilateral = {
                    ...bilateralRef.current,
                    [side]: {
                      value: lockedMean,
                      tier: lockedTier,
                      lockedAt: Date.now(),
                    },
                  };
                  bilateralRef.current = updatedBilateral;
                  setBilateralProgress(updatedBilateral);
                  dwellWindowRef.current = [];
                  setDwellProgress(0);

                  const otherSide: BilateralSide = side === 'LEFT' ? 'RIGHT' : 'LEFT';
                  if (!updatedBilateral[otherSide]) {
                    activeSideRef.current = otherSide;
                    awaitingReturnToNeutralRef.current = true;
                    setActiveSide(otherSide);
                    setStatusBanner(
                      `${side} locked (${lockedMean}°). Return to neutral, then perform ${otherSide}.`
                    );
                  } else {
                    const leftVal = updatedBilateral.LEFT!.value;
                    const rightVal = updatedBilateral.RIGHT!.value;
                    const result: ModuleAssessmentResult = {
                      exerciseId: moduleConfig.id,
                      completedAt: Date.now(),
                      unit: moduleConfig.unit,
                      overallTier: worstTier(
                        updatedBilateral.LEFT!.tier,
                        updatedBilateral.RIGHT!.tier
                      ),
                      bilateralValues: updatedBilateral,
                      peakValue: Math.min(leftVal, rightVal),
                      baseline: currentBaseline,
                    };
                    stageRef.current = 'ENDPOINT_LOCKED';
                    setStage('ENDPOINT_LOCKED');
                    setLockedResult(result);
                    setStatusBanner('Bilateral assessment locked.');
                    onModuleCompleteRef.current?.(result);
                  }
                } else {
                  const result: ModuleAssessmentResult = {
                    exerciseId: moduleConfig.id,
                    completedAt: Date.now(),
                    unit: moduleConfig.unit,
                    overallTier: lockedTier,
                    singleValue: lockedMean,
                    peakValue: lockedMean,
                    baseline: currentBaseline,
                  };
                  stageRef.current = 'ENDPOINT_LOCKED';
                  setStage('ENDPOINT_LOCKED');
                  setLockedResult(result);
                  setDwellProgress(1);
                  setStatusBanner('Endpoint locked & classified.');
                  onModuleCompleteRef.current?.(result);
                }
              }
            }
          }
        }
      }

      // STEP 4: ENDPOINT_LOCKED — still update live skeleton telemetry gently without overwriting result
      else if (currentStage === 'ENDPOINT_LOCKED' && baselineRef.current) {
        const evalResult = moduleConfig.evaluate(
          snapshot,
          baselineRef.current,
          activeSideRef.current
        );
        evaluation = evalResult;
        primaryMetric = evalResult.displayValue;
      }

      const activeBaseline = baselineRef.current;
      setTelemetry({
        fps,
        inferenceMs: Number(inferenceMs.toFixed(1)),
        stage: stageRef.current,
        viewMode: moduleConfig.viewMode,
        facingSign: activeBaseline?.facingSign ?? snapshot.facingSign,
        upperBodyCm: Number((activeBaseline?.upperBodyCm ?? subjectHeightCm * 0.48).toFixed(1)),
        headToHipPx: Number(snapshot.headToHipHeightPx.toFixed(1)),
        pxToCm: Number((activeBaseline?.pxToCm ?? 0).toFixed(4)),
        videoWidth,
        videoHeight,
        trunkAngleDeg: Number(snapshot.trunkAngleDeg.toFixed(1)),
        neckAngleDeg: Number(snapshot.neckAngleDeg.toFixed(1)),
        relativeAngleDeg: Number(snapshot.relativeAngleDeg.toFixed(1)),
        trunkLengthPx: Number(snapshot.trunkLengthPx.toFixed(1)),
        neckLengthPx: Number(snapshot.neckLengthPx.toFixed(1)),
        shoulderXSpreadRatio: Number(
          (snapshot.shoulderXSpreadPx / snapshot.trunkLengthPx).toFixed(3)
        ),
        primaryMetric: Number(primaryMetric.toFixed(1)),
        metricUnit: moduleConfig.unit,
        angularVelocityPerSec: Number(velocityPerSec.toFixed(1)),
        dwellProgress: Number(dwellProg.toFixed(2)),
        dwellVariance: Number(dwellVar.toFixed(2)),
        nearEarVisibility: Number(snapshot.earNear.visibility.toFixed(2)),
        nearHipVisibility: Number(snapshot.nearHipVisibility.toFixed(2)),
        farEarOcclusionClamped: snapshot.farEarOcclusionClamped,
        usedShoulderFallback: snapshot.framing.usedShoulderFallback,
        usedHipFallback: snapshot.framing.usedHipFallback,
        usedEyeFallbackForHead: snapshot.usedEyeFallbackForHead,
        activeGuardrails: evaluation?.guardrails ?? [],
        extra: evaluation?.extraTelemetry ?? {},
      });
    },
    [moduleConfig, subjectHeightCm, autoAdvanceAlignment, resetAll]
  );

  const engineState: AssessmentEngineState = {
    stage,
    activeSide,
    calibrationProgress,
    calibrationRemainingSec,
    alignmentHoldProgress,
    dwellProgress,
    baseline,
    latestSnapshot,
    latestEvaluation,
    bilateralProgress,
    lockedResult,
    telemetry,
    statusBanner,
    autoRecalibrationNotice,
  };

  return {
    state: engineState,
    processFrame,
    startCalibration,
    resetAll,
    retestWithSameBaseline,
    selectBilateralSide,
  };
}
