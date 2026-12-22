import { useRef } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

// Infinite strip of location names; scroll direction flips and boosts it.
export default function Marquee({ names }) {
  const root = useRef(null);

  useGSAP(
    () => {
      const loop = gsap.to('.marquee-track', { xPercent: -50, ease: 'none', duration: 40, repeat: -1 });
      ScrollTrigger.create({
        trigger: root.current,
        start: 'top bottom',
        end: 'bottom top',
        onUpdate: (self) => {
          const v = Math.min(Math.abs(self.getVelocity()) / 300, 6);
          gsap.to(loop, { timeScale: 1 + v, duration: 0.3, overwrite: true });
          gsap.to(loop, { timeScale: 1, duration: 1.2, delay: 0.3 });
        },
      });
    },
    { scope: root },
  );

  const items = [...names, ...names];
  return (
    <div className="marquee" ref={root} aria-hidden>
      <div className="marquee-track">
        {items.map((n, i) => (
          <span key={i}>
            {n} <i>✦</i>
          </span>
        ))}
      </div>
    </div>
  );
}
