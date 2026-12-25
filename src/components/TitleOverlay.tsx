import { PLAYER_COLORS } from '../game/types';

interface TitleOverlayProps {
  playerName: string;
  selectedColorId: string;
  bestMass: number;
  onNameChange: (name: string) => void;
  onColorChange: (colorId: string) => void;
  onStart: () => void;
}

export function TitleOverlay({
  playerName,
  selectedColorId,
  bestMass,
  onNameChange,
  onColorChange,
  onStart,
}: TitleOverlayProps) {
  const activeColor = PLAYER_COLORS.find((c) => c.id === selectedColorId) ?? PLAYER_COLORS[0];

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col items-center justify-between p-4 sm:p-6">
      {/* Top quiet best score readout only if player has played before */}
      <div className="flex w-full justify-end">
        {bestMass > 0 && (
          <div className="hud-plaque px-3.5 py-1.5 text-sm font-medium text-[#182026] tabular-nums">
            สถิติสูงสุด <span className="font-display text-base font-bold">{bestMass.toLocaleString()}</span>
          </div>
        )}
      </div>

      {/* Centered focal lockup with crisp warm paper plate */}
      <main className="pointer-events-auto hud-plaque flex w-full max-w-md flex-col items-center gap-5 rounded-2xl px-6 py-7 sm:px-8 sm:py-8">
        {/* Custom SVG Emblem & Title Lockup */}
        <div className="flex flex-col items-center gap-2 text-center">
          <svg
            viewBox="0 0 180 76"
            className="h-[68px] w-[160px] shrink-0"
            aria-hidden="true"
          >
            {/* Tiny floating candy dots being pulled in */}
            <circle cx="18" cy="48" r="6" fill="#E63946" stroke="#182026" strokeWidth="2.4" />
            <circle cx="34" cy="24" r="5" fill="#F59E0B" stroke="#182026" strokeWidth="2.2" />
            <circle cx="48" cy="54" r="7" fill="#2A9D8F" stroke="#182026" strokeWidth="2.4" />
            {/* Motion lines */}
            <path d="M58 38 L70 38" stroke="#182026" strokeWidth="2.4" strokeLinecap="round" strokeDasharray="3 4" />
            {/* Main glossy hero orb */}
            <circle cx="106" cy="40" r="28" fill={activeColor.fill} stroke="#182026" strokeWidth="3.2" />
            <ellipse
              cx="95"
              cy="28"
              rx="10"
              ry="5"
              transform="rotate(-24 95 28)"
              fill={activeColor.highlight}
              opacity="0.82"
            />
            {/* Expressive eyes looking left toward the dots */}
            <circle cx="94" cy="36" r="5.5" fill="#FFFDF8" stroke="#182026" strokeWidth="2" />
            <circle cx="92" cy="36" r="2.8" fill="#182026" />
            <circle cx="109" cy="36" r="5.5" fill="#FFFDF8" stroke="#182026" strokeWidth="2" />
            <circle cx="107" cy="36" r="2.8" fill="#182026" />
            {/* Golden dot ahead of rival side */}
            <circle cx="152" cy="22" r="8.5" fill="#FBBF24" stroke="#182026" strokeWidth="2.4" />
            <circle cx="149" cy="19" r="2.6" fill="#FFFDF8" opacity="0.85" />
            <circle cx="160" cy="54" r="5.5" fill="#8B5CF6" stroke="#182026" strokeWidth="2.2" />
          </svg>

          <h1 className="font-display text-5xl font-bold tracking-tight text-[#182026] leading-none sm:text-[54px]">
            เม็ดโต
          </h1>
          <p className="text-sm font-medium text-[#55606b] sm:text-base">
            กินจุดสีสัน หลบหนามเขียว ยิ่งกินยิ่งตัวใหญ่
          </p>
        </div>

        {/* Name & Color Customization */}
        <div className="flex w-full flex-col gap-3.5">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="player-name-input" className="text-xs font-semibold text-[#55606b]">
              ชื่อของคุณ
            </label>
            <input
              id="player-name-input"
              type="text"
              maxLength={16}
              value={playerName}
              onChange={(e) => onNameChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  onStart();
                }
              }}
              placeholder="ผู้เล่น"
              className="w-full rounded-xl border-2 border-[#182026] bg-[#FFFDF8] px-3.5 py-2.5 text-base font-semibold text-[#182026] placeholder:text-[#94a3b8]"
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#55606b]">เลือกสี</span>
            <div className="flex items-center gap-2.5" role="radiogroup" aria-label="เลือกสีลูกแก้ว">
              {PLAYER_COLORS.map((c) => {
                const isSelected = c.id === selectedColorId;
                return (
                  <button
                    key={c.id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    aria-label={`เลือกสี${c.label}`}
                    onClick={() => onColorChange(c.id)}
                    className={`h-9 w-9 rounded-full border-2 border-[#182026] transition-transform cursor-pointer ${
                      isSelected ? 'scale-110 ring-2 ring-[#182026] ring-offset-2 ring-offset-[#FFFDF8]' : 'hover:scale-105'
                    }`}
                    style={{ backgroundColor: c.fill }}
                  />
                );
              })}
            </div>
          </div>
        </div>

        {/* Single Clear Primary CTA */}
        <button
          type="button"
          data-start="true"
          onClick={onStart}
          className="primary-cta w-full cursor-pointer rounded-xl px-6 py-3.5 font-display text-xl font-bold text-[#FFFDF8] whitespace-nowrap"
          style={{ backgroundColor: activeColor.fill }}
        >
          เริ่มเล่น
        </button>
      </main>

      {/* Flat borderless inline control hint */}
      <footer className="text-center text-xs font-semibold text-[#182026]/80 ink-stroke-text sm:text-sm">
        เมาส์ หรือ WASD เคลื่อนที่ · Space พุ่งตัว · E ยิงมวล · P หยุดชั่วคราว
      </footer>
    </div>
  );
}
