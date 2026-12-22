import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { useSystem } from '../store.jsx';

const LINKS = [
  ['/', 'Home'],
  ['/passenger', 'Passenger App'],
  ['/drive', 'Driver app'],
  ['/join', 'Join'],
  ['/admin', 'Admin & Dispatch'],
];

export default function Nav({ route }) {
  const selectedRoute = route === '/dispatch' ? '/admin' : route;
  const ref = useRef(null);
  const { snap } = useSystem();
  const online = snap.drivers.filter((d) => d.online && d.available).length;

  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  // Intro only: fade in once, then clear every transform so the bar can
  // never end up shifted. The bar itself is always visible (position: fixed).
  useGSAP(() => {
    gsap.fromTo(ref.current, { opacity: 0 }, { opacity: 1, duration: 0.8, ease: 'power2.out', delay: 0.1, clearProps: 'all' });
  });

  // Solid background once the page is scrolled, so it stays readable.
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Close mobile drawer when route changes or Escape is pressed.
  useEffect(() => {
    setMenuOpen(false);
  }, [route]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    const onClick = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onClick);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onClick);
    };
  }, [menuOpen]);

  const activeLabel = LINKS.find(([href]) => href === selectedRoute)?.[1] ?? 'Menu';

  return (
    <div className="nav-shell" ref={ref}>
      <header className={`nav${scrolled || menuOpen ? ' is-scrolled' : ''}`}>
        <a className="brand" href="#/">
          <span className="brand-mark" aria-hidden>
            <svg viewBox="0 0 24 24">
              <circle cx="5" cy="6" r="2.6" />
              <circle cx="19" cy="9" r="2.6" />
              <circle cx="10" cy="19" r="2.6" />
              <path d="M5 6 L19 9 L10 19 Z" />
            </svg>
          </span>
          <span>
            RideGraph<span className="brand-city">/ISB</span>
          </span>
        </a>
        <nav className="nav-links" aria-label="Primary">
          {LINKS.map(([href, label]) => (
            <a key={href} href={`#${href}`} className={selectedRoute === href ? 'is-active' : ''}>
              {label}
            </a>
          ))}
        </nav>
        <div className="nav-status">
          <span className="pulse-dot" />
          {online} free · {snap.pending.length} waiting
        </div>
        <button
          type="button"
          className={`nav-toggle${menuOpen ? ' is-open' : ''}`}
          aria-expanded={menuOpen}
          aria-controls="mobile-nav-drawer"
          aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          onClick={() => setMenuOpen((v) => !v)}
        >
          <span className="pulse-dot" aria-hidden />
          <span className="nav-toggle-label">{activeLabel}</span>
          <span className="nav-toggle-icon" aria-hidden>
            {menuOpen ? '✕' : '☰'}
          </span>
        </button>
      </header>

      {menuOpen && (
        <nav id="mobile-nav-drawer" className="nav-drawer" aria-label="Mobile navigation">
          <div className="nav-drawer-grid">
            {LINKS.map(([href, label]) => (
              <a
                key={href}
                href={`#${href}`}
                className={selectedRoute === href ? 'is-active' : ''}
                onClick={() => setMenuOpen(false)}
              >
                {label}
              </a>
            ))}
          </div>
          <div className="nav-drawer-status mono">
            <span className="pulse-dot" />
            <span>{online} drivers free · {snap.pending.length} requests waiting</span>
          </div>
        </nav>
      )}
    </div>
  );
}
