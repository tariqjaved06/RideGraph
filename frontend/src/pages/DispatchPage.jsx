import { useState } from 'react';
import { useNow, useSystem } from '../store.jsx';
import { VEHICLES } from '../engine/vehicles.js';
import { fmtKm, fmtPkr } from '../engine/format.js';
import CityMap, { legProgress } from '../components/CityMap.jsx';
import Appear from '../components/Appear.jsx';
import Structures from '../components/Structures.jsx';
import { PageHead, VehicleTag } from '../components/ui.jsx';

const STATUS = { to_pickup: 'to pickup', at_pickup: 'at pickup', in_trip: 'on trip' };

function OpLog({ snap }) {
  return (
    <div className="panel oplog">
      <div className="panel-head">
        <h3>Operation trace</h3>
        <span className="muted mono">live</span>
      </div>
      <ol className="ops" data-lenis-prevent>
        {snap.ops.map((o) => (
          <li key={o.id} className={`op ds-${o.ds}`}>
            <span className="op-ds">{o.ds}</span>
            <span className="op-op">.{o.op}()</span>
            <span className="op-text">{o.text}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export default function DispatchPage() {
  const { graph, snap, actions } = useSystem();
  const now = useNow(500);
  const [focus, setFocus] = useState(null);
  const pname = (id) => snap.passengers.find((p) => p.id === id)?.name ?? '?';
  const dname = (id) => snap.drivers.find((d) => d.id === id)?.name ?? '?';
  const online = snap.drivers.filter((d) => d.online);
  const focusRide = snap.active.find((r) => r.rideId === focus) || null;

  return (
    <div className="app-page">
      <PageHead
        eyebrow="Dispatch"
        title="The whole city, live."
        lede="Nothing is generated automatically: the city starts with 3 open requests, and new ones appear only when you book or press the button. Auto-dispatch serves the queue in FIFO order, giving each request to the nearest free driver of the right vehicle type."
      >
        <div className="btn-row">
          <button className="btn btn-primary" onClick={actions.autoDispatch} disabled={!snap.pending.length}>
            Auto-dispatch queue ({snap.pending.length})
          </button>
          <button className="btn btn-ghost" onClick={() => actions.spawnRequest(null)}>
            + Random request
          </button>
          <button className="btn btn-text" onClick={actions.reset}>
            ↺ Reset city
          </button>
        </div>
      </PageHead>

      <div className="kpis">
        {[
          ['Drivers online', `${online.length}/${snap.drivers.length}`],
          ['Free right now', online.filter((d) => d.available).length],
          ['Waiting in queue', snap.pending.length],
          ['Rides in progress', snap.active.length],
          ['Completed', snap.history.length],
          ['Revenue', fmtPkr(snap.revenue)],
        ].map(([l, v]) => (
          <div className="kpi" key={l}>
            <span>{l}</span>
            <strong>{v}</strong>
          </div>
        ))}
      </div>

      <div className="dispatch-grid">
        <div className="map-wrap">
          <div className="map-legend mono">
            <span><i className="lg free" /> free</span>
            <span><i className="lg busy" /> on ride</span>
            <span><i className="lg route" /> ride route</span>
            <span><i className="lg pend" /> waiting pickup</span>
          </div>
          <CityMap graph={graph} snap={snap} requests={snap.pending} focusRide={focusRide} pickup={focusRide?.pickup} dropoff={focusRide?.dropoff} showActiveRoutes />
        </div>
        <OpLog snap={snap} />
      </div>

      <div className="cr-bottom">
        <div className="panel ds-Queue">
          <div className="panel-head">
            <h3>Pending queue</h3>
            <span className="chip">Queue · FIFO</span>
          </div>
          {snap.pending.length === 0 ? (
            <p className="empty">No one is waiting.</p>
          ) : (
            <ol className="queue" data-lenis-prevent>
              {snap.pending.map((r, i) => (
                <Appear as="li" key={r.requestId} from={{ x: 30, opacity: 0 }} className="queue-item">
                  <span className="q-pos">{i === 0 ? 'FRONT' : i === snap.pending.length - 1 ? 'BACK' : `#${i + 1}`}</span>
                  <strong>
                    #{r.requestId} {pname(r.passengerId)}
                  </strong>
                  <span className="mono muted">
                    {graph.name(r.pickup)} → {graph.name(r.dropoff)}
                  </span>
                  <span className="q-meta">
                    <VehicleTag type={r.type} /> <span className="mono">{fmtPkr(r.offeredFare)}</span>
                    {r.offers.length > 0 && <span className="mono orange"> · {r.offers.length} offer(s)</span>}
                  </span>
                </Appear>
              ))}
            </ol>
          )}
        </div>

        <div className="panel ds-HashMap">
          <div className="panel-head">
            <h3>Active rides</h3>
            <span className="chip">HashMap · O(1)</span>
          </div>
          {snap.active.length === 0 ? (
            <p className="empty">No rides in progress.</p>
          ) : (
            <div className="rides" data-lenis-prevent>
              {snap.active.map((r) => (
                <Appear
                  key={r.rideId}
                  className={`ride-card${focus === r.rideId ? ' is-hl' : ''}`}
                  onMouseEnter={() => setFocus(r.rideId)}
                  onMouseLeave={() => setFocus(null)}
                >
                  <div className="ride-top">
                    <strong>Ride #{r.rideId}</strong>
                    <span className="fare">{fmtPkr(r.fare)}</span>
                  </div>
                  <div className="ride-who">
                    {pname(r.passengerId)} <span className="muted">with</span> {dname(r.driverId)} <VehicleTag type={r.type} />
                  </div>
                  <div className="ride-route mono">
                    {graph.name(r.pickup)} → {graph.name(r.dropoff)} · {fmtKm(r.tripDistKm)}
                  </div>
                  <div className="ride-status">
                    <span className={`status st-${r.status}`}>{STATUS[r.status]}</span>
                    {r.status !== 'at_pickup' && (
                      <span className="mini-bar">
                        <span style={{ width: `${legProgress(r, now) * 100}%` }} />
                      </span>
                    )}
                  </div>
                </Appear>
              ))}
            </div>
          )}
        </div>

        <div className="panel ds-Stack">
          <div className="panel-head">
            <h3>Ride history</h3>
            <span className="chip">Stack · LIFO</span>
          </div>
          {snap.history.length === 0 ? (
            <p className="empty">Completed rides are pushed here, latest on top.</p>
          ) : (
            <ul className="stack" data-lenis-prevent>
              {snap.history.slice(0, 30).map((r, i) => (
                <Appear as="li" key={r.rideId} from={{ y: -24, opacity: 0 }} className="stack-item">
                  {i === 0 && <span className="q-pos">TOP</span>}
                  <strong>#{r.rideId}</strong>
                  <span>
                    {pname(r.passengerId)} · {dname(r.driverId)} {VEHICLES[r.type].icon}
                  </span>
                  <span className="mono muted">
                    {graph.name(r.pickup)} → {graph.name(r.dropoff)}
                  </span>
                  <span className="mono lime">{fmtPkr(r.fare)}</span>
                </Appear>
              ))}
            </ul>
          )}
          {snap.history.length > 0 && (
            <div className="stack-total mono">
              {snap.history.length} rides · {fmtKm(snap.km)} · {fmtPkr(snap.revenue)}
            </div>
          )}
        </div>
      </div>

      <Structures graph={graph} snap={snap} />
    </div>
  );
}
