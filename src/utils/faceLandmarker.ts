/// <reference types="vite/client" />

import type { FaceLandmarker, FaceLandmarkerResult } from '@mediapipe/tasks-vision';

let landmarkerPromise: Promise<FaceLandmarker | null> | null = null;

export const getFaceLandmarker = async (): Promise<FaceLandmarker | null> => {
  if (landmarkerPromise) return landmarkerPromise;

  const loadPromise = (async () => {
    try {
      const { FilesetResolver, FaceLandmarker } = await import('@mediapipe/tasks-vision');
      const assetRoot = new URL(import.meta.env.BASE_URL, window.location.href);
      const wasmBase = new URL('wasm/', assetRoot).href;
      const modelPath = new URL('models/face_landmarker.task', assetRoot).href;
      const fileset = await FilesetResolver.forVisionTasks(wasmBase);

      try {
        const landmarker = await FaceLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: modelPath,
            delegate: 'GPU'
          },
          runningMode: 'VIDEO',
          numFaces: 2,
          minFaceDetectionConfidence: 0.3,
          minFacePresenceConfidence: 0.3,
          minTrackingConfidence: 0.3,
          outputFaceBlendshapes: false,
          outputFacialTransformationMatrixes: false
        });
        return landmarker;
      } catch (gpuErr) {
        console.warn('GPU delegate failed for FaceLandmarker, falling back to CPU delegate:', gpuErr);
        // Fallback to CPU delegate
        const landmarker = await FaceLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: modelPath,
            delegate: 'CPU'
          },
          runningMode: 'VIDEO',
          numFaces: 2,
          minFaceDetectionConfidence: 0.3,
          minFacePresenceConfidence: 0.3,
          minTrackingConfidence: 0.3,
          outputFaceBlendshapes: false,
          outputFacialTransformationMatrixes: false
        });
        return landmarker;
      }
    } catch (err) {
      console.warn('FaceLandmarker failed to load from local assets:', err);
      return null;
    }
  })();

  landmarkerPromise = loadPromise;
  const landmarker = await loadPromise;
  if (!landmarker && landmarkerPromise === loadPromise) landmarkerPromise = null;
  return landmarker;
};

export interface FaceLandmarkerDetectionResult {
  detected: boolean;
  faceCount: number;
  landmarks?: { positions: Array<{ x: number; y: number }> };
  bounds?: { x: number; y: number; width: number; height: number };
  message?: string;
}


export const detectFaceMesh = async (
  video: HTMLVideoElement
): Promise<FaceLandmarkerDetectionResult | null> => {
  if (!video || video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
    return null;
  }

  const landmarker = await getFaceLandmarker();
  if (!landmarker) return null;

  try {
    const nowMs = performance.now();
    const result: FaceLandmarkerResult = landmarker.detectForVideo(video, nowMs);
    const faces = result.faceLandmarks;

    if (!faces || faces.length === 0) {
      return { detected: false, faceCount: 0, message: 'Position your face inside the frame' };
    }

    if (faces.length > 1) {
      return {
        detected: false,
        faceCount: faces.length,
        message: 'Multiple faces detected. Only the student checking in should be visible.'
      };
    }

    const face = faces[0];
    if (!face || face.length < 20) {
      return { detected: false, faceCount: 0, message: 'Position your face inside the frame' };
    }

    const positions = face.map(lm => ({ x: lm.x, y: lm.y }));

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of positions) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }

    return {
      detected: true,
      faceCount: 1,
      landmarks: { positions },
      bounds: {
        x: Math.max(0, minX),
        y: Math.max(0, minY),
        width: Math.min(1, maxX - minX),
        height: Math.min(1, maxY - minY)
      }
    };
  } catch (err) {
    return { detected: false, faceCount: 0, message: 'Detection frame processing error' };
  }
};

export const isFaceLandmarkerAvailable = async (): Promise<boolean> => {
  const lm = await getFaceLandmarker();
  return lm !== null;
};
