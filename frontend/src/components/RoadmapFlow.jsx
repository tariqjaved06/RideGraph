import { useMemo, useRef } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { MotionPathPlugin } from 'gsap/MotionPathPlugin';

gsap.registerPlugin(MotionPathPlugin);

const STEPS = [
  {
    ds: 'Graph',
    title: 'Pick the area',
    text: 'The passenger chooses a pickup and drop-off on the city map. Dijkstra finds the shortest road route and its length.',
    code: 'graph.shortestPath(pickup, dropoff)',
    cost: 'O((V + E) log V)',
    link: ['#/passenger', 'Book a ride'],
  },
  {
    ds: 'Queue',
    title: 'Choose a vehicle, name a fare',
    text: 'Bike, rickshaw, economy or comfort AC — each has its own recommended fare. The passenger can offer a fare within the allowed range, and the request joins the back of the queue.',
    code: 'pending.enqueue(request)',
    cost: 'O(1)',
    link: ['#/passenger', 'Book a ride'],
  },
  {
    ds: 'MinHeap',
    title: 'Nearby drivers see it first',
    text: 'Each driver runs Dijkstra from where they are. Matching requests go into a min-heap keyed by distance, so the closest pickups are listed on top.',
    code: 'heap.push(dist[r.pickup], r)',
    cost: 'O(log n) per push / pop',
    link: ['#/drive', 'Driver app'],
  },
  {
    ds: 'Queue',
    title: 'The driver decides the fare',
    text: "A driver accepts at the passenger's price, or sends a counter-offer. The passenger compares offers and picks one; the request leaves the queue.",
    code: 'offerFare(driver, request, fare)',
    cost: 'removeIf · O(n)',
    link: ['#/drive', 'Driver app'],
  },
  {
    ds: 'HashMap',
    title: 'Ride is live',
    text: 'The ride is stored in the active-rides hash map. The driver drives to the pickup, marks arrival, then starts the trip along the Dijkstra route.',
    code: 'activeRides.put(ride.id, ride)',
    cost: 'O(1) average',
    link: ['#/dispatch', 'Watch dispatch'],
  },
  {
    ds: 'Stack',
    title: 'Completed at the destination',
    text: 'Only once the car reaches the drop-off can the driver complete the ride. The driver is free again where the trip ended, and the ride is pushed onto history.',
    code: 'history.push(ride)',
    cost: 'O(1)',
    link: ['#/dispatch', 'See history'],
  },
];

const W = 1000;
const GAP = 330;
const TOP = 150;

// A winding road with one milestone per step. Scrolling drives a car along it.
export default function RoadmapFlow() {
  const root = useRef(null);
  const H = TOP + (STEPS.length - 1) * GAP + 170;

  const { d, points } = useMemo(() => {
    const pts = STEPS.map((_, i) => ({ x: i % 2 === 0 ? 330 : 670, y: TOP + i * GAP }));
    let path = `M ${W / 2} 0`;
    let prev = { x: W / 2, y: 0 };
    for (const p of [...pts, { x: W / 2, y: H }]) {
      const my = prev.y + (p.y - prev.y) / 2;
      path += ` C ${prev.x} ${my}, ${p.x} ${my}, ${p.x} ${p.y}`;
      prev = p;
    }
    return { d: path, points: pts };
  }, [H]);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add('(min-width: 821px)', () => {
        const fill = root.current.querySelector('.rm-fill');
        const len = fill.getTotalLength();
        gsap.set(fill, { strokeDasharray: len, strokeDashoffset: len });
        const st = { trigger: '.rm-canvas', start: 'top 55%', end: 'bottom 70%', scrub: 0.8 };
        gsap.to(fill, { strokeDashoffset: 0, ease: 'none', scrollTrigger: st });
        gsap.to('.rm-car', {
          ease: 'none',
          motionPath: { path: '#rm-road', align: '#rm-road', alignOrigin: [0.5, 0.5], autoRotate: true },
          scrollTrigger: st,
        });
      });
      gsap.utils.toArray('.rm-step').forEach((el) => {
        gsap.from(el.querySelector('.rm-card'), {
          y: 50,
          opacity: 0,
          duration: 0.9,
          ease: 'power3.out',
          scrollTrigger: { trigger: el, start: 'top 80%' },
        });
        gsap.to(el, { scrollTrigger: { trigger: el, start: 'top 62%', toggleClass: 'is-on' } });
      });
      gsap.from('.rm-head > *', {
        y: 40,
        opacity: 0,
        stagger: 0.1,
        duration: 1,
        ease: 'power3.out',
        scrollTrigger: { trigger: root.current, start: 'top 75%' },
      });
    },
    { scope: root },
  );

  return (
    <section className="roadmap" ref={root}>
      <div className="rm-head">
        <p className="eyebrow">01 — The road map</p>
        <h2>From booking to drop-off, one road.</h2>
        <p className="lede">Scroll to drive through the six stops of a ride and the data structure behind each one.</p>
      </div>

      <div className="rm-canvas" style={{ aspectRatio: `${W} / ${H}` }}>
        <svg className="rm-svg" viewBox={`0 0 ${W} ${H}`} aria-hidden>
          <path d={d} className="rm-road-edge" />
          <path id="rm-road" d={d} className="rm-road" />
          <path d={d} className="rm-lane" />
          <path d={d} className="rm-fill" />
          {points.map((p, i) => (
            <g key={i} transform={`translate(${p.x} ${p.y})`} className={`rm-pin ds-${STEPS[i].ds}`}>
              <circle r="30" className="rm-pin-ring" />
              <circle r="21" className="rm-pin-dot" />
              <text dy="6">{i + 1}</text>
            </g>
          ))}
          <g className="rm-car">
            <rect x="-26" y="-14" width="52" height="28" rx="9" className="rm-car-body" />
            <rect x="2" y="-10" width="12" height="20" rx="3" className="rm-car-glass" />
            <rect x="-20" y="-10" width="9" height="20" rx="3" className="rm-car-glass" />
            <circle cx="24" cy="-8" r="2.6" className="rm-car-light" />
            <circle cx="24" cy="8" r="2.6" className="rm-car-light" />
          </g>
        </svg>

        {STEPS.map((s, i) => {
          const p = points[i];
          const left = p.x > W / 2; // pin on the right -> card on the left
          return (
            <div
              key={i}
              className={`rm-step ds-${s.ds} ${left ? 'side-left' : 'side-right'}`}
              style={{ top: `${(p.y / H) * 100}%` }}
            >
              <article className="rm-card">
                <div className="rm-card-top">
                  <span className="rm-num">Stop {String(i + 1).padStart(2, '0')}</span>
                  <span className="chip">{s.ds}</span>
                </div>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
                <code>{s.code}</code>
                <div className="rm-card-foot">
                  <span className="mono muted">{s.cost}</span>
                  <a href={s.link[0]} className="link">
                    {s.link[1]} →
                  </a>
                </div>
              </article>
            </div>
          );
        })}
      </div>
    </section>
  );
}
