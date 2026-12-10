import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';

export function OutcomeSummaryCard({
  moduleConfig,
  result,
  onRetest,
  onRecalibrate,
  onBackToDashboard,
}) {
  const unitStr = result.unit === 'deg' ? '°' : ' cm';
  const isRed = result.overallTier === 'RED';
  const isYellow = result.overallTier === 'YELLOW';

  return (
    <div className="result-panel">
      <div className={`outcome-card outcome-card--${result.overallTier.toLowerCase()}`}>
        <div className="outcome-card__header">
          <div className="outcome-card__title-group">
            {isRed ? (
              <ShieldAlert size={22} className="text-red" />
            ) : isYellow ? (
              <AlertTriangle size={22} className="text-amber" />
            ) : (
              <CheckCircle2 size={22} className="text-emerald" />
            )}
            <div>
              <span className="outcome-eyebrow">
                Module {moduleConfig.code} · Endpoint Locked
              </span>
              <h3>{moduleConfig.name} Result</h3>
            </div>
          </div>

          <span className={`tier-badge tier-badge--lg badge-${result.overallTier.toLowerCase()}`}>
            {result.overallTier} TIER
          </span>
        </div>

        <div className="outcome-metrics">
          {result.bilateralValues ? (
            <>
              <div className="bilateral-result-grid">
                {(moduleConfig.sides ?? ['LEFT', 'RIGHT']).map((side) => {
                  const m = result.bilateralValues?.[side];
                  const sideTitle = moduleConfig.sideLabels?.[side]
                    ? `${moduleConfig.sideLabels[side]} (${unitStr.trim()})`
                    : `${side} SIDE`;
                  return (
                    <div key={side} className="bilateral-result-box">
                      <span className="bilateral-result-box__side">{sideTitle}</span>
                      <div className="bilateral-result-box__row">
                        <strong>
                          {m ? m.value.toFixed(1) : '--'}
                          {unitStr}
                        </strong>
                        {m && (
                          <span className={`tier-badge badge-${m.tier.toLowerCase()}`}>
                            {m.tier}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              {moduleConfig.sideCutoffs && (
                <div className="side-cutoffs-legend">
                  {(moduleConfig.sides ?? []).map((side) => {
                    const c = moduleConfig.sideCutoffs[side];
                    const label = moduleConfig.sideLabels?.[side] ?? side;
                    return (
                      <div key={side} className="side-cutoffs-legend__row">
                        <strong>{label}:</strong>{' '}
                        <span className="text-emerald">G {c.greenLabel}</span> ·{' '}
                        <span className="text-amber">Y {c.yellowLabel}</span> ·{' '}
                        <span className="text-red">R {c.redLabel}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <div className="unilateral-result-row">
              <div className="big-score">
                {(result.singleValue ?? result.peakValue).toFixed(1)}
                <span>{unitStr}</span>
              </div>
              <div className="cutoff-legend">
                <div>
                  <span className="dot dot--green" /> Green: {moduleConfig.cutoffs.greenLabel}
                </div>
                <div>
                  <span className="dot dot--yellow" /> Yellow: {moduleConfig.cutoffs.yellowLabel}
                </div>
                <div>
                  <span className="dot dot--red" /> Red: {moduleConfig.cutoffs.redLabel}
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="cutoff-summary-block">
          <div className="cutoff-summary-row">
            <span>Threshold Band</span>
            <strong>{result.overallTier}</strong>
          </div>
          <div className="cutoff-summary-row">
            <span>Calibration Scale</span>
            <strong>
              {result.baseline.pxToCm.toFixed(4)} cm/px (H2H:{' '}
              {result.baseline.headToHipPixelHeightAtNeutral.toFixed(0)} px)
            </strong>
          </div>
          <div className="cutoff-summary-row">
            <span>Neutral Baseline Samples</span>
            <strong>{result.baseline.sampleCount} frames</strong>
          </div>
        </div>

        <div className="outcome-actions">
          <button type="button" className="btn btn--secondary" onClick={onRetest}>
            <RotateCcw size={15} />
            <span>Retest Module</span>
          </button>
          <button type="button" className="btn btn--ghost" onClick={onRecalibrate}>
            <span>Recalibrate Neutral</span>
          </button>
          <button type="button" className="btn btn--primary" onClick={onBackToDashboard}>
            <span>Choose Another Module</span>
          </button>
        </div>
      </div>
    </div>
  );
}
