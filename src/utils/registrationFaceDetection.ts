import { detectFaceMesh, type FaceLandmarkerDetectionResult } from './faceLandmarker';

export type RegistrationFaceStatus =
  | 'WAITING'
  | 'NO_FACE'
  | 'FACE_DETECTED'
  | 'MULTIPLE_FACES'
  | 'DETECTOR_ERROR';

export interface RegistrationFaceResult {
  status: RegistrationFaceStatus;
  bounds?: { x: number; y: number; width: number; height: number };
}

export interface SquareFaceCrop {
  x: number;
  y: number;
  size: number;
}

export function classifyRegistrationFace(
  result: FaceLandmarkerDetectionResult | null
): RegistrationFaceResult {
  if (!result || result.message === 'Detection frame processing error') {
    return { status: 'DETECTOR_ERROR' };
  }

  if (result.faceCount > 1) return { status: 'MULTIPLE_FACES' };
  if (result.detected && result.faceCount === 1 && result.bounds) {
    return { status: 'FACE_DETECTED', bounds: result.bounds };
  }
  return { status: 'NO_FACE' };
}

export async function detectRegistrationFaceInVideo(
  video: HTMLVideoElement
): Promise<RegistrationFaceResult> {
  if (!video || video.readyState < 2 || video.videoWidth <= 0 || video.videoHeight <= 0 || video.paused) {
    return { status: 'WAITING' };
  }

  try {
    return classifyRegistrationFace(await detectFaceMesh(video));
  } catch {
    return { status: 'DETECTOR_ERROR' };
  }
}

export function getSquareFaceCrop(
  videoWidth: number,
  videoHeight: number,
  bounds: { x: number; y: number; width: number; height: number }
): SquareFaceCrop | null {
  if (
    videoWidth <= 0 || videoHeight <= 0 ||
    ![bounds.x, bounds.y, bounds.width, bounds.height].every(Number.isFinite)
  ) {
    return null;
  }

  const size = Math.min(videoWidth, videoHeight);
  const halfSize = size / 2;
  const faceCenterX = (bounds.x + bounds.width / 2) * videoWidth;
  const faceCenterY = (bounds.y + bounds.height / 2) * videoHeight;
  const centerX = Math.max(halfSize, Math.min(videoWidth - halfSize, faceCenterX));
  const centerY = Math.max(halfSize, Math.min(videoHeight - halfSize, faceCenterY));

  return { x: centerX - halfSize, y: centerY - halfSize, size };
}