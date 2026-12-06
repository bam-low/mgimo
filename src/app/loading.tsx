/**
 * Переход между разделами: каркас приложения со скелетом содержимого вместо
 * полноэкранной заставки. Шапка и меню остаются на своих местах.
 */
export default function Loading() {
  return (
    <main className="campus-shell loading-shell" aria-busy="true">
      <header className="campus-masthead">
        {/* eslint-disable-next-line @next/next/no-img-element -- static brand SVG */}
        <img className="brand-logo" src="/brand/campus-logo.svg" alt="" width={115} height={38} />
      </header>
      <nav className="campus-nav" aria-hidden="true">
        {Array.from({ length: 5 }, (_, i) => (
          <span key={i} className="skeleton skeleton-nav" />
        ))}
      </nav>
      <div className="workspace-scroll" id="workspace">
        <p className="sr-only" role="status">
          Загружаем раздел…
        </p>
        <div className="skeleton-page" aria-hidden="true">
          <span className="skeleton skeleton-eyebrow" />
          <span className="skeleton skeleton-title" />
          <span className="skeleton skeleton-card" />
          <span className="skeleton skeleton-card" />
          <span className="skeleton skeleton-card short" />
        </div>
      </div>
    </main>
  );
}
