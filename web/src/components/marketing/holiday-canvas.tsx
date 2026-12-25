"use client";

import { Float } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useScroll, useSpring, useVelocity } from "motion/react";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";

const ribbonVertexShader = `
uniform float uTime;
uniform float uProgress;
uniform float uPhase;
varying float vWave;
varying vec2 vUv;

void main() {
  vUv = uv;
  vec3 point = position;
  float wave = sin(point.x * 0.36 + uTime * 0.16 + uProgress * 8.0 + uPhase);
  wave += sin(point.x * 0.17 - uTime * 0.11 + uProgress * 5.0) * 0.55;
  point.y += wave * (0.24 + uProgress * 0.13);
  point.z += wave * 0.72 + sin(point.x * 0.11 + uTime * 0.12) * 0.32;
  vWave = wave;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(point, 1.0);
}
`;

const ribbonFragmentShader = `
uniform float uProgress;
uniform float uPhase;
varying float vWave;
varying vec2 vUv;

void main() {
  vec3 ice = vec3(0.35, 0.84, 1.0);
  vec3 aurora = vec3(0.14, 1.0, 0.58);
  vec3 ember = vec3(1.0, 0.38, 0.31);
  vec3 gold = vec3(1.0, 0.76, 0.35);
  float green = smoothstep(0.12, 0.53, uProgress);
  float warm = smoothstep(0.69, 0.94, uProgress);
  vec3 color = mix(ice, aurora, green);
  color = mix(color, mix(ember, gold, uPhase), warm);
  float edge = 1.0 - abs(vUv.y - 0.5) * 1.8;
  float shimmer = 0.78 + 0.22 * sin(vWave * 3.0 + uProgress * 12.0);
  gl_FragColor = vec4(color, max(edge, 0.0) * shimmer * 0.18);
}
`;

const snowVertexShader = `
attribute float aSize;
uniform float uTime;
uniform float uProgress;
uniform float uVelocity;
uniform vec2 uPointer;
uniform vec2 uCamera;
uniform vec2 uViewport;
varying vec3 vColor;
varying float vWarp;

void main() {
  vec3 point = position;
  point.y = mod(point.y - uTime * 0.24 + 12.0, 24.0) - 12.0;
  vec2 cursor = uCamera + uPointer * uViewport * 0.5;
  vec2 delta = point.xy - cursor;
  float influence = exp(-dot(delta, delta) * 0.32);
  vec2 swirl = vec2(-delta.y, delta.x) * influence * 0.035;
  point.xy += normalize(delta + vec2(0.0001)) * influence * 0.2 + swirl;

  vec4 viewPosition = modelViewMatrix * vec4(point, 1.0);
  gl_Position = projectionMatrix * viewPosition;
  vWarp = min(abs(uVelocity), 2.0);
  gl_PointSize = aSize * (1.0 + vWarp * 0.48) * (14.0 / max(-viewPosition.z, 1.0));

  vec3 ice = vec3(0.62, 0.9, 1.0);
  vec3 green = vec3(0.52, 1.0, 0.79);
  vec3 warm = vec3(1.0, 0.78, 0.58);
  vColor = mix(ice, green, smoothstep(0.12, 0.56, uProgress));
  vColor = mix(vColor, warm, smoothstep(0.74, 0.96, uProgress));
}
`;

const snowFragmentShader = `
varying vec3 vColor;
varying float vWarp;

void main() {
  vec2 point = gl_PointCoord - 0.5;
  point.y /= 1.0 + vWarp * 0.55;
  float distanceFromCenter = length(point);
  float alpha = 1.0 - smoothstep(0.24, 0.5, distanceFromCenter);
  gl_FragColor = vec4(vColor, alpha * 0.76);
}
`;

const ornaments = [
  { waypoint: 0.04, side: -1, color: "#8deaff", shape: 0 },
  { waypoint: 0.27, side: 1, color: "#74ffd1", shape: 1 },
  { waypoint: 0.49, side: -1, color: "#a6ffe0", shape: 2 },
  { waypoint: 0.73, side: 1, color: "#ffbd72", shape: 3 },
  { waypoint: 0.94, side: -1, color: "#ff7182", shape: 0 },
];

const cameraSpline = new THREE.CatmullRomCurve3([
  new THREE.Vector3(0, 3, 0),
  new THREE.Vector3(0.35, 1.7, 0.12),
  new THREE.Vector3(-0.3, 0.1, -0.16),
  new THREE.Vector3(0.34, -1.7, 0.12),
  new THREE.Vector3(0, -3, 0),
]);

function cameraPath(progress: number) {
  const point = cameraSpline.getPoint(progress);
  return {
    x: point.x,
    y: point.y,
    z: point.z,
  };
}

function particleNoise(index: number, channel: number, salt: number) {
  const value = Math.sin((index + 1) * 127.1 + channel * 311.7 + salt * 17.3);
  return value * 43758.5453 - Math.floor(value * 43758.5453);
}

function Ribbon({
  progress,
  phase,
  offset,
  width,
  reducedMotion,
}: {
  progress: ReturnType<typeof useSpring>;
  phase: number;
  offset: number;
  width: number;
  reducedMotion: boolean;
}) {
  const material = useRef<THREE.ShaderMaterial>(null);
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uPhase: { value: phase },
    }),
    [phase],
  );

  useFrame(({ clock }) => {
    if (!material.current) return;
    material.current.uniforms.uTime.value = reducedMotion ? 0 : clock.elapsedTime;
    material.current.uniforms.uProgress.value = progress.get();
  });

  return (
    <mesh position={[0, offset, -2.8]} scale={[1, phase === 0 ? 1 : 0.74, 1]}>
      <planeGeometry args={[width, 4.2, 190, 28]} />
      <shaderMaterial
        ref={material}
        uniforms={uniforms}
        vertexShader={ribbonVertexShader}
        fragmentShader={ribbonFragmentShader}
        transparent
        depthWrite={false}
        wireframe
        blending={THREE.AdditiveBlending}
      />
    </mesh>
  );
}

function SnowField({
  count,
  sizeScale,
  progress,
  velocity,
  pointer,
  reducedMotion,
}: {
  count: number;
  sizeScale: number;
  progress: ReturnType<typeof useSpring>;
  velocity: ReturnType<typeof useSpring>;
  pointer: React.RefObject<THREE.Vector2>;
  reducedMotion: boolean;
}) {
  const material = useRef<THREE.ShaderMaterial>(null);
  const { viewport } = useThree();
  const geometry = useMemo(() => {
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    for (let index = 0; index < count; index++) {
      positions[index * 3] =
        (particleNoise(index, 0, count) - 0.5) * viewport.width * 2.2;
      positions[index * 3 + 1] = (particleNoise(index, 1, count) - 0.5) * 24;
      positions[index * 3 + 2] = -1 + particleNoise(index, 2, count) * 7;
      sizes[index] = (1.4 + particleNoise(index, 3, count) * 2.4) * sizeScale;
    }
    const next = new THREE.BufferGeometry();
    next.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    next.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
    return next;
  }, [count, sizeScale, viewport.width]);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uVelocity: { value: 0 },
      uPointer: { value: new THREE.Vector2() },
      uCamera: { value: new THREE.Vector2() },
      uViewport: { value: new THREE.Vector2() },
    }),
    [],
  );

  useEffect(() => () => geometry.dispose(), [geometry]);

  useFrame(({ camera, clock }) => {
    if (!material.current) return;
    const shader = material.current.uniforms;
    shader.uTime.value = reducedMotion ? 0 : clock.elapsedTime;
    shader.uProgress.value = progress.get();
    shader.uVelocity.value = reducedMotion ? 0 : velocity.get();
    if (reducedMotion) shader.uPointer.value.set(0, 0);
    else shader.uPointer.value.copy(pointer.current);
    shader.uCamera.value.set(camera.position.x, camera.position.y);
    shader.uViewport.value.set(viewport.width, viewport.height);
  });

  return (
    <points geometry={geometry} frustumCulled={false}>
      <shaderMaterial
        ref={material}
        uniforms={uniforms}
        vertexShader={snowVertexShader}
        fragmentShader={snowFragmentShader}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}

function Ornament({
  waypoint,
  side,
  color,
  shape,
  progress,
  reducedMotion,
}: (typeof ornaments)[number] & {
  progress: ReturnType<typeof useSpring>;
  reducedMotion: boolean;
}) {
  const group = useRef<THREE.Group>(null);
  const { viewport } = useThree();

  useFrame(({ clock }) => {
    if (!group.current) return;
    const value = progress.get();
    const proximity = Math.max(0, 1 - Math.abs(value - waypoint) * 4.5);
    const time = reducedMotion ? 0 : clock.elapsedTime;
    group.current.position.x = side * viewport.width * 0.405;
    group.current.position.y = cameraPath(waypoint).y;
    group.current.rotation.set(
      reducedMotion ? 0 : time * 0.12 + proximity * 0.12,
      reducedMotion ? 0 : time * 0.2 + proximity * 0.18,
      reducedMotion ? 0 : Math.sin(time * 0.22 + waypoint * 6) * 0.08,
    );
    const pulse = reducedMotion ? 0 : Math.sin(time * 1.8 + waypoint * 9) * 0.045;
    group.current.scale.setScalar(
      (viewport.width < 12 ? 0.68 : 1) *
        (0.82 + (reducedMotion ? 0 : proximity * 0.13 + pulse)),
    );
  });

  return (
    <group ref={group}>
      <Float
        speed={reducedMotion ? 0 : 0.8}
        rotationIntensity={reducedMotion ? 0 : 0.12}
        floatIntensity={reducedMotion ? 0 : 0.16}
        floatingRange={[-0.1, 0.1]}
      >
        <mesh>
          {shape === 1 ? (
            <octahedronGeometry args={[0.5, 0]} />
          ) : shape === 2 ? (
            <dodecahedronGeometry args={[0.46, 0]} />
          ) : shape === 3 ? (
            <tetrahedronGeometry args={[0.58, 0]} />
          ) : (
            <icosahedronGeometry args={[0.49, 0]} />
          )}
          <meshPhysicalMaterial
            color={color}
            emissive={color}
            emissiveIntensity={0.12}
            transmission={0.72}
            thickness={0.8}
            roughness={0.12}
            ior={1.45}
            iridescence={0.68}
            iridescenceIOR={1.45}
            iridescenceThicknessRange={[100, 600]}
            clearcoat={1}
            clearcoatRoughness={0.08}
          />
        </mesh>
        <mesh rotation={[Math.PI / 2.5, 0.3, 0]}>
          <torusGeometry args={[0.72, 0.012, 5, 48]} />
          <meshBasicMaterial color={color} transparent opacity={0.46} />
        </mesh>
        <pointLight color={color} intensity={0.5} distance={2.4} />
      </Float>
    </group>
  );
}

function WinterWorld({
  reducedMotion,
  progress,
  velocity,
  pointer,
}: {
  reducedMotion: boolean;
  progress: ReturnType<typeof useSpring>;
  velocity: ReturnType<typeof useSpring>;
  pointer: React.RefObject<THREE.Vector2>;
}) {
  const invalidate = useThree((state) => state.invalidate);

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
    const value = progress.get();
    const path = cameraPath(value);
    camera.position.set(
      path.x,
      path.y,
      14 + path.z + Math.sin(value * Math.PI) * 0.18,
    );
    camera.lookAt(path.x * 0.78, path.y - 0.16, 0);
    camera.rotation.z = reducedMotion ? 0 : Math.sin(value * Math.PI * 2) * 0.018;
  });

  return (
    <>
      <ambientLight intensity={0.85} />
      <pointLight position={[-5, 5, 7]} color="#b5edff" intensity={2.2} />
      <pointLight position={[5, -3, 4]} color="#b9ffd9" intensity={1.25} />
      <Ribbon
        progress={progress}
        phase={0}
        offset={0.65}
        width={30}
        reducedMotion={reducedMotion}
      />
      <Ribbon
        progress={progress}
        phase={1}
        offset={-1.05}
        width={30}
        reducedMotion={reducedMotion}
      />
      <SnowField
        count={900}
        sizeScale={1}
        progress={progress}
        velocity={velocity}
        pointer={pointer}
        reducedMotion={reducedMotion}
      />
      <SnowField
        count={440}
        sizeScale={0.62}
        progress={progress}
        velocity={velocity}
        pointer={pointer}
        reducedMotion={reducedMotion}
      />
      {ornaments.map((ornament) => (
        <Ornament
          key={ornament.waypoint}
          {...ornament}
          progress={progress}
          reducedMotion={reducedMotion}
        />
      ))}
    </>
  );
}

export default function HolidayCanvas({
  reducedMotion,
}: {
  reducedMotion: boolean;
}) {
  const { scrollYProgress } = useScroll();
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 75,
    damping: 24,
    mass: 0.7,
  });
  const scrollVelocity = useVelocity(scrollYProgress);
  const smoothVelocity = useSpring(scrollVelocity, {
    stiffness: 90,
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
      camera={{ position: [0, 3, 14], fov: 45, near: 0.1, far: 50 }}
      gl={{ alpha: true, antialias: true, powerPreference: "low-power" }}
    >
      <WinterWorld
        reducedMotion={reducedMotion}
        progress={progress}
        velocity={velocity}
        pointer={pointer}
      />
    </Canvas>
  );
}
