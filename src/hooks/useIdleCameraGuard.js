import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_IDLE_TIMEOUT_MS } from '../constants/assessment.js';

const INTERACTION_EVENTS = ['click', 'pointerdown', 'keydown', 'touchstart'];

/**
 * Tracks webpage user interactions and document tab visibility to manage
 * webcam hardware shutoff and MediaPipe inference pausing cleanly.
 */
export function useIdleCameraGuard({
  timeoutMs = DEFAULT_IDLE_TIMEOUT_MS,
  activeModuleKey,
  enabled = true,
} = {}) {
  const [isIdlePaused, setIsIdlePaused] = useState(false);
  const [isTabHidden, setIsTabHidden] = useState(
    typeof document !== 'undefined' ? Boolean(document.hidden) : false
  );
  const [idleRemainingMs, setIdleRemainingMs] = useState(timeoutMs);

  const lastActivityRef = useRef(Date.now());
  const isIdlePausedRef = useRef(false);

  const resetInactivityTimer = useCallback(() => {
    lastActivityRef.current = Date.now();
    setIdleRemainingMs(timeoutMs);
  }, [timeoutMs]);

  const resumeFromIdle = useCallback(() => {
    isIdlePausedRef.current = false;
    lastActivityRef.current = Date.now();
    setIsIdlePaused(false);
    setIdleRemainingMs(timeoutMs);
  }, [timeoutMs]);

  const pauseNowForTest = useCallback(() => {
    isIdlePausedRef.current = true;
    setIsIdlePaused(true);
    setIdleRemainingMs(0);
  }, []);

  // Reset activity whenever the user switches/selects an exercise module or changes timeout
  useEffect(() => {
    resumeFromIdle();
  }, [activeModuleKey, timeoutMs, resumeFromIdle]);

  // Listen for webpage interactions (click, pointerdown, keydown, touchstart)
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;

    const handleInteraction = () => {
      if (isIdlePausedRef.current) {
        // Clicking anywhere or interacting while idle-paused resumes cleanly
        resumeFromIdle();
      } else {
        lastActivityRef.current = Date.now();
      }
    };

    for (const evt of INTERACTION_EVENTS) {
      window.addEventListener(evt, handleInteraction, { passive: true });
    }

    return () => {
      for (const evt of INTERACTION_EVENTS) {
        window.removeEventListener(evt, handleInteraction);
      }
    };
  }, [enabled, resumeFromIdle]);

  // Tab visibility guard: pause inference while document.hidden === true
  useEffect(() => {
    if (typeof document === 'undefined') return;

    const handleVisibilityChange = () => {
      const hidden = Boolean(document.hidden);
      setIsTabHidden(hidden);
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  // Periodic inactivity countdown check (every 500ms)
  useEffect(() => {
    if (!enabled) return;

    const timer = window.setInterval(() => {
      if (isIdlePausedRef.current) {
        setIdleRemainingMs(0);
        return;
      }

      const elapsed = Date.now() - lastActivityRef.current;
      const remaining = Math.max(0, timeoutMs - elapsed);
      setIdleRemainingMs(remaining);

      if (remaining <= 0) {
        isIdlePausedRef.current = true;
        setIsIdlePaused(true);
      }
    }, 500);

    return () => window.clearInterval(timer);
  }, [enabled, timeoutMs]);

  return {
    isIdlePaused,
    isTabHidden,
    idleRemainingMs,
    idleRemainingSec: Math.ceil(idleRemainingMs / 1000),
    resetInactivityTimer,
    resumeFromIdle,
    pauseNowForTest,
  };
}
