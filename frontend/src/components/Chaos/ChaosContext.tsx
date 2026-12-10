import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import confetti from 'canvas-confetti';
import Lenis from 'lenis';

export type ChaosLevel = 'max' | 'mild';
export type PhaseAccent = 'default' | 'lobby' | 'answers' | 'voting' | 'finished';
export type SynthSound = 'click' | 'coin' | 'error' | 'fanfare' | 'sparkle';

export interface ChaosPopup {
  id: string;
  title: string;
  message: string;
  x: number;
  y: number;
  accent: 'pink' | 'cyan' | 'lime';
}

interface ChaosContextValue {
  chaosLevel: ChaosLevel;
  toggleChaosLevel: () => void;
  soundEnabled: boolean;
  toggleSound: () => void;
  playSynth: (sound: SynthSound) => void;
  phaseAccent: PhaseAccent;
  setPhaseAccent: (phase: PhaseAccent) => void;
  popups: ChaosPopup[];
  spawnPopup: (title?: string, message?: string) => void;
  spawnCascade: () => void;
  dismissPopup: (id: string) => void;
  clearPopups: () => void;
  fireConfetti: (preset?: 'rainbow' | 'gold' | 'impostor') => void;
  moleculeBoost: number;
  boostMolecule: () => void;
}

const ChaosContext = createContext<ChaosContextValue | null>(null);

const UNHINGED_ERRORS: Array<{ title: string; message: string; accent: ChaosPopup['accent'] }> = [
  {
    title: 'Error: AURA_OVERFLOW.exe',
    message: 'SILENCE BRAND! Suspect vibes exceeding 9,000μSv!',
    accent: 'pink',
  },
  {
    title: 'New Message [YAHOO!]',
    message: 'Downloading Hexamethyldisiloxane_3D.dll (99.9%)...',
    accent: 'cyan',
  },
  {
    title: 'スーパー玉出 ALERT!!',
    message: '★ FRESH IMPOSTER SPECIAL ★ ONLY 398円 TODAY!!',
    accent: 'lime',
  },
  {
    title: 'SYSTEM ERROR: 404',
    message: 'Touch some grass lmaooo — or vote out the impostor!',
    accent: 'pink',
  },
  {
    title: '恭喜發財.sys',
    message: 'Lucky Penguin blesses your next upload with +888 AURA!',
    accent: 'lime',
  },
  {
    title: '面相 SCANNER.vbp',
    message: '印堂發光!! Forehead reading indicates pure chaotic energy!',
    accent: 'cyan',
  },
];

export function ChaosProvider({ children }: { children: ReactNode }) {
  const [chaosLevel, setChaosLevel] = useState<ChaosLevel>(() => {
    try {
      return localStorage.getItem('fd_chaos_level') === 'mild' ? 'mild' : 'max';
    } catch {
      return 'max';
    }
  });
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [phaseAccent, setPhaseAccent] = useState<PhaseAccent>('default');
  const [popups, setPopups] = useState<ChaosPopup[]>([]);
  const [moleculeBoost, setMoleculeBoost] = useState(0);
  const audioCtxRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-chaos', chaosLevel);
    try {
      localStorage.setItem('fd_chaos_level', chaosLevel);
    } catch {
      // Ignore storage issues in restricted browsers.
    }
  }, [chaosLevel]);

  // Initialize Lenis smooth inertia scroll on non-test environments
  useEffect(() => {
    if (typeof window === 'undefined' || navigator.userAgent.includes('jsdom')) {
      return;
    }
    const lenis = new Lenis({
      duration: 1.05,
      smoothWheel: true,
      touchMultiplier: 1.4,
    });
    let rafId = 0;
    const raf = (time: number) => {
      lenis.raf(time);
      rafId = window.requestAnimationFrame(raf);
    };
    rafId = window.requestAnimationFrame(raf);
    return () => {
      window.cancelAnimationFrame(rafId);
      lenis.destroy();
    };
  }, []);

  const playSynth = useCallback(
    (sound: SynthSound) => {
      if (!soundEnabled || typeof window === 'undefined') {
        return;
      }
      const AudioCtx = window.AudioContext;
      if (!AudioCtx) {
        return;
      }
      try {
        if (!audioCtxRef.current) {
          audioCtxRef.current = new AudioCtx();
        }
        const ctx = audioCtxRef.current;
        if (ctx.state === 'suspended') {
          void ctx.resume();
        }
        const now = ctx.currentTime;
        const playTone = (freq: number, startOffset: number, dur: number, type: OscillatorType) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = type;
          osc.frequency.setValueAtTime(freq, now + startOffset);
          gain.gain.setValueAtTime(0.08, now + startOffset);
          gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + dur);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now + startOffset);
          osc.stop(now + startOffset + dur);
        };

        if (sound === 'click') {
          playTone(540, 0, 0.06, 'square');
          playTone(820, 0.04, 0.07, 'triangle');
        } else if (sound === 'coin') {
          playTone(987.77, 0, 0.07, 'square');
          playTone(1318.51, 0.07, 0.22, 'square');
        } else if (sound === 'sparkle') {
          [523, 659, 784, 1046, 1318].forEach((freq, i) => {
            playTone(freq, i * 0.045, 0.12, 'sine');
          });
        } else if (sound === 'error') {
          playTone(220, 0, 0.11, 'sawtooth');
          playTone(146, 0.1, 0.16, 'sawtooth');
        } else if (sound === 'fanfare') {
          [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
            playTone(freq, i * 0.09, 0.2, 'square');
          });
        }
      } catch {
        // Ignore Web Audio failures.
      }
    },
    [soundEnabled]
  );

  const fireConfetti = useCallback(
    (preset: 'rainbow' | 'gold' | 'impostor' = 'rainbow') => {
      if (typeof window === 'undefined' || navigator.userAgent.includes('jsdom')) {
        return;
      }
      const palettes = {
        rainbow: ['#ff1493', '#00f5ff', '#ffe600', '#b8ff00', '#8400ff'],
        gold: ['#ffe600', '#ffae00', '#ff1e00', '#ffffff'],
        impostor: ['#ff0055', '#ff00cc', '#00f5ff', '#110022'],
      };
      try {
        void confetti({
          particleCount: chaosLevel === 'max' ? 75 : 30,
          spread: 85,
          origin: { y: 0.65 },
          colors: palettes[preset],
        });
      } catch {
        // Ignore canvas-confetti errors in unsupported environments.
      }
    },
    [chaosLevel]
  );

  const spawnPopup = useCallback(
    (title?: string, message?: string) => {
      const template =
        UNHINGED_ERRORS[Math.floor(Math.random() * UNHINGED_ERRORS.length)] ?? UNHINGED_ERRORS[0];
      const width = typeof window !== 'undefined' ? window.innerWidth : 1024;
      const height = typeof window !== 'undefined' ? window.innerHeight : 768;
      const baseX = Math.max(24, Math.min(width - 340, 80 + Math.random() * (width - 440)));
      const baseY = Math.max(80, Math.min(height - 220, 100 + Math.random() * (height - 340)));
      setPopups((prev) => [
        ...prev.slice(-11),
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          title: title ?? template.title,
          message: message ?? template.message,
          x: baseX,
          y: baseY,
          accent: template.accent,
        },
      ]);
      playSynth('error');
    },
    [playSynth]
  );

  const spawnCascade = useCallback(() => {
    const template =
      UNHINGED_ERRORS[Math.floor(Math.random() * UNHINGED_ERRORS.length)] ?? UNHINGED_ERRORS[0];
    const width = typeof window !== 'undefined' ? window.innerWidth : 1024;
    const height = typeof window !== 'undefined' ? window.innerHeight : 768;
    const startX = Math.max(20, Math.min(width - 360, width * 0.25 + Math.random() * 140));
    const startY = Math.max(84, Math.min(height - 260, 110 + Math.random() * 100));
    const cascade: ChaosPopup[] = Array.from({ length: 5 }, (_, index) => ({
      id: `${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`,
      title: template.title,
      message: template.message,
      x: startX + index * 22,
      y: startY + index * 22,
      accent: index % 2 === 0 ? 'pink' : 'cyan',
    }));
    setPopups((prev) => [...prev.slice(-7), ...cascade]);
    playSynth('error');
  }, [playSynth]);

  const dismissPopup = useCallback(
    (id: string) => {
      setPopups((prev) => prev.filter((item) => item.id !== id));
      playSynth('click');
    },
    [playSynth]
  );

  const clearPopups = useCallback(() => {
    setPopups([]);
    playSynth('click');
  }, [playSynth]);

  const toggleChaosLevel = useCallback(() => {
    setChaosLevel((prev) => (prev === 'max' ? 'mild' : 'max'));
  }, []);

  const toggleSound = useCallback(() => {
    setSoundEnabled((prev) => !prev);
  }, []);

  const boostMolecule = useCallback(() => {
    setMoleculeBoost((prev) => prev + 1);
    playSynth('sparkle');
    fireConfetti('rainbow');
  }, [fireConfetti, playSynth]);

  const value = useMemo<ChaosContextValue>(
    () => ({
      chaosLevel,
      toggleChaosLevel,
      soundEnabled,
      toggleSound,
      playSynth,
      phaseAccent,
      setPhaseAccent,
      popups,
      spawnPopup,
      spawnCascade,
      dismissPopup,
      clearPopups,
      fireConfetti,
      moleculeBoost,
      boostMolecule,
    }),
    [
      boostMolecule,
      chaosLevel,
      clearPopups,
      dismissPopup,
      fireConfetti,
      moleculeBoost,
      phaseAccent,
      playSynth,
      popups,
      soundEnabled,
      spawnCascade,
      spawnPopup,
      toggleChaosLevel,
      toggleSound,
    ]
  );

  return <ChaosContext.Provider value={value}>{children}</ChaosContext.Provider>;
}

const NOOP_CHAOS: ChaosContextValue = {
  chaosLevel: 'max',
  toggleChaosLevel: () => {},
  soundEnabled: false,
  toggleSound: () => {},
  playSynth: () => {},
  phaseAccent: 'default',
  setPhaseAccent: () => {},
  popups: [],
  spawnPopup: () => {},
  spawnCascade: () => {},
  dismissPopup: () => {},
  clearPopups: () => {},
  fireConfetti: () => {},
  moleculeBoost: 0,
  boostMolecule: () => {},
};

export function useChaos() {
  return useContext(ChaosContext) ?? NOOP_CHAOS;
}
