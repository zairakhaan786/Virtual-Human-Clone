import { Suspense, useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import type { CloneProfile } from "../../api/client";

/**
 * Stylized humanoid avatar built from primitives whose proportions scale
 * from clone body measurements. Violet/cyan emissive glass + wireframe look,
 * slow auto-rotate with drag-to-orbit.
 */

export interface AvatarGarmentOverlay {
  category?: string;
  color?: string;
  fitScore?: number;
  zoneStatus?: Record<string, string>;
}

interface Props {
  profile: Partial<CloneProfile>;
  garment?: AvatarGarmentOverlay;
}

const GARMENT_HEX: Record<string, string> = {
  violet: "#8b5cf6",
  olive: "#556b2f",
  navy: "#1e3a8a",
  black: "#1e293b",
  emerald: "#059669",
  burgundy: "#881337",
  beige: "#d6c3a5",
  cobalt: "#2563eb",
};

function zoneRingColor(status?: string): string {
  if (status === "ideal") return "#10b981";
  if (status === "snug" || status === "relaxed") return "#f59e0b";
  if (status === "tight" || status === "loose") return "#ef4444";
  return "#22d3ee";
}

const WORLD_HEIGHT = 3; // total figure height in world units

function Figure({ p, garment }: { p: Partial<CloneProfile>; garment?: AvatarGarmentOverlay }) {
  const group = useRef<THREE.Group>(null);

  const m = useMemo(() => {
    const h = p.height_cm ?? 175;
    const unit = WORLD_HEIGHT / h;
    const shoulder = (p.shoulder_width_cm ?? h * 0.23) * unit;
    const chestR = ((p.chest_cm ?? h * 0.52) / (2 * Math.PI)) * unit * 1.9;
    const waistR = ((p.waist_cm ?? h * 0.44) / (2 * Math.PI)) * unit * 1.9;
    const hipR = ((p.hip_cm ?? h * 0.53) / (2 * Math.PI)) * unit * 1.9;
    const legLen = (p.leg_length_cm ?? h * 0.47) * unit;
    const armLen = (p.arm_length_cm ?? h * 0.34) * unit;
    const headR = h * 0.065 * unit;

    return {
      headY: WORLD_HEIGHT - headR * 1.15,
      headR,
      neckY: WORLD_HEIGHT - headR * 2.2,
      shoulderY: WORLD_HEIGHT - headR * 2.6 - chestR * 0.4,
      chestY: WORLD_HEIGHT - headR * 2.6 - chestR,
      waistY: legLen + (WORLD_HEIGHT - headR * 2.6 - legLen) * 0.45,
      hipY: legLen,
      chestR,
      waistR,
      hipR,
      shoulderX: Math.max(shoulder / 2, chestR * 0.95),
      legLen,
      armLen,
    };
  }, [p]);

  useFrame((_, delta) => {
    if (group.current) group.current.rotation.y += delta * 0.25;
  });

  const glass = (
    <meshStandardMaterial
      color="#8b5cf6"
      emissive="#4c1d95"
      emissiveIntensity={0.55}
      transparent
      opacity={0.32}
      roughness={0.25}
      metalness={0.4}
    />
  );

  const capsule = (r: number, len: number) => (
    <capsuleGeometry args={[r, Math.max(len, 0.01), 6, 16]} />
  );

  // Torso segments: chest -> waist -> hips as blended ellipsoids
  const torsoSpan = m.chestY - m.hipY;

  return (
    <group ref={group}>
      {/* Head */}
      <mesh position={[0, m.headY, 0]}>
        <sphereGeometry args={[m.headR, 24, 24]} />
        {glass}
      </mesh>
      <mesh position={[0, m.headY, 0]} scale={1.04}>
        <sphereGeometry args={[m.headR, 12, 12]} />
        <meshBasicMaterial color="#22d3ee" wireframe transparent opacity={0.28} />
      </mesh>

      {/* Neck */}
      <mesh position={[0, m.neckY, 0]}>
        {capsule(m.headR * 0.35, m.neckY - m.shoulderY)}
        {glass}
      </mesh>

      {/* Chest */}
      <mesh position={[0, m.chestY, 0]} scale={[Math.max(m.shoulderX / m.chestR, 1), 1.15, 0.72]}>
        <sphereGeometry args={[m.chestR, 20, 20]} />
        {glass}
      </mesh>
      {/* Waist */}
      <mesh position={[0, m.waistY, 0]}>
        <sphereGeometry args={[m.waistR, 18, 18]} />
        {glass}
      </mesh>
      {/* Hips */}
      <mesh position={[0, m.hipY + m.hipR * 0.35, 0]} scale={[1.15, 0.85, 0.8]}>
        <sphereGeometry args={[m.hipR, 18, 18]} />
        {glass}
      </mesh>
      {/* Wireframe shell over torso */}
      <mesh position={[0, m.chestY - torsoSpan * 0.18, 0]} scale={[Math.max(m.shoulderX / m.chestR, 1) * 1.03, 1, 1.03]}>
        <sphereGeometry args={[m.chestR * 1.02, 10, 10]} />
        <meshBasicMaterial color="#22d3ee" wireframe transparent opacity={0.16} />
      </mesh>

      {/* Optional Virtual Try-On garment overlay & fit-zone rings */}
      {garment && (
        <group>
          {garment.category !== "bottoms" && (
            <mesh
              position={[0, (m.chestY + m.waistY) / 2, 0]}
              scale={[Math.max(m.shoulderX / m.chestR, 1) * 1.08, 1.35, 0.78]}
            >
              <sphereGeometry args={[m.chestR * 1.06, 20, 20]} />
              <meshStandardMaterial
                color={GARMENT_HEX[garment.color ?? "violet"] ?? "#8b5cf6"}
                transparent
                opacity={0.48}
                roughness={0.4}
              />
            </mesh>
          )}
          {(garment.category === "bottoms" || garment.category === "dresses" || garment.category === "festive") && (
            <mesh position={[0, m.hipY + m.hipR * 0.2, 0]} scale={[1.22, 1.1, 0.88]}>
              <sphereGeometry args={[m.hipR * 1.06, 20, 20]} />
              <meshStandardMaterial
                color={GARMENT_HEX[garment.color ?? "navy"] ?? "#1e3a8a"}
                transparent
                opacity={0.46}
                roughness={0.45}
              />
            </mesh>
          )}
          {garment.zoneStatus?.chest && (
            <mesh position={[0, m.chestY, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[m.chestR * 1.12, 0.014, 8, 36]} />
              <meshBasicMaterial color={zoneRingColor(garment.zoneStatus.chest)} />
            </mesh>
          )}
          {garment.zoneStatus?.waist && (
            <mesh position={[0, m.waistY, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[m.waistR * 1.14, 0.014, 8, 36]} />
              <meshBasicMaterial color={zoneRingColor(garment.zoneStatus.waist)} />
            </mesh>
          )}
          {garment.zoneStatus?.hip && (
            <mesh position={[0, m.hipY + m.hipR * 0.35, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[m.hipR * 1.18, 0.014, 8, 36]} />
              <meshBasicMaterial color={zoneRingColor(garment.zoneStatus.hip)} />
            </mesh>
          )}
        </group>
      )}

      {/* Arms — relaxed A-pose */}
      {[1, -1].map((s) => (
        <group
          key={`arm-${s}`}
          position={[s * (m.shoulderX + m.chestR * 0.35), m.shoulderY, 0]}
          rotation={[0, 0, -s * THREE.MathUtils.degToRad(14)]}
        >
          <mesh position={[0, -m.armLen * 0.3, 0]}>
            {capsule(m.chestR * 0.26, m.armLen * 0.62)}
            {glass}
          </mesh>
          {/* Elbow + hand */}
          <mesh position={[0, -m.armLen * 0.62, 0]}>
            <sphereGeometry args={[m.chestR * 0.24, 12, 12]} />
            {glass}
          </mesh>
          <mesh position={[0, -m.armLen * 0.85, 0]} scale={[1, 1.3, 0.6]}>
            <sphereGeometry args={[m.chestR * 0.28, 12, 12]} />
            {glass}
          </mesh>
        </group>
      ))}

      {/* Legs */}
      {[1, -1].map((s) => (
        <group key={`leg-${s}`} position={[s * m.hipR * 0.55, 0, 0]}>
          <mesh position={[0, m.legLen * 0.5, 0]}>
            {capsule(m.hipR * 0.42, m.legLen * 0.85)}
            {glass}
          </mesh>
          {/* Foot */}
          <mesh position={[0, 0.04, 0.07]} scale={[1, 0.5, 1.7]}>
            <sphereGeometry args={[m.hipR * 0.42, 12, 12]} />
            {glass}
          </mesh>
        </group>
      ))}

      {/* Ground glow disc */}
      <mesh position={[0, -0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[m.hipR * 1.6, m.hipR * 2.6, 48]} />
        <meshBasicMaterial color="#8b5cf6" transparent opacity={0.12} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

export default function AvatarCanvas({ profile, garment }: Props) {
  return (
    <div className="relative w-full h-full min-h-[320px]">
      <Suspense
        fallback={
          <div className="w-full h-full grid place-items-center">
            <div className="chip animate-pulse">initializing avatar mesh…</div>
          </div>
        }
      >
        <Canvas
          camera={{ position: [0, 1.7, 4.4], fov: 42 }}
          dpr={[1, 2]}
          gl={{ antialias: true, alpha: true }}
          onCreated={({ gl }) => gl.setClearColor(0x000000, 0)}
        >
          <ambientLight intensity={0.5} />
          <pointLight position={[3, 4, 3]} intensity={30} color="#8b5cf6" />
          <pointLight position={[-3, 2, -2]} intensity={22} color="#22d3ee" />
          <directionalLight position={[0, 5, 5]} intensity={0.6} />
          <Figure p={profile} garment={garment} />
          <OrbitControls
            enablePan={false}
            minDistance={2.6}
            maxDistance={7}
            minPolarAngle={Math.PI / 4}
            maxPolarAngle={Math.PI / 1.8}
            target={[0, WORLD_HEIGHT / 2, 0]}
          />
        </Canvas>
      </Suspense>
    </div>
  );
}
