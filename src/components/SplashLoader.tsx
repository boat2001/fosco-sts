
import React from 'react';
import { motion } from 'motion/react';
import { Loader2, MapPin, QrCode, ScanFace } from 'lucide-react';

interface SplashLoaderProps {
  onFinish?: () => void;
}

export const SplashLoader: React.FC<SplashLoaderProps> = ({ onFinish }) => {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.6 }}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center overflow-x-hidden overflow-y-auto bg-gradient-to-br from-emerald-950 via-emerald-800 to-amber-600 p-6 text-center text-white select-none"
      style={{
        paddingTop: 'max(1.5rem, env(safe-area-inset-top))',
        paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom))'
      }}
    >
      <div className="absolute top-1/4 left-1/4 h-96 w-96 animate-pulse rounded-full bg-emerald-400/20 blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/4 right-1/4 h-96 w-96 animate-pulse rounded-full bg-yellow-400/20 blur-3xl pointer-events-none" />

      <motion.div
        initial={{ scale: 0.8, y: 20 }}
        animate={{ scale: 1, y: 0 }}
        transition={{ duration: 0.8, ease: 'easeOut' }}
        className="relative my-auto flex w-full max-w-sm flex-col items-center sm:max-w-md"
      >
        <div className="relative mb-8">
          <motion.div
            animate={{ rotate: 360 }}
            transition={{ duration: 12, repeat: Infinity, ease: 'linear' }}
            className="absolute -inset-4 rounded-full border-2 border-dashed border-emerald-400/40"
          />
          <div className="flex h-32 w-32 items-center justify-center rounded-3xl border border-white/20 bg-white/10 p-3 shadow-2xl backdrop-blur-md">
            <img src="/logo.png" alt="STS school crest" className="h-full w-full object-contain drop-shadow-lg" />
          </div>
        </div>

        <motion.p
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="mb-1.5 text-base font-bold text-emerald-50 sm:text-lg"
        >
          Foso College of Education
        </motion.p>

        <motion.h1
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3 }}
          className="mb-2 whitespace-nowrap text-[clamp(1.125rem,6vw,2rem)] font-black leading-tight text-white"
        >
          STS Management System
        </motion.h1>

        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.5 }}
          className="mb-8 text-sm font-medium uppercase tracking-wide text-yellow-300 sm:text-base"
        >
          Supported Teaching in Schools
        </motion.p>

        <motion.ul
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.6 }}
          aria-label="Attendance verification"
          className="mb-10 grid w-full grid-cols-3 gap-2 sm:gap-3"
        >
          {[
            { icon: QrCode, label: 'QR', detail: 'Verification', tone: 'text-yellow-300' },
            { icon: MapPin, label: 'GPS', detail: 'Geofence', tone: 'text-emerald-300' },
            { icon: ScanFace, label: 'Face', detail: 'Verification', tone: 'text-yellow-300' }
          ].map(({ icon: Icon, label, detail, tone }) => (
            <li
              key={label}
              className="flex flex-col items-center gap-1.5 rounded-2xl border border-white/15 bg-white/10 px-2 py-3 shadow-lg backdrop-blur-md sm:flex-row sm:justify-center sm:gap-2 sm:px-3"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/10">
                <Icon className={`h-4 w-4 ${tone}`} aria-hidden="true" />
              </span>
              <span className="text-[11px] font-semibold leading-tight text-emerald-50 sm:text-left sm:text-xs">
                <span className="block font-bold text-white">{label}</span>
                {detail}
              </span>
            </li>
          ))}
        </motion.ul>

        <div className="flex flex-col items-center gap-3" role="status">
          <Loader2 className="h-12 w-12 animate-spin text-yellow-400" aria-hidden="true" />
          <span className="text-xs font-medium text-emerald-100">
            Securing Enterprise Environment...
          </span>
        </div>
      </motion.div>
    </motion.div>
  );
};
