import React from "react";

export default function CibilGauge3D({ score = 650, category = "Fair" }) {
  const clamped = Math.max(300, Math.min(900, Number(score) || 300));
  const pct = (clamped - 300) / 600; // 0..1
  const radius = 84;
  const circumference = Math.PI * radius; // semicircle length
  const strokeDashoffset = circumference * (1 - pct);

  let accent = "#F59E0B";
  let glow = "rgba(245, 158, 11, 0.35)";
  let textColor = "text-amber-400";
  if (clamped >= 720) {
    accent = "#10B981";
    glow = "rgba(16, 185, 129, 0.35)";
    textColor = "text-emerald-400";
  } else if (clamped < 600) {
    accent = "#EF4444";
    glow = "rgba(239, 68, 68, 0.35)";
    textColor = "text-red-400";
  }

  return (
    <div className="relative flex flex-col items-center justify-center p-4 rounded-2xl bg-[#0B1120]/70 border border-white/10 shadow-[inset_0_2px_8px_rgba(0,0,0,0.6)]">
      <div className="relative w-56 h-32 flex items-end justify-center">
        <svg viewBox="0 0 220 125" className="w-full h-full overflow-visible">
          <defs>
            <linearGradient id="cibilGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#EF4444" />
              <stop offset="50%" stopColor="#F59E0B" />
              <stop offset="100%" stopColor="#10B981" />
            </linearGradient>
            <filter id="gaugeShadow" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="0" dy="3" stdDeviation="4" floodColor={glow} />
            </filter>
          </defs>

          {/* Outer recessed 3D track */}
          <path
            d="M 26 110 A 84 84 0 0 1 194 110"
            fill="none"
            stroke="#1E293B"
            strokeWidth="18"
            strokeLinecap="round"
          />
          <path
            d="M 26 110 A 84 84 0 0 1 194 110"
            fill="none"
            stroke="rgba(255,255,255,0.06)"
            strokeWidth="2"
            strokeLinecap="round"
          />

          {/* Active illuminated arc */}
          <path
            d="M 26 110 A 84 84 0 0 1 194 110"
            fill="none"
            stroke="url(#cibilGrad)"
            strokeWidth="14"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            filter="url(#gaugeShadow)"
            style={{ transition: "stroke-dashoffset 700ms ease-out" }}
          />

          {/* Scale labels */}
          <text x="18" y="124" fill="#64748B" fontSize="10" fontWeight="600">
            300
          </text>
          <text x="102" y="18" fill="#64748B" fontSize="10" fontWeight="600">
            600
          </text>
          <text x="186" y="124" fill="#64748B" fontSize="10" fontWeight="600">
            900
          </text>
        </svg>

        <div className="absolute bottom-1 flex flex-col items-center">
          <span className="text-3xl font-bold tracking-tight text-white">
            {clamped}
          </span>
          <span className={`text-xs font-semibold uppercase tracking-wider ${textColor}`}>
            {category} Credit
          </span>
        </div>
      </div>

      <div className="mt-2 w-full flex items-center justify-between text-[11px] text-slate-400 border-t border-white/5 pt-2">
        <span>Risk Band</span>
        <span className="font-mono font-medium" style={{ color: accent }}>
          {clamped >= 750
            ? "Prime Tier"
            : clamped >= 700
              ? "Near-Prime"
              : clamped >= 600
                ? "Sub-Prime"
                : "High Default Risk"}
        </span>
      </div>
    </div>
  );
}
