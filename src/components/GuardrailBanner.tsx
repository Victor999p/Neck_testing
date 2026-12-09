import React from 'react';
import { AlertOctagon, RefreshCw, ShieldCheck } from 'lucide-react';
import { GuardrailViolation, SOPStage } from '../types/assessment';

interface GuardrailBannerProps {
  stage: SOPStage;
  guardrails: GuardrailViolation[];
  statusBanner: string | null;
  autoRecalibrationNotice: string | null;
  onDismissNotice: () => void;
}

export const GuardrailBanner: React.FC<GuardrailBannerProps> = ({
  stage,
  guardrails,
  statusBanner,
  autoRecalibrationNotice,
  onDismissNotice,
}) => {
  const hasViolations = guardrails.length > 0 && stage === 'ACTIVE_EXECUTION';

  return (
    <div className="guardrail-stack">
      {autoRecalibrationNotice && (
        <div className="recal-notice" role="status">
          <RefreshCw size={16} />
          <span>{autoRecalibrationNotice}</span>
          <button
            type="button"
            className="recal-notice__dismiss"
            onClick={onDismissNotice}
          >
            Dismiss
          </button>
        </div>
      )}

      {hasViolations ? (
        <div className="guardrail-banner guardrail-banner--alert" role="alert">
          <div className="guardrail-banner__header">
            <AlertOctagon size={18} />
            <span>Anti-Cheating Guardrail Triggered — Endpoint Dwell Paused</span>
          </div>
          <div className="guardrail-list">
            {guardrails.map((g) => (
              <div key={g.id} className="guardrail-item">
                <div className="guardrail-item__main">
                  <span className="guardrail-item__label">{g.label}:</span>
                  <span className="guardrail-item__msg">{g.message}</span>
                </div>
                {g.measuredValue !== undefined && g.threshold !== undefined && (
                  <span className="guardrail-item__metric">
                    {g.measuredValue}
                    {g.unit ?? ''} (limit {g.threshold}
                    {g.unit ?? ''})
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="guardrail-banner guardrail-banner--ok">
          <ShieldCheck size={17} />
          <span>
            {statusBanner ??
              (stage === 'ENDPOINT_LOCKED'
                ? 'Assessment endpoint locked cleanly with all guardrails satisfied.'
                : 'All anti-cheating guardrails nominal.')}
          </span>
        </div>
      )}
    </div>
  );
};
