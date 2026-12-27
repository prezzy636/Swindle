import { useRef, useState } from 'react';

interface Gizmo3DProps {
  rotX: number;
  rotY: number;
  rotZ: number;
  enabled: boolean;
  onRotate: (next: { rotX: number; rotY: number; rotZ: number }) => void;
  onToggleEnabled: () => void;
}

interface AxisVec {
  id: 'x' | 'y' | 'z';
  label: string;
  color: string;
  x: number;
  y: number;
  z: number;
}

function rotateVec(x: number, y: number, z: number, rxDeg: number, ryDeg: number, rzDeg: number) {
  const rx = (rxDeg * Math.PI) / 180;
  const ry = (ryDeg * Math.PI) / 180;
  const rz = (rzDeg * Math.PI) / 180;

  const y1 = y * Math.cos(rx) - z * Math.sin(rx);
  const z1 = y * Math.sin(rx) + z * Math.cos(rx);

  const x2 = x * Math.cos(ry) + z1 * Math.sin(ry);
  const z2 = -x * Math.sin(ry) + z1 * Math.cos(ry);

  const x3 = x2 * Math.cos(rz) - y1 * Math.sin(rz);
  const y3 = x2 * Math.sin(rz) + y1 * Math.cos(rz);
  return { x: x3, y: y3, z: z2 };
}

/**
 * Fixed-size Blender-style X/Y/Z axis gizmo anchored to the top-right of the viewport.
 * Never scales with canvas zoom. Drag to orbit the active 3D shape, click an axis pill
 * to snap views, or long-press anywhere on the gizmo to toggle it OFF / ON.
 */
export function Gizmo3D({
  rotX,
  rotY,
  rotZ,
  enabled,
  onRotate,
  onToggleEnabled,
}: Gizmo3DProps) {
  const dragRef = useRef<{ startX: number; startY: number; rx: number; ry: number; moved: boolean } | null>(null);
  const pressTimerRef = useRef<number | null>(null);
  const [dragging, setDragging] = useState(false);

  const clearTimer = () => {
    if (pressTimerRef.current !== null) {
      window.clearTimeout(pressTimerRef.current);
      pressTimerRef.current = null;
    }
  };

  if (!enabled) {
    return (
      <button
        type="button"
        onPointerDown={() => {
          clearTimer();
          pressTimerRef.current = window.setTimeout(() => {
            onToggleEnabled();
          }, 420);
        }}
        onPointerUp={clearTimer}
        onPointerLeave={clearTimer}
        onClick={onToggleEnabled}
        title="Show 3D XYZ Gizmo (long-press to toggle)"
        data-gizmo-3d-toggle=""
        className="sf-panel absolute right-3 top-3 z-30 flex h-8 items-center gap-1 rounded-full border border-neutral-300/80 dark:border-white/15 bg-white/80 dark:bg-[#171b24]/85 px-2.5 text-[10px] font-semibold text-neutral-700 dark:text-neutral-200 backdrop-blur-md shadow-md hover:border-[#FFFC00]"
      >
        <span className="h-1.5 w-1.5 rounded-full bg-[#FE2C55]" />
        <span className="h-1.5 w-1.5 rounded-full bg-[#00E676]" />
        <span className="h-1.5 w-1.5 rounded-full bg-[#38bdf8]" />
        <span>XYZ</span>
      </button>
    );
  }

  const axes: AxisVec[] = (
    [
      { id: 'x', label: 'X', color: '#FE2C55', ...rotateVec(1, 0, 0, rotX, rotY, rotZ) },
      { id: 'y', label: 'Y', color: '#00E676', ...rotateVec(0, -1, 0, rotX, rotY, rotZ) },
      { id: 'z', label: 'Z', color: '#38bdf8', ...rotateVec(0, 0, 1, rotX, rotY, rotZ) },
    ] satisfies AxisVec[]
  ).sort((a, b) => a.z - b.z);

  const cx = 36;
  const cy = 36;
  const len = 22;

  const snapAxis = (axis: 'x' | 'y' | 'z') => {
    if (axis === 'x') onRotate({ rotX: 0, rotY: -90, rotZ: 0 });
    if (axis === 'y') onRotate({ rotX: 90, rotY: 0, rotZ: 0 });
    if (axis === 'z') onRotate({ rotX: 0, rotY: 0, rotZ: 0 });
  };

  return (
    <div
      data-gizmo-3d=""
      onPointerDown={(e) => {
        e.stopPropagation();
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        dragRef.current = { startX: e.clientX, startY: e.clientY, rx: rotX, ry: rotY, moved: false };
        setDragging(true);
        clearTimer();
        pressTimerRef.current = window.setTimeout(() => {
          if (dragRef.current && !dragRef.current.moved) {
            onToggleEnabled();
          }
        }, 520);
      }}
      onPointerMove={(e) => {
        const d = dragRef.current;
        if (!d) return;
        const dx = e.clientX - d.startX;
        const dy = e.clientY - d.startY;
        if (Math.hypot(dx, dy) > 4) {
          d.moved = true;
          clearTimer();
        }
        if (d.moved) {
          const nextRotY = Math.round(((d.ry + dx * 0.9) % 360) * 10) / 10;
          const nextRotX = Math.max(-89, Math.min(89, Math.round((d.rx - dy * 0.9) * 10) / 10));
          onRotate({ rotX: nextRotX, rotY: nextRotY, rotZ });
        }
      }}
      onPointerUp={(e) => {
        e.stopPropagation();
        clearTimer();
        dragRef.current = null;
        setDragging(false);
      }}
      onPointerCancel={() => {
        clearTimer();
        dragRef.current = null;
        setDragging(false);
      }}
      title="Drag to orbit 3D shape · Tap X/Y/Z to snap · Long-press to turn OFF"
      className={`sf-panel absolute right-3 top-3 z-30 flex flex-col items-center select-none touch-none rounded-2xl border border-neutral-300/60 dark:border-white/15 bg-white/75 dark:bg-[#141720]/80 backdrop-blur-md shadow-lg p-1 ${
        dragging ? 'cursor-grabbing' : 'cursor-grab'
      }`}
      style={{ width: 80 }}
    >
      <svg width="72" height="72" viewBox="0 0 72 72" className="overflow-visible">
        <circle cx={cx} cy={cy} r="28" fill="rgba(255,255,255,0.04)" stroke="rgba(148,163,184,0.28)" strokeWidth="1" />
        {axes.map((ax) => {
          const tx = cx + ax.x * len;
          const ty = cy + ax.y * len;
          return (
            <g
              key={ax.id}
              onClick={(ev) => {
                ev.stopPropagation();
                snapAxis(ax.id);
              }}
              style={{ cursor: 'pointer' }}
            >
              <line x1={cx} y1={cy} x2={tx} y2={ty} stroke={ax.color} strokeWidth={ax.z >= 0 ? 2.6 : 1.5} opacity={ax.z >= 0 ? 1 : 0.45} strokeLinecap="round" />
              <circle cx={tx} cy={ty} r={ax.z >= 0 ? 7.5 : 6} fill={ax.color} opacity={ax.z >= 0 ? 0.96 : 0.6} />
              <text
                x={tx}
                y={ty + 3}
                textAnchor="middle"
                fontSize="8.5"
                fontWeight="800"
                fill="#111318"
              >
                {ax.label}
              </text>
            </g>
          );
        })}
        <circle cx={cx} cy={cy} r="2.8" fill="#FFFC00" stroke="#111318" strokeWidth="1" />
      </svg>
      <span className="pb-0.5 text-[9px] font-medium text-neutral-500 dark:text-neutral-400">
        Hold to hide
      </span>
    </div>
  );
}
