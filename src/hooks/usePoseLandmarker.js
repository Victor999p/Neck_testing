import { useCallback, useEffect, useRef, useState } from 'react';
import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';

const WASM_BASE_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm';
const POSE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task';

export function usePoseLandmarker({
  videoRef,
  enabled,
  idlePaused = false,
  tabHidden = false,
  onFrame,
}) {
  const [modelStatus, setModelStatus] = useState('idle');
  const [cameraStatus, setCameraStatus] = useState('idle');
  const [delegate, setDelegate] = useState('GPU');
  const [errorMessage, setErrorMessage] = useState(null);

  const landmarkerRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);
  const lastVideoTimeRef = useRef(-1);
  const onFrameRef = useRef(onFrame);
  const fpsTimestampsRef = useRef([]);

  useEffect(() => {
    onFrameRef.current = onFrame;
  }, [onFrame]);

  // Initialize MediaPipe PoseLandmarker once when webcam mode is enabled
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;

    async function initModel() {
      if (landmarkerRef.current) {
        setModelStatus('ready');
        return;
      }

      setModelStatus('loading');
      setErrorMessage(null);

      try {
        const vision = await FilesetResolver.forVisionTasks(WASM_BASE_URL);
        let landmarker;
        try {
          landmarker = await PoseLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: POSE_MODEL_URL,
              delegate: 'GPU',
            },
            runningMode: 'VIDEO',
            numPoses: 1,
            minPoseDetectionConfidence: 0.5,
            minPosePresenceConfidence: 0.5,
            minTrackingConfidence: 0.5,
          });
          if (!cancelled) setDelegate('GPU');
        } catch {
          landmarker = await PoseLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: POSE_MODEL_URL,
              delegate: 'CPU',
            },
            runningMode: 'VIDEO',
            numPoses: 1,
            minPoseDetectionConfidence: 0.5,
            minPosePresenceConfidence: 0.5,
            minTrackingConfidence: 0.5,
          });
          if (!cancelled) setDelegate('CPU');
        }

        if (cancelled) {
          landmarker.close();
          return;
        }
        landmarkerRef.current = landmarker;
        setModelStatus('ready');
      } catch (err) {
        if (!cancelled) {
          setModelStatus('error');
          setErrorMessage(
            err instanceof Error
              ? `PoseLandmarker failed to load: ${err.message}`
              : 'Failed to load MediaPipe PoseLandmarker'
          );
        }
      }
    }

    initModel();

    return () => {
      cancelled = true;
    };
  }, [enabled]);

  /**
   * Explicitly stops every active MediaStreamTrack so the physical webcam LED
   * powers off and cancels any active requestAnimationFrame loop.
   */
  const stopCamera = useCallback((nextStatus = 'idle') => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    lastVideoTimeRef.current = -1;
    fpsTimestampsRef.current = [];
    setCameraStatus(nextStatus);
  }, [videoRef]);

  const startCamera = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraStatus('error');
      setErrorMessage(
        'Webcam API unavailable in this browser context. Toggle Demo Simulator Mode to test all modules.'
      );
      return;
    }

    // Ensure any previous stream is released before requesting a new one
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }

    setCameraStatus('starting');
    setErrorMessage(null);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 30, max: 30 },
          facingMode: 'user',
        },
        audio: false,
      });

      streamRef.current = stream;
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play();
      }
      setCameraStatus('active');
    } catch (err) {
      const isDenied =
        err instanceof DOMException &&
        (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError');
      setCameraStatus(isDenied ? 'denied' : 'error');
      setErrorMessage(
        isDenied
          ? 'Camera access was denied. Grant permission or toggle Demo Simulator Mode.'
          : err instanceof Error
          ? `Unable to start camera: ${err.message}`
          : 'Unable to access webcam.'
      );
    }
  }, [videoRef]);

  // Hardware stream lifecycle: stops all tracks immediately when disabled or idlePaused
  useEffect(() => {
    if (!enabled) {
      stopCamera('idle');
      return;
    }
    if (idlePaused) {
      stopCamera('idle_paused');
      return;
    }
    startCamera();
    return () => {
      stopCamera('idle');
    };
  }, [enabled, idlePaused, startCamera, stopCamera]);

  // Inference rAF lifecycle: pauses automatically when idlePaused OR tabHidden === true
  useEffect(() => {
    if (
      !enabled ||
      idlePaused ||
      tabHidden ||
      modelStatus !== 'ready' ||
      cameraStatus !== 'active'
    ) {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    let active = true;

    const tick = () => {
      if (!active) return;

      const video = videoRef.current;
      const landmarker = landmarkerRef.current;

      if (
        video &&
        landmarker &&
        !document.hidden &&
        video.readyState >= 2 &&
        video.videoWidth > 0 &&
        video.videoHeight > 0
      ) {
        if (video.currentTime !== lastVideoTimeRef.current) {
          lastVideoTimeRef.current = video.currentTime;
          const now = performance.now();
          const result = landmarker.detectForVideo(video, now);
          const inferenceMs = performance.now() - now;

          const stamps = fpsTimestampsRef.current;
          stamps.push(now);
          while (stamps.length > 0 && now - stamps[0] > 1000) {
            stamps.shift();
          }
          const fps = stamps.length;

          const poseLandmarks = result.landmarks?.[0] ?? [];
          onFrameRef.current({
            landmarks: poseLandmarks,
            timestampMs: now,
            videoWidth: video.videoWidth,
            videoHeight: video.videoHeight,
            inferenceMs,
            fps,
          });
        }
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);

    return () => {
      active = false;
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [enabled, idlePaused, tabHidden, modelStatus, cameraStatus, videoRef]);

  useEffect(() => {
    return () => {
      stopCamera('idle');
      if (landmarkerRef.current) {
        landmarkerRef.current.close();
        landmarkerRef.current = null;
      }
    };
  }, [stopCamera]);

  return {
    modelStatus,
    cameraStatus,
    delegate,
    errorMessage,
    retryCamera: startCamera,
    stopCamera,
  };
}
