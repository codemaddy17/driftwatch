/** Driftwatch mark: a depth sounding, a ring on a plumb line. */
export function Mark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="9" r="5.5" stroke="currentColor" strokeWidth="2" />
      <path d="M12 14.5V23" stroke="#d4206a" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
