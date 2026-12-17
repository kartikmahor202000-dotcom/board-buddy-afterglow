import { cn } from "@/lib/utils";

/** Limeboard mark: two board columns and a dot. Also used as the assistant's avatar. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className={cn("size-8 shrink-0", className)}>
      <rect width="64" height="64" rx="18" className="fill-primary" />
      <rect x="13" y="14" width="16" height="36" rx="6" className="fill-lime dark:fill-primary-foreground" />
      <rect x="35" y="14" width="16" height="22" rx="6" className="fill-peach" />
      <circle cx="43" cy="45" r="5" className="fill-lime dark:fill-primary-foreground" />
    </svg>
  );
}
