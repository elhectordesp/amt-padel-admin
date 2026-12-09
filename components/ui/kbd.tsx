import { cn } from "@/lib/utils"

/** Una tecla o combinación («Ctrl K»): 12/500, borde y radio pequeño (spec §4.23). */
export function Kbd({ className, ...props }: React.ComponentProps<"kbd">) {
  return (
    <kbd
      data-slot="kbd"
      className={cn(
        "inline-flex h-5 min-w-5 items-center justify-center rounded-sm border border-border px-1 font-sans text-xs font-medium text-muted-foreground",
        className
      )}
      {...props}
    />
  )
}
