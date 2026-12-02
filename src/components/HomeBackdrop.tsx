/** Decorative CSS-only atmosphere shared by the landing page and signed-in home. */
export function HomeBackdrop({ subtle = false }: { subtle?: boolean }) {
  return <div aria-hidden="true" className={`home-backdrop${subtle ? " home-backdrop--subtle" : ""}`}>
    <div className="home-backdrop__glow home-backdrop__glow--violet" />
    <div className="home-backdrop__glow home-backdrop__glow--mint" />
    <div className="home-backdrop__glow home-backdrop__glow--peach" />
    <div className="home-backdrop__dots" />
  </div>
}
