import React from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Eye,
  Ruler,
  Sliders,
} from 'lucide-react';
import {
  AssessmentTier,
  ExerciseId,
  ExerciseModuleConfig,
  ModuleAssessmentResult,
} from '../types/assessment';
import { EXERCISE_MODULES } from '../modules/exercises';

interface ExerciseSelectorDashboardProps {
  selectedExerciseId: ExerciseId | null;
  results: Partial<Record<ExerciseId, ModuleAssessmentResult>>;
  subjectHeightCm: number;
  onSubjectHeightChange: (cm: number) => void;
  onSelectExercise: (id: ExerciseId) => void;
}

function tierBadgeClass(tier: AssessmentTier): string {
  if (tier === 'GREEN') return 'badge-green';
  if (tier === 'YELLOW') return 'badge-yellow';
  return 'badge-red';
}

function formatResultSummary(result: ModuleAssessmentResult): string {
  const unitStr = result.unit === 'deg' ? '°' : ' cm';
  if (result.bilateralValues) {
    const l = result.bilateralValues.LEFT?.value;
    const r = result.bilateralValues.RIGHT?.value;
    return `L ${l !== undefined ? l.toFixed(1) : '--'}${unitStr} · R ${
      r !== undefined ? r.toFixed(1) : '--'
    }${unitStr}`;
  }
  return `${(result.singleValue ?? result.peakValue).toFixed(1)}${unitStr}`;
}

export const ExerciseSelectorDashboard: React.FC<ExerciseSelectorDashboardProps> = ({
  selectedExerciseId,
  results,
  subjectHeightCm,
  onSubjectHeightChange,
  onSelectExercise,
}) => {
  const sideViewModules = EXERCISE_MODULES.filter((m) => m.viewMode === 'SIDE_VIEW');
  const frontViewModules = EXERCISE_MODULES.filter((m) => m.viewMode === 'FRONT_VIEW');

  const completedList = Object.values(results).filter(
    (r): r is ModuleAssessmentResult => Boolean(r)
  );
  const redCount = completedList.filter((r) => r.overallTier === 'RED').length;

  const renderCard = (mod: ExerciseModuleConfig) => {
    const res = results[mod.id];
    const isSelected = selectedExerciseId === mod.id;

    return (
      <button
        key={mod.id}
        type="button"
        className={`module-card ${isSelected ? 'module-card--selected' : ''} ${
          res ? `module-card--${res.overallTier.toLowerCase()}` : ''
        }`}
        onClick={() => onSelectExercise(mod.id)}
      >
        <div className="module-card__top">
          <span className="module-code">Module {mod.code}</span>
          {res ? (
            <span className={`tier-badge ${tierBadgeClass(res.overallTier)}`}>
              {res.overallTier}
            </span>
          ) : (
            <span className="tier-badge badge-neutral">READY</span>
          )}
        </div>

        <h3 className="module-card__title">{mod.name}</h3>
        <p className="module-card__subtitle">{mod.subtitle}</p>

        <div className="cutoff-pills">
          <span className="cutoff-pill cutoff-pill--green">G: {mod.cutoffs.greenLabel}</span>
          <span className="cutoff-pill cutoff-pill--yellow">Y: {mod.cutoffs.yellowLabel}</span>
          <span className="cutoff-pill cutoff-pill--red">R: {mod.cutoffs.redLabel}</span>
        </div>

        <div className="module-card__footer">
          {res ? (
            <span className="module-result-value">{formatResultSummary(res)}</span>
          ) : (
            <span className="module-cta">Launch standalone SOP</span>
          )}
          <ChevronRight size={16} className="module-card__arrow" />
        </div>
      </button>
    );
  };

  return (
    <div className="dashboard">
      <div className="dashboard-hero">
        <div>
          <div className="eyebrow">
            <Activity size={14} />
            <span>Head-to-Hip Framing (1.0m–1.5m Seated / Standing) · 4-Step SOP</span>
          </div>
          <h1 className="dashboard-title">Cervical ROM &amp; Posture Assessment Suite</h1>
          <p className="dashboard-desc">
            Select any movement module independently. Positioned 1.0m–1.5m away (Head-to-Hip
            in frame), each module runs a 3-second neutral calibration, enforces dedicated
            anti-cheating guardrails, applies clinical cut-offs, and displays evidence-backed
            corrective prescriptions exclusively when a module scores Red.
          </p>
        </div>

        <div className="calibration-height-box">
          <label htmlFor="subject-height-input" className="height-label">
            <Ruler size={15} />
            <span>Subject Height (cm)</span>
          </label>
          <div className="height-input-row">
            <input
              id="subject-height-input"
              type="number"
              min={120}
              max={230}
              step={1}
              value={subjectHeightCm}
              onChange={(e) => {
                const parsed = Number(e.target.value);
                if (!Number.isNaN(parsed)) {
                  onSubjectHeightChange(Math.max(120, Math.min(230, parsed)));
                }
              }}
              className="height-input"
            />
            <span className="height-unit">cm</span>
          </div>
          <p className="height-hint">
            Uses <code>upperBodyCm = {(subjectHeightCm * 0.48).toFixed(1)} cm</code> (0.48 ×
            height) to calibrate <code>pxToCm</code> from Head-to-Hip height at neutral for
            Protraction &amp; Retraction.
          </p>
        </div>
      </div>

      {completedList.length > 0 && (
        <div className="session-summary-strip">
          <div className="summary-stat">
            <CheckCircle2 size={16} className="text-emerald" />
            <span>
              <strong>{completedList.length}</strong> / {EXERCISE_MODULES.length} modules
              assessed
            </span>
          </div>
          {redCount > 0 ? (
            <div className="summary-stat summary-stat--red">
              <AlertTriangle size={16} />
              <span>
                <strong>{redCount}</strong> Red-tier flag{redCount > 1 ? 's' : ''} with
                targeted corrective protocol{redCount > 1 ? 's' : ''}
              </span>
            </div>
          ) : (
            <div className="summary-stat">
              <Sliders size={16} className="text-sky" />
              <span>No Red-tier deficits detected in completed modules</span>
            </div>
          )}
        </div>
      )}

      <section className="module-group">
        <div className="module-group__header">
          <Eye size={16} className="text-sky" />
          <h2>Side-View Modules (Sagittal Plane · 90° Profile)</h2>
          <span className="group-tag">4 Independent Modules</span>
        </div>
        <div className="module-grid">{sideViewModules.map(renderCard)}</div>
      </section>

      <section className="module-group">
        <div className="module-group__header">
          <Eye size={16} className="text-sky" />
          <h2>Front-View Modules (Coronal &amp; Transverse Planes · Facing Camera)</h2>
          <span className="group-tag">2 Bilateral Modules</span>
        </div>
        <div className="module-grid module-grid--two">{frontViewModules.map(renderCard)}</div>
      </section>
    </div>
  );
};
