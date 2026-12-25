"use client";

import {
  Component,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  type ReactNode,
} from "react";
import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";

const MODEL_PATHS = {
  sleigh: "/models/sleigh.glb",
  reindeer: "/models/reindeer.glb",
  christmasTree: "/models/christmas-tree.glb",
  pineTree: "/models/pine-tree.glb",
  gifts: "/models/gifts.glb",
  ornament: "/models/ornament.glb",
  lampPost: "/models/lamp-post.glb",
  snowman: "/models/snowman.glb",
} as const;

type BoundaryState = { failed: boolean };

class ModelErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  BoundaryState
> {
  state: BoundaryState = { failed: false };

  static getDerivedStateFromError(): BoundaryState {
    return { failed: true };
  }

  componentDidCatch() {
    // Fallback mesh renders silently if a GLB is unavailable.
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function SafeModel({
  fallback,
  children,
}: {
  fallback: ReactNode;
  children: ReactNode;
}) {
  return (
    <ModelErrorBoundary fallback={fallback}>
      <Suspense fallback={fallback}>{children}</Suspense>
    </ModelErrorBoundary>
  );
}

function setEmissiveIntensity(
  materials: THREE.MeshStandardMaterial[],
  intensity: number,
) {
  for (const mat of materials) mat.emissiveIntensity = intensity;
}

function tuneStandardMaterial(
  mat: THREE.Material,
  overrides: {
    roughness?: number;
    metalness?: number;
    emissive?: THREE.ColorRepresentation;
    emissiveIntensity?: number;
    toneMapped?: boolean;
  },
) {
  const cloned = mat.clone();
  if (cloned instanceof THREE.MeshStandardMaterial) {
    if (overrides.roughness !== undefined)
      cloned.roughness = overrides.roughness;
    if (overrides.metalness !== undefined)
      cloned.metalness = overrides.metalness;
    if (overrides.emissive !== undefined)
      cloned.emissive = new THREE.Color(overrides.emissive);
    if (overrides.emissiveIntensity !== undefined)
      cloned.emissiveIntensity = overrides.emissiveIntensity;
    if (overrides.toneMapped !== undefined)
      cloned.toneMapped = overrides.toneMapped;
  }
  return cloned;
}

function disposeObjectMaterials(root: THREE.Object3D, list: THREE.Material[]) {
  void root;
  for (const m of list) m.dispose();
}

/* ---------- Procedural Fallback Meshes (High-Detail Sculpted) ---------- */

function FallbackPine({ scale = 1 }: { scale?: number }) {
  return (
    <group scale={scale}>
      <mesh position={[0, 0.25, 0]}>
        <cylinderGeometry args={[0.14, 0.2, 0.5, 8]} />
        <meshStandardMaterial color="#4a2e1f" roughness={0.9} />
      </mesh>
      {[
        { y: 0.72, r: 0.85, h: 0.9 },
        { y: 1.32, r: 0.65, h: 0.82 },
        { y: 1.85, r: 0.44, h: 0.72 },
      ].map((tier, idx) => (
        <group key={idx} position={[0, tier.y, 0]}>
          <mesh>
            <coneGeometry args={[tier.r, tier.h, 8]} />
            <meshStandardMaterial color="#154738" roughness={0.78} />
          </mesh>
          <mesh position={[0, tier.h * 0.22, 0]}>
            <coneGeometry args={[tier.r * 0.62, tier.h * 0.42, 8]} />
            <meshStandardMaterial color="#eaf4ff" roughness={0.55} />
          </mesh>
        </group>
      ))}
      <mesh position={[0, 2.34, 0]}>
        <octahedronGeometry args={[0.14, 0]} />
        <meshStandardMaterial
          color="#ffe29a"
          emissive="#ffcf6b"
          emissiveIntensity={2.1}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}

function FallbackGifts({ scale = 1 }: { scale?: number }) {
  return (
    <group scale={scale}>
      <mesh position={[-0.25, 0.28, 0]}>
        <boxGeometry args={[0.56, 0.56, 0.56]} />
        <meshStandardMaterial color="#b42336" roughness={0.42} metalness={0.1} />
      </mesh>
      <mesh position={[-0.25, 0.28, 0]}>
        <boxGeometry args={[0.59, 0.1, 0.59]} />
        <meshStandardMaterial color="#f5c76b" roughness={0.3} metalness={0.7} />
      </mesh>
      <mesh position={[0.32, 0.2, 0.12]} rotation={[0, 0.35, 0]}>
        <boxGeometry args={[0.42, 0.4, 0.42]} />
        <meshStandardMaterial color="#146c52" roughness={0.42} metalness={0.1} />
      </mesh>
      <mesh position={[0.32, 0.2, 0.12]} rotation={[0, 0.35, 0]}>
        <boxGeometry args={[0.45, 0.08, 0.1]} />
        <meshStandardMaterial color="#e8f3ff" roughness={0.3} metalness={0.6} />
      </mesh>
    </group>
  );
}

function FallbackOrnament({
  color = "#e63956",
  scale = 1,
}: {
  color?: string;
  scale?: number;
}) {
  return (
    <group scale={scale}>
      <mesh position={[0, 0.5, 0]}>
        <sphereGeometry args={[0.46, 24, 24]} />
        <meshPhysicalMaterial
          color={color}
          metalness={0.68}
          roughness={0.14}
          clearcoat={1}
          clearcoatRoughness={0.08}
        />
      </mesh>
      <mesh position={[0, 0.98, 0]}>
        <cylinderGeometry args={[0.12, 0.14, 0.18, 12]} />
        <meshStandardMaterial color="#f4c96b" metalness={0.85} roughness={0.22} />
      </mesh>
    </group>
  );
}

function FallbackLampPost({ scale = 1 }: { scale?: number }) {
  return (
    <group scale={scale}>
      <mesh position={[0, 1.5, 0]}>
        <cylinderGeometry args={[0.07, 0.12, 3, 10]} />
        <meshStandardMaterial color="#1f2535" metalness={0.65} roughness={0.38} />
      </mesh>
      <mesh position={[0, 3.18, 0]}>
        <boxGeometry args={[0.34, 0.42, 0.34]} />
        <meshStandardMaterial
          color="#ffe3a3"
          emissive="#ffbd59"
          emissiveIntensity={2.4}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}

function FallbackSnowman({ scale = 1 }: { scale?: number }) {
  return (
    <group scale={scale}>
      <mesh position={[0, 0.42, 0]}>
        <sphereGeometry args={[0.42, 16, 16]} />
        <meshStandardMaterial color="#eef5ff" roughness={0.62} />
      </mesh>
      <mesh position={[0, 0.95, 0]}>
        <sphereGeometry args={[0.3, 16, 16]} />
        <meshStandardMaterial color="#f2f7ff" roughness={0.6} />
      </mesh>
      <mesh position={[0, 1.36, 0]}>
        <sphereGeometry args={[0.2, 16, 16]} />
        <meshStandardMaterial color="#f7fbff" roughness={0.58} />
      </mesh>
    </group>
  );
}

function FallbackSleigh() {
  return (
    <group>
      <mesh position={[0, 0.72, 0]}>
        <boxGeometry args={[1.4, 0.75, 2.4]} />
        <meshStandardMaterial color="#a61c2e" roughness={0.32} metalness={0.22} />
      </mesh>
      {[-0.65, 0.65].map((x) => (
        <mesh key={x} position={[x, 0.16, 0.1]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.06, 0.06, 3.0, 10]} />
          <meshStandardMaterial color="#eab95a" metalness={0.85} roughness={0.24} />
        </mesh>
      ))}
    </group>
  );
}

function FallbackReindeer() {
  return (
    <group>
      <mesh position={[0, 0.95, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <capsuleGeometry args={[0.24, 0.68, 6, 10]} />
        <meshStandardMaterial color="#6e472b" roughness={0.78} />
      </mesh>
      <mesh position={[0, 1.35, 0.5]}>
        <sphereGeometry args={[0.2, 10, 10]} />
        <meshStandardMaterial color="#7d5233" roughness={0.76} />
      </mesh>
    </group>
  );
}

/* ---------- Stylized Seated Santa (rides inside sleigh.glb) ---------- */

function SeatedSanta() {
  return (
    <group position={[0, 0.74, -0.18]}>
      {/* Torso coat */}
      <mesh position={[0, 0.36, 0]}>
        <capsuleGeometry args={[0.28, 0.36, 6, 12]} />
        <meshStandardMaterial color="#b91c2e" roughness={0.62} />
      </mesh>
      {/* White fur coat trim */}
      <mesh position={[0, 0.14, 0]}>
        <cylinderGeometry args={[0.31, 0.32, 0.12, 12]} />
        <meshStandardMaterial color="#f5f7fc" roughness={0.85} />
      </mesh>
      {/* Black belt + gold buckle */}
      <mesh position={[0, 0.32, 0]}>
        <cylinderGeometry args={[0.295, 0.295, 0.09, 12]} />
        <meshStandardMaterial color="#181820" roughness={0.45} />
      </mesh>
      <mesh position={[0, 0.32, 0.29]}>
        <boxGeometry args={[0.14, 0.12, 0.05]} />
        <meshStandardMaterial color="#f5c76b" metalness={0.85} roughness={0.22} />
      </mesh>
      {/* Head */}
      <mesh position={[0, 0.78, 0.02]}>
        <sphereGeometry args={[0.19, 14, 14]} />
        <meshStandardMaterial color="#f2c4a6" roughness={0.68} />
      </mesh>
      {/* Fluffy beard */}
      <mesh position={[0, 0.66, 0.12]} scale={[1.1, 1.0, 0.85]}>
        <sphereGeometry args={[0.17, 12, 12]} />
        <meshStandardMaterial color="#f7f9ff" roughness={0.9} />
      </mesh>
      {/* Santa hat brim */}
      <mesh position={[0, 0.91, 0.01]} rotation={[Math.PI / 2 - 0.12, 0, 0]}>
        <torusGeometry args={[0.185, 0.048, 8, 16]} />
        <meshStandardMaterial color="#f7f9ff" roughness={0.88} />
      </mesh>
      {/* Santa hat cone */}
      <mesh position={[0, 1.07, -0.05]} rotation={[-0.36, 0, 0]}>
        <coneGeometry args={[0.18, 0.42, 12]} />
        <meshStandardMaterial color="#b91c2e" roughness={0.62} />
      </mesh>
      {/* Pom-pom */}
      <mesh position={[0, 1.24, -0.18]}>
        <sphereGeometry args={[0.065, 10, 10]} />
        <meshStandardMaterial color="#f7f9ff" roughness={0.88} />
      </mesh>
    </group>
  );
}

/* ---------- GLB Components ---------- */

function GltfPineTree({
  twinklePhase = 0,
  reducedMotion = false,
  isDark = true,
}: {
  twinklePhase?: number;
  reducedMotion?: boolean;
  isDark?: boolean;
}) {
  const { scene } = useGLTF(MODEL_PATHS.pineTree);
  const { clone, bulbMaterials, ownedMaterials } = useMemo(() => {
    const next = scene.clone(true);
    const bulbs: THREE.MeshStandardMaterial[] = [];
    const owned: THREE.Material[] = [];
    next.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      obj.castShadow = false;
      obj.receiveShadow = false;
      const isBulbs =
        obj.name.toLowerCase().includes("light") ||
        (obj.material instanceof THREE.Material &&
          obj.material.name === "bulb-glow");
      if (isBulbs && obj.material instanceof THREE.Material) {
        const mat = tuneStandardMaterial(obj.material, {
          emissive: twinklePhase % 2 > 1 ? "#ffd278" : "#8be9ff",
          emissiveIntensity: isDark ? 2.6 : 1.4,
          roughness: 0.2,
          toneMapped: false,
        });
        obj.material = mat;
        owned.push(mat);
        if (mat instanceof THREE.MeshStandardMaterial) bulbs.push(mat);
      } else if (obj.material instanceof THREE.Material) {
        const mat = tuneStandardMaterial(obj.material, {
          roughness: 0.72,
          metalness: 0.04,
        });
        obj.material = mat;
        owned.push(mat);
      }
    });
    return { clone: next, bulbMaterials: bulbs, ownedMaterials: owned };
  }, [scene, twinklePhase, isDark]);

  const bulbsRef = useRef<THREE.MeshStandardMaterial[]>([]);
  useEffect(() => {
    bulbsRef.current = bulbMaterials;
    return () => {
      bulbsRef.current = [];
      disposeObjectMaterials(clone, ownedMaterials);
    };
  }, [clone, bulbMaterials, ownedMaterials]);

  useFrame(({ clock }) => {
    const mats = bulbsRef.current;
    if (reducedMotion || mats.length === 0) return;
    const base = isDark ? 2.2 : 1.2;
    const wave =
      base + Math.sin(clock.elapsedTime * 2.1 + twinklePhase * 3.7) * 0.85;
    setEmissiveIntensity(mats, wave);
  });

  return <primitive object={clone} />;
}

export function SnowPineTree({
  position,
  rotation = [0, 0, 0],
  scale = 1,
  twinklePhase = 0,
  reducedMotion = false,
  isDark = true,
}: {
  position: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
  twinklePhase?: number;
  reducedMotion?: boolean;
  isDark?: boolean;
}) {
  return (
    <group position={position} rotation={rotation} scale={scale}>
      <SafeModel fallback={<FallbackPine />}>
        <GltfPineTree
          twinklePhase={twinklePhase}
          reducedMotion={reducedMotion}
          isDark={isDark}
        />
      </SafeModel>
    </group>
  );
}

function GltfChristmasTree({
  twinklePhase = 0,
  reducedMotion = false,
  isDark = true,
}: {
  twinklePhase?: number;
  reducedMotion?: boolean;
  isDark?: boolean;
}) {
  const { scene } = useGLTF(MODEL_PATHS.christmasTree);
  const { clone, starMat, ownedMaterials } = useMemo(() => {
    const next = scene.clone(true);
    const owned: THREE.Material[] = [];
    let star: THREE.MeshStandardMaterial | null = null;
    next.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (obj.material instanceof THREE.Material) {
        const lower = obj.name.toLowerCase();
        if (lower.includes("star")) {
          const mat = tuneStandardMaterial(obj.material, {
            emissive: "#ffd97a",
            emissiveIntensity: isDark ? 3.1 : 1.6,
            metalness: 0.85,
            roughness: 0.16,
            toneMapped: false,
          });
          obj.material = mat;
          owned.push(mat);
          if (mat instanceof THREE.MeshStandardMaterial) star = mat;
        } else if (lower.includes("bauble")) {
          const mat = tuneStandardMaterial(obj.material, {
            metalness: 0.72,
            roughness: 0.18,
          });
          obj.material = mat;
          owned.push(mat);
        } else {
          const mat = tuneStandardMaterial(obj.material, {
            roughness: 0.72,
            metalness: 0.05,
          });
          obj.material = mat;
          owned.push(mat);
        }
      }
    });
    return { clone: next, starMat: star, ownedMaterials: owned };
  }, [scene, isDark]);

  const starRef = useRef<THREE.MeshStandardMaterial | null>(null);
  useEffect(() => {
    starRef.current = starMat;
    return () => {
      starRef.current = null;
      disposeObjectMaterials(clone, ownedMaterials);
    };
  }, [clone, starMat, ownedMaterials]);

  useFrame(({ clock }) => {
    const mat = starRef.current;
    if (reducedMotion || !mat) return;
    mat.emissiveIntensity =
      (isDark ? 2.8 : 1.5) +
      Math.sin(clock.elapsedTime * 2.3 + twinklePhase) * 0.7;
  });

  return (
    <group>
      <primitive object={clone} />
      {/* Warm fairy-light halo spiraling around the hero village tree */}
      {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((i) => {
        const t = i / 11;
        const angle = t * Math.PI * 5 + twinklePhase;
        const radius = 2.05 * (1 - t * 0.78) + 0.18;
        const y = 1.4 + t * 5.8;
        const colors = ["#ffd37a", "#78e8ff", "#ff8ea1", "#8effc8"];
        const color = colors[i % colors.length];
        return (
          <mesh
            key={i}
            position={[Math.cos(angle) * radius, y, Math.sin(angle) * radius]}
          >
            <sphereGeometry args={[0.1, 8, 8]} />
            <meshBasicMaterial color={color} toneMapped={false} />
          </mesh>
        );
      })}
      <pointLight
        position={[0, 8.2, 0.3]}
        color="#ffe09e"
        intensity={isDark ? 3.5 : 1.2}
        distance={10}
        decay={2}
      />
      <pointLight
        position={[0.6, 3.2, 1.8]}
        color="#ffca7a"
        intensity={isDark ? 2.6 : 0.9}
        distance={9}
        decay={2}
      />
    </group>
  );
}

export function HeroChristmasTree({
  position,
  rotation = [0, 0, 0],
  scale = 1,
  twinklePhase = 0,
  reducedMotion = false,
  isDark = true,
}: {
  position: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
  twinklePhase?: number;
  reducedMotion?: boolean;
  isDark?: boolean;
}) {
  return (
    <group position={position} rotation={rotation} scale={scale}>
      <SafeModel fallback={<FallbackPine scale={3} />}>
        <GltfChristmasTree
          twinklePhase={twinklePhase}
          reducedMotion={reducedMotion}
          isDark={isDark}
        />
      </SafeModel>
    </group>
  );
}

function GltfGiftPile() {
  const { scene } = useGLTF(MODEL_PATHS.gifts);
  const { clone, owned } = useMemo(() => {
    const next = scene.clone(true);
    const list: THREE.Material[] = [];
    next.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material instanceof THREE.Material) {
        const mat = tuneStandardMaterial(obj.material, {
          roughness: 0.36,
          metalness: 0.24,
        });
        obj.material = mat;
        list.push(mat);
      }
    });
    return { clone: next, owned: list };
  }, [scene]);

  useEffect(() => () => disposeObjectMaterials(clone, owned), [clone, owned]);
  return <primitive object={clone} />;
}

export function WrappedGiftPile({
  position,
  rotation = [0, 0, 0],
  scale = 1,
}: {
  position: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
}) {
  return (
    <group position={position} rotation={rotation} scale={scale}>
      <SafeModel fallback={<FallbackGifts />}>
        <GltfGiftPile />
      </SafeModel>
    </group>
  );
}

function GltfOrnament() {
  const { scene } = useGLTF(MODEL_PATHS.ornament);
  const { clone, owned } = useMemo(() => {
    const next = scene.clone(true);
    const list: THREE.Material[] = [];
    next.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material instanceof THREE.Material) {
        const mat = tuneStandardMaterial(obj.material, {
          roughness: 0.14,
          metalness: 0.78,
        });
        obj.material = mat;
        list.push(mat);
      }
    });
    return { clone: next, owned: list };
  }, [scene]);

  useEffect(() => () => disposeObjectMaterials(clone, owned), [clone, owned]);
  return <primitive object={clone} />;
}

export function FestiveOrnament({
  position,
  rotation = [0, 0, 0],
  scale = 1,
  color = "#e63956",
}: {
  position: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
  color?: string;
}) {
  return (
    <group position={position} rotation={rotation} scale={scale}>
      <SafeModel fallback={<FallbackOrnament color={color} />}>
        <GltfOrnament />
      </SafeModel>
    </group>
  );
}

function GltfLampPost({ isDark = true }: { isDark?: boolean }) {
  const { scene } = useGLTF(MODEL_PATHS.lampPost);
  const { clone, owned } = useMemo(() => {
    const next = scene.clone(true);
    const list: THREE.Material[] = [];
    next.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material instanceof THREE.Material) {
        const mat = tuneStandardMaterial(obj.material, {
          roughness: 0.48,
          metalness: 0.35,
        });
        obj.material = mat;
        list.push(mat);
      }
    });
    return { clone: next, owned: list };
  }, [scene]);

  useEffect(() => () => disposeObjectMaterials(clone, owned), [clone, owned]);

  return (
    <group>
      <primitive object={clone} />
      <mesh position={[0, 3.25, 0]}>
        <sphereGeometry args={[0.2, 12, 12]} />
        <meshBasicMaterial color="#ffe4a8" toneMapped={false} />
      </mesh>
      <pointLight
        position={[0, 3.25, 0]}
        color="#ffd280"
        intensity={isDark ? 4.2 : 1.5}
        distance={11}
        decay={2}
      />
    </group>
  );
}

export function HolidayLampPost({
  position,
  rotation = [0, 0, 0],
  scale = 1,
  isDark = true,
}: {
  position: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
  isDark?: boolean;
}) {
  return (
    <group position={position} rotation={rotation} scale={scale}>
      <SafeModel fallback={<FallbackLampPost />}>
        <GltfLampPost isDark={isDark} />
      </SafeModel>
    </group>
  );
}

function GltfSnowman() {
  const { scene } = useGLTF(MODEL_PATHS.snowman);
  const { clone, owned } = useMemo(() => {
    const next = scene.clone(true);
    const list: THREE.Material[] = [];
    next.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material instanceof THREE.Material) {
        const mat = tuneStandardMaterial(obj.material, {
          roughness: 0.62,
          metalness: 0.02,
        });
        obj.material = mat;
        list.push(mat);
      }
    });
    return { clone: next, owned: list };
  }, [scene]);

  useEffect(() => () => disposeObjectMaterials(clone, owned), [clone, owned]);
  return <primitive object={clone} />;
}

export function HolidaySnowman({
  position,
  rotation = [0, 0, 0],
  scale = 1,
}: {
  position: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
}) {
  return (
    <group position={position} rotation={rotation} scale={scale}>
      <SafeModel fallback={<FallbackSnowman />}>
        <GltfSnowman />
      </SafeModel>
    </group>
  );
}

/* ---------- Animated Sleigh + Galloping Reindeer Team ---------- */

function GltfReindeer({
  position,
  phaseOffset = 0,
  isLead = false,
  reducedMotion = false,
}: {
  position: [number, number, number];
  phaseOffset?: number;
  isLead?: boolean;
  reducedMotion?: boolean;
}) {
  const { scene, animations } = useGLTF(MODEL_PATHS.reindeer);
  const group = useRef<THREE.Group>(null);
  const { clone, owned, mixer } = useMemo(() => {
    const next = cloneSkinned(scene);
    const list: THREE.Material[] = [];
    next.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material instanceof THREE.Material) {
        const mat = tuneStandardMaterial(obj.material, {
          roughness: 0.72,
          metalness: 0.06,
        });
        obj.material = mat;
        list.push(mat);
      }
    });
    const mx = new THREE.AnimationMixer(next);
    const runClip =
      animations.find((clip) => clip.name.toLowerCase().includes("run")) ??
      animations.find((clip) => clip.name.toLowerCase().includes("walk")) ??
      animations[0];
    if (runClip) {
      const action = mx.clipAction(runClip);
      action.timeScale = 1.35;
      action.time = phaseOffset;
      action.play();
    }
    return { clone: next, owned: list, mixer: mx };
  }, [scene, animations, phaseOffset]);

  useEffect(() => {
    return () => {
      mixer.stopAllAction();
      disposeObjectMaterials(clone, owned);
    };
  }, [clone, owned, mixer]);

  useFrame(({ clock }, delta) => {
    if (!reducedMotion) {
      mixer.update(Math.min(delta, 0.05));
    } else {
      mixer.setTime(phaseOffset);
    }
    if (group.current) {
      const bob = reducedMotion
        ? 0
        : Math.sin(clock.elapsedTime * 5.2 + phaseOffset * 3.1) * 0.14;
      group.current.position.set(position[0], position[1] + bob, position[2]);
    }
  });

  return (
    <group ref={group} position={position} scale={0.78}>
      <primitive object={clone} />
      {/* Glowing Rudolph nose on the lead reindeer */}
      {isLead && (
        <group position={[0, 1.38, 0.9]}>
          <mesh>
            <sphereGeometry args={[0.095, 10, 10]} />
            <meshBasicMaterial color="#ff4259" toneMapped={false} />
          </mesh>
          <pointLight
            color="#ff495e"
            intensity={2.4}
            distance={4.5}
            decay={2}
          />
        </group>
      )}
    </group>
  );
}

function GltfSleighBody({ isDark = true }: { isDark?: boolean }) {
  const { scene } = useGLTF(MODEL_PATHS.sleigh);
  const { clone, owned } = useMemo(() => {
    const next = scene.clone(true);
    const list: THREE.Material[] = [];
    next.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (obj.material instanceof THREE.Material) {
        const isLantern = obj.name.toLowerCase().includes("lantern");
        const mat = tuneStandardMaterial(
          obj.material,
          isLantern
            ? {
                emissive: "#ffda82",
                emissiveIntensity: isDark ? 3.8 : 1.9,
                roughness: 0.2,
                toneMapped: false,
              }
            : {
                roughness: 0.34,
                metalness: 0.28,
              },
        );
        obj.material = mat;
        list.push(mat);
      }
    });
    return { clone: next, owned: list };
  }, [scene, isDark]);

  useEffect(() => () => disposeObjectMaterials(clone, owned), [clone, owned]);

  return (
    <group>
      <primitive object={clone} />
      <SeatedSanta />
      {/* Warm golden sleigh lantern light */}
      <pointLight
        position={[0, 1.65, 1.55]}
        color="#ffd27d"
        intensity={isDark ? 6.5 : 2.5}
        distance={13}
        decay={2}
      />
      <pointLight
        position={[0, 1.25, -1.6]}
        color="#79e8ff"
        intensity={isDark ? 3.0 : 1.0}
        distance={9}
        decay={2}
      />
    </group>
  );
}

function GoldenReins() {
  const leftRein = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.42, 1.25, 0.95),
      new THREE.Vector3(-0.52, 1.05, 2.5),
      new THREE.Vector3(-0.58, 1.15, 4.1),
      new THREE.Vector3(-0.52, 1.28, 6.2),
    ]);
    return new THREE.TubeGeometry(curve, 24, 0.024, 6, false);
  }, []);
  const rightRein = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.42, 1.25, 0.95),
      new THREE.Vector3(0.52, 1.05, 2.5),
      new THREE.Vector3(0.58, 1.15, 4.1),
      new THREE.Vector3(0.52, 1.28, 6.2),
    ]);
    return new THREE.TubeGeometry(curve, 24, 0.024, 6, false);
  }, []);

  useEffect(() => {
    return () => {
      leftRein.dispose();
      rightRein.dispose();
    };
  }, [leftRein, rightRein]);

  return (
    <group>
      <mesh geometry={leftRein}>
        <meshStandardMaterial
          color="#f5c96c"
          emissive="#f5c96c"
          emissiveIntensity={0.6}
          metalness={0.8}
          roughness={0.28}
        />
      </mesh>
      <mesh geometry={rightRein}>
        <meshStandardMaterial
          color="#f5c96c"
          emissive="#f5c96c"
          emissiveIntensity={0.6}
          metalness={0.8}
          roughness={0.28}
        />
      </mesh>
    </group>
  );
}

export function SleighAndReindeerTeam({
  reducedMotion = false,
  isDark = true,
}: {
  reducedMotion?: boolean;
  isDark?: boolean;
}) {
  const team: {
    position: [number, number, number];
    phaseOffset: number;
    isLead?: boolean;
  }[] = [
    { position: [-0.56, 0.1, 3.6], phaseOffset: 0.0 },
    { position: [0.56, 0.1, 3.6], phaseOffset: 0.45 },
    { position: [-0.54, 0.24, 5.7], phaseOffset: 0.22 },
    { position: [0.54, 0.24, 5.7], phaseOffset: 0.68, isLead: true },
  ];

  return (
    <group>
      <SafeModel fallback={<FallbackSleigh />}>
        <GltfSleighBody isDark={isDark} />
      </SafeModel>
      <GoldenReins />
      {team.map((r, i) => (
        <SafeModel
          key={i}
          fallback={
            <group position={r.position} scale={0.78}>
              <FallbackReindeer />
            </group>
          }
        >
          <GltfReindeer
            position={r.position}
            phaseOffset={r.phaseOffset}
            isLead={r.isLead}
            reducedMotion={reducedMotion}
          />
        </SafeModel>
      ))}
    </group>
  );
}
