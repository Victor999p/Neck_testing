import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Info,
  Ruler,
  Shield,
} from 'lucide-react';
import {
  ExerciseId,
  ExerciseModuleConfig,
  ModuleAssessmentResult,
} from '../types/assessment';
import { EXERCISE_MODULES } from '../modules/exercises';
import { useAssessmentEngine } from '../hooks/useAssessmentEngine';
import { PoseDetectionFrame, usePoseLandmarker } from '../hooks/usePoseLandmarker';
import {
  DEFAULT_SIMULATION_CONTROLS,
  SimulationControls,
  generateSimulatedLandmarks,
} from '../utils/poseSimulator';
import { LiveCameraOverlay } from './LiveCameraOverlay';
import { GuardrailBanner } from './GuardrailBanner';
import { RedPrescriptionCard } from './RedPrescriptionCard';
import { DebugTelemetryPanel } from './DebugTelemetryPanel';

interface ModuleWorkspaceProps {
  moduleConfig: ExerciseModuleConfig;
  subjectHeightCm: number;
  onSubjectHeightChange: (cm: number) => void;
  results: Partial<Record<ExerciseId, ModuleAssessmentResult>>;
  onModuleComplete: (result: ModuleAssessmentResult) => void;
  onSelectExercise: (id: ExerciseId) => void;
  onBackToDashboard: () => void;
}

export const ModuleWorkspace: React.FC<ModuleWorkspaceProps> = ({
  moduleConfig,
  subjectHeightCm,
  onSubjectHeightChange,
  results,
  onModuleComplete,
  onSelectExercise,
  onBackToDashboard,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [debugOpen, setDebugOpen] = useState(false);
  const [simulation, setSimulation] = useState<SimulationControls>(
    DEFAULT_SIMULATION_CONTROLS
  );
  const simulationRef = useRef(simulation);

  useEffect(() => {
    simulationRef.current = simulation;
  }, [simulation]);

  // Reset simulation excursion/cheats whenever switching exercises (keep enabled state)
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
    (frame: PoseDetectionFrame) => {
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
      onFrame: handleWebcamFrame,
    });

  // 30 fps synthetic simulation loop when Demo Simulator is toggled ON
  useEffect(() => {
    if (!simulation.enabled) return;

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
  }, [simulation.enabled, moduleConfig.id, moduleConfig.viewMode, subjectHeightCm, processFrame]);

  const handleUpdateSimulation = useCallback(
    (patch: Partial<SimulationControls>) => {
      setSimulation((prev) => ({ ...prev, ...patch }));
    },
    []
  );

  const activeResult = engineState.lockedResult;

  return (
    <div className="workspace">
      {/* Header Navigation Bar */}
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
          <label className="inline-height-control" title="Subject height for pxToCm calibration">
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

      {/* Independent Quick Module Switcher Strip */}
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

      {/* Main Split Clinical Workspace */}
      <div className="workspace-grid">
        <div className="workspace-main">
          <LiveCameraOverlay
            videoRef={videoRef}
            moduleConfig={moduleConfig}
            engineState={engineState}
            modelStatus={modelStatus}
            cameraStatus={cameraStatus}
            errorMessage={errorMessage}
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
          />
        </div>

        <aside className="workspace-sidebar">
          {activeResult ? (
            <RedPrescriptionCard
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
                  <h3>Clinical Cut-Offs</h3>
                </div>
                <div className="cutoff-table">
                  <div className="cutoff-row cutoff-row--green">
                    <span>Green (Normal)</span>
                    <strong>{moduleConfig.cutoffs.greenLabel}</strong>
                  </div>
                  <div className="cutoff-row cutoff-row--yellow">
                    <span>Yellow (Mild Restriction)</span>
                    <strong>{moduleConfig.cutoffs.yellowLabel}</strong>
                  </div>
                  <div className="cutoff-row cutoff-row--red">
                    <span>Red (Actionable Deficit)</span>
                    <strong>{moduleConfig.cutoffs.redLabel}</strong>
                  </div>
                </div>
                <p className="protocol-footnote">
                  Targeted exercise prescriptions display automatically when a locked
                  assessment scores <strong>Red</strong>.
                </p>
              </div>

              <div className="protocol-section">
                <div className="protocol-section__head">
                  <Shield size={16} className="text-amber" />
                  <h3>Endpoint Lock Gate</h3>
                </div>
                <p className="protocol-text protocol-text--sm">
                  Hold steady at your comfortable maximum for{' '}
                  <strong>{(moduleConfig.dwellConfig.durationMs / 1000).toFixed(1)}s</strong>{' '}
                  with variance &lt;{' '}
                  <strong>
                    {moduleConfig.dwellConfig.maxVariance}
                    {moduleConfig.unit === 'deg' ? '°' : ' cm'}
                  </strong>
                  {moduleConfig.dwellConfig.maxVelocityPerSec
                    ? ` and velocity ≤ ${moduleConfig.dwellConfig.maxVelocityPerSec}°/s`
                    : ''}
                  , while satisfying all anti-cheating guardrails.
                </p>
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
