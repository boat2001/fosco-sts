import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  QrCode,
  MapPin,
  Camera,
  ShieldCheck,
  CheckCircle2,
  ChevronRight,
  ChevronLeft,
  X,
  Sparkles,
  HelpCircle,
  Eye,
  Smile,
  RotateCcw,
  Navigation,
  Compass,
  Play
} from 'lucide-react';

interface StudentOnboardingTourProps {
  isOpen: boolean;
  onClose: () => void;
  onStartScanner?: () => void;
}

export const StudentOnboardingTour: React.FC<StudentOnboardingTourProps> = ({
  isOpen,
  onClose,
  onStartScanner
}) => {
  const [currentStep, setCurrentStep] = useState<number>(0);

  if (!isOpen) return null;

  const tourSteps = [
    {
      title: 'Welcome to STS Attendance System!',
      subtitle: '4-Layer Anti-Proxy & Fraud-Proof Verification Flow',
      icon: <ShieldCheck className="w-8 h-8 text-yellow-400" />,
      badge: 'Getting Started',
      bgGradient: 'from-emerald-950 via-teal-900 to-slate-900',
      description: 'The STS Out-Programme Attendance system prevents proxy sign-ins using a strict 4-step verification process before recording your attendance.',
      features: [
        '1️⃣ Scan Physical School QR Plaque',
        '2️⃣ Confirm Your Identity Details & Check In',
        '3️⃣ GPS Geofence Radar Perimeter Check',
        '4️⃣ Face liveness & gesture challenge'
      ],
      previewComponent: (
        <div className="p-4 rounded-2xl bg-slate-900/90 border border-emerald-500/30 text-white space-y-3">
          <div className="flex items-center justify-between text-xs font-bold text-amber-300">
            <span>VERIFICATION PIPELINE</span>
            <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-400">100% SECURE</span>
          </div>
          <div className="grid grid-cols-4 gap-2 text-center text-[10px]">
            <div className="p-2 rounded-xl bg-slate-800 border border-slate-700">
              <QrCode className="w-5 h-5 text-teal-400 mx-auto mb-1" />
              <span className="font-bold text-slate-200 block">QR Badge</span>
            </div>
            <div className="p-2 rounded-xl bg-slate-800 border border-slate-700">
              <ShieldCheck className="w-5 h-5 text-amber-400 mx-auto mb-1" />
              <span className="font-bold text-slate-200 block">Identity</span>
            </div>
            <div className="p-2 rounded-xl bg-slate-800 border border-slate-700">
              <MapPin className="w-5 h-5 text-emerald-400 mx-auto mb-1" />
              <span className="font-bold text-slate-200 block">GPS Radar</span>
            </div>
            <div className="p-2 rounded-xl bg-slate-800 border border-slate-700">
              <Camera className="w-5 h-5 text-yellow-400 mx-auto mb-1" />
              <span className="font-bold text-slate-200 block">Liveness</span>
            </div>
          </div>
        </div>
      )
    },
    {
      title: 'Step 1: Scan Permanent School QR Code',
      subtitle: 'Official Plaque Identification',
      icon: <QrCode className="w-8 h-8 text-teal-300" />,
      badge: 'Step 1 of 4',
      bgGradient: 'from-slate-950 via-teal-950 to-emerald-900',
      description: 'Locate the official STS QR Plaque mounted at your assigned school out-post. Point your mobile camera at the QR plaque to unlock the location match.',
      features: [
        'Ensures physical presence at the school premises',
        'Unique cryptographic token tied to your assigned school',
        'Supports high-resolution camera auto-focus & flashlight'
      ],
      previewComponent: (
        <div className="relative p-5 rounded-2xl bg-slate-950 border border-teal-500/40 text-center space-y-3 overflow-hidden">
          <div className="w-28 h-28 mx-auto border-2 border-dashed border-teal-400 rounded-2xl p-2 bg-teal-950/40 flex items-center justify-center relative">
            <QrCode className="w-16 h-16 text-teal-300 animate-pulse" />
            <motion.div
              className="absolute inset-x-2 h-0.5 bg-emerald-400 shadow-[0_0_8px_#34d399]"
              animate={{ y: [-40, 40, -40] }}
              transition={{ repeat: Infinity, duration: 2, ease: 'easeInOut' }}
            />
          </div>
          <p className="text-[11px] text-teal-200 font-mono">Align QR plaque inside frame</p>
        </div>
      )
    },
    {
      title: 'Step 2: Confirm Identity & Check In',
      subtitle: 'Name & Index Number Verification',
      icon: <ShieldCheck className="w-8 h-8 text-amber-300" />,
      badge: 'Step 2 of 4',
      bgGradient: 'from-slate-950 via-amber-950 to-slate-900',
      description: 'After scanning the QR plaque (with the built-in scanner or any external QR app), the system opens the Identity Details frame. Verify your full name and index number, then tap Check In to continue.',
      features: [
        'Opens directly after the QR code has been scanned',
        'Pre-filled with your registered name & index number',
        'Your check-in only continues if everything is intact'
      ],
      previewComponent: (
        <div className="p-4 rounded-2xl bg-slate-950 border border-amber-500/40 text-white space-y-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-amber-500/20 border border-amber-400/40">
              <ShieldCheck className="w-5 h-5 text-amber-400" />
            </div>
            <div className="text-left flex-1">
              <p className="text-[10px] text-slate-400 uppercase tracking-wider font-bold">Full Student Name</p>
              <p className="text-xs font-bold text-slate-100">Kwame Kofi Mensah</p>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-slate-800 border border-slate-700">
              <QrCode className="w-5 h-5 text-teal-400" />
            </div>
            <div className="text-left flex-1">
              <p className="text-[10px] text-slate-400 uppercase tracking-wider font-bold">Index Number</p>
              <p className="text-xs font-mono font-bold text-emerald-300">FSCE/JHS/25/0022</p>
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[11px] font-bold text-center">
            Check In Now →
          </div>
        </div>
      )
    },
    {
      title: 'Step 3: Live Geofence Map View',
      subtitle: 'GPS Satellite Position Telemetry',
      icon: <Navigation className="w-8 h-8 text-emerald-300" />,
      badge: 'Step 3 of 4',
      bgGradient: 'from-slate-950 via-emerald-950 to-slate-900',
      description: 'The interactive GPS Geofence Map displays your live coordinates relative to the school out-post boundary circle in real time.',
      features: [
        'Visual distance calculation to school center point',
        'Green radar perimeter indicates inside authorized radius',
        'Red alert warning if outside authorized attendance boundary'
      ],
      previewComponent: (
        <div className="relative p-4 rounded-2xl bg-slate-950 border border-emerald-500/40 text-white space-y-2">
          <div className="flex items-center justify-between text-[11px] font-bold">
            <span className="text-teal-300 flex items-center gap-1">
              <Compass className="w-3.5 h-3.5 text-teal-400 animate-spin-slow" />
              GPS Geofence Radar
            </span>
            <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-[9px]">
              RADIUS: 100M
            </span>
          </div>

          <div className="h-24 bg-slate-900 rounded-xl border border-white/10 relative flex items-center justify-center overflow-hidden">
            <div className="w-20 h-20 rounded-full border border-emerald-500/50 bg-emerald-500/10 flex items-center justify-center">
              <div className="w-3 h-3 rounded-full bg-yellow-400 shadow-[0_0_10px_#facc15]" />
            </div>
            <div className="absolute top-3 right-6 flex items-center gap-1 bg-sky-950 border border-sky-400/50 px-1.5 py-0.5 rounded text-[9px] text-sky-300">
              <span className="w-1.5 h-1.5 rounded-full bg-sky-400 animate-ping" />
              <span>You (15m away)</span>
            </div>
          </div>
        </div>
      )
    },
    {
      title: 'Step 4: Face Liveness Verification',
      subtitle: 'Anti-Photo & Anti-Video Fraud Protection',
      icon: <Camera className="w-8 h-8 text-yellow-300" />,
      badge: 'Step 4 of 4',
      bgGradient: 'from-slate-950 via-slate-900 to-amber-950',
      description: 'Complete a quick 3-second interactive facial liveness challenge (Blink, Turn Head, or Smile) to prove human presence.',
      features: [
        'Detects real-time facial landmarks using device camera',
        'Randomized gesture prompts prevent static photo spoofing',
        'Automatic selfie photo capture for audit log records'
      ],
      previewComponent: (
        <div className="p-4 rounded-2xl bg-slate-950 border border-amber-500/40 text-center space-y-3">
          <div className="w-20 h-20 mx-auto rounded-full border-2 border-yellow-400 p-1 bg-yellow-950/30 flex items-center justify-center relative">
            <Smile className="w-10 h-10 text-yellow-400" />
            <span className="absolute -top-1 -right-1 px-2 py-0.5 rounded-full bg-emerald-500 text-slate-950 font-black text-[9px]">
              PASSED
            </span>
          </div>
          <div className="p-2 rounded-xl bg-amber-500/20 border border-amber-400/30 text-amber-200 text-[11px] font-bold">
            Prompt: "Blink eyes naturally &amp; smile at camera"
          </div>
        </div>
      )
    }
  ];

  const current = tourSteps[currentStep];

  const handleNext = () => {
    if (currentStep < tourSteps.length - 1) {
      setCurrentStep(prev => prev + 1);
    } else {
      onClose();
      if (onStartScanner) onStartScanner();
    }
  };

  const handlePrev = () => {
    if (currentStep > 0) {
      setCurrentStep(prev => prev - 1);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md animate-in fade-in">
      <div className="max-w-md w-full bg-slate-900 rounded-3xl shadow-2xl border border-white/10 overflow-hidden text-white relative">
        {/* Top Header */}
        <div className={`bg-gradient-to-r ${current.bgGradient} p-6 border-b border-white/10 relative`}>
          <div className="flex items-center justify-between mb-3">
            <span className="px-3 py-1 rounded-full bg-white/15 text-white border border-white/20 font-black text-[10px] uppercase tracking-wider flex items-center gap-1.5 backdrop-blur-md">
              <Sparkles className="w-3 h-3 text-yellow-300" />
              <span>{current.badge}</span>
            </span>
            <button
              onClick={onClose}
              className="p-1.5 rounded-full bg-black/30 hover:bg-black/50 text-slate-300 hover:text-white transition-all"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-start gap-3">
            <div className="p-3 rounded-2xl bg-white/10 border border-white/20 shrink-0">
              {current.icon}
            </div>
            <div>
              <h3 className="text-xl font-black text-white leading-snug">{current.title}</h3>
              <p className="text-xs text-slate-300 font-medium mt-0.5">{current.subtitle}</p>
            </div>
          </div>
        </div>

        {/* Content Body */}
        <div className="p-6 space-y-4">
          <p className="text-xs text-slate-300 font-medium leading-relaxed">
            {current.description}
          </p>

          {/* Interactive Feature List */}
          <div className="space-y-1.5 bg-slate-950/60 p-3.5 rounded-2xl border border-white/5">
            {current.features.map((feat, idx) => (
              <div key={idx} className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{feat}</span>
              </div>
            ))}
          </div>

          {/* Component Mini-Preview */}
          {current.previewComponent}

          {/* Step Dots Indicator */}
          <div className="flex items-center justify-center gap-1.5 pt-2">
            {tourSteps.map((_, i) => (
              <button
                key={i}
                onClick={() => setCurrentStep(i)}
                className={`h-2 rounded-full transition-all ${
                  i === currentStep ? 'w-8 bg-yellow-400' : 'w-2 bg-slate-700 hover:bg-slate-600'
                }`}
              />
            ))}
          </div>
        </div>

        {/* Footer Navigation Controls */}
        <div className="p-5 bg-slate-950/90 border-t border-white/10 flex items-center justify-between gap-3">
          <button
            onClick={handlePrev}
            disabled={currentStep === 0}
            className={`px-4 py-2.5 rounded-xl font-bold text-xs flex items-center gap-1 transition-all ${
              currentStep === 0 ? 'text-slate-600 cursor-not-allowed' : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            <ChevronLeft className="w-4 h-4" />
            Back
          </button>

          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="px-3.5 py-2.5 rounded-xl text-xs font-bold text-slate-400 hover:text-white hover:bg-white/10 transition-all"
            >
              Skip
            </button>

            <button
              onClick={handleNext}
              className="px-5 py-2.5 rounded-xl bg-yellow-400 hover:bg-yellow-300 text-slate-950 font-black text-xs shadow-lg flex items-center gap-1.5 transition-all active:scale-95"
            >
              <span>{currentStep === tourSteps.length - 1 ? 'Start Check-In Now' : 'Next Step'}</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
