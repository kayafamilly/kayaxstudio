import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Environment, Float, Lightformer, RoundedBox } from "@react-three/drei";
import * as THREE from "three";
import { prismPointer } from "./pointer";


const prisme = ["#b4f5a8", "#19e6b0", "#12c6ee", "#4c5cff", "#8e2df5"].map((value) => new THREE.Color(value));

function prismeAt(t: number, target = new THREE.Color()) {
  const scaled = THREE.MathUtils.clamp(t, 0, 1) * (prisme.length - 1);
  const index = Math.min(prisme.length - 2, Math.floor(scaled));
  return target.copy(prisme[index]).lerp(prisme[index + 1], scaled - index);
}

/** Paints vertex colours along the logo's diagonal so the whole K reads as one gradient. */
function paint(geometry: THREE.BufferGeometry, matrix: THREE.Matrix4) {
  const position = geometry.getAttribute("position");
  const colors = new Float32Array(position.count * 3);
  const point = new THREE.Vector3();
  const color = new THREE.Color();
  for (let index = 0; index < position.count; index++) {
    point.fromBufferAttribute(position, index).applyMatrix4(matrix);
    prismeAt((-point.y * .62 + point.x * .38 + 1.55) / 3.1, color);
    colors.set([color.r, color.g, color.b], index * 3);
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
}

function Bar({ width, height, position, rotation = 0 }: { width: number; height: number; position: [number, number, number]; rotation?: number }) {
  const mesh = useRef<THREE.Mesh>(null);
  useEffect(() => {
    const current = mesh.current;
    if (!current) return;
    current.updateMatrix();
    paint(current.geometry, current.matrix);
  }, []);
  return <RoundedBox ref={mesh} args={[width, height, .78]} radius={width / 2 - .02} smoothness={6} position={position} rotation={[0, 0, rotation]}>
    <meshPhysicalMaterial vertexColors roughness={.16} metalness={.05} clearcoat={1} clearcoatRoughness={.08}
      iridescence={.55} iridescenceIOR={1.4} transmission={.18} thickness={1.2} emissive="#1b1f6b" emissiveIntensity={.12} />
  </RoundedBox>;
}

function Logo() {
  const group = useRef<THREE.Group>(null);
  useFrame((state, delta) => {
    const current = group.current;
    if (!current) return;
    const time = state.clock.elapsedTime;
    current.rotation.y = THREE.MathUtils.damp(current.rotation.y, prismPointer.x * .45 + Math.sin(time * .35) * .16, 3, delta);
    current.rotation.x = THREE.MathUtils.damp(current.rotation.x, -prismPointer.y * .25, 3, delta);
  });
  return <group ref={group} scale={.92}>
    <Bar width={1.08} height={4} position={[-1.05, 0, 0]} />
    <Bar width={1.02} height={2.55} position={[.18, .95, 0]} rotation={-.78} />
    <Bar width={1.08} height={2.9} position={[.35, -.92, 0]} rotation={.72} />
  </group>;
}

/** Pixels escaping the K's arm and orbiting it, tinted with the featured app's colours. */
function Pixels({ count, accent }: { count: number; accent: [string, string] }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const seeds = useMemo(() => Array.from({ length: count }, (_, index) => ({
    radius: 2.4 + Math.random() * 1.6, angle: Math.random() * Math.PI * 2, height: (Math.random() - .5) * 3.4,
    speed: .12 + Math.random() * .22, size: .1 + Math.random() * .16, spin: Math.random() * 2, escape: index < 9,
  })), [count]);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  useEffect(() => {
    const current = mesh.current;
    if (!current) return;
    const a = new THREE.Color(accent[0]);
    const b = new THREE.Color(accent[1]);
    const color = new THREE.Color();
    seeds.forEach((seed, index) => {
      if (index % 3 === 0) color.copy(a).lerp(b, Math.random());
      else prismeAt(Math.random(), color);
      current.setColorAt(index, color);
    });
    if (current.instanceColor) current.instanceColor.needsUpdate = true;
  }, [accent[0], accent[1], seeds]);
  useFrame((state) => {
    const current = mesh.current;
    if (!current) return;
    const time = state.clock.elapsedTime;
    seeds.forEach((seed, index) => {
      if (seed.escape) {
        // A short trail leaving the upper arm, looping outward like the logo's pixels.
        const t = (time * seed.speed * .6 + index / 9) % 1;
        dummy.position.set(1.15 + t * 2.2 + (index % 3) * .12, 1.7 + t * 1.3 - (index % 2) * .2, Math.sin(index) * .3);
        dummy.scale.setScalar(seed.size * (1.6 - t));
      } else {
        const angle = seed.angle + time * seed.speed;
        dummy.position.set(Math.cos(angle) * seed.radius, seed.height + Math.sin(time * .6 + seed.spin) * .18, Math.sin(angle) * seed.radius * .55 - .4);
        dummy.scale.setScalar(seed.size);
      }
      dummy.rotation.set(time * .4 + seed.spin, time * .3 + seed.spin, 0);
      dummy.updateMatrix();
      current.setMatrixAt(index, dummy.matrix);
    });
    current.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh ref={mesh} args={[undefined, undefined, count]}>
    <boxGeometry args={[1, 1, 1]} />
    <meshStandardMaterial roughness={.3} metalness={.2} emissive="#ffffff" emissiveIntensity={.08} toneMapped />
  </instancedMesh>;
}

function Clear() {
  const gl = useThree((state) => state.gl);
  useEffect(() => { gl.setClearColor(0x000000, 0); }, [gl]);
  return null;
}

export default function PrismScene({ accent, running, pixels = 46 }: { accent: [string, string]; running: boolean; pixels?: number }) {
  // Renders continuously only while the hero is on screen: scrolled away, it costs nothing.
  const [visible, setVisible] = useState(true);
  const observer = useRef<IntersectionObserver | null>(null);
  useEffect(() => () => observer.current?.disconnect(), []);
  const live = running && visible;
  return <Canvas className="kx-prism-canvas" dpr={[1, 1.5]} frameloop={live ? "always" : "demand"}
    onCreated={({ gl }) => {
      observer.current = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
      observer.current.observe(gl.domElement);
    }}
    camera={{ position: [0, 0, 8.4], fov: 38 }} gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
    aria-hidden="true">
    <Clear />
    <ambientLight intensity={.5} />
    <directionalLight position={[3, 4, 5]} intensity={1.6} />
    <pointLight position={[-4, -2, 3]} intensity={18} color={accent[1]} />
    <pointLight position={[4, 3, 2]} intensity={14} color={accent[0]} />
    <Environment resolution={128} frames={1}>
      <Lightformer intensity={2.2} position={[0, 4, 3]} scale={[8, 1.4, 1]} color="#ffffff" />
      <Lightformer intensity={1.4} position={[-5, 0, 2]} scale={[2, 6, 1]} color="#12c6ee" />
      <Lightformer intensity={1.4} position={[5, -1, 2]} scale={[2, 6, 1]} color="#8e2df5" />
    </Environment>
    <Float speed={live ? 1.4 : 0} rotationIntensity={.25} floatIntensity={.6}>
      <Logo />
    </Float>
    <Pixels count={pixels} accent={accent} />
  </Canvas>;
}
