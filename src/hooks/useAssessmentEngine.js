import { useCallback, useEffect, useRef, useState } from 'react';
import {
  LandmarkOneEuroFilter,
  buildNeutralBaseline,
  computeKinematicsSnapshot,
} from '../utils/kinematics.js';

const CALIBRATION_DURATION_MS = 3000;
const AUTO_ALIGN_HOLD_MS = 1000;
const OUT_OF_FRAME_RECALIBRATE_MS = 2500;
const SCALE_DRIFT_RECALIBRATE_MS = 2000;
const FACING_FLIP_RECALIBRATE_MS = 1000;

function worstTier(tiers) {
  const rank = { RED: 3, YELLOW: 2, GREEN: 1 };
  let worst = 'GREEN';
  for (const t of tiers) {
    if (t && (rank[t] ?? 0) > rank[worst]) {
      worst = t;
    }
  }
  return worst;
}

export function useAssessmentEngine({
  moduleConfig,
  subjectHeightCm,
  autoAdvanceAlignment = true,
  onModuleComplete,
}) {
  const initialSides = moduleConfig.sides ?? ['LEFT', 'RIGHT'];
  const firstSideRef = useRef(initialSides[0]);
  firstSideRef.current = (moduleConfig.sides ?? ['LEFT', 'RIGHT'])[0];

  const [stage, setStage] = useState('IDLE_ALIGNMENT');
  const [activeSide, setActiveSide] = useState(initialSides[0]);
  const [calibrationProgress, setCalibrationProgress] = useState(0);
  const [calibrationRemainingSec, setCalibrationRemainingSec] = useState(3.0);
  const [alignmentHoldProgress, setAlignmentHoldProgress] = useState(0);
  const [dwellProgress, setDwellProgress] = useState(0);
  const [baseline, setBaseline] = useState(null);
  const [latestSnapshot, setLatestSnapshot] = useState(null);
  const [latestEvaluation, setLatestEvaluation] = useState(null);
  const [bilateralProgress, setBilateralProgress] = useState({});
  const [lockedResult, setLockedResult] = useState(null);
  const [telemetry, setTelemetry] = useState(null);
  const [statusBanner, setStatusBanner] = useState(null);
  const [autoRecalibrationNotice, setAutoRecalibrationNotice] = useState(null);

  const stageRef = useRef('IDLE_ALIGNMENT');
  const activeSideRef = useRef(initialSides[0]);
  const baselineRef = useRef(null);
  const bilateralRef = useRef({});
  const smootherRef = useRef(new LandmarkOneEuroFilter());
  const calibrationStartRef = useRef(null);
  const calibrationSamplesRef = useRef([]);
  const alignStartRef = useRef(null);
  const dwellWindowRef = useRef([]);
  const prevMetricRef = useRef(null);
  const outOfFrameStartRef = useRef(null);
  const scaleDriftStartRef = useRef(null);
  const facingFlipStartRef = useRef(null);
  const awaitingReturnToNeutralRef = useRef(false);

  const onModuleCompleteRef = useRef(onModuleComplete);
  useEffect(() => {
    onModuleCompleteRef.current = onModuleComplete;
  }, [onModuleComplete]);

  const resetAll = useCallback((notice) => {
    const defaultSide = firstSideRef.current;
    smootherRef.current.reset();
    stageRef.current = 'IDLE_ALIGNMENT';
    activeSideRef.current = defaultSide;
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
    setActiveSide(defaultSide);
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
    setStatusBanner('Hold neutral upright posture for 3 seconds…');
  }, []);

  const selectBilateralSide = useCallback(
    (side) => {
      if (!moduleConfig.bilateral) return;
      const validSides = moduleConfig.sides ?? ['LEFT', 'RIGHT'];
      if (!validSides.includes(side)) return;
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
    },
    [moduleConfig.bilateral, moduleConfig.sides]
  );

  const retestWithSameBaseline = useCallback(() => {
    if (!baselineRef.current) {
      resetAll();
      return;
    }
    const defaultSide = firstSideRef.current;
    stageRef.current = 'ACTIVE_EXECUTION';
    activeSideRef.current = defaultSide;
    bilateralRef.current = {};
    dwellWindowRef.current = [];
    awaitingReturnToNeutralRef.current = false;

    setStage('ACTIVE_EXECUTION');
    setActiveSide(defaultSide);
    setBilateralProgress({});
    setLockedResult(null);
    setDwellProgress(0);
    setStatusBanner(null);
  }, [resetAll]);

  const processFrame = useCallback(
    (rawLandmarks, videoWidth, videoHeight, timestampMs, fps, inferenceMs) => {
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

      let primaryMetric = 0;
      let velocityPerSec = 0;
      let dwellVar = 0;
      let dwellProg = 0;
      let evaluation = null;

      // STEP 1: IDLE_ALIGNMENT
      if (currentStage === 'IDLE_ALIGNMENT') {
        if (snapshot.framing.ready) {
          if (alignStartRef.current === null) {
            alignStartRef.current = timestampMs;
          }
          const heldMs = timestampMs - alignStartRef.current;
          setAlignmentHoldProgress(Math.min(1, heldMs / AUTO_ALIGN_HOLD_MS));
          setStatusBanner('Head-to-Hip alignment verified — starting neutral calibration…');

          if (autoAdvanceAlignment && heldMs >= AUTO_ALIGN_HOLD_MS) {
            stageRef.current = 'CALIBRATING_NEUTRAL';
            calibrationStartRef.current = timestampMs;
            calibrationSamplesRef.current = [snapshot];
            setStage('CALIBRATING_NEUTRAL');
            setCalibrationProgress(0);
            setCalibrationRemainingSec(3.0);
            setAutoRecalibrationNotice(null);
            setStatusBanner('Hold neutral upright posture (3.0s)…');
          }
        } else {
          alignStartRef.current = null;
          setAlignmentHoldProgress(0);
          setStatusBanner(snapshot.framing.issues[0] ?? 'Align Head-to-Hip in frame');
        }
      }

      // STEP 2: CALIBRATING_NEUTRAL (3-second baseline capture)
      else if (currentStage === 'CALIBRATING_NEUTRAL') {
        if (!snapshot.framing.ready) {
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

          if (elapsed >= CALIBRATION_DURATION_MS && calibrationSamplesRef.current.length >= 20) {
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
            const activeLabel =
              moduleConfig.sideLabels?.[activeSideRef.current] ?? activeSideRef.current;
            setStatusBanner(
              moduleConfig.bilateral
                ? `Calibration locked. Perform ${activeLabel} and hold steady.`
                : `Calibration locked. Perform ${moduleConfig.shortName} and hold endpoint for 1.2s.`
            );
          }
        }
      }

      // STEP 3: ACTIVE_EXECUTION
      else if (currentStage === 'ACTIVE_EXECUTION' && baselineRef.current) {
        const currentBaseline = baselineRef.current;

        // Auto-recalibration 1: Head-to-Hip visibility lost (> 2.5s)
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

        // Auto-recalibration 2: Persistent extreme scale drift (> 25% for > 2s)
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

        // Auto-recalibration 3: Side-view facing direction flip (> 1s)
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

        if (awaitingReturnToNeutralRef.current) {
          const activeLabel =
            moduleConfig.sideLabels?.[activeSideRef.current] ?? activeSideRef.current;
          if (evalResult.displayValue < moduleConfig.dwellConfig.minExcursionToLock * 0.65) {
            awaitingReturnToNeutralRef.current = false;
            setStatusBanner(
              `Now perform ${activeLabel} and hold endpoint steadily.`
            );
          } else {
            dwellWindowRef.current = [];
            setDwellProgress(0);
            setStatusBanner(
              `Return head to neutral center, then perform ${activeLabel}.`
            );
          }
        } else {
          const { durationMs, maxVariance, maxVelocityPerSec, minExcursionToLock } =
            moduleConfig.dwellConfig;

          const velocityOk =
            maxVelocityPerSec === undefined || velocityPerSec <= maxVelocityPerSec;
          const excursionOk = evalResult.displayValue >= minExcursionToLock;

          if (!evalResult.isValidFrame) {
            dwellWindowRef.current = [];
            dwellProg = 0;
            setDwellProgress(0);
            setStatusBanner(`Guardrail active: ${evalResult.guardrails[0]?.message ?? ''}`);
          } else if (!velocityOk) {
            dwellWindowRef.current = [];
            dwellProg = 0;
            setDwellProgress(0);
            setStatusBanner('Move smoothly — angular velocity exceeded 120°/s');
          } else if (!excursionOk) {
            dwellWindowRef.current = [];
            dwellProg = 0;
            setDwellProgress(0);
            const activeLabel =
              moduleConfig.sideLabels?.[activeSideRef.current] ?? activeSideRef.current;
            setStatusBanner(
              moduleConfig.bilateral
                ? `Perform ${activeLabel} smoothly to your endpoint`
                : `Move smoothly into ${moduleConfig.shortName} and hold your endpoint`
            );
          } else {
            const window = dwellWindowRef.current;
            window.push({ timestampMs, value: evalResult.displayValue });

            while (window.length > 0 && timestampMs - window[0].timestampMs > durationMs + 150) {
              window.shift();
            }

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
              dwellWindowRef.current = [window[window.length - 1]];
              dwellProg = 0;
              setDwellProgress(0);
              setStatusBanner('Hold your endpoint steadily without drift…');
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
                const side = activeSideRef.current;
                const lockedTier = moduleConfig.classifyTier(lockedMean, side);
                const unitStr = moduleConfig.unit === 'deg' ? '°' : ' cm';

                if (moduleConfig.bilateral) {
                  const sides = moduleConfig.sides ?? ['LEFT', 'RIGHT'];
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

                  const nextSide = sides.find((s) => !updatedBilateral[s]);
                  if (nextSide) {
                    const sideLabel = moduleConfig.sideLabels?.[side] ?? side;
                    const nextLabel = moduleConfig.sideLabels?.[nextSide] ?? nextSide;
                    activeSideRef.current = nextSide;
                    awaitingReturnToNeutralRef.current = true;
                    setActiveSide(nextSide);
                    setStatusBanner(
                      `${sideLabel} locked (${lockedMean}${unitStr}). Return to neutral, then perform ${nextLabel}.`
                    );
                  } else {
                    const capturedValues = sides.map((s) => updatedBilateral[s].value);
                    const capturedTiers = sides.map((s) => updatedBilateral[s].tier);
                    const result = {
                      exerciseId: moduleConfig.id,
                      completedAt: Date.now(),
                      unit: moduleConfig.unit,
                      overallTier: worstTier(capturedTiers),
                      bilateralValues: updatedBilateral,
                      peakValue: Math.min(...capturedValues),
                      baseline: currentBaseline,
                    };
                    stageRef.current = 'ENDPOINT_LOCKED';
                    setStage('ENDPOINT_LOCKED');
                    setLockedResult(result);
                    setStatusBanner('Two-phase ROM assessment locked.');
                    onModuleCompleteRef.current?.(result);
                  }
                } else {
                  const result = {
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
                  setStatusBanner('Endpoint locked & scored.');
                  onModuleCompleteRef.current?.(result);
                }
              }
            }
          }
        }
      }

      // STEP 4: ENDPOINT_LOCKED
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
        activeSideProfile: snapshot.nearEarIndex === 7 ? 'LEFT' : 'RIGHT',
        rawAngleDeg: Number(snapshot.rawNeckGravityAngleDeg.toFixed(1)),
        theta0Deg: activeBaseline ? Number(activeBaseline.theta0Deg.toFixed(1)) : 0,
        deltaAngleDeg: activeBaseline
          ? Number(
              (snapshot.rawNeckGravityAngleDeg - activeBaseline.theta0Deg).toFixed(1)
            )
          : 0,
        nearEar: {
          x: Math.round(snapshot.nearEar.x),
          y: Math.round(snapshot.nearEar.y),
        },
        nearShoulder: {
          x: Math.round(snapshot.nearShoulder.x),
          y: Math.round(snapshot.nearShoulder.y),
        },
        nearHip: {
          x: Math.round(snapshot.nearHip.x),
          y: Math.round(snapshot.nearHip.y),
        },
        activeGuardrails: evaluation?.guardrails ?? [],
        extra: evaluation?.extraTelemetry ?? {},
      });
    },
    [moduleConfig, subjectHeightCm, autoAdvanceAlignment, resetAll]
  );

  return {
    state: {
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
    },
    processFrame,
    startCalibration,
    resetAll,
    retestWithSameBaseline,
    selectBilateralSide,
  };
}
