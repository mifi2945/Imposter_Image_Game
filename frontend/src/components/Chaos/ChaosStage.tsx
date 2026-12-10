import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useChaos, type PhaseAccent } from './ChaosContext';

function canUseWebGL(): boolean {
  if (typeof window === 'undefined' || navigator.userAgent.includes('jsdom')) {
    return false;
  }
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

class WebGLErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

const LIQUID_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

// Psychedelic liquid marble + acid radial swirl shader (Images 3, 4, 5 inspo)
const LIQUID_FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;
uniform vec2 uMouse;
uniform float uSpeed;
uniform vec3 uAccent;
varying vec2 vUv;

float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
        mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
        mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
        u.y
    );
}

float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 4; i++) {
        v += a * noise(p);
        p = rot * p * 2.04;
        a *= 0.5;
    }
    return v;
}

vec3 palette(float t) {
    vec3 a = vec3(0.55, 0.45, 0.58);
    vec3 b = vec3(0.45, 0.48, 0.45);
    vec3 c = vec3(1.0, 1.0, 1.0);
    vec3 d = vec3(0.05, 0.35, 0.72) + uAccent * 0.28;
    return a + b * cos(6.28318 * (c * t + d));
}

void main() {
    vec2 uv = (vUv - 0.5) * 2.0;
    float t = uTime * uSpeed;
    vec2 mousePull = (uMouse - 0.5) * 0.7;

    // Acid vortex swirl around center
    float r = length(uv - mousePull * 0.4);
    float angle = atan(uv.y, uv.x) + 1.4 / (r + 0.45) * sin(t * 0.35);
    vec2 swirl = vec2(cos(angle), sin(angle)) * r;

    // Domain-warped Tame Impala liquid oil-slick marble
    vec2 q = vec2(
        fbm(uv * 2.2 + swirl * 0.6 + vec2(t * 0.22, -t * 0.18)),
        fbm(uv * 2.2 - swirl * 0.5 + vec2(-t * 0.16, t * 0.24))
    );
    float f = fbm(uv * 2.8 + 2.6 * q + mousePull);

    vec3 col = palette(f * 1.4 + t * 0.09 + r * 0.25);

    // Acid lime & hot pink highlights
    float band = smoothstep(0.45, 0.52, sin(f * 16.0 - t * 2.0) * 0.5 + 0.5);
    col = mix(col, vec3(0.75, 1.0, 0.08), band * 0.28);
    col += vec3(1.0, 0.08, 0.65) * smoothstep(0.78, 1.0, f) * 0.45;

    // Subtle dark vignette so foreground UI pops cleanly
    float vig = 1.0 - smoothstep(0.4, 1.75, r);
    col *= mix(0.46, 0.88, vig);

    gl_FragColor = vec4(col, 1.0);
}
`;

function getPhaseColor(phase: PhaseAccent): [number, number, number] {
  switch (phase) {
    case 'voting':
      return [0.95, 0.08, 0.45];
    case 'answers':
      return [0.05, 0.85, 0.95];
    case 'finished':
      return [0.95, 0.82, 0.05];
    case 'lobby':
      return [0.65, 0.95, 0.05];
    default:
      return [0.55, 0.2, 0.95];
  }
}

function PsychedelicShaderBackdrop({
  chaosLevel,
  phaseAccent,
}: {
  chaosLevel: 'max' | 'mild';
  phaseAccent: PhaseAccent;
}) {
  const matRef = useRef<THREE.ShaderMaterial>(null);
  const mouseRef = useRef(new THREE.Vector2(0.5, 0.5));

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      mouseRef.current.set(
        e.clientX / Math.max(1, window.innerWidth),
        1 - e.clientY / Math.max(1, window.innerHeight)
      );
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, []);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uMouse: { value: new THREE.Vector2(0.5, 0.5) },
      uSpeed: { value: 0.55 },
      uAccent: { value: new THREE.Vector3(0.55, 0.2, 0.95) },
    }),
    []
  );

  useFrame((state) => {
    if (!matRef.current) {
      return;
    }
    matRef.current.uniforms.uTime.value = state.clock.getElapsedTime();
    matRef.current.uniforms.uSpeed.value = chaosLevel === 'max' ? 0.65 : 0.2;
    matRef.current.uniforms.uMouse.value.lerp(mouseRef.current, 0.06);
    const [r, g, b] = getPhaseColor(phaseAccent);
    matRef.current.uniforms.uAccent.value.set(r, g, b);
  });

  return (
    <mesh position={[0, 0, -10]}>
      <planeGeometry args={[52, 34]} />
      <shaderMaterial
        ref={matRef}
        vertexShader={LIQUID_VERTEX_SHADER}
        fragmentShader={LIQUID_FRAGMENT_SHADER}
        uniforms={uniforms}
        depthWrite={false}
      />
    </mesh>
  );
}

type AtomKind = 'O' | 'Si' | 'C' | 'H';

interface AtomNode {
  pos: [number, number, number];
  kind: AtomKind;
}

interface BondEdge {
  from: [number, number, number];
  to: [number, number, number];
  colorA: string;
  colorB: string;
}

// Mathematically constructs Hexamethyldisiloxane ((CH3)3Si)2O (Image 10 inspo!)
function buildHexamethyldisiloxane() {
  const atoms: AtomNode[] = [];
  const bonds: BondEdge[] = [];

  const oPos: [number, number, number] = [0, 0.32, 0];
  atoms.push({ pos: oPos, kind: 'O' });

  // Si-O-Si bent angle (~148 deg)
  const siPositions: Array<[number, number, number]> = [
    [-1.42, -0.15, 0],
    [1.42, -0.15, 0],
  ];

  siPositions.forEach((siPos, sideIdx) => {
    atoms.push({ pos: siPos, kind: 'Si' });
    bonds.push({
      from: oPos,
      to: siPos,
      colorA: '#ff1e2d',
      colorB: '#5a9ba8',
    });

    const dirX = sideIdx === 0 ? -1 : 1;
    const siVec = new THREE.Vector3(...siPos);
    const oDir = new THREE.Vector3(...oPos).sub(siVec).normalize();

    // Build orthonormal basis around Si->O axis for 3 tetrahedral methyl groups
    const up = new THREE.Vector3(0, 1, 0);
    const perp1 = new THREE.Vector3().crossVectors(oDir, up).normalize();
    const perp2 = new THREE.Vector3().crossVectors(oDir, perp1).normalize();

    const bondLenSiC = 1.32;
    const bondLenCH = 0.72;

    for (let m = 0; m < 3; m++) {
      const theta = (m * Math.PI * 2) / 3 + (sideIdx === 0 ? 0.35 : -0.35);
      // Tetrahedral angle ~109.5 deg from Si->O axis -> cos(109.5) ≈ -0.333, sin ≈ 0.943
      const cDir = new THREE.Vector3()
        .addScaledVector(oDir, -0.36)
        .addScaledVector(perp1, Math.cos(theta) * 0.93)
        .addScaledVector(perp2, Math.sin(theta) * 0.93)
        .normalize();

      const cVec = siVec.clone().addScaledVector(cDir, bondLenSiC);
      const cPos: [number, number, number] = [cVec.x, cVec.y, cVec.z];
      atoms.push({ pos: cPos, kind: 'C' });
      bonds.push({
        from: siPos,
        to: cPos,
        colorA: '#5a9ba8',
        colorB: '#262a33',
      });

      // 3 Hydrogens around each methyl Carbon
      const refVec = Math.abs(cDir.y) < 0.9 ? up : new THREE.Vector3(dirX, 0, 0);
      const hPerp1 = new THREE.Vector3().crossVectors(cDir, refVec).normalize();
      const hPerp2 = new THREE.Vector3().crossVectors(cDir, hPerp1).normalize();

      for (let h = 0; h < 3; h++) {
        const hTheta = (h * Math.PI * 2) / 3 + m * 0.5;
        const hDir = new THREE.Vector3()
          .addScaledVector(cDir, 0.38)
          .addScaledVector(hPerp1, Math.cos(hTheta) * 0.92)
          .addScaledVector(hPerp2, Math.sin(hTheta) * 0.92)
          .normalize();
        const hVec = cVec.clone().addScaledVector(hDir, bondLenCH);
        const hPos: [number, number, number] = [hVec.x, hVec.y, hVec.z];
        atoms.push({ pos: hPos, kind: 'H' });
        bonds.push({
          from: cPos,
          to: hPos,
          colorA: '#262a33',
          colorB: '#f5f7ff',
        });
      }
    }
  });

  return { atoms, bonds };
}

const MOLECULE_DATA = buildHexamethyldisiloxane();

function BondCylinder({ from, to, colorA, colorB }: BondEdge) {
  const start = new THREE.Vector3(...from);
  const end = new THREE.Vector3(...to);
  const midA = start.clone().lerp(end, 0.25);
  const midB = start.clone().lerp(end, 0.75);
  const dir = end.clone().sub(start);
  const halfLen = dir.length() * 0.5;
  const quat = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    dir.clone().normalize()
  );

  return (
    <group>
      <mesh position={[midA.x, midA.y, midA.z]} quaternion={quat}>
        <cylinderGeometry args={[0.1, 0.1, halfLen, 14]} />
        <meshPhysicalMaterial color={colorA} roughness={0.22} metalness={0.25} clearcoat={1} />
      </mesh>
      <mesh position={[midB.x, midB.y, midB.z]} quaternion={quat}>
        <cylinderGeometry args={[0.1, 0.1, halfLen, 14]} />
        <meshPhysicalMaterial color={colorB} roughness={0.22} metalness={0.25} clearcoat={1} />
      </mesh>
    </group>
  );
}

const ATOM_STYLE: Record<AtomKind, { radius: number; color: string; metalness: number }> = {
  O: { radius: 0.42, color: '#ff1c2b', metalness: 0.2 },
  Si: { radius: 0.5, color: '#5e9da8', metalness: 0.45 },
  C: { radius: 0.34, color: '#282c34', metalness: 0.3 },
  H: { radius: 0.25, color: '#f6f9ff', metalness: 0.1 },
};

export function HexamethyldisiloxaneModel({
  scale = 1,
  spinBoost = 0,
  position = [0, 0, 0],
}: {
  scale?: number;
  spinBoost?: number;
  position?: [number, number, number];
}) {
  const groupRef = useRef<THREE.Group>(null);
  const velRef = useRef(0);
  const lastBoostRef = useRef(spinBoost);

  useEffect(() => {
    if (spinBoost !== lastBoostRef.current) {
      lastBoostRef.current = spinBoost;
      velRef.current += 0.26;
    }
  }, [spinBoost]);

  useFrame((state, delta) => {
    if (!groupRef.current) {
      return;
    }
    const t = state.clock.getElapsedTime();
    velRef.current = Math.max(0, velRef.current * 0.96);
    groupRef.current.rotation.y += delta * (0.48 + velRef.current * 14);
    groupRef.current.rotation.x = Math.sin(t * 0.55) * 0.32;
    groupRef.current.rotation.z = Math.cos(t * 0.4) * 0.18;
    groupRef.current.position.y = position[1] + Math.sin(t * 1.1) * 0.25;
  });

  return (
    <group ref={groupRef} position={position} scale={scale}>
      {MOLECULE_DATA.atoms.map((atom, index) => {
        const style = ATOM_STYLE[atom.kind];
        return (
          <mesh key={`atom-${index}`} position={atom.pos}>
            <sphereGeometry args={[style.radius, 24, 24]} />
            <meshPhysicalMaterial
              color={style.color}
              roughness={0.14}
              metalness={style.metalness}
              clearcoat={1}
              clearcoatRoughness={0.1}
              iridescence={atom.kind === 'Si' ? 0.9 : 0.35}
            />
          </mesh>
        );
      })}
      {MOLECULE_DATA.bonds.map((bond, index) => (
        <BondCylinder key={`bond-${index}`} {...bond} />
      ))}
    </group>
  );
}

function FloatingPrismArtifact({
  position,
  color,
  speed,
  kind,
}: {
  position: [number, number, number];
  color: string;
  speed: number;
  kind: 'knot' | 'crystal';
}) {
  const meshRef = useRef<THREE.Mesh>(null);
  useFrame((state, delta) => {
    if (!meshRef.current) {
      return;
    }
    const t = state.clock.getElapsedTime();
    meshRef.current.rotation.x += delta * speed;
    meshRef.current.rotation.y += delta * speed * 1.3;
    meshRef.current.position.y = position[1] + Math.sin(t * speed + position[0]) * 0.5;
  });

  return (
    <mesh ref={meshRef} position={position}>
      {kind === 'knot' ? (
        <torusKnotGeometry args={[0.75, 0.24, 88, 16]} />
      ) : (
        <octahedronGeometry args={[0.85, 0]} />
      )}
      <meshPhysicalMaterial
        color={color}
        roughness={0.08}
        metalness={0.6}
        clearcoat={1}
        iridescence={1}
        iridescenceIOR={1.8}
      />
    </mesh>
  );
}

export function ChaosStage() {
  const { chaosLevel, phaseAccent, moleculeBoost } = useChaos();
  const [webglReady] = useState(() => canUseWebGL());

  const fallback = (
    <div
      aria-hidden="true"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 0,
        background:
          'radial-gradient(circle at 20% 25%, #ff00cc, transparent 48%), radial-gradient(circle at 80% 20%, #00f5ff, transparent 50%), radial-gradient(circle at 50% 80%, #b8ff00, transparent 52%), linear-gradient(135deg, #1b0036, #4b006e)',
      }}
    />
  );

  if (!webglReady) {
    return fallback;
  }

  return (
    <div
      aria-hidden="true"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 0,
        pointerEvents: 'none',
      }}
    >
      <WebGLErrorBoundary fallback={fallback}>
        <Canvas dpr={[1, 1.5]} camera={{ position: [0, 0, 9.5], fov: 50 }}>
          <ambientLight intensity={0.95} />
          <pointLight position={[6, 6, 6]} intensity={55} color="#00f5ff" />
          <pointLight position={[-6, -5, 5]} intensity={55} color="#ff1493" />
          <pointLight position={[0, 7, 3]} intensity={40} color="#ffe600" />
          <PsychedelicShaderBackdrop chaosLevel={chaosLevel} phaseAccent={phaseAccent} />
          <HexamethyldisiloxaneModel
            scale={chaosLevel === 'max' ? 0.95 : 0.7}
            spinBoost={moleculeBoost}
            position={[-4.8, 1.9, -1.5]}
          />
          <FloatingPrismArtifact
            position={[5.1, -1.8, -1.2]}
            color="#00f5ff"
            speed={0.85}
            kind="knot"
          />
          <FloatingPrismArtifact
            position={[4.8, 2.5, -2.4]}
            color="#ffe600"
            speed={1.15}
            kind="crystal"
          />
          <FloatingPrismArtifact
            position={[-5.2, -2.6, -2.2]}
            color="#ff1493"
            speed={0.95}
            kind="crystal"
          />
        </Canvas>
      </WebGLErrorBoundary>
    </div>
  );
}

export function MiniMoleculeToy({ height = 148 }: { height?: number }) {
  const { moleculeBoost, boostMolecule } = useChaos();
  const [webglReady] = useState(() => canUseWebGL());

  const fallback = (
    <button
      type="button"
      onClick={boostMolecule}
      style={{
        width: '100%',
        height,
        borderRadius: 14,
        border: '3px solid #00f5ff',
        background: 'radial-gradient(circle, #ff00cc 0%, #1a0038 75%)',
        color: '#ffe600',
        fontFamily: 'Silkscreen, monospace',
        fontWeight: 700,
        fontSize: 11,
        cursor: 'pointer',
      }}
    >
      ⚛️ ((CH₃)₃Si)₂O
      <br />
      CLICK TO SPIN! ({moleculeBoost})
    </button>
  );

  if (!webglReady) {
    return fallback;
  }

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label="Spin 3D Hexamethyldisiloxane molecule"
      onClick={boostMolecule}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          boostMolecule();
        }
      }}
      style={{
        position: 'relative',
        width: '100%',
        height,
        borderRadius: 14,
        overflow: 'hidden',
        border: '3px solid #ffe600',
        boxShadow: '0 0 0 2px #000, 4px 4px 0 #00f5ff',
        background: 'radial-gradient(circle at 50% 45%, #2b0052 0%, #070012 90%)',
      }}
    >
      <WebGLErrorBoundary fallback={fallback}>
        <Canvas dpr={[1, 1.5]} camera={{ position: [0, 0, 5.6], fov: 46 }}>
          <ambientLight intensity={1.1} />
          <pointLight position={[4, 4, 5]} intensity={40} color="#00f5ff" />
          <pointLight position={[-4, -3, 4]} intensity={40} color="#ff1493" />
          <HexamethyldisiloxaneModel scale={0.92} spinBoost={moleculeBoost} />
        </Canvas>
      </WebGLErrorBoundary>
      <div
        style={{
          position: 'absolute',
          bottom: 4,
          left: 6,
          right: 6,
          display: 'flex',
          justifyContent: 'space-between',
          pointerEvents: 'none',
          fontFamily: 'Silkscreen, monospace',
          fontSize: 9,
          color: '#b8ff00',
          textShadow: '1px 1px 0 #000',
        }}
      >
        <span>((CH₃)₃Si)₂O</span>
        <span>BOOST x{moleculeBoost}</span>
      </div>
    </div>
  );
}
