import { useLayoutEffect, useMemo, useRef } from 'react';
import gsap from 'gsap';
import { VEHICLES } from '../engine/vehicles.js';

export const pathD = (graph, ids) =>
  ids.map((id, i) => `${i ? 'L' : 'M'}${graph.pos[id].x} ${graph.pos[id].y}`).join(' ');

// Point at fraction t (0..1) along a node path, by drawn length.
function along(graph, ids, t) {
  if (!ids || ids.length === 0) return { x: 0, y: 0 };
  if (ids.length === 1) return graph.pos[ids[0]];
  const pts = ids.map((id) => graph.pos[id]);
  const seg = [];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const l = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    seg.push(l);
    total += l;
  }
  let d = Math.min(1, Math.max(0, t)) * total;
  for (let i = 0; i < seg.length; i++) {
    if (d <= seg[i]) {
      const k = seg[i] ? d / seg[i] : 0;
      return { x: pts[i].x + (pts[i + 1].x - pts[i].x) * k, y: pts[i].y + (pts[i + 1].y - pts[i].y) * k };
    }
    d -= seg[i];
  }
  return pts[pts.length - 1];
}

export function legProgress(ride, now) {
  return Math.min(1, Math.max(0, (now - ride.legStart) / ride.legMs));
}

export function vehiclePoint(graph, driver, ride, now) {
  if (!ride) return graph.pos[driver.location];
  if (ride.status === 'to_pickup') return along(graph, ride.approach, legProgress(ride, now));
  if (ride.status === 'in_trip') return along(graph, ride.route, legProgress(ride, now));
  return graph.pos[ride.pickup];
}

// A route that draws itself in when it appears or changes.
function RoutePath({ d, className }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const len = el.getTotalLength();
    const tw = gsap.fromTo(
      el,
      { strokeDasharray: len, strokeDashoffset: len },
      { strokeDashoffset: 0, duration: 1, ease: 'power2.inOut', clearProps: 'strokeDasharray,strokeDashoffset' },
    );
    return () => tw.kill();
  }, [d]);
  return <path ref={ref} d={d} className={className} />;
}

/**
 * Islamabad map.
 *  preview      node path drawn as a dashed quote route
 *  focusRide    ride whose approach + route are highlighted
 *  pickup/dropoff  node ids to flag
 *  requests     pending requests to pin (driver page)
 *  meDriverId   driver drawn with a "YOU" ring
 *  driverFilter (driver) => bool, which cars to draw
 *  labels       'all' | 'focus' — which driver names to show
 */
export default function CityMap({
  graph,
  snap,
  preview,
  focusRide,
  pickup,
  dropoff,
  requests = [],
  meDriverId,
  driverFilter = () => true,
  labels = 'focus',
  showActiveRoutes = false,
  onNodeClick,
  pickTarget,
}) {
  const edges = useMemo(() => graph.edges(), [graph]);
  const P = (i) => graph.pos[i];
  const { width, height } = graph.map;
  const carRefs = useRef(new Map());
  const latest = useRef(snap);
  latest.current = snap;

  const drivers = snap.drivers.filter((d) => d.id === meDriverId || driverFilter(d));
  const rideOf = useMemo(() => {
    const m = new Map();
    snap.active.forEach((r) => m.set(r.driverId, r));
    return m;
  }, [snap.active]);

  // Cars are moved every frame straight from engine time — smooth, no re-render.
  useLayoutEffect(() => {
    const update = () => {
      const now = Date.now();
      const s = latest.current;
      const rides = new Map(s.active.map((r) => [r.driverId, r]));
      for (const d of s.drivers) {
        const el = carRefs.current.get(d.id);
        if (!el) continue;
        const p = vehiclePoint(graph, d, rides.get(d.id), now);
        el.setAttribute('transform', `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`);
      }
    };
    update();
    gsap.ticker.add(update);
    return () => gsap.ticker.remove(update);
  }, [graph]);

  const reqAt = useMemo(() => {
    const m = new Map();
    requests.forEach((r) => m.set(r.pickup, (m.get(r.pickup) || 0) + 1));
    return m;
  }, [requests]);

  return (
    <svg className={`city-map${pickTarget ? ` picking-${pickTarget}` : ''}`} viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Islamabad road network">
      <defs>
        <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
          <path d="M40 0 L0 0 0 40" className="grid-line" />
        </pattern>
      </defs>
      <rect width={width} height={height} fill="url(#grid)" />
      <text x="30" y={height - 30} className="map-region">ISLAMABAD</text>
      <text x={width - 30} y={height - 20} className="map-region end">RAWALPINDI</text>

      <g className="roads">
        {edges.map((e) => {
          const a = P(e.u);
          const b = P(e.v);
          return (
            <g key={`${e.u}-${e.v}`}>
              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="road" />
              <text x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 - 5} className="road-km">
                {e.km}
              </text>
            </g>
          );
        })}
      </g>

      {showActiveRoutes &&
        snap.active.map((r) => (
          <path key={`bg-${r.rideId}`} d={pathD(graph, r.route)} className="route-bg" />
        ))}

      {focusRide && focusRide.status === 'to_pickup' && focusRide.approach.length > 1 && (
        <RoutePath key={`ap-${focusRide.rideId}`} d={pathD(graph, focusRide.approach)} className="route-approach" />
      )}
      {focusRide && <RoutePath key={`rt-${focusRide.rideId}`} d={pathD(graph, focusRide.route)} className="route-active" />}
      {!focusRide && preview && preview.length > 1 && (
        <RoutePath key={preview.join('-')} d={pathD(graph, preview)} className="route-preview" />
      )}

      <g className="nodes">
        {graph.names.map((name, i) => {
          const p = P(i);
          const isP = pickup === i;
          const isD = dropoff === i;
          return (
            <g
              key={name}
              className={`node${isP ? ' is-pickup' : ''}${isD ? ' is-dropoff' : ''}${onNodeClick ? ' clickable' : ''}`}
              transform={`translate(${p.x} ${p.y})`}
              onClick={onNodeClick ? () => onNodeClick(i) : undefined}
            >
              <circle className="node-hit" r={onNodeClick ? 24 : 20} />
              {reqAt.has(i) && <circle className="node-pending" r="15" />}
              <circle className="node-dot" r={isP || isD ? 8 : 5.5} />
              <text className="node-label" y="21">
                {name}
              </text>
              {(isP || isD) && (
                <text className="node-flag" y="-16">
                  {isP ? 'PICKUP' : 'DROP-OFF'}
                </text>
              )}
            </g>
          );
        })}
      </g>

      <g className="drivers">
        {drivers.map((d) => {
          const ride = rideOf.get(d.id);
          const state = !d.online ? 'off' : ride ? 'busy' : 'free';
          const isMe = d.id === meDriverId;
          const showName = labels === 'all' || isMe || (focusRide && focusRide.driverId === d.id);
          return (
            <g
              key={d.id}
              ref={(el) => (el ? carRefs.current.set(d.id, el) : carRefs.current.delete(d.id))}
              className={`car is-${state}${isMe ? ' is-me' : ''}`}
            >
              {isMe && <circle className="car-me" r="17" />}
              <circle className="car-body" r={isMe ? 11 : 8} />
              <text className="car-icon" dy={isMe ? 4.5 : 3.5}>
                {VEHICLES[d.type].icon}
              </text>
              {showName && (
                <text className="car-name" y={isMe ? -20 : -14}>
                  {isMe ? `YOU · ${d.name}` : d.name}
                </text>
              )}
            </g>
          );
        })}
      </g>
    </svg>
  );
}
