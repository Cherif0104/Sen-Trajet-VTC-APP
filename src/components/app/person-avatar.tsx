import { cn } from "@/lib/utils";

export function PersonAvatar({ name, fileId, size = "md", className }: { name: string; fileId?: string | null; size?: "sm" | "md" | "lg" | "xl"; className?: string }) {
  const initials = name
    .replace(/\(.*?\)/g, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
  const dim = { sm: "size-8 text-xs", md: "size-10 text-sm", lg: "size-16 text-lg", xl: "size-28 text-3xl" }[size];
  return fileId ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={`/api/files/${fileId}`} alt={`Photo de ${name}`} className={cn("shrink-0 rounded-full object-cover ring-1 ring-border", dim, className)} />
  ) : (
    <span aria-hidden className={cn("inline-flex shrink-0 items-center justify-center rounded-full bg-ink font-semibold text-gold", dim, className)}>
      {initials || "?"}
    </span>
  );
}
