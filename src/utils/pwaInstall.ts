export interface PwaInstallState {
  canPrompt: boolean;
  installed: boolean;
  isIos: boolean;
}

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

type InstallPromptListener = (state: PwaInstallState) => void;

let deferredPrompt: InstallPromptEvent | null = null;
let promptInFlight = false;
let initialized = false;
let installed = false;
let isIos = false;
const listeners = new Set<InstallPromptListener>();

const currentState = (): PwaInstallState => ({
  canPrompt: deferredPrompt !== null,
  installed,
  isIos
});

const notify = () => {
  const state = currentState();
  listeners.forEach(listener => listener(state));
};

export const initializePwaInstall = () => {
  if (typeof window === 'undefined' || initialized) return;
  initialized = true;
  const nav = navigator as Navigator & { standalone?: boolean };
  const isAppleMobile = /iphone|ipad|ipod/i.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  isIos = isAppleMobile && /safari/i.test(navigator.userAgent);
  installed = nav.standalone === true || window.matchMedia('(display-mode: standalone)').matches;

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    deferredPrompt = event as InstallPromptEvent;
    notify();
  });

  window.addEventListener('appinstalled', () => {
    installed = true;
    deferredPrompt = null;
    notify();
  });
};

export const subscribePwaInstall = (listener: InstallPromptListener) => {
  listeners.add(listener);
  listener(currentState());
  return () => {
    listeners.delete(listener);
  };
};

export const promptPwaInstall = async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
  if (!deferredPrompt || promptInFlight) return 'unavailable';
  promptInFlight = true;
  const event = deferredPrompt;
  try {
    await event.prompt();
    const choice = await event.userChoice;
    deferredPrompt = null;
    if (choice.outcome === 'accepted') installed = true;
    notify();
    return choice.outcome;
  } finally {
    promptInFlight = false;
  }
};
