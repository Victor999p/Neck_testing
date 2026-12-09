import React from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Dumbbell,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';
import {
  ExerciseModuleConfig,
  ModuleAssessmentResult,
} from '../types/assessment';

interface RedPrescriptionCardProps {
  moduleConfig: ExerciseModuleConfig;
  result: ModuleAssessmentResult;
  onRetest: () => void;
  onRecalibrate: () => void;
  onBackToDashboard: () => void;
}

export const RedPrescriptionCard: React.FC<RedPrescriptionCardProps> = ({
  moduleConfig,
  result,
  onRetest,
  onRecalibrate,
  onBackToDashboard,
}) => {
  const unitStr = result.unit === 'deg' ? '°' : ' cm';
  const isRed = result.overallTier === 'RED';
  const isYellow = result.overallTier === 'YELLOW';

  return (
    <div className="result-panel">
      {/* Clinical Outcome Card */}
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
              <h3>{moduleConfig.name} Outcome</h3>
            </div>
          </div>

          <span className={`tier-badge tier-badge--lg badge-${result.overallTier.toLowerCase()}`}>
            {result.overallTier} TIER
          </span>
        </div>

        <div className="outcome-metrics">
          {result.bilateralValues ? (
            <div className="bilateral-result-grid">
              {(['LEFT', 'RIGHT'] as const).map((side) => {
                const m = result.bilateralValues?.[side];
                return (
                  <div key={side} className="bilateral-result-box">
                    <span className="bilateral-result-box__side">{side} SIDE</span>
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

        {!isRed && (
          <p className="non-red-note">
            {result.overallTier === 'GREEN'
              ? 'Range of motion meets the normal clinical reference cut-off. No corrective Red-tier exercise intervention is required for this movement.'
              : 'Mildly reduced range of motion (Yellow caution zone). Monitor symmetry and maintain routine posture ergonomics; targeted Red-tier rehab prescriptions are reserved for Red scores.'}
          </p>
        )}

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

      {/* Targeted Exercise Recommendation Card — ONLY displayed when overallTier === 'RED' */}
      {isRed && (
        <div className="prescription-card" data-testid="red-prescription-card">
          <div className="prescription-card__header">
            <div className="prescription-card__badge">
              <Dumbbell size={16} />
              <span>RED-TIER TARGETED EXERCISE PRESCRIPTION</span>
            </div>
            <h3>{moduleConfig.redPrescription.title}</h3>
            <p className="prescription-rationale">
              {moduleConfig.redPrescription.clinicalRationale}
            </p>
            <div className="target-tags">
              <span className="target-tags__label">
                <ClipboardList size={13} /> Targets:
              </span>
              {moduleConfig.redPrescription.targetStructures.map((t) => (
                <span key={t} className="target-tag">
                  {t}
                </span>
              ))}
            </div>
          </div>

          <div className="prescription-list">
            {moduleConfig.redPrescription.exercises.map((ex, idx) => (
              <div key={ex.name} className="prescription-item">
                <div className="prescription-item__head">
                  <div className="prescription-item__title">
                    <span className="prescription-index">{idx + 1}</span>
                    <h4>{ex.name}</h4>
                  </div>
                  <span className="dosage-pill">{ex.dosage}</span>
                </div>
                <p className="prescription-item__focus">{ex.focus}</p>
                <ul className="prescription-cues">
                  {ex.cues.map((cue) => (
                    <li key={cue}>{cue}</li>
                  ))}
                </ul>
                {ex.caution && (
                  <div className="prescription-caution">
                    <AlertTriangle size={14} />
                    <span>{ex.caution}</span>
                  </div>
                )}
              </div>
            ))}
          </div>

          {moduleConfig.redPrescription.citations.length > 0 && (
            <div className="prescription-citations">
              <div className="prescription-citations__head">
                <BookOpen size={13} />
                <span>Clinical Evidence References</span>
              </div>
              <ul>
                {moduleConfig.redPrescription.citations.map((cite) => (
                  <li key={cite}>{cite}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
