import { useState } from "react"
import { BarChart, Bar, PieChart, Pie, Cell, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts"
import { ChartBar, ChartPie, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { formatINR } from "@/lib/money"
import { chartColor } from "@/lib/analytics"
import { cn } from "@/lib/utils"

export type ChartRow = { id: string; name: string; value: number }
export function SpendingChart({ title, description, data, selected, onSelect, budget, initialMode = "bar" }: { title: string; description: string; data: ChartRow[]; selected?: string; onSelect?: (id?: string) => void; budget?: number; initialMode?: "bar" | "pie" }) {
  const [mode, setMode] = useState<"bar" | "pie">(initialMode)
  const [localSelection, setLocalSelection] = useState<string>()
  const active = onSelect ? selected : localSelection
  const select = (id?: string) => onSelect ? onSelect(id) : setLocalSelection(id)
  const toggle = (id: string) => select(active === id ? undefined : id)
  const total = data.reduce((sum,row) => sum + row.value,0)
  return <section className="min-w-0 rounded-2xl border bg-card p-5 sm:p-6">
    <div className="mb-2 flex flex-wrap items-start justify-between gap-3"><h3 className="text-base font-bold">{title}</h3><div className="flex gap-1" aria-label={`${title} chart type`}><Button variant={mode === "bar" ? "secondary" : "ghost"} size="icon-sm" aria-label={`${title}: bars`} aria-pressed={mode === "bar"} onClick={() => setMode("bar")}><ChartBar /></Button><Button variant={mode === "pie" ? "secondary" : "ghost"} size="icon-sm" aria-label={`${title}: donut`} aria-pressed={mode === "pie"} onClick={() => setMode("pie")}><ChartPie /></Button></div></div>
    <p className="mb-4 text-sm text-muted-foreground">{description}</p>
    {data.length === 0 ? <p className="py-12 text-center text-sm text-muted-foreground">No expenses in this period.</p> : <>
      <div className="h-56 w-full min-w-0" aria-label={`${title} visualization`}>
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          {mode === "pie" ? <PieChart><Pie data={data} dataKey="value" nameKey="name" innerRadius={55} outerRadius={90} paddingAngle={3} stroke="var(--card)" isAnimationActive={false}>
            {data.map(row => <Cell key={row.id} fill={chartColor(row.id)} opacity={active && active !== row.id ? 0.25 : 1} onClick={() => toggle(row.id)} cursor="pointer" />)}
          </Pie><Tooltip cursor={false} formatter={value => formatINR(Number(value))} contentStyle={{ background: "var(--popover)", color: "var(--popover-foreground)", border: "1px solid var(--border)", borderRadius: 12 }} itemStyle={{ color: "var(--foreground)" }} /></PieChart> :
          <BarChart data={data} layout="vertical" margin={{ left: 0, right: 16, top: 0, bottom: 0 }} accessibilityLayer>
            <XAxis type="number" tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} tickFormatter={value => `₹${new Intl.NumberFormat("en-IN", { notation: "compact" }).format(Number(value) / 100)}`} axisLine={false} tickLine={false} />
            <YAxis type="category" dataKey="name" hide />
            <Tooltip cursor={false} formatter={value => formatINR(Number(value))} contentStyle={{ background: "var(--popover)", color: "var(--popover-foreground)", border: "1px solid var(--border)", borderRadius: 12 }} itemStyle={{ color: "var(--foreground)" }} />
            <Bar dataKey="value" name="Spending" radius={[0,6,6,0]} maxBarSize={32} activeBar={false} isAnimationActive={false}>
              {data.map(row => <Cell key={row.id} fill={chartColor(row.id)} opacity={active && active !== row.id ? 0.25 : 1} onClick={() => toggle(row.id)} cursor="pointer" />)}
            </Bar>
          </BarChart>}
        </ResponsiveContainer>
      </div>
      <div className="mt-3 space-y-1">{data.map(row => <button type="button" key={row.id} aria-pressed={active === row.id} onClick={() => toggle(row.id)} className={cn("flex w-full items-center gap-3 rounded-lg border px-3 py-3 text-left text-sm transition-colors", active === row.id ? "border-primary bg-primary/5" : "border-transparent hover:bg-primary/5")}><span className="size-3 shrink-0 rounded-full" style={{ background: chartColor(row.id) }} /><span className="min-w-0 flex-1 break-words">{row.name}<span className="block text-xs text-muted-foreground">{budget && budget > 0 ? `${(row.value / budget * 100).toFixed(0)}% of split budget` : `${(row.value / total * 100).toFixed(0)}% of total`}</span></span><strong className="shrink-0 tabular-nums">{formatINR(row.value)}</strong></button>)}</div>
      {active && <Button size="sm" variant="ghost" className="mt-3" onClick={() => select(undefined)}><X />Clear selection</Button>}
    </>}
  </section>
}
