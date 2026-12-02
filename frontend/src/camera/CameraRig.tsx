import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { OrbitControls, PointerLockControls } from "@react-three/drei";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { useOfficeStore } from "../store/officeStore";
import { agentTargetPosition, groupDesksByFloor, FLOOR_HEIGHT } from "../scene/layout";
import { useKeyboard } from "./useKeyboard";

export type CameraMode = "orbit" | "firstPerson" | "follow";

const WALK_SPEED = 4; // units/second

// Implements PROMPT.md's four camera requirements: orbital (default), first-person (WASD +
// mouse), direct floor selection (jumps the orbit target/camera to a floor's height), and follow
// an agent (camera tracks their live target position from layout.ts).
export function CameraRig({
  mode,
  floorIndex,
  followAgentId,
}: {
  mode: CameraMode;
  floorIndex: number;
  followAgentId: string | null;
}) {
  const { camera } = useThree();
  const orbitRef = useRef<OrbitControlsImpl>(null);
  const keys = useKeyboard();
  const agents = useOfficeStore((s) => s.agents);
  const desks = useOfficeStore((s) => s.desks);

  useEffect(() => {
    if (mode !== "orbit") return;
    // Floor rail order: lobby, four trading floors, rooftop. The lobby and roof are
    // presentation levels, not backend FloorIds.
    const levelY = floorIndex === 0 ? -FLOOR_HEIGHT : floorIndex === 5 ? FLOOR_HEIGHT * 4 : (floorIndex - 1) * FLOOR_HEIGHT;
    const y = floorIndex < 0 ? 8 : levelY + 1.25;
    if (floorIndex < 0) camera.position.set(20, 5.8, 34);
    else camera.position.set(7, y + 3.5, 10);
    orbitRef.current?.target.set(0, y, 0);
    orbitRef.current?.update();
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
    }
  });

  if (mode === "firstPerson") return <PointerLockControls />;
  if (mode === "orbit") return <OrbitControls ref={orbitRef} />;
  return null;
}
