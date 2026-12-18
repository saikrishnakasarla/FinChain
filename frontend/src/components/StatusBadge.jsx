import React from "react";

export function RiskBadge({ level }) {
  const normalized = String(level || "Medium").toLowerCase();
  const style =
    normalized === "low"
      ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
      : normalized === "high"
        ? "bg-red-500/15 text-red-300 border-red-500/30"
        : "bg-amber-500/15 text-amber-300 border-amber-500/30";

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${style}`}
    >
      <span
        className={`w-1.5 h-1.5 rounded-full ${
          normalized === "low"
            ? "bg-emerald-400"
            : normalized === "high"
              ? "bg-red-400"
              : "bg-amber-400"
        }`}
      />
      {level || "Medium"} Risk
    </span>
  );
}

export function StatusBadge({ status }) {
  const s = String(status || "Pending").toUpperCase();
  let cls = "bg-slate-700/60 text-slate-200 border-slate-600/40";
  if (
    s.includes("APPROVED") ||
    s.includes("DISBURSED") ||
    s.includes("REPAID") ||
    s === "VERIFIED" ||
    s === "SETTLED" ||
    s === "CLOSED"
  ) {
    cls = "bg-emerald-500/15 text-emerald-300 border-emerald-500/30";
  } else if (
    s.includes("REJECTED") ||
    s.includes("TAMPERED") ||
    s.includes("DEFAULT")
  ) {
    cls = "bg-red-500/15 text-red-300 border-red-500/30";
  } else if (
    s.includes("PENDING") ||
    s.includes("APPLIED") ||
    s.includes("MANUAL") ||
    s.includes("ACTIVE")
  ) {
    cls = "bg-amber-500/15 text-amber-300 border-amber-500/30";
  }

  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-semibold border ${cls}`}
    >
      {status}
    </span>
  );
}
