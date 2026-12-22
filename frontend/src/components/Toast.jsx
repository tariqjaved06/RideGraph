import { useEffect, useRef } from 'react';
import gsap from 'gsap';

export default function Toast({ toast }) {
  const ref = useRef(null);

  useEffect(() => {
    if (!toast) return;
    const tl = gsap
      .timeline()
      .fromTo(ref.current, { y: 30, opacity: 0 }, { y: 0, opacity: 1, duration: 0.4, ease: 'power3.out' })
      .to(ref.current, { y: 20, opacity: 0, duration: 0.4, ease: 'power2.in' }, '+=3.2');
    return () => tl.kill();
  }, [toast]);

  return (
    <div className={`toast tone-${toast?.tone ?? 'info'}`} ref={ref} role="status" aria-live="polite">
      {toast?.text}
    </div>
  );
}
