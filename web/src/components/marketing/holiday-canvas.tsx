"use client";

import { Environment, Lightformer } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useScroll, useSpring, useVelocity } from "motion/react";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import {
  FestiveOrnament,
  HeroChristmasTree,
  HolidayLampPost,
  HolidaySnowman,
  SleighAndReindeerTeam,
  SnowPineTree,
  WrappedGiftPile,
} from "./holiday-models";

/* ---------- Shaders ---------- */

const auroraVertexShader = `
uniform float uTime;
uniform float uProgress;
uniform float uPhase;
varying vec2 vUv;
varying float vWave;

void main() {
  vUv = uv;
  vec3 pos = position;
  float wave = sin(pos.x * 0.14 + uTime * 0.18 + uPhase) * 1.4
             + sin(pos.x * 0.27 - uTime * 0.12 + uProgress * 4.5 + uPhase * 1.7) * 0.65;
  pos.z += wave;
  pos.y += sin(pos.x * 0.09 + uTime * 0.14 + uPhase) * 0.7;
  vWave = wave;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
}
`;

const auroraFragmentShader = `
uniform float uTime;
uniform float uProgress;
uniform float uPhase;
uniform float uDark;
varying vec2 vUv;
varying float vWave;

void main() {
  vec3 emerald = vec3(0.10, 0.96, 0.64);
  vec3 cyan = vec3(0.24, 0.80, 1.0);
  vec3 violet = vec3(0.56, 0.36, 1.0);
  vec3 gold = vec3(1.0, 0.80, 0.42);

  float band = smoothstep(0.0, 0.28, vUv.y) * (1.0 - smoothstep(0.42, 1.0, vUv.y));
  float streaks = 0.55 + 0.45 * sin(vUv.x * 38.0 + vWave * 2.4 + uTime * 0.35 + uPhase);
  float curtain = band * streaks;
  float fadeX = smoothstep(0.0, 0.16, vUv.x) * (1.0 - smoothstep(0.84, 1.0, vUv.x));

  vec3 col = mix(emerald, cyan, smoothstep(0.1, 0.7, vUv.x + sin(uTime * 0.15) * 0.15));
  col = mix(col, violet, smoothstep(0.45, 0.92, vUv.y + uPhase * 0.18));
  col = mix(col, gold, smoothstep(0.75, 1.0, uProgress) * 0.35);

  float alpha = curtain * fadeX * mix(0.14, 0.34, uDark);
  gl_FragColor = vec4(col, alpha);
}
`;

const snowVertexShader = `
attribute float aSize;
attribute float aSpeed;
attribute float aPhase;
uniform float uTime;
uniform float uProgress;
uniform float uVelocity;
uniform float uDark;
uniform vec2 uPointer;
uniform vec2 uCamera;
uniform vec2 uViewport;
uniform float uBokeh;
varying vec3 vColor;
varying float vAlpha;
varying float vWarp;

void main() {
  vec3 p = position;
  float driftX = sin(uTime * 0.45 * aSpeed + aPhase) * (0.42 + uBokeh * 0.35);
  float fall = uTime * (0.55 + abs(uVelocity) * 0.32) * aSpeed;
  p.x += driftX;
  p.y = mod(p.y - fall + 16.0, 32.0) - 16.0;

  // Interactive cursor repulsion + gentle swirl
  vec2 cursor = uCamera + uPointer * uViewport * 0.52;
  vec2 delta = p.xy - cursor;
  float dist2 = dot(delta, delta);
  float influence = exp(-dist2 * 0.11);
  vec2 dir = normalize(delta + vec2(0.0001));
  vec2 swirl = vec2(-dir.y, dir.x) * influence * 0.58;
  p.xy += dir * influence * (0.85 + uBokeh * 0.55) + swirl;

  vec4 viewPos = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * viewPos;

  float depthScale = 18.0 / max(-viewPos.z, 2.0);
  vWarp = min(abs(uVelocity), 2.2);
  gl_PointSize = aSize * (1.0 + vWarp * 0.35) * depthScale;

  vec3 ice = mix(vec3(0.55, 0.72, 0.95), vec3(0.84, 0.94, 1.0), uDark);
  vec3 gold = mix(vec3(0.95, 0.76, 0.42), vec3(1.0, 0.88, 0.62), uDark);
  vec3 mint = mix(vec3(0.45, 0.80, 0.85), vec3(0.68, 1.0, 0.88), uDark);
  float mixTone = fract(aPhase * 0.37);
  vColor = mix(ice, mint, smoothstep(0.15, 0.65, uProgress) * step(0.65, mixTone));
  vColor = mix(vColor, gold, step(0.86, mixTone));

  vAlpha = mix(0.68, 0.34, uBokeh) * (0.72 + 0.28 * sin(uTime * 1.4 + aPhase * 3.0));
}
`;

const snowFragmentShader = `
uniform float uBokeh;
varying vec3 vColor;
varying float vAlpha;
varying float vWarp;

void main() {
  vec2 uv = gl_PointCoord - 0.5;
  uv.y /= 1.0 + vWarp * 0.38;
  float r = length(uv);
  float core = 1.0 - smoothstep(mix(0.16, 0.08, uBokeh), 0.5, r);
  // Soft bokeh ring for foreground out-of-focus flakes
  float ring = smoothstep(0.22, 0.39, r) * (1.0 - smoothstep(0.39, 0.5, r)) * uBokeh * 0.42;
  float alpha = (core + ring) * vAlpha;
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(vColor, alpha);
}
`;

const starVertexShader = `
attribute float aSize;
attribute float aPhase;
uniform float uTime;
varying float vTwinkle;

void main() {
  vec4 viewPos = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * viewPos;
  vTwinkle = 0.5 + 0.5 * sin(uTime * 1.8 + aPhase * 6.2831);
  gl_PointSize = aSize * (0.75 + 0.5 * vTwinkle);
}
`;

const starFragmentShader = `
uniform float uOpacity;
varying float vTwinkle;

void main() {
  vec2 uv = gl_PointCoord - 0.5;
  float d = length(uv);
  float glow = exp(-d * d * 24.0);
  float alpha = glow * (0.45 + 0.55 * vTwinkle) * uOpacity;
  if (alpha < 0.01) discard;
  vec3 col = mix(vec3(0.78, 0.89, 1.0), vec3(1.0, 0.94, 0.78), vTwinkle);
  gl_FragColor = vec4(col, alpha);
}
`;

const dustVertexShader = `
attribute float aLife;
attribute float aColorMix;
varying float vLife;
varying float vColorMix;

void main() {
  vec4 viewPos = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * viewPos;
  vLife = aLife;
  vColorMix = aColorMix;
  gl_PointSize = mix(18.0, 2.0, 1.0 - aLife) * (14.0 / max(-viewPos.z, 2.0));
}
`;

const dustFragmentShader = `
varying float vLife;
varying float vColorMix;

void main() {
  vec2 uv = gl_PointCoord - 0.5;
  float d = length(uv);
  float glow = 1.0 - smoothstep(0.05, 0.5, d);
  glow = pow(glow, 1.8);
  vec3 gold = vec3(1.0, 0.84, 0.36);
  vec3 cyan = vec3(0.45, 0.94, 1.0);
  vec3 col = mix(gold, cyan, vColorMix);
  gl_FragColor = vec4(col, glow * vLife * 0.9);
}
`;

const moonGlowVertexShader = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const moonGlowFragmentShader = `
uniform float uDark;
varying vec2 vUv;
void main() {
  float d = length(vUv - 0.5) * 2.0;
  float halo = exp(-d * d * 4.2) * mix(0.28, 0.55, uDark);
  float corona = exp(-d * d * 14.0) * mix(0.22, 0.42, uDark);
  vec3 col = mix(vec3(0.55, 0.78, 1.0), vec3(0.95, 0.96, 1.0), corona);
  float alpha = clamp(halo + corona, 0.0, 1.0);
  if (alpha < 0.008) discard;
  gl_FragColor = vec4(col, alpha);
}
`;

/* ---------- Deterministic Pseudo-Random ---------- */

function noise(index: number, channel: number, salt: number) {
  const value = Math.sin((index + 1) * 127.1 + channel * 311.7 + salt * 17.3);
  return value * 43758.5453 - Math.floor(value * 43758.5453);
}

/* ---------- Scroll Curves ---------- */

// Camera glides gently downward through the winter village as user scrolls
const cameraSpline = new THREE.CatmullRomCurve3([
  new THREE.Vector3(0, 3.0, 16.0),
  new THREE.Vector3(0.55, 1.3, 15.2),
  new THREE.Vector3(-0.6, -0.7, 14.8),
  new THREE.Vector3(0.5, -2.6, 15.1),
  new THREE.Vector3(0, -4.4, 15.6),
]);

// Sleigh starts clearly in the UPPER-RIGHT sky (zero overlap with hero headline/subtext)
const sleighSpline = new THREE.CatmullRomCurve3([
  new THREE.Vector3(6.8, 6.2, -2.6),
  new THREE.Vector3(2.2, 4.9, -7.8),
  new THREE.Vector3(-7.4, 2.5, -3.4),
  new THREE.Vector3(-2.0, 0.3, -8.2),
  new THREE.Vector3(7.2, -1.2, -3.2),
  new THREE.Vector3(-5.8, -3.0, -4.6),
  new THREE.Vector3(3.4, -1.8, -11.0),
]);

/* ---------- Sub-Components ---------- */

function AuroraCurtains({
  progress,
  reducedMotion,
  isDark,
}: {
  progress: ReturnType<typeof useSpring>;
  reducedMotion: boolean;
  isDark: boolean;
}) {
  const matA = useRef<THREE.ShaderMaterial>(null);
  const matB = useRef<THREE.ShaderMaterial>(null);

  const uniformsA = useMemo(
    () => ({
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uPhase: { value: 0.2 },
      uDark: { value: isDark ? 1 : 0 },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const uniformsB = useMemo(
    () => ({
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uPhase: { value: 2.3 },
      uDark: { value: isDark ? 1 : 0 },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  useFrame(({ clock }) => {
    const t = reducedMotion ? 0 : clock.elapsedTime;
    const p = progress.get();
    const d = isDark ? 1 : 0;
    if (matA.current) {
      matA.current.uniforms.uTime.value = t;
      matA.current.uniforms.uProgress.value = p;
      matA.current.uniforms.uDark.value = d;
    }
    if (matB.current) {
      matB.current.uniforms.uTime.value = t;
      matB.current.uniforms.uProgress.value = p;
      matB.current.uniforms.uDark.value = d;
    }
  });

  return (
    <group position={[0, 4.4, -22]}>
      <mesh position={[0, 1.8, 0]} rotation={[0.14, 0, -0.05]}>
        <planeGeometry args={[62, 13, 84, 14]} />
        <shaderMaterial
          ref={matA}
          uniforms={uniformsA}
          vertexShader={auroraVertexShader}
          fragmentShader={auroraFragmentShader}
          transparent
          depthWrite={false}
          side={THREE.DoubleSide}
          blending={isDark ? THREE.AdditiveBlending : THREE.NormalBlending}
        />
      </mesh>
      <mesh position={[-3, 0.2, -3.5]} rotation={[0.18, 0.08, 0.06]}>
        <planeGeometry args={[56, 11, 72, 12]} />
        <shaderMaterial
          ref={matB}
          uniforms={uniformsB}
          vertexShader={auroraVertexShader}
          fragmentShader={auroraFragmentShader}
          transparent
          depthWrite={false}
          side={THREE.DoubleSide}
          blending={isDark ? THREE.AdditiveBlending : THREE.NormalBlending}
        />
      </mesh>
    </group>
  );
}

function NightSkyMoonAndStars({
  reducedMotion,
  isDark,
}: {
  reducedMotion: boolean;
  isDark: boolean;
}) {
  const starMat = useRef<THREE.ShaderMaterial>(null);
  const moonGlowMat = useRef<THREE.ShaderMaterial>(null);
  const starGeo = useMemo(() => {
    const count = 420;
    const pos = new Float32Array(count * 3);
    const size = new Float32Array(count);
    const phase = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (noise(i, 0, 9) - 0.5) * 68;
      pos[i * 3 + 1] = -8 + noise(i, 1, 9) * 28;
      pos[i * 3 + 2] = -24 - noise(i, 2, 9) * 18;
      size[i] = 2.0 + noise(i, 3, 9) * 3.8;
      phase[i] = noise(i, 4, 9);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
    geo.setAttribute("aPhase", new THREE.BufferAttribute(phase, 1));
    return geo;
  }, []);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uOpacity: { value: isDark ? 0.92 : 0.14 },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const moonUniforms = useMemo(
    () => ({ uDark: { value: isDark ? 1 : 0 } }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  useEffect(() => () => starGeo.dispose(), [starGeo]);

  useFrame(({ clock }) => {
    if (starMat.current) {
      starMat.current.uniforms.uTime.value = reducedMotion ? 0 : clock.elapsedTime;
      starMat.current.uniforms.uOpacity.value = isDark ? 0.92 : 0.14;
    }
    if (moonGlowMat.current) {
      moonGlowMat.current.uniforms.uDark.value = isDark ? 1 : 0;
    }
  });

  return (
    <group>
      <points geometry={starGeo} frustumCulled={false}>
        <shaderMaterial
          ref={starMat}
          uniforms={uniforms}
          vertexShader={starVertexShader}
          fragmentShader={starFragmentShader}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
      {/* Glowing arctic moon with smooth radial atmospheric halo (no hard ring) */}
      <group position={[15.5, 9.4, -30]}>
        <mesh>
          <sphereGeometry args={[2.0, 32, 32]} />
          <meshBasicMaterial
            color={isDark ? "#f2f7ff" : "#fffaf0"}
            toneMapped={false}
          />
        </mesh>
        <mesh position={[0, 0, -0.2]}>
          <planeGeometry args={[14.5, 14.5]} />
          <shaderMaterial
            ref={moonGlowMat}
            uniforms={moonUniforms}
            vertexShader={moonGlowVertexShader}
            fragmentShader={moonGlowFragmentShader}
            transparent
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      </group>
    </group>
  );
}

function SnowLayer({
  count,
  sizeScale,
  bokeh,
  zBase,
  zRange,
  progress,
  velocity,
  pointer,
  reducedMotion,
  isDark,
}: {
  count: number;
  sizeScale: number;
  bokeh: number;
  zBase: number;
  zRange: number;
  progress: ReturnType<typeof useSpring>;
  velocity: ReturnType<typeof useSpring>;
  pointer: React.RefObject<THREE.Vector2>;
  reducedMotion: boolean;
  isDark: boolean;
}) {
  const mat = useRef<THREE.ShaderMaterial>(null);
  const { viewport } = useThree();

  const geometry = useMemo(() => {
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const speeds = new Float32Array(count);
    const phases = new Float32Array(count);
    const spanX = Math.max(viewport.width * 2.1, 28);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (noise(i, 0, count + zBase) - 0.5) * spanX;
      positions[i * 3 + 1] = (noise(i, 1, count + zBase) - 0.5) * 32;
      positions[i * 3 + 2] = zBase + noise(i, 2, count + zBase) * zRange;
      sizes[i] = (1.6 + noise(i, 3, count + zBase) * 3.0) * sizeScale;
      speeds[i] = 0.55 + noise(i, 4, count + zBase) * 0.95;
      phases[i] = noise(i, 5, count + zBase) * Math.PI * 2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute("aSpeed", new THREE.BufferAttribute(speeds, 1));
    geo.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));
    return geo;
  }, [count, sizeScale, viewport.width, zBase, zRange]);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uVelocity: { value: 0 },
      uDark: { value: isDark ? 1 : 0 },
      uPointer: { value: new THREE.Vector2() },
      uCamera: { value: new THREE.Vector2() },
      uViewport: { value: new THREE.Vector2() },
      uBokeh: { value: bokeh },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bokeh],
  );

  useEffect(() => () => geometry.dispose(), [geometry]);

  useFrame(({ camera, clock }) => {
    if (!mat.current) return;
    const u = mat.current.uniforms;
    u.uTime.value = reducedMotion ? 0 : clock.elapsedTime;
    u.uProgress.value = progress.get();
    u.uVelocity.value = reducedMotion ? 0 : velocity.get();
    u.uDark.value = isDark ? 1 : 0;
    if (reducedMotion) u.uPointer.value.set(0, 0);
    else u.uPointer.value.copy(pointer.current);
    u.uCamera.value.set(camera.position.x, camera.position.y);
    u.uViewport.value.set(viewport.width, viewport.height);
  });

  return (
    <points geometry={geometry} frustumCulled={false}>
      <shaderMaterial
        ref={mat}
        uniforms={uniforms}
        vertexShader={snowVertexShader}
        fragmentShader={snowFragmentShader}
        transparent
        depthWrite={false}
        blending={isDark ? THREE.AdditiveBlending : THREE.NormalBlending}
      />
    </points>
  );
}

function SnowDuneTerrain({ isDark }: { isDark: boolean }) {
  const { farGeo, midGeo, nearGeo } = useMemo(() => {
    const makeDune = (
      width: number,
      depth: number,
      segsX: number,
      segsZ: number,
      amp: number,
      phase: number,
    ) => {
      const geo = new THREE.PlaneGeometry(width, depth, segsX, segsZ);
      geo.rotateX(-Math.PI / 2);
      const pos = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const z = pos.getZ(i);
        // Sculpt gentle rolling dunes that rise higher on the flanks for clean reading center
        const flankRise = Math.min(Math.pow(Math.abs(x) / 14, 1.8) * 1.4, 2.8);
        const wave =
          Math.sin(x * 0.22 + phase) * amp +
          Math.cos(z * 0.34 - phase * 0.6) * amp * 0.48 +
          Math.sin((x + z) * 0.14 + phase) * amp * 0.35;
        pos.setY(i, wave + flankRise);
      }
      geo.computeVertexNormals();
      return geo;
    };
    return {
      farGeo: makeDune(78, 18, 64, 16, 1.4, 0.4),
      midGeo: makeDune(64, 16, 56, 14, 0.95, 1.9),
      nearGeo: makeDune(56, 14, 48, 12, 0.72, 3.2),
    };
  }, []);

  useEffect(() => {
    return () => {
      farGeo.dispose();
      midGeo.dispose();
      nearGeo.dispose();
    };
  }, [farGeo, midGeo, nearGeo]);

  return (
    <group>
      {/* Distant snow ridge framing lower hero / mid-scroll horizon */}
      <mesh geometry={farGeo} position={[0, -6.2, -14]}>
        <meshStandardMaterial
          color={isDark ? "#1a3054" : "#d2e3f5"}
          roughness={0.82}
          metalness={0.04}
        />
      </mesh>
      {/* Midground snow valley ridge */}
      <mesh geometry={midGeo} position={[0, -8.3, -5.5]}>
        <meshStandardMaterial
          color={isDark ? "#284570" : "#e3effb"}
          roughness={0.72}
          metalness={0.04}
        />
      </mesh>
      {/* Foreground snow bank anchoring footer village */}
      <mesh geometry={nearGeo} position={[0, -10.2, 2.2]}>
        <meshStandardMaterial
          color={isDark ? "#3f6391" : "#f2f7fe"}
          roughness={0.62}
          metalness={0.05}
        />
      </mesh>
    </group>
  );
}

function WinterVillageEdges({
  reducedMotion,
  isDark,
}: {
  reducedMotion: boolean;
  isDark: boolean;
}) {
  const { viewport } = useThree();
  const isNarrow = viewport.width < 11;
  const xEdge = isNarrow ? Math.max(viewport.width * 0.64, 4.9) : 12.8;
  const s = isNarrow ? 0.68 : 0.96;

  return (
    <group>
      {/* Hero lower-right village cluster (completely clear of left-aligned hero headline) */}
      <group position={[xEdge * 0.78, -4.1, -2.4]} scale={s}>
        <HeroChristmasTree
          position={[0.8, 0, 0]}
          scale={0.76}
          twinklePhase={0.3}
          reducedMotion={reducedMotion}
          isDark={isDark}
        />
        <WrappedGiftPile position={[-1.25, 0.12, 1.35]} scale={0.95} rotation={[0, -0.4, 0]} />
        <FestiveOrnament
          position={[-0.15, 0.08, 2.1]}
          scale={0.52}
          color="#ff4968"
        />
        <HolidayLampPost
          position={[-2.35, -0.25, 0.5]}
          scale={0.92}
          isDark={isDark}
        />
      </group>

      {/* Left flank winter pine grove (framed cleanly on outer lower-left edge) */}
      <group position={[-xEdge * 0.96, -5.2, -3.4]} scale={s}>
        <SnowPineTree
          position={[-0.4, -0.25, 0]}
          scale={1.82}
          twinklePhase={0.6}
          reducedMotion={reducedMotion}
          isDark={isDark}
        />
        <SnowPineTree
          position={[-2.2, -0.35, -1.6]}
          scale={1.55}
          twinklePhase={1.5}
          reducedMotion={reducedMotion}
          isDark={isDark}
        />
        <HolidaySnowman position={[1.25, -0.15, 1.2]} scale={0.86} rotation={[0, 0.55, 0]} />
        <WrappedGiftPile position={[0.25, -0.1, 1.75]} scale={0.76} rotation={[0, 0.3, 0]} />
      </group>

      {/* Mid-page parallax forest flanks (wide corridor keeps central copy open) */}
      <SnowPineTree
        position={[-xEdge * 1.12, -6.9, -6.2]}
        scale={2.15 * s}
        twinklePhase={1.2}
        reducedMotion={reducedMotion}
        isDark={isDark}
      />
      <SnowPineTree
        position={[xEdge * 1.12, -7.1, -5.8]}
        scale={2.2 * s}
        twinklePhase={2.7}
        reducedMotion={reducedMotion}
        isDark={isDark}
      />
      <HolidayLampPost
        position={[xEdge * 0.96, -7.1, -1.5]}
        scale={0.98 * s}
        isDark={isDark}
      />
      <HolidayLampPost
        position={[-xEdge * 0.96, -7.25, -1.2]}
        scale={0.94 * s}
        isDark={isDark}
      />

      {/* Lower-page / footer Christmas village framing */}
      <group position={[-xEdge * 0.82, -8.85, -1.2]} scale={s}>
        <HeroChristmasTree
          position={[-0.3, -0.25, -0.6]}
          scale={0.68}
          twinklePhase={1.9}
          reducedMotion={reducedMotion}
          isDark={isDark}
        />
        <WrappedGiftPile position={[1.55, 0.0, 1.1]} scale={0.9} rotation={[0, 0.45, 0]} />
        <FestiveOrnament position={[0.65, -0.02, 1.7]} scale={0.48} color="#4cd4ff" />
      </group>

      <group position={[xEdge * 0.84, -8.75, -0.6]} scale={s}>
        <SnowPineTree
          position={[0.5, -0.2, -0.4]}
          scale={1.95}
          twinklePhase={0.9}
          reducedMotion={reducedMotion}
          isDark={isDark}
        />
        <SnowPineTree
          position={[-1.3, -0.25, -1.6]}
          scale={1.55}
          twinklePhase={3.1}
          reducedMotion={reducedMotion}
          isDark={isDark}
        />
        <HolidaySnowman
          position={[-0.85, -0.1, 1.4]}
          scale={0.92}
          rotation={[0, -0.65, 0]}
        />
        <WrappedGiftPile
          position={[0.75, -0.05, 1.5]}
          scale={0.85}
          rotation={[0, -0.35, 0]}
        />
        <FestiveOrnament
          position={[-0.1, -0.08, 2.0]}
          scale={0.44}
          color="#ffd166"
        />
      </group>

      {/* Distant evergreen silhouettes firmly anchored into the far snow ridge */}
      {[-19.5, -15.5, -11.8, 11.8, 15.5, 19.5].map((x, idx) => (
        <SnowPineTree
          key={x}
          position={[x, -6.15 - (idx % 2) * 0.35, -12.6 - (idx % 3) * 1.1]}
          scale={1.65 + (idx % 3) * 0.32}
          twinklePhase={idx * 0.9}
          reducedMotion={reducedMotion}
          isDark={isDark}
        />
      ))}
    </group>
  );
}

/* ---------- Sleigh Flight + Magic Stardust Trail ---------- */

const DUST_COUNT = 160;

function FlyingSleigh({
  progress,
  pointer,
  reducedMotion,
  isDark,
}: {
  progress: ReturnType<typeof useSpring>;
  pointer: React.RefObject<THREE.Vector2>;
  reducedMotion: boolean;
  isDark: boolean;
}) {
  const sleighRef = useRef<THREE.Group>(null);
  const dustMat = useRef<THREE.ShaderMaterial>(null);
  const headIdx = useRef(0);
  const emitAccum = useRef(0);
  const scratch = useRef({
    pos: new THREE.Vector3(),
    next: new THREE.Vector3(),
    prev: new THREE.Vector3(),
    tanA: new THREE.Vector3(),
    tanB: new THREE.Vector3(),
    emit: new THREE.Vector3(),
  });
  const smoothBank = useRef(0);

  const { dustGeo, positions, lives, colorMix } = useMemo(() => {
    const pos = new Float32Array(DUST_COUNT * 3);
    const life = new Float32Array(DUST_COUNT);
    const mix = new Float32Array(DUST_COUNT);
    for (let i = 0; i < DUST_COUNT; i++) {
      pos[i * 3 + 1] = -999;
      life[i] = 0;
      mix[i] = i % 2 === 0 ? 0.1 : 0.9;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aLife", new THREE.BufferAttribute(life, 1));
    geo.setAttribute("aColorMix", new THREE.BufferAttribute(mix, 1));
    return { dustGeo: geo, positions: pos, lives: life, colorMix: mix };
  }, []);

  const dustStateRef = useRef<{
    geo: THREE.BufferGeometry;
    positions: Float32Array;
    lives: Float32Array;
    colorMix: Float32Array;
  } | null>(null);
  const dustUniforms = useMemo(() => ({}), []);
  useEffect(() => {
    dustStateRef.current = { geo: dustGeo, positions, lives, colorMix };
    return () => {
      dustStateRef.current = null;
      dustGeo.dispose();
    };
  }, [dustGeo, positions, lives, colorMix]);

  const { viewport } = useThree();

  useFrame(({ clock }, delta) => {
    if (!sleighRef.current) return;
    const t = Math.min(Math.max(progress.get(), 0), 1);
    const dt = Math.min(delta, 0.05);
    const xClamp = viewport.width < 11 ? 0.56 : 1.0;
    const { pos: tmpPos, next: tmpNext, prev: tmpPrev, tanA: tmpTanA, tanB: tmpTanB, emit: tmpEmit } =
      scratch.current;

    sleighSpline.getPointAt(t, tmpPos);
    const lookT = Math.min(t + 0.015, 1);
    const backT = Math.max(t - 0.015, 0);
    sleighSpline.getPointAt(lookT, tmpNext);
    sleighSpline.getPointAt(backT, tmpPrev);

    tmpPos.x *= xClamp;
    tmpNext.x *= xClamp;
    tmpPrev.x *= xClamp;

    // Gentle living hover & subtle pointer parallax; lift higher on narrow phones so hero stays clear
    const mobileLift = viewport.width < 10 ? 1.55 : 0;
    const hover = reducedMotion ? 0 : Math.sin(clock.elapsedTime * 1.35) * 0.22;
    const px = reducedMotion ? 0 : pointer.current.x * 0.35;
    const py = reducedMotion ? 0 : pointer.current.y * 0.22;
    tmpPos.x += px;
    tmpPos.y += hover + py + mobileLift;

    // Compute banking roll from path curvature
    tmpTanA.subVectors(tmpPos, tmpPrev).normalize();
    tmpTanB.subVectors(tmpNext, tmpPos).normalize();
    const targetBank = THREE.MathUtils.clamp(
      (tmpTanA.x * tmpTanB.z - tmpTanA.z * tmpTanB.x) * 4.5,
      -0.38,
      0.38,
    );
    smoothBank.current = THREE.MathUtils.lerp(
      smoothBank.current,
      reducedMotion ? targetBank * 0.5 : targetBank,
      0.1,
    );

    sleighRef.current.position.copy(tmpPos);
    if (t < 0.985) {
      sleighRef.current.lookAt(
        tmpNext.x + px,
        tmpNext.y + hover + py + mobileLift,
        tmpNext.z,
      );
    } else {
      sleighRef.current.lookAt(
        tmpPos.x + (tmpPos.x - tmpPrev.x),
        tmpPos.y + (tmpPos.y - tmpPrev.y),
        tmpPos.z + (tmpPos.z - tmpPrev.z),
      );
    }
    sleighRef.current.rotateZ(smoothBank.current);

    const scale = viewport.width < 11 ? 0.42 : 0.58;
    sleighRef.current.scale.setScalar(scale);

    // Emit shimmering golden & cyan magic dust behind sleigh runners
    const dustState = dustStateRef.current;
    if (!reducedMotion && dustState) {
      emitAccum.current += dt;
      if (emitAccum.current >= 0.018) {
        emitAccum.current = 0;
        for (const side of [-0.45, 0.45]) {
          const i = headIdx.current % DUST_COUNT;
          headIdx.current++;
          tmpEmit.set(side, 0.16, -1.65);
          sleighRef.current.localToWorld(tmpEmit);
          dustState.positions[i * 3] = tmpEmit.x + (Math.random() - 0.5) * 0.22;
          dustState.positions[i * 3 + 1] = tmpEmit.y + (Math.random() - 0.5) * 0.2;
          dustState.positions[i * 3 + 2] = tmpEmit.z + (Math.random() - 0.5) * 0.2;
          dustState.lives[i] = 1.0;
          dustState.colorMix[i] = Math.random() > 0.42 ? 0.08 : 0.92;
        }
      }
      for (let i = 0; i < DUST_COUNT; i++) {
        if (dustState.lives[i] > 0) {
          dustState.lives[i] = Math.max(0, dustState.lives[i] - dt * 0.48);
          dustState.positions[i * 3 + 1] -= dt * 0.18;
        }
      }
      (dustState.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (dustState.geo.attributes.aLife as THREE.BufferAttribute).needsUpdate = true;
      (dustState.geo.attributes.aColorMix as THREE.BufferAttribute).needsUpdate = true;
    }
    void dustMat;
  });

  return (
    <>
      <group ref={sleighRef} position={[6.8, 6.2, -2.6]} scale={0.58}>
        <SleighAndReindeerTeam reducedMotion={reducedMotion} isDark={isDark} />
      </group>
      <points geometry={dustGeo} frustumCulled={false}>
        <shaderMaterial
          ref={dustMat}
          uniforms={dustUniforms}
          vertexShader={dustVertexShader}
          fragmentShader={dustFragmentShader}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
    </>
  );
}

/* ---------- Root 3D World ---------- */

function WinterWorld({
  reducedMotion,
  isDark,
  progress,
  velocity,
  pointer,
}: {
  reducedMotion: boolean;
  isDark: boolean;
  progress: ReturnType<typeof useSpring>;
  velocity: ReturnType<typeof useSpring>;
  pointer: React.RefObject<THREE.Vector2>;
}) {
  const invalidate = useThree((state) => state.invalidate);
  const camTarget = useRef(new THREE.Vector3());

  useEffect(() => {
    const stopProgress = progress.on("change", invalidate);
    const stopVelocity = velocity.on("change", invalidate);
    const onPointerMove = () => invalidate();
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    return () => {
      stopProgress();
      stopVelocity();
      window.removeEventListener("pointermove", onPointerMove);
    };
  }, [invalidate, progress, velocity]);

  useFrame(({ camera }) => {
    const value = Math.min(Math.max(progress.get(), 0), 1);
    cameraSpline.getPointAt(value, camTarget.current);
    const px = reducedMotion ? 0 : pointer.current.x * 0.45;
    const py = reducedMotion ? 0 : pointer.current.y * 0.28;
    camera.position.set(
      camTarget.current.x + px,
      camTarget.current.y + py,
      camTarget.current.z,
    );
    camera.lookAt(camTarget.current.x * 0.65, camTarget.current.y - 1.05, 0);
  });

  return (
    <>
      {/* Volumetric winter fog */}
      <fog attach="fog" args={[isDark ? "#050b1c" : "#dcebfa", 22, 74]} />

      {/* Zero-network studio lighting environment (crisp reflections on ornaments, sleigh rails & ribbons) */}
      <Environment resolution={256} frames={1}>
        <Lightformer
          form="ring"
          intensity={isDark ? 1.8 : 2.6}
          color={isDark ? "#7bc6ff" : "#e6f2ff"}
          position={[0, 12, 0]}
          rotation={[Math.PI / 2, 0, 0]}
          scale={22}
        />
        <Lightformer
          form="rect"
          intensity={isDark ? 2.4 : 1.9}
          color="#ffe3a8"
          position={[10, 4, 8]}
          rotation={[0, -Math.PI / 3, 0]}
          scale={[10, 6, 1]}
        />
        <Lightformer
          form="rect"
          intensity={isDark ? 1.9 : 1.4}
          color="#5eead4"
          position={[-12, 5, -6]}
          rotation={[0, Math.PI / 3, 0]}
          scale={[14, 8, 1]}
        />
        <Lightformer
          form="rect"
          intensity={0.9}
          color={isDark ? "#1e3a5f" : "#cfe4fa"}
          position={[0, -8, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          scale={[30, 30, 1]}
        />
      </Environment>

      {/* 3-point + holiday moonlight rig */}
      <hemisphereLight
        args={[
          isDark ? "#7cb4ff" : "#eef6ff",
          isDark ? "#122142" : "#b8d0eb",
          isDark ? 0.62 : 1.05,
        ]}
      />
      <directionalLight
        position={[-10, 16, 10]}
        color={isDark ? "#b9dcff" : "#ffffff"}
        intensity={isDark ? 1.9 : 1.5}
      />
      <directionalLight
        position={[12, 6, -8]}
        color={isDark ? "#ffd396" : "#ffecd1"}
        intensity={isDark ? 0.85 : 0.7}
      />

      {/* Overhead aurora borealis, moon & twinkling stars */}
      <NightSkyMoonAndStars reducedMotion={reducedMotion} isDark={isDark} />
      <AuroraCurtains
        progress={progress}
        reducedMotion={reducedMotion}
        isDark={isDark}
      />

      {/* Scroll-driven flying Santa sleigh & animated reindeer team */}
      <FlyingSleigh
        progress={progress}
        pointer={pointer}
        reducedMotion={reducedMotion}
        isDark={isDark}
      />

      {/* Parallax winter snow dunes & edge forest village */}
      <SnowDuneTerrain isDark={isDark} />
      <WinterVillageEdges reducedMotion={reducedMotion} isDark={isDark} />

      {/* Multi-depth interactive cursor-reactive bokeh snowfall */}
      <SnowLayer
        count={480}
        sizeScale={0.72}
        bokeh={0.0}
        zBase={-12}
        zRange={8}
        progress={progress}
        velocity={velocity}
        pointer={pointer}
        reducedMotion={reducedMotion}
        isDark={isDark}
      />
      <SnowLayer
        count={360}
        sizeScale={1.08}
        bokeh={0.35}
        zBase={-3}
        zRange={8}
        progress={progress}
        velocity={velocity}
        pointer={pointer}
        reducedMotion={reducedMotion}
        isDark={isDark}
      />
      <SnowLayer
        count={85}
        sizeScale={2.6}
        bokeh={1.0}
        zBase={5}
        zRange={7}
        progress={progress}
        velocity={velocity}
        pointer={pointer}
        reducedMotion={reducedMotion}
        isDark={isDark}
      />
    </>
  );
}

export default function HolidayCanvas({
  reducedMotion,
  isDark = true,
}: {
  reducedMotion: boolean;
  isDark?: boolean;
}) {
  const { scrollYProgress } = useScroll();
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 68,
    damping: 22,
    mass: 0.72,
  });
  const scrollVelocity = useVelocity(scrollYProgress);
  const smoothVelocity = useSpring(scrollVelocity, {
    stiffness: 88,
    damping: 24,
    mass: 0.5,
  });
  const progress = reducedMotion ? scrollYProgress : smoothProgress;
  const velocity = reducedMotion ? scrollVelocity : smoothVelocity;
  const pointer = useRef(new THREE.Vector2());

  useEffect(() => {
    const movePointer = (event: PointerEvent) => {
      pointer.current.set(
        (event.clientX / window.innerWidth) * 2 - 1,
        1 - (event.clientY / window.innerHeight) * 2,
      );
    };
    window.addEventListener("pointermove", movePointer, { passive: true });
    return () => window.removeEventListener("pointermove", movePointer);
  }, []);

  return (
    <Canvas
      dpr={[1, 2]}
      frameloop={reducedMotion ? "demand" : "always"}
      camera={{ position: [0, 3.0, 16.0], fov: 42, near: 0.1, far: 120 }}
      gl={{
        alpha: true,
        antialias: true,
        powerPreference: "high-performance",
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1.12,
      }}
    >
      <WinterWorld
        reducedMotion={reducedMotion}
        isDark={isDark}
        progress={progress}
        velocity={velocity}
        pointer={pointer}
      />
    </Canvas>
  );
}
