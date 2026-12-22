import { useMemo, useRef } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';

const LINES = [['Every', 'ride', 'is'], ['a', 'shortest', 'path.']];

export default function Hero({ graph, stats }) {
  const root = useRef(null);
  const edges = useMemo(() => graph.edges(), [graph]);
  const P = (i) => graph.pos[i];
  const { tour, width, height } = graph.map;

  useGSAP(
    () => {
      const tl = gsap.timeline({ defaults: { ease: 'power4.out' } });
      tl.from('.hero-eyebrow', { y: 20, opacity: 0, duration: 0.8 }, 0.2)
        .from('.hero-title .w-inner', { yPercent: 25, opacity: 0, duration: 0.8, stagger: 0.07 }, 0.25)
        .from('.hero-sub, .hero-ctas', { y: 24, opacity: 0, duration: 1, stagger: 0.12 }, 0.8)
        .from('.hero-stat', { y: 30, opacity: 0, duration: 0.9, stagger: 0.08 }, 0.95);

      root.current.querySelectorAll('.hero-road').forEach((el, i) => {
        const len = el.getTotalLength();
        gsap.fromTo(
          el,
          { strokeDasharray: len, strokeDashoffset: len },
          { strokeDashoffset: 0, duration: 1.2, delay: 0.3 + i * 0.02, ease: 'power2.inOut' },
        );
      });
      gsap.from('.hero-node', { scale: 0, transformOrigin: '50% 50%', duration: 0.5, stagger: 0.02, delay: 0.7, ease: 'back.out(3)' });

      if (tour.length > 1) {
        const car = gsap.timeline({ repeat: -1, delay: 1.8 });
        gsap.set('.hero-car', { x: P(tour[0]).x, y: P(tour[0]).y });
        for (const id of tour.slice(1)) {
          const p = P(id);
          car.to('.hero-car', { x: p.x, y: p.y, duration: 0.55, ease: 'sine.inOut' });
        }
      }

      gsap.to('.hero-map', {
        yPercent: 16,
        scale: 1.08,
        opacity: 0.25,
        ease: 'none',
        scrollTrigger: { trigger: root.current, start: 'top top', end: 'bottom top', scrub: true },
      });
      gsap.to('.hero-copy', {
        yPercent: -20,
        opacity: 0,
        ease: 'none',
        scrollTrigger: { trigger: root.current, start: '30% top', end: 'bottom top', scrub: true },
      });
    },
    { scope: root },
  );

  return (
    <section className="hero" ref={root}>
      <svg className="hero-map" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="xMidYMid slice" aria-hidden>
        {edges.map((e, i) => (
          <path key={i} className="hero-road" d={`M${P(e.u).x} ${P(e.u).y} L${P(e.v).x} ${P(e.v).y}`} />
        ))}
        {graph.names.map((n, i) => (
          <g key={n} transform={`translate(${P(i).x} ${P(i).y})`}>
            <circle className="hero-node" r="5" />
          </g>
        ))}
        {tour.length > 1 && (
          <g className="hero-car">
            <circle r="16" className="hero-car-halo" />
            <circle r="6" className="hero-car-dot" />
          </g>
        )}
      </svg>

      <div className="hero-copy">
        <p className="hero-eyebrow">
          <span className="tag">DSA project</span> Intelligent Ride Management System · Islamabad
        </p>
        <h1 className="hero-title">
          {LINES.map((line, li) => (
            <span className="line" key={li}>
              {line.map((w, wi) => (
                <span key={w}>
                  <span className={`w-inner${w === 'shortest' ? ' accent' : ''}`}>{w}</span>
                  {wi < line.length - 1 ? ' ' : ''}
                </span>
              ))}{' '}
            </span>
          ))}
        </h1>
        <p className="hero-sub">
          Book a bike, rickshaw or car anywhere in Islamabad and Rawalpindi, name your fare, and let nearby drivers
          answer. Dijkstra measures every road; a min-heap puts the closest drivers first.
        </p>
        <div className="hero-ctas">
          <a className="btn btn-primary" href="#/passenger">
            Book a ride <span aria-hidden>→</span>
          </a>
          <a className="btn btn-ghost" href="#/drive">
            Open the driver app
          </a>
        </div>
      </div>

      <div className="hero-stats">
        {stats.map(([n, l]) => (
          <div className="hero-stat" key={l}>
            <strong>{n}</strong>
            <span>{l}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
