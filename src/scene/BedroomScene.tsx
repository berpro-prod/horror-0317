import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { ContactShadows, Environment, Lightformer } from '@react-three/drei';
import {
  Bloom,
  ChromaticAberration,
  EffectComposer,
  Noise,
  ToneMapping,
  Vignette,
} from '@react-three/postprocessing';
import { BlendFunction, ToneMappingMode } from 'postprocessing';
import * as THREE from 'three';
import { createBedroomTextures } from './textures';
import { AtmosphereFx } from './AtmosphereFx';
import { CameraDirector, type CameraMode, type LookTarget } from './CameraDirector';

export type InteractableId =
  | 'phone'
  | 'lamp'
  | 'switch'
  | 'book'
  | 'door'
  | 'blinds'
  | 'wardrobe'
  | 'mirror';

export interface BedroomSceneProps {
  cameraMode: CameraMode;
  lookTarget: LookTarget;
  onLookTargetHandled: () => void;
  onCutsceneEnd: (finishedMode: CameraMode) => void;
  onInteract: (id: InteractableId) => void;
  onHover: (id: InteractableId | null) => void;
  lampOn: boolean;
  ceilingOn: boolean;
  blindsOpen: boolean;
  doorAngle: number;
  wardrobeOpen: boolean;
  phoneBuzzing: boolean;
  showSilhouette: boolean;
  lightsFlicker: boolean;
  tension: number;
  shakeIntensity: number;
}

const SLAT_COUNT = 16;
const RADIATOR_FIN_COUNT = 12;

function createWrinkledDuvetGeometry(): THREE.BufferGeometry {
  const geom = new THREE.BoxGeometry(1.74, 0.24, 1.56, 36, 8, 36);
  const pos = geom.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const topMask = THREE.MathUtils.smoothstep(y, -0.02, 0.12);
    const edgeDrop =
      THREE.MathUtils.smoothstep(Math.abs(x), 0.72, 0.87) * -0.14 +
      THREE.MathUtils.smoothstep(Math.abs(z), 0.64, 0.78) * -0.09;
    const foldA = Math.sin(x * 5.2 + z * 2.4) * 0.026;
    const foldB = Math.cos(z * 6.8 - x * 3.1) * 0.018;
    const foldC = Math.sin((x + z) * 10.5) * 0.008;
    const puff = (1 - (x * x) / 1.1) * 0.035;
    pos.setY(i, y + (foldA + foldB + foldC + puff) * topMask + edgeDrop);
  }
  geom.computeVertexNormals();
  return geom;
}

function createPillowGeometry(): THREE.BufferGeometry {
  const geom = new THREE.SphereGeometry(0.32, 28, 18);
  const pos = geom.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = x * 1.18;
    const ny = y * 0.34;
    const nz = z * 0.78;
    const crease = Math.sin(nx * 9.0) * Math.cos(nz * 7.5) * 0.009;
    pos.setXYZ(i, nx, ny + crease, nz);
  }
  geom.computeVertexNormals();
  return geom;
}

function createOpenPageGeometry(side: -1 | 1): THREE.BufferGeometry {
  const geom = new THREE.PlaneGeometry(0.115, 0.165, 16, 4);
  const pos = geom.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const u = (x + 0.0575) / 0.115;
    const t = side === 1 ? u : 1 - u;
    const arch = Math.sin(t * Math.PI) * 0.011;
    const dip = Math.pow(1 - t, 3) * -0.005;
    pos.setZ(i, arch + dip);
  }
  geom.computeVertexNormals();
  return geom;
}

export function BedroomScene({
  cameraMode,
  lookTarget,
  onLookTargetHandled,
  onCutsceneEnd,
  onInteract,
  onHover,
  lampOn,
  ceilingOn,
  blindsOpen,
  doorAngle,
  wardrobeOpen,
  phoneBuzzing,
  showSilhouette,
  lightsFlicker,
  tension,
  shakeIntensity,
}: BedroomSceneProps): React.JSX.Element {
  const { gl, scene } = useThree();
  const [hoveredId, setHoveredId] = useState<InteractableId | null>(null);

  const textures = useMemo(() => createBedroomTextures(), []);
  const duvetGeometry = useMemo(() => createWrinkledDuvetGeometry(), []);
  const pillowGeometry = useMemo(() => createPillowGeometry(), []);
  const leftPageGeometry = useMemo(() => createOpenPageGeometry(-1), []);
  const rightPageGeometry = useMemo(() => createOpenPageGeometry(1), []);
  const moonTarget = useMemo(() => new THREE.Object3D(), []);
  const chromaticOffset = useMemo(() => new THREE.Vector2(0.0005, 0.0005), []);

  const doorHingeRef = useRef<THREE.Group>(null);
  const wardrobeDoorRef = useRef<THREE.Group>(null);
  const blindsGroupRef = useRef<THREE.Group>(null);
  const slatRefs = useRef<Array<THREE.Mesh | null>>([]);
  const phoneGroupRef = useRef<THREE.Group>(null);
  const phoneScreenMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const phoneLightRef = useRef<THREE.PointLight>(null);
  const lampLightRef = useRef<THREE.PointLight>(null);
  const lampShadeMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const ceilingLightRef = useRef<THREE.PointLight>(null);
  const ceilingBulbMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const moonLightRef = useRef<THREE.SpotLight>(null);
  const hallLightRef = useRef<THREE.PointLight>(null);
  const redPilotLightRef = useRef<THREE.PointLight>(null);
  const redPilotMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const silhouetteGroupRef = useRef<THREE.Group>(null);
  const silhouetteHeadRef = useRef<THREE.Mesh>(null);
  const switchRockerRef = useRef<THREE.Mesh>(null);

  const blindsProgressRef = useRef<number>(blindsOpen ? 1 : 0);

  useEffect(() => {
    gl.shadowMap.enabled = true;
    gl.shadowMap.type = THREE.PCFSoftShadowMap;
    scene.background = new THREE.Color('#020307');
    scene.fog = new THREE.FogExp2('#0c1220', 0.018);
  }, [gl, scene]);

  useEffect(() => {
    return () => {
      textures.dispose();
      duvetGeometry.dispose();
      pillowGeometry.dispose();
      leftPageGeometry.dispose();
      rightPageGeometry.dispose();
    };
  }, [textures, duvetGeometry, pillowGeometry, leftPageGeometry, rightPageGeometry]);

  useEffect(() => {
    document.body.style.cursor = hoveredId ? 'pointer' : 'auto';
    return () => {
      document.body.style.cursor = 'auto';
    };
  }, [hoveredId]);

  const bindInteractable = useCallback(
    (id: InteractableId) => ({
      onPointerOver: (e: ThreeEvent<PointerEvent>) => {
        e.stopPropagation();
        setHoveredId(id);
        onHover(id);
      },
      onPointerOut: (e: ThreeEvent<PointerEvent>) => {
        e.stopPropagation();
        setHoveredId((prev) => (prev === id ? null : prev));
        onHover(null);
      },
      onClick: (e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation();
        onInteract(id);
      },
    }),
    [onHover, onInteract]
  );

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;

    if (scene.fog instanceof THREE.FogExp2) {
      const targetDensity = 0.038 + tension * 0.036;
      scene.fog.density = THREE.MathUtils.lerp(scene.fog.density, targetDensity, dt * 2.5);
    }

    const caAmount = 0.00045 + tension * 0.0019 + (lightsFlicker ? 0.0009 : 0);
    chromaticOffset.set(caAmount, caAmount * 0.85);

    if (doorHingeRef.current) {
      doorHingeRef.current.rotation.y = THREE.MathUtils.lerp(
        doorHingeRef.current.rotation.y,
        -doorAngle,
        dt * 4.2
      );
    }

    if (wardrobeDoorRef.current) {
      const targetWardrobeAngle = wardrobeOpen ? -0.95 : -0.14;
      wardrobeDoorRef.current.rotation.y = THREE.MathUtils.lerp(
        wardrobeDoorRef.current.rotation.y,
        targetWardrobeAngle,
        dt * 3.8
      );
    }

    if (switchRockerRef.current) {
      const targetTilt = ceilingOn ? -0.22 : 0.22;
      switchRockerRef.current.rotation.x = THREE.MathUtils.lerp(
        switchRockerRef.current.rotation.x,
        targetTilt,
        dt * 14
      );
    }

    const targetBlinds = blindsOpen ? 1 : 0;
    blindsProgressRef.current = THREE.MathUtils.lerp(
      blindsProgressRef.current,
      targetBlinds,
      dt * 2.6
    );
    const bp = blindsProgressRef.current;

    if (blindsGroupRef.current) {
      blindsGroupRef.current.scale.y = THREE.MathUtils.lerp(1, 0.12, bp);
      blindsGroupRef.current.position.y = THREE.MathUtils.lerp(1.42, 2.04, bp);
    }
    for (let i = 0; i < SLAT_COUNT; i++) {
      const slat = slatRefs.current[i];
      if (slat) {
        slat.rotation.z = THREE.MathUtils.lerp(0.08, 0.95, bp);
      }
    }

    let flickerFactor = 1;
    if (lightsFlicker) {
      const waveA = Math.sin(t * 43.0) * Math.sin(t * 17.3);
      const waveB = Math.sin(t * 97.0 + 1.4);
      const dropout = waveA > 0.35 || waveB > 0.72 ? 0.08 : 1.0;
      const jitter = 0.55 + 0.45 * Math.sin(t * 61.0);
      flickerFactor = dropout * jitter;
    }

    if (lampLightRef.current) {
      const baseLamp = lampOn ? 2.15 : 0;
      const hoverBoost = hoveredId === 'lamp' && lampOn ? 0.2 : 0;
      const breath = lampOn ? Math.sin(t * 2.1) * 0.04 : 0;
      lampLightRef.current.intensity = THREE.MathUtils.lerp(
        lampLightRef.current.intensity,
        (baseLamp + hoverBoost + breath) * flickerFactor,
        dt * 18
      );
    }
    if (lampShadeMatRef.current) {
      const targetEmissive = lampOn ? 1.25 * flickerFactor : hoveredId === 'lamp' ? 0.14 : 0.02;
      lampShadeMatRef.current.emissiveIntensity = THREE.MathUtils.lerp(
        lampShadeMatRef.current.emissiveIntensity,
        targetEmissive,
        dt * 16
      );
    }

    if (ceilingLightRef.current) {
      const baseCeiling = ceilingOn ? 3.2 : 0;
      ceilingLightRef.current.intensity = THREE.MathUtils.lerp(
        ceilingLightRef.current.intensity,
        baseCeiling * flickerFactor,
        dt * 16
      );
    }
    if (ceilingBulbMatRef.current) {
      const targetCeilingEmissive = ceilingOn ? 1.45 * flickerFactor : 0.01;
      ceilingBulbMatRef.current.emissiveIntensity = THREE.MathUtils.lerp(
        ceilingBulbMatRef.current.emissiveIntensity,
        targetCeilingEmissive,
        dt * 16
      );
    }

    if (moonLightRef.current) {
      const targetMoon = THREE.MathUtils.lerp(0.65, 5.4, bp);
      moonLightRef.current.intensity = THREE.MathUtils.lerp(
        moonLightRef.current.intensity,
        targetMoon,
        dt * 3.5
      );
    }

    if (hallLightRef.current) {
      const hallFlicker = lightsFlicker ? 0.25 + 0.75 * flickerFactor : 1;
      const doorBoost = THREE.MathUtils.clamp(doorAngle * 1.4, 0, 1);
      hallLightRef.current.intensity = (0.75 + doorBoost * 0.55) * hallFlicker;
    }

    if (redPilotLightRef.current && redPilotMatRef.current) {
      const pulse = 0.75 + 0.25 * Math.sin(t * 2.6);
      redPilotLightRef.current.intensity = (0.35 + tension * 0.35) * pulse;
      redPilotMatRef.current.emissiveIntensity = (1.8 + tension * 0.9) * pulse;
    }

    if (phoneGroupRef.current && phoneScreenMatRef.current && phoneLightRef.current) {
      if (phoneBuzzing) {
        const buzzCycle = Math.sin(t * 3.2) > -0.15;
        const vibX = buzzCycle ? Math.sin(t * 78.0) * 0.0028 : 0;
        const vibZ = buzzCycle ? Math.cos(t * 92.0) * 0.0022 : 0;
        const vibRot = buzzCycle ? Math.sin(t * 68.0) * 0.025 : 0;
        phoneGroupRef.current.position.set(-1.12 + vibX, 0.64, 1.18 + vibZ);
        phoneGroupRef.current.rotation.z = -0.06 + vibRot;
        const screenPulse = 1.15 + 0.55 * (0.5 + 0.5 * Math.sin(t * 6.4));
        phoneScreenMatRef.current.emissiveIntensity = screenPulse;
        phoneLightRef.current.intensity = 0.38 * screenPulse;
      } else {
        phoneGroupRef.current.position.set(-1.12, 0.64, 1.18);
        phoneGroupRef.current.rotation.z = -0.06;
        const idleGlow = hoveredId === 'phone' ? 0.95 : 0.42;
        phoneScreenMatRef.current.emissiveIntensity = THREE.MathUtils.lerp(
          phoneScreenMatRef.current.emissiveIntensity,
          idleGlow,
          dt * 6
        );
        phoneLightRef.current.intensity = THREE.MathUtils.lerp(
          phoneLightRef.current.intensity,
          hoveredId === 'phone' ? 0.24 : 0.1,
          dt * 6
        );
      }
    }

    if (silhouetteGroupRef.current && showSilhouette) {
      const breath = Math.sin(t * 1.45);
      silhouetteGroupRef.current.scale.set(
        1 + breath * 0.014,
        1 + breath * 0.018,
        1 + breath * 0.012
      );
      silhouetteGroupRef.current.position.x = 0.04 + Math.sin(t * 0.55) * 0.018;
      if (silhouetteHeadRef.current) {
        silhouetteHeadRef.current.rotation.z = Math.sin(t * 0.75) * 0.065 + tension * 0.08;
        silhouetteHeadRef.current.rotation.x = 0.05 + Math.sin(t * 1.45) * 0.03;
      }
    }
  });

  const slatIndices = useMemo(() => Array.from({ length: SLAT_COUNT }, (_, i) => i), []);
  const radiatorFins = useMemo(
    () => Array.from({ length: RADIATOR_FIN_COUNT }, (_, i) => i),
    []
  );

  return (
    <>
      <CameraDirector
        mode={cameraMode}
        lookTarget={lookTarget}
        onLookTargetHandled={onLookTargetHandled}
        onCutsceneEnd={onCutsceneEnd}
        shakeIntensity={shakeIntensity}
      />

      <ambientLight intensity={0.46} color="#4d6490" />
      <hemisphereLight args={['#6e90c8', '#423226', 0.72]} />

      <Environment resolution={256} frames={1}>
        <Lightformer
          form="rect"
          intensity={2.4}
          color="#76a3e3"
          position={[6, 2.6, -0.3]}
          rotation={[0, -Math.PI / 2, 0]}
          scale={[3.2, 2.6, 1]}
        />
        <Lightformer
          form="circle"
          intensity={1.6}
          color="#ffb163"
          position={[-4.5, 1.4, 2.2]}
          rotation={[0, Math.PI / 2, 0]}
          scale={2.2}
        />
        <Lightformer
          form="rect"
          intensity={1.1}
          color="#466996"
          position={[0, 1.5, -6.5]}
          rotation={[0, 0, 0]}
          scale={[2.2, 2.8, 1]}
        />
        <Lightformer
          form="ring"
          intensity={0.45}
          color="#1e2a45"
          position={[0, 5.5, 0]}
          rotation={[Math.PI / 2, 0, 0]}
          scale={6}
        />
      </Environment>

      <primitive object={moonTarget} position={[-0.12, 0.56, 1.25]} />
      <spotLight
        ref={moonLightRef}
        position={[3.55, 2.55, -0.52]}
        target={moonTarget}
        color="#8eb8f2"
        intensity={blindsOpen ? 12.0 : 4.5}
        angle={0.56}
        penumbra={0.62}
        distance={11}
        decay={1.6}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0003}
        shadow-normalBias={0.02}
        shadow-camera-near={0.6}
        shadow-camera-far={10.5}
      />

      <ContactShadows
        position={[0, 0.003, 0]}
        opacity={0.55}
        scale={8}
        blur={2.4}
        far={3}
      />

      <AtmosphereFx blindsOpen={blindsOpen} tension={tension} />

      {/* ================= BEDROOM ARCHITECTURE (4.6 x 5.2 x 2.75 m) ================= */}
      <group name="bedroom-architecture">
        {/* Parquet floor */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
          <planeGeometry args={[4.6, 5.2]} />
          <meshStandardMaterial
            map={textures.floorMap}
            bumpMap={textures.floorBump}
            bumpScale={0.015}
            roughnessMap={textures.floorRough}
            roughness={0.68}
            metalness={0.05}
          />
        </mesh>

        {/* Ceiling */}
        <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 2.75, 0]} receiveShadow>
          <planeGeometry args={[4.6, 5.2]} />
          <meshStandardMaterial
            map={textures.wallMap}
            bumpMap={textures.wallBump}
            bumpScale={0.008}
            color="#d8d4cc"
            roughness={0.94}
          />
        </mesh>

        {/* Back wall behind bed (z = +2.60) */}
        <mesh position={[0, 1.375, 2.65]} receiveShadow>
          <boxGeometry args={[4.76, 2.75, 0.1]} />
          <meshStandardMaterial
            map={textures.wallMap}
            bumpMap={textures.wallBump}
            bumpScale={0.022}
            roughnessMap={textures.wallRough}
            roughness={0.92}
            color="#cfc9be"
          />
        </mesh>

        {/* Left wall (x = -2.30) */}
        <mesh position={[-2.35, 1.375, 0]} receiveShadow>
          <boxGeometry args={[0.1, 2.75, 5.36]} />
          <meshStandardMaterial
            map={textures.wallMap}
            bumpMap={textures.wallBump}
            bumpScale={0.022}
            roughnessMap={textures.wallRough}
            roughness={0.92}
            color="#cbc5ba"
          />
        </mesh>

        {/* Front wall (z = -2.60) with doorway cutout [-0.48..+0.48, y: 0..2.12] */}
        <mesh position={[-1.39, 1.375, -2.66]} receiveShadow castShadow>
          <boxGeometry args={[1.82, 2.75, 0.12]} />
          <meshStandardMaterial
            map={textures.wallMap}
            bumpMap={textures.wallBump}
            bumpScale={0.022}
            roughnessMap={textures.wallRough}
            roughness={0.92}
            color="#cbc5ba"
          />
        </mesh>
        <mesh position={[1.39, 1.375, -2.66]} receiveShadow castShadow>
          <boxGeometry args={[1.82, 2.75, 0.12]} />
          <meshStandardMaterial
            map={textures.wallMap}
            bumpMap={textures.wallBump}
            bumpScale={0.022}
            roughnessMap={textures.wallRough}
            roughness={0.92}
            color="#cbc5ba"
          />
        </mesh>
        <mesh position={[0, 2.435, -2.66]} receiveShadow castShadow>
          <boxGeometry args={[0.96, 0.63, 0.12]} />
          <meshStandardMaterial
            map={textures.wallMap}
            bumpMap={textures.wallBump}
            bumpScale={0.022}
            roughnessMap={textures.wallRough}
            roughness={0.92}
            color="#cbc5ba"
          />
        </mesh>

        {/* Right wall (x = +2.30) with window cutout [z: -0.90..+0.46, y: 0.70..2.14] */}
        <mesh position={[2.37, 1.375, -1.75]} receiveShadow castShadow>
          <boxGeometry args={[0.14, 2.75, 1.7]} />
          <meshStandardMaterial
            map={textures.wallMap}
            bumpMap={textures.wallBump}
            bumpScale={0.022}
            roughnessMap={textures.wallRough}
            roughness={0.92}
            color="#c7c1b6"
          />
        </mesh>
        <mesh position={[2.37, 1.375, 1.53]} receiveShadow castShadow>
          <boxGeometry args={[0.14, 2.75, 2.14]} />
          <meshStandardMaterial
            map={textures.wallMap}
            bumpMap={textures.wallBump}
            bumpScale={0.022}
            roughnessMap={textures.wallRough}
            roughness={0.92}
            color="#c7c1b6"
          />
        </mesh>
        <mesh position={[2.37, 0.35, -0.22]} receiveShadow castShadow>
          <boxGeometry args={[0.14, 0.7, 1.36]} />
          <meshStandardMaterial
            map={textures.wallMap}
            bumpMap={textures.wallBump}
            bumpScale={0.022}
            roughnessMap={textures.wallRough}
            roughness={0.92}
            color="#c7c1b6"
          />
        </mesh>
        <mesh position={[2.37, 2.445, -0.22]} receiveShadow castShadow>
          <boxGeometry args={[0.14, 0.61, 1.36]} />
          <meshStandardMaterial
            map={textures.wallMap}
            bumpMap={textures.wallBump}
            bumpScale={0.022}
            roughnessMap={textures.wallRough}
            roughness={0.92}
            color="#c7c1b6"
          />
        </mesh>

        {/* Wood baseboards (rodapiés) */}
        <mesh position={[0, 0.045, 2.59]} receiveShadow>
          <boxGeometry args={[4.6, 0.09, 0.02]} />
          <meshStandardMaterial
            map={textures.woodMap}
            roughnessMap={textures.woodRough}
            color="#3e2a1d"
            roughness={0.62}
          />
        </mesh>
        <mesh position={[-2.29, 0.045, 0]} receiveShadow>
          <boxGeometry args={[0.02, 0.09, 5.2]} />
          <meshStandardMaterial
            map={textures.woodMap}
            roughnessMap={textures.woodRough}
            color="#3e2a1d"
            roughness={0.62}
          />
        </mesh>
        <mesh position={[2.29, 0.045, 0]} receiveShadow>
          <boxGeometry args={[0.02, 0.09, 5.2]} />
          <meshStandardMaterial
            map={textures.woodMap}
            roughnessMap={textures.woodRough}
            color="#3e2a1d"
            roughness={0.62}
          />
        </mesh>
        <mesh position={[-1.4, 0.045, -2.59]} receiveShadow>
          <boxGeometry args={[1.8, 0.09, 0.02]} />
          <meshStandardMaterial
            map={textures.woodMap}
            roughnessMap={textures.woodRough}
            color="#3e2a1d"
            roughness={0.62}
          />
        </mesh>
        <mesh position={[1.4, 0.045, -2.59]} receiveShadow>
          <boxGeometry args={[1.8, 0.09, 0.02]} />
          <meshStandardMaterial
            map={textures.woodMap}
            roughnessMap={textures.woodRough}
            color="#3e2a1d"
            roughness={0.62}
          />
        </mesh>

        {/* Ceiling crown moldings (molduras de escayola) */}
        <mesh position={[0, 2.715, 2.575]}>
          <boxGeometry args={[4.6, 0.07, 0.05]} />
          <meshStandardMaterial color="#dad6ce" roughness={0.88} />
        </mesh>
        <mesh position={[0, 2.715, -2.575]}>
          <boxGeometry args={[4.6, 0.07, 0.05]} />
          <meshStandardMaterial color="#dad6ce" roughness={0.88} />
        </mesh>
        <mesh position={[-2.275, 2.715, 0]}>
          <boxGeometry args={[0.05, 0.07, 5.2]} />
          <meshStandardMaterial color="#dad6ce" roughness={0.88} />
        </mesh>
        <mesh position={[2.275, 2.715, 0]}>
          <boxGeometry args={[0.05, 0.07, 5.2]} />
          <meshStandardMaterial color="#dad6ce" roughness={0.88} />
        </mesh>

        {/* Spanish wall power outlet (enchufe Schuko) */}
        <group position={[0.68, 0.3, -2.59]}>
          <mesh>
            <boxGeometry args={[0.082, 0.082, 0.012]} />
            <meshStandardMaterial color="#dcd8ce" roughness={0.45} />
          </mesh>
          <mesh position={[0, 0, 0.004]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.022, 0.022, 0.008, 20]} />
            <meshStandardMaterial color="#c4bfb4" roughness={0.55} />
          </mesh>
          <mesh position={[-0.009, 0, 0.008]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.003, 0.003, 0.005, 10]} />
            <meshStandardMaterial color="#1a1a1c" roughness={0.8} />
          </mesh>
          <mesh position={[0.009, 0, 0.008]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.003, 0.003, 0.005, 10]} />
            <meshStandardMaterial color="#1a1a1c" roughness={0.8} />
          </mesh>
        </group>

        {/* Interactive wall light switch */}
        <group position={[0.68, 1.18, -2.56]} {...bindInteractable('switch')}>
          <mesh position={[0, 0, -0.028]} castShadow>
            <boxGeometry args={[0.088, 0.088, 0.016]} />
            <meshStandardMaterial
              color={hoveredId === 'switch' ? '#f4efe4' : '#e0dbd0'}
              roughness={0.38}
              emissive={hoveredId === 'switch' ? '#584c35' : '#000000'}
              emissiveIntensity={hoveredId === 'switch' ? 0.35 : 0}
            />
          </mesh>
          <mesh ref={switchRockerRef} position={[0, 0, -0.016]} castShadow>
            <boxGeometry args={[0.044, 0.056, 0.014]} />
            <meshStandardMaterial color="#ece7dc" roughness={0.32} />
          </mesh>
          <mesh position={[0, 0.018, -0.008]}>
            <boxGeometry args={[0.012, 0.003, 0.002]} />
            <meshStandardMaterial
              color="#ff8c42"
              emissive="#ff6b2b"
              emissiveIntensity={ceilingOn ? 0.15 : 1.1}
            />
          </mesh>
        </group>
      </group>

      {/* ================= DARK HALLWAY (z: -2.6 .. -7.6) ================= */}
      <group name="dark-hallway">
        {/* Spanish hydraulic tile floor */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, -5.16]} receiveShadow>
          <planeGeometry args={[1.56, 5.04]} />
          <meshStandardMaterial
            map={textures.tileMap}
            bumpMap={textures.tileBump}
            bumpScale={0.014}
            roughness={0.42}
            metalness={0.08}
          />
        </mesh>

        {/* Hallway ceiling */}
        <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 2.7, -5.16]}>
          <planeGeometry args={[1.56, 5.04]} />
          <meshStandardMaterial color="#1a1d24" roughness={0.95} />
        </mesh>

        {/* Hallway side walls & far wall */}
        <mesh position={[-0.78, 1.35, -5.16]} rotation={[0, Math.PI / 2, 0]} receiveShadow>
          <planeGeometry args={[5.04, 2.7]} />
          <meshStandardMaterial
            map={textures.wallMap}
            bumpMap={textures.wallBump}
            bumpScale={0.018}
            color="#3d434e"
            roughness={0.92}
          />
        </mesh>
        <mesh position={[0.78, 1.35, -5.16]} rotation={[0, -Math.PI / 2, 0]} receiveShadow>
          <planeGeometry args={[5.04, 2.7]} />
          <meshStandardMaterial
            map={textures.wallMap}
            bumpMap={textures.wallBump}
            bumpScale={0.018}
            color="#3d434e"
            roughness={0.92}
          />
        </mesh>
        <mesh position={[0, 1.35, -7.66]} receiveShadow>
          <planeGeometry args={[1.56, 2.7]} />
          <meshStandardMaterial color="#1e222b" roughness={0.94} />
        </mesh>

        {/* Distant dim cold hallway light */}
        <pointLight
          ref={hallLightRef}
          position={[0, 2.25, -4.15]}
          color="#6f97c9"
          intensity={0.95}
          distance={7.5}
          decay={1.9}
        />

        {/* Far red pilot light at end of corridor */}
        <group position={[0.38, 1.98, -7.58]}>
          <mesh>
            <boxGeometry args={[0.07, 0.045, 0.03]} />
            <meshStandardMaterial color="#1b1c20" roughness={0.6} />
          </mesh>
          <mesh position={[0, 0, 0.018]}>
            <sphereGeometry args={[0.012, 12, 12]} />
            <meshStandardMaterial
              ref={redPilotMatRef}
              color="#ff2e2e"
              emissive="#ff1414"
              emissiveIntensity={2.1}
              toneMapped={false}
            />
          </mesh>
          <pointLight
            ref={redPilotLightRef}
            position={[0, 0, 0.08]}
            color="#ff1a1a"
            intensity={0.45}
            distance={3.6}
            decay={2}
          />
        </group>

        {/* Tall pale human silhouette breathing in the dark corridor */}
        <group
          ref={silhouetteGroupRef}
          position={[0.04, 0, -4.95]}
          visible={showSilhouette}
        >
          {/* Head */}
          <mesh ref={silhouetteHeadRef} position={[0, 1.72, 0]} castShadow>
            <sphereGeometry args={[0.115, 20, 20]} />
            <meshStandardMaterial
              color="#9ba4b2"
              roughness={0.85}
              metalness={0.02}
              emissive="#253142"
              emissiveIntensity={0.28}
            />
          </mesh>
          {/* Hollow dark eye sockets */}
          <mesh position={[-0.038, 1.735, 0.098]}>
            <sphereGeometry args={[0.017, 10, 10]} />
            <meshStandardMaterial color="#030406" roughness={1} />
          </mesh>
          <mesh position={[0.038, 1.735, 0.098]}>
            <sphereGeometry args={[0.017, 10, 10]} />
            <meshStandardMaterial color="#030406" roughness={1} />
          </mesh>
          {/* Neck */}
          <mesh position={[0, 1.56, 0]}>
            <cylinderGeometry args={[0.042, 0.052, 0.13, 14]} />
            <meshStandardMaterial color="#7e8896" roughness={0.88} />
          </mesh>
          {/* Shoulders & upper torso */}
          <mesh position={[0, 1.32, 0]} castShadow>
            <capsuleGeometry args={[0.155, 0.34, 10, 18]} />
            <meshStandardMaterial color="#181c24" roughness={0.95} />
          </mesh>
          <mesh position={[0, 1.46, 0]} scale={[1.45, 0.55, 0.72]}>
            <sphereGeometry args={[0.155, 16, 12]} />
            <meshStandardMaterial color="#1a1f28" roughness={0.94} />
          </mesh>
          {/* Lower torso / long silhouette coat */}
          <mesh position={[0, 0.76, 0]} castShadow>
            <cylinderGeometry args={[0.145, 0.19, 0.72, 16]} />
            <meshStandardMaterial color="#12151c" roughness={0.96} />
          </mesh>
          {/* Long arms */}
          <mesh position={[-0.22, 1.14, 0.01]} rotation={[0.04, 0, 0.08]}>
            <capsuleGeometry args={[0.045, 0.56, 8, 12]} />
            <meshStandardMaterial color="#161a22" roughness={0.95} />
          </mesh>
          <mesh position={[0.22, 1.14, 0.01]} rotation={[0.04, 0, -0.08]}>
            <capsuleGeometry args={[0.045, 0.56, 8, 12]} />
            <meshStandardMaterial color="#161a22" roughness={0.95} />
          </mesh>
          {/* Pale hands */}
          <mesh position={[-0.25, 0.79, 0.03]}>
            <sphereGeometry args={[0.038, 10, 10]} />
            <meshStandardMaterial color="#8791a0" roughness={0.88} />
          </mesh>
          <mesh position={[0.25, 0.79, 0.03]}>
            <sphereGeometry args={[0.038, 10, 10]} />
            <meshStandardMaterial color="#8791a0" roughness={0.88} />
          </mesh>
          {/* Legs */}
          <mesh position={[-0.08, 0.28, 0]}>
            <cylinderGeometry args={[0.058, 0.048, 0.56, 12]} />
            <meshStandardMaterial color="#0e1016" roughness={0.98} />
          </mesh>
          <mesh position={[0.08, 0.28, 0]}>
            <cylinderGeometry args={[0.058, 0.048, 0.56, 12]} />
            <meshStandardMaterial color="#0e1016" roughness={0.98} />
          </mesh>
        </group>
      </group>

      {/* ================= INTERACTIVE BEDROOM DOOR (x: 0, z: -2.58) ================= */}
      <group name="door-assembly">
        {/* Wooden doorframe (marco con moldura) */}
        <mesh position={[-0.51, 1.07, -2.62]} castShadow receiveShadow>
          <boxGeometry args={[0.075, 2.18, 0.16]} />
          <meshStandardMaterial
            map={textures.woodMap}
            bumpMap={textures.woodBump}
            bumpScale={0.01}
            roughnessMap={textures.woodRough}
            color="#4a3121"
            roughness={0.58}
          />
        </mesh>
        <mesh position={[0.51, 1.07, -2.62]} castShadow receiveShadow>
          <boxGeometry args={[0.075, 2.18, 0.16]} />
          <meshStandardMaterial
            map={textures.woodMap}
            bumpMap={textures.woodBump}
            bumpScale={0.01}
            roughnessMap={textures.woodRough}
            color="#4a3121"
            roughness={0.58}
          />
        </mesh>
        <mesh position={[0, 2.155, -2.62]} castShadow receiveShadow>
          <boxGeometry args={[1.1, 0.08, 0.16]} />
          <meshStandardMaterial
            map={textures.woodMap}
            bumpMap={textures.woodBump}
            bumpScale={0.01}
            roughnessMap={textures.woodRough}
            color="#4a3121"
            roughness={0.58}
          />
        </mesh>

        {/* Subtle cold light leak strip under door gap */}
        <mesh position={[0, 0.006, -2.44]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.92, 0.34]} />
          <meshBasicMaterial
            color="#5276a8"
            transparent
            opacity={0.14 + Math.min(doorAngle * 0.2, 0.16)}
            depthWrite={false}
          />
        </mesh>

        {/* Door pivot hinged at x = -0.48 */}
        <group
          ref={doorHingeRef}
          position={[-0.48, 0, -2.58]}
          {...bindInteractable('door')}
        >
          {/* Main door leaf leaving 2.2cm bottom gap (rendija) */}
          <mesh position={[0.475, 1.064, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.94, 2.085, 0.044]} />
            <meshStandardMaterial
              map={textures.woodMap}
              bumpMap={textures.woodBump}
              bumpScale={0.014}
              roughnessMap={textures.woodRough}
              color={hoveredId === 'door' ? '#6a4731' : '#583a27'}
              roughness={0.56}
            />
          </mesh>

          {/* Upper recessed decorative molding panel */}
          <mesh position={[0.475, 1.48, 0.025]} castShadow>
            <boxGeometry args={[0.64, 0.78, 0.012]} />
            <meshStandardMaterial
              map={textures.woodMap}
              roughnessMap={textures.woodRough}
              color="#4f3322"
              roughness={0.54}
            />
          </mesh>
          {/* Lower decorative molding panel */}
          <mesh position={[0.475, 0.56, 0.025]} castShadow>
            <boxGeometry args={[0.64, 0.62, 0.012]} />
            <meshStandardMaterial
              map={textures.woodMap}
              roughnessMap={textures.woodRough}
              color="#4f3322"
              roughness={0.54}
            />
          </mesh>

          {/* Brass handle plate & lever (picaporte metálico + cerradura) */}
          <group position={[0.84, 1.02, 0.026]}>
            <mesh castShadow>
              <boxGeometry args={[0.042, 0.18, 0.008]} />
              <meshStandardMaterial color="#b39252" metalness={0.86} roughness={0.28} />
            </mesh>
            {/* Keyhole cylinder */}
            <mesh position={[0, -0.052, 0.006]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.009, 0.009, 0.008, 12]} />
              <meshStandardMaterial color="#2a241b" metalness={0.7} roughness={0.4} />
            </mesh>
            {/* Lever spindle & handle */}
            <mesh position={[0, 0.028, 0.025]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.009, 0.009, 0.046, 12]} />
              <meshStandardMaterial color="#c9a861" metalness={0.9} roughness={0.22} />
            </mesh>
            <mesh position={[-0.052, 0.028, 0.048]} rotation={[0, 0, Math.PI / 2]} castShadow>
              <capsuleGeometry args={[0.01, 0.095, 6, 12]} />
              <meshStandardMaterial color="#c9a861" metalness={0.9} roughness={0.22} />
            </mesh>
          </group>

          {/* Backside door handle */}
          <group position={[0.84, 1.02, -0.026]}>
            <mesh>
              <boxGeometry args={[0.042, 0.18, 0.008]} />
              <meshStandardMaterial color="#9e7f44" metalness={0.85} roughness={0.32} />
            </mesh>
            <mesh position={[-0.052, 0.028, -0.042]} rotation={[0, 0, Math.PI / 2]}>
              <capsuleGeometry args={[0.01, 0.095, 6, 12]} />
              <meshStandardMaterial color="#b09152" metalness={0.88} roughness={0.26} />
            </mesh>
          </group>
        </group>
      </group>

      {/* ================= MAIN BED ([0, 0, 1.55]) ================= */}
      <group name="main-bed" position={[0, 0, 1.55]}>
        {/* Walnut wood bed base (somier) */}
        <mesh position={[0, 0.21, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.66, 0.18, 2.04]} />
          <meshStandardMaterial
            map={textures.woodMap}
            bumpMap={textures.woodBump}
            bumpScale={0.012}
            roughnessMap={textures.woodRough}
            color="#4c3120"
            roughness={0.56}
          />
        </mesh>

        {/* Four solid walnut bed legs */}
        {[
          [-0.76, 0.06, -0.94],
          [0.76, 0.06, -0.94],
          [-0.76, 0.06, 0.94],
          [0.76, 0.06, 0.94],
        ].map(([lx, ly, lz], idx) => (
          <mesh key={idx} position={[lx, ly, lz]} castShadow>
            <boxGeometry args={[0.08, 0.12, 0.08]} />
            <meshStandardMaterial
              map={textures.woodMap}
              color="#3c2518"
              roughness={0.62}
            />
          </mesh>
        ))}

        {/* Walnut & quilted upholstered headboard (cabecero acolchado) */}
        <group position={[0, 0.68, 0.98]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[1.74, 1.12, 0.075]} />
            <meshStandardMaterial
              map={textures.woodMap}
              bumpMap={textures.woodBump}
              bumpScale={0.012}
              roughnessMap={textures.woodRough}
              color="#472d1d"
              roughness={0.54}
            />
          </mesh>
          <mesh position={[0, 0.06, -0.044]} castShadow receiveShadow>
            <boxGeometry args={[1.56, 0.82, 0.05]} />
            <meshStandardMaterial
              map={textures.linenMap}
              bumpMap={textures.linenBump}
              bumpScale={0.018}
              color="#3d3935"
              roughness={0.9}
            />
          </mesh>
        </group>

        {/* Mattress */}
        <mesh position={[0, 0.4, 0.02]} castShadow receiveShadow>
          <boxGeometry args={[1.58, 0.22, 1.94]} />
          <meshStandardMaterial
            map={textures.linenMap}
            bumpMap={textures.linenBump}
            bumpScale={0.012}
            color="#d8d2c6"
            roughness={0.92}
          />
        </mesh>

        {/* Wrinkled PBR linen duvet (edredón arrugado) */}
        <mesh
          geometry={duvetGeometry}
          position={[0, 0.49, -0.18]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial
            map={textures.linenMap}
            bumpMap={textures.linenBump}
            bumpScale={0.024}
            color="#c6c2b8"
            roughness={0.92}
          />
        </mesh>

        {/* Folded dark wool throw blanket across foot of bed */}
        <mesh position={[0, 0.565, -0.74]} castShadow receiveShadow>
          <boxGeometry args={[1.72, 0.095, 0.44]} />
          <meshStandardMaterial
            map={textures.linenMap}
            bumpMap={textures.linenBump}
            bumpScale={0.028}
            color="#262c38"
            roughness={0.95}
          />
        </mesh>

        {/* Two plush pillows */}
        <mesh
          geometry={pillowGeometry}
          position={[-0.38, 0.59, 0.68]}
          rotation={[0.32, 0.08, 0.04]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial
            map={textures.linenMap}
            bumpMap={textures.linenBump}
            bumpScale={0.016}
            color="#ded9ce"
            roughness={0.9}
          />
        </mesh>
        <mesh
          geometry={pillowGeometry}
          position={[0.38, 0.59, 0.68]}
          rotation={[0.28, -0.1, -0.03]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial
            map={textures.linenMap}
            bumpMap={textures.linenBump}
            bumpScale={0.016}
            color="#d8d3c8"
            roughness={0.9}
          />
        </mesh>
      </group>

      {/* ================= LEFT NIGHTSTAND ([-1.15, 0, 1.18]) ================= */}
      <group name="left-nightstand" position={[-1.15, 0, 1.18]}>
        {/* Main walnut cabinet */}
        <mesh position={[0, 0.34, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.5, 0.56, 0.42]} />
          <meshStandardMaterial
            map={textures.woodMap}
            bumpMap={textures.woodBump}
            bumpScale={0.012}
            roughnessMap={textures.woodRough}
            color="#4a3020"
            roughness={0.55}
          />
        </mesh>
        {/* Top tabletop bevel */}
        <mesh position={[0, 0.618, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.52, 0.022, 0.44]} />
          <meshStandardMaterial
            map={textures.woodMap}
            bumpMap={textures.woodBump}
            bumpScale={0.01}
            roughnessMap={textures.woodRough}
            color="#553725"
            roughness={0.48}
          />
        </mesh>
        {/* Four short nightstand legs */}
        {[
          [-0.21, 0.03, -0.17],
          [0.21, 0.03, -0.17],
          [-0.21, 0.03, 0.17],
          [0.21, 0.03, 0.17],
        ].map(([lx, ly, lz], i) => (
          <mesh key={i} position={[lx, ly, lz]} castShadow>
            <boxGeometry args={[0.04, 0.06, 0.04]} />
            <meshStandardMaterial color="#382317" roughness={0.65} />
          </mesh>
        ))}

        {/* Two drawer fronts & metallic brass handles */}
        {[0.46, 0.22].map((dy, idx) => (
          <group key={idx} position={[0, dy, -0.212]}>
            <mesh castShadow>
              <boxGeometry args={[0.44, 0.2, 0.016]} />
              <meshStandardMaterial
                map={textures.woodMap}
                roughnessMap={textures.woodRough}
                color="#523523"
                roughness={0.52}
              />
            </mesh>
            <mesh position={[0, 0, -0.018]} rotation={[0, 0, Math.PI / 2]}>
              <capsuleGeometry args={[0.006, 0.09, 6, 10]} />
              <meshStandardMaterial color="#c4a25e" metalness={0.88} roughness={0.24} />
            </mesh>
          </group>
        ))}

        {/* Interactive bedside lamp */}
        <group position={[-0.1, 0.629, -0.13]} {...bindInteractable('lamp')}>
          {/* Ceramic & brass base */}
          <mesh position={[0, 0.016, 0]} castShadow>
            <cylinderGeometry args={[0.068, 0.078, 0.032, 24]} />
            <meshStandardMaterial color="#b49253" metalness={0.84} roughness={0.3} />
          </mesh>
          <mesh position={[0, 0.105, 0]} castShadow>
            <cylinderGeometry args={[0.036, 0.056, 0.15, 24]} />
            <meshStandardMaterial color="#2a2826" roughness={0.35} metalness={0.18} />
          </mesh>
          <mesh position={[0, 0.205, 0]}>
            <cylinderGeometry args={[0.009, 0.009, 0.09, 12]} />
            <meshStandardMaterial color="#c9a861" metalness={0.88} roughness={0.24} />
          </mesh>
          {/* Emissive fabric lampshade */}
          <mesh position={[0, 0.29, 0]} castShadow>
            <cylinderGeometry args={[0.088, 0.135, 0.185, 28, 1, true]} />
            <meshStandardMaterial
              ref={lampShadeMatRef}
              map={textures.linenMap}
              color="#efe3cf"
              emissive="#ffaa52"
              emissiveIntensity={lampOn ? 1.25 : 0.02}
              roughness={0.88}
              side={THREE.DoubleSide}
            />
          </mesh>
          {/* Warm bedside point light */}
          <pointLight
            ref={lampLightRef}
            position={[0, 0.25, 0]}
            color="#ffac5c"
            intensity={lampOn ? 6.8 : 0}
            distance={6.8}
            decay={1.8}
            castShadow
            shadow-mapSize={[1024, 1024]}
            shadow-bias={-0.0005}
            shadow-normalBias={0.02}
          />
        </group>

        {/* Digital LED Alarm Clock 03:17 (Bloom-ready) */}
        <group position={[0.14, 0.629, -0.12]} rotation={[0, -0.42, 0]}>
          <mesh position={[0, 0.036, 0]} castShadow>
            <boxGeometry args={[0.135, 0.072, 0.058]} />
            <meshStandardMaterial color="#141518" roughness={0.48} metalness={0.22} />
          </mesh>
          <mesh position={[0, 0.038, 0.03]} rotation={[-0.08, 0, 0]}>
            <planeGeometry args={[0.118, 0.052]} />
            <meshStandardMaterial
              map={textures.clockMap}
              emissiveMap={textures.clockMap}
              emissive="#ff2424"
              emissiveIntensity={1.95}
              roughness={0.2}
              toneMapped={false}
            />
          </mesh>
          <pointLight
            position={[0, 0.04, 0.09]}
            color="#ff1e1e"
            intensity={0.09}
            distance={0.95}
            decay={2}
          />
        </group>

        {/* Crystal Water Glass (MeshPhysicalMaterial transmission/IOR) */}
        <group position={[-0.15, 0.629, 0.11]}>
          <mesh position={[0, 0.052, 0]} castShadow>
            <cylinderGeometry args={[0.034, 0.028, 0.104, 24]} />
            <meshPhysicalMaterial
              color="#eef6ff"
              transmission={0.92}
              ior={1.5}
              thickness={0.14}
              roughness={0.05}
              metalness={0}
              transparent
              opacity={1}
            />
          </mesh>
          {/* Water inside glass */}
          <mesh position={[0, 0.038, 0]}>
            <cylinderGeometry args={[0.029, 0.025, 0.068, 20]} />
            <meshPhysicalMaterial
              color="#cde4ff"
              transmission={0.86}
              ior={1.333}
              thickness={0.08}
              roughness={0.04}
              transparent
            />
          </mesh>
        </group>

        {/* Interactive open diary/book */}
        <group
          position={[0.16, 0.631, 0.09]}
          rotation={[0, 0.28, 0]}
          {...bindInteractable('book')}
        >
          {/* Leather cover */}
          <mesh position={[0, 0.005, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.245, 0.01, 0.178]} />
            <meshStandardMaterial
              color={hoveredId === 'book' ? '#4f2822' : '#3a1c18'}
              roughness={0.78}
            />
          </mesh>
          {/* Left curved page */}
          <mesh
            geometry={leftPageGeometry}
            position={[-0.059, 0.014, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial
              map={textures.bookPageMap}
              color={hoveredId === 'book' ? '#fff7e6' : '#e8dfc8'}
              roughness={0.88}
            />
          </mesh>
          {/* Right curved page */}
          <mesh
            geometry={rightPageGeometry}
            position={[0.059, 0.014, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial
              map={textures.bookPageMap}
              color={hoveredId === 'book' ? '#fff7e6' : '#e8dfc8'}
              roughness={0.88}
            />
          </mesh>
          {/* Red bookmark ribbon */}
          <mesh position={[0.004, 0.015, 0.02]} rotation={[-Math.PI / 2, 0, 0.14]}>
            <planeGeometry args={[0.008, 0.195]} />
            <meshStandardMaterial color="#7d1f23" roughness={0.82} />
          </mesh>
        </group>
      </group>

      {/* ================= INTERACTIVE 3D SMARTPHONE ([-1.12, 0.64, 1.18]) ================= */}
      <group
        ref={phoneGroupRef}
        position={[-1.12, 0.64, 1.18]}
        rotation={[0.08, 0.22, -0.06]}
        {...bindInteractable('phone')}
      >
        {/* Anodized dark chassis */}
        <mesh castShadow receiveShadow>
          <boxGeometry args={[0.074, 0.0085, 0.148]} />
          <meshStandardMaterial
            color="#1b1d22"
            metalness={0.82}
            roughness={0.26}
          />
        </mesh>
        {/* Emissive glass display */}
        <mesh position={[0, 0.0048, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.068, 0.138]} />
          <meshStandardMaterial
            ref={phoneScreenMatRef}
            map={textures.phoneScreenMap}
            emissiveMap={textures.phoneScreenMap}
            emissive="#a8d0ff"
            emissiveIntensity={phoneBuzzing ? 1.55 : 0.42}
            roughness={0.12}
            metalness={0.08}
            toneMapped={false}
          />
        </mesh>
        {/* Generous invisible collider so the 3D phone is effortless to click/tap */}
        <mesh position={[0, 0.04, 0]}>
          <boxGeometry args={[0.28, 0.14, 0.34]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
        </mesh>
        <pointLight
          ref={phoneLightRef}
          position={[0, 0.08, 0]}
          color="#9ec9ff"
          intensity={phoneBuzzing ? 1.1 : 0.35}
          distance={2.2}
          decay={2}
        />
      </group>

      {/* ================= WINDOW + SPANISH BLINDS (x: 2.26, y: 1.42, z: -0.22) ================= */}
      <group name="window-and-blinds">
        {/* Distant Madrid night sky backdrop */}
        <mesh position={[3.05, 1.52, -0.22]} rotation={[0, -Math.PI / 2, 0]}>
          <planeGeometry args={[3.2, 2.5]} />
          <meshStandardMaterial
            map={textures.skyMap}
            emissiveMap={textures.skyMap}
            emissive="#8db4e8"
            emissiveIntensity={0.85}
            roughness={1}
          />
        </mesh>

        {/* Window recess & wooden sill (alfeizar) */}
        <mesh position={[2.26, 0.695, -0.22]} receiveShadow castShadow>
          <boxGeometry args={[0.24, 0.036, 1.44]} />
          <meshStandardMaterial color="#d2cec4" roughness={0.62} />
        </mesh>

        {/* Window frame & vertical mullion */}
        <group position={[2.32, 1.42, -0.22]}>
          <mesh position={[0, 0.7, 0]}>
            <boxGeometry args={[0.07, 0.055, 1.38]} />
            <meshStandardMaterial color="#d8d6cf" roughness={0.42} />
          </mesh>
          <mesh position={[0, -0.7, 0]}>
            <boxGeometry args={[0.07, 0.055, 1.38]} />
            <meshStandardMaterial color="#d8d6cf" roughness={0.42} />
          </mesh>
          <mesh position={[0, 0, -0.665]}>
            <boxGeometry args={[0.07, 1.42, 0.055]} />
            <meshStandardMaterial color="#d8d6cf" roughness={0.42} />
          </mesh>
          <mesh position={[0, 0, 0.665]}>
            <boxGeometry args={[0.07, 1.42, 0.055]} />
            <meshStandardMaterial color="#d8d6cf" roughness={0.42} />
          </mesh>
          <mesh position={[0, 0, 0]}>
            <boxGeometry args={[0.06, 1.38, 0.045]} />
            <meshStandardMaterial color="#d8d6cf" roughness={0.42} />
          </mesh>
          {/* Window glass panes */}
          <mesh position={[0.015, 0, 0]} rotation={[0, -Math.PI / 2, 0]}>
            <planeGeometry args={[1.3, 1.36]} />
            <meshPhysicalMaterial
              color="#a4c2e6"
              transparent
              opacity={0.18}
              roughness={0.08}
              metalness={0.1}
              reflectivity={0.9}
              clearcoat={1}
            />
          </mesh>
        </group>

        {/* Cajón de persiana española above window */}
        <mesh position={[2.22, 2.22, -0.22]} castShadow receiveShadow>
          <boxGeometry args={[0.2, 0.19, 1.44]} />
          <meshStandardMaterial color="#dcd8cf" roughness={0.55} />
        </mesh>

        {/* Interactive Spanish roller blinds (persiana con lamas horizontales) */}
        <group {...bindInteractable('blinds')}>
          {/* Invisible generous click/hover collider over full window */}
          <mesh position={[2.24, 1.42, -0.22]}>
            <boxGeometry args={[0.14, 1.46, 1.38]} />
            <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
          </mesh>

          <group ref={blindsGroupRef} position={[2.26, 1.42, -0.22]}>
            {slatIndices.map((idx) => {
              const yOffset = 0.66 - (idx / (SLAT_COUNT - 1)) * 1.32;
              return (
                <mesh
                  key={idx}
                  ref={(el) => {
                    slatRefs.current[idx] = el;
                  }}
                  position={[0, yOffset, 0]}
                  castShadow
                  receiveShadow
                >
                  <boxGeometry args={[0.014, 0.074, 1.32]} />
                  <meshStandardMaterial
                    color={hoveredId === 'blinds' ? '#e6e2d8' : '#c9c5bc'}
                    roughness={0.58}
                    metalness={0.08}
                  />
                </mesh>
              );
            })}
          </group>

          {/* Pull strap (cinta de persiana) on the side */}
          <mesh position={[2.28, 1.56, 0.54]}>
            <boxGeometry args={[0.012, 1.25, 0.022]} />
            <meshStandardMaterial color="#9e9a90" roughness={0.88} />
          </mesh>
          <mesh position={[2.27, 0.92, 0.54]}>
            <boxGeometry args={[0.036, 0.11, 0.044]} />
            <meshStandardMaterial color="#d4d0c7" roughness={0.5} />
          </mesh>
        </group>

        {/* Ribbed Spanish radiator below window */}
        <group position={[2.16, 0.34, -0.22]}>
          {radiatorFins.map((i) => {
            const zPos = -0.52 + (i / (RADIATOR_FIN_COUNT - 1)) * 1.04;
            return (
              <mesh key={i} position={[0, 0, zPos]} castShadow receiveShadow>
                <boxGeometry args={[0.11, 0.48, 0.048]} />
                <meshStandardMaterial color="#d9d7d0" roughness={0.36} metalness={0.28} />
              </mesh>
            );
          })}
          {/* Top & bottom manifold pipes */}
          <mesh position={[0, 0.19, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.022, 0.022, 1.12, 12]} />
            <meshStandardMaterial color="#cfcdc6" roughness={0.35} metalness={0.35} />
          </mesh>
          <mesh position={[0, -0.19, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.022, 0.022, 1.12, 12]} />
            <meshStandardMaterial color="#cfcdc6" roughness={0.35} metalness={0.35} />
          </mesh>
          {/* Thermostat valve */}
          <mesh position={[0, 0.19, 0.6]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.026, 0.024, 0.065, 14]} />
            <meshStandardMaterial color="#ecebe6" roughness={0.4} />
          </mesh>
        </group>
      </group>

      {/* ================= INTERACTIVE CEILING LAMP ([0, 2.68, -0.2]) ================= */}
      <group position={[0, 2.68, -0.2]} {...bindInteractable('switch')}>
        {/* Ceiling canopy */}
        <mesh position={[0, 0.055, 0]}>
          <cylinderGeometry args={[0.075, 0.085, 0.03, 20]} />
          <meshStandardMaterial color="#2a292b" metalness={0.65} roughness={0.4} />
        </mesh>
        {/* Suspension rod */}
        <mesh position={[0, -0.065, 0]}>
          <cylinderGeometry args={[0.008, 0.008, 0.22, 12]} />
          <meshStandardMaterial color="#262528" metalness={0.7} roughness={0.35} />
        </mesh>
        {/* Linen drum shade */}
        <mesh position={[0, -0.22, 0]} castShadow>
          <cylinderGeometry args={[0.24, 0.27, 0.2, 32, 1, true]} />
          <meshStandardMaterial
            map={textures.linenMap}
            color="#e7dfd0"
            emissive="#ffca85"
            emissiveIntensity={ceilingOn ? 0.65 : 0.01}
            roughness={0.86}
            side={THREE.DoubleSide}
          />
        </mesh>
        {/* Inner glowing bulb */}
        <mesh position={[0, -0.23, 0]}>
          <sphereGeometry args={[0.048, 16, 16]} />
          <meshStandardMaterial
            ref={ceilingBulbMatRef}
            color="#fff6e0"
            emissive="#ffce88"
            emissiveIntensity={ceilingOn ? 1.45 : 0.01}
            toneMapped={false}
          />
        </mesh>
        <pointLight
          ref={ceilingLightRef}
          position={[0, -0.34, 0]}
          color="#ffe0b2"
          intensity={ceilingOn ? 9.5 : 0}
          distance={9.5}
          decay={1.6}
          castShadow
          shadow-mapSize={[1024, 1024]}
          shadow-bias={-0.0005}
          shadow-normalBias={0.025}
        />
      </group>

      {/* ================= INTERACTIVE WARDROBE ([-1.92, 0, -1.05]) ================= */}
      <group
        name="wardrobe"
        position={[-1.92, 0, -1.05]}
        {...bindInteractable('wardrobe')}
      >
        {/* Pitch-black interior void */}
        <mesh position={[0.02, 1.08, 0]}>
          <boxGeometry args={[0.56, 2.08, 1.18]} />
          <meshBasicMaterial color="#020204" side={THREE.BackSide} />
        </mesh>

        {/* Hanging rod & dark coat silhouettes inside */}
        <mesh position={[0, 1.84, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.012, 0.012, 1.14, 10]} />
          <meshStandardMaterial color="#555860" metalness={0.75} roughness={0.35} />
        </mesh>
        <mesh position={[0.02, 1.38, -0.24]}>
          <boxGeometry args={[0.14, 0.88, 0.22]} />
          <meshStandardMaterial color="#0a0b0e" roughness={0.96} />
        </mesh>
        <mesh position={[0.01, 1.32, 0.06]}>
          <boxGeometry args={[0.16, 0.96, 0.26]} />
          <meshStandardMaterial color="#0d0d11" roughness={0.96} />
        </mesh>

        {/* Wardrobe wooden carcass (back, left, right, top, bottom) */}
        <mesh position={[-0.29, 1.08, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.04, 2.16, 1.24]} />
          <meshStandardMaterial
            map={textures.woodMap}
            roughnessMap={textures.woodRough}
            color="#3e271a"
            roughness={0.6}
          />
        </mesh>
        <mesh position={[0, 1.08, -0.6]} castShadow receiveShadow>
          <boxGeometry args={[0.62, 2.16, 0.04]} />
          <meshStandardMaterial
            map={textures.woodMap}
            bumpMap={textures.woodBump}
            bumpScale={0.012}
            roughnessMap={textures.woodRough}
            color="#462c1d"
            roughness={0.58}
          />
        </mesh>
        <mesh position={[0, 1.08, 0.6]} castShadow receiveShadow>
          <boxGeometry args={[0.62, 2.16, 0.04]} />
          <meshStandardMaterial
            map={textures.woodMap}
            bumpMap={textures.woodBump}
            bumpScale={0.012}
            roughnessMap={textures.woodRough}
            color="#462c1d"
            roughness={0.58}
          />
        </mesh>
        <mesh position={[0, 2.15, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.66, 0.06, 1.28]} />
          <meshStandardMaterial
            map={textures.woodMap}
            roughnessMap={textures.woodRough}
            color="#4a3020"
            roughness={0.56}
          />
        </mesh>
        <mesh position={[0, 0.04, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.62, 0.08, 1.24]} />
          <meshStandardMaterial
            map={textures.woodMap}
            color="#3b2518"
            roughness={0.62}
          />
        </mesh>

        {/* Fixed closed door (back half) */}
        <group position={[0.31, 1.1, -0.295]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.032, 2.04, 0.58]} />
            <meshStandardMaterial
              map={textures.woodMap}
              bumpMap={textures.woodBump}
              bumpScale={0.012}
              roughnessMap={textures.woodRough}
              color="#4f3322"
              roughness={0.54}
            />
          </mesh>
          <mesh position={[0.026, -0.02, 0.22]}>
            <cylinderGeometry args={[0.008, 0.008, 0.16, 10]} />
            <meshStandardMaterial color="#b39252" metalness={0.86} roughness={0.28} />
          </mesh>
        </group>

        {/* Interactive ajar/opening wardrobe door (front half, hinged at z = +0.585) */}
        <group ref={wardrobeDoorRef} position={[0.31, 1.1, 0.585]}>
          <mesh position={[0, 0, -0.29]} castShadow receiveShadow>
            <boxGeometry args={[0.032, 2.04, 0.58]} />
            <meshStandardMaterial
              map={textures.woodMap}
              bumpMap={textures.woodBump}
              bumpScale={0.012}
              roughnessMap={textures.woodRough}
              color={hoveredId === 'wardrobe' ? '#63412c' : '#523523'}
              roughness={0.54}
            />
          </mesh>
          <mesh position={[0.026, -0.02, -0.51]}>
            <cylinderGeometry args={[0.008, 0.008, 0.16, 10]} />
            <meshStandardMaterial color="#c4a25e" metalness={0.88} roughness={0.24} />
          </mesh>
        </group>
      </group>

      {/* ================= VERTICAL MIRROR ([-2.24, 1.42, 0.25]) ================= */}
      <group
        name="wall-mirror"
        position={[-2.24, 1.42, 0.25]}
        rotation={[0, Math.PI / 2, 0]}
        {...bindInteractable('mirror')}
      >
        {/* Metallic outer frame */}
        <mesh castShadow receiveShadow>
          <boxGeometry args={[0.64, 1.4, 0.032]} />
          <meshStandardMaterial
            color={hoveredId === 'mirror' ? '#3a3530' : '#23201e'}
            metalness={0.84}
            roughness={0.32}
          />
        </mesh>
        {/* Reflective glass surface */}
        <mesh position={[0, 0, 0.019]}>
          <planeGeometry args={[0.58, 1.34]} />
          <meshPhysicalMaterial
            color="#a9b8cc"
            metalness={0.96}
            roughness={0.04}
            clearcoat={1}
            clearcoatRoughness={0.03}
            reflectivity={1}
            envMapIntensity={1.85}
          />
        </mesh>
      </group>

      {/* ================= DESK + CHAIR + BOOKS + MONOCHROME ART ================= */}
      <group name="desk-corner">
        {/* Desk at front-right corner */}
        <group position={[1.48, 0, -2.2]}>
          {/* Tabletop */}
          <mesh position={[0, 0.74, 0]} castShadow receiveShadow>
            <boxGeometry args={[1.16, 0.038, 0.56]} />
            <meshStandardMaterial
              map={textures.woodMap}
              bumpMap={textures.woodBump}
              bumpScale={0.01}
              roughnessMap={textures.woodRough}
              color="#523523"
              roughness={0.5}
            />
          </mesh>
          {/* Steel legs */}
          {[
            [-0.53, 0.365, -0.23],
            [0.53, 0.365, -0.23],
            [-0.53, 0.365, 0.23],
            [0.53, 0.365, 0.23],
          ].map(([lx, ly, lz], i) => (
            <mesh key={i} position={[lx, ly, lz]} castShadow>
              <boxGeometry args={[0.032, 0.73, 0.032]} />
              <meshStandardMaterial color="#1f2024" metalness={0.76} roughness={0.4} />
            </mesh>
          ))}
          {/* Side drawer module */}
          <mesh position={[0.34, 0.58, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.38, 0.28, 0.48]} />
            <meshStandardMaterial
              map={textures.woodMap}
              roughnessMap={textures.woodRough}
              color="#472d1e"
              roughness={0.56}
            />
          </mesh>

          {/* Stacked books */}
          <group position={[0.32, 0.759, -0.08]}>
            <mesh position={[0, 0.018, 0]} rotation={[0, 0.08, 0]} castShadow>
              <boxGeometry args={[0.21, 0.036, 0.15]} />
              <meshStandardMaterial color="#2a3544" roughness={0.82} />
            </mesh>
            <mesh position={[0.01, 0.052, 0.005]} rotation={[0, -0.14, 0]} castShadow>
              <boxGeometry args={[0.19, 0.032, 0.14]} />
              <meshStandardMaterial color="#592826" roughness={0.84} />
            </mesh>
            <mesh position={[-0.005, 0.082, -0.004]} rotation={[0, 0.22, 0]} castShadow>
              <boxGeometry args={[0.175, 0.028, 0.13]} />
              <meshStandardMaterial color="#3c4636" roughness={0.85} />
            </mesh>
          </group>

          {/* Closed notebook & pen cup */}
          <mesh position={[-0.14, 0.768, 0.04]} rotation={[0, -0.18, 0]} castShadow>
            <boxGeometry args={[0.22, 0.018, 0.16]} />
            <meshStandardMaterial color="#212328" roughness={0.78} />
          </mesh>
          <mesh position={[-0.42, 0.805, -0.14]} castShadow>
            <cylinderGeometry args={[0.034, 0.03, 0.095, 16]} />
            <meshStandardMaterial color="#2a2b30" roughness={0.55} metalness={0.35} />
          </mesh>
        </group>

        {/* Study chair tucked slightly askew */}
        <group position={[1.42, 0, -1.62]} rotation={[0, -0.34, 0]}>
          {/* Seat */}
          <mesh position={[0, 0.45, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.44, 0.045, 0.44]} />
            <meshStandardMaterial
              map={textures.linenMap}
              color="#33353b"
              roughness={0.9}
            />
          </mesh>
          {/* Backrest */}
          <mesh position={[0, 0.72, 0.2]} rotation={[0.08, 0, 0]} castShadow>
            <boxGeometry args={[0.42, 0.36, 0.04]} />
            <meshStandardMaterial
              map={textures.linenMap}
              color="#2f3137"
              roughness={0.9}
            />
          </mesh>
          {/* Chair legs & uprights */}
          {[
            [-0.19, 0.225, -0.19],
            [0.19, 0.225, -0.19],
            [-0.19, 0.225, 0.19],
            [0.19, 0.225, 0.19],
          ].map(([cx, cy, cz], i) => (
            <mesh key={i} position={[cx, cy, cz]} castShadow>
              <cylinderGeometry args={[0.014, 0.012, 0.45, 10]} />
              <meshStandardMaterial color="#24201d" roughness={0.58} metalness={0.3} />
            </mesh>
          ))}
          <mesh position={[-0.17, 0.58, 0.195]}>
            <cylinderGeometry args={[0.012, 0.012, 0.28, 10]} />
            <meshStandardMaterial color="#24201d" roughness={0.58} metalness={0.3} />
          </mesh>
          <mesh position={[0.17, 0.58, 0.195]}>
            <cylinderGeometry args={[0.012, 0.012, 0.28, 10]} />
            <meshStandardMaterial color="#24201d" roughness={0.58} metalness={0.3} />
          </mesh>
        </group>

        {/* Framed monochrome artwork (framedArtMap) above desk */}
        <group position={[1.48, 1.66, -2.57]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.66, 0.84, 0.032]} />
            <meshStandardMaterial color="#1e1c1a" roughness={0.48} metalness={0.22} />
          </mesh>
          <mesh position={[0, 0, 0.018]}>
            <planeGeometry args={[0.58, 0.76]} />
            <meshStandardMaterial
              map={textures.framedArtMap}
              roughness={0.42}
              metalness={0.05}
            />
          </mesh>
        </group>
      </group>

      {/* ================= POSTPROCESSING PIPELINE ================= */}
      <EffectComposer multisampling={4}>
        <Bloom mipmapBlur luminanceThreshold={0.85} intensity={0.65} />
        <ChromaticAberration
          blendFunction={BlendFunction.NORMAL}
          offset={chromaticOffset}
          radialModulation={false}
          modulationOffset={0.15}
        />
        <Noise opacity={0.045} />
        <Vignette eskil={false} offset={0.28} darkness={0.42} />
        <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      </EffectComposer>
    </>
  );
}
