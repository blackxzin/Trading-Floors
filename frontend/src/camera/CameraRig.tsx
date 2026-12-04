import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { OrbitControls, PointerLockControls } from "@react-three/drei";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import type { MutableRefObject } from "react";
import { useOfficeStore } from "../store/officeStore";
import { agentTargetPosition, groupDesksByFloor, FLOOR_HEIGHT, ELEVATOR_LOCAL } from "../scene/layout";
import { useKeyboard } from "./useKeyboard";

export type CameraMode = "orbit" | "firstPerson" | "follow" | "director";

const WALK_SPEED = 4; // units/second
const EYE_HEIGHT = 1.6;

// Floor rail order: lobby (0), four trading floors (1-4), rooftop (5) — the lobby/roof are
// presentation levels, not backend FloorIds. Falls back to the Lab (index 1) for any floorIndex
// that isn't a trading floor (overview, lobby, roof).
function floorLevelY(floorIndex: number): number {
  if (floorIndex === 0) return -FLOOR_HEIGHT;
  if (floorIndex === 5) return FLOOR_HEIGHT * 4;
  if (floorIndex >= 1 && floorIndex <= 4) return (floorIndex - 1) * FLOOR_HEIGHT;
  return 0; // Lab
}

// Implements PROMPT.md's four camera requirements: orbital (default), first-person (WASD +
// mouse), direct floor selection (jumps the orbit target/camera to a floor's height), and follow
// an agent (camera tracks their live target position from layout.ts).
export function CameraRig({
  mode,
  floorIndex,
  followAgentId,
  directorPositionRef,
  onExitFirstPerson,
}: {
  mode: CameraMode;
  floorIndex: number;
  followAgentId: string | null;
  directorPositionRef?: MutableRefObject<THREE.Group | null>;
  onExitFirstPerson?: () => void;
}) {
  const { camera } = useThree();
  const orbitRef = useRef<OrbitControlsImpl>(null);
  const keys = useKeyboard();
  const agents = useOfficeStore((s) => s.agents);
  const desks = useOfficeStore((s) => s.desks);

  useEffect(() => {
    if (mode !== "firstPerson") return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      document.exitPointerLock?.();
      onExitFirstPerson?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mode, onExitFirstPerson]);

  useEffect(() => {
    if (mode !== "orbit") return;
    const levelY = floorLevelY(floorIndex);
    const y = floorIndex < 0 ? 8 : levelY + 1.25;
    if (floorIndex < 0) camera.position.set(20, 5.8, 34);
    else camera.position.set(7, y + 3.5, 10);
    orbitRef.current?.target.set(0, y, 0);
    orbitRef.current?.update();
  }, [mode, floorIndex, camera]);

  useEffect(() => {
    // L02 (Boss): first-person was starting at wherever orbit mode left the camera (the exterior
    // overview position), making WASD barely noticeable at that scale. Spawn inside the selected
    // floor (or the Lab, for the overview/lobby/roof indices) at eye height near the elevator,
    // facing into the room.
    if (mode !== "firstPerson") return;
    const y = floorLevelY(floorIndex) + EYE_HEIGHT;
    camera.position.set(ELEVATOR_LOCAL[0] + 2, y, ELEVATOR_LOCAL[2] + 2);
    camera.lookAt(0, y, 1);
  }, [mode, floorIndex, camera]);

  useFrame((_, delta) => {
    if (mode === "firstPerson") {
      const dir = new THREE.Vector3();
      camera.getWorldDirection(dir);
      dir.y = 0;
      dir.normalize();
      const side = new THREE.Vector3().crossVectors(dir, camera.up).normalize();
      const move = new THREE.Vector3();
      if (keys.current.has("KeyW")) move.add(dir);
      if (keys.current.has("KeyS")) move.sub(dir);
      if (keys.current.has("KeyD")) move.add(side);
      if (keys.current.has("KeyA")) move.sub(side);
      if (move.lengthSq() > 0) {
        move.normalize().multiplyScalar(WALK_SPEED * delta);
        camera.position.add(move);
      }
    } else if (mode === "follow" && followAgentId) {
      const agent = agents[followAgentId];
      if (!agent) return;
      const desksByFloor = groupDesksByFloor(desks);
      const [tx, ty, tz] = agentTargetPosition(agent, desksByFloor);
      const target = new THREE.Vector3(tx + 3.2, ty + 2.5, tz + 3.5);
      camera.position.lerp(target, Math.min(1, 3 * delta));
      camera.lookAt(tx, ty + 0.8, tz);
    } else if (mode === "director") {
      const actor = directorPositionRef?.current;
      if (!actor) return;
      const { x, y, z } = actor.position;
      const target = new THREE.Vector3(x + 2.2, y + 2.0, z + 4.0);
      camera.position.lerp(target, Math.min(1, 4 * delta));
      camera.lookAt(x, y + 1.0, z);
    }
  });

  // Lock only when the user clicks the 3D canvas. Drei defaults to a document-wide click
  // listener, which re-locks immediately when a HUD button is clicked after Escape.
  if (mode === "firstPerson") return <PointerLockControls selector="canvas" />;
  if (mode === "orbit") return <OrbitControls ref={orbitRef} />;
  return null;
}
