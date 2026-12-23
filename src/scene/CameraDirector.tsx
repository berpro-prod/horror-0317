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
  doorOpen?: boolean;
  moveInputRef?: { current: { x: number; y: number } };
}

const WORLD_UP = new THREE.Vector3(0, 1, 0);
const LOCAL_Z = new THREE.Vector3(0, 0, 1);

const SEATED_EYE_HEIGHT = 1.38;
const STANDING_EYE_HEIGHT = 1.56;
const SEATED_EYE_POS = new THREE.Vector3(0.0, SEATED_EYE_HEIGHT, 1.45);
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

const PITCH_MIN = -0.78;
const PITCH_MAX = 0.68;
const DRAG_SENSITIVITY = 0.0038;
const MAX_DT = 0.05;

const WALK_SPEED = 2.15;
const WALK_BOB_AMPLITUDE = 0.032;

const ROOM_MIN_X = -1.85;
const ROOM_MAX_X = 1.85;
const ROOM_MIN_Z = -2.18;
const ROOM_MAX_Z = 2.05;

const BED_MIN_X = -0.88;
const BED_MAX_X = 0.88;
const BED_MIN_Z = 0.62;
const BED_MAX_Z = 2.25;

const DOORWAY_ENTRY_HALF_WIDTH = 0.40;
const DOORWAY_HALF_WIDTH = 0.38;
const HALLWAY_HALF_WIDTH = 0.45;
const HALLWAY_MIN_Z = -6.6;

const MOVEMENT_KEYS = new Set<string>([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
]);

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

function shortestAngleDelta(from: number, to: number): number {
  let delta = (to - from) % (Math.PI * 2);
  if (delta > Math.PI) {
    delta -= Math.PI * 2;
  } else if (delta < -Math.PI) {
    delta += Math.PI * 2;
  }
  return delta;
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

function isTextInputFocused(target: EventTarget | null): boolean {
  const checkElement = (el: EventTarget | null): boolean => {
    if (!(el instanceof HTMLElement)) {
      return false;
    }
    const tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || el.isContentEditable;
  };
  return checkElement(target) || checkElement(document.activeElement);
}

function isInsideBed(x: number, z: number): boolean {
  return x > BED_MIN_X && x < BED_MAX_X && z > BED_MIN_Z && z < BED_MAX_Z;
}

function getHallwayHalfWidth(z: number): number {
  if (z <= -2.45) {
    return HALLWAY_HALF_WIDTH;
  }
  const t = THREE.MathUtils.clamp((ROOM_MIN_Z - z) / 0.27, 0, 1);
  return THREE.MathUtils.lerp(DOORWAY_HALF_WIDTH, HALLWAY_HALF_WIDTH, t);
}

function resolveMovement(
  prevX: number,
  prevZ: number,
  desiredX: number,
  desiredZ: number,
  doorOpen: boolean,
  avoidBed: boolean,
  out: { x: number; z: number }
): void {
  let x = desiredX;
  let z = desiredZ;

  if (prevZ >= ROOM_MIN_Z) {
    x = THREE.MathUtils.clamp(x, ROOM_MIN_X, ROOM_MAX_X);
    if (doorOpen && z < ROOM_MIN_Z && Math.abs(x) < DOORWAY_ENTRY_HALF_WIDTH) {
      z = Math.max(z, HALLWAY_MIN_Z);
      const halfW = getHallwayHalfWidth(z);
      x = THREE.MathUtils.clamp(x, -halfW, halfW);
    } else {
      z = THREE.MathUtils.clamp(z, ROOM_MIN_Z, ROOM_MAX_Z);
    }
  } else {
    if (doorOpen && z >= ROOM_MIN_Z) {
      z = Math.min(z, ROOM_MAX_Z);
      x = THREE.MathUtils.clamp(x, ROOM_MIN_X, ROOM_MAX_X);
    } else {
      const maxHallZ = doorOpen ? ROOM_MIN_Z : ROOM_MIN_Z - 0.02;
      z = THREE.MathUtils.clamp(z, HALLWAY_MIN_Z, maxHallZ);
      const halfW = getHallwayHalfWidth(z);
      x = THREE.MathUtils.clamp(x, -halfW, halfW);
    }
  }

  if (avoidBed && isInsideBed(x, z)) {
    let resolvedX = x;
    let resolvedZ = z;

    if (isInsideBed(resolvedX, prevZ)) {
      resolvedX = prevX <= 0 ? BED_MIN_X : BED_MAX_X;
    }
    if (isInsideBed(resolvedX, resolvedZ)) {
      resolvedZ = BED_MIN_Z;
    }

    if (isInsideBed(resolvedX, resolvedZ)) {
      const distLeft = Math.abs(resolvedX - BED_MIN_X);
      const distRight = Math.abs(BED_MAX_X - resolvedX);
      const distFront = Math.abs(resolvedZ - BED_MIN_Z);
      if (distFront <= distLeft && distFront <= distRight) {
        resolvedZ = BED_MIN_Z;
      } else if (distLeft <= distRight) {
        resolvedX = BED_MIN_X;
      } else {
        resolvedX = BED_MAX_X;
      }
    }

    x = THREE.MathUtils.clamp(resolvedX, ROOM_MIN_X, ROOM_MAX_X);
    z = THREE.MathUtils.clamp(resolvedZ, ROOM_MIN_Z, ROOM_MAX_Z);
  }

  out.x = x;
  out.z = z;
}

export function CameraDirector(props: CameraDirectorProps): null {
  const {
    mode,
    lookTarget,
    onLookTargetHandled,
    onCutsceneEnd,
    shakeIntensity,
    doorOpen = false,
    moveInputRef,
  } = props;
  const { camera, gl } = useThree();

  const modeRef = useRef<CameraMode>(mode);
  const prevModeRef = useRef<CameraMode>(mode);
  modeRef.current = mode;

  const doorOpenRef = useRef<boolean>(doorOpen);
  doorOpenRef.current = doorOpen;

  const moveInputPropRef = useRef(moveInputRef);
  moveInputPropRef.current = moveInputRef;

  const onCutsceneEndRef = useRef(onCutsceneEnd);
  onCutsceneEndRef.current = onCutsceneEnd;

  const onLookTargetHandledRef = useRef(onLookTargetHandled);
  onLookTargetHandledRef.current = onLookTargetHandled;

  const initializedRef = useRef(false);
  const baseFovRef = useRef<number>(
    camera instanceof THREE.PerspectiveCamera ? camera.fov : 55
  );

  const playerPosRef = useRef(new THREE.Vector3().copy(SEATED_EYE_POS));
  const savedPlayerPosRef = useRef(new THREE.Vector3().copy(SEATED_EYE_POS));
  const hasSavedCutscenePosRef = useRef(false);

  const hasStoodUpRef = useRef(false);
  const standBlendRef = useRef(0);
  const hasLeftBedRef = useRef(false);
  const walkPhaseRef = useRef(0);
  const bobWeightRef = useRef(0);
  const returnTimerRef = useRef(0);

  const pressedKeysRef = useRef<Set<string>>(new Set());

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
    resolved: { x: 0, z: 0 },
  });

  useEffect(() => {
    if (shakeIntensity > 0) {
      activeShakeRef.current = Math.max(activeShakeRef.current, shakeIntensity);
    }
  }, [shakeIntensity]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (!MOVEMENT_KEYS.has(event.code)) {
        return;
      }
      if (isTextInputFocused(event.target)) {
        return;
      }
      if (
        modeRef.current === 'free' &&
        (event.code === 'ArrowUp' ||
          event.code === 'ArrowDown' ||
          event.code === 'ArrowLeft' ||
          event.code === 'ArrowRight')
      ) {
        event.preventDefault();
      }
      pressedKeysRef.current.add(event.code);
    };

    const handleKeyUp = (event: KeyboardEvent): void => {
      if (MOVEMENT_KEYS.has(event.code)) {
        pressedKeysRef.current.delete(event.code);
      }
    };

    const handleBlur = (): void => {
      pressedKeysRef.current.clear();
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, []);

  useEffect(() => {
    const s = scratchRef.current;
    const previousMode = prevModeRef.current;
    prevModeRef.current = mode;

    if (!initializedRef.current) {
      initializedRef.current = true;
      if (camera instanceof THREE.PerspectiveCamera) {
        baseFovRef.current = camera.fov;
      }

      playerPosRef.current.copy(SEATED_EYE_POS);
      savedPlayerPosRef.current.copy(SEATED_EYE_POS);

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

    if (mode !== 'free') {
      pressedKeysRef.current.clear();
    }

    if (mode === 'cutscene_knock' || mode === 'cutscene_hallway') {
      savedPlayerPosRef.current.copy(playerPosRef.current);
      hasSavedCutscenePosRef.current = true;
    }

    if (mode === 'waking') {
      playerPosRef.current.copy(SEATED_EYE_POS);
      savedPlayerPosRef.current.copy(SEATED_EYE_POS);
      hasSavedCutscenePosRef.current = false;
      hasStoodUpRef.current = false;
      standBlendRef.current = 0;
      hasLeftBedRef.current = false;
      walkPhaseRef.current = 0;
      bobWeightRef.current = 0;
      returnTimerRef.current = 0;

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
      if (
        hasSavedCutscenePosRef.current &&
        (previousMode === 'cutscene_knock' || previousMode === 'cutscene_hallway')
      ) {
        playerPosRef.current.copy(savedPlayerPosRef.current);
        hasSavedCutscenePosRef.current = false;
        returnTimerRef.current = 0.65;
      } else if (previousMode === 'phone') {
        returnTimerRef.current = 0.55;
      } else {
        returnTimerRef.current = 0;
      }

      camera.rotation.order = 'YXZ';
      s.euler.setFromQuaternion(camera.quaternion, 'YXZ');
      const clampedPitch = THREE.MathUtils.clamp(s.euler.x, PITCH_MIN, PITCH_MAX);
      yawRef.current = s.euler.y;
      pitchRef.current = clampedPitch;
      targetYawRef.current = s.euler.y;
      targetPitchRef.current = clampedPitch;
    }
  }, [mode, camera]);

  useEffect(() => {
    if (mode !== 'free' || lookTarget === null) {
      return;
    }

    const s = scratchRef.current;
    const targetCoords = LOOK_TARGET_COORDS[lookTarget];
    computeYawPitch(playerPosRef.current, targetCoords, s.angles, s.vecA);

    targetYawRef.current =
      yawRef.current + shortestAngleDelta(yawRef.current, s.angles.yaw);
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

      targetYawRef.current += deltaYaw;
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
        targetYawRef.current += velYawRef.current * dt;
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

      const keys = pressedKeysRef.current;
      let keyForward = 0;
      let keyStrafe = 0;
      if (keys.has('KeyW') || keys.has('ArrowUp')) {
        keyForward += 1;
      }
      if (keys.has('KeyS') || keys.has('ArrowDown')) {
        keyForward -= 1;
      }
      if (keys.has('KeyD') || keys.has('ArrowRight')) {
        keyStrafe += 1;
      }
      if (keys.has('KeyA') || keys.has('ArrowLeft')) {
        keyStrafe -= 1;
      }

      const joy = moveInputPropRef.current?.current;
      const joyX = joy ? THREE.MathUtils.clamp(joy.x, -1, 1) : 0;
      const joyY = joy ? THREE.MathUtils.clamp(joy.y, -1, 1) : 0;

      let inputX = keyStrafe + joyX;
      let inputY = keyForward + joyY;
      const inputLen = Math.hypot(inputX, inputY);
      if (inputLen > 1) {
        inputX /= inputLen;
        inputY /= inputLen;
      }

      let moveRatio = 0;
      if (inputLen > 0.01) {
        hasStoodUpRef.current = true;
        if (returnTimerRef.current > 0) {
          returnTimerRef.current = Math.max(0, returnTimerRef.current - dt * 2.5);
        }

        const yaw = yawRef.current;
        const forwardX = -Math.sin(yaw);
        const forwardZ = -Math.cos(yaw);
        const rightX = Math.cos(yaw);
        const rightZ = -Math.sin(yaw);

        const prevX = playerPosRef.current.x;
        const prevZ = playerPosRef.current.z;

        const step = WALK_SPEED * dt;
        const desiredX = prevX + (forwardX * inputY + rightX * inputX) * step;
        const desiredZ = prevZ + (forwardZ * inputY + rightZ * inputX) * step;

        resolveMovement(
          prevX,
          prevZ,
          desiredX,
          desiredZ,
          doorOpenRef.current,
          hasLeftBedRef.current,
          s.resolved
        );

        playerPosRef.current.x = s.resolved.x;
        playerPosRef.current.z = s.resolved.z;

        if (!hasLeftBedRef.current && !isInsideBed(s.resolved.x, s.resolved.z)) {
          hasLeftBedRef.current = true;
        }

        const movedDist = Math.hypot(s.resolved.x - prevX, s.resolved.z - prevZ);
        if (step > 0.0001) {
          moveRatio = THREE.MathUtils.clamp(movedDist / step, 0, 1);
        }
      }

      if (hasStoodUpRef.current) {
        standBlendRef.current = THREE.MathUtils.damp(standBlendRef.current, 1, 4.2, dt);
      }

      const eyeHeight = THREE.MathUtils.lerp(
        SEATED_EYE_HEIGHT,
        STANDING_EYE_HEIGHT,
        standBlendRef.current
      );
      playerPosRef.current.y = eyeHeight;

      if (moveRatio > 0.02) {
        walkPhaseRef.current += dt * (8.2 + moveRatio * 2.4);
      }
      bobWeightRef.current = THREE.MathUtils.damp(bobWeightRef.current, moveRatio, 8.5, dt);

      const walkBobY = Math.sin(walkPhaseRef.current) * WALK_BOB_AMPLITUDE * bobWeightRef.current;
      const walkBobRoll = Math.cos(walkPhaseRef.current * 0.5) * 0.0045 * bobWeightRef.current;

      const breathY = Math.sin(elapsed * 1.45) * 0.0085 * (1 - bobWeightRef.current * 0.6);
      const breathPitch = Math.sin(elapsed * 1.45 - 0.5) * 0.0045;
      const breathRoll = Math.sin(elapsed * 0.72) * 0.003;

      s.vecA.set(
        playerPosRef.current.x,
        playerPosRef.current.y + breathY + walkBobY,
        playerPosRef.current.z
      );

      if (returnTimerRef.current > 0) {
        returnTimerRef.current = Math.max(0, returnTimerRef.current - dt);
        basePosRef.current.lerp(s.vecA, 1 - Math.exp(-6.5 * dt));
      } else {
        basePosRef.current.lerp(s.vecA, 1 - Math.exp(-16.0 * dt));
      }

      camera.rotation.set(
        pitchRef.current + breathPitch,
        yawRef.current,
        breathRoll + walkBobRoll,
        'YXZ'
      );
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

      for (const beat of KNOCK_BEATS) {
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
