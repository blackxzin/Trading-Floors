import { useCallback, useEffect, useRef } from "react";
import { Text } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { MutableRefObject } from "react";
import { directorLevelY, type DirectorLevel } from "./directorTypes";
import { directorMovementDirection, stepDirectorPosition } from "./directorControls";

export interface DirectorAvatarProps {
  /** Enables WASD capture. Parent should disable this while another camera mode owns the keys. */
  enabled?: boolean;
  /** Alias for enabled used by the Director camera-mode integration. */
  active?: boolean;
  /** Initial world-space position. Defaults to lobby spawn at the current level. */
  startPosition?: [number, number, number];
  /** Current level, used for the floating label only. */
  level?: DirectorLevel;
  /** Controlled sit/stand pose; interaction logic stays in the parent component. */
  seated?: boolean;
  onSeatedChange?: (seated: boolean) => void;
  onInteractKey?: () => void;
  /** Alias for the interaction-key callback; use to open the Director panel. */
  onOpenDirector?: () => void;
  /** Parent can inspect this ref for proximity checks without React renders per frame. */
  positionRef?: MutableRefObject<THREE.Group | null>;
  /** World-space elevator destination. Avatar glides there, then calls onTransitComplete once. */
  transitTarget?: [number, number, number] | null;
  onTransitComplete?: () => void;
  /** Horizontal walk bounds; keep avatar inside current room geometry. */
  bounds?: { minX: number; maxX: number; minZ: number; maxZ: number };
}

/** Low-poly Director character with presentation-only WASD movement and elevator transit. */
export function DirectorAvatar({
  enabled,
  active,
  startPosition,
  level = "LOBBY",
  seated = false,
  onSeatedChange,
  onInteractKey,
  onOpenDirector,
  positionRef,
  transitTarget = null,
  onTransitComplete,
  bounds = { minX: -4.25, maxX: 4.25, minZ: -3.3, maxZ: 3.35 },
}: DirectorAvatarProps) {
  const controlsEnabled = active ?? enabled ?? true;
  const interact = onOpenDirector ?? onInteractKey;
  const initialPosition = startPosition ?? [0, directorLevelY(level) + 0.05, 1.6] as [number, number, number];
  const root = useRef<THREE.Group | null>(null);
  const body = useRef<THREE.Group>(null);
  const leftArm = useRef<THREE.Group>(null);
  const rightArm = useRef<THREE.Group>(null);
  const leftLeg = useRef<THREE.Group>(null);
  const rightLeg = useRef<THREE.Group>(null);
  const held = useRef(new Set<string>());
  const goal = useRef(new THREE.Vector3());
  const completedTransit = useRef("");
  const transitKey = transitTarget?.join(":") ?? "";

  const setRoot = useCallback((node: THREE.Group | null) => {
    root.current = node;
    if (positionRef) positionRef.current = node;
  }, [positionRef]);

  useEffect(() => {
    completedTransit.current = "";
  }, [transitKey]);

  useEffect(() => {
    if (!controlsEnabled) {
      held.current.clear();
      return;
    }
    const isTypingTarget = (target: EventTarget | null) => target instanceof HTMLElement
      && (target.isContentEditable || Boolean(target.closest("input, textarea, select, button, [role=dialog]")));
    const onDown = (event: KeyboardEvent) => {
      if (isTypingTarget(event.target)) return;
      const key = event.key.toLowerCase();
      if (key === "e") {
        event.preventDefault();
        interact?.();
        return;
      }
      if (["w", "a", "s", "d"].includes(key)) {
        event.preventDefault();
        held.current.add(key);
      }
    };
    const onUp = (event: KeyboardEvent) => held.current.delete(event.key.toLowerCase());
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    return () => {
      held.current.clear();
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
    };
  }, [controlsEnabled, interact]);

  useFrame(({ clock }, delta) => {
    const actor = root.current;
    if (!actor) return;
    if (transitTarget) {
      goal.current.set(...transitTarget);
      actor.position.lerp(goal.current, Math.min(1, 2.2 * delta));
      if (actor.position.distanceToSquared(goal.current) < 0.018 && completedTransit.current !== transitKey) {
        actor.position.copy(goal.current);
        completedTransit.current = transitKey;
        onTransitComplete?.();
      }
    } else if (controlsEnabled) {
      const direction = directorMovementDirection(held.current);
      if (direction[0] || direction[1]) {
        if (seated) onSeatedChange?.(false);
        const [x, z] = stepDirectorPosition(actor.position.x, actor.position.z, direction, delta, bounds);
        actor.position.x = x;
        actor.position.z = z;
        actor.rotation.y = Math.atan2(direction[0], -direction[1]);
      }
    }

    const time = clock.elapsedTime;
    if (body.current) {
      body.current.position.y = (seated ? -0.16 : 0) + Math.sin(time * 1.5) * 0.018;
      body.current.rotation.x = seated ? 0.04 : Math.sin(time * 1.2) * 0.012;
    }
    if (leftLeg.current) leftLeg.current.rotation.x = seated ? 1.12 : 0;
    if (rightLeg.current) rightLeg.current.rotation.x = seated ? 1.12 : 0;
    if (leftArm.current) leftArm.current.rotation.x = seated ? 0.65 : Math.sin(time * 1.4) * 0.035;
    if (rightArm.current) rightArm.current.rotation.x = seated ? 0.65 : Math.sin(time * 1.4 + 0.8) * 0.035;
  });

  return (
    <group ref={setRoot} position={initialPosition}>
      <group ref={body}>
        <mesh position={[0, 0.88, 0]} castShadow>
          <cylinderGeometry args={[0.28, 0.36, 0.62, 6]} />
          <meshStandardMaterial color="#284f63" roughness={0.8} />
        </mesh>
        <mesh position={[0, 0.96, -0.32]} rotation={[0.18, 0, 0]}>
          <coneGeometry args={[0.12, 0.22, 3]} />
          <meshStandardMaterial color="#d8b36c" roughness={0.65} />
        </mesh>
        <mesh position={[0, 1.55, 0]} castShadow>
          <dodecahedronGeometry args={[0.31, 0]} />
          <meshStandardMaterial color="#d8b79b" roughness={0.76} />
        </mesh>
        <mesh position={[0, 1.73, 0.025]} rotation={[0, 0, -0.04]}>
          <dodecahedronGeometry args={[0.23, 0]} />
          <meshStandardMaterial color="#49372d" roughness={0.93} />
        </mesh>
        <mesh position={[0, 1.54, -0.27]}>
          <boxGeometry args={[0.31, 0.18, 0.035]} />
          <meshStandardMaterial color="#26313a" metalness={0.12} roughness={0.4} />
        </mesh>
        <mesh position={[-0.075, 1.56, -0.296]}><sphereGeometry args={[0.028, 6, 5]} /><meshStandardMaterial color="#9be5d0" emissive="#9be5d0" emissiveIntensity={0.35} /></mesh>
        <mesh position={[0.075, 1.56, -0.296]}><sphereGeometry args={[0.028, 6, 5]} /><meshStandardMaterial color="#9be5d0" emissive="#9be5d0" emissiveIntensity={0.35} /></mesh>
        <mesh position={[0, 1.48, -0.3]}><boxGeometry args={[0.08, 0.014, 0.01]} /><meshStandardMaterial color="#c98775" /></mesh>
        <group ref={leftArm} position={[-0.31, 1.06, 0]}>
          <mesh position={[0, -0.27, 0]} rotation={[0, 0, -0.12]} castShadow><capsuleGeometry args={[0.085, 0.36, 3, 5]} /><meshStandardMaterial color="#284f63" roughness={0.82} /></mesh>
          <mesh position={[0, -0.49, 0]}><dodecahedronGeometry args={[0.09, 0]} /><meshStandardMaterial color="#d8b79b" roughness={0.76} /></mesh>
        </group>
        <group ref={rightArm} position={[0.31, 1.06, 0]}>
          <mesh position={[0, -0.27, 0]} rotation={[0, 0, 0.12]} castShadow><capsuleGeometry args={[0.085, 0.36, 3, 5]} /><meshStandardMaterial color="#284f63" roughness={0.82} /></mesh>
          <mesh position={[0, -0.49, 0]}><dodecahedronGeometry args={[0.09, 0]} /><meshStandardMaterial color="#d8b79b" roughness={0.76} /></mesh>
        </group>
        <mesh position={[0, 0.56, 0]}><boxGeometry args={[0.36, 0.18, 0.25]} /><meshStandardMaterial color="#263342" roughness={0.88} /></mesh>
        <group ref={leftLeg} position={[-0.13, 0.5, 0]}>
          <mesh position={[0, -0.24, 0]} castShadow><capsuleGeometry args={[0.1, 0.34, 3, 5]} /><meshStandardMaterial color="#263342" roughness={0.88} /></mesh>
          <mesh position={[0, -0.47, -0.05]}><boxGeometry args={[0.14, 0.09, 0.24]} /><meshStandardMaterial color="#282b30" roughness={0.75} /></mesh>
        </group>
        <group ref={rightLeg} position={[0.13, 0.5, 0]}>
          <mesh position={[0, -0.24, 0]} castShadow><capsuleGeometry args={[0.1, 0.34, 3, 5]} /><meshStandardMaterial color="#263342" roughness={0.88} /></mesh>
          <mesh position={[0, -0.47, -0.05]}><boxGeometry args={[0.14, 0.09, 0.24]} /><meshStandardMaterial color="#282b30" roughness={0.75} /></mesh>
        </group>
        <Text position={[0, 2.05, 0]} fontSize={0.12} anchorX="center" anchorY="middle" color="#f0d899" outlineColor="#10151b" outlineWidth={0.009}>DIRECTOR · {level}</Text>
      </group>
    </group>
  );
}
