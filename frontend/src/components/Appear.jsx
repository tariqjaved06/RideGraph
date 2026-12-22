import { useRef } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';

// Wraps an element so it animates in once when it mounts.
export default function Appear({ as: Tag = 'div', from = { y: 18, opacity: 0 }, children, ...rest }) {
  const ref = useRef(null);
  useGSAP(() => {
    gsap.from(ref.current, { ...from, duration: 0.55, ease: 'power3.out' });
  });
  return (
    <Tag ref={ref} {...rest}>
      {children}
    </Tag>
  );
}
