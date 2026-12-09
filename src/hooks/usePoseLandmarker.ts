import { useCallback, useEffect, useRef, useState } from 'react';
import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import { NormalizedLandmark } from '../types/assessment';

const WASM_BASE_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm';
const POSE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task';

export type ModelStatus = 'idle' | 'loading' | 'ready' | 'error';
export type CameraStatus = 'idle' | 'starting' | 'active' | 'denied' | 'error';

export interface PoseDetectionFrame {
  landmarks: NormalizedLandmark[];
  timestampMs: number;
  videoWidth: number;
  videoHeight: number;
  inferenceMs: number;
  fps: number;
}

export interface UsePoseLandmarkerOptions {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  enabled: boolean;
  onFrame: (frame: PoseDetectionFrame) => void;
}

export function usePoseLandmarker({
  videoRef,
  enabled,
  onFrame,
}: UsePoseLandmarkerOptions) {
  const [modelStatus, setModelStatus] = useState<ModelStatus>('idle');
  const [cameraStatus, setCameraStatus] = useState<CameraStatus>('idle');
  const [delegate, setDelegate] = useState<'GPU' | 'CPU'>('GPU');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const landmarkerRef = useRef<PoseLandmarker | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastVideoTimeRef = useRef<number>(-1);
  const onFrameRef = useRef(onFrame);
  const fpsTimestampsRef = useRef<number[]>([]);

  useEffect(() => {
    onFrameRef.current = onFrame;
  }, [onFrame]);

  // Initialize PoseLandmarker once when enabled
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
        let landmarker: PoseLandmarker;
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
          // Automatic fallback to CPU WASM if GPU delegate unavailable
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

  // Start / stop webcam stream at 1280x720 / 30fps
  const startCamera = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraStatus('error');
      setErrorMessage(
        'Webcam API unavailable in this browser context. You can enable Demo Simulator Mode to test all modules.'
      );
      return;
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

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraStatus('idle');
  }, [videoRef]);

  useEffect(() => {
    if (!enabled) {
      stopCamera();
      return;
    }
    startCamera();
    return () => {
      stopCamera();
    };
  }, [enabled, startCamera, stopCamera]);

  // Inference loop
  useEffect(() => {
    if (!enabled || modelStatus !== 'ready' || cameraStatus !== 'active') {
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
        video.readyState >= 2 &&
        video.videoWidth > 0 &&
        video.videoHeight > 0
      ) {
        if (video.currentTime !== lastVideoTimeRef.current) {
          lastVideoTimeRef.current = video.currentTime;
          const now = performance.now();
          const result = landmarker.detectForVideo(video, now);
          const inferenceMs = performance.now() - now;

          // Compute rolling 1s FPS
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
  }, [enabled, modelStatus, cameraStatus, videoRef]);

  // Dispose landmarker on unmount
  useEffect(() => {
    return () => {
      if (landmarkerRef.current) {
        landmarkerRef.current.close();
        landmarkerRef.current = null;
      }
    };
  }, []);

  return {
    modelStatus,
    cameraStatus,
    delegate,
    errorMessage,
    retryCamera: startCamera,
  };
}
