import React from "react";

const VARIANT_STYLES = {
  primary:
    "bg-gradient-to-b from-blue-500 to-blue-600 hover:from-blue-400 hover:to-blue-500 text-white border-b-4 border-blue-800 shadow-[0_6px_18px_-4px_rgba(59,130,246,0.5),inset_0_1px_0_rgba(255,255,255,0.3)]",
  emerald:
    "bg-gradient-to-b from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 text-white border-b-4 border-emerald-800 shadow-[0_6px_18px_-4px_rgba(16,185,129,0.5),inset_0_1px_0_rgba(255,255,255,0.3)]",
  danger:
    "bg-gradient-to-b from-red-500 to-red-600 hover:from-red-400 hover:to-red-500 text-white border-b-4 border-red-800 shadow-[0_6px_18px_-4px_rgba(239,68,68,0.5),inset_0_1px_0_rgba(255,255,255,0.3)]",
  amber:
    "bg-gradient-to-b from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-semibold border-b-4 border-amber-800 shadow-[0_6px_18px_-4px_rgba(245,158,11,0.45),inset_0_1px_0_rgba(255,255,255,0.4)]",
  slate:
    "bg-gradient-to-b from-slate-700 to-slate-800 hover:from-slate-600 hover:to-slate-700 text-slate-100 border-b-4 border-slate-950 shadow-[0_6px_16px_-4px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.16)]",
};

const SIZE_STYLES = {
  sm: "px-3 py-1.5 text-xs rounded-lg gap-1.5",
  md: "px-4 py-2.5 text-sm rounded-xl gap-2",
  lg: "px-5 py-3 text-sm rounded-xl gap-2.5",
};

export default function Button3D({
  children,
  variant = "primary",
  size = "md",
  className = "",
  disabled = false,
  type = "button",
  onClick,
  ...rest
}) {
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className={[
        "inline-flex items-center justify-center font-medium tracking-tight select-none",
        "transition-all duration-150 ease-out",
        "active:translate-y-[2px] active:border-b-2",
        "disabled:opacity-50 disabled:cursor-not-allowed disabled:active:translate-y-0 disabled:active:border-b-4",
        VARIANT_STYLES[variant] || VARIANT_STYLES.primary,
        SIZE_STYLES[size] || SIZE_STYLES.md,
        className,
      ].join(" ")}
      {...rest}
    >
      {children}
    </button>
  );
}
