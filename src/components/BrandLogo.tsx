import { cn } from "@/lib/utils"

export function BrandLogo({ className }: { className?: string }) {
  return <span className={cn("inline-flex shrink-0 items-center gap-2.5", className)}>
    <img src="/brand-mark.svg" alt="" aria-hidden="true" width={36} height={36} className="size-9 rounded-[10px]" />
    <span className="text-xl font-black tracking-tight">split<span className="text-primary">XL.</span></span>
  </span>
}
