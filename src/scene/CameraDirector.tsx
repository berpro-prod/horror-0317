import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

export type CameraMode =
  | 'title'
  | 'waking'
  | 'free'
  | 'phone'
  | 'cutscene_knock'
  | 'cutscene_hallway';

export type LookTarget = 'door' | 'nightstand' | 'window' | 'wardrobe' | null;

export interface CameraDirectorProps {
  mode: CameraMode;
  lookTarget: LookTarget;
  onLookTargetHandled: () => void;
  onCutsceneEnd: (finishedMode: CameraMode) => void;
  shakeIntensity: number;
}

const WORLD_UP = new THREE.Vector3(0, 1, 0);
const LOCAL_Z = new THREE.Vector3(0, 0, 1);

const SEATED_EYE_POS = new THREE.Vector3(0.0, 1.32, 1.65);
const DEFAULT_DOOR_GAZE = new THREE.Vector3(0.0, 1.15, -2.55);

const TITLE_POS = new THREE.Vector3(0.45, 1.45, 1.85);
const TITLE_LOOK = new THREE.Vector3(-0.55, 0.92, -0.5);

const WAKING_START_POS = new THREE.Vector3(0.0, 0.92, 2.02);
const WAKING_CEILING_LOOK = new THREE.Vector3(0.25, 2.15, -0.4);
const WAKING_PHONE_LOOK = new THREE.Vector3(-1.12, 0.68, 1.18);
const WAKING_START_ROLL = -0.08;
const WAKING_DURATION = 4.8;

const PHONE_CAM_POS = new THREE.Vector3(-0.86, 0.88, 1.4);
const PHONE_LOOK_TARGET = new THREE.Vector3(-1.12, 0.64, 1.18);

const KNOCK_DOOR_LOOK = new THREE.Vector3(0.0, 1.12, -2.58);
const KNOCK_DOLLY_POS = new THREE.Vector3(0.0, 1.28, 1.18);
const KNOCK_DURATION = 3.8;
const KNOCK_BEATS = [0.1, 0.62, 1.22, 1.95] as const;

const HALLWAY_SILHOUETTE_LOOK = new THREE.Vector3(0.0, 1.22, -4.6);
const HALLWAY_END_POS = new THREE.Vector3(0.0, 1.26, 0.55);
const HALLWAY_DURATION = 5.2;

const LOOK_TARGET_COORDS: Record<Exclude<LookTarget, null>, THREE.Vector3> = {
  door: new THREE.Vector3(0.0, 1.05, -2.58),
  nightstand: new THREE.Vector3(-1.12, 0.64, 1.18),
  window: new THREE.Vector3(2.24, 1.42, -0.22),
  wardrobe: new THREE.Vector3(-1.92, 1.25, -1.05),
};

const YAW_MIN = -2.05;
const YAW_MAX = 2.05;
const PITCH_MIN = -0.78;
const PITCH_MAX = 0.68;
const DRAG_SENSITIVITY = 0.0038;
const MAX_DT = 0.05;

function smootherstep(x: number): number {
  const t = THREE.MathUtils.clamp(x, 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function easeOutCubic(x: number): number {
  const t = THREE.MathUtils.clamp(x, 0, 1);
  const inv = 1 - t;
  return 1 - inv * inv * inv;
}

function easeOutQuart(x: number): number {
  const t = THREE.MathUtils.clamp(x, 0, 1);
  const inv = 1 - t;
  return 1 - inv * inv * inv * inv;
}

function computeYawPitch(
  eye: THREE.Vector3,
  target: THREE.Vector3,
  out: { yaw: number; pitch: number },
  scratchDir: THREE.Vector3
): void {
  scratchDir.subVectors(target, eye).normalize();
  out.yaw = Math.atan2(-scratchDir.x, -scratchDir.z);
  out.pitch = Math.asin(THREE.MathUtils.clamp(scratchDir.y, -1, 1));
}

function setLookAtQuaternion(
  eye: THREE.Vector3,
  target: THREE.Vector3,
  roll: number,
  outQuat: THREE.Quaternion,
  scratchMatrix: THREE.Matrix4,
  scratchRollQuat: THREE.Quaternion
): void {
  scratchMatrix.lookAt(eye, target, WORLD_UP);
  outQuat.setFromRotationMatrix(scratchMatrix);
  if (roll !== 0) {
    scratchRollQuat.setFromAxisAngle(LOCAL_Z, roll);
    outQuat.multiply(scratchRollQuat);
  }
}

export function CameraDirector(props: CameraDirectorProps): null {
  const { mode, lookTarget, onLookTargetHandled, onCutsceneEnd, shakeIntensity } = props;
  const { camera, gl } = useThree();

  const modeRef = useRef<CameraMode>(mode);
  modeRef.current = mode;

  const onCutsceneEndRef = useRef(onCutsceneEnd);
  onCutsceneEndRef.current = onCutsceneEnd;

  const onLookTargetHandledRef = useRef(onLookTargetHandled);
  onLookTargetHandledRef.current = onLookTargetHandled;

  const initializedRef = useRef(false);
  const baseFovRef = useRef<number>(
    camera instanceof THREE.PerspectiveCamera ? camera.fov : 55
  );

  const basePosRef = useRef(new THREE.Vector3().copy(SEATED_EYE_POS));
  const startPosRef = useRef(new THREE.Vector3().copy(SEATED_EYE_POS));
  const startQuatRef = useRef(new THREE.Quaternion());

  const cutsceneTimeRef = useRef(0);
  const cutsceneEndedRef = useRef(false);

  const activeShakeRef = useRef(0);

  const yawRef = useRef(0);
  const pitchRef = useRef(0);
  const targetYawRef = useRef(0);
  const targetPitchRef = useRef(0);
  const velYawRef = useRef(0);
  const velPitchRef = useRef(0);
  const autoLookActiveRef = useRef(false);

  const isDraggingRef = useRef(false);
  const activePointerIdRef = useRef<number | null>(null);
  const pointerStartXRef = useRef(0);
  const pointerStartYRef = useRef(0);
  const lastPointerXRef = useRef(0);
  const lastPointerYRef = useRef(0);

  const scratchRef = useRef({
    vecA: new THREE.Vector3(),
    vecB: new THREE.Vector3(),
    shakeOffset: new THREE.Vector3(),
    quatA: new THREE.Quaternion(),
    quatB: new THREE.Quaternion(),
    quatC: new THREE.Quaternion(),
    rollQuat: new THREE.Quaternion(),
    matrix: new THREE.Matrix4(),
    euler: new THREE.Euler(0, 0, 0, 'YXZ'),
    angles: { yaw: 0, pitch: 0 },
  });

  useEffect(() => {
    if (shakeIntensity > 0) {
      activeShakeRef.current = Math.max(activeShakeRef.current, shakeIntensity);
    }
  }, [shakeIntensity]);

  useEffect(() => {
    const s = scratchRef.current;

    if (!initializedRef.current) {
      initializedRef.current = true;
      if (camera instanceof THREE.PerspectiveCamera) {
        baseFovRef.current = camera.fov;
      }

      if (mode === 'title') {
        basePosRef.current.copy(TITLE_POS);
        setLookAtQuaternion(TITLE_POS, TITLE_LOOK, 0, camera.quaternion, s.matrix, s.rollQuat);
      } else if (mode === 'waking') {
        basePosRef.current.copy(WAKING_START_POS);
        setLookAtQuaternion(
          WAKING_START_POS,
          WAKING_CEILING_LOOK,
          WAKING_START_ROLL,
          camera.quaternion,
          s.matrix,
          s.rollQuat
        );
      } else if (mode === 'phone') {
        basePosRef.current.copy(PHONE_CAM_POS);
        setLookAtQuaternion(
          PHONE_CAM_POS,
          PHONE_LOOK_TARGET,
          0,
          camera.quaternion,
          s.matrix,
          s.rollQuat
        );
      } else {
        basePosRef.current.copy(SEATED_EYE_POS);
        setLookAtQuaternion(
          SEATED_EYE_POS,
          DEFAULT_DOOR_GAZE,
          0,
          camera.quaternion,
          s.matrix,
          s.rollQuat
        );
      }
      camera.position.copy(basePosRef.current);
    }

    cutsceneTimeRef.current = 0;
    cutsceneEndedRef.current = false;
    isDraggingRef.current = false;
    activePointerIdRef.current = null;
    velYawRef.current = 0;
    velPitchRef.current = 0;
    autoLookActiveRef.current = false;

    if (mode === 'waking') {
      basePosRef.current.copy(WAKING_START_POS);
      setLookAtQuaternion(
        WAKING_START_POS,
        WAKING_CEILING_LOOK,
        WAKING_START_ROLL,
        camera.quaternion,
        s.matrix,
        s.rollQuat
      );
      camera.position.copy(basePosRef.current);
    }

    startPosRef.current.copy(basePosRef.current);
    startQuatRef.current.copy(camera.quaternion);

    if (mode === 'free') {
      camera.rotation.order = 'YXZ';
      s.euler.setFromQuaternion(camera.quaternion, 'YXZ');
      const clampedYaw = THREE.MathUtils.clamp(s.euler.y, YAW_MIN, YAW_MAX);
      const clampedPitch = THREE.MathUtils.clamp(s.euler.x, PITCH_MIN, PITCH_MAX);
      yawRef.current = clampedYaw;
      pitchRef.current = clampedPitch;
      targetYawRef.current = clampedYaw;
      targetPitchRef.current = clampedPitch;
    }
  }, [mode, camera]);

  useEffect(() => {
    if (mode !== 'free' || lookTarget === null) {
      return;
    }

    const s = scratchRef.current;
    const targetCoords = LOOK_TARGET_COORDS[lookTarget];
    computeYawPitch(SEATED_EYE_POS, targetCoords, s.angles, s.vecA);

    targetYawRef.current = THREE.MathUtils.clamp(s.angles.yaw, YAW_MIN, YAW_MAX);
    targetPitchRef.current = THREE.MathUtils.clamp(s.angles.pitch, PITCH_MIN, PITCH_MAX);
    velYawRef.current = 0;
    velPitchRef.current = 0;
    autoLookActiveRef.current = true;

    onLookTargetHandledRef.current();
  }, [lookTarget, mode]);

  useEffect(() => {
    const domElement = gl.domElement;

    const handlePointerDown = (event: PointerEvent): void => {
      if (modeRef.current !== 'free' || activePointerIdRef.current !== null) {
        return;
      }
      if (event.pointerType === 'mouse' && event.button !== 0) {
        return;
      }

      isDraggingRef.current = false;
      activePointerIdRef.current = event.pointerId;
      pointerStartXRef.current = event.clientX;
      pointerStartYRef.current = event.clientY;
      lastPointerXRef.current = event.clientX;
      lastPointerYRef.current = event.clientY;
    };

    const handlePointerMove = (event: PointerEvent): void => {
      if (activePointerIdRef.current === null || event.pointerId !== activePointerIdRef.current) {
        return;
      }
      if (modeRef.current !== 'free') {
        isDraggingRef.current = false;
        activePointerIdRef.current = null;
        try {
          if (domElement.hasPointerCapture(event.pointerId)) {
            domElement.releasePointerCapture(event.pointerId);
          }
        } catch {
          // Ignore release errors
        }
        return;
      }

      if (!isDraggingRef.current) {
        const totalDx = event.clientX - pointerStartXRef.current;
        const totalDy = event.clientY - pointerStartYRef.current;
        if (Math.hypot(totalDx, totalDy) <= 6) {
          return;
        }
        isDraggingRef.current = true;
        autoLookActiveRef.current = false;
        velYawRef.current = 0;
        velPitchRef.current = 0;
        lastPointerXRef.current = event.clientX;
        lastPointerYRef.current = event.clientY;
        try {
          domElement.setPointerCapture(event.pointerId);
        } catch {
          // Ignore capture errors for synthetic or detached pointer events
        }
        return;
      }

      const dx = event.clientX - lastPointerXRef.current;
      const dy = event.clientY - lastPointerYRef.current;
      lastPointerXRef.current = event.clientX;
      lastPointerYRef.current = event.clientY;

      const deltaYaw = -dx * DRAG_SENSITIVITY;
      const deltaPitch = -dy * DRAG_SENSITIVITY;

      targetYawRef.current = THREE.MathUtils.clamp(
        targetYawRef.current + deltaYaw,
        YAW_MIN,
        YAW_MAX
      );
      targetPitchRef.current = THREE.MathUtils.clamp(
        targetPitchRef.current + deltaPitch,
        PITCH_MIN,
        PITCH_MAX
      );

      velYawRef.current = THREE.MathUtils.lerp(velYawRef.current, deltaYaw * 42, 0.35);
      velPitchRef.current = THREE.MathUtils.lerp(velPitchRef.current, deltaPitch * 42, 0.35);
    };

    const endDrag = (event: PointerEvent): void => {
      if (event.pointerId !== activePointerIdRef.current) {
        return;
      }
      isDraggingRef.current = false;
      activePointerIdRef.current = null;
      try {
        if (domElement.hasPointerCapture(event.pointerId)) {
          domElement.releasePointerCapture(event.pointerId);
        }
      } catch {
        // Ignore release errors
      }
    };

    domElement.addEventListener('pointerdown', handlePointerDown);
    domElement.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);

    return () => {
      domElement.removeEventListener('pointerdown', handlePointerDown);
      domElement.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', endDrag);
      window.removeEventListener('pointercancel', endDrag);
    };
  }, [gl]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, MAX_DT);
    const elapsed = state.clock.elapsedTime;
    const s = scratchRef.current;
    const currentMode = modeRef.current;

    let extraShake = 0;
    let targetFov = baseFovRef.current;

    if (currentMode === 'title') {
      s.vecA.set(
        TITLE_POS.x + Math.cos(elapsed * 0.42) * 0.025,
        TITLE_POS.y + Math.sin(elapsed * 0.65) * 0.018,
        TITLE_POS.z + Math.sin(elapsed * 0.35) * 0.015
      );
      basePosRef.current.lerp(s.vecA, 1 - Math.exp(-3.5 * dt));

      s.vecB.set(
        TITLE_LOOK.x + Math.sin(elapsed * 0.32) * 0.03,
        TITLE_LOOK.y + Math.cos(elapsed * 0.5) * 0.015,
        TITLE_LOOK.z
      );
      setLookAtQuaternion(
        basePosRef.current,
        s.vecB,
        Math.sin(elapsed * 0.38) * 0.008,
        s.quatA,
        s.matrix,
        s.rollQuat
      );
      camera.quaternion.slerp(s.quatA, 1 - Math.exp(-3.5 * dt));
    } else if (currentMode === 'waking') {
      cutsceneTimeRef.current = Math.min(cutsceneTimeRef.current + dt, WAKING_DURATION);
      const t = cutsceneTimeRef.current;

      const sitUpP = smootherstep((t - 0.6) / 1.9);
      basePosRef.current.lerpVectors(WAKING_START_POS, SEATED_EYE_POS, sitUpP);
      basePosRef.current.y += Math.sin(elapsed * 1.4) * 0.006;

      const rollP = smootherstep((t - 0.75) / 1.75);
      const roll =
        THREE.MathUtils.lerp(WAKING_START_ROLL, 0, rollP) +
        Math.sin(elapsed * 0.9) * 0.004 * (1 - rollP);

      setLookAtQuaternion(
        basePosRef.current,
        WAKING_CEILING_LOOK,
        roll,
        s.quatA,
        s.matrix,
        s.rollQuat
      );
      setLookAtQuaternion(
        basePosRef.current,
        LOOK_TARGET_COORDS.window,
        roll * 0.5,
        s.quatB,
        s.matrix,
        s.rollQuat
      );
      setLookAtQuaternion(
        basePosRef.current,
        WAKING_PHONE_LOOK,
        0,
        s.quatC,
        s.matrix,
        s.rollQuat
      );

      if (t < 1.0) {
        camera.quaternion.copy(s.quatA);
      } else if (t < 2.25) {
        const panToWindow = smootherstep((t - 1.0) / 1.25);
        camera.quaternion.copy(s.quatA).slerp(s.quatB, panToWindow);
      } else if (t < 3.25) {
        camera.quaternion.copy(s.quatB);
      } else if (t < 4.55) {
        const panToPhone = smootherstep((t - 3.25) / 1.3);
        camera.quaternion.copy(s.quatB).slerp(s.quatC, panToPhone);
      } else {
        camera.quaternion.copy(s.quatC);
      }

      if (t >= WAKING_DURATION && !cutsceneEndedRef.current) {
        cutsceneEndedRef.current = true;
        onCutsceneEndRef.current('waking');
      }
    } else if (currentMode === 'free') {
      camera.rotation.order = 'YXZ';

      if (!isDraggingRef.current && !autoLookActiveRef.current) {
        targetYawRef.current = THREE.MathUtils.clamp(
          targetYawRef.current + velYawRef.current * dt,
          YAW_MIN,
          YAW_MAX
        );
        targetPitchRef.current = THREE.MathUtils.clamp(
          targetPitchRef.current + velPitchRef.current * dt,
          PITCH_MIN,
          PITCH_MAX
        );
        velYawRef.current = THREE.MathUtils.damp(velYawRef.current, 0, 7.5, dt);
        velPitchRef.current = THREE.MathUtils.damp(velPitchRef.current, 0, 7.5, dt);
      }

      const rotSmooth = autoLookActiveRef.current ? 5.2 : 12.0;
      yawRef.current = THREE.MathUtils.damp(yawRef.current, targetYawRef.current, rotSmooth, dt);
      pitchRef.current = THREE.MathUtils.damp(
        pitchRef.current,
        targetPitchRef.current,
        rotSmooth,
        dt
      );

      if (
        autoLookActiveRef.current &&
        Math.abs(yawRef.current - targetYawRef.current) < 0.004 &&
        Math.abs(pitchRef.current - targetPitchRef.current) < 0.004
      ) {
        autoLookActiveRef.current = false;
      }

      const breathY = Math.sin(elapsed * 1.45) * 0.0085;
      const breathPitch = Math.sin(elapsed * 1.45 - 0.5) * 0.0045;
      const breathRoll = Math.sin(elapsed * 0.72) * 0.003;

      s.vecA.set(SEATED_EYE_POS.x, SEATED_EYE_POS.y + breathY, SEATED_EYE_POS.z);
      basePosRef.current.lerp(s.vecA, 1 - Math.exp(-6.0 * dt));

      camera.rotation.set(pitchRef.current + breathPitch, yawRef.current, breathRoll, 'YXZ');
    } else if (currentMode === 'phone') {
      const breathY = Math.sin(elapsed * 1.3) * 0.004;
      s.vecA.set(PHONE_CAM_POS.x, PHONE_CAM_POS.y + breathY, PHONE_CAM_POS.z);
      basePosRef.current.lerp(s.vecA, 1 - Math.exp(-5.5 * dt));

      setLookAtQuaternion(
        basePosRef.current,
        PHONE_LOOK_TARGET,
        Math.sin(elapsed * 0.8) * 0.003,
        s.quatA,
        s.matrix,
        s.rollQuat
      );
      camera.quaternion.slerp(s.quatA, 1 - Math.exp(-6.5 * dt));
      targetFov = baseFovRef.current - 8;
    } else if (currentMode === 'cutscene_knock') {
      cutsceneTimeRef.current = Math.min(cutsceneTimeRef.current + dt, KNOCK_DURATION);
      const t = cutsceneTimeRef.current;

      const dollyP = smootherstep((t - 0.18) / 3.3);
      basePosRef.current.lerpVectors(startPosRef.current, KNOCK_DOLLY_POS, dollyP);

      const turnP = easeOutQuart(t / 0.36);
      const dreadRoll = Math.sin(t * 2.2) * 0.014 * Math.min(t / 0.5, 1);
      setLookAtQuaternion(
        basePosRef.current,
        KNOCK_DOOR_LOOK,
        dreadRoll,
        s.quatA,
        s.matrix,
        s.rollQuat
      );
      camera.quaternion.copy(startQuatRef.current).slerp(s.quatA, turnP);

      for (let i = 0; i < KNOCK_BEATS.length; i += 1) {
        const beat = KNOCK_BEATS[i];
        if (t >= beat && t < beat + 0.34) {
          extraShake += Math.exp(-(t - beat) * 14) * 0.42;
        }
      }

      targetFov = baseFovRef.current + 7.5 * dollyP;

      if (t >= KNOCK_DURATION && !cutsceneEndedRef.current) {
        cutsceneEndedRef.current = true;
        onCutsceneEndRef.current('cutscene_knock');
      }
    } else if (currentMode === 'cutscene_hallway') {
      cutsceneTimeRef.current = Math.min(cutsceneTimeRef.current + dt, HALLWAY_DURATION);
      const t = cutsceneTimeRef.current;

      const moveP = smootherstep(t / 4.9);
      basePosRef.current.lerpVectors(startPosRef.current, HALLWAY_END_POS, moveP);

      const lockP = easeOutCubic(t / 0.55);
      const tension = smootherstep(t / 5.0);
      const roll = 0.042 * smootherstep(t / 4.2) + Math.sin(t * 1.35) * 0.008;

      setLookAtQuaternion(
        basePosRef.current,
        HALLWAY_SILHOUETTE_LOOK,
        roll,
        s.quatA,
        s.matrix,
        s.rollQuat
      );
      camera.quaternion.copy(startQuatRef.current).slerp(s.quatA, lockP);

      extraShake += 0.02 + tension * 0.095;
      targetFov = baseFovRef.current - 6.5 * tension;

      if (t >= HALLWAY_DURATION && !cutsceneEndedRef.current) {
        cutsceneEndedRef.current = true;
        onCutsceneEndRef.current('cutscene_hallway');
      }
    }

    if (camera instanceof THREE.PerspectiveCamera) {
      const nextFov = THREE.MathUtils.damp(camera.fov, targetFov, 5.5, dt);
      if (Math.abs(nextFov - camera.fov) > 0.002) {
        camera.fov = nextFov;
        camera.updateProjectionMatrix();
      }
    }

    activeShakeRef.current = THREE.MathUtils.damp(activeShakeRef.current, 0, 5.2, dt);
    if (activeShakeRef.current < 0.0005) {
      activeShakeRef.current = 0;
    }

    const totalShake = Math.min(activeShakeRef.current + extraShake, 2.0);
    if (totalShake > 0.0005) {
      const amp = totalShake * 0.085;
      s.shakeOffset.set(
        (Math.sin(elapsed * 53.7) * 0.6 + Math.cos(elapsed * 97.3) * 0.4) * amp,
        (Math.cos(elapsed * 61.1) * 0.65 + Math.sin(elapsed * 113.9) * 0.35) * amp,
        (Math.sin(elapsed * 43.3) * 0.5 + Math.cos(elapsed * 83.1) * 0.5) * amp * 0.6
      );
      camera.position.copy(basePosRef.current).add(s.shakeOffset);
    } else {
      camera.position.copy(basePosRef.current);
    }
  });

  return null;
}
