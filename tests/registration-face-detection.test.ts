import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  classifyRegistrationFace,
  getSquareFaceCrop
} from '../src/utils/registrationFaceDetection';

describe('registration face detection', () => {
  it('accepts a single detected face even when it is off-center', () => {
    const result = classifyRegistrationFace({
      detected: true,
      faceCount: 1,
      bounds: { x: 0.08, y: 0.2, width: 0.3, height: 0.4 }
    });

    assert.equal(result.status, 'FACE_DETECTED');
    assert.deepEqual(result.bounds, { x: 0.08, y: 0.2, width: 0.3, height: 0.4 });
  });

  it('distinguishes no face, multiple faces, and detector errors', () => {
    assert.equal(classifyRegistrationFace({ detected: false, faceCount: 0 }).status, 'NO_FACE');
    assert.equal(classifyRegistrationFace({ detected: false, faceCount: 2 }).status, 'MULTIPLE_FACES');
    assert.equal(classifyRegistrationFace(null).status, 'DETECTOR_ERROR');
    assert.equal(
      classifyRegistrationFace({ detected: false, faceCount: 0, message: 'Detection frame processing error' }).status,
      'DETECTOR_ERROR'
    );
  });

  it('centers a square crop on an off-center face without exceeding frame bounds', () => {
    const crop = getSquareFaceCrop(640, 480, { x: 0.8, y: 0.3, width: 0.15, height: 0.2 });

    assert.deepEqual(crop, { x: 160, y: 0, size: 480 });
    assert.equal(crop!.x + crop!.size <= 640, true);
    assert.equal(crop!.y + crop!.size <= 480, true);
  });
});