interface IconProps {
  size?: number;
  className?: string;
  fill?: string;
}

function baseProps(size: number, className?: string) {
  return {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true as const,
    className,
  };
}

export function ArrowRight({ size = 16, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <path d="M5 12h14" />
      <path d="m12 5 7 7-7 7" />
    </svg>
  );
}

export function ArrowUpRight({ size = 16, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <path d="M7 7h10v10" />
      <path d="M7 17 17 7" />
    </svg>
  );
}

export function Check({ size = 16, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

export function Copy({ size = 16, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
      <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
    </svg>
  );
}

export function Play({ size = 16, className, fill = "none" }: IconProps) {
  return (
    <svg {...baseProps(size, className)} fill={fill}>
      <polygon points="6 3 20 12 6 21 6 3" />
    </svg>
  );
}

export function Pause({ size = 16, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <path d="M9 5v14m6-14v14" />
    </svg>
  );
}

export function Terminal({ size = 16, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <polyline points="4 17 10 11 4 5" />
      <line x1="12" x2="20" y1="19" y2="19" />
    </svg>
  );
}

export function X({ size = 16, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );
}

export function WindowsLogo({ size = 16, className }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M3 5.55 10.94 4.4v7.15H3V5.55Zm8.94-1.29L21 3v8.55h-9.06V4.26ZM3 12.45h7.94v7.15L3 18.45v-6Zm8.94 0H21V21l-9.06-1.26v-7.29Z" />
    </svg>
  );
}

export function AndroidLogo({ size = 17, className }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M17.53 11.2c-.55 0-1-.45-1-1s.45-1 1-1 1 .45 1 1-.45 1-1 1Zm-11.06 0c-.55 0-1-.45-1-1s.45-1 1-1 1 .45 1 1-.45 1-1 1Zm11.42-5.43 1.99-3.45a.42.42 0 0 0-.15-.57.42.42 0 0 0-.57.15l-2.02 3.5a12.1 12.1 0 0 0-5.14-1.12c-1.85 0-3.6.4-5.14 1.12L4.84 1.9a.42.42 0 0 0-.57-.15.42.42 0 0 0-.15.57l1.99 3.45C2.69 7.64.35 11.09 0 15.17h24c-.35-4.08-2.69-7.53-6.11-9.4Z" />
    </svg>
  );
}

export function DockerLogo({ size = 18, className }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M13.98 11.08h2.12v-1.9h-2.12v1.9Zm-2.68 0h2.12v-1.9H11.3v1.9Zm-2.69 0h2.12v-1.9H8.61v1.9Zm-2.68 0h2.12v-1.9H5.93v1.9Zm2.68-2.43h2.12v-1.9H8.61v1.9Zm2.69 0h2.12v-1.9H11.3v1.9Zm2.68 0h2.12v-1.9h-2.12v1.9Zm-2.68-2.44h2.12V4.31H11.3v1.9Zm12.37 5.73c-.54-.36-1.78-.49-2.74-.31-.12-.91-.64-1.71-1.57-2.43l-.53-.35-.35.53c-.46.7-.6 1.85-.24 2.74-.29.16-.86.38-1.61.37H1.14l-.07.43c-.15 1.07-.03 2.15.35 3.17.48 1.24 1.29 2.16 2.38 2.71 1.24.63 2.86.95 4.74.95.92 0 1.85-.09 2.77-.27a11.3 11.3 0 0 0 3.74-1.45 9.8 9.8 0 0 0 2.77-2.66c.83-1.15 1.38-2.45 1.66-3.71h.14c.96 0 1.56-.39 1.89-.71.22-.22.4-.49.51-.78l.08-.23-.49-.2Z" />
    </svg>
  );
}
