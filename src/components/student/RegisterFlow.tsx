import { createRequestId } from '../../utils/browserCompatibility';
/**
 * STS Management System
 * 3-Step Student Registration Flow
 */

import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useAuth } from '../../context/AuthContext';
import { Department, Programme, SemesterInfo } from '../../types';
import { isValidIndexNumber } from '../../utils/identityValidation';
import { FALLBACK_DEPARTMENTS, FALLBACK_PROGRAMMES } from '../../data/referenceData';
import {
  UserCheck,
  Camera,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  ArrowLeft,
  Shield,
  GraduationCap,
  Sparkles,
  Lock,
  Mail,
  Phone,
  User as UserIcon
  ,Eye, EyeOff
} from 'lucide-react';
import { detectFaceInVideo } from '../../utils/faceDetection';
import { getFaceLandmarker } from '../../utils/faceLandmarker';

export const RegisterFlow: React.FC = () => {
  const { setActiveView, login } = useAuth();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Step 1: Personal Info & Live Photo
  const [firstName, setFirstName] = useState('');
  const [middleName, setMiddleName] = useState('');
  const [lastName, setLastName] = useState('');
  const [gender, setGender] = useState<'Male' | 'Female' | 'Other' | ''>('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [profilePhotoUrl, setProfilePhotoUrl] = useState('');

  // Camera handling
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [isCameraStarting, setIsCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState<string>('');
  const [isFaceVerified, setIsFaceVerified] = useState(false);
  const [faceDetectionStatus, setFaceDetectionStatus] = useState<'CAMERA_INITIALIZING' | 'DETECTOR_LOADING' | 'SEARCHING' | 'NO_FACE' | 'DETECTED' | 'MULTIPLE_FACES' | 'ERROR'>('SEARCHING');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const faceCheckIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const faceCheckBusyRef = useRef(false);
  const cameraSessionRef = useRef(0);
  // Ref-tracked, de-bounced face presence state (persists across re-renders).
  // A face must be seen on 2 consecutive fast frames to count as "detected",
  // and needs 5 consecutive misses before flipping back to "not detected".
  // This keeps the enable-capture button stable while the user is on screen.
  const faceStreakRef = useRef<{ positive: number; negative: number; last: boolean }>({
    positive: 0,
    negative: 0,
    last: false
  });

// Step 2: Academic Details
  const [indexNumber, setIndexNumber] = useState('');
  const [departments, setDepartments] = useState<Department[]>([]);
  const [programmes, setProgrammes] = useState<Programme[]>([]);
  const [selectedDeptId, setSelectedDeptId] = useState('');
  const [selectedProgId, setSelectedProgId] = useState('');
  const [semester, setSemester] = useState<'First' | 'Second' | ''>('');
  const [semesters, setSemesters] = useState<SemesterInfo[]>([]);
  const [semesterAvailability, setSemesterAvailability] = useState<'LOADING' | 'READY' | 'UNAVAILABLE'>('LOADING');
  const [level, setLevel] = useState<100 | 200 | 300 | 400 |''>('');
  const [previewStudentId, setPreviewStudentId] = useState('');

  // Step 3: Security
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [emailVerified, setEmailVerified] = useState(false);
  const [verifyingEmail, setVerifyingEmail] = useState(false);

  // Load departments & programmes
  useEffect(() => {
    const applyReferenceData = (departments: Department[], programmes: Programme[]) => {
      setDepartments(departments);
      setProgrammes(programmes);
    };

    // Try the backend API first; fall back to the bundled client-side reference
    // data when the API is unavailable (e.g. Cloud Functions not deployed yet).
    fetch('/api/departments-programmes')
      .then(res => {
        if (!res.ok) throw new Error('API unavailable');
        return res.json();
      })
      .then(data => {
        if (data.departments?.length && data.programmes?.length) {
          applyReferenceData(data.departments, data.programmes);
        } else {
          applyReferenceData(FALLBACK_DEPARTMENTS, FALLBACK_PROGRAMMES);
        }
      })
      .catch(err => {
        console.warn('Failed to load depts/programmes from API, using fallback data:', err);
        applyReferenceData(FALLBACK_DEPARTMENTS, FALLBACK_PROGRAMMES);
      });

    fetch('/api/registration/semesters')
      .then(res => res.ok ? res.json() : Promise.reject(new Error('Semester API unavailable')))
      .then(data => {
        if (!Array.isArray(data.semesters)) throw new Error('Semester data is unavailable');
        setSemesters(data.semesters);
        setSemesterAvailability('READY');
      })
      .catch(() => {
        setSemesters([]);
        setSemesterAvailability('UNAVAILABLE');
      });

    // Generate preview student ID
    const randomNum = String(Math.floor(100 + Math.random() * 900)).padStart(4, '0');
    setPreviewStudentId(`STS/2026/${randomNum}`);
  }, []);

  // Filter programmes when department changes
  const filteredProgrammes = programmes.filter(p => p.departmentId === selectedDeptId);
  const isFirstSemesterOpen = semesterAvailability === 'READY' && semesters.some(item => item.name === 'First' && item.status === 'OPEN');
  const isSecondSemesterOpen = semesterAvailability === 'READY' && semesters.some(item => item.name === 'Second' && item.status === 'OPEN');
  const hasOpenSemester = isFirstSemesterOpen || isSecondSemesterOpen;
  const isIndexNumberOptional = semester === 'First' && level === 100;

  // Camera Controls
  const clearFaceCheckInterval = () => {
    if (faceCheckIntervalRef.current) {
      clearInterval(faceCheckIntervalRef.current);
      faceCheckIntervalRef.current = null;
    }
  };

  
  useEffect(() => {
    if (!isCameraActive) return;
    const video = videoRef.current;
    const stream = mediaStreamRef.current;
    if (video && stream && video.srcObject !== stream) {
      video.srcObject = stream;
      video.play().catch(() => {});
    }
  });

  const startFaceVerificationLoop = () => {
    clearFaceCheckInterval();
    const session = cameraSessionRef.current;
    // Reset the streak tracker each time the loop (re)starts.
    const streak = faceStreakRef.current;
    streak.positive = 0;
    streak.negative = 0;
    streak.last = false;

    
    faceCheckIntervalRef.current = setInterval(async () => {
      if (faceCheckBusyRef.current || session !== cameraSessionRef.current) return;
      const video = videoRef.current;
      if (!video || !mediaStreamRef.current || video.paused || video.ended || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return;

      faceCheckBusyRef.current = true;
      try {
        const result = await detectFaceInVideo(video, { allowHeuristicFallback: false });
        if (session !== cameraSessionRef.current) return;
        if (result.message === 'Detection frame processing error') {
          streak.positive = 0;
          streak.negative = 0;
          streak.last = false;
          setIsFaceVerified(false);
          setFaceDetectionStatus('ERROR');
          return;
        }
        if (result.detected) {
          streak.positive++;
          streak.negative = 0;
          if (streak.positive >= 2) {
            streak.last = true;
            setIsFaceVerified(true);
            setFaceDetectionStatus('DETECTED');
          } else {
            setFaceDetectionStatus('SEARCHING');
          }
        } else {
          streak.negative++;
          streak.positive = 0;
          if (result.faceCount > 1 && streak.negative >= 2) {
            setFaceDetectionStatus('MULTIPLE_FACES');
          } else if (streak.negative >= 5) {
            streak.last = false;
            setIsFaceVerified(false);
            setFaceDetectionStatus('NO_FACE');
          }
        }
      } catch (error) {
        console.warn('Registration face detection frame failed:', error);
      } finally {
        if (session === cameraSessionRef.current) faceCheckBusyRef.current = false;
      }
    }, 300);
  };

  const startCamera = async () => {
    const session = cameraSessionRef.current + 1;
    cameraSessionRef.current = session;
    let stream: MediaStream | null = null;
    try {
      clearFaceCheckInterval();
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach(track => track.stop());
        mediaStreamRef.current = null;
      }
      setCameraError('');
      setErrorMsg('');
      setIsCameraStarting(true);
      setIsFaceVerified(false);
      setFaceDetectionStatus('CAMERA_INITIALIZING');
      faceCheckBusyRef.current = false;

      // 1. Check for insecure context (getUserMedia requires HTTPS or localhost)
      if (typeof window !== 'undefined' && window.isSecureContext === false && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
        setCameraError('Camera requires a secure (HTTPS) connection. This page is not running in a secure context, so the browser blocks camera access.');
        setIsCameraStarting(false);
        return;
      }

      // 2. Verify getUserMedia is supported
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError('Your browser does not support camera access (getUserMedia is unavailable). Please use a modern browser (Chrome, Edge, Firefox, Safari).');
        setIsCameraStarting(false);
        return;
      }

      // 3. Mount the <video> element FIRST by setting isCameraActive so that
      //    videoRef.current exists in the DOM before we attach the stream.
      setIsCameraActive(true);

      // 4. Request the camera stream.
      stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: { ideal: 'user' } },
        audio: false
      });
      if (session !== cameraSessionRef.current) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      mediaStreamRef.current = stream;

      // 5. Attach the stream (the useEffect above also re-attaches it once the
      //    element is mounted, guaranteeing the srcObject is set on the live
      //    <video> element regardless of timing).
      let video = videoRef.current;
      if (!video) {
        await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
        video = videoRef.current;
      }
      if (!video) throw new Error('CAMERA_VIDEO_UNAVAILABLE');
      video.srcObject = stream;
      await video.play();
      if (session !== cameraSessionRef.current) return;

      // Do not start detection until the active stream is playing real frames.
      await new Promise<void>((resolve, reject) => {
        const timeout = window.setTimeout(() => finish(new Error('CAMERA_VIDEO_TIMEOUT')), 10000);
        const checkReady = () => {
          if (!video!.paused && video!.readyState >= 2 && video!.videoWidth > 0 && video!.videoHeight > 0) finish();
        };
        const finish = (error?: Error) => {
          window.clearTimeout(timeout);
          video!.removeEventListener('loadeddata', checkReady);
          video!.removeEventListener('playing', checkReady);
          video!.removeEventListener('resize', checkReady);
          error ? reject(error) : resolve();
        };
        video!.addEventListener('loadeddata', checkReady);
        video!.addEventListener('playing', checkReady);
        video!.addEventListener('resize', checkReady);
        checkReady();
      });
      if (session !== cameraSessionRef.current) return;

      setIsCameraStarting(false);
      setFaceDetectionStatus('DETECTOR_LOADING');
      const landmarker = await getFaceLandmarker();
      if (session !== cameraSessionRef.current) return;
      if (!landmarker) throw new Error('FACE_DETECTOR_UNAVAILABLE');

      setFaceDetectionStatus('SEARCHING');
      startFaceVerificationLoop();
    } catch (err: any) {
      if (session !== cameraSessionRef.current) {
        stream?.getTracks().forEach(track => track.stop());
        if (mediaStreamRef.current === stream) mediaStreamRef.current = null;
        return;
      }
      setIsCameraStarting(false);
      // Ensure we don't leave a stuck "starting" state or a half-open stream.
      setIsCameraActive(false);
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach(track => track.stop());
        mediaStreamRef.current = null;
      }
      cameraSessionRef.current++;
      console.error('Camera start error:', err);
      const name = err?.name || '';
      if (err?.message === 'FACE_DETECTOR_UNAVAILABLE') {
        setFaceDetectionStatus('ERROR');
        setCameraError('Offline face detection could not be loaded. Check that the app is fully installed or cached, then retry.');
      } else if (err?.message === 'CAMERA_VIDEO_TIMEOUT' || err?.message === 'CAMERA_VIDEO_UNAVAILABLE') {
        setFaceDetectionStatus('ERROR');
        setCameraError('The camera started, but no usable video frames were received. Please retry or use another camera.');
      } else if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setFaceDetectionStatus('ERROR');
        setCameraError('Camera permission was denied. Please allow camera access in your browser settings and try again.');
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setFaceDetectionStatus('ERROR');
        setCameraError('No camera was found on this device. Connect a webcam or use a device with a built-in camera.');
      } else if (name === 'NotReadableError' || name === 'TrackStartError') {
        setFaceDetectionStatus('ERROR');
        setCameraError('The camera is already in use by another application. Close other apps using the camera and try again.');
      } else if (name === 'OverconstrainedError') {
        setFaceDetectionStatus('ERROR');
        setCameraError('The camera could not satisfy the requested settings. Try a different camera or device.');
      } else if (name === 'SecurityError') {
        setFaceDetectionStatus('ERROR');
        setCameraError('Camera access was blocked by the browser security policy. Check your browser settings.');
      } else {
        setFaceDetectionStatus('ERROR');
        setCameraError('Could not start the camera. Please check your device connection and try again.');
      }
    }
  };

  const stopCamera = () => {
    clearFaceCheckInterval();
    cameraSessionRef.current++;
    faceCheckBusyRef.current = false;
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach(track => track.stop());
      mediaStreamRef.current = null;
    }
    setIsCameraActive(false);
    setIsCameraStarting(false);
    setIsFaceVerified(false);
    setFaceDetectionStatus('SEARCHING');
  };

  const capturePhoto = async () => {
    const video = videoRef.current;
    if (!video || !isFaceVerified || video.paused || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return;

    // Verify a face is present in the live frame BEFORE accepting the photo.
    const detection = await detectFaceInVideo(video, { allowHeuristicFallback: false });
    if (!detection.detected) {
      setFaceDetectionStatus(detection.faceCount > 1 ? 'MULTIPLE_FACES' : 'SEARCHING');
      return;
    }

    const canvas = document.createElement('canvas');
    canvas.width = 400;
    canvas.height = 400;
    const ctx = canvas.getContext('2d');
    if (ctx && video.videoWidth > 0 && video.videoHeight > 0) {
      const sourceWidth = video.videoWidth;
      const sourceHeight = video.videoHeight;
      const minDim = Math.min(sourceWidth, sourceHeight);
      const bounds = detection.bounds;
      const faceCenterX = bounds ? (bounds.x + bounds.width / 2) * sourceWidth : sourceWidth / 2;
      const faceCenterY = bounds ? (bounds.y + bounds.height / 2) * sourceHeight : sourceHeight / 2;
      const faceSize = bounds ? Math.max(bounds.width * sourceWidth, bounds.height * sourceHeight) : minDim / 2;
      const cropSize = Math.min(minDim, Math.max(faceSize * 2.2, minDim * 0.65));
      const sx = Math.max(0, Math.min(sourceWidth - cropSize, faceCenterX - cropSize / 2));
      const sy = Math.max(0, Math.min(sourceHeight - cropSize, faceCenterY - cropSize / 2));
      ctx.drawImage(video, sx, sy, cropSize, cropSize, 0, 0, 400, 400);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
      if (!dataUrl.startsWith('data:image/jpeg;base64,') || dataUrl.length < 1000) {
        setCameraError('The camera photo could not be created. Please try again.');
        return;
      }
      setProfilePhotoUrl(dataUrl);
      setCameraError('');
    } else {
      setCameraError('The camera frame is not ready. Please try again.');
      return;
    }
    stopCamera();
  };

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);

  // Form Validation Handlers
  const handleNextStep1 = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!firstName || !lastName || !phone || !email || !gender || !dateOfBirth) {
      setErrorMsg('Please complete all personal information fields.');
      return;
    }

    if (!profilePhotoUrl) {
      setErrorMsg('Live profile photo capture is mandatory. Gallery upload is disabled.');
      return;
    }

    setStep(2);
  };

const handleNextStep2 = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if ((!indexNumber.trim() && !isIndexNumberOptional) || !selectedDeptId || !selectedProgId || !semester || !level) {
      setErrorMsg('Please complete all academic details including Semester and Level.');
      return;
    }
    if (indexNumber.trim() && !isValidIndexNumber(indexNumber)) {
      setErrorMsg('Enter an Index Number in the format FSCE/JHS/25/0023 or FSCE/PRI/25/0023.');
      return;
    }

    setStep(3);
  };

  const handleSimulateEmailVerification = () => {
    setVerifyingEmail(true);
    setTimeout(() => {
      setVerifyingEmail(false);
      setEmailVerified(true);
    }, 1500);
  };

  const [showSuccessModal, setShowSuccessModal] = useState(false);
  const registrationRequestId = useRef(createRequestId());
  const [registeredId, setRegisteredId] = useState('');

  const handleSubmitRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if ((!indexNumber.trim() && !isIndexNumberOptional) || (indexNumber.trim() && !isValidIndexNumber(indexNumber))) {
      setErrorMsg('Enter an Index Number in the format FSCE/JHS/25/0023 or FSCE/PRI/25/0023.');
      return;
    }

    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match. Please verify your entry.');
      return;
    }

    if (password.length < 6) {
      setErrorMsg('Password must be at least 6 characters long.');
      return;
    }

    try {
      setIsLoading(true);
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Idempotency-Key': registrationRequestId.current },
body: JSON.stringify({
          firstName,
          middleName,
          lastName,
          gender,
          dateOfBirth,
          phone,
          email,
          indexNumber: indexNumber.trim() || null,
          departmentId: selectedDeptId,
          programmeId: selectedProgId,
          semester,
          level,
          profilePhotoUrl,
          password
        })
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Registration failed.');
        setIsLoading(false);
        return;
      }

      setRegisteredId(data.studentId || 'STS/2026/NEW');
      setShowSuccessModal(true);

      // Wait 2.2 seconds for success animation, then perform login
      setTimeout(async () => {
        await login(email, password);
      }, 2200);
    } catch (err: any) {
      setErrorMsg('Server error during registration. Please try again.');
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 py-10 px-4 sm:px-6 lg:px-8 flex flex-col justify-center items-center">
      <div className="max-w-2xl w-full bg-white rounded-3xl shadow-xl border border-slate-200/80 overflow-hidden">
        {/* Header Ribbon */}
        <div className="bg-gradient-to-r from-emerald-950 via-emerald-800 to-yellow-600 text-white p-6 sm:p-8 text-center relative">
          <span className="text-yellow-300 font-bold text-xs uppercase tracking-widest block mb-1">
            STS MANAGEMENT SYSTEM
          </span>
          <h2 className="text-2xl sm:text-3xl font-black">Student Account Registration</h2>
          <p className="text-xs sm:text-sm text-emerald-100 mt-1">
            Complete the 3-step enrollment to join your assigned STS Programme post.
          </p>

          {/* Stepper Header */}
          <div className="flex items-center justify-between mt-6 max-w-md mx-auto relative z-10">
            {/* Step 1 */}
            <div className="flex flex-col items-center gap-1">
              <div
                className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm transition-all ${
                  step === 1
                    ? 'bg-yellow-400 text-emerald-950 shadow-lg scale-110'
                    : step > 1
                    ? 'bg-emerald-500 text-white'
                    : 'bg-white/20 text-white/60'
                }`}
              >
                {step > 1 ? <CheckCircle2 className="w-5 h-5" /> : '1'}
              </div>
              <span className="text-[11px] font-semibold text-emerald-100">Personal</span>
            </div>

            <div className={`flex-1 h-1 mx-2 rounded ${step > 1 ? 'bg-emerald-400' : 'bg-white/20'}`} />

            {/* Step 2 */}
            <div className="flex flex-col items-center gap-1">
              <div
                className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm transition-all ${
                  step === 2
                    ? 'bg-yellow-400 text-emerald-950 shadow-lg scale-110'
                    : step > 2
                    ? 'bg-emerald-500 text-white'
                    : 'bg-white/20 text-white/60'
                }`}
              >
                {step > 2 ? <CheckCircle2 className="w-5 h-5" /> : '2'}
              </div>
              <span className="text-[11px] font-semibold text-emerald-100">Academic</span>
            </div>

            <div className={`flex-1 h-1 mx-2 rounded ${step > 2 ? 'bg-emerald-400' : 'bg-white/20'}`} />

            {/* Step 3 */}
            <div className="flex flex-col items-center gap-1">
              <div
                className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm transition-all ${
                  step === 3
                    ? 'bg-yellow-400 text-emerald-950 shadow-lg scale-110'
                    : 'bg-white/20 text-white/60'
                }`}
              >
                3
              </div>
              <span className="text-[11px] font-semibold text-emerald-100">Security</span>
            </div>
          </div>
        </div>

        {/* Error Alert */}
        {errorMsg && (
          <div className="m-6 mb-0 p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-center gap-3">
            <AlertCircle className="w-5 h-5 text-rose-500 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Form Body */}
        <div className="p-6 sm:p-8">
          {/* STEP 1: Personal Details & Live Camera Photo */}
          {step === 1 && (
            <form onSubmit={handleNextStep1} className="space-y-6">
              <div className="border-b border-slate-100 pb-3">
                <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                  <UserIcon className="w-5 h-5 text-emerald-600" />
                  Step 1: Personal Details &amp; Live Profile Photo
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Capture your face using live camera. Gallery uploads are strictly disabled.
                </p>
              </div>

              {/* Live Profile Photo Capture Card */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col items-center text-center">
                <span className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  Live Camera Capture
                </span>

                {profilePhotoUrl ? (
                  <div className="flex flex-col items-center gap-3">
                    <img
                      src={profilePhotoUrl}
                      alt="Captured Live Profile"
                      className="w-32 h-32 rounded-2xl object-cover border-4 border-emerald-500 shadow-md"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setProfilePhotoUrl('');
                        setCameraError('');
                        startCamera();
                      }}
                      className="px-3 py-1.5 text-xs font-bold text-emerald-700 bg-emerald-100 rounded-lg hover:bg-emerald-200 flex items-center gap-1.5 transition-all"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Retake Photo
                    </button>
                  </div>
                ) : isCameraActive || isCameraStarting ? (
                  <div className="flex flex-col items-center gap-3">
                    <div className="relative w-64 h-64 rounded-2xl overflow-hidden border-2 border-dashed border-emerald-500 bg-black">
                      <video
                        ref={videoRef}
                        autoPlay
                        playsInline
                        muted
                        className="w-full h-full object-cover"
                      />
                      {/* Starting overlay — keeps the <video> mounted while the
                          stream attaches so the feed is never a black frame. */}
                      {isCameraStarting && (
                        <div className="absolute inset-0 bg-slate-950/70 backdrop-blur-xs flex flex-col items-center justify-center gap-3">
                          <div className="w-12 h-12 rounded-2xl bg-emerald-100 flex items-center justify-center">
                            <div className="w-7 h-7 border-3 border-emerald-600 border-t-transparent rounded-full animate-spin" />
                          </div>
                          <p className="text-xs font-semibold text-emerald-100">
                            Starting camera &amp; verifying secure video feed...
                          </p>
                        </div>
                      )}
                      {/* Face verification status overlay */}
                      {!isCameraStarting && (
                        <div
                          className={`absolute top-2 left-2 right-2 flex items-center justify-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider border backdrop-blur-sm ${
                              isFaceVerified
                              ? 'bg-emerald-500/90 text-white border-emerald-300'
                                : faceDetectionStatus === 'ERROR'
                                  ? 'bg-rose-500/90 text-white border-rose-300'
                                  : 'bg-amber-500/90 text-white border-amber-300'
                          }`}
                        >
                            <span className={`w-1.5 h-1.5 rounded-full bg-white ${isFaceVerified ? '' : 'animate-pulse'}`} />
                            {faceDetectionStatus === 'CAMERA_INITIALIZING' ? 'Initializing Camera'
                              : faceDetectionStatus === 'DETECTOR_LOADING' ? 'Loading Face Detection'
                                : faceDetectionStatus === 'DETECTED' ? 'Face Detected — Ready'
                                  : faceDetectionStatus === 'MULTIPLE_FACES' ? 'Multiple Faces Detected'
                                    : faceDetectionStatus === 'NO_FACE' ? 'No Face Detected'
                                      : faceDetectionStatus === 'ERROR' ? 'Camera Error'
                                        : 'Position Your Face'}
                        </div>
                      )}
                    </div>
                    {!isCameraStarting && (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={capturePhoto}
                          disabled={!isFaceVerified}
                          className={`px-5 py-2 text-xs font-bold rounded-xl shadow-md flex items-center gap-2 transition-all ${
                            isFaceVerified
                              ? 'text-emerald-950 bg-yellow-400 hover:bg-yellow-300'
                              : 'text-slate-400 bg-slate-200 cursor-not-allowed'
                          }`}
                        >
                          <Camera className="w-4 h-4" />
                          Snap Photo
                        </button>
                        <button
                          type="button"
                          onClick={stopCamera}
                          className="px-4 py-2 text-xs font-bold text-slate-600 bg-slate-200 rounded-xl hover:bg-slate-300"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                    {!isCameraStarting && !isFaceVerified && (
                      <p className="text-[11px] text-rose-600 font-medium">
                        {faceDetectionStatus === 'DETECTOR_LOADING' ? 'Loading local face detection...'
                          : faceDetectionStatus === 'MULTIPLE_FACES' ? 'Only one face should be visible in the frame.'
                            : faceDetectionStatus === 'NO_FACE' ? 'Position your face inside the frame to enable photo capture.'
                              : faceDetectionStatus === 'ERROR' ? 'Face detection is unavailable. Close the camera and retry.'
                                : 'Position your face inside the frame to enable photo capture.'}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="py-6 flex flex-col items-center gap-3">
                    <div className="w-20 h-20 rounded-2xl bg-emerald-100 flex items-center justify-center text-emerald-600">
                      <Camera className="w-10 h-10" />
                    </div>
                    <p className="text-xs text-slate-500 max-w-xs">
                      Live face capture is required to enable automated attendance verification.
                    </p>
                    <button
                      type="button"
                      onClick={startCamera}
                      className="px-5 py-2.5 text-xs font-bold text-white bg-emerald-700 rounded-xl hover:bg-emerald-800 shadow-md flex items-center gap-2 transition-all"
                    >
                      <Camera className="w-4 h-4 text-yellow-400" />
                      Open Camera
                    </button>
                  </div>
                )}

                {/* Specific camera error guidance with retry */}
                {cameraError && (
                  <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-start gap-2.5 text-left">
                    <AlertCircle className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
                    <div className="flex-1 min-w-0">
                      <p>{cameraError}</p>
                      <button
                        type="button"
                        onClick={startCamera}
                        className="mt-2 px-3 py-1.5 text-[11px] font-bold text-rose-700 bg-rose-100 hover:bg-rose-200 rounded-lg"
                      >
                        Retry Camera
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Name fields */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    First Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={firstName}
                    onChange={e => setFirstName(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-slate-300 focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                  />
                  <span className="text-[10px] text-slate-400 mt-1 block">
                    Type your First Name
                  </span>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Middle Name</label>
                  <input
                    type="text"
                    value={middleName}
                    onChange={e => setMiddleName(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-slate-300 focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                  />
                  <span className="text-[10px] text-slate-400 mt-1 block">
                    Type your Middle Name (if any)
                  </span>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Last Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={lastName}
                    onChange={e => setLastName(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-slate-300 focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                  />
                  <span className="text-[10px] text-slate-400 mt-1 block">
                    Type your Last Name
                  </span>
                </div>
              </div>

              {/* Gender, DOB */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Gender <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={gender}
                    onChange={e => setGender(e.target.value as any)}
                    className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-slate-300 focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 bg-white"
                  >
                    <option value="" disabled>Select Gender</option>
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                  <span className="text-[10px] text-slate-400 mt-1 block">
                    Select your Gender
                  </span>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Date of Birth <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={dateOfBirth}
                    onChange={e => setDateOfBirth(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-slate-300 focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                  />
                  <span className="text-[10px] text-slate-400 mt-1 block">
                    Select your Date of Birth
                  </span>
                </div>
              </div>

              {/* Phone & Email */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Phone Number <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                    <input
                      type="tel"
                      required
                      value={phone}
                      onChange={e => setPhone(e.target.value)}
                      className="w-full pl-9 pr-3.5 py-2.5 text-xs rounded-xl border border-slate-300 focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                    />
                  </div>
                  <span className="text-[10px] text-slate-400 mt-1 block">
                    Type your Phone Number (e.g. +233241234567)
                  </span>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Email Address <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={e => setEmail(e.target.value)}
                      className="w-full pl-9 pr-3.5 py-2.5 text-xs rounded-xl border border-slate-300 focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                    />
                  </div>
                  <span className="text-[10px] text-slate-400 mt-1 block">
                    Type your Email Address (e.g. name@example.com)
                  </span>
                </div>
              </div>

              {/* Navigation Footer */}
              <div className="flex items-center justify-between pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setActiveView('LOGIN')}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:text-slate-900"
                >
                  Already registered? Login
                </button>
                <button
                  type="submit"
                  className="px-6 py-2.5 text-xs font-bold text-emerald-950 bg-yellow-400 rounded-xl hover:bg-yellow-300 shadow-md flex items-center gap-2 transition-all"
                >
                  Continue to Academic Details
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </form>
          )}

          {/* STEP 2: Academic Details */}
          {step === 2 && (
            <form onSubmit={handleNextStep2} className="space-y-6">
              <div className="border-b border-slate-100 pb-3">
                <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                  <GraduationCap className="w-5 h-5 text-emerald-600" />
                  Step 2: Academic Details &amp; STS ID
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Your STS ID will be generated by the system.
                </p>
              </div>

              {/* Auto-generated ID Banner */}
              <div className="p-4 rounded-2xl bg-gradient-to-r from-emerald-900 to-teal-800 text-white flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-yellow-300 block">
                    STS ID
                  </span>
                  <span className="text-2xl font-black font-mono tracking-tight text-white">
                    {previewStudentId}
                  </span>
                </div>
                <div className="px-3 py-1 rounded-full bg-yellow-400/20 text-yellow-300 border border-yellow-400/30 text-xs font-bold">
                  
                </div>
              </div>

              {/* Department */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Department <span className="text-rose-500">*</span>
                </label>
                <select
                  value={selectedDeptId}
                  onChange={e => setSelectedDeptId(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-slate-300 bg-white focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="" disabled>Select Department</option>
                  {departments.map(d => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.code})
                    </option>
                  ))}
                </select>
                <span className="text-[10px] text-slate-400 mt-1 block">
                  Select your Department
                </span>
              </div>

{/* Programme */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Programme <span className="text-rose-500">*</span>
                </label>
                <select
                  value={selectedProgId}
                  onChange={e => setSelectedProgId(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-slate-300 bg-white focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="" disabled>Select Programme</option>
                  {filteredProgrammes.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.code})
                    </option>
                  ))}
                </select>
                <span className="text-[10px] text-slate-400 mt-1 block">
                  Select your Programme
                </span>
              </div>

              {/* Semester & Level */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Semester <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={semester}
                    onChange={e => setSemester(e.target.value as 'First' | 'Second')}
                    className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-slate-300 bg-white focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="" disabled>
                      {semesterAvailability === 'LOADING' ? 'Loading semesters...' : semesterAvailability === 'UNAVAILABLE' ? 'Semester availability unavailable' : 'Select Semester'}
                    </option>
                    <option value="First" disabled={!isFirstSemesterOpen}>Semester 1{semesterAvailability === 'READY' && !isFirstSemesterOpen ? ' (Closed)' : ''}</option>
                    <option value="Second" disabled={!isSecondSemesterOpen}>Semester 2{semesterAvailability === 'READY' && !isSecondSemesterOpen ? ' (Closed)' : ''}</option>
                  </select>
                  <span className="text-[10px] text-slate-400 mt-1 block">
                    {semesterAvailability === 'UNAVAILABLE'
                      ? 'Could not load registration availability. Refresh or contact an administrator.'
                      : semesterAvailability === 'READY' && !hasOpenSemester
                        ? 'Registration is closed for both semesters. Ask an administrator to open one.'
                        : 'Select your current Semester'}
                  </span>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Level <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={level}
                    onChange={e => setLevel(Number(e.target.value) as 100 | 200 | 300)}
                    className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-slate-300 bg-white focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="" disabled>Select Level</option>
                    <option value={100}>Level 100</option>
                    <option value={200}>Level 200</option>
                    <option value={300}>Level 300</option>
                    <option value={400}>Level 400</option>
                  </select>
                  <span className="text-[10px] text-slate-400 mt-1 block">
                    Select your current Level (100, 200, 300, 400)
                  </span>
                </div>
              </div>

              {/* Index Number */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Index Number {isIndexNumberOptional ? <span className="text-slate-400">(Optional)</span> : <span className="text-rose-500">*</span>}
                </label>
                <input
                  type="text"
                  required={!isIndexNumberOptional}
                  value={indexNumber}
                  onChange={e => setIndexNumber(e.target.value)}
                  aria-invalid={Boolean(indexNumber.trim()) && !isValidIndexNumber(indexNumber)}
                  pattern="FSCE/(JHS|PRI)/[0-9]{2}/[0-9]{4}"
                  title="Use FSCE/JHS/25/0023 or FSCE/PRI/25/0023"
                  className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-slate-300 font-mono focus:ring-2 focus:ring-emerald-500"
                />
                <span className={`text-[10px] mt-1 block ${indexNumber.trim() && !isValidIndexNumber(indexNumber) ? 'text-rose-600' : 'text-slate-400'}`}>
                  {indexNumber.trim() && !isValidIndexNumber(indexNumber)
                    ? 'Use exactly FSCE/JHS/25/0023 or FSCE/PRI/25/0023.'
                    : isIndexNumberOptional
                      ? 'Optional for Level 100 students in Semester 1. Otherwise use FSCE/JHS/25/0023 or FSCE/PRI/25/0023.'
                      : 'Format: FSCE/JHS/25/0023 or FSCE/PRI/25/0023.'}
                </span>
              </div>

              {/* Navigation Footer */}
              <div className="flex items-center justify-between pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:text-slate-900 flex items-center gap-1"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Back
                </button>
                <button
                  type="submit"
                  className="px-6 py-2.5 text-xs font-bold text-emerald-950 bg-yellow-400 rounded-xl hover:bg-yellow-300 shadow-md flex items-center gap-2 transition-all"
                >
                  Continue to Security Setup
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </form>
          )}

          {/* STEP 3: Security & Verification */}
          {step === 3 && (
            <form onSubmit={handleSubmitRegistration} className="space-y-6">
              <div className="border-b border-slate-100 pb-3">
                <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                  <Shield className="w-5 h-5 text-emerald-600" />
                  Step 3: Account Security &amp; Email Verification
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Set up password security and verify your email address.
                </p>
              </div>

              {/* Passwords */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Password <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={e => setPassword(e.target.value)}
                      className="w-full pl-9 pr-3.5 py-2.5 text-xs rounded-xl border border-slate-300 focus:ring-2 focus:ring-emerald-500"
                    />
                    <button type="button" onClick={() => setShowPassword(value => !value)} className="absolute right-3 top-2.5 text-slate-400" aria-label={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
                  </div>
                  <span className="text-[10px] text-slate-400 mt-1 block">
                    Type your Password (at least 6 characters)
                  </span>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Confirm Password <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                    <input
                      type={showConfirmPassword ? 'text' : 'password'}
                      required
                      value={confirmPassword}
                      onChange={e => setConfirmPassword(e.target.value)}
                      className="w-full pl-9 pr-3.5 py-2.5 text-xs rounded-xl border border-slate-300 focus:ring-2 focus:ring-emerald-500"
                    />
                    <button type="button" onClick={() => setShowConfirmPassword(value => !value)} className="absolute right-3 top-2.5 text-slate-400" aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}>{showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
                  </div>
                  <span className="text-[10px] text-slate-400 mt-1 block">
                    Re-type your Password to confirm
                  </span>
                </div>
              </div>

              {/* Summary Card */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs space-y-1.5">
                <div className="flex justify-between font-medium">
                  <span className="text-slate-500">Full Name:</span>
                  <span className="font-bold text-slate-800">{firstName} {middleName} {lastName}</span>
                </div>
                <div className="flex justify-between font-medium">
                  <span className="text-slate-500">Student ID:</span>
                  <span className="font-mono font-bold text-emerald-700">{previewStudentId}</span>
                </div>
                <div className="flex justify-between font-medium">
                  <span className="text-slate-500">Status upon Submission:</span>
                  <span className="font-bold text-amber-600">PENDING APPROVAL</span>
                </div>
              </div>

              {/* Submit */}
              <div className="flex items-center justify-between pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:text-slate-900 flex items-center gap-1"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Back
                </button>
                <button
                  type="submit"
                  disabled={isLoading}
                  className="px-8 py-3 text-xs font-bold text-emerald-950 bg-yellow-400 rounded-xl hover:bg-yellow-300 shadow-xl flex items-center gap-2 transition-all scale-105"
                >
                  {isLoading ? 'Submitting Registration...' : 'Complete & Register Student'}
                  <Sparkles className="w-4 h-4" />
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* SUCCESS ANIMATION MODAL */}
      <AnimatePresence>
        {showSuccessModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-emerald-950/80 backdrop-blur-md"
          >
            <motion.div
              initial={{ scale: 0.7, opacity: 0, y: 30 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              transition={{ type: 'spring', damping: 15, stiffness: 200 }}
              className="max-w-md w-full bg-white rounded-3xl p-8 text-center shadow-2xl border border-emerald-200 relative overflow-hidden"
            >
              <div className="absolute -top-12 -left-12 w-40 h-40 bg-emerald-100 rounded-full blur-2xl opacity-60 pointer-events-none" />
              <div className="absolute -bottom-12 -right-12 w-40 h-40 bg-yellow-100 rounded-full blur-2xl opacity-60 pointer-events-none" />

              <div className="relative mx-auto w-24 h-24 mb-6 flex items-center justify-center">
                <motion.div
                  initial={{ scale: 0 }}
                  animate={{ scale: [0, 1.25, 1] }}
                  transition={{ duration: 0.6, ease: 'easeOut', type: 'tween' }}
                  className="w-24 h-24 rounded-full bg-gradient-to-tr from-emerald-600 to-teal-500 text-white flex items-center justify-center shadow-xl shadow-emerald-600/30"
                >
                  <CheckCircle2 className="w-14 h-14" />
                </motion.div>

                <motion.div
                  initial={{ scale: 0.8, opacity: 0.8 }}
                  animate={{ scale: 1.6, opacity: 0 }}
                  transition={{ repeat: Infinity, duration: 1.5, ease: 'easeOut' }}
                  className="absolute inset-0 rounded-full border-4 border-emerald-400 pointer-events-none"
                />
              </div>

              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.3 }}
              >
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold uppercase tracking-wider mb-2">
                  <Sparkles className="w-3.5 h-3.5 text-yellow-500" />
                  STS Registration Complete
                </div>

                <h3 className="text-2xl font-black text-slate-900 mb-2">
                  Registration Successful!
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed mb-4 font-medium">
                  Your student account has been created and your official STS ID was assigned.
                </p>

                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 mb-6 inline-block w-full">
                  <div className="text-[11px] text-slate-400 uppercase tracking-widest font-semibold">
                    Assigned STS ID
                  </div>
                  <div className="text-lg font-mono font-black text-emerald-700 mt-0.5">
                    {registeredId}
                  </div>
                </div>

                <div className="flex items-center justify-center gap-2 text-xs font-semibold text-emerald-800">
                  <div className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
                  <span>Logging in &amp; opening status platform...</span>
                </div>
              </motion.div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
