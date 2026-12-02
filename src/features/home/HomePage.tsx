import { HomeBackdrop } from "@/components/HomeBackdrop"
import { useNavigate } from "react-router-dom"
import { ArrowRight, Check, LockKeyhole, Sparkles, UsersRound, WifiOff } from "lucide-react"
import { Button } from "@/components/ui/button"

export function HomePage() {
  const navigate = useNavigate()
  return <div className="relative isolate min-h-screen bg-background text-foreground">
    <HomeBackdrop />
    <header className="mx-auto flex max-w-7xl items-center justify-between px-5 py-6 sm:px-8">
      <span className="text-2xl font-black tracking-tight">split<span className="text-primary">XL.</span></span>
      <Button variant="outline" onClick={() => navigate("/login")}>Open SplitXL <ArrowRight /></Button>
    </header>
    <main className="mx-auto max-w-7xl px-5 pb-16 pt-10 sm:px-8 sm:pt-20">
      <div className="grid items-center gap-12 lg:grid-cols-[1.05fr_.95fr] lg:gap-20">
        <section className="max-w-2xl">
          <div className="inline-flex items-center gap-2 rounded-full bg-primary/10 px-4 py-2 text-xs font-bold tracking-wide text-primary"><Sparkles className="size-4" /> MADE FOR SHARED MOMENTS</div>
          <h1 className="mt-7 text-4xl font-black leading-[1.08] tracking-tight sm:text-6xl">Good times. <span className="text-primary">Easy splits.</span></h1>
          <p className="mt-6 max-w-xl text-lg leading-8 text-muted-foreground">From weekend trips to dinner with friends, keep shared expenses clear and settle up without the awkward maths.</p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row"><Button size="lg" onClick={() => navigate("/login")}>Get started <ArrowRight /></Button><p className="flex items-center gap-2 px-1 text-sm text-muted-foreground"><Check className="size-4 text-primary" /> No signup required</p></div>
        </section>
        <section aria-label="Example split" className="relative overflow-hidden rounded-[2rem] border border-primary/15 bg-primary/8 p-5 sm:p-8">
          <div className="absolute -right-12 -top-12 size-48 rounded-full bg-primary/10 blur-2xl" />
          <div className="relative rounded-2xl border border-border bg-card p-5 shadow-xl shadow-primary/5 sm:p-7">
            <div className="flex items-center justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-widest text-primary">A LITTLE GETAWAY</p><h2 className="mt-2 text-xl font-bold">Weekend by the sea</h2></div><span className="grid size-12 place-items-center rounded-2xl bg-primary/10 text-2xl">✦</span></div>
            <div className="mt-7 space-y-3"><div className="flex items-center justify-between rounded-xl bg-muted/70 p-4"><div><p className="font-semibold">Dinner together</p><p className="mt-1 text-xs text-muted-foreground">Shared by 3 people</p></div><strong>₹1,800</strong></div><div className="flex items-center justify-between rounded-xl bg-muted/70 p-4"><div><p className="font-semibold">Cab ride</p><p className="mt-1 text-xs text-muted-foreground">Shared by 3 people</p></div><strong>₹600</strong></div></div>
            <div className="mt-6 flex items-center justify-between border-t pt-5"><div><p className="text-sm text-muted-foreground">Your share</p><p className="mt-1 text-2xl font-bold">₹800</p></div><span className="rounded-full bg-primary/10 px-3 py-2 text-xs font-bold text-primary">All clear</span></div>
          </div>
        </section>
      </div>
      <section className="mt-16 grid gap-4 sm:grid-cols-3 sm:gap-5 lg:mt-24">{[
        { icon: UsersRound, title: "Share the cost", text: "Create a split, add your people, and choose how to divide each expense." },
        { icon: Sparkles, title: "Know where you stand", text: "See your share, what you owe, and what comes back to you at a glance." },
        { icon: WifiOff, title: "Ready when you are", text: "Your data stays on your device, and your splits work offline after setup." },
      ].map(({icon: Icon,title,text}) => <div key={title} className="rounded-2xl border bg-card p-6"><span className="grid size-11 place-items-center rounded-xl bg-primary/10 text-primary"><Icon className="size-5" /></span><h2 className="mt-5 text-base font-bold">{title}</h2><p className="mt-2 text-sm leading-6 text-muted-foreground">{text}</p></div>)}</section>
      <footer className="mt-12 flex flex-wrap items-center justify-between gap-3 border-t pt-6 text-sm text-muted-foreground"><span className="flex items-center gap-2"><LockKeyhole className="size-4" /> Private by design. Stored on your device.</span><a className="font-semibold text-foreground hover:text-primary" href="https://github.com/akshayxemo/SplitXL" target="_blank" rel="noreferrer">Open source ↗</a></footer>
    </main>
  </div>
}
