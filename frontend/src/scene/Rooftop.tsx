import { useEffect, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Html, Text } from "@react-three/drei";
import type * as THREE from "three";
import { useOfficeStore } from "../store/officeStore";
import { ROOFTOP_LOUNGE_PHONE_LOCAL } from "./layout";
import { buildEmbedSrc, getTvSources, TV_SOURCE_LABEL, type TvSourceId } from "../config/tv";

// Rooftop terrace (Boss's art direction): pool, string lights, potted trees, a white sofa and sun
// loungers, a wall TV, glass railing. layout.ts's agentTargetPosition now sends every agent's
// RESTING/WATCHING_TV here (ROOFTOP_SOFA_LOCAL/ROOFTOP_TV_FRONT_LOCAL), regardless of which floor
// they work on, so this sofa/TV are the only ones in the whole office.
export function Rooftop({
  y,
  onOpenTv,
  onOpenCall,
  tvSource,
  tvAutoplayMuted,
}: {
  y: number;
  onOpenTv: () => void;
  onOpenCall?: (callId?: string) => void;
  tvSource: TvSourceId | null;
  tvAutoplayMuted: boolean;
}) {
  const water = useRef<THREE.Mesh>(null);
  const waterTint = useRef<THREE.Mesh>(null);
  const ripples = useRef<THREE.Mesh[]>([]);
  const latestNews = useOfficeStore((s) => s.news[0]);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 5_000); return () => window.clearInterval(timer); }, []);
  const calls = useOfficeStore((s) => s.calls);
  const activeLoungeCallId = Object.values(calls).find((c) => c.fromPhone === "LOUNGE" && c.endedAt == null)?.callId;
  const fetchedAtMs = latestNews?.fetchedAt ? Date.parse(latestNews.fetchedAt) : NaN;
  const newsAgeSeconds = Number.isFinite(fetchedAtMs) ? Math.max(0, Math.floor((now - fetchedAtMs) / 1000)) : null;
  const newsStatus = !latestNews ? "NO NEWS" : latestNews.feed === "REPLAY" ? "REPLAY"
    : latestNews.feed === "DELAYED" ? "DELAYED"
      : newsAgeSeconds == null ? "UNVERIFIED" : newsAgeSeconds > 300 ? "STALE" : "LIVE";
  const sources = getTvSources();
  const embedUrl = tvSource ? sources[tvSource] : null;

  useFrame((frame) => {
    if (!water.current) return;
    const t = frame.clock.elapsedTime;
    water.current.position.y = 0.22 + Math.sin(t * 0.8) * 0.015;
    const mat = water.current.material as THREE.MeshStandardMaterial;
    mat.emissiveIntensity = 0.9 + Math.sin(t * 1.3) * 0.1;
    if (waterTint.current) waterTint.current.position.y = water.current.position.y + 0.014;
    ripples.current.forEach((ripple, index) => {
      if (!ripple) return;
      const phase = (t * 0.28 + index / 3) % 1;
      ripple.scale.set(0.8 + phase * 0.7, 0.8 + phase * 0.35, 1);
      ripple.position.y = water.current!.position.y + 0.035 + index * 0.001;
      (ripple.material as THREE.MeshBasicMaterial).opacity = 0.72 * (1 - phase);
    });
  });

  const lights = Array.from({ length: 10 }, (_, i) => {
    const a = (i / 9) * Math.PI - Math.PI / 2;
    return [Math.cos(a) * 4.5, 2.4 + Math.sin(i) * 0.05, Math.sin(a) * 3.3 - 0.3] as const;
  });
  const trees: [number, number][] = [[-4.5, -3.3], [4.5, -3.3], [-4.5, 3.3], [4.5, 3.3]];

  return (
    <group position={[0, y, 0]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[10, 8]} />
        <meshStandardMaterial color="#394249" roughness={0.85} />
      </mesh>
      <pointLight position={[0, 2.6, 0]} color="#ffe2b0" intensity={1.1} distance={12} decay={2} />

      {/* pool, gently shimmering, with a light tile edge */}
      <mesh position={[-0.6, 0.015, 0]}>
        <boxGeometry args={[3.5, 0.08, 2.4]} />
        <meshStandardMaterial color="#d8d2c0" roughness={0.8} />
      </mesh>
      {/* Individually cut pale stone tiles make the pool edge read as a finished coping. */}
      {Array.from({ length: 8 }, (_, i) => {
        const x = -0.6 - 1.4 + i * 0.4;
        return [-1, 1].map((side) => (
          <mesh key={`long-coping-${i}-${side}`} position={[x, 0.21, side * 1.08]}>
            <boxGeometry args={[0.37, 0.055, 0.22]} />
            <meshStandardMaterial color={i % 2 ? "#f0eadc" : "#ddd5c2"} roughness={0.52} />
          </mesh>
        ));
      })}
      {Array.from({ length: 5 }, (_, i) => {
        const z = -0.8 + i * 0.4;
        return [-1, 1].map((side) => (
          <mesh key={`short-coping-${i}-${side}`} position={[-0.6 + side * 1.62, 0.21, z]}>
            <boxGeometry args={[0.22, 0.055, 0.37]} />
            <meshStandardMaterial color={i % 2 ? "#f0eadc" : "#ddd5c2"} roughness={0.52} />
          </mesh>
        ));
      })}
      <mesh position={[-0.6, 0.06, 0]}>
        <boxGeometry args={[3.2, 0.3, 2.1]} />
        <meshStandardMaterial color="#1c3b4a" roughness={0.6} />
      </mesh>
      <mesh ref={water} position={[-0.6, 0.22, 0]}>
        <boxGeometry args={[3.0, 0.02, 1.9]} />
        <meshPhysicalMaterial color="#a9f6ff" emissive="#70eaff" emissiveIntensity={0.9} roughness={0.08} metalness={0.12} clearcoat={1} clearcoatRoughness={0.04} />
      </mesh>
      <mesh ref={waterTint} position={[-0.6, 0.234, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[2.98, 1.88]} />
        <meshBasicMaterial color="#35dff8" toneMapped={false} transparent opacity={0.5} depthWrite={false} />
      </mesh>
      {[0, 1, 2].map((index) => (
        <mesh
          key={`ripple-${index}`}
          ref={(mesh) => { if (mesh) ripples.current[index] = mesh; }}
          position={[-0.6 + (index - 1) * 0.56, 0.47, (index % 2 ? 0.25 : -0.22)]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <torusGeometry args={[0.24, 0.018, 4, 24]} />
          <meshBasicMaterial color="#e4fdff" toneMapped={false} transparent opacity={0.72} depthWrite={false} />
        </mesh>
      ))}
      {/* Stainless ladder at pool's east edge, with rungs descending into the water. */}
      {[-0.36, 0.36].map((z) => (
        <mesh key={`ladder-rail-${z}`} position={[0.82, 0.34, z]} rotation={[0, 0, -0.12]}>
          <cylinderGeometry args={[0.035, 0.035, 0.72, 8]} />
          <meshStandardMaterial color="#c7d5d8" metalness={0.82} roughness={0.22} />
        </mesh>
      ))}
      {[0.14, 0.36, 0.58].map((y) => (
        <mesh key={`ladder-rung-${y}`} position={[0.78 - (0.36 - y) * 0.12, y, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.025, 0.025, 0.72, 8]} />
          <meshStandardMaterial color="#dce8e9" metalness={0.86} roughness={0.2} />
        </mesh>
      ))}

      {/* string lights on posts around the terrace */}
      {lights.map((p, i) => (
        <mesh key={i} position={p as unknown as [number, number, number]}>
          <sphereGeometry args={[0.045, 6, 5]} />
          <meshStandardMaterial color="#ffd98a" emissive="#ffd98a" emissiveIntensity={0.9} />
        </mesh>
      ))}

      {/* potted trees */}
      {trees.map(([x, z], i) => (
        <group key={i} position={[x, 0, z]}>
          <mesh position={[0, 0.15, 0]}><cylinderGeometry args={[0.22, 0.26, 0.3, 8]} /><meshStandardMaterial color="#6b5440" /></mesh>
          <mesh position={[0, 0.55, 0]}><cylinderGeometry args={[0.035, 0.05, 0.6, 6]} /><meshStandardMaterial color="#4b3828" /></mesh>
          <mesh position={[0, 0.95, 0]}><dodecahedronGeometry args={[0.32, 0]} /><meshStandardMaterial color="#3f8f52" roughness={0.9} /></mesh>
        </group>
      ))}

      {/* White sofa (ROOFTOP_SOFA_LOCAL in layout.ts), facing the TV: backrest on the far side
          from the screen, matching AgentAvatar's fixed -Z heading (so a seated agent looks at the
          TV, not off to the side). */}
      <group position={[3.25, 0, -0.9]} onClick={(e) => { e.stopPropagation(); onOpenCall?.(activeLoungeCallId); }}>
        <mesh position={[0, 0.18, 0]}><boxGeometry args={[1.16, 0.38, 0.54]} /><meshStandardMaterial color="#eef0ee" roughness={0.9} /></mesh>
        <mesh position={[0, 0.43, 0.19]}><boxGeometry args={[1.16, 0.52, 0.15]} /><meshStandardMaterial color="#e2e5e2" roughness={0.9} /></mesh>
      </group>
      {/* Second seat beside it, same orientation. */}
      <group position={[2.0, 0, -0.9]} onClick={(e) => { e.stopPropagation(); onOpenCall?.(activeLoungeCallId); }}>
        <mesh position={[0, 0.18, 0]}><boxGeometry args={[0.6, 0.38, 0.54]} /><meshStandardMaterial color="#eef0ee" roughness={0.9} /></mesh>
        <mesh position={[0, 0.43, 0.19]}><boxGeometry args={[0.6, 0.52, 0.15]} /><meshStandardMaterial color="#e2e5e2" roughness={0.9} /></mesh>
      </group>

      {/* sun loungers */}
      {[[-2.6, 1.6], [-1.9, 1.6]].map(([x, z], i) => (
        <group key={i} position={[x, 0, z]}>
          <mesh position={[0, 0.12, 0]} rotation={[0.25, 0, 0]}><boxGeometry args={[0.6, 0.06, 1.7]} /><meshStandardMaterial color="#d8d2c4" roughness={0.85} /></mesh>
          <mesh position={[0, 0.22, -0.55]} rotation={[0.9, 0, 0]}><boxGeometry args={[0.55, 0.06, 0.5]} /><meshStandardMaterial color="#d8d2c4" roughness={0.85} /></mesh>
        </group>
      ))}

      {/* big wall TV, showing the latest headline; click opens the TV panel */}
      <group
        position={[3.25, 1.2, -2.85]}
        onClick={(e) => {
          e.stopPropagation();
          onOpenTv();
        }}
      >
        <mesh castShadow><boxGeometry args={[1.5, 0.92, 0.1]} /><meshStandardMaterial color="#14181d" metalness={0.4} roughness={0.3} /></mesh>
        <mesh position={[0, 0, 0.07]}><planeGeometry args={[1.3, 0.72]} /><meshStandardMaterial color="#0e2733" emissive="#1b7594" emissiveIntensity={0.4} /></mesh>
        {embedUrl && (
          <Html transform center distanceFactor={8} position={[0, 0, 0.085]} zIndexRange={[20, 0]}>
            <div className="physical-tv-embed" aria-label={`TV video embed, ${TV_SOURCE_LABEL[tvSource!]}`}>
              <iframe
                title={`Physical lounge TV · ${TV_SOURCE_LABEL[tvSource!]}`}
                src={buildEmbedSrc(embedUrl, tvAutoplayMuted)}
                allow="autoplay; encrypted-media; picture-in-picture"
                referrerPolicy="strict-origin-when-cross-origin"
              />
              <div className="physical-tv-ticker">
                <span>{latestNews ? `${newsStatus} · ${latestNews.headline}` : "NO BACKEND HEADLINES"}</span>
                <small>{latestNews ? `${latestNews.source} · ${latestNews.fetchedAt ? new Date(latestNews.fetchedAt).toLocaleString() : "fetch time unavailable"}` : "news source unavailable"}</small>
                <button type="button" onClick={(event) => { event.stopPropagation(); onOpenTv(); }}>TV controls</button>
              </div>
            </div>
          </Html>
        )}
        {/* Stream stays in the accessible HTML panel; this physical screen shows backend news only. */}
        <mesh position={[-0.52, 0.28, 0.076]}><circleGeometry args={[0.035, 16]} /><meshStandardMaterial color={newsStatus === "LIVE" ? "#55df99" : "#edbd65"} emissive={newsStatus === "LIVE" ? "#55df99" : "#edbd65"} emissiveIntensity={0.7} /></mesh>
        <Text raycast={() => null} position={[-0.4, 0.28, 0.076]} fontSize={0.065} anchorX="left" anchorY="middle" color="#ffd0d0">
          {newsStatus}
        </Text>
        <Text raycast={() => null} position={[0, 0.1, 0.075]} fontSize={0.065} maxWidth={1.1} anchorX="center" anchorY="middle" color="#eaf7ff">
          {latestNews?.headline || "News unavailable"}
        </Text>
        <Text raycast={() => null} position={[0, -0.2, 0.075]} fontSize={0.045} maxWidth={1.2} anchorX="center" anchorY="middle" color="#c7e1ea">
          {latestNews ? `${latestNews.source} · published ${new Date(latestNews.publishedAt).toLocaleString()} · fetched ${latestNews.fetchedAt ? new Date(latestNews.fetchedAt).toLocaleString() : "time unavailable"} · ${newsAgeSeconds == null ? "freshness unverified" : `${newsAgeSeconds}s old`}` : "no backend source or timestamp"}
        </Text>
        <Text raycast={() => null} position={[0, -0.31, 0.075]} fontSize={0.042} maxWidth={1.2} anchorX="center" anchorY="middle" color="#d9c98e">
          {embedUrl ? `VIDEO STATUS UNKNOWN · NEWS TICKER BELOW` : "VIDEO UNAVAILABLE · set allowlisted VITE_TV_NEWS_URL"}
        </Text>
        <Text raycast={() => null} position={[0, -0.32, 0.075]} fontSize={0.04} anchorX="center" anchorY="middle" color="#e8f5ff">
          NEWS · ROOFTOP LOUNGE
        </Text>
      </group>

      {/* Lounge phone booth: agents on a social call started/received from the terrace walk here
          (layout.ts's ROOFTOP_LOUNGE_PHONE_LOCAL). Click opens the call panel. */}
      <group
        position={ROOFTOP_LOUNGE_PHONE_LOCAL}
        onClick={(e) => {
          e.stopPropagation();
          onOpenCall?.(activeLoungeCallId);
        }}
      >
        <mesh position={[0, 1.1, 0]} castShadow>
          <boxGeometry args={[0.6, 2.2, 0.6]} />
          <meshPhysicalMaterial color="#bcd6e0" transparent opacity={0.25} roughness={0.1} metalness={0.05} />
        </mesh>
        <mesh position={[0, 1.05, -0.22]}>
          <boxGeometry args={[0.32, 0.5, 0.08]} />
          <meshStandardMaterial color="#1c2024" metalness={0.5} roughness={0.4} />
        </mesh>
        <mesh position={[0, 1.05, -0.17]} rotation={[0, 0, Math.PI / 2]}>
          <capsuleGeometry args={[0.035, 0.26, 3, 5]} />
          <meshStandardMaterial color="#2a2f35" metalness={0.5} roughness={0.35} />
        </mesh>
        <Text position={[0, 2.3, 0]} fontSize={0.1} anchorX="center" anchorY="middle" color="#dff0ff">
          lounge phone
        </Text>
      </group>

      {/* glass railing around the terrace edge */}
      {[-3.95, 3.95].map((x) => (
        <mesh key={x} position={[x, 0.55, 0]}>
          <boxGeometry args={[0.04, 1.1, 7.8]} />
          <meshPhysicalMaterial color="#bcd6e0" transparent opacity={0.22} roughness={0.1} />
        </mesh>
      ))}
      {[-3.85, 3.85].map((z) => (
        <mesh key={z} position={[0, 0.55, z]}>
          <boxGeometry args={[9.8, 1.1, 0.04]} />
          <meshPhysicalMaterial color="#bcd6e0" transparent opacity={0.22} roughness={0.1} />
        </mesh>
      ))}

      <Text position={[-3.95, 1.4, 3.5]} fontSize={0.25} anchorX="left" anchorY="middle" color="#f5f7fb" outlineColor="#172027" outlineWidth={0.008}>
        ROOFTOP
      </Text>
    </group>
  );
}
