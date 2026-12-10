import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Info,
  Ruler,
  Shield,
} from 'lucide-react';
import {
  DEFAULT_IDLE_TIMEOUT_MS,
  IDLE_TIMEOUT_OPTIONS,
} from '../constants/assessment.js';
import { EXERCISE_MODULES } from '../modules/exercises/index.js';
import { useAssessmentEngine } from '../hooks/useAssessmentEngine.js';
import { useIdleCameraGuard } from '../hooks/useIdleCameraGuard.js';
import { usePoseLandmarker } from '../hooks/usePoseLandmarker.js';
import {
  DEFAULT_SIMULATION_CONTROLS,
  generateSimulatedLandmarks,
} from '../utils/poseSimulator.js';
import { LiveCameraOverlay } from './LiveCameraOverlay.jsx';
import { GuardrailBanner } from './GuardrailBanner.jsx';
import { OutcomeSummaryCard } from './OutcomeSummaryCard.jsx';
import { DebugTelemetryPanel } from './DebugTelemetryPanel.jsx';

export function ModuleWorkspace({
  moduleConfig,
  subjectHeightCm,
  onSubjectHeightChange,
  results,
  onModuleComplete,
  onSelectExercise,
  onBackToDashboard,
}) {
  const videoRef = useRef(null);
  const [debugOpen, setDebugOpen] = useState(false);
  const [simulation, setSimulation] = useState(DEFAULT_SIMULATION_CONTROLS);
  const [idleTimeoutMs, setIdleTimeoutMs] = useState(DEFAULT_IDLE_TIMEOUT_MS);
  const simulationRef = useRef(simulation);

  const {
    isIdlePaused,
    isTabHidden,
    idleRemainingSec,
    resumeFromIdle,
  } = useIdleCameraGuard({
    timeoutMs: idleTimeoutMs,
    activeModuleKey: moduleConfig.id,
    enabled: true,
  });

  useEffect(() => {
    simulationRef.current = simulation;
  }, [simulation]);

  useEffect(() => {
    setSimulation((prev) => ({
      ...DEFAULT_SIMULATION_CONTROLS,
      enabled: prev.enabled,
    }));
  }, [moduleConfig.id]);

  const {
    state: engineState,
    processFrame,
    startCalibration,
    resetAll,
    retestWithSameBaseline,
    selectBilateralSide,
  } = useAssessmentEngine({
    moduleConfig,
    subjectHeightCm,
    autoAdvanceAlignment: true,
    onModuleComplete,
  });

  const handleWebcamFrame = useCallback(
    (frame) => {
      if (simulationRef.current.enabled) return;
      processFrame(
        frame.landmarks,
        frame.videoWidth,
        frame.videoHeight,
        frame.timestampMs,
        frame.fps,
        frame.inferenceMs
      );
    },
    [processFrame]
  );

  const { modelStatus, cameraStatus, delegate, errorMessage, retryCamera } =
    usePoseLandmarker({
      videoRef,
      enabled: !simulation.enabled,
      idlePaused: isIdlePaused,
      tabHidden: isTabHidden,
      onFrame: handleWebcamFrame,
    });

  useEffect(() => {
    if (!simulation.enabled || isIdlePaused || isTabHidden) return;

    const timer = window.setInterval(() => {
      const now = performance.now();
      const t0 = performance.now();
      const landmarks = generateSimulatedLandmarks(
        moduleConfig.id,
        moduleConfig.viewMode,
        simulationRef.current,
        subjectHeightCm,
        1280,
        720
      );
      const dt = performance.now() - t0;
      processFrame(landmarks, 1280, 720, now, 30, dt);
    }, 33);

    return () => window.clearInterval(timer);
  }, [
    simulation.enabled,
    isIdlePaused,
    isTabHidden,
    moduleConfig.id,
    moduleConfig.viewMode,
    subjectHeightCm,
    processFrame,
  ]);

  const handleUpdateSimulation = useCallback((patch) => {
    setSimulation((prev) => ({ ...prev, ...patch }));
  }, []);

  const activeResult = engineState.lockedResult;

  return (
    <div className="workspace">
      <header className="workspace-header">
        <div className="workspace-header__left">
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={onBackToDashboard}
          >
            <ArrowLeft size={15} />
            <span>All Modules</span>
          </button>
          <div className="workspace-title-block">
            <span className="module-code">Module {moduleConfig.code}</span>
            <h1>{moduleConfig.name}</h1>
          </div>
        </div>

        <div className="workspace-header__right">
          <label
            className="inline-timeout-control"
            title="Auto-stop webcam and pause inference after webpage inactivity"
          >
            <Clock size={14} className="text-sky" />
            <span>Auto-stop:</span>
            <select
              aria-label="Idle camera auto-stop timeout"
              value={idleTimeoutMs}
              onChange={(e) => setIdleTimeoutMs(Number(e.target.value))}
            >
              {IDLE_TIMEOUT_OPTIONS.map((opt) => (
                <option key={opt.ms} value={opt.ms}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <label className="inline-height-control" title="Subject height for Head-to-Hip pxToCm calibration">
            <Ruler size={14} className="text-sky" />
            <input
              type="number"
              min={120}
              max={230}
              value={subjectHeightCm}
              onChange={(e) => {
                const n = Number(e.target.value);
                if (!Number.isNaN(n)) {
                  onSubjectHeightChange(Math.max(120, Math.min(230, n)));
                }
              }}
            />
            <span>cm</span>
          </label>
        </div>
      </header>

      <nav className="module-switcher" aria-label="Independent exercise modules">
        {EXERCISE_MODULES.map((m) => {
          const res = results[m.id];
          const active = m.id === moduleConfig.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => onSelectExercise(m.id)}
              className={`switcher-pill ${active ? 'switcher-pill--active' : ''}`}
            >
              <span className="switcher-pill__code">{m.code}</span>
              <span>{m.shortName}</span>
              {res && (
                <span
                  className={`switcher-dot switcher-dot--${res.overallTier.toLowerCase()}`}
                  title={`${res.overallTier} tier`}
                />
              )}
            </button>
          );
        })}
      </nav>

      <div className="workspace-grid">
        <div className="workspace-main">
          <LiveCameraOverlay
            videoRef={videoRef}
            moduleConfig={moduleConfig}
            engineState={engineState}
            modelStatus={modelStatus}
            cameraStatus={cameraStatus}
            errorMessage={errorMessage}
            idlePaused={isIdlePaused}
            tabHidden={isTabHidden}
            idleRemainingSec={idleRemainingSec}
            onResumeCamera={resumeFromIdle}
            simulation={simulation}
            onUpdateSimulation={handleUpdateSimulation}
            onStartCalibration={startCalibration}
            onReset={() => resetAll()}
            onRetryCamera={retryCamera}
            onSelectBilateralSide={selectBilateralSide}
          />

          <GuardrailBanner
            stage={engineState.stage}
            guardrails={engineState.latestEvaluation?.guardrails ?? []}
            statusBanner={engineState.statusBanner}
            autoRecalibrationNotice={engineState.autoRecalibrationNotice}
            onDismissNotice={() => resetAll()}
          />

          <DebugTelemetryPanel
            open={debugOpen}
            onToggle={() => setDebugOpen((v) => !v)}
            telemetry={engineState.telemetry}
            delegate={delegate}
            simulationEnabled={simulation.enabled}
            idlePaused={isIdlePaused}
            tabHidden={isTabHidden}
            idleRemainingSec={idleRemainingSec}
          />
        </div>

        <aside className="workspace-sidebar">
          {activeResult ? (
            <OutcomeSummaryCard
              moduleConfig={moduleConfig}
              result={activeResult}
              onRetest={() => {
                if (simulation.enabled) {
                  handleUpdateSimulation({ excursion: 0 });
                }
                retestWithSameBaseline();
              }}
              onRecalibrate={() => {
                if (simulation.enabled) {
                  handleUpdateSimulation({ excursion: 0 });
                }
                resetAll();
              }}
              onBackToDashboard={onBackToDashboard}
            />
          ) : (
            <div className="protocol-card">
              <div className="protocol-section">
                <div className="protocol-section__head">
                  <Info size={16} className="text-sky" />
                  <h3>Movement Instruction</h3>
                </div>
                <p className="protocol-text">{moduleConfig.instruction}</p>
              </div>

              <div className="protocol-section">
                <div className="protocol-section__head">
                  <CheckCircle2 size={16} className="text-emerald" />
                  <h3>4-Step SOP Setup</h3>
                </div>
                <ul className="protocol-list">
                  {moduleConfig.setupCues.map((cue) => (
                    <li key={cue}>{cue}</li>
                  ))}
                </ul>
              </div>

              <div className="protocol-section">
                <div className="protocol-section__head">
                  <Shield size={16} className="text-sky" />
                  <h3>ROM Classification Cut-Offs</h3>
                </div>
                <div className="cutoff-table">
                  {moduleConfig.sideCutoffs ? (
                    (moduleConfig.sides ?? []).map((side) => {
                      const c = moduleConfig.sideCutoffs[side];
                      const label = moduleConfig.sideLabels?.[side] ?? side;
                      return (
                        <div key={side} className="cutoff-phase-group">
                          <span className="cutoff-phase-title">{label}</span>
                          <div className="cutoff-row cutoff-row--green">
                            <span>Green Tier</span>
                            <strong>{c.greenLabel}</strong>
                          </div>
                          <div className="cutoff-row cutoff-row--yellow">
                            <span>Yellow Tier</span>
                            <strong>{c.yellowLabel}</strong>
                          </div>
                          <div className="cutoff-row cutoff-row--red">
                            <span>Red Tier</span>
                            <strong>{c.redLabel}</strong>
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <>
                      <div className="cutoff-row cutoff-row--green">
                        <span>Green Tier</span>
                        <strong>{moduleConfig.cutoffs.greenLabel}</strong>
                      </div>
                      <div className="cutoff-row cutoff-row--yellow">
                        <span>Yellow Tier</span>
                        <strong>{moduleConfig.cutoffs.yellowLabel}</strong>
                      </div>
                      <div className="cutoff-row cutoff-row--red">
                        <span>Red Tier</span>
                        <strong>{moduleConfig.cutoffs.redLabel}</strong>
                      </div>
                    </>
                  )}
                </div>
              </div>

              <div className="protocol-section">
                <div className="protocol-section__head">
                  <Shield size={16} className="text-amber" />
                  <h3>Endpoint Lock Gate</h3>
                </div>
                <p className="protocol-text protocol-text--sm">
                  Hold steady at maximum excursion for{' '}
                  <strong>{(moduleConfig.dwellConfig.durationMs / 1000).toFixed(1)}s</strong>{' '}
                  with variance &lt;{' '}
                  <strong>
                    {moduleConfig.dwellConfig.maxVariance}
                    {moduleConfig.unit === 'deg' ? '°' : ' cm'}
                  </strong>
                  {moduleConfig.dwellConfig.maxVelocityPerSec
                    ? ` and velocity ≤ ${moduleConfig.dwellConfig.maxVelocityPerSec}°/s`
                    : ''}
                  , with zero active anti-cheating guardrail flags.
                </p>
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
