import { createRequestId } from '../../utils/browserCompatibility';

import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../../context/AuthContext';
import { AttendanceOverrideRequest, School, LivenessChallengeStep } from '../../types';
import { isWithinAttendanceRadius, normalizeAttendanceRadiusMeters } from '../../utils/geofence';
import { motion, AnimatePresence } from 'motion/react';
import { GeofenceVisualMap } from './GeofenceVisualMap';
import { AttendanceConfirmation, AttendanceConfirmationSlip, isAttendanceConfirmation } from './AttendanceConfirmationSlip';
import {
  QrCode,
  MapPin,
  Camera,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  RotateCcw,
  Sparkles,
  ShieldCheck,
  Zap,
  Smile,
  Eye,
  ArrowRight,
  ArrowLeft,
  Check,
  X,
  RefreshCw,
  Keyboard,
  Loader2,
  Clock3
} from 'lucide-react';
import {
  detectFaceInVideo,
  captureSelfieFromVideo,
  analyzeGesturesFromLandmarks,
  analyzeGesturesFromCanvas,
  computeFaceQualityScore,
  isBarcodeDetectorSupported,
  FaceDetectionResult,
  FacePositionState,
  CanvasGestureResult
} from '../../utils/faceDetection';
import { detectFaceMesh, getFaceLandmarker } from '../../utils/faceLandmarker';
import jsQR from 'jsqr';

interface AttendanceScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenConcernRoom: () => void;
  assignedSchool: School | null;
  onSuccess: () => void;
  alreadyScannedToday?: boolean;
  activeWeek?: number;
}

const LIVENESS_ORDER: LivenessChallengeStep[] = ['BLINK', 'SMILE', 'TURN_LEFT', 'TURN_RIGHT'];
const LIVENESS_PROGRESS: Record<LivenessChallengeStep, number> = {
  BLINK: 25,
  SMILE: 50,
  TURN_LEFT: 75,
  TURN_RIGHT: 90,
  COMPLETED: 100
};

export const AttendanceScannerModal: React.FC<AttendanceScannerModalProps> = ({
  isOpen,
  onClose,
  onOpenConcernRoom,
  assignedSchool,
  onSuccess,
  alreadyScannedToday = false,
  activeWeek
}) => {
  const { user, token } = useAuth();

  // Verification Step: 1 = QR, 2 = IDENTITY_DETAILS, 3 = GPS, 4 = FACE_LIVENESS, 5 = COMPLETE
  const [activeStep, setActiveStep] = useState<1 | 2 | 3 | 4 | 5>(1);

  // QR Code & Identity Form State
  const [scannedQrCode, setScannedQrCode] = useState('');
  const [studentNameInput, setStudentNameInput] = useState('');
  const [indexNumberInput, setIndexNumberInput] = useState('');
  const [qrStatus, setQrStatus] = useState<'IDLE' | 'SCANNING' | 'ENTER_DETAILS' | 'VERIFYING' | 'SUCCESS' | 'ERROR'>('IDLE');
  const [qrErrorMessage, setQrErrorMessage] = useState('');
  const [isManualQrMode, setIsManualQrMode] = useState(false);
  const [manualQrInput, setManualQrInput] = useState('');
  const [barcodeSupported, setBarcodeSupported] = useState(false);

  // Loading animation state
  const [loadingProgress, setLoadingProgress] = useState(0);
  const [loadingStepText, setLoadingStepText] = useState('Initializing verification...');

  // GPS State
  const [gpsStatus, setGpsStatus] = useState<'IDLE' | 'LOCATING' | 'SUCCESS' | 'ERROR'>('IDLE');
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [calculatedDistance, setCalculatedDistance] = useState<number | null>(null);
  const [gpsErrorMessage, setGpsErrorMessage] = useState('');
  const [gpsErrorKind, setGpsErrorKind] = useState<'NONE' | 'UNSUPPORTED' | 'PERMISSION_DENIED' | 'UNAVAILABLE' | 'TIMEOUT' | 'OUTSIDE_GEOFENCE'>('NONE');
  const [gpsPermission, setGpsPermission] = useState<PermissionState | 'unknown'>('unknown');
  const gpsRequestId = useRef(0);

  // Face Liveness State
  const [livenessStep, setLivenessStep] = useState<LivenessChallengeStep>('BLINK');
  const [livenessProgress, setLivenessProgress] = useState(0);
  const [faceStatus, setFaceStatus] = useState<'IDLE' | 'SCANNING' | 'SUCCESS' | 'ERROR'>('IDLE');
  const [faceErrorMessage, setFaceErrorMessage] = useState('');
  const [faceScore, setFaceScore] = useState<number | null>(null);
  const [capturedSelfie, setCapturedSelfie] = useState<string>('');
  const [faceDetected, setFaceDetected] = useState(false);
  const [gesturesAvailable, setGesturesAvailable] = useState(false);
  const [positionState, setPositionState] = useState<FacePositionState>('SEARCHING');
  const [statusMessage, setStatusMessage] = useState<string>('Preparing camera...');
  const [cameraLoading, setCameraLoading] = useState<boolean>(false);
  const consecutiveDetectionsRef = useRef(0);
  const consecutiveMissesRef = useRef(0);

  // Concern Submission State
  const [showConcernForm, setShowConcernForm] = useState(false);
  const [concernIssue, setConcernIssue] = useState('');
  const [concernDescription, setConcernDescription] = useState('');
  const [concernNetworkIssue, setConcernNetworkIssue] = useState(false);
  const [isSubmittingConcern, setIsSubmittingConcern] = useState(false);
  const [concernMessage, setConcernMessage] = useState<string | null>(null);
  const [concernCooldownSeconds, setConcernCooldownSeconds] = useState<number | null>(null);
  const [concernSubmissionCount, setConcernSubmissionCount] = useState<number>(0);
  const [myConcerns, setMyConcerns] = useState<AttendanceOverrideRequest[]>([]);
  const [concernReplyDrafts, setConcernReplyDrafts] = useState<Record<string, string>>({});
  const [sendingReplyId, setSendingReplyId] = useState<string | null>(null);
  const concernCooldownIntervalRef = useRef<NodeJS.Timeout | null>(null);

  // Camera stream refs
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const cameraGeneration = useRef(0);
  const livenessIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [isSubmittingAttendance, setIsSubmittingAttendance] = useState(false);
  const [attendanceConfirmation, setAttendanceConfirmation] = useState<AttendanceConfirmation | null>(null);
  const submitAttendanceInFlight = useRef(false);

  // QR barcode detection loop refs
  const barcodeLoopRef = useRef<NodeJS.Timeout | null>(null);
  const barcodeDetectorRef = useRef<any>(null);
  const qrCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Face detection loop refs
  const faceDetectionIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const faceDetectionBusyRef = useRef(false);
  const noFaceDetectedSinceRef = useRef<number | null>(null);
  const lastFaceDetectionRef = useRef<FaceDetectionResult | null>(null);
  const stepsCompletedRef = useRef(0);
  const attendanceRequestId = useRef(createRequestId());

  // Detect BarcodeDetector support once
  useEffect(() => {
    let mounted = true;
    isBarcodeDetectorSupported().then(supported => {
      if (mounted) setBarcodeSupported(supported);
    });
    return () => {
      mounted = false;
    };
  }, []);

  // Reset states ONLY on the closed→open transition. The AuthContext polls the
  // user every 10s and the dashboard refreshes every 12s, which creates new
  // `user`/`assignedSchool` object references. If this effect also re-ran on
  // those updates, it would reset the whole verification flow (e.g. kick the
  // student out of the GPS error screen back to the identity step). Guarding
  // with the previous `isOpen` value ensures state is initialised exactly once
  // when the modal opens.
  const prevOpenRef = useRef(false);
  useEffect(() => {
    if (isOpen && !prevOpenRef.current) {
      const urlParams = new URLSearchParams(window.location.search);
      const urlQr = urlParams.get('qr') || '';

      // Consume the external-scan URL parameter so later internal opens of the
      // modal (without a fresh QR scan) always begin at the QR camera step.
      if (urlQr && window.history?.replaceState) {
        urlParams.delete('qr');
        const newUrl = `${window.location.pathname}${urlParams.toString() ? `?${urlParams.toString()}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', newUrl);
      }

      setStudentNameInput(user ? `${user.firstName} ${user.lastName}` : '');
      setIndexNumberInput(user ? user.indexNumber || '' : '');
      setGpsStatus('IDLE');
      setUserCoords(null);
      setCalculatedDistance(null);
      setGpsErrorMessage('');
      setLivenessStep('BLINK');
      setLivenessProgress(0);
      setFaceStatus('IDLE');
      setFaceErrorMessage('');
      setFaceScore(null);
      setAttendanceConfirmation(null);
      setCapturedSelfie('');
      setLoadingProgress(0);
      setIsManualQrMode(false);
      setManualQrInput('');
      setFaceDetected(false);
      setGesturesAvailable(false);
      stepsCompletedRef.current = 0;
      noFaceDetectedSinceRef.current = null;
      lastFaceDetectionRef.current = null;

      if (urlQr) {
        // External QR app scan via ?qr=TOKEN → the student has ALREADY scanned
        // the plaque → skip the camera scan and open directly at the Identity
        // Details step so they just confirm their info & check in.
        setActiveStep(2);
        setScannedQrCode(urlQr);
        setQrStatus('ENTER_DETAILS');
        setQrErrorMessage('');
      } else {
        // No QR scanned yet (opened internally via the app's "Mark Today's
        // Attendance" button) → ALWAYS begin at the QR camera scan step.
        setActiveStep(1);
        setScannedQrCode('');
        setQrStatus('IDLE');
        setQrErrorMessage('');
      }
    }
    prevOpenRef.current = isOpen;
    if (!isOpen) {
      stopCamera();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, user, assignedSchool]);

  // Auto-capture selfie once the liveness sequence reaches COMPLETED
  useEffect(() => {
    if (livenessStep === 'COMPLETED' && activeStep === 4) {
      const t = setTimeout(() => {
        captureFaceSelfie();
      }, 400);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [livenessStep, activeStep]);

  // Attach the camera stream to the mounted <video> element. The Step 4 video
  // element only exists while activeStep === 4, so when the face camera is
  // started the element may not be mounted yet. This effect retries the
  // attachment whenever the step / camera state changes so the live
  // face-recognition feed always shows up instead of a black frame.
  useEffect(() => {
    const video = videoRef.current;
    const stream = mediaStreamRef.current;
    if (video && stream && video.srcObject !== stream) {
      video.srcObject = stream;
      video.play().catch(() => {});
    }
  }, [activeStep, isCameraActive, faceStatus, livenessStep]);

  // Cooldown countdown timer for concern submissions
  useEffect(() => {
    if (concernCooldownSeconds !== null && concernCooldownSeconds > 0) {
      if (concernCooldownIntervalRef.current) {
        clearInterval(concernCooldownIntervalRef.current);
      }
      concernCooldownIntervalRef.current = setInterval(() => {
        setConcernCooldownSeconds(prev => {
          if (prev === null || prev <= 1) {
            if (concernCooldownIntervalRef.current) {
              clearInterval(concernCooldownIntervalRef.current);
            }
            return null;
          }
          return prev - 1;
        });
      }, 1000);
    }
    return () => {
      if (concernCooldownIntervalRef.current) {
        clearInterval(concernCooldownIntervalRef.current);
      }
    };
  }, [concernCooldownSeconds]);

  const stopCamera = () => {
    cameraGeneration.current++;
    if (barcodeLoopRef.current) {
      clearInterval(barcodeLoopRef.current);
      barcodeLoopRef.current = null;
    }
    if (faceDetectionIntervalRef.current) {
      clearInterval(faceDetectionIntervalRef.current);
      faceDetectionIntervalRef.current = null;
    }
    if (livenessIntervalRef.current) {
      clearInterval(livenessIntervalRef.current);
      livenessIntervalRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach(track => track.stop());
      mediaStreamRef.current = null;
    }
    setIsCameraActive(false);
  };

  useEffect(() => () => stopCamera(), []);

  // --- STEP 1: SCAN SCHOOL QR CODE ---

  /** Returns true if a raw token string matches the student's assigned school. */
  const isValidQrToken = (token: string): boolean => {
    if (!assignedSchool) return false;
    let t = token.trim();
    try { t = decodeURIComponent(t); } catch { /* keep the raw token */ }
    if (t.startsWith('http')) {
      try {
        const url = new URL(t);
        t = url.searchParams.get('qr') || t;
      } catch { /* keep the raw token */ }
    }
    return (
      t === assignedSchool.qrCodeToken ||
      t.includes(assignedSchool.qrCodeToken) ||
      t.includes(assignedSchool.id)
    );
  };

  const startBarcodeDetectionLoop = async () => {
    const generation = cameraGeneration.current;
    const useNativeDetector = barcodeSupported;

    // Prepare the native BarcodeDetector when available (Chrome/Chromium).
    if (useNativeDetector) {
      try {
        const BD = (window as any).BarcodeDetector;
        barcodeDetectorRef.current = new BD({ formats: ['qr_code'] });
      } catch {
        // Some browsers expose the constructor but reject its options or formats.
        // The canvas decoder below remains available in that case.
        barcodeDetectorRef.current = null;
      }
    }

    if (barcodeLoopRef.current) clearInterval(barcodeLoopRef.current);
    barcodeLoopRef.current = setInterval(async () => {
      if (generation !== cameraGeneration.current) return;
      const video = videoRef.current;
      if (!video) return;

      let value = '';

      // 1) Try native BarcodeDetector first when the browser supports it.
      if (useNativeDetector && barcodeDetectorRef.current) {
        try {
          const codes = await barcodeDetectorRef.current.detect(video);
          for (const code of codes) {
            const raw = String(code.rawValue || '');
            if (raw) {
              value = raw;
              break;
            }
          }
        } catch (err) {
          // Transient frame-read error — fall through to the jsQR decoder.
        }
      }

      // 2) Fallback: jsQR canvas-based decoding — works on ALL browsers
      //    (Safari, Firefox, mobile browsers) so the camera scanner always runs.
      if (!value) {
        try {
          const canvas = qrCanvasRef.current || document.createElement('canvas');
          qrCanvasRef.current = canvas;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (ctx && video.readyState >= 2 && video.videoWidth > 0) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const result = jsQR(imageData.data, imageData.width, imageData.height, {
              inversionAttempts: 'dontInvert'
            });
            if (result && result.data) {
              value = result.data;
            }
          }
        } catch (err) {
          // jsQR frame-read error — keep scanning.
        }
      }

      if (!value || generation !== cameraGeneration.current) return;

      // QR plaque encodes an app URL (?qr=TOKEN) or the raw token.
      let token = value;
      if (value.startsWith('http')) {
        try {
          const u = new URL(value);
          token = u.searchParams.get('qr') || token;
        } catch {
          /* keep raw value */
        }
      }

      if (isValidQrToken(token)) {
        handleVerifyQr(token);
      }
    }, 300);
  };

  const startQrCameraScan = async () => {
    if (!assignedSchool) {
      setQrStatus('ERROR');
      setQrErrorMessage('You have not been assigned to a school by administrator.');
      return;
    }

    stopCamera();
    const generation = cameraGeneration.current;
    setQrStatus('SCANNING');
    setQrErrorMessage('');

    try {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        setQrStatus('ERROR');
        setQrErrorMessage('Camera access requires HTTPS and a supported browser. Open the secure site, or enter the school QR token manually.');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 640, height: 480, facingMode: 'environment' },
        audio: false
      });
      if (generation !== cameraGeneration.current) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      mediaStreamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
      if (generation !== cameraGeneration.current) return;
      setIsCameraActive(true);
      startBarcodeDetectionLoop();
    } catch (err) {
      if (generation !== cameraGeneration.current) return;
      console.warn('Camera access error in QR scanner:', err);
      setQrStatus('ERROR');
      setQrErrorMessage(
        'Camera access was denied or unavailable. You can still enter the school QR token manually.'
      );
    }
  };

  const handleVerifyQr = (qrToken: string) => {
    if (!assignedSchool) {
      setQrStatus('ERROR');
      setQrErrorMessage('You have not been assigned to a school by administrator.');
      return;
    }

    if (!isValidQrToken(qrToken)) {
      setQrStatus('ERROR');
      setQrErrorMessage(
        `Scanned QR Code does not match your assigned school "${assignedSchool.name}".`
      );
      stopCamera();
      return;
    }

    stopCamera();
    setScannedQrCode(qrToken);
    setIsManualQrMode(false);
    setQrStatus('ENTER_DETAILS');
    setQrErrorMessage('');
    // QR successfully validated → advance to Step 2 (Identity Details & Check In)
    setActiveStep(2);
  };

  const handleStartCheckInProcess = () => {
    if (alreadyScannedToday) {
      setQrErrorMessage("You have already completed your attendance check-in for today! Students can only scan once per day.");
      setQrStatus('ERROR');
      return;
    }
    if (!studentNameInput.trim()) {
      setQrErrorMessage('Please enter your full Name before checking in.');
      return;
    }
    if (!indexNumberInput.trim()) {
      setQrErrorMessage('Please enter your Index Number before checking in.');
      return;
    }
    if (!assignedSchool) {
      setQrErrorMessage('No assigned school found for your student account.');
      return;
    }

    // Validate the QR token (either scanned or manually entered)
    const tokenToUse = isManualQrMode ? manualQrInput : scannedQrCode;
    if (!tokenToUse.trim()) {
      setQrErrorMessage('Please scan or enter the QR code token for your assigned school.');
      return;
    }
    if (!isValidQrToken(tokenToUse)) {
      setQrErrorMessage(
        `The QR code/token provided does not match your assigned school "${assignedSchool.name}".`
      );
      setQrStatus('ERROR');
      return;
    }

    setQrErrorMessage('');
    setQrStatus('VERIFYING');
    setLoadingProgress(25);
    setLoadingStepText('Validating School QR Code plaque token...');

    // Validate QR and transition to Step 3 (GPS Geofence Verification)
    setTimeout(() => {
      setLoadingProgress(75);
      setLoadingStepText(`School QR validated for ${assignedSchool.name}! Transitioning to GPS Latitude & Longitude Geofence check...`);

      setTimeout(() => {
        setLoadingProgress(100);
        setQrStatus('SUCCESS');
        setActiveStep(3);
        startGpsVerification();
      }, 500);
    }, 500);
  };

  // --- STEP 3: GPS GEOFENCE VERIFICATION (REAL GPS ONLY) ---
  const startGpsVerification = async () => {
    if (!assignedSchool) return;

    const requestId = ++gpsRequestId.current;
    let requestPermission: PermissionState | 'unknown' = 'unknown';
    const maxAttempts = 3;
    let gpsAttempts = 0;

    const tryGetLocation = () => {
      if (requestId !== gpsRequestId.current) return;
      if (!navigator.geolocation) {
        setGpsStatus('ERROR');
        setGpsErrorKind('UNSUPPORTED');
        setGpsErrorMessage('Location is unavailable because this browser does not support geolocation.');
        return;
      }

      setGpsStatus('LOCATING');
      setGpsErrorMessage(gpsAttempts > 0 ? `Trying GPS fix ${gpsAttempts + 1} of ${maxAttempts}...` : '');
      setGpsErrorKind('NONE');

      navigator.geolocation.getCurrentPosition(
        pos => {
          if (requestId !== gpsRequestId.current) return;
          setGpsPermission('granted');
          verifyDistance(pos.coords.latitude, pos.coords.longitude);
        },
        err => {
          if (requestId !== gpsRequestId.current) return;
          console.warn('Browser geolocation failed:', err, 'attempt', gpsAttempts + 1);
          const canRetry = gpsAttempts < maxAttempts - 1 && (err.code === err.TIMEOUT || err.code === err.POSITION_UNAVAILABLE || requestPermission === 'granted');
          if (canRetry) {
            gpsAttempts += 1;
            window.setTimeout(() => {
              if (requestId !== gpsRequestId.current) return;
              tryGetLocation();
            }, 1800);
            return;
          }
          setGpsStatus('ERROR');
          if (err.code === err.PERMISSION_DENIED) {
            setGpsErrorKind('PERMISSION_DENIED');
            setGpsPermission('denied');
            setGpsErrorMessage('Location permission is blocked. Please allow location access for this site in your browser settings, then retry.');
          } else if (err.code === err.TIMEOUT) {
            setGpsErrorKind('TIMEOUT');
            setGpsErrorMessage('The location request timed out. Move to an area with a clearer signal and retry.');
          } else if (requestPermission === 'granted') {
            setGpsErrorKind('UNAVAILABLE');
            setGpsErrorMessage("Location permission is allowed, but your current location could not be detected. Please make sure your device's Location/GPS is turned on and retry.");
          } else {
            setGpsErrorKind('UNAVAILABLE');
            setGpsErrorMessage('Your device could not determine a location. Check that Location/GPS is enabled, then retry.');
          }
        },
        { timeout: 12000, maximumAge: 30000, enableHighAccuracy: true }
      );
    };

    setGpsStatus('LOCATING');
    setGpsErrorMessage('');
    setGpsErrorKind('NONE');
    setUserCoords(null);
    setCalculatedDistance(null);

    if (navigator.permissions?.query) {
      try {
        const permission = await navigator.permissions.query({ name: 'geolocation' });
        if (requestId !== gpsRequestId.current) return;
        requestPermission = permission.state;
        setGpsPermission(permission.state);
      } catch {
        setGpsPermission('unknown');
      }
    } else {
      setGpsPermission('unknown');
    }

    tryGetLocation();
  };

  const verifyDistance = (userLat: number, userLng: number) => {
    if (!assignedSchool || !Number.isFinite(userLat) || !Number.isFinite(userLng)) return;
    if (typeof assignedSchool.latitude !== 'number' || typeof assignedSchool.longitude !== 'number') {
      setGpsErrorKind('UNAVAILABLE');
      setGpsErrorMessage('Attendance cannot be verified because this school has no configured location.');
      setGpsStatus('ERROR');
      return;
    }
    setUserCoords({ lat: userLat, lng: userLng });

    // Haversine distance
    const R = 6371e3;
    const φ1 = (userLat * Math.PI) / 180;
    const φ2 = (assignedSchool.latitude * Math.PI) / 180;
    const Δφ = ((assignedSchool.latitude - userLat) * Math.PI) / 180;
    const Δλ = ((assignedSchool.longitude - userLng) * Math.PI) / 180;

    const a =
      Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
      Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    const dist = Math.round(R * c);

    setCalculatedDistance(dist);

    const allowedRadiusMeters = normalizeAttendanceRadiusMeters(assignedSchool.attendanceRadiusMeters);
    if (isWithinAttendanceRadius(dist, allowedRadiusMeters)) {
      setGpsErrorKind('NONE');
      setGpsStatus('SUCCESS');
      setTimeout(() => {
        setActiveStep(4);
        startFaceCamera();
      }, 900);
    } else {
      setGpsErrorKind('OUTSIDE_GEOFENCE');
      setGpsStatus('ERROR');
      setGpsErrorMessage(
        `You are ${dist}m away from ${assignedSchool.name}. Attendance radius is ${allowedRadiusMeters}m.`
      );
    }
  };

  // --- STEP 4: FACE LIVENESS & MATCHING (REAL FACE PRESENCE REQUIRED) ---

  const startFaceCamera = async () => {
    stopCamera();
    const generation = cameraGeneration.current;
    try {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        setCameraLoading(false);
        setFaceStatus('ERROR');
        setFaceErrorMessage('Camera access requires HTTPS and a supported browser. Open the secure site to complete face verification.');
        return;
      }
      setCameraLoading(true);
      setFaceStatus('SCANNING');
      setFaceErrorMessage('');
      setLivenessStep('BLINK');
      setLivenessProgress(LIVENESS_PROGRESS.BLINK);
      setFaceDetected(false);
      setPositionState('SEARCHING');
      setStatusMessage('Preparing camera...');
      setGesturesAvailable(false);
      stepsCompletedRef.current = 0;
      consecutiveDetectionsRef.current = 0;
      consecutiveMissesRef.current = 0;
      noFaceDetectedSinceRef.current = null;
      lastFaceDetectionRef.current = null;

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'user' }, width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false
        });
      } catch {
        if (generation !== cameraGeneration.current) return;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: 'user' },
            audio: false
          });
        } catch {
          if (generation !== cameraGeneration.current) return;
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false
          });
        }
      }

      if (generation !== cameraGeneration.current) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      mediaStreamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      setIsCameraActive(true);

      setStatusMessage('Starting face verification...');
      const video = videoRef.current;
      if (video) {
        await new Promise<void>((resolve) => {
          if (video.readyState >= 2 && video.videoWidth > 0) {
            resolve();
            return;
          }
          const onLoaded = () => {
            clearTimeout(timeout);
            video.removeEventListener('loadedmetadata', onLoaded);
            video.removeEventListener('canplay', onLoaded);
            resolve();
          };
          video.addEventListener('loadedmetadata', onLoaded);
          video.addEventListener('canplay', onLoaded);
          const timeout = setTimeout(onLoaded, 1500);
        });
        await video.play().catch(() => {});
      }

      if (generation !== cameraGeneration.current) return;
      // Pre-warm landmarker
      getFaceLandmarker().catch(() => {});

      setCameraLoading(false);
      setStatusMessage('Position your face inside the frame');
      startFaceDetectionLoop();
    } catch (err: any) {
      if (generation !== cameraGeneration.current) return;
      setCameraLoading(false);
      setFaceStatus('ERROR');
      const msg =
        err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError'
          ? 'Camera permission is required to complete attendance verification. Please allow camera access in your browser settings.'
          : 'Camera access failed. Please ensure your camera is not being used by another app and try again.';
      setFaceErrorMessage(msg);
    }
  };

  const startFaceDetectionLoop = () => {
    const generation = cameraGeneration.current;
    if (faceDetectionIntervalRef.current) {
      clearInterval(faceDetectionIntervalRef.current);
    }
    faceDetectionIntervalRef.current = setInterval(async () => {
      if (generation !== cameraGeneration.current || faceDetectionBusyRef.current) return;
      const video = videoRef.current;
      if (!video || !mediaStreamRef.current || video.readyState < 2 || video.videoWidth === 0) return;
      faceDetectionBusyRef.current = true;

      try {
        const result = await detectFaceInVideo(video);
        if (generation !== cameraGeneration.current) return;
        lastFaceDetectionRef.current = result;

        if (result.detected && result.positionState !== 'MULTIPLE_FACES') {
          consecutiveMissesRef.current = 0;
          consecutiveDetectionsRef.current += 1;

          if (consecutiveDetectionsRef.current >= 2) {
            setFaceDetected(true);
            setPositionState(result.positionState || 'OPTIMAL');
            setStatusMessage(result.message || 'Face detected ✓');
          }
        } else {
          consecutiveDetectionsRef.current = 0;
          consecutiveMissesRef.current += 1;

          if (consecutiveMissesRef.current >= 4) {
            setFaceDetected(false);
            setPositionState(result.positionState || 'SEARCHING');
            setStatusMessage(result.message || 'Position your face inside the frame');
          }
        }

        const landmarks = result.landmarks?.positions || [];
        const hasLandmarks = landmarks.length > 20;
        setGesturesAvailable(hasLandmarks);

        let gestures = { blinking: false, smiling: false, turningLeft: false, turningRight: false, facePresent: result.detected };
        if (hasLandmarks) {
          gestures = analyzeGesturesFromLandmarks(landmarks, result.bounds);
        } else if (result.detected) {
          const canvasRes = analyzeGesturesFromCanvas(video);
          gestures = {
            blinking: canvasRes.blinking,
            smiling: canvasRes.smiling,
            turningLeft: canvasRes.turningLeft,
            turningRight: canvasRes.turningRight,
            facePresent: canvasRes.facePresent
          };
        }

        if (result.detected) {
          setLivenessStep(current => {
            switch (current) {
              case 'BLINK':
                if (gestures.blinking) {
                  stepsCompletedRef.current = 1;
                  setLivenessProgress(LIVENESS_PROGRESS.SMILE);
                  return 'SMILE';
                }
                return current;
              case 'SMILE':
                if (gestures.smiling) {
                  stepsCompletedRef.current = 2;
                  setLivenessProgress(LIVENESS_PROGRESS.TURN_LEFT);
                  return 'TURN_LEFT';
                }
                return current;
              case 'TURN_LEFT':
                if (gestures.turningLeft) {
                  stepsCompletedRef.current = 3;
                  setLivenessProgress(LIVENESS_PROGRESS.TURN_RIGHT);
                  return 'TURN_RIGHT';
                }
                return current;
              case 'TURN_RIGHT':
                if (gestures.turningRight) {
                  stepsCompletedRef.current = 4;
                  setLivenessProgress(LIVENESS_PROGRESS.COMPLETED);
                  return 'COMPLETED';
                }
                return current;
              default:
                return current;
            }
          });
        }
      } catch (err) {
        console.warn('Error in face detection loop:', err);
      } finally {
        faceDetectionBusyRef.current = false;
      }
    }, 160);
  };

  const handleManualGestureConfirm = () => {
    if (!faceDetected) {
      setFaceStatus('ERROR');
      setFaceErrorMessage('No face detected. Please center your face in the frame, then confirm the gesture.');
      return;
    }

    const idx = LIVENESS_ORDER.indexOf(livenessStep);
    if (idx < 0 || idx >= LIVENESS_ORDER.length - 1) {
      stepsCompletedRef.current = 4;
      setLivenessProgress(LIVENESS_PROGRESS.COMPLETED);
      setLivenessStep('COMPLETED');
      return;
    }
    stepsCompletedRef.current = idx + 1;
    const next = LIVENESS_ORDER[idx + 1];
    setLivenessStep(next);
    setLivenessProgress(LIVENESS_PROGRESS[next]);
  };

  const captureFaceSelfie = async () => {
    const video = videoRef.current;
    if (!video) {
      setFaceStatus('ERROR');
      setFaceErrorMessage('Camera unavailable. Please retry face verification.');
      return;
    }

    // Verify a face is genuinely present at capture time.
    const detection = await detectFaceInVideo(video);
    lastFaceDetectionRef.current = detection;
    if (!detection.detected) {
      setFaceStatus('ERROR');
      setFaceErrorMessage(
        'No face detected at capture time. Please restart and keep your face centered during the entire process.'
      );
      setLivenessStep('BLINK');
      setLivenessProgress(LIVENESS_PROGRESS.BLINK);
      stepsCompletedRef.current = 0;
      return;
    }

    const selfie = captureSelfieFromVideo(video, true);
    setCapturedSelfie(selfie || user?.profilePhotoUrl || '');
    stopCamera();

    // Real, detection-derived score (not random).
    const score = computeFaceQualityScore(detection, {
      stepsCompleted: stepsCompletedRef.current,
      totalSteps: 4
    });
    setFaceScore(score);
    setFaceStatus('SUCCESS');

    submitAttendanceRecord(score);
  };

  const submitAttendanceRecord = async (matchScore: number) => {
    if (!user || !token || !assignedSchool || isSubmittingAttendance || submitAttendanceInFlight.current) return;
    const allowedRadiusMeters = normalizeAttendanceRadiusMeters(assignedSchool.attendanceRadiusMeters);
    if (gpsStatus !== 'SUCCESS' || !userCoords || calculatedDistance === null || calculatedDistance > allowedRadiusMeters) {
      setFaceStatus('ERROR');
      setFaceErrorMessage('A fresh location fix inside the assigned school boundary is required before check-in.');
      return;
    }

    try {
      submitAttendanceInFlight.current = true;
      setIsSubmittingAttendance(true);
      const res = await fetch('/api/attendance/check-in', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Idempotency-Key': attendanceRequestId.current, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({
          studentUserId: user.id,
          scannedQrCode: scannedQrCode || assignedSchool.qrCodeToken,
          latitude: userCoords.lat,
          longitude: userCoords.lng,
          livenessVerified: true,
          faceDetected: true,
          faceMatchScore: matchScore,
          selfiePhotoUrl: capturedSelfie || user.profilePhotoUrl,
          weekNumber: activeWeek
        })
      });

      const data = await res.json().catch(() => null);
      if (res.ok && isAttendanceConfirmation(data, 'CHECK-IN', user.id)) {
        setAttendanceConfirmation(data);
        setActiveStep(5);
        onSuccess();
      } else {
        setFaceStatus('ERROR');
        setFaceErrorMessage(res.ok
          ? 'Attendance was recorded, but the confirmation details could not be verified. Your attendance status will refresh; please do not submit again.'
          : data?.error || "You have already checked in for today's session!");
        if (res.ok) onSuccess();
      }
    } catch (err) {
      console.error('Check in submission error:', err);
      setFaceStatus('ERROR');
      setFaceErrorMessage('Network error while submitting attendance. Please try again.');
    } finally {
      submitAttendanceInFlight.current = false;
      setIsSubmittingAttendance(false);
    }
  };

  const submitConcern = async () => {
    if (!user || !token || !assignedSchool || !concernIssue || !concernDescription.trim()) {
      setConcernMessage('Please fill in all required fields.');
      return;
    }

    setIsSubmittingConcern(true);
    setConcernMessage(null);
    setConcernCooldownSeconds(null);

    try {
      const res = await fetch('/api/attendance/override-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({
          studentUserId: user.id,
          schoolId: assignedSchool.id,
          issue: concernIssue,
          problemDescription: concernDescription,
          latitude: userCoords?.lat || assignedSchool.latitude,
          longitude: userCoords?.lng || assignedSchool.longitude,
          distanceMeters: calculatedDistance || null,
          networkIssue: concernNetworkIssue,
          faceAttempts: stepsCompletedRef.current || null
        })
      });

      const data = await res.json().catch(() => ({}));

      if (res.ok) {
        // Success: Show toast notification
        setConcernMessage('✓ Your concern has been submitted successfully! Waiting for admin approval.');
        setConcernSubmissionCount(data.submissionCount || 1);
        await loadMyConcerns();
        
        // Auto-reset after 3 seconds
        setTimeout(() => {
          setShowConcernForm(false);
          setConcernIssue('');
          setConcernDescription('');
          setConcernNetworkIssue(false);
          setConcernMessage(null);
        }, 3000);
      } else {
        // Error with possible cooldown
        if (data.cooldownSeconds) {
          setConcernMessage(data.error || 'Unable to submit concern. Please try again.');
          setConcernCooldownSeconds(data.cooldownSeconds);
          setConcernSubmissionCount(data.submissionCount || 0);
        } else {
          setConcernMessage(data.error || 'Unable to submit concern. Please try again.');
        }
      }
    } catch (err) {
      console.error('Concern submission error:', err);
      setConcernMessage('Network error while submitting concern. Please try again.');
    } finally {
      setIsSubmittingConcern(false);
    }
  };

  const loadMyConcerns = async () => {
    if (!token || !user || user.role !== 'STUDENT') return;
    try {
      const response = await fetch('/api/student/concerns', { headers: { Authorization: `Bearer ${token}` } });
      if (!response.ok) return;
      const data = await response.json();
      setMyConcerns(Array.isArray(data.requests) ? data.requests : []);
    } catch {
      // The next polling pass retries without interrupting attendance.
    }
  };

  const sendConcernFollowUp = async (requestId: string) => {
    const message = concernReplyDrafts[requestId]?.trim();
    if (!token || !message) return;
    setSendingReplyId(requestId);
    try {
      const response = await fetch(`/api/student/concerns/${requestId}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ message })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Could not send your follow-up.');
      setConcernReplyDrafts(current => ({ ...current, [requestId]: '' }));
      await loadMyConcerns();
    } catch (error: any) {
      setConcernMessage(error?.message || 'Could not send your follow-up.');
    } finally {
      setSendingReplyId(null);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-emerald-950/80 backdrop-blur-md animate-in fade-in duration-200">
      <div className={`w-full bg-white shadow-2xl border border-slate-200 overflow-hidden flex flex-col ${activeStep === 5 ? 'max-w-xl rounded-lg max-h-[94dvh]' : 'max-w-xl rounded-3xl max-h-[90vh]'}`}>
        {/* Header */}
        {activeStep !== 5 && <div className="bg-gradient-to-r from-emerald-950 via-emerald-800 to-yellow-600 text-white p-5 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-yellow-400 text-emerald-950 flex items-center justify-center font-bold">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-black text-lg">Attendance Verification Engine</h3>
              <p className="text-xs text-yellow-300 font-medium">
                {assignedSchool ? assignedSchool.name : 'STS Out-Post'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-white/20 text-white transition-all"
          >
            <X className="w-5 h-5" />
          </button>
        </div>}

        {/* Step Progress Bar */}
        {activeStep !== 5 && <div className="bg-slate-100 px-6 py-3 border-b border-slate-200 flex items-center justify-between text-xs font-bold text-slate-700">
          <div className={`flex items-center gap-1.5 ${activeStep >= 1 ? 'text-emerald-700' : 'text-slate-400'}`}>
            <QrCode className="w-4 h-4" />
            <span>1. QR Scan</span>
          </div>
          <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
          <div className={`flex items-center gap-1.5 ${activeStep >= 2 ? 'text-emerald-700' : 'text-slate-400'}`}>
            <ShieldCheck className="w-4 h-4" />
            <span>2. Identity</span>
          </div>
          <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
          <div className={`flex items-center gap-1.5 ${activeStep >= 3 ? 'text-emerald-700' : 'text-slate-400'}`}>
            <MapPin className="w-4 h-4" />
            <span>3. GPS Radius</span>
          </div>
          <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
          <div className={`flex items-center gap-1.5 ${activeStep >= 4 ? 'text-emerald-700' : 'text-slate-400'}`}>
            <Camera className="w-4 h-4" />
            <span>4. Face</span>
          </div>
        </div>}

        {/* Modal Body Content */}
        <div className={`${activeStep === 5 ? 'p-0' : 'p-6'} overflow-y-auto flex-1`}>
          {alreadyScannedToday && activeStep !== 5 && (
            <div className="mb-4 p-4 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-900 text-xs font-semibold flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold text-amber-950 block mb-0.5">Daily Attendance Limit Reached</span>
                You have already completed your attendance scan for today. Students can only scan once per day.
              </div>
            </div>
          )}

          {activeStep !== 5 && <button type="button" onClick={onOpenConcernRoom} className="mb-4 inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100">
            <AlertTriangle className="h-4 w-4" /> Concern Room
          </button>}

          {/* CONCERN SUBMISSION FORM */}
          {false && showConcernForm && (
            <div className="space-y-4">
              <div className="text-center space-y-2 mb-4">
                <h4 className="text-lg font-black text-slate-900">Report Attendance Concern</h4>
                <p className="text-xs text-slate-500 font-medium">
                  Describe the issue you're experiencing. Your concern will be reviewed by the admin.
                </p>
                {concernSubmissionCount > 0 && (
                  <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-amber-100 border border-amber-300 text-amber-900 text-[11px] font-bold">
                    <span>Submissions today: {concernSubmissionCount}/3</span>
                    <div className="flex gap-1">
                      {[...Array(3)].map((_, i) => (
                        <div
                          key={i}
                          className={`w-2 h-2 rounded-full ${
                            i < concernSubmissionCount ? 'bg-amber-600' : 'bg-amber-300'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                    Issue Type *
                  </label>
                  <select
                    value={concernIssue}
                    onChange={(e) => setConcernIssue(e.target.value)}
                    disabled={concernCooldownSeconds !== null}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-900 focus:ring-2 focus:ring-emerald-500 focus:outline-none disabled:bg-slate-100 disabled:text-slate-500"
                  >
                    <option value="">Select an issue...</option>
                    <option value="CAMERA_FAILED">Camera Failed</option>
                    <option value="GPS_UNAVAILABLE">GPS Unavailable</option>
                    <option value="NETWORK_ISSUE">Network Issue</option>
                    <option value="FACE_DETECTION_FAILED">Face Detection Failed</option>
                    <option value="LOCATION_PERMISSION">Location Permission Issue</option>
                    <option value="OTHER">Other</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                    Problem Description *
                  </label>
                  <textarea
                    value={concernDescription}
                    onChange={(e) => setConcernDescription(e.target.value)}
                    disabled={concernCooldownSeconds !== null}
                    placeholder="Describe the issue you encountered in detail..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-900 focus:ring-2 focus:ring-emerald-500 focus:outline-none resize-none h-24 disabled:bg-slate-100 disabled:text-slate-500"
                  />
                </div>

                <label className="flex items-center gap-3 p-3 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer transition disabled:opacity-50 disabled:cursor-not-allowed">
                  <input
                    type="checkbox"
                    checked={concernNetworkIssue}
                    onChange={(e) => setConcernNetworkIssue(e.target.checked)}
                    disabled={concernCooldownSeconds !== null}
                    className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span className="text-xs font-semibold text-slate-700">I'm experiencing a network connectivity issue</span>
                </label>
              </div>

              {concernMessage && (
                <div className={`p-4 rounded-2xl text-xs font-semibold flex items-start gap-3 ${
                  concernMessage?.includes('✓')
                    ? 'bg-emerald-50 border border-emerald-200 text-emerald-900'
                    : 'bg-rose-50 border border-rose-200 text-rose-900'
                }`}>
                  <div className="shrink-0 pt-0.5">
                    {concernMessage?.includes('✓') ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                    ) : (
                      <AlertTriangle className="w-5 h-5 text-rose-600" />
                    )}
                  </div>
                  <div>
                    <p>{concernMessage}</p>
                    {concernCooldownSeconds !== null && (
                      <p className="mt-2 text-[11px] font-bold">
                        Please wait {concernCooldownSeconds}s before submitting another concern.
                      </p>
                    )}
                  </div>
                </div>
              )}

              <div className="flex gap-3 pt-2">
                <button
                  onClick={submitConcern}
                  disabled={isSubmittingConcern || !concernIssue || !concernDescription.trim() || concernCooldownSeconds !== null}
                  className={`flex-1 py-3 px-4 text-white font-bold text-xs rounded-xl shadow-md transition-all active:scale-98 flex items-center justify-center gap-2 ${
                    concernCooldownSeconds !== null
                      ? 'bg-slate-400 cursor-not-allowed'
                      : isSubmittingConcern
                        ? 'bg-emerald-600'
                        : 'bg-emerald-600 hover:bg-emerald-700 active:scale-98'
                  } disabled:opacity-60 disabled:cursor-not-allowed`}
                >
                  {isSubmittingConcern ? (
                    <>
                      <motion.div
                        animate={{ rotate: 360 }}
                        transition={{ repeat: Infinity, duration: 1, ease: 'linear' }}
                        className="w-4 h-4"
                      >
                        <Loader2 className="w-4 h-4" />
                      </motion.div>
                      <span>Submitting...</span>
                    </>
                  ) : concernCooldownSeconds !== null ? (
                    <>
                      <Clock3 className="w-4 h-4" />
                      <span>Wait {concernCooldownSeconds}s</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4" />
                      <span>Submit Concern</span>
                    </>
                  )}
                </button>
                <button
                  onClick={() => {
                    setShowConcernForm(false);
                    setConcernMessage(null);
                  }}
                  disabled={isSubmittingConcern}
                  className="flex-1 py-3 px-4 bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold text-xs rounded-xl transition-all active:scale-98 disabled:opacity-50"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {false && <section className="mt-8 border-t border-slate-200 pt-5" aria-labelledby="my-concerns-heading">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h4 id="my-concerns-heading" className="text-base font-black text-slate-900">My concerns</h4>
                <p className="mt-1 text-xs text-slate-500">Your submitted concerns and Admin responses.</p>
              </div>
              <button type="button" onClick={() => void loadMyConcerns()} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">Refresh</button>
            </div>
            {myConcerns.length === 0 ? (
              <p className="mt-4 rounded-lg border border-dashed border-slate-300 p-4 text-xs text-slate-500">You have not submitted any concerns.</p>
            ) : (
              <div className="mt-4 space-y-3">
                {myConcerns.map(concern => (
                  <article key={concern.id} className="rounded-xl border border-slate-200 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h5 className="text-sm font-bold text-slate-900">{concern.issue}</h5>
                        <p className="mt-1 text-[11px] text-slate-500">{new Date(concern.submittedAt).toLocaleString()} · {concern.schoolName} · Level {concern.level || user?.level || 'not recorded'}</p>
                      </div>
                      <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-bold uppercase text-slate-700">{concern.status}</span>
                    </div>
                    <div className="mt-3 space-y-2">
                      {(concern.messages || []).map((entry, index) => (
                        <div key={`${entry.createdAt}-${index}`} className={`rounded-lg p-3 ${entry.senderRole === 'ADMIN' ? 'bg-emerald-50' : 'bg-slate-50'}`}>
                          <div className="flex justify-between gap-3 text-[10px] font-bold text-slate-600"><span>{entry.senderRole === 'ADMIN' ? 'Admin' : 'You'}</span><time>{new Date(entry.createdAt).toLocaleString()}</time></div>
                          <p className="mt-1 whitespace-pre-wrap text-xs text-slate-800">{entry.message}</p>
                        </div>
                      ))}
                    </div>
                    {!concern.archivedAt && (
                      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                        <textarea value={concernReplyDrafts[concern.id] || ''} onChange={event => setConcernReplyDrafts(current => ({ ...current, [concern.id]: event.target.value }))} rows={2} className="min-w-0 flex-1 rounded-lg border border-slate-300 p-2.5 text-xs" placeholder="Add a follow-up message" />
                        <button type="button" onClick={() => void sendConcernFollowUp(concern.id)} disabled={sendingReplyId === concern.id || !concernReplyDrafts[concern.id]?.trim()} className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{sendingReplyId === concern.id ? 'Sending...' : 'Send Follow-up'}</button>
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>}

          {/* STEP 1: QR CODE VERIFICATION */}
          {activeStep === 1 && (
            <div className="space-y-5">
              {qrStatus === 'IDLE' && (
                <div className="space-y-5 text-center">
                  <div className="inline-flex p-4 rounded-3xl bg-emerald-50 text-emerald-700 mb-1">
                    <QrCode className="w-12 h-12" />
                  </div>
                  <div>
                    <h4 className="text-lg font-bold text-slate-900">Step 1: Scan School QR Code</h4>
                    <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                      Scan your assigned school's permanent QR code plaque at your placement out-post.
                    </p>
                  </div>

                  {assignedSchool ? (
                    <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-left text-xs font-medium text-emerald-900">
                      <div className="text-[11px] uppercase tracking-wider text-emerald-700 font-bold mb-0.5">Assigned Placement Post</div>
                      <div className="text-slate-900 font-black text-sm">{assignedSchool.name}</div>
                    </div>
                  ) : (
                    <div className="p-3 bg-rose-50 text-rose-700 text-xs rounded-xl font-medium">
                      No assigned school found for this student account!
                    </div>
                  )}

                  {/* QR Code Action Buttons */}
                  <div className="space-y-3 pt-2">
                    <button
                      onClick={startQrCameraScan}
                      className="w-full py-4 px-4 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-sm rounded-2xl shadow-lg shadow-emerald-700/20 flex items-center justify-center gap-2 transition-all active:scale-98"
                    >
                      <Camera className="w-5 h-5 text-yellow-400 animate-pulse" />
                      <span>Scan School QR Code with Camera</span>
                    </button>

                    <button
                      onClick={() => {
                        setIsManualQrMode(true);
                        setQrStatus('ENTER_DETAILS');
                        setQrErrorMessage('');
                        setActiveStep(2);
                      }}
                      className="w-full py-3 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-2xl flex items-center justify-center gap-2 transition-all"
                    >
                      <Keyboard className="w-4 h-4" />
                      <span>Enter QR Code Token Manually</span>
                    </button>
                  </div>
                </div>
              )}

              {/* LIVE CAMERA QR SCANNER FRAME */}
              {qrStatus === 'SCANNING' && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="space-y-4 text-center"
                >
                  <div className="relative w-full h-64 bg-slate-900 rounded-3xl overflow-hidden border-2 border-emerald-500 shadow-xl flex items-center justify-center">
                    <video
                      ref={videoRef}
                      autoPlay
                      playsInline
                      muted
                      className="absolute inset-0 w-full h-full object-cover"
                    />

                    {/* Dark camera backdrop grid when no physical webcam feed is attached */}
                    {!isCameraActive && (
                      <div className="absolute inset-0 bg-slate-950 flex flex-col items-center justify-center p-4 text-slate-400">
                        <Camera className="w-12 h-12 text-emerald-500 animate-bounce mb-2" />
                        <p className="text-xs font-semibold text-slate-300">Camera Active &amp; Scanning QR Code...</p>
                        <p className="text-[10px] text-slate-500 mt-1">Point your camera at {assignedSchool?.name || 'School'} QR Code plaque</p>
                      </div>
                    )}

                    {/* Animated Scanning Reticle Frame */}
                    <div className="relative z-10 w-48 h-48 border-2 border-emerald-400/80 rounded-2xl flex items-center justify-center shadow-[0_0_30px_rgba(16,185,129,0.3)]">
                      <div className="absolute -top-1 -left-1 w-6 h-6 border-t-4 border-l-4 border-emerald-400 rounded-tl-lg" />
                      <div className="absolute -top-1 -right-1 w-6 h-6 border-t-4 border-r-4 border-emerald-400 rounded-tr-lg" />
                      <div className="absolute -bottom-1 -left-1 w-6 h-6 border-b-4 border-l-4 border-emerald-400 rounded-bl-lg" />
                      <div className="absolute -bottom-1 -right-1 w-6 h-6 border-b-4 border-r-4 border-emerald-400 rounded-br-lg" />

                      {/* Moving laser scanner line */}
                      <motion.div
                        className="w-full h-1 bg-gradient-to-r from-transparent via-emerald-400 to-transparent shadow-[0_0_15px_#10b981]"
                        animate={{ y: [-80, 80, -80] }}
                        transition={{ repeat: Infinity, duration: 2, ease: 'easeInOut' }}
                      />
                    </div>

                    <div className="absolute bottom-3 left-3 right-3 bg-slate-900/80 backdrop-blur-md px-3 py-1.5 rounded-xl border border-white/10 text-[11px] text-emerald-300 font-mono font-bold flex items-center justify-between">
                      <span className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                        Decoding Real QR Code...
                      </span>
                      <span className="text-emerald-400 font-sans text-[10px]">
                        {barcodeSupported ? 'BarcodeDetector' : 'jsQR Engine'}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2 pt-1">

                    <button
                      onClick={() => {
                        stopCamera();
                        setIsManualQrMode(true);
                        setQrStatus('ENTER_DETAILS');
                        setQrErrorMessage('');
                        setActiveStep(2);
                      }}
                      className="w-full py-3.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-2xl flex items-center justify-center gap-2 transition-all"
                    >
                      <Keyboard className="w-4 h-4" />
                      Enter QR Token Manually
                    </button>

                    <button
                      onClick={() => {
                        stopCamera();
                        setQrStatus('IDLE');
                      }}
                      className="w-full py-2 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-xl transition-all"
                    >
                      Cancel Camera Scan
                    </button>
                  </div>
                </motion.div>
              )}

              {qrErrorMessage && (
                <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-center gap-3 text-left">
                  <XCircle className="w-6 h-6 text-rose-600 shrink-0" />
                  <div>
                    <h5 className="font-bold text-rose-900">Check-In Failed</h5>
                    <p className="mt-0.5">{qrErrorMessage}</p>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* STEP 2: CONFIRM IDENTITY & CHECK IN */}
          {activeStep === 2 && (
            <div className="space-y-5">
              {/* FRAME FOR USER TO ENTER NAME, INDEX NUMBER AND CLICK CHECK IN */}
              {qrStatus === 'ENTER_DETAILS' && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="space-y-4"
                >
                  <div className="text-center">
                    <div className="inline-flex p-3 rounded-2xl bg-amber-100 text-amber-800 mb-2">
                      <ShieldCheck className="w-8 h-8" />
                    </div>
                    <h4 className="text-xl font-black text-slate-900">Confirm Identity &amp; Check In</h4>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Verify your details for <strong className="text-emerald-800">{assignedSchool?.name}</strong> check-in
                    </p>
                  </div>

                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                        Full Student Name *
                      </label>
                      <input
                        type="text"
                        value={studentNameInput}
                        onChange={(e) => setStudentNameInput(e.target.value)}
                        placeholder="e.g. Kwame Kofi Mensah"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-900 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                        Index Number *
                      </label>
                      <input
                        type="text"
                        value={indexNumberInput}
                        onChange={(e) => setIndexNumberInput(e.target.value)}
                        placeholder="e.g. FSCE/JHS/25/0022"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-xs font-mono font-bold text-slate-900 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                      />
                    </div>

                    {isManualQrMode ? (
                      <div>
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                          Assigned School QR Code Token (Manual Entry) *
                        </label>
                        <input
                          type="text"
                          value={manualQrInput}
                          onChange={(e) => setManualQrInput(e.target.value)}
                          placeholder="e.g. STS-SCH-ASSINSOUTH-01"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-xs font-mono font-bold text-slate-900 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                        />
                        <p className="text-[10px] text-slate-500 mt-1">
                          Enter the QR token printed on your assigned school's QR plaque badge.
                        </p>
                      </div>
                    ) : (
                      <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-800 font-medium flex items-center justify-between">
                        <span>Assigned QR Code Token:</span>
                        <span className="font-mono font-bold text-emerald-900">{scannedQrCode}</span>
                      </div>
                    )}
                  </div>

                  <button
                    onClick={handleStartCheckInProcess}
                    className="w-full py-4 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-sm rounded-2xl shadow-xl shadow-emerald-700/20 flex items-center justify-center gap-2 transition-all active:scale-98"
                  >
                    <Zap className="w-5 h-5 text-yellow-400" />
                    <span>Check In Now</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </motion.div>
              )}

              {/* NICE LOADING FRAME DURING PROCESSING */}
              {qrStatus === 'VERIFYING' && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="py-8 px-4 text-center space-y-6"
                >
                  <div className="relative w-24 h-24 mx-auto flex items-center justify-center">
                    <div className="absolute inset-0 rounded-full border-4 border-emerald-200 border-t-emerald-600 animate-spin" />
                    <div className="w-16 h-16 rounded-full bg-emerald-700 text-white flex items-center justify-center shadow-lg">
                      <QrCode className="w-8 h-8 animate-pulse" />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <h4 className="text-xl font-black text-slate-900">Processing Check-In...</h4>
                    <p className="text-xs font-semibold text-emerald-700 animate-pulse">
                      {loadingStepText}
                    </p>
                  </div>

                  {/* Progress bar */}
                  <div className="max-w-xs mx-auto space-y-1">
                    <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden border border-slate-200">
                      <motion.div
                        className="h-full bg-gradient-to-r from-emerald-500 to-teal-400"
                        animate={{ width: `${loadingProgress}%` }}
                        transition={{ duration: 0.4 }}
                      />
                    </div>
                    <div className="text-[10px] text-slate-400 font-mono font-bold text-right">
                      {loadingProgress}%
                    </div>
                  </div>
                </motion.div>
              )}

              {qrErrorMessage && (
                <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-center gap-3 text-left">
                  <XCircle className="w-6 h-6 text-rose-600 shrink-0" />
                  <div>
                    <h5 className="font-bold text-rose-900">Check-In Failed</h5>
                    <p className="mt-0.5">{qrErrorMessage}</p>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* STEP 3: GPS VERIFICATION */}
          {activeStep === 3 && (
            <div className="space-y-4 text-center">
              <div>
                <h4 className="text-lg font-black text-slate-900">Step 3: Geofence Location Verification</h4>
                <p className="text-xs text-slate-500 mt-0.5 max-w-md mx-auto font-medium">
                  Interactive real-time GPS telemetry showing your position relative to {assignedSchool?.name || 'School'} geofence boundary.
                </p>
              </div>

              {/* VISUAL MAP COMPONENT */}
              {assignedSchool && (
                <GeofenceVisualMap
                  school={assignedSchool}
                  userCoords={userCoords}
                  calculatedDistance={calculatedDistance}
                />
              )}

              {gpsStatus === 'LOCATING' && (
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col items-center gap-2">
                  <div className="w-7 h-7 border-3 border-emerald-600 border-t-transparent rounded-full animate-spin" />
                  <span className="text-xs font-bold text-slate-700">Acquiring Live GPS Satellite Signal...</span>
                </div>
              )}

              {gpsStatus === 'SUCCESS' && (
                <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs text-left space-y-1.5">
                  <div className="flex items-center justify-between font-bold">
                    <span className="flex items-center gap-1.5 text-emerald-800">
                      <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                      Geofence Radius Verified!
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-600 text-white font-mono font-bold">
                      {calculatedDistance}m away
                    </span>
                  </div>
                  <p className="text-slate-600 font-medium">
                    You are safely within the required {assignedSchool?.attendanceRadiusMeters}m perimeter radius of {assignedSchool?.name}.
                  </p>
                </div>
              )}

              {gpsStatus === 'ERROR' && (
                <div className="space-y-3">
                  <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 text-xs font-medium text-left flex items-start gap-3">
                    <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                    <div>
                      <h5 className="font-bold">{gpsErrorKind === 'OUTSIDE_GEOFENCE' ? 'Location Detected Outside School Radius' : gpsErrorKind === 'PERMISSION_DENIED' ? 'Location Permission Blocked' : gpsErrorKind === 'TIMEOUT' ? 'Location Request Timed Out' : 'Location Unavailable'}</h5>
                      <p className="mt-0.5">{gpsErrorMessage}</p>
                    </div>
                  </div>

                  <button
                    onClick={startGpsVerification}
                    className="w-full py-3 text-xs font-black text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-md transition-all active:scale-98 flex items-center justify-center gap-2"
                  >
                    <RefreshCw className="w-4 h-4" />
                    Retry Location
                  </button>

                  <button
                    onClick={onOpenConcernRoom}
                    className="w-full py-3 text-xs font-black text-slate-900 bg-amber-300 hover:bg-amber-400 rounded-xl shadow-md transition-all active:scale-98 flex items-center justify-center gap-2"
                  >
                    <AlertTriangle className="w-4 h-4" />
                    Open Concern Room
                  </button>
                </div>
              )}
            </div>
          )}

          {/* STEP 4: FACE LIVENESS & MATCH */}
          {activeStep === 4 && (
            <div className="space-y-4">
              {/* Top Small Header */}
              <div className="flex items-center justify-between px-1">
                <div className="text-left">
                  <h4 className="text-base font-black text-slate-900">Live Face Verification</h4>
                  <p className="text-xs text-slate-500 font-medium">Step 4 of 4</p>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-extrabold">
                  Front Camera
                </span>
              </div>

              {/* Large Live Camera Preview with Subtle Face Guide */}
              <div className="relative w-full aspect-[4/3] max-h-[380px] bg-slate-950 rounded-3xl overflow-hidden border-2 border-slate-800 shadow-xl flex items-center justify-center">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover scale-x-[-1]"
                />

                {/* Subtle Oval Face Guide Overlay */}
                <div className="absolute inset-0 pointer-events-none flex items-center justify-center p-4">
                  <div
                    className={`w-[60%] h-[78%] max-w-[240px] max-h-[290px] rounded-[46%] border-2 transition-all duration-300 relative flex items-center justify-center ${
                      faceDetected && positionState === 'OPTIMAL'
                        ? 'border-emerald-400 shadow-[0_0_24px_rgba(16,185,129,0.4)]'
                        : faceDetected
                          ? 'border-amber-400 shadow-[0_0_18px_rgba(245,158,11,0.3)]'
                          : 'border-white/50 border-dashed'
                    }`}
                  />
                </div>

                {/* Loading state spinner */}
                {cameraLoading && (
                  <div className="absolute inset-0 bg-slate-950 flex flex-col items-center justify-center p-4 text-white space-y-2 z-20">
                    <Loader2 className="w-8 h-8 text-emerald-400 animate-spin" />
                    <span className="text-xs font-bold text-slate-200">{statusMessage}</span>
                  </div>
                )}

                {/* Single Clean Floating Status Badge */}
                {!cameraLoading && (
                  <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10">
                    <div
                      className={`px-3.5 py-1.5 rounded-full backdrop-blur-md border text-xs font-bold shadow-lg flex items-center gap-2 whitespace-nowrap transition-all ${
                        !isCameraActive
                          ? 'bg-slate-900/85 border-slate-700 text-slate-300'
                          : positionState === 'MULTIPLE_FACES'
                            ? 'bg-rose-950/90 border-rose-500/60 text-rose-300'
                            : !faceDetected
                              ? 'bg-slate-900/85 border-rose-500/40 text-rose-300'
                              : positionState === 'OPTIMAL'
                                ? 'bg-emerald-950/85 border-emerald-500/60 text-emerald-300'
                                : 'bg-amber-950/85 border-amber-500/60 text-amber-300'
                      }`}
                    >
                      <span
                        className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                          !isCameraActive
                            ? 'bg-slate-400'
                            : positionState === 'MULTIPLE_FACES'
                              ? 'bg-rose-500 animate-ping'
                              : !faceDetected
                                ? 'bg-rose-500 animate-pulse'
                                : positionState === 'OPTIMAL'
                                  ? 'bg-emerald-400'
                                  : 'bg-amber-400'
                        }`}
                      />
                      <span>
                        {statusMessage || (faceDetected ? 'Face detected ✓' : 'Position your face inside the frame')}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Controls BELOW the Camera */}
              <div className="space-y-3 text-left">
                {/* Current Liveness Instruction */}
                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-emerald-700 text-white flex items-center justify-center font-bold shrink-0 shadow-md">
                      {livenessStep === 'BLINK' && <Eye className="w-5 h-5 animate-pulse text-yellow-300" />}
                      {livenessStep === 'SMILE' && <Smile className="w-5 h-5 animate-bounce text-yellow-300" />}
                      {livenessStep === 'TURN_LEFT' && <ArrowLeft className="w-5 h-5 animate-pulse text-yellow-300" />}
                      {livenessStep === 'TURN_RIGHT' && <ArrowRight className="w-5 h-5 animate-pulse text-yellow-300" />}
                      {livenessStep === 'COMPLETED' && <CheckCircle2 className="w-5 h-5 text-emerald-300" />}
                    </div>
                    <div>
                      <div className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-800">
                        Liveness Check
                      </div>
                      <div className="text-sm font-bold text-slate-900">
                        {livenessStep === 'BLINK' && 'Blink both eyes slowly'}
                        {livenessStep === 'SMILE' && 'Smile broadly at the camera'}
                        {livenessStep === 'TURN_LEFT' && 'Turn your head slightly left'}
                        {livenessStep === 'TURN_RIGHT' && 'Turn your head slightly right'}
                        {livenessStep === 'COMPLETED' && 'Liveness Verified!'}
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="text-xs font-mono font-black text-emerald-700 block">
                      {livenessProgress}%
                    </span>
                    <span className="text-[9px] text-slate-400 font-bold uppercase">Progress</span>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-500"
                    style={{ width: `${livenessProgress}%` }}
                  />
                </div>

                {/* Continue / Confirm Button */}
                {faceStatus === 'SCANNING' && livenessStep !== 'COMPLETED' && (
                  <button
                    onClick={handleManualGestureConfirm}
                    disabled={!faceDetected}
                    className={`w-full py-3.5 px-4 rounded-2xl text-sm font-bold flex items-center justify-center gap-2 transition-all shadow-md active:scale-98 ${
                      faceDetected
                        ? 'bg-emerald-700 hover:bg-emerald-800 text-white cursor-pointer'
                        : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                    }`}
                  >
                    <CheckCircle2 className="w-5 h-5 text-yellow-400" />
                    <span>Confirm &amp; Continue</span>
                  </button>
                )}

                {/* Error state alert */}
                {faceStatus === 'ERROR' && (
                  <div className="space-y-3 pt-1">
                    <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 text-xs font-medium text-left flex items-start gap-3">
                      <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                      <div>
                        <h5 className="font-bold">Attendance Check-in Error</h5>
                        <p className="mt-0.5">{faceErrorMessage}</p>
                      </div>
                    </div>

                    <button
                      onClick={startFaceCamera}
                      className="w-full py-3 text-xs font-black text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-md transition-all active:scale-98 flex items-center justify-center gap-2"
                    >
                      <RefreshCw className="w-4 h-4" />
                      Retry Check-in
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {activeStep === 5 && attendanceConfirmation && (
            <AttendanceConfirmationSlip confirmation={attendanceConfirmation} onClose={onClose} />
          )}

        </div>
      </div>
    </div>
  );
};

