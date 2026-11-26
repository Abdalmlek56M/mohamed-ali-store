import { cx, type Size } from "./variants";

const SIZES: Record<Size, string> = { sm: "size-8 text-caption", md: "size-10 text-small", lg: "size-12 text-h4" };

/** First letters of up to two words of the name. */
function initialsOf(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => Array.from(word)[0] ?? "")
    .join("")
    .toUpperCase();
}

interface AvatarProps {
  name: string;
  size?: Size;
  className?: string;
}

/** Initials in a circle. The name is the accessible label. */
export function Avatar({ name, size = "md", className }: AvatarProps) {
  return (
    <span
      role="img"
      aria-label={name}
      className={cx("inline-flex shrink-0 items-center justify-center rounded-full bg-primary-soft font-semibold text-link", SIZES[size], className)}
    >
      <span aria-hidden="true">{initialsOf(name)}</span>
    </span>
  );
}
