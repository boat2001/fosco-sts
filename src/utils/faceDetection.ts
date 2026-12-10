
import { detectFaceMesh } from './faceLandmarker';

export interface DetectedFaceLandmarks {
  positions: Array<{ x: number; y: number }>;
}

export interface DetectedFace {
  boundingBox: { x: number; y: number; width: number; height: number };
  landmarks?: DetectedFaceLandmarks;
}

export type FacePositionState =
  | 'OPTIMAL'
  | 'TOO_FAR'
  | 'TOO_CLOSE'
  | 'TOO_LEFT'
  | 'TOO_RIGHT'
  | 'TOO_HIGH'
  | 'TOO_LOW'
  | 'MULTIPLE_FACES'
  | 'SEARCHING';

export interface FaceDetectionResult {
  detected: boolean;
  faceCount: number;
  bounds?: { x: number; y: number; width: number; height: number }; // normalized [0, 1]
  landmarks?: DetectedFaceLandmarks;
  message?: string;
  positionState?: FacePositionState;
}

interface FaceDetectorConstructor {
  new (options?: { maxDetectedFaces?: number; fastMode?: boolean }): {
    detect(source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement): Promise<DetectedFace[]>;
  };
}

declare global {
  interface Window {
    FaceDetector?: FaceDetectorConstructor;
    BarcodeDetector?: {
      new (options?: { formats?: string[] }): {
        detect(source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement): Promise<
          Array<{ rawValue: string; boundingBox: DOMRect }>
        >;
        getSupportedFormats(): Promise<string[]>;
      };
    };
  }
}

export const isFaceDetectorSupported = (): boolean =>
  typeof window !== 'undefined' && typeof (window as any).FaceDetector === 'function';

export const isBarcodeDetectorSupported = async (): Promise<boolean> => {
  try {
    if (typeof window === 'undefined' || typeof (window as any).BarcodeDetector !== 'function') {
      return false;
    }
    const formats = await new (window as any).BarcodeDetector().getSupportedFormats();
    return Array.isArray(formats) && (formats.includes('qr_code') || formats.length > 0);
  } catch {
    return false;
  }
};

export const validateFacePosition = (
  bounds: { x: number; y: number; width: number; height: number },
  faceCount: number = 1
): { positionState: FacePositionState; message: string } => {
  if (faceCount > 1) {
    return {
      positionState: 'MULTIPLE_FACES',
      message: 'Multiple faces detected. Only the student checking in should be visible.'
    };
  }

  const faceWidth = bounds.width;
  const faceHeight = bounds.height;
  const centerX = bounds.x + bounds.width / 2;
  const centerY = bounds.y + bounds.height / 2;

  if (faceWidth < 0.15 || faceHeight < 0.15) {
    return { positionState: 'TOO_FAR', message: 'Move closer' };
  }
  if (faceWidth > 0.70 || faceHeight > 0.70) {
    return { positionState: 'TOO_CLOSE', message: 'Move slightly back' };
  }
  if (centerX < 0.28) {
    // Note: video is rendered mirrored (scale-x-[-1]), so left in video = right from user POV
    return { positionState: 'TOO_LEFT', message: 'Move face slightly right' };
  }
  if (centerX > 0.72) {
    return { positionState: 'TOO_RIGHT', message: 'Move face slightly left' };
  }
  if (centerY < 0.20) {
    return { positionState: 'TOO_HIGH', message: 'Move face down' };
  }
  if (centerY > 0.78) {
    return { positionState: 'TOO_LOW', message: 'Move face up' };
  }

  return { positionState: 'OPTIMAL', message: 'Face detected ✓' };
};


export const detectFaceInVideo = async (
  video: HTMLVideoElement,
  options: { allowHeuristicFallback?: boolean } = {}
): Promise<FaceDetectionResult> => {
  const allowHeuristicFallback = options.allowHeuristicFallback !== false;
  if (!video || video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
    return {
      detected: false,
      faceCount: 0,
      positionState: 'SEARCHING',
      message: 'Preparing camera...'
    };
  }

  try {
    const meshResult = await detectFaceMesh(video);
    if (meshResult) {
      if (meshResult.faceCount > 1) {
        return {
          detected: false,
          faceCount: meshResult.faceCount,
          positionState: 'MULTIPLE_FACES',
          message: 'Multiple faces detected. Only the student checking in should be visible.'
        };
      }

      if (meshResult.detected && meshResult.bounds && meshResult.landmarks?.positions && meshResult.landmarks.positions.length > 20) {
        const posValidation = validateFacePosition(meshResult.bounds, 1);
        return {
          detected: true,
          faceCount: 1,
          bounds: meshResult.bounds,
          landmarks: meshResult.landmarks,
          positionState: posValidation.positionState,
          message: posValidation.message
        };
      }

      if (!allowHeuristicFallback) {
        return {
          detected: false,
          faceCount: meshResult.faceCount,
          positionState: meshResult.faceCount > 1 ? 'MULTIPLE_FACES' : 'SEARCHING',
          message: meshResult.message
        };
      }
    }
  } catch (err) {
  }

  if (!allowHeuristicFallback) {
    return {
      detected: false,
      faceCount: 0,
      positionState: 'SEARCHING',
      message: 'Face detection is not ready.'
    };
  }

  try {
    const native = (window as any).FaceDetector as FaceDetectorConstructor | undefined;
    if (native) {
      const detector = new native({ maxDetectedFaces: 2, fastMode: true });
      const faces = await detector.detect(video);
      if (faces && faces.length > 0) {
        if (faces.length > 1) {
          return {
            detected: false,
            faceCount: faces.length,
            positionState: 'MULTIPLE_FACES',
            message: 'Multiple faces detected. Only the student checking in should be visible.'
          };
        }

        const bbox = faces[0].boundingBox;
        const normBounds = {
          x: bbox.x / video.videoWidth,
          y: bbox.y / video.videoHeight,
          width: bbox.width / video.videoWidth,
          height: bbox.height / video.videoHeight
        };
        const posValidation = validateFacePosition(normBounds, 1);

        return {
          detected: true,
          faceCount: 1,
          bounds: normBounds,
          landmarks: faces[0].landmarks,
          positionState: posValidation.positionState,
          message: posValidation.message
        };
      }
    }
  } catch (err) {
  }

  const heuristic = analyzeSkinToneInVideo(video);
  return heuristic;
};

const SKIN_W = 240;
const SKIN_H = 180;

const captureVideoFrameData = (video: HTMLVideoElement): ImageData | null => {
  const width = SKIN_W;
  const height = SKIN_H;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, width, height);
  return ctx.getImageData(0, 0, width, height);
};


const analyzeSkinToneInVideo = (video: HTMLVideoElement): FaceDetectionResult => {
  const data = captureVideoFrameData(video);
  if (!data) {
    return {
      detected: false,
      faceCount: 0,
      positionState: 'SEARCHING',
      message: 'Position your face inside the frame'
    };
  }

  const { data: px, width, height } = data;
  const total = width * height;
  let skinPixels = 0;
  let minX = width, maxX = 0, minY = height, maxY = 0;

  for (let i = 0; i < px.length; i += 4) {
    const r = px[i];
    const g = px[i + 1];
    const b = px[i + 2];

    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const isSkin =
      maxC > 45 &&
      minC > 15 &&
      (maxC - minC) < 110 &&
      r > b &&
      (r - g) > 8 &&
      r > g;

    if (isSkin) {
      skinPixels++;
      const x = (i / 4) % width;
      const y = Math.floor((i / 4) / width);
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }

  const skinRatio = skinPixels / total;
  const faceLike =
    skinRatio > 0.06 &&
    skinRatio < 0.6 &&
    (maxX - minX) >= width * 0.18 &&
    (maxY - minY) >= height * 0.18;

  if (!faceLike) {
    return {
      detected: false,
      faceCount: 0,
      positionState: 'SEARCHING',
      message: 'Position your face inside the frame'
    };
  }

  const normBounds = {
    x: minX / width,
    y: minY / height,
    width: (maxX - minX) / width,
    height: (maxY - minY) / height
  };

  const posValidation = validateFacePosition(normBounds, 1);

  return {
    detected: true,
    faceCount: 1,
    bounds: normBounds,
    positionState: posValidation.positionState,
    message: posValidation.message
  };
};

export const captureSelfieFromVideo = (
  video: HTMLVideoElement,
  mirror = true
): string | null => {
  if (!video || video.readyState < 2 || video.videoWidth === 0) return null;

  const size = 480;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const minDim = Math.min(video.videoWidth, video.videoHeight);
  const sx = (video.videoWidth - minDim) / 2;
  const sy = (video.videoHeight - minDim) / 2;

  ctx.save();
  if (mirror) {
    ctx.translate(size, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(video, sx, sy, minDim, minDim, 0, 0, size, size);
  ctx.restore();

  return canvas.toDataURL('image/jpeg', 0.88);
};


const captureHighResFrameData = (video: HTMLVideoElement): ImageData | null => {
  const width = 320;
  const height = 240;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, width, height);
  return ctx.getImageData(0, 0, width, height);
};

export interface CanvasGestureResult {
  blinking: boolean;
  smiling: boolean;
  turningLeft: boolean;
  turningRight: boolean;
  facePresent: boolean;
}

export const analyzeGesturesFromCanvas = (video: HTMLVideoElement): CanvasGestureResult => {
  const data = captureHighResFrameData(video);
  if (!data) {
    return { blinking: false, smiling: false, turningLeft: false, turningRight: false, facePresent: false };
  }

  const { data: px, width, height } = data;
  const total = width * height;

  let skinPixels = 0;
  let minX = width, maxX = 0, minY = height, maxY = 0;
  let sumSkinX = 0;

  for (let i = 0; i < px.length; i += 4) {
    const r = px[i], g = px[i + 1], b = px[i + 2];
    const isSkin = r > 60 && g > 40 && b > 20 && r > g && r > b && (r - g) > 10;
    if (isSkin) {
      skinPixels++;
      const x = (i / 4) % width;
      const y = Math.floor((i / 4) / width);
      sumSkinX += x;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }

  const skinRatio = skinPixels / total;
  const faceWidth = maxX - minX;
  const faceHeight = maxY - minY;
  const facePresent = skinRatio > 0.06 && skinRatio < 0.5 && faceWidth >= width * 0.15 && faceHeight >= height * 0.15;

  if (!facePresent) {
    return { blinking: false, smiling: false, turningLeft: false, turningRight: false, facePresent: false };
  }

  const faceCenterX = (minX + maxX) / 2;
  const skinCentroidX = sumSkinX / skinPixels;

  let blinkDetected = false;
  if (faceHeight > 20) {
    const eyeRegionTop = minY + faceHeight * 0.15;
    const eyeRegionBottom = minY + faceHeight * 0.45;
    const leftEyeLeft = minX + faceWidth * 0.1;
    const leftEyeRight = minX + faceWidth * 0.35;
    const rightEyeLeft = minX + faceWidth * 0.55;
    const rightEyeRight = minX + faceWidth * 0.85;

    const foreheadTop = minY + faceHeight * 0.02;
    const foreheadBottom = minY + faceHeight * 0.15;
    let foreheadBrightness = 0;
    let foreheadCount = 0;

    let leftEyeBrightness = 0;
    let leftEyeCount = 0;
    let rightEyeBrightness = 0;
    let rightEyeCount = 0;

    for (let y = Math.max(0, Math.floor(foreheadTop)); y < Math.min(height, Math.ceil(foreheadBottom)); y++) {
      for (let x = Math.max(0, Math.floor(leftEyeLeft)); x < Math.min(width, Math.ceil(rightEyeRight)); x++) {
        const idx = (y * width + x) * 4;
        foreheadBrightness += (px[idx] + px[idx + 1] + px[idx + 2]) / 3;
        foreheadCount++;
      }
    }

    for (let y = Math.max(0, Math.floor(eyeRegionTop)); y < Math.min(height, Math.ceil(eyeRegionBottom)); y++) {
      for (let x = Math.max(0, Math.floor(leftEyeLeft)); x < Math.min(width, Math.ceil(leftEyeRight)); x++) {
        const idx = (y * width + x) * 4;
        leftEyeBrightness += (px[idx] + px[idx + 1] + px[idx + 2]) / 3;
        leftEyeCount++;
      }
      for (let x = Math.max(0, Math.floor(rightEyeLeft)); x < Math.min(width, Math.ceil(rightEyeRight)); x++) {
        const idx = (y * width + x) * 4;
        rightEyeBrightness += (px[idx] + px[idx + 1] + px[idx + 2]) / 3;
        rightEyeCount++;
      }
    }

    const avgForehead = foreheadCount > 0 ? foreheadBrightness / foreheadCount : 128;
    const avgLeftEye = leftEyeCount > 0 ? leftEyeBrightness / leftEyeCount : 128;
    const avgRightEye = rightEyeCount > 0 ? rightEyeBrightness / rightEyeCount : 128;

    const leftEyeRatio = avgForehead > 0 ? avgLeftEye / avgForehead : 1;
    const rightEyeRatio = avgForehead > 0 ? avgRightEye / avgForehead : 1;

    blinkDetected = leftEyeRatio < 0.75 && rightEyeRatio < 0.75;
  }

  let smileDetected = false;
  if (faceHeight > 30) {
    const mouthTop = minY + faceHeight * 0.55;
    const mouthBottom = minY + faceHeight * 0.75;
    const mouthLeft = minX + faceWidth * 0.2;
    const mouthRight = minX + faceWidth * 0.8;

    let mouthDarkPixels = 0;
    let mouthTotal = 0;
    let firstDarkX = mouthRight;
    let lastDarkX = mouthLeft;

    for (let y = Math.max(0, Math.floor(mouthTop)); y < Math.min(height, Math.ceil(mouthBottom)); y++) {
      for (let x = Math.max(0, Math.floor(mouthLeft)); x < Math.min(width, Math.ceil(mouthRight)); x++) {
        mouthTotal++;
        const idx = (y * width + x) * 4;
        const r = px[idx], g = px[idx + 1], b = px[idx + 2];
        const brightness = (r + g + b) / 3;
        if (brightness < 80 && r < 120 && g < 100) {
          mouthDarkPixels++;
          if (x < firstDarkX) firstDarkX = x;
          if (x > lastDarkX) lastDarkX = x;
        }
      }
    }

    const mouthDarkRatio = mouthTotal > 0 ? mouthDarkPixels / mouthTotal : 0;
    const spreadWidth = lastDarkX - firstDarkX;

    smileDetected = mouthDarkRatio > 0.12 && spreadWidth > faceWidth * 0.25;
  }

  const normalizedShift = faceWidth > 0 ? (skinCentroidX - faceCenterX) / (faceWidth / 2) : 0;
  const turningLeft = normalizedShift > 0.25;
  const turningRight = normalizedShift < -0.25;

  return {
    blinking: blinkDetected,
    smiling: smileDetected,
    turningLeft,
    turningRight,
    facePresent: true
  };
};

export const computeEyeAspectRatio = (
  landmarks: Array<{ x: number; y: number }>,
  eyeIndices: number[]
): number | null => {
  if (!landmarks || eyeIndices.length < 6) return null;
  const pts = eyeIndices.map(i => landmarks[i]);
  if (pts.some(p => !p)) return null;

  const d1 = Math.hypot(pts[1].x - pts[5].x, pts[1].y - pts[5].y);
  const d2 = Math.hypot(pts[2].x - pts[4].x, pts[2].y - pts[4].y);
  const d3 = Math.hypot(pts[0].x - pts[3].x, pts[0].y - pts[3].y);
  if (d3 === 0) return null;
  return (d1 + d2) / (2 * d3);
};

export const computeMouthAspectRatio = (
  landmarks: Array<{ x: number; y: number }>,
  mouthIndices: number[]
): number | null => {
  if (!landmarks || mouthIndices.length < 4) return null;
  const pts = mouthIndices.map(i => landmarks[i]);
  if (pts.some(p => !p)) return null;

  const vertical = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  const horizontal = Math.hypot(pts[2].x - pts[3].x, pts[2].y - pts[3].y);
  if (horizontal === 0) return null;
  return vertical / horizontal;
};

export const computeSmileLift = (
  landmarks: Array<{ x: number; y: number }>,
  mouthIndices: number[]
): number | null => {
  if (!landmarks || mouthIndices.length < 4) return null;
  const pts = mouthIndices.map(i => landmarks[i]);
  if (pts.some(p => !p)) return null;

  const lipMidY = (pts[0].y + pts[1].y) / 2;
  const cornerMidY = (pts[2].y + pts[3].y) / 2;
  return lipMidY - cornerMidY;
};

export const computeNoseShiftRatio = (
  landmarks: Array<{ x: number; y: number }>,
  _faceWidth?: number
): number | null => {
  if (!landmarks || landmarks.length < 455) return null;
  const noseTip = landmarks[LANDMARK_INDICES.NOSE_TIP];
  const leftCheek = landmarks[LANDMARK_INDICES.FACE_LEFT];
  const rightCheek = landmarks[LANDMARK_INDICES.FACE_RIGHT];
  if (!noseTip || !leftCheek || !rightCheek) return null;
  const faceWidth = Math.abs(rightCheek.x - leftCheek.x);
  if (faceWidth <= 0) return null;
  const faceCenterX = (leftCheek.x + rightCheek.x) / 2;
  return (noseTip.x - faceCenterX) / faceWidth;
};

export const LANDMARK_INDICES = {
  LEFT_EYE: [33, 160, 158, 133, 153, 144],
  RIGHT_EYE: [362, 385, 387, 263, 373, 380],
  MOUTH: [13, 14, 61, 291],
  NOSE_TIP: 0,
  FACE_LEFT: 234,
  FACE_RIGHT: 454
};

export interface GestureFrameResult {
  blinking: boolean;
  smiling: boolean;
  turningLeft: boolean;
  turningRight: boolean;
  facePresent: boolean;
}

export const analyzeGesturesFromLandmarks = (
  landmarks: Array<{ x: number; y: number }>,
  _bounds?: DetectedFace['boundingBox']
): GestureFrameResult => {
  const leftEar = computeEyeAspectRatio(landmarks, LANDMARK_INDICES.LEFT_EYE);
  const rightEar = computeEyeAspectRatio(landmarks, LANDMARK_INDICES.RIGHT_EYE);
  const mar = computeMouthAspectRatio(landmarks, LANDMARK_INDICES.MOUTH);
  const noseShift = computeNoseShiftRatio(landmarks);

  const blinking = leftEar !== null && rightEar !== null && (leftEar + rightEar) / 2 < 0.22;
  const smiling = mar !== null && mar > 0.5;
  const turningLeft = noseShift !== null && noseShift > 0.12;
  const turningRight = noseShift !== null && noseShift < -0.12;

  return { blinking, smiling, turningLeft, turningRight, facePresent: true };
};

export const emptyGestureResult = (): GestureFrameResult => ({
  blinking: false,
  smiling: false,
  turningLeft: false,
  turningRight: false,
  facePresent: false
});


export const computeFaceQualityScore = (
  result: FaceDetectionResult,
  opts?: { stepsCompleted?: number; totalSteps?: number }
): number => {
  if (!result || !result.detected) {
    return 0;
  }

  let score = 70; 

  if (result.landmarks && result.landmarks.positions?.length > 20) {
    score += 15;
  } else {
    score += 5;
  }

  if (result.bounds) {
    const areaRatio = result.bounds.width * result.bounds.height;
    if (areaRatio >= 0.05 && areaRatio <= 0.45) {
      score += 10;
    } else {
      score += 2;
    }

    const centerX = result.bounds.x + result.bounds.width / 2;
    const centerY = result.bounds.y + result.bounds.height / 2;
    if (centerX >= 0.3 && centerX <= 0.7 && centerY >= 0.2 && centerY <= 0.8) {
      score += 5;
    }
  }

  const totalSteps = opts?.totalSteps ?? 4;
  const stepsCompleted = opts?.stepsCompleted ?? totalSteps;
  const completionRatio = Math.max(0, Math.min(1, stepsCompleted / totalSteps));
  score += Math.round(completionRatio * 4);

  return Math.max(1, Math.min(99, Math.round(score)));
};
