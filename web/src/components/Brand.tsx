/**
 * The double-arc S: the upper half is money coming in, the lower half money going out.
 * Two circles of radius 4.5 meet at the centre; 3.6 stroke, butt caps.
 */
export function BrandMark({ height = 22, className }: { height?: number; className?: string }) {
  return (
    <svg
      className={className}
      width={(height * 13.2) / 22}
      height={height}
      viewBox="5.4 1 13.2 22"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M12 3a4.5 4.5 0 0 0 0 9" fill="none" stroke="var(--sim-mark-1)" strokeWidth="3.6" />
      <path d="M12 12a4.5 4.5 0 0 1 0 9" fill="none" stroke="var(--sim-mark-2)" strokeWidth="3.6" />
    </svg>
  );
}

export function BrandLockup({
  className,
  markClassName,
}: {
  className?: string;
  markClassName?: string;
}) {
  return (
    <span className={className}>
      <BrandMark className={markClassName} />
      <span>simfiment</span>
    </span>
  );
}
