/** Driftwatch mark: a highlighted line with a probe ring on it. */
export function Mark({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="1" y="9" width="22" height="6" rx="3" fill="#ffe14d" />
      <circle cx="16" cy="12" r="4.2" fill="#110e38" stroke="#f2efff" strokeWidth="1.8" />
    </svg>
  );
}
