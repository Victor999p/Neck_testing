import React from 'react';
import { ChevronDown, ChevronUp, Terminal } from 'lucide-react';

export function DebugTelemetryPanel({
  open,
  onToggle,
  telemetry,
  delegate,
  simulationEnabled,
  idlePaused = false,
  tabHidden = false,
  idleRemainingSec = 180,
}) {
  return (
    <div className="telemetry-panel">
      <button
        type="button"
        className="telemetry-panel__toggle"
        onClick={onToggle}
        aria-expanded={open}
      >
        <div className="telemetry-panel__toggle-left">
          <Terminal size={15} className="text-sky" />
          <span>Kinematic Debug Telemetry</span>
          {telemetry && (
            <span className="telemetry-pill">
              {telemetry.fps} FPS · {telemetry.inferenceMs} ms ·{' '}
              {simulationEnabled ? 'SIM' : delegate}
            </span>
          )}
        </div>
        {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
      </button>

      {open && (
        <div className="telemetry-panel__body">
          {!telemetry ? (
            <p className="telemetry-empty">Waiting for landmark frames…</p>
          ) : (
            <div className="telemetry-grid">
              <div className="telemetry-section">
                <h4>Pipeline &amp; Scale</h4>
                <dl>
                  <div>
                    <dt>SOP Stage</dt>
                    <dd>{telemetry.stage}</dd>
                  </div>
                  <div>
                    <dt>Resolution</dt>
                    <dd>
                      {telemetry.videoWidth}×{telemetry.videoHeight}
                    </dd>
                  </div>
                  <div>
                    <dt>facingSign</dt>
                    <dd>{telemetry.facingSign > 0 ? '+1 (Right)' : '-1 (Left)'}</dd>
                  </div>
                  <div>
                    <dt>upperBodyCm / H2H</dt>
                    <dd>
                      {telemetry.upperBodyCm} cm / {telemetry.headToHipPx} px
                    </dd>
                  </div>
                  <div>
                    <dt>pxToCm</dt>
                    <dd>{telemetry.pxToCm > 0 ? `${telemetry.pxToCm} cm/px` : 'Uncalibrated'}</dd>
                  </div>
                  <div>
                    <dt>Ear / Hip Vis</dt>
                    <dd>
                      {telemetry.nearEarVisibility} / {telemetry.nearHipVisibility}
                    </dd>
                  </div>
                  <div>
                    <dt>Fallbacks / Clamp</dt>
                    <dd>
                      Sh:{telemetry.usedShoulderFallback ? 'Y' : 'N'} · Hip:
                      {telemetry.usedHipFallback ? 'Y' : 'N'} · Eye:
                      {telemetry.usedEyeFallbackForHead ? 'Y' : 'N'} · Occ:
                      {telemetry.farEarOcclusionClamped ? 'Y' : 'N'}
                    </dd>
                  </div>
                  {telemetry.nearEar && (
                    <div>
                      <dt>Near-Side Profile</dt>
                      <dd>
                        {telemetry.activeSideProfile} · E({telemetry.nearEar.x},
                        {telemetry.nearEar.y}) · P({telemetry.nearShoulder.x},
                        {telemetry.nearShoulder.y}) · H({telemetry.nearHip.x},
                        {telemetry.nearHip.y})
                      </dd>
                    </div>
                  )}
                  <div>
                    <dt>Camera Lifecycle</dt>
                    <dd>
                      {idlePaused
                        ? 'IDLE STOPPED'
                        : tabHidden
                        ? 'TAB PAUSED'
                        : `ACTIVE (${idleRemainingSec}s)`}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="telemetry-section">
                <h4>Kinematics &amp; Dwell</h4>
                <dl>
                  <div>
                    <dt>Primary Metric</dt>
                    <dd>
                      {telemetry.primaryMetric}{' '}
                      {telemetry.metricUnit === 'deg' ? '°' : 'cm'}
                    </dd>
                  </div>
                  <div>
                    <dt>AAOS Gravity Angle</dt>
                    <dd>
                      Raw {telemetry.rawAngleDeg}° · θ₀ {telemetry.theta0Deg}° · Δ{' '}
                      {telemetry.deltaAngleDeg > 0 ? `+${telemetry.deltaAngleDeg}` : telemetry.deltaAngleDeg}°
                    </dd>
                  </div>
                  <div>
                    <dt>trunkAngle</dt>
                    <dd>{telemetry.trunkAngleDeg}°</dd>
                  </div>
                  <div>
                    <dt>neckAngle</dt>
                    <dd>{telemetry.neckAngleDeg}°</dd>
                  </div>
                  <div>
                    <dt>relativeAngle</dt>
                    <dd>{telemetry.relativeAngleDeg}°</dd>
                  </div>
                  <div>
                    <dt>L_trunk / L_neck</dt>
                    <dd>
                      {telemetry.trunkLengthPx}px / {telemetry.neckLengthPx}px
                    </dd>
                  </div>
                  <div>
                    <dt>Velocity / Dwell Var</dt>
                    <dd>
                      {telemetry.angularVelocityPerSec}/s · Δ{telemetry.dwellVariance} (
                      {Math.round(telemetry.dwellProgress * 100)}%)
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="telemetry-section">
                <h4>Module Guardrail Telemetry</h4>
                <dl>
                  {Object.entries(telemetry.extra).map(([key, val]) => (
                    <div key={key}>
                      <dt>{key}</dt>
                      <dd>{String(val)}</dd>
                    </div>
                  ))}
                  <div>
                    <dt>Active Flags</dt>
                    <dd>
                      {telemetry.activeGuardrails.length === 0
                        ? 'NONE'
                        : telemetry.activeGuardrails.map((g) => g.id).join(', ')}
                    </dd>
                  </div>
                </dl>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
