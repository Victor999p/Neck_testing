import React, { useEffect, useRef } from 'react';
import {
  Camera,
  CheckCircle2,
  CircleDashed,
  Loader2,
  Play,
  RotateCcw,
  SlidersHorizontal,
  VideoOff,
} from 'lucide-react';
import {
  BilateralSide,
  ExerciseModuleConfig,
  HighlightSegment,
  PoseLandmarkIndex as LM,
  SOPStage,
} from '../types/assessment';
import { AssessmentEngineState } from '../hooks/useAssessmentEngine';
import { CameraStatus, ModelStatus } from '../hooks/usePoseLandmarker';
import { SimulationControls } from '../utils/poseSimulator';

interface LiveCameraOverlayProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  moduleConfig: ExerciseModuleConfig;
  engineState: AssessmentEngineState;
  modelStatus: ModelStatus;
  cameraStatus: CameraStatus;
  errorMessage: string | null;
  simulation: SimulationControls;
  onUpdateSimulation: (patch: Partial<SimulationControls>) => void;
  onStartCalibration: () => void;
  onReset: () => void;
  onRetryCamera: () => void;
  onSelectBilateralSide: (side: BilateralSide) => void;
}

// Upper-body Head-to-Hip skeleton (ankles/legs not required for 1.0m–1.5m seated/standing capture)
const SKELETON_CONNECTIONS: Array<[number, number]> = [
  [LM.LEFT_EAR, LM.LEFT_EYE],
  [LM.RIGHT_EAR, LM.RIGHT_EYE],
  [LM.LEFT_EYE, LM.NOSE],
  [LM.RIGHT_EYE, LM.NOSE],
  [LM.LEFT_SHOULDER, LM.RIGHT_SHOULDER],
  [LM.LEFT_SHOULDER, LM.LEFT_HIP],
  [LM.RIGHT_SHOULDER, LM.RIGHT_HIP],
  [LM.LEFT_HIP, LM.RIGHT_HIP],
  [LM.LEFT_SHOULDER, LM.LEFT_ELBOW],
  [LM.LEFT_ELBOW, LM.LEFT_WRIST],
  [LM.RIGHT_SHOULDER, LM.RIGHT_ELBOW],
  [LM.RIGHT_ELBOW, LM.RIGHT_WRIST],
];

const SOP_STEPS: Array<{ stage: SOPStage; label: string }> = [
  { stage: 'IDLE_ALIGNMENT', label: '1. Align' },
  { stage: 'CALIBRATING_NEUTRAL', label: '2. Neutral (3s)' },
  { stage: 'ACTIVE_EXECUTION', label: '3. Execute' },
  { stage: 'ENDPOINT_LOCKED', label: '4. Locked' },
];

export const LiveCameraOverlay: React.FC<LiveCameraOverlayProps> = ({
  videoRef,
  moduleConfig,
  engineState,
  modelStatus,
  cameraStatus,
  errorMessage,
  simulation,
  onUpdateSimulation,
  onStartCalibration,
  onReset,
  onRetryCamera,
  onSelectBilateralSide,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Render full-body skeleton + biomechanical vectors + guardrail highlights onto Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const snap = engineState.latestSnapshot;
    const width = snap?.videoWidth ?? 1280;
    const height = snap?.videoHeight ?? 720;

    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }

    ctx.clearRect(0, 0, width, height);

    // Subtle dark clinical grid when in Simulation Mode
    if (simulation.enabled) {
      ctx.fillStyle = '#0a1220';
      ctx.fillRect(0, 0, width, height);

      ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
      ctx.lineWidth = 1;
      for (let x = 0; x < width; x += 64) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.stroke();
      }
      for (let y = 0; y < height; y += 64) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }
    }

    if (!snap) return;

    const pts = snap.landmarksPx;
    const violatedSegments = new Set<HighlightSegment>(
      (engineState.latestEvaluation?.guardrails ?? [])
        .map((g) => g.highlightSegment)
        .filter((s): s is HighlightSegment => Boolean(s))
    );

    // 1. Base skeleton connections
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const [aIdx, bIdx] of SKELETON_CONNECTIONS) {
      const a = pts[aIdx];
      const b = pts[bIdx];
      if (!a || !b || a.visibility < 0.3 || b.visibility < 0.3) continue;

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }

    // 2. Vertical plumb reference line through hipMid
    ctx.save();
    ctx.setLineDash([8, 8]);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.32)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(snap.hipMid.x, snap.hipMid.y + 40);
    ctx.lineTo(snap.hipMid.x, Math.max(20, snap.earNear.y - 90));
    ctx.stroke();
    ctx.restore();

    // 3. Primary clinical vectors
    const trunkAlert = violatedSegments.has('trunk') || violatedSegments.has('scale');
    const neckAlert = violatedSegments.has('neck');
    const shoulderAlert = violatedSegments.has('shoulders');
    const headAlert = violatedSegments.has('head');

    // Trunk vector: HipMid -> ShoulderMid
    ctx.strokeStyle = trunkAlert ? '#ef4444' : '#38bdf8';
    ctx.lineWidth = trunkAlert ? 6 : 5;
    ctx.beginPath();
    ctx.moveTo(snap.hipMid.x, snap.hipMid.y);
    ctx.lineTo(snap.shoulderMid.x, snap.shoulderMid.y);
    ctx.stroke();

    if (moduleConfig.viewMode === 'SIDE_VIEW') {
      // Neck vector: ShoulderMid -> EarNear
      ctx.strokeStyle = neckAlert ? '#ef4444' : '#10b981';
      ctx.lineWidth = neckAlert ? 6 : 5;
      ctx.beginPath();
      ctx.moveTo(snap.shoulderMid.x, snap.shoulderMid.y);
      ctx.lineTo(snap.earNear.x, snap.earNear.y);
      ctx.stroke();

      // Horizontal ruler for Protraction / Retraction (Nose to Near Shoulder X)
      if (moduleConfig.id === 'protraction' || moduleConfig.id === 'retraction') {
        const nose = pts[LM.NOSE];
        const shoulderNear = pts[snap.nearShoulderIndex];
        ctx.save();
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 3;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(shoulderNear.x, nose.y);
        ctx.lineTo(nose.x, nose.y);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(shoulderNear.x, shoulderNear.y);
        ctx.lineTo(shoulderNear.x, nose.y);
        ctx.stroke();
        ctx.restore();
      }
    } else {
      // Front view: Shoulder line + Ear/Eye line
      const ls = pts[LM.LEFT_SHOULDER];
      const rs = pts[LM.RIGHT_SHOULDER];
      ctx.strokeStyle = shoulderAlert ? '#ef4444' : '#38bdf8';
      ctx.lineWidth = shoulderAlert ? 6 : 4.5;
      ctx.beginPath();
      ctx.moveTo(ls.x, ls.y);
      ctx.lineTo(rs.x, rs.y);
      ctx.stroke();

      const hL = snap.usedEyeFallbackForHead ? pts[LM.LEFT_EYE] : pts[LM.LEFT_EAR];
      const hR = snap.usedEyeFallbackForHead ? pts[LM.RIGHT_EYE] : pts[LM.RIGHT_EAR];
      ctx.strokeStyle = headAlert ? '#ef4444' : '#10b981';
      ctx.lineWidth = headAlert ? 6 : 4.5;
      ctx.beginPath();
      ctx.moveTo(hL.x, hL.y);
      ctx.lineTo(hR.x, hR.y);
      ctx.stroke();

      // Axial Rotation nose-to-ear vectors
      if (moduleConfig.id === 'axialRotation') {
        const nose = pts[LM.NOSE];
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(nose.x, nose.y);
        ctx.lineTo(pts[LM.LEFT_EAR].x, pts[LM.LEFT_EAR].y);
        ctx.moveTo(nose.x, nose.y);
        ctx.lineTo(pts[LM.RIGHT_EAR].x, pts[LM.RIGHT_EAR].y);
        ctx.stroke();
      }
    }

    // 4. Key upper-body Head-to-Hip landmarks
    const keyJoints = [
      LM.NOSE,
      LM.LEFT_EYE,
      LM.RIGHT_EYE,
      LM.LEFT_EAR,
      LM.RIGHT_EAR,
      LM.LEFT_SHOULDER,
      LM.RIGHT_SHOULDER,
      LM.LEFT_HIP,
      LM.RIGHT_HIP,
    ];
    for (const idx of keyJoints) {
      const p = pts[idx];
      if (!p || p.visibility < 0.25) continue;
      ctx.fillStyle = idx === LM.NOSE ? '#f59e0b' : '#f8fafc';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, idx === snap.nearEarIndex ? 7 : 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Midpoint markers (ShoulderMid, HipMid)
    for (const mid of [snap.shoulderMid, snap.hipMid]) {
      ctx.fillStyle = '#38bdf8';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(mid.x, mid.y, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }, [engineState.latestSnapshot, engineState.latestEvaluation, moduleConfig, simulation.enabled]);

  const activeStepIdx = SOP_STEPS.findIndex((s) => s.stage === engineState.stage);
  const unitStr = moduleConfig.unit === 'deg' ? '°' : ' cm';
  const liveValue =
    engineState.stage === 'ENDPOINT_LOCKED' && engineState.lockedResult
      ? engineState.lockedResult.singleValue ?? engineState.lockedResult.peakValue
      : engineState.latestEvaluation?.displayValue ?? 0;
  const liveTier =
    engineState.stage === 'ENDPOINT_LOCKED' && engineState.lockedResult
      ? engineState.lockedResult.overallTier
      : engineState.latestEvaluation?.tier ?? null;

  const framing = engineState.latestSnapshot?.framing;

  // Slider bounds for simulation controls
  const simMax =
    moduleConfig.unit === 'cm'
      ? 10
      : moduleConfig.id === 'axialRotation'
      ? 85
      : 75;
  const simMin = moduleConfig.bilateral ? -simMax : 0;

  return (
    <div className="camera-shell">
      {/* Top SOP Stepper & Actions */}
      <div className="sop-bar">
        <div className="sop-steps">
          {SOP_STEPS.map((s, i) => {
            const done = i < activeStepIdx;
            const active = i === activeStepIdx;
            return (
              <div
                key={s.stage}
                className={`sop-step ${active ? 'sop-step--active' : ''} ${
                  done ? 'sop-step--done' : ''
                }`}
              >
                {done ? <CheckCircle2 size={14} /> : <CircleDashed size={14} />}
                <span>{s.label}</span>
              </div>
            );
          })}
        </div>

        <div className="sop-controls">
          <button
            type="button"
            className={`btn btn--sm ${simulation.enabled ? 'btn--accent' : 'btn--ghost'}`}
            onClick={() => onUpdateSimulation({ enabled: !simulation.enabled, excursion: 0 })}
          >
            <SlidersHorizontal size={14} />
            <span>{simulation.enabled ? 'Demo Simulator: ON' : 'Demo Simulator'}</span>
          </button>

          {engineState.stage === 'IDLE_ALIGNMENT' && (
            <button
              type="button"
              className="btn btn--sm btn--primary"
              onClick={onStartCalibration}
              disabled={!framing?.ready}
            >
              <Play size={14} />
              <span>Calibrate Now</span>
            </button>
          )}

          <button type="button" className="btn btn--sm btn--secondary" onClick={onReset}>
            <RotateCcw size={14} />
            <span>Reset SOP</span>
          </button>
        </div>
      </div>

      {/* Main 16:9 Live Camera + Canvas Stage */}
      <div className="viewport-stage">
        <video
          ref={videoRef}
          className={`viewport-video ${simulation.enabled ? 'viewport-video--hidden' : ''}`}
          playsInline
          muted
        />
        <canvas ref={canvasRef} className="viewport-canvas" />

        {/* Loading / Camera Error Overlay (when live webcam mode is active) */}
        {!simulation.enabled &&
          (modelStatus === 'loading' ||
            cameraStatus === 'starting' ||
            cameraStatus === 'denied' ||
            cameraStatus === 'error' ||
            modelStatus === 'error') && (
            <div className="viewport-status-overlay">
              {modelStatus === 'loading' || cameraStatus === 'starting' ? (
                <>
                  <Loader2 size={32} className="spin text-sky" />
                  <p>
                    {modelStatus === 'loading'
                      ? 'Loading MediaPipe Pose Landmarker (WASM / GPU)…'
                      : 'Requesting 1280×720 @ 30fps webcam stream…'}
                  </p>
                </>
              ) : (
                <>
                  <VideoOff size={34} className="text-amber" />
                  <h4>Camera or Vision Pipeline Unavailable</h4>
                  <p>{errorMessage ?? 'Unable to initialize webcam feed.'}</p>
                  <div className="overlay-btn-row">
                    <button type="button" className="btn btn--secondary" onClick={onRetryCamera}>
                      <Camera size={15} />
                      <span>Retry Camera</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn--primary"
                      onClick={() => onUpdateSimulation({ enabled: true, excursion: 0 })}
                    >
                      <SlidersHorizontal size={15} />
                      <span>Use Biomechanical Simulator</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

        {/* Top-left View Mode & Framing Pills */}
        <div className="hud-top-left">
          <span className="view-pill">
            {moduleConfig.viewMode === 'SIDE_VIEW' ? 'SIDE VIEW · 90° PROFILE' : 'FRONT VIEW · FACING'}
          </span>
          {simulation.enabled && <span className="sim-pill">SIMULATOR ACTIVE</span>}
        </div>

        {/* Top-right Live ROM & Dwell HUD */}
        <div className="hud-top-right">
          <div
            className={`live-metric-box ${
              liveTier && engineState.stage !== 'IDLE_ALIGNMENT'
                ? `live-metric-box--${liveTier.toLowerCase()}`
                : ''
            }`}
          >
            <span className="live-metric-label">
              {moduleConfig.bilateral
                ? `${engineState.activeSide} ${moduleConfig.shortName}`
                : moduleConfig.shortName}
            </span>
            <div className="live-metric-value">
              {engineState.stage === 'IDLE_ALIGNMENT' ||
              engineState.stage === 'CALIBRATING_NEUTRAL'
                ? '--'
                : `${liveValue.toFixed(1)}${unitStr}`}
            </div>

            {engineState.stage === 'ACTIVE_EXECUTION' && (
              <div className="dwell-meter">
                <div className="dwell-meter__label">
                  <span>Endpoint Dwell</span>
                  <span>{Math.round(engineState.dwellProgress * 100)}%</span>
                </div>
                <div className="dwell-meter__track">
                  <div
                    className="dwell-meter__fill"
                    style={{ width: `${Math.round(engineState.dwellProgress * 100)}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          {moduleConfig.bilateral && engineState.stage !== 'IDLE_ALIGNMENT' && (
            <div className="bilateral-hud-pills">
              {(['LEFT', 'RIGHT'] as const).map((side) => {
                const locked = engineState.bilateralProgress[side];
                const isTarget = engineState.activeSide === side;
                return (
                  <button
                    key={side}
                    type="button"
                    onClick={() => onSelectBilateralSide(side)}
                    className={`side-pill ${isTarget ? 'side-pill--active' : ''} ${
                      locked ? `side-pill--${locked.tier.toLowerCase()}` : ''
                    }`}
                  >
                    <span>{side}</span>
                    <strong>{locked ? `${locked.value.toFixed(1)}°` : 'Pending'}</strong>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Center Countdown Overlay during CALIBRATING_NEUTRAL */}
        {engineState.stage === 'CALIBRATING_NEUTRAL' && (
          <div className="calibration-hud">
            <div className="calibration-ring">
              <span className="calibration-seconds">
                {engineState.calibrationRemainingSec.toFixed(1)}s
              </span>
              <span className="calibration-caption">HOLD NEUTRAL</span>
            </div>
            <div className="calibration-bar">
              <div
                className="calibration-bar__fill"
                style={{ width: `${Math.round(engineState.calibrationProgress * 100)}%` }}
              />
            </div>
          </div>
        )}

        {/* Bottom Head-to-Hip Framing Checklist during IDLE_ALIGNMENT */}
        {engineState.stage === 'IDLE_ALIGNMENT' && framing && (
          <div className="framing-hud">
            <div className={`framing-chip ${framing.headToHipVisible ? 'chip-ok' : 'chip-warn'}`}>
              Head-to-Hip (1.0m–1.5m)
            </div>
            <div
              className={`framing-chip ${
                framing.nearEarValid && framing.nearHipValid ? 'chip-ok' : 'chip-warn'
              }`}
            >
              Near Ear &amp; Hip Vis &gt; 0.60
            </div>
            <div
              className={`framing-chip ${
                framing.bilateralMidpointsValid ? 'chip-ok' : 'chip-warn'
              }`}
            >
              Shoulders &amp; Hips &gt; 0.50
            </div>
            <div className={`framing-chip ${framing.orientationValid ? 'chip-ok' : 'chip-warn'}`}>
              {moduleConfig.viewMode === 'SIDE_VIEW' ? '90° Side Profile' : '0° Front View'}
            </div>
          </div>
        )}
      </div>

      {/* Interactive Biomechanical Simulator Controls (only shown when Demo Simulator is toggled ON) */}
      {simulation.enabled && (
        <div className="sim-drawer">
          <div className="sim-drawer__head">
            <span>Biomechanical Pose Simulator (Tests real kinematics &amp; guardrails)</span>
            <button
              type="button"
              className="btn btn--xs btn--ghost"
              onClick={() =>
                onUpdateSimulation({
                  excursion: 0,
                  trunkLeanDeg: 0,
                  shoulderShrugPct: 0,
                  secondaryCheatDeg: 0,
                  torsoTwistPct: 0,
                  scaleDriftPct: 0,
                })
              }
            >
              Zero All Sliders
            </button>
          </div>
          <div className="sim-sliders">
            <label className="sim-slider">
              <span>
                {moduleConfig.shortName} Excursion:{' '}
                <strong>
                  {simulation.excursion.toFixed(1)}
                  {unitStr}
                </strong>
                {moduleConfig.bilateral && (
                  <em>
                    {' '}
                    ({simulation.excursion > 0 ? 'Left' : simulation.excursion < 0 ? 'Right' : 'Center'})
                  </em>
                )}
              </span>
              <input
                type="range"
                min={simMin}
                max={simMax}
                step={moduleConfig.unit === 'cm' ? 0.2 : 1}
                value={simulation.excursion}
                onChange={(e) => onUpdateSimulation({ excursion: Number(e.target.value) })}
              />
            </label>

            <label className="sim-slider">
              <span>
                Trunk Sway / Lean: <strong>{simulation.trunkLeanDeg}°</strong>
              </span>
              <input
                type="range"
                min={-20}
                max={20}
                step={1}
                value={simulation.trunkLeanDeg}
                onChange={(e) => onUpdateSimulation({ trunkLeanDeg: Number(e.target.value) })}
              />
            </label>

            <label className="sim-slider">
              <span>
                Shoulder Shrug / Hike: <strong>{simulation.shoulderShrugPct}%</strong>
              </span>
              <input
                type="range"
                min={0}
                max={16}
                step={1}
                value={simulation.shoulderShrugPct}
                onChange={(e) => onUpdateSimulation({ shoulderShrugPct: Number(e.target.value) })}
              />
            </label>

            <label className="sim-slider">
              <span>
                {moduleConfig.id === 'protraction' || moduleConfig.id === 'retraction'
                  ? 'Nodding Cheat:'
                  : moduleConfig.id === 'sideFlexion'
                  ? 'Head Yaw Cheat:'
                  : moduleConfig.id === 'axialRotation'
                  ? 'Head Tilt Cheat:'
                  : 'Neck Elongation Cheat:'}{' '}
                <strong>
                  {simulation.secondaryCheatDeg}
                  {moduleConfig.id === 'flexion' ? '%' : '°'}
                </strong>
              </span>
              <input
                type="range"
                min={-25}
                max={25}
                step={1}
                value={simulation.secondaryCheatDeg}
                onChange={(e) =>
                  onUpdateSimulation({ secondaryCheatDeg: Number(e.target.value) })
                }
              />
            </label>

            {moduleConfig.id === 'axialRotation' && (
              <label className="sim-slider">
                <span>
                  Torso Twist Foreshortening: <strong>{simulation.torsoTwistPct}%</strong>
                </span>
                <input
                  type="range"
                  min={0}
                  max={30}
                  step={1}
                  value={simulation.torsoTwistPct}
                  onChange={(e) =>
                    onUpdateSimulation({ torsoTwistPct: Number(e.target.value) })
                  }
                />
              </label>
            )}

            {moduleConfig.viewMode === 'SIDE_VIEW' && (
              <div className="sim-slider">
                <span>
                  Facing Direction (<code>facingSign</code>):{' '}
                  <strong>{simulation.facingSign > 0 ? '+1 Right' : '-1 Left'}</strong>
                </span>
                <div className="sim-btn-group">
                  <button
                    type="button"
                    className={`btn btn--xs ${
                      simulation.facingSign === 1 ? 'btn--primary' : 'btn--ghost'
                    }`}
                    onClick={() => onUpdateSimulation({ facingSign: 1 })}
                  >
                    Face Right (+1)
                  </button>
                  <button
                    type="button"
                    className={`btn btn--xs ${
                      simulation.facingSign === -1 ? 'btn--primary' : 'btn--ghost'
                    }`}
                    onClick={() => onUpdateSimulation({ facingSign: -1 })}
                  >
                    Face Left (-1)
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
