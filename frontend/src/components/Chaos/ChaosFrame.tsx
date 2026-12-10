import { useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useChaos } from './ChaosContext';
import { MiniMoleculeToy } from './ChaosStage';

const FACE_READINGS: Record<string, { label: string; verdict: string }> = {
  tianting: {
    label: '天庭 (Forehead)',
    verdict: 'RADIANT GOLDEN AURA! 0% Impostor probability (probably).',
  },
  yintang: {
    label: '印堂 (Third Eye)',
    verdict: 'SUSPICIOUSLY GLOWING!! 88% chance they pasted a fake meme!',
  },
  eyes: {
    label: '心 (Eyes)',
    verdict: 'SHIFTY PIXEL GAZE!! Definitely hiding something...',
  },
  nose: {
    label: '準頭 (Nose)',
    verdict: 'BIG FORTUNE ENERGY! Lucky Penguin approves +398 pts!',
  },
  mouth: {
    label: '水星 (Mouth)',
    verdict: 'CHATTING TOO MUCH IN LOBBY_CHAT.EXE!!',
  },
};

function LuckyPenguinMascot({ onBless }: { onBless: () => void }) {
  return (
    <motion.button
      type="button"
      onClick={onBless}
      whileHover={{ scale: 1.07, rotate: [-3, 3, -2, 0] }}
      whileTap={{ scale: 0.92 }}
      aria-label="Click Lucky Penguin for gold confetti blessing"
      style={{
        width: '100%',
        padding: '10px 8px',
        borderRadius: 16,
        border: '3px solid #ffe600',
        background: 'radial-gradient(circle at 50% 35%, #ff2a00 0%, #990000 72%, #4a0000 100%)',
        boxShadow: '0 0 0 2px #000, 4px 4px 0 #ffe600',
        color: '#ffe600',
        textAlign: 'center',
      }}
    >
      {/* Swinging red lanterns + cute lucky penguin SVG (Image 9 inspo) */}
      <svg viewBox="0 0 180 120" width="100%" height="96" aria-hidden="true">
        <g className="fd-lantern" style={{ transformOrigin: '24px 6px' }}>
          <line x1="24" y1="0" x2="24" y2="14" stroke="#ffe600" strokeWidth="2.5" />
          <ellipse
            cx="24"
            cy="28"
            rx="14"
            ry="16"
            fill="#ff2400"
            stroke="#ffe600"
            strokeWidth="2"
          />
          <line x1="24" y1="44" x2="24" y2="56" stroke="#ffe600" strokeWidth="3" />
        </g>
        <g className="fd-lantern" style={{ transformOrigin: '156px 6px' }}>
          <line x1="156" y1="0" x2="156" y2="14" stroke="#ffe600" strokeWidth="2.5" />
          <ellipse
            cx="156"
            cy="28"
            rx="14"
            ry="16"
            fill="#ff2400"
            stroke="#ffe600"
            strokeWidth="2"
          />
          <line x1="156" y1="44" x2="156" y2="56" stroke="#ffe600" strokeWidth="3" />
        </g>
        {/* Gold coins */}
        <circle cx="48" cy="36" r="10" fill="#ffd900" stroke="#000" strokeWidth="2" />
        <rect x="45" y="33" width="6" height="6" fill="#a80000" />
        <circle cx="132" cy="34" r="12" fill="#ffd900" stroke="#000" strokeWidth="2" />
        <rect x="128" y="30" width="8" height="8" fill="#a80000" />
        {/* Penguin body */}
        <ellipse cx="90" cy="76" rx="31" ry="34" fill="#63a4ff" stroke="#000" strokeWidth="3" />
        <ellipse cx="90" cy="80" rx="21" ry="26" fill="#ffffff" />
        {/* Red imperial hat */}
        <path d="M64 49 Q90 26 116 49 Z" fill="#d90018" stroke="#000" strokeWidth="2.5" />
        <rect
          x="62"
          y="46"
          width="56"
          height="8"
          rx="4"
          fill="#ffe600"
          stroke="#000"
          strokeWidth="2"
        />
        <circle cx="90" cy="48" r="5" fill="#00e676" stroke="#000" strokeWidth="1.5" />
        {/* Eyes & beak */}
        <circle cx="80" cy="64" r="3.5" fill="#000" />
        <circle cx="79" cy="63" r="1.2" fill="#fff" />
        <circle cx="100" cy="64" r="3.5" fill="#000" />
        <circle cx="99" cy="63" r="1.2" fill="#fff" />
        <polygon points="85,69 95,69 90,76" fill="#ff9900" stroke="#000" strokeWidth="1.5" />
        {/* Gold ingot pot */}
        <path
          d="M56 96 L124 96 L116 116 L64 116 Z"
          fill="#ff1e00"
          stroke="#ffe600"
          strokeWidth="2.5"
        />
      </svg>
      <div
        style={{
          fontFamily: '"Bungee", "M PLUS Rounded 1c", sans-serif',
          fontSize: 13,
          color: '#ffe600',
          textShadow: '2px 2px 0 #000',
          marginTop: 2,
        }}
      >
        恭喜發財 ★ BLESS ME!
      </div>
    </motion.button>
  );
}

function FaceReadingScanner() {
  const { playSynth } = useChaos();
  const [activeZone, setActiveZone] = useState<string>('yintang');
  const reading = FACE_READINGS[activeZone] ?? FACE_READINGS.yintang;

  const pickZone = (zone: string) => {
    setActiveZone(zone);
    playSynth('coin');
  };

  return (
    <div
      style={{
        background: '#fffdf0',
        color: '#111',
        borderRadius: 16,
        border: '3px solid #000',
        boxShadow: '4px 4px 0 #ffe600',
        padding: 8,
      }}
    >
      <div
        style={{
          fontFamily: '"Silkscreen", monospace',
          fontSize: 10,
          fontWeight: 700,
          background: '#000',
          color: '#b8ff00',
          padding: '3px 6px',
          borderRadius: 6,
          marginBottom: 6,
          textAlign: 'center',
        }}
      >
        面相 SUS DETECTOR (CLICK FACE)
      </div>
      <svg viewBox="0 0 160 170" width="100%" height="140" aria-label="Face reading scanner">
        {/* Face outline (Image 8 inspo) */}
        <ellipse cx="80" cy="86" rx="54" ry="70" fill="#fffef5" stroke="#000" strokeWidth="2.5" />
        {/* Dashed meridian zones */}
        <path
          d="M40 44 Q80 62 120 44"
          fill="none"
          stroke="#000"
          strokeDasharray="4 3"
          strokeWidth="1.5"
        />
        <path
          d="M46 110 Q80 124 114 110"
          fill="none"
          stroke="#000"
          strokeDasharray="4 3"
          strokeWidth="1.5"
        />
        <line
          x1="64"
          y1="22"
          x2="64"
          y2="148"
          stroke="#000"
          strokeDasharray="3 3"
          strokeWidth="1.2"
        />
        <line
          x1="96"
          y1="22"
          x2="96"
          y2="148"
          stroke="#000"
          strokeDasharray="3 3"
          strokeWidth="1.2"
        />

        {/* Clickable zone: Forehead */}
        <g onClick={() => pickZone('tianting')} style={{ cursor: 'pointer' }}>
          <circle
            cx="80"
            cy="36"
            r="14"
            fill={activeZone === 'tianting' ? '#ffe600' : 'rgba(0,245,255,0.22)'}
            stroke="#ff0099"
            strokeWidth="1.5"
          />
          <text x="80" y="40" textAnchor="middle" fontSize="11" fontWeight="bold" fill="#000">
            天庭
          </text>
        </g>

        {/* Clickable zone: Third eye */}
        <g onClick={() => pickZone('yintang')} style={{ cursor: 'pointer' }}>
          <circle
            cx="80"
            cy="66"
            r="12"
            fill={activeZone === 'yintang' ? '#ff1493' : 'rgba(255,0,204,0.2)'}
            stroke="#000"
            strokeWidth="1.5"
          />
          <text
            x="80"
            y="70"
            textAnchor="middle"
            fontSize="10"
            fontWeight="bold"
            fill={activeZone === 'yintang' ? '#fff' : '#000'}
          >
            印堂
          </text>
        </g>

        {/* Eyes */}
        <g onClick={() => pickZone('eyes')} style={{ cursor: 'pointer' }}>
          <ellipse
            cx="54"
            cy="76"
            rx="14"
            ry="8"
            fill={activeZone === 'eyes' ? '#b8ff00' : '#fff'}
            stroke="#000"
            strokeWidth="2"
          />
          <ellipse
            cx="106"
            cy="76"
            rx="14"
            ry="8"
            fill={activeZone === 'eyes' ? '#b8ff00' : '#fff'}
            stroke="#000"
            strokeWidth="2"
          />
          <text x="54" y="79" textAnchor="middle" fontSize="9" fontWeight="bold">
            心
          </text>
          <text x="106" y="79" textAnchor="middle" fontSize="9" fontWeight="bold">
            心
          </text>
        </g>

        {/* Nose */}
        <g onClick={() => pickZone('nose')} style={{ cursor: 'pointer' }}>
          <path
            d="M72 84 L70 105 Q80 112 90 105 L88 84"
            fill={activeZone === 'nose' ? '#00f5ff' : 'rgba(255,230,0,0.3)'}
            stroke="#000"
            strokeWidth="2"
          />
          <text x="80" y="101" textAnchor="middle" fontSize="9" fontWeight="bold">
            準頭
          </text>
        </g>

        {/* Mouth */}
        <g onClick={() => pickZone('mouth')} style={{ cursor: 'pointer' }}>
          <ellipse
            cx="80"
            cy="128"
            rx="19"
            ry="9"
            fill={activeZone === 'mouth' ? '#ff9900' : 'rgba(255,20,147,0.2)'}
            stroke="#000"
            strokeWidth="2"
          />
          <text x="80" y="131" textAnchor="middle" fontSize="9" fontWeight="bold">
            水星
          </text>
        </g>
      </svg>
      <div
        style={{
          marginTop: 4,
          padding: '5px 6px',
          borderRadius: 8,
          background: '#120024',
          color: '#00f5ff',
          fontSize: 10,
          lineHeight: 1.3,
          fontWeight: 700,
        }}
      >
        <div style={{ color: '#ffe600' }}>{reading.label}</div>
        <div>{reading.verdict}</div>
      </div>
    </div>
  );
}

export function ChaosFrame({ children }: { children: ReactNode }) {
  const {
    chaosLevel,
    toggleChaosLevel,
    soundEnabled,
    toggleSound,
    popups,
    spawnPopup,
    spawnCascade,
    dismissPopup,
    clearPopups,
    fireConfetti,
    playSynth,
  } = useChaos();

  const tickerItems = [
    '★ IMPOSTER IMAGE GAME 【HYPER MAX EDITION】 ★',
    '🔥 スーパー玉出 SPECIAL: TRUST NOBODY 398円!! 🔥',
    '⚛️ POWERED BY 3D HEXAMETHYLDISILOXANE ((CH₃)₃Si)₂O ⚛️',
    '🐧 恭喜發財 — CLICK LUCKY PENGUIN FOR BONUS AURA 🐧',
    '💿 Y2K PRISM ENGINE ONLINE // DRAG, PASTE & EXPOSE THE IMPOSTOR!! 💿',
  ];

  return (
    <div className="fd-app-shell">
      {/* Rainbow Prism + CRT Scanlines */}
      <div className="fd-prism-overlay" aria-hidden="true" />
      <div className="fd-scanlines" aria-hidden="true" />

      {/* Top Tamade / Aikatsu Striped Marquee */}
      <div className="fd-ticker-bar" aria-hidden="true">
        <div className="fd-ticker-inner">
          {[...tickerItems, ...tickerItems].map((item, idx) => (
            <span key={idx}>{item}</span>
          ))}
        </div>
      </div>

      {/* Left Aikatsu Pink + Toybox + Lucky Penguin Wing (Image 1, 2, 6, 9) */}
      <aside className="fd-wing-left" aria-label="Arcade decorations">
        <div style={{ textAlign: 'center' }}>
          <div className="fd-starburst">
            本日特売
            <br />
            SUS!! 99¢
          </div>
        </div>

        <LuckyPenguinMascot
          onBless={() => {
            playSynth('coin');
            fireConfetti('gold');
          }}
        />

        {/* Kidcore ransom cutout + spinning CD (Image 6) */}
        <div
          style={{
            background: 'rgba(255,255,255,0.88)',
            border: '3px solid #000',
            borderRadius: 16,
            padding: 8,
            boxShadow: '4px 4px 0 #8400ff',
            textAlign: 'center',
          }}
        >
          <div style={{ marginBottom: 6 }}>
            <span
              className="fd-ransom-word"
              style={{ background: '#ff3b30', color: '#fff', transform: 'rotate(-4deg)' }}
            >
              have
            </span>
            <span
              className="fd-ransom-word"
              style={{ background: '#00c8ff', color: '#000', transform: 'rotate(3deg)' }}
            >
              a
            </span>
            <span
              className="fd-ransom-word"
              style={{ background: '#ffe600', color: '#000', transform: 'rotate(-2deg)' }}
            >
              SUS
            </span>
            <span
              className="fd-ransom-word"
              style={{ background: '#b8ff00', color: '#000', transform: 'rotate(5deg)' }}
            >
              day!
            </span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 10 }}>
            <div className="fd-cd-spinner" aria-hidden="true">
              <div className="fd-cd-hole" />
            </div>
            <div style={{ fontSize: 11, fontWeight: 900, color: '#111', textAlign: 'left' }}>
              🍓 CALC
              <br />
              999% FUN
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => spawnCascade()}
          className="fd-gel-btn"
          style={{
            padding: '8px 10px',
            borderRadius: 12,
            fontSize: 11,
          }}
        >
          💥 SPAWN XP CASCADE!
        </button>
      </aside>

      {/* Right Aikatsu Blue + Face Reading + 3D Molecule Toy Wing (Image 1, 8, 10) */}
      <aside className="fd-wing-right" aria-label="Molecule and scanner widgets">
        <div
          style={{
            textAlign: 'center',
            fontFamily: '"Bungee", sans-serif',
            color: '#ffe600',
            fontSize: 13,
            textShadow: '2px 2px 0 #000',
          }}
        >
          ★ DANCE FUSION ★
          <br />
          <span style={{ color: '#00f5ff', fontSize: 10 }}>3D LAB MODULE</span>
        </div>

        <MiniMoleculeToy height={144} />

        <FaceReadingScanner />

        <button
          type="button"
          onClick={() => {
            playSynth('fanfare');
            fireConfetti('rainbow');
          }}
          className="fd-gel-btn-lime"
          style={{
            padding: '8px 10px',
            borderRadius: 12,
            fontSize: 11,
          }}
        >
          🌈 PRISM CONFETTI!
        </button>
      </aside>

      {/* Main Game Viewport */}
      <div
        style={{
          position: 'relative',
          zIndex: 10,
          paddingBottom: 92,
        }}
      >
        {children}
      </div>

      {/* Cascading Windows 95 / XP Glitchcore Popups (Image 7 inspo) */}
      <AnimatePresence>
        {popups.map((popup) => (
          <motion.div
            key={popup.id}
            initial={{ scale: 0.6, opacity: 0, rotate: -6 }}
            animate={{ scale: 1, opacity: 1, rotate: 0 }}
            exit={{ scale: 0.7, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 420, damping: 24 }}
            drag
            dragMomentum={false}
            className="fd-win95-window"
            style={{
              position: 'fixed',
              left: popup.x,
              top: popup.y,
              width: 300,
              zIndex: 900,
            }}
          >
            <div className="fd-win95-titlebar">
              <span>⚠ {popup.title}</span>
              <div className="fd-win95-controls">
                <button
                  type="button"
                  className="fd-win95-btn"
                  aria-label="Close popup"
                  onClick={() => dismissPopup(popup.id)}
                >
                  ×
                </button>
              </div>
            </div>
            <div style={{ padding: 12, fontSize: 12, fontWeight: 700 }}>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 10 }}>
                <span style={{ fontSize: 24 }}>🚨</span>
                <span>{popup.message}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                <button
                  type="button"
                  className="fd-win95-btn"
                  style={{ width: 'auto', padding: '3px 12px', height: 'auto' }}
                  onClick={() => spawnPopup()}
                >
                  MORE!!
                </button>
                <button
                  type="button"
                  className="fd-win95-btn"
                  style={{ width: 'auto', padding: '3px 14px', height: 'auto' }}
                  onClick={() => dismissPopup(popup.id)}
                >
                  OK
                </button>
              </div>
            </div>
          </motion.div>
        ))}
      </AnimatePresence>

      {/* Floating Chaos Control Deck (Bottom-right Win95 Toolbar) */}
      <div
        className="fd-win95-window"
        style={{
          position: 'fixed',
          right: 12,
          bottom: 12,
          zIndex: 950,
          maxWidth: 'calc(100vw - 24px)',
        }}
      >
        <div className="fd-win95-titlebar" style={{ padding: '3px 8px', fontSize: 10 }}>
          <span>⚡ CHAOS_DECK.EXE</span>
          {popups.length > 0 && (
            <button
              type="button"
              className="fd-win95-btn"
              style={{ width: 'auto', padding: '0 6px', fontSize: 9 }}
              onClick={clearPopups}
            >
              CLR({popups.length})
            </button>
          )}
        </div>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 6,
            padding: 6,
            background: '#1b0036',
          }}
        >
          <button
            type="button"
            onClick={toggleChaosLevel}
            className="fd-gel-btn-cyan"
            style={{ padding: '4px 8px', borderRadius: 8, fontSize: 10 }}
          >
            {chaosLevel === 'max' ? '🔥 MAX' : '🌙 MILD'}
          </button>
          <button
            type="button"
            onClick={toggleSound}
            className="fd-gel-btn-lime"
            style={{ padding: '4px 8px', borderRadius: 8, fontSize: 10 }}
          >
            {soundEnabled ? '🔊 SFX ON' : '🔇 SFX OFF'}
          </button>
          <button
            type="button"
            onClick={() => spawnCascade()}
            className="fd-gel-btn"
            style={{ padding: '4px 8px', borderRadius: 8, fontSize: 10 }}
          >
            🪟 POPUP
          </button>
          <button
            type="button"
            onClick={() => {
              playSynth('fanfare');
              fireConfetti('rainbow');
            }}
            className="fd-gel-btn"
            style={{ padding: '4px 8px', borderRadius: 8, fontSize: 10 }}
          >
            🎉 BLAST
          </button>
        </div>
      </div>
    </div>
  );
}
