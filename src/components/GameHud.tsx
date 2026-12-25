import { Pause, RotateCcw, Volume2, VolumeX, Zap, Send } from 'lucide-react';
import type { HudSnapshot } from '../game/types';

interface GameHudProps {
  hud: HudSnapshot;
  onTogglePause: () => void;
  onToggleMute: () => void;
  onRestart: () => void;
  onDash: () => void;
  onEject: () => void;
}

export function GameHud({
  hud,
  onTogglePause,
  onToggleMute,
  onRestart,
  onDash,
  onEject,
}: GameHudProps) {
  const dashReady = hud.dashCharge >= 0.99;

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-3 sm:p-4">
      {/* Top Perimeter Row */}
      <div className="flex items-start justify-between gap-3">
        {/* Top-Left: Primary Hero Mass + Compact Inline Metadata */}
        <section
          aria-label="สถานะผู้เล่น"
          className="hud-plaque flex flex-col gap-1 rounded-xl px-3.5 py-2 sm:px-4 sm:py-2.5"
        >
          <div className="flex items-baseline gap-2">
            <span className="text-xs font-bold text-[#55606b]">มวล</span>
            <span
              data-testid="hud-mass"
              className="font-display text-3xl font-bold leading-none text-[#182026] tabular-nums sm:text-4xl"
            >
              {hud.mass.toLocaleString()}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-semibold text-[#55606b] tabular-nums">
            <span data-testid="hud-rank" className="text-[#182026]">
              อันดับ #{hud.rank}/{hud.totalOrbs}
            </span>
            <span aria-hidden="true">·</span>
            <span data-testid="hud-dots">กิน {hud.dotsEaten}</span>
            {hud.kills > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>กลืน {hud.kills}</span>
              </>
            )}
          </div>
          {hud.comboCount >= 2 && (
            <div className="mt-0.5 flex items-center gap-2">
              <span className="text-xs font-bold text-[#D97706] tabular-nums">
                คอมโบ x{hud.comboCount}
              </span>
              <div className="h-1.5 w-16 overflow-hidden rounded-full bg-[#E5E1D5] border border-[#182026]/30">
                <div
                  className="h-full bg-[#F59E0B] transition-transform duration-75 origin-left"
                  style={{ transform: `scaleX(${hud.comboProgress})` }}
                />
              </div>
            </div>
          )}
        </section>

        {/* Top-Right: Leaderboard + Compact Utility Buttons */}
        <div className="flex flex-col items-end gap-2">
          <div className="flex items-center gap-1.5 pointer-events-auto">
            <button
              type="button"
              tabIndex={-1}
              aria-label={hud.muted ? 'เปิดเสียง (M)' : 'ปิดเสียง (M)'}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMute();
              }}
              className="hud-btn flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl text-[#182026]"
            >
              {hud.muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label="เริ่มใหม่ (R)"
              onClick={(e) => {
                e.currentTarget.blur();
                onRestart();
              }}
              className="hud-btn flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl text-[#182026]"
            >
              <RotateCcw className="h-4.5 w-4.5" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label="หยุดชั่วคราว (P)"
              onClick={(e) => {
                e.currentTarget.blur();
                onTogglePause();
              }}
              className="hud-btn flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl text-[#182026]"
            >
              <Pause className="h-5 w-5" />
            </button>
          </div>

          <section
            aria-label="กระดานผู้นำ"
            className="hud-plaque hidden w-44 flex-col gap-1 rounded-xl px-3 py-2 sm:flex"
          >
            <h2 className="text-[11px] font-bold text-[#55606b] pb-0.5 border-b border-[#182026]/15">
              กระดานผู้นำ
            </h2>
            <ol className="flex flex-col gap-0.5 text-xs">
              {hud.leaderboard.map((row) => (
                <li
                  key={row.id}
                  className={`flex items-center justify-between gap-2 tabular-nums ${
                    row.isPlayer ? 'font-bold text-[#182026]' : 'font-medium text-[#55606b]'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span className="w-3.5 shrink-0 text-[11px]">{row.rank}.</span>
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full border border-[#182026]"
                      style={{ backgroundColor: row.color }}
                      aria-hidden="true"
                    />
                    <span className="truncate">{row.name}</span>
                  </span>
                  <span className="shrink-0">{row.mass}</span>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>

      {/* Bottom Perimeter Row */}
      <div className="flex items-end justify-between gap-3">
        {/* Bottom-Left: Dash & Eject Action Affordances */}
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onDash();
            }}
            className={`hud-btn flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold whitespace-nowrap ${
              dashReady ? 'text-[#182026]' : 'text-[#55606b] opacity-80'
            }`}
            aria-label="พุ่งตัว (Space)"
          >
            <Zap className={`h-4 w-4 shrink-0 ${dashReady ? 'fill-[#FBBF24] text-[#182026]' : ''}`} />
            <span className="flex flex-col items-start leading-tight">
              <span>พุ่ง [Space]</span>
              <span className="mt-0.5 block h-1 w-14 overflow-hidden rounded-full bg-[#E5E1D5]">
                <span
                  className="block h-full origin-left bg-[#182026]"
                  style={{ transform: `scaleX(${hud.dashCharge})` }}
                />
              </span>
            </span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            disabled={!hud.canEject}
            onClick={(e) => {
              e.currentTarget.blur();
              onEject();
            }}
            className={`hud-btn flex items-center gap-1.5 rounded-xl px-3 py-2.5 text-xs font-bold whitespace-nowrap ${
              hud.canEject
                ? 'cursor-pointer text-[#182026]'
                : 'cursor-not-allowed text-[#94a3b8] opacity-65'
            }`}
            aria-label="ยิงมวล (E)"
          >
            <Send className="h-3.5 w-3.5 shrink-0" />
            <span>ยิงมวล [E]</span>
          </button>
        </div>

        {/* Bottom-Right: Live Minimap */}
        <section
          aria-label="แผนที่ย่อ"
          className="hud-plaque overflow-hidden rounded-xl p-1"
        >
          <svg
            viewBox="0 0 100 100"
            className="block h-[76px] w-[76px] rounded-lg bg-[#F7F5EF] sm:h-[96px] sm:w-[96px]"
            aria-hidden="true"
          >
            {/* Crosshair guides */}
            <line x1="50" y1="0" x2="50" y2="100" stroke="#E3DFD3" strokeWidth="1" />
            <line x1="0" y1="50" x2="100" y2="50" stroke="#E3DFD3" strokeWidth="1" />
            {hud.minimapBlips.map((b, idx) => (
              <circle
                key={`${b.kind}-${idx}`}
                cx={b.nx * 100}
                cy={b.ny * 100}
                r={b.nr}
                fill={b.color}
                stroke={b.kind === 'player' ? '#182026' : 'none'}
                strokeWidth={b.kind === 'player' ? 1.2 : 0}
              />
            ))}
          </svg>
        </section>
      </div>
    </div>
  );
}
