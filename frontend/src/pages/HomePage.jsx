import { useRef } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { useSystem } from '../store.jsx';
import { VEHICLES } from '../engine/vehicles.js';
import { fmtPkr } from '../engine/format.js';
import Hero from '../components/Hero.jsx';
import Marquee from '../components/Marquee.jsx';
import RoadmapFlow from '../components/RoadmapFlow.jsx';

const DOORS = [
  ['#/passenger', '01', 'Passenger App', 'Pick your area and vehicle, set the fare you want to pay, then choose from drivers’ offers.', 'For passengers'],
  ['#/drive', '02', 'Driver app', 'See requests nearest to you, accept at the passenger’s price or offer your own fare, then drive it to the end.', 'For drivers'],
  ['#/join', '03', 'Join as driver', 'Register a new driver with a vehicle type, model, number plate and a starting point on the map.', 'Onboarding'],
  ['#/dispatch', '04', 'Dispatch', 'The whole city at once: the request queue, live rides, history stack and every data structure inside.', 'Control room'],
];

export default function HomePage() {
  const { graph, snap } = useSystem();
  const root = useRef(null);
  const online = snap.drivers.filter((d) => d.online).length;

  useGSAP(
    () => {
      gsap.from('.doors-head > *, .door', {
        y: 60,
        opacity: 0,
        stagger: 0.08,
        duration: 1,
        ease: 'power3.out',
        scrollTrigger: { trigger: '.doors', start: 'top 75%' },
      });
      gsap.from('.vehicle-tile', {
        y: 40,
        opacity: 0,
        stagger: 0.08,
        duration: 0.9,
        ease: 'power3.out',
        scrollTrigger: { trigger: '.vehicles-strip', start: 'top 80%' },
      });
    },
    { scope: root },
  );

  return (
    <div ref={root}>
      <Hero
        graph={graph}
        stats={[
          [graph.size(), 'locations (graph nodes)'],
          [graph.edges().length, 'roads (weighted edges)'],
          [`${online}`, 'drivers online now'],
          [snap.history.length, `rides completed · ${fmtPkr(snap.revenue)}`],
        ]}
      />
      <Marquee names={graph.names} />
      <RoadmapFlow />

      <section className="vehicles-strip">
        {VEHICLES.map((v, i) => (
          <div className={`vehicle-tile v-${v.key}`} key={v.key}>
            <span className="vehicle-emoji" aria-hidden>
              {v.icon}
            </span>
            <strong>{v.name}</strong>
            <span className="mono muted">
              PKR {v.base} + {v.perKm}/km · {v.seats} seat{v.seats > 1 ? 's' : ''}
            </span>
            <span className="muted small">{snap.drivers.filter((d) => d.type === i && d.online).length} drivers online</span>
          </div>
        ))}
      </section>

      <section className="doors">
        <div className="doors-head">
          <p className="eyebrow">02 — Pick a side</p>
          <h2>Four pages, one engine.</h2>
        </div>
        <div className="doors-grid">
          {DOORS.map(([href, n, title, text, tag]) => (
            <a href={href} className="door" key={href}>
              <span className="door-n mono">{n}</span>
              <span className="chip">{tag}</span>
              <h3>{title}</h3>
              <p>{text}</p>
              <span className="door-go" aria-hidden>
                →
              </span>
            </a>
          ))}
        </div>
      </section>
    </div>
  );
}
