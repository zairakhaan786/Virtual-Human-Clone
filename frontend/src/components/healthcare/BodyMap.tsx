import { useState } from "react";
import { motion } from "framer-motion";

/**
 * Stylized front-facing human silhouette with interactive health regions.
 * Highlighted regions pulse with a neon glow; clicking fires onSelect.
 */

export interface BodyMapProps {
  highlight?: string[];
  onSelect?: (region: string) => void;
}

interface RegionDef {
  label: string;
  x: number;
  y: number;
}

const REGIONS: Record<string, RegionDef> = {
  brain: { label: "Brain", x: 100, y: 30 },
  shoulders: { label: "Shoulders", x: 100, y: 92 },
  ribs: { label: "Ribs", x: 82, y: 128 },
  heart: { label: "Heart", x: 108, y: 118 },
  lungs: { label: "Lungs", x: 86, y: 114 },
  chest: { label: "Chest", x: 100, y: 126 },
  liver: { label: "Liver", x: 112, y: 148 },
  kidneys: { label: "Kidneys", x: 88, y: 162 },
  spine: { label: "Spine", x: 100, y: 150 },
  elbows: { label: "Elbows", x: 58, y: 172 },
  hands: { label: "Hands", x: 52, y: 232 },
  wrists: { label: "Wrists", x: 53, y: 212 },
  hips: { label: "Hips", x: 100, y: 192 },
  knees: { label: "Knees", x: 100, y: 268 },
  ankles: { label: "Ankles", x: 100, y: 344 },
  feet: { label: "Feet", x: 100, y: 372 },
};

// Left/right offsets for paired regions
const PAIRED = new Set(["lungs", "kidneys", "shoulders", "elbows", "hands", "wrists", "knees", "ankles", "feet"]);

function pointsFor(name: string, def: RegionDef): { x: number; y: number }[] {
  if (PAIRED.has(name)) {
    const dx = name === "shoulders" ? 32 : name === "lungs" ? 16 : name === "kidneys" ? 14 : name === "knees" || name === "ankles" || name === "feet" ? 15 : 42;
    return [
      { x: def.x - dx, y: def.y },
      { x: def.x + dx, y: def.y },
    ];
  }
  return [{ x: def.x, y: def.y }];
}

function Silhouette() {
  return (
    <g fill="none" stroke="url(#bodyStroke)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      {/* Head + neck */}
      <circle cx={100} cy={32} r={20} />
      <path d="M92 51 L92 62 M108 51 L108 62 M92 62 Q100 66 108 62" />
      {/* Torso */}
      <path d="M70 68 Q100 60 130 68 L134 96 Q136 120 130 142 Q127 168 122 184 Q110 194 100 194 Q90 194 78 184 Q73 168 70 142 Q64 120 66 96 Z" />
      {/* Arms */}
      <path d="M70 72 Q56 84 54 110 Q52 140 55 166 Q57 186 53 206 Q50 220 52 230" />
      <path d="M130 72 Q144 84 146 110 Q148 140 145 166 Q143 186 147 206 Q150 220 148 230" />
      {/* Hands */}
      <path d="M52 230 Q48 242 52 250 M148 230 Q152 242 148 250" />
      {/* Legs */}
      <path d="M82 192 Q78 230 80 264 Q81 300 78 336 Q77 356 82 366 L94 366 Q97 330 96 296 Q96 260 98 226" />
      <path d="M118 192 Q122 230 120 264 Q119 300 122 336 Q123 356 118 366 L106 366 Q103 330 104 296 Q104 260 102 226" />
      {/* Feet */}
      <path d="M82 366 Q76 374 80 380 L94 380 Q97 374 94 366" />
      <path d="M118 366 Q124 374 120 380 L106 380 Q103 374 106 366" />
    </g>
  );
}

const REGION_ALIASES: Record<string, string> = {
  knee: "knees",
  shoulder: "shoulders",
  rib: "ribs",
  lung: "lungs",
  kidney: "kidneys",
  elbow: "elbows",
  hand: "hands",
  wrist: "wrists",
  hip: "hips",
  ankle: "ankles",
  foot: "feet",
  head: "brain",
  back: "spine",
};

export default function BodyMap({ highlight = [], onSelect }: BodyMapProps) {
  const [hovered, setHovered] = useState<string | null>(null);
  const highlightedSet = new Set(
    highlight.map((h) => {
      const k = h.toLowerCase().trim();
      return REGION_ALIASES[k] ?? k;
    })
  );

  return (
    <div className="relative w-full flex justify-center">
      <svg viewBox="0 0 200 400" className="w-full max-w-[240px] select-none">
        <defs>
          <linearGradient id="bodyStroke" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#3b82f6" />
            <stop offset="55%" stopColor="#60a5fa" />
            <stop offset="100%" stopColor="#38bdf8" />
          </linearGradient>
          <radialGradient id="markerGlow">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#3b82f6" stopOpacity="0" />
          </radialGradient>
          <filter id="softGlow" x="-80%" y="-80%" width="260%" height="260%">
            <feGaussianBlur stdDeviation="2.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <Silhouette />

        {Object.entries(REGIONS).map(([name, def]) => {
          const isHi = highlightedSet.has(name);
          const pts = pointsFor(name, def);
          return pts.map((pt, i) => (
            <g
              key={`${name}-${i}`}
              className="cursor-pointer"
              onMouseEnter={() => setHovered(name)}
              onMouseLeave={() => setHovered(null)}
              onClick={() => onSelect?.(name)}
            >
              {isHi && (
                <>
                  <circle cx={pt.x} cy={pt.y} r={13} fill="url(#markerGlow)" opacity={0.7}>
                    <animate attributeName="r" values="10;16;10" dur="1.8s" repeatCount="indefinite" />
                    <animate attributeName="opacity" values="0.7;0.25;0.7" dur="1.8s" repeatCount="indefinite" />
                  </circle>
                  <motion.circle
                    cx={pt.x}
                    cy={pt.y}
                    r={4.5}
                    fill={isHi ? "#38bdf8" : "#3b82f6"}
                    filter="url(#softGlow)"
                    animate={{ scale: [1, 1.25, 1] }}
                    transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
                    style={{ originX: `${pt.x}px`, originY: `${pt.y}px` }}
                  />
                </>
              )}
              {!isHi && hovered === name && (
                <circle cx={pt.x} cy={pt.y} r={7} fill="#3b82f6" opacity={0.45} filter="url(#softGlow)" />
              )}
              <circle cx={pt.x} cy={pt.y} r={11} fill="transparent" />
              {hovered === name && i === 0 && (
                <g>
                  <rect
                    x={Math.min(Math.max(pt.x - 26, 4), 138)}
                    y={pt.y - 24}
                    width={52}
                    height={17}
                    rx={8}
                    fill="#161c24"
                    stroke="#38bdf8"
                    strokeWidth={0.8}
                    opacity={0.95}
                  />
                  <text
                    x={Math.min(Math.max(pt.x, 30), 164)}
                    y={pt.y - 12}
                    textAnchor="middle"
                    fontSize={9}
                    fill="#e2e8f0"
                    fontFamily="Inter, sans-serif"
                  >
                    {def.label}
                  </text>
                </g>
              )}
            </g>
          ));
        })}
      </svg>
    </div>
  );
}
