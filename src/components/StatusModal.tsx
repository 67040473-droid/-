import { formatDuration } from '../game/rules';
import type { EndRunSnapshot, GamePhase } from '../game/types';

interface StatusModalProps {
  phase: GamePhase;
  currentMass: number;
  bestMass: number;
  elapsedSeconds: number;
  endRun: EndRunSnapshot | null;
  playerAccentColor: string;
  onResume: () => void;
  onRestart: () => void;
  onTitle: () => void;
}

export function StatusModal({
  phase,
  currentMass,
  bestMass,
  elapsedSeconds,
  endRun,
  playerAccentColor,
  onResume,
  onRestart,
  onTitle,
}: StatusModalProps) {
  if (phase === 'paused') {
    return (
      <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#182026]/35 p-4">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pause-title"
          className="hud-plaque flex w-full max-w-sm flex-col items-center gap-5 rounded-2xl p-6 text-center sm:p-7"
        >
          <div className="flex flex-col gap-1">
            <h2 id="pause-title" className="font-display text-3xl font-bold text-[#182026]">
              หยุดชั่วคราว
            </h2>
            <p className="text-sm font-medium text-[#55606b]">กด P หรือ Esc เพื่อกลับเข้าสนาม</p>
          </div>

          <div className="grid w-full grid-cols-2 gap-3 border-y border-[#182026]/15 py-4 tabular-nums">
            <div className="flex flex-col">
              <span className="text-xs font-semibold text-[#55606b]">มวลปัจจุบัน</span>
              <span className="font-display text-2xl font-bold text-[#182026]">{currentMass.toLocaleString()}</span>
            </div>
            <div className="flex flex-col">
              <span className="text-xs font-semibold text-[#55606b]">เวลาที่เล่น</span>
              <span className="font-display text-2xl font-bold text-[#182026]">{formatDuration(elapsedSeconds)}</span>
            </div>
          </div>

          <div className="flex w-full flex-col gap-2.5">
            <button
              type="button"
              onClick={onResume}
              className="primary-cta w-full cursor-pointer rounded-xl px-5 py-3 font-display text-lg font-bold text-[#FFFDF8]"
              style={{ backgroundColor: playerAccentColor }}
            >
              ดำเนินต่อ
            </button>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={onRestart}
                className="hud-btn cursor-pointer rounded-xl px-4 py-2.5 text-sm font-bold text-[#182026]"
              >
                เริ่มใหม่
              </button>
              <button
                type="button"
                onClick={onTitle}
                className="hud-btn cursor-pointer rounded-xl px-4 py-2.5 text-sm font-bold text-[#182026]"
              >
                หน้าหลัก
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (phase === 'gameover' && endRun) {
    return (
      <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#182026]/40 p-4">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="gameover-title"
          className="hud-plaque flex w-full max-w-md flex-col items-center gap-5 rounded-2xl p-6 text-center sm:p-8"
        >
          <div className="flex flex-col gap-1">
            <h2 id="gameover-title" className="font-display text-4xl font-bold text-[#182026]">
              ถูกกลืนแล้ว!
            </h2>
            <p className="text-sm font-medium text-[#55606b]">
              {endRun.eatenBy ? `แพ้ให้กับ ${endRun.eatenBy}` : 'จบการแข่งขันในรอบนี้'}
              {endRun.isNewBest && ' · สถิติใหม่!'}
            </p>
          </div>

          <div className="grid w-full grid-cols-3 gap-3 border-y border-[#182026]/15 py-4 tabular-nums">
            <div className="flex flex-col">
              <span className="text-xs font-semibold text-[#55606b]">มวลสูงสุด</span>
              <span className="font-display text-2xl font-bold text-[#182026] sm:text-3xl">
                {endRun.peakMass.toLocaleString()}
              </span>
            </div>
            <div className="flex flex-col">
              <span className="text-xs font-semibold text-[#55606b]">จุดที่กิน</span>
              <span className="font-display text-2xl font-bold text-[#182026] sm:text-3xl">
                {endRun.dotsEaten.toLocaleString()}
              </span>
            </div>
            <div className="flex flex-col">
              <span className="text-xs font-semibold text-[#55606b]">อันดับดีสุด</span>
              <span className="font-display text-2xl font-bold text-[#182026] sm:text-3xl">
                #{endRun.bestRank}
              </span>
            </div>
          </div>

          <div className="flex w-full items-center justify-between text-xs font-semibold text-[#55606b] tabular-nums px-1">
            <span>เวลาอยู่รอด {formatDuration(endRun.timeSeconds)}</span>
            <span>กลืนคู่แข่ง {endRun.kills}</span>
            <span>สถิติตลอดกาล {Math.max(bestMass, endRun.bestMass).toLocaleString()}</span>
          </div>

          <div className="flex w-full flex-col gap-2.5">
            <button
              type="button"
              data-start="true"
              onClick={onRestart}
              className="primary-cta w-full cursor-pointer rounded-xl px-6 py-3.5 font-display text-xl font-bold text-[#FFFDF8]"
              style={{ backgroundColor: playerAccentColor }}
            >
              เล่นอีกครั้ง
            </button>
            <button
              type="button"
              onClick={onTitle}
              className="hud-btn w-full cursor-pointer rounded-xl px-4 py-2.5 text-sm font-bold text-[#182026]"
            >
              กลับหน้าหลัก
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
}
