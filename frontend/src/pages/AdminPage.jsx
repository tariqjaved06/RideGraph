import { useMemo, useState } from 'react';
import { navigate, useNow, useSystem } from '../store.jsx';
import { VEHICLES } from '../engine/vehicles.js';
import { fmtKm, fmtPkr } from '../engine/format.js';
import CityMap, { legProgress } from '../components/CityMap.jsx';
import Appear from '../components/Appear.jsx';
import { Avatar, PageHead, ProgressBar, VehicleTag } from '../components/ui.jsx';

const RIDE_STATUS = { to_pickup: 'driver on the way', at_pickup: 'at pickup', in_trip: 'on trip' };

const cnicText = (person) => person.demoCnic || person.cnicMasked || 'Not on file';
const ratingText = (person) => person.rating == null ? 'Unrated' : `${person.rating.toFixed(1)}/5`;

// ------------------------------------------------------------------ helpers
function useDirectory(snap) {
  return useMemo(() => {
    const rideByDriver = new Map(snap.active.map((r) => [r.driverId, r]));
    const rideByPassenger = new Map(snap.active.map((r) => [r.passengerId, r]));
    const reqByPassenger = new Map(snap.pending.map((r) => [r.passengerId, r]));
    const kmByDriver = new Map();
    snap.history.forEach((r) => kmByDriver.set(r.driverId, (kmByDriver.get(r.driverId) || 0) + r.tripDistKm));

    const drivers = snap.drivers.map((d) => ({
      ...d,
      ride: rideByDriver.get(d.id) || null,
      status: !d.online ? 'offline' : rideByDriver.has(d.id) ? 'on ride' : 'available',
      km: kmByDriver.get(d.id) || 0,
    }));
    const passengers = snap.passengers.map((p) => ({
      ...p,
      ride: rideByPassenger.get(p.id) || null,
      request: reqByPassenger.get(p.id) || null,
      status: rideByPassenger.has(p.id) ? 'riding' : reqByPassenger.has(p.id) ? 'waiting' : 'idle',
    }));
    return { drivers, passengers };
  }, [snap]);
}

function downloadCsv(name, rows) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = rows.map((r) => r.map(esc).join(',')).join('\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  a.click();
  URL.revokeObjectURL(url);
}

const statusClass = { available: 'free', 'on ride': 'busy', offline: 'off', riding: 'busy', waiting: 'wait', idle: 'off' };

function ConfirmRemove({ label, onConfirm }) {
  const [ask, setAsk] = useState(false);
  if (!ask)
    return (
      <button className="btn btn-text danger" onClick={() => setAsk(true)}>
        Remove {label}
      </button>
    );
  return (
    <div className="confirm">
      <span className="small">Remove {label}? This cannot be undone.</span>
      <button className="btn btn-small danger-fill" onClick={onConfirm}>
        Yes, remove
      </button>
      <button className="btn btn-text" onClick={() => setAsk(false)}>
        Keep
      </button>
    </div>
  );
}

function RideHistory({ graph, rides, who }) {
  if (!rides.length) return <p className="empty">No completed rides yet.</p>;
  return (
    <ul className="trip-list" data-lenis-prevent>
      {rides.map((t) => (
        <li key={t.rideId}>
          <span className="mono muted">#{t.rideId}</span>
          <span>
            {graph.name(t.pickup)} → {graph.name(t.dropoff)}
            <span className="muted small"> · {who(t)}</span>
          </span>
          <span className="mono lime right">{fmtPkr(t.fare)}</span>
        </li>
      ))}
    </ul>
  );
}

function CurrentRide({ graph, ride, title }) {
  const now = useNow(300);
  return (
    <div className="current-ride">
      <div className="panel-head">
        <strong>{title}</strong>
        <span className={`status st-${ride.status}`}>{RIDE_STATUS[ride.status]}</span>
      </div>
      <div className="mono small">
        Ride #{ride.rideId} · {graph.name(ride.pickup)} → {graph.name(ride.dropoff)} · {fmtPkr(ride.fare)}
      </div>
      {ride.status !== 'at_pickup' && <ProgressBar value={legProgress(ride, now)} />}
    </div>
  );
}

// ------------------------------------------------------------------ detail panels
function DriverDetail({ graph, snap, d, actions }) {
  const trips = snap.history.filter((r) => r.driverId === d.id);
  return (
    <Appear className="panel detail" key={`d-${d.id}`}>
      <div className="detail-top">
        <Avatar name={d.name} tone={d.status === 'available' ? 'lime' : undefined} />
        <div>
          <h3>{d.name}</h3>
          <div className="mono small muted">
            Driver #{d.id} · {d.phone || 'no phone'}
          </div>
        </div>
        <em className={`status ${statusClass[d.status]} right`}>{d.status}</em>
      </div>

      <dl className="facts">
        <div>
          <dt>Vehicle</dt>
          <dd>
            <VehicleTag type={d.type} />
          </dd>
        </div>
        <div>
          <dt>Model</dt>
          <dd>{d.model}</dd>
        </div>
        <div>
          <dt>Plate</dt>
          <dd>
            <span className="plate">{d.plate}</span>
          </dd>
        </div>
        <div>
          <dt>Location</dt>
          <dd className="mono">{graph.name(d.location)}</dd>
        </div>
        <div>
          <dt>Rates</dt>
          <dd className="mono">
            PKR {VEHICLES[d.type].base} + {VEHICLES[d.type].perKm}/km
          </dd>
        </div>
        <div>
          <dt>Source</dt>
          <dd>{d.joined ? 'Joined via portal' : 'Seed data'}</dd>
        </div>
      </dl>

      <div className="mini-stats inner">
        <div>
          <span>Trips</span>
          <strong>{d.trips}</strong>
        </div>
        <div>
          <span>Earned</span>
          <strong className="lime">{fmtPkr(d.earnings)}</strong>
        </div>
        <div>
          <span>Driven</span>
          <strong>{fmtKm(d.km)}</strong>
        </div>
        <div>
          <span>Avg fare</span>
          <strong>{d.trips ? fmtPkr(d.earnings / d.trips) : '—'}</strong>
        </div>
        <div><span>Rank</span><strong>{d.rank} · {d.points} points</strong></div>
      </div>
      <p className="small muted">CNIC {cnicText(d)} · Rating {ratingText(d)}</p>

      {d.ride && <CurrentRide graph={graph} ride={d.ride} title={`With ${d.ride.passengerName ?? 'passenger'}`} />}

      <div className="detail-map">
        <CityMap graph={graph} snap={snap} meDriverId={d.id} driverFilter={() => false} focusRide={d.ride} pickup={d.ride?.pickup} dropoff={d.ride?.dropoff} />
      </div>

      <div className="panel-head">
        <strong>Trip history</strong>
        <span className="chip">{trips.length}</span>
      </div>
      <RideHistory graph={graph} rides={trips} who={(t) => t.passengerName ?? `passenger #${t.passengerId}`} />

      <div className="detail-actions">
        <button className="btn btn-ghost btn-small" onClick={() => actions.setOnline(d.id, !d.online)}>
          Set {d.online ? 'offline' : 'online'}
        </button>
        <button
          className="btn btn-ghost btn-small"
          onClick={() => {
            actions.setMe({ driverId: d.id });
            navigate('/drive');
          }}
        >
          Open driver app
        </button>
        <ConfirmRemove label="driver" onConfirm={() => actions.removeDriver(d.id)} />
      </div>
    </Appear>
  );
}

function PassengerDetail({ graph, snap, p, actions }) {
  const rides = snap.history.filter((r) => r.passengerId === p.id);
  return (
    <Appear className="panel detail" key={`p-${p.id}`}>
      <div className="detail-top">
        <Avatar name={p.name} />
        <div>
          <h3>{p.name}</h3>
          <div className="mono small muted">
            Passenger #{p.id} · {p.phone || 'no phone'}
          </div>
        </div>
        <em className={`status ${statusClass[p.status]} right`}>{p.status}</em>
      </div>

      <div className="mini-stats inner">
        <div>
          <span>Rides</span>
          <strong>{p.rides}</strong>
        </div>
        <div>
          <span>Spent</span>
          <strong className="lime">{fmtPkr(p.spent)}</strong>
        </div>
        <div>
          <span>Avg fare</span>
          <strong>{p.rides ? fmtPkr(p.spent / p.rides) : '—'}</strong>
        </div>
        <div>
          <span>Rating</span>
          <strong>{p.rating.toFixed(1)}/5</strong>
        </div>
      </div>
      <p className="small muted">CNIC {cnicText(p)} · Level {p.level ?? 'Unrated'}</p>

      {p.request && (
        <div className="current-ride">
          <div className="panel-head">
            <strong>Pending request #{p.request.requestId}</strong>
            <span className="status wait">waiting</span>
          </div>
          <div className="mono small">
            {graph.name(p.request.pickup)} → {graph.name(p.request.dropoff)} · {VEHICLES[p.request.type].name} · offers{' '}
            {fmtPkr(p.request.offeredFare)} · {p.request.offers.length} driver offer(s)
          </div>
        </div>
      )}
      {p.ride && <CurrentRide graph={graph} ride={p.ride} title={`With ${p.ride.driverName ?? 'driver'}`} />}

      <div className="panel-head">
        <strong>Ride history</strong>
        <span className="chip">{rides.length}</span>
      </div>
      <RideHistory graph={graph} rides={rides} who={(t) => `${t.driverName ?? `driver #${t.driverId}`} ${VEHICLES[t.type].icon}`} />

      <div className="detail-actions">
        <button
          className="btn btn-ghost btn-small"
          onClick={() => {
            actions.setMe({ passengerId: p.id });
            navigate('/passenger');
          }}
        >
          Book as {p.name}
        </button>
        <ConfirmRemove label="passenger" onConfirm={() => actions.removePassenger(p.id)} />
      </div>
    </Appear>
  );
}

const EMPTY_SNAP = { drivers: [], pending: [], active: [] };
const fmtTime = (t) => (t ? new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—');
const fmtDur = (ms) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return s >= 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s} s`;
};

function RideDetail({ graph, r, onOpen }) {
  const diff = r.suggestedFare ? r.fare - r.suggestedFare : 0;
  return (
    <Appear className="panel detail" key={`r-${r.rideId}`}>
      <div className="detail-top">
        <span className="ride-badge mono">#{r.rideId}</span>
        <div>
          <h3>
            {graph.name(r.pickup)} → {graph.name(r.dropoff)}
          </h3>
          <div className="mono small muted">
            Ride #{r.rideId} · request #{r.requestId} · position {r.pos} in history stack
          </div>
        </div>
        <em className="status free right">completed</em>
      </div>

      <div className="mini-stats inner">
        <div>
          <span>Fare</span>
          <strong className="lime">{fmtPkr(r.fare)}</strong>
        </div>
        <div>
          <span>Trip</span>
          <strong>{fmtKm(r.tripDistKm)}</strong>
        </div>
        <div>
          <span>Pickup leg</span>
          <strong>{fmtKm(r.pickupDistKm)}</strong>
        </div>
        <div>
          <span>Duration</span>
          <strong>{r.completedAt && r.createdAt ? fmtDur(r.completedAt - r.createdAt) : '—'}</strong>
        </div>
      </div>

      <dl className="facts">
        <div>
          <dt>Passenger</dt>
          <dd>
            <button className="link-btn" onClick={() => onOpen('passengers', r.passengerId)}>
              {r.passengerName ?? `#${r.passengerId}`}
            </button>
          </dd>
        </div>
        <div>
          <dt>Driver</dt>
          <dd>
            <button className="link-btn" onClick={() => onOpen('drivers', r.driverId)}>
              {r.driverName ?? `#${r.driverId}`}
            </button>
          </dd>
        </div>
        <div>
          <dt>Vehicle</dt>
          <dd>
            <VehicleTag type={r.type} />
          </dd>
        </div>
        <div>
          <dt>Suggested fare</dt>
          <dd className="mono">
            {r.suggestedFare ? fmtPkr(r.suggestedFare) : '—'}
            {diff !== 0 && <span className="muted small"> ({diff > 0 ? '+' : ''}{diff})</span>}
          </dd>
        </div>
        <div>
          <dt>Matched at</dt>
          <dd className="mono">{fmtTime(r.createdAt)}</dd>
        </div>
        <div>
          <dt>Completed at</dt>
          <dd className="mono">{fmtTime(r.completedAt)}</dd>
        </div>
      </dl>

      <div className="detail-map">
        <CityMap graph={graph} snap={EMPTY_SNAP} driverFilter={() => false} preview={r.route} pickup={r.pickup} dropoff={r.dropoff} />
      </div>
      <div className="mono small muted route-text">
        Dijkstra route: {r.route.map((n) => graph.name(n)).join(' → ')}
      </div>
    </Appear>
  );
}

// ------------------------------------------------------------------ page
export default function AdminPage() {
  const { graph, snap, actions } = useSystem();
  const { drivers, passengers } = useDirectory(snap);
  const [tab, setTab] = useState('drivers');
  const [q, setQ] = useState('');
  const [type, setType] = useState(-1);
  const [status, setStatus] = useState('all');
  const [sort, setSort] = useState('id');
  const [selected, setSelected] = useState({ drivers: null, passengers: null, rides: null });

  const switchTab = (t) => {
    setTab(t);
    setStatus('all');
    setSort('id');
  };

  const needle = q.trim().toLowerCase();
  const match = (...fields) => !needle || fields.some((f) => String(f ?? '').toLowerCase().includes(needle));

  const driverRows = drivers
    .filter((d) => (type === -1 || d.type === type) && (status === 'all' || d.status === status))
    .filter((d) => match(d.id, d.name, d.phone, cnicText(d), d.plate, d.model, graph.name(d.location), VEHICLES[d.type].name))
    .sort((a, b) =>
      sort === 'name' ? a.name.localeCompare(b.name) : sort === 'trips' ? b.trips - a.trips : sort === 'money' ? b.earnings - a.earnings : a.id - b.id,
    );
  const passengerRows = passengers
    .filter((p) => status === 'all' || p.status === status)
    .filter((p) => match(p.id, p.name, p.phone, cnicText(p)))
    .sort((a, b) =>
      sort === 'name' ? a.name.localeCompare(b.name) : sort === 'trips' ? b.rides - a.rides : sort === 'money' ? b.spent - a.spent : a.id - b.id,
    );

  // History is a stack: toArray() gives latest first, so pos 1 = top.
  const rides = snap.history.map((r, i) => ({ ...r, pos: i + 1 }));
  const rideRows = rides
    .filter((r) => type === -1 || r.type === type)
    .filter((r) => match(r.rideId, r.driverName, r.passengerName, graph.name(r.pickup), graph.name(r.dropoff)))
    .sort((a, b) =>
      sort === 'money' ? b.fare - a.fare : sort === 'trips' ? b.tripDistKm - a.tripDistKm : sort === 'name' ? a.rideId - b.rideId : a.pos - b.pos,
    );
  const selRide = rides.find((r) => r.rideId === selected.rides) || null;
  const openRecord = (t, id) => {
    switchTab(t);
    setQ('');
    setType(-1);
    setSelected((s) => ({ ...s, [t]: id }));
  };

  const selDriver = drivers.find((d) => d.id === selected.drivers) || null;
  const selPassenger = passengers.find((p) => p.id === selected.passengers) || null;
  const pick = (id) => setSelected((s) => ({ ...s, [tab]: s[tab] === id ? null : id }));

  const exportCsv = () => {
    if (tab === 'drivers')
      downloadCsv('drivers.csv', [
        ['id', 'name', 'phone', 'vehicle', 'model', 'plate', 'location', 'status', 'trips', 'earnings_pkr', 'km'],
        ...driverRows.map((d) => [d.id, d.name, d.phone, VEHICLES[d.type].name, d.model, d.plate, graph.name(d.location), d.status, d.trips, d.earnings, d.km.toFixed(1)]),
      ]);
    else if (tab === 'rides')
      downloadCsv('ride-history.csv', [
        ['ride_id', 'passenger', 'driver', 'vehicle', 'pickup', 'dropoff', 'trip_km', 'pickup_km', 'suggested_pkr', 'fare_pkr', 'completed_at'],
        ...rideRows.map((r) => [r.rideId, r.passengerName, r.driverName, VEHICLES[r.type].name, graph.name(r.pickup), graph.name(r.dropoff), r.tripDistKm.toFixed(1), r.pickupDistKm.toFixed(1), r.suggestedFare ?? '', r.fare, r.completedAt ? new Date(r.completedAt).toISOString() : '']),
      ]);
    else
      downloadCsv('passengers.csv', [
        ['id', 'name', 'phone', 'status', 'rides', 'spent_pkr'],
        ...passengerRows.map((p) => [p.id, p.name, p.phone, p.status, p.rides, p.spent]),
      ]);
  };

  const online = drivers.filter((d) => d.online).length;
  const onRide = drivers.filter((d) => d.status === 'on ride').length;
  const statuses = tab === 'drivers' ? ['all', 'available', 'on ride', 'offline'] : ['all', 'riding', 'waiting', 'idle'];

  return (
    <div className="app-page">
      <PageHead
        eyebrow="Admin & Dispatch"
        title="Drivers, passengers & rides."
        lede="Every account in the system, read straight from the drivers and passengers hash maps, plus every completed ride from the history stack. Search, filter, open a record for full details, or remove it."
      />

      {snap.blockedDrivers?.length > 0 && (
        <section className="panel" aria-label="Blocked drivers">
          <h3>Blocked drivers</h3>
          <ul className="passenger-feedback">
            {snap.blockedDrivers.map((d) => (
              <li key={d.id}>
                <strong>{d.name}</strong>
                <p className="small muted">Driver #{d.id} · CNIC {cnicText(d)} · Rating {ratingText(d)} · {d.points} points · {d.strikes} serious warnings</p>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="kpis">
        {[
          ['Drivers', drivers.length],
          ['Online / on ride', `${online} / ${onRide}`],
          ['Passengers', passengers.length],
          ['Riding / waiting', `${passengers.filter((p) => p.status === 'riding').length} / ${passengers.filter((p) => p.status === 'waiting').length}`],
          ['Completed rides', snap.history.length],
          ['Total revenue', fmtPkr(snap.revenue)],
        ].map(([l, v]) => (
          <div className="kpi" key={l}>
            <span>{l}</span>
            <strong>{v}</strong>
          </div>
        ))}
      </div>

      <div className="admin-bar">
        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'drivers'} className={tab === 'drivers' ? 'is-on' : ''} onClick={() => switchTab('drivers')}>
            Drivers <span className="mono">{drivers.length}</span>
          </button>
          <button role="tab" aria-selected={tab === 'passengers'} className={tab === 'passengers' ? 'is-on' : ''} onClick={() => switchTab('passengers')}>
            Passengers <span className="mono">{passengers.length}</span>
          </button>
          <button role="tab" aria-selected={tab === 'rides'} className={tab === 'rides' ? 'is-on' : ''} onClick={() => switchTab('rides')}>
            Ride history <span className="mono">{rides.length}</span>
          </button>
        </div>
        <input
          className="search"
          type="search"
          placeholder={tab === 'drivers' ? 'Search name, id, plate, phone, location…' : tab === 'rides' ? 'Search ride id, driver, passenger, place…' : 'Search name, id, phone…'}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        {tab !== 'rides' && (
          <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
            {statuses.map((s) => (
              <option key={s} value={s}>
                {s === 'all' ? 'All statuses' : s}
              </option>
            ))}
          </select>
        )}
        {tab === 'rides' ? (
          <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort">
            <option value="id">Sort: latest first (stack)</option>
            <option value="name">Sort: oldest first</option>
            <option value="trips">Sort: longest trip</option>
            <option value="money">Sort: highest fare</option>
          </select>
        ) : (
          <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort">
            <option value="id">Sort: id</option>
            <option value="name">Sort: name</option>
            <option value="trips">Sort: most {tab === 'drivers' ? 'trips' : 'rides'}</option>
            <option value="money">Sort: most {tab === 'drivers' ? 'earned' : 'spent'}</option>
          </select>
        )}
        <button className="btn btn-ghost btn-small" onClick={exportCsv}>
          ⇩ CSV
        </button>
      </div>
      {tab !== 'passengers' && (
        <div className="filter admin-filter">
          {[-1, 0, 1, 2, 3].map((t) => (
            <button key={t} className={`chip-btn${type === t ? ' is-on' : ''}`} onClick={() => setType(t)}>
              {t === -1
                ? `All vehicles · ${(tab === 'rides' ? rides : drivers).length}`
                : `${VEHICLES[t].icon} ${VEHICLES[t].name} · ${(tab === 'rides' ? rides : drivers).filter((d) => d.type === t).length}`}
            </button>
          ))}
        </div>
      )}

      <div className="admin-grid">
        <div className="panel admin-table">
          <div className="table" role="table" data-lenis-prevent>
            {tab === 'drivers' ? (
              <>
                <div className="tr th drivers-cols" role="row">
                  <span>#</span>
                  <span>Driver</span>
                  <span>CNIC</span>
                  <span>Rating</span>
                  <span>Level</span>
                  <span>Vehicle</span>
                  <span>Plate</span>
                  <span>Location</span>
                  <span>Status</span>
                  <span>Trips</span>
                  <span>Earned</span>
                </div>
                {driverRows.map((d) => (
                  <button
                    type="button"
                    className={`tr drivers-cols row-btn${selected.drivers === d.id ? ' is-sel' : ''}`}
                    role="row"
                    key={d.id}
                    onClick={() => pick(d.id)}
                  >
                    <span className="mono muted">{d.id}</span>
                    <span className="who">
                      <Avatar name={d.name} />
                      <span>
                        {d.name}
                        <span className="mono small muted block">{d.phone}</span>
                      </span>
                    </span>
                    <span className="mono small">{cnicText(d)}</span>
                    <span className="mono">{ratingText(d)}</span>
                    <span>{d.rank}<span className="mono small muted block">{d.points} points</span></span>
                    <span>
                      <VehicleTag type={d.type} />
                      <span className="muted small block">{d.model}</span>
                    </span>
                    <span className="plate">{d.plate}</span>
                    <span className="mono">{graph.name(d.location)}</span>
                    <em className={`status ${statusClass[d.status]}`}>{d.status}</em>
                    <span className="mono">{d.trips}</span>
                    <span className="mono">{fmtPkr(d.earnings)}</span>
                  </button>
                ))}
                {driverRows.length === 0 && <p className="empty">No drivers match.</p>}
              </>
            ) : tab === 'rides' ? (
              <>
                <div className="tr th rides-cols" role="row">
                  <span>#</span>
                  <span>Route</span>
                  <span>Passenger</span>
                  <span>Driver</span>
                  <span>Vehicle</span>
                  <span>Trip</span>
                  <span>Fare</span>
                  <span>Done at</span>
                </div>
                {rideRows.map((r) => (
                  <button
                    type="button"
                    className={`tr rides-cols row-btn${selected.rides === r.rideId ? ' is-sel' : ''}`}
                    role="row"
                    key={r.rideId}
                    onClick={() => pick(r.rideId)}
                  >
                    <span className="mono muted">{r.rideId}</span>
                    <span>
                      {graph.name(r.pickup)} → {graph.name(r.dropoff)}
                    </span>
                    <span>{r.passengerName ?? `#${r.passengerId}`}</span>
                    <span>{r.driverName ?? `#${r.driverId}`}</span>
                    <span>
                      <VehicleTag type={r.type} />
                    </span>
                    <span className="mono">{fmtKm(r.tripDistKm)}</span>
                    <span className="mono lime">{fmtPkr(r.fare)}</span>
                    <span className="mono small muted">{fmtTime(r.completedAt)}</span>
                  </button>
                ))}
                {rideRows.length === 0 && (
                  <p className="empty">
                    {rides.length ? 'No rides match.' : 'No completed rides yet. Book and complete a ride, and it is pushed onto the history stack here.'}
                  </p>
                )}
              </>
            ) : (
              <>
                <div className="tr th passengers-cols" role="row">
                  <span>#</span>
                  <span>Passenger</span>
                  <span>CNIC</span>
                  <span>Rating</span>
                  <span>Level</span>
                  <span>Status</span>
                  <span>Current</span>
                  <span>Rides</span>
                  <span>Spent</span>
                </div>
                {passengerRows.map((p) => (
                  <button
                    type="button"
                    className={`tr passengers-cols row-btn${selected.passengers === p.id ? ' is-sel' : ''}`}
                    role="row"
                    key={p.id}
                    onClick={() => pick(p.id)}
                  >
                    <span className="mono muted">{p.id}</span>
                    <span className="who">
                      <Avatar name={p.name} />
                      <span>
                        {p.name}
                        <span className="mono small muted block">{p.phone}</span>
                      </span>
                    </span>
                    <span className="mono small">{cnicText(p)}</span>
                    <span className="mono">{ratingText(p)}</span>
                    <span>{p.level ?? 'Unrated'}</span>
                    <em className={`status ${statusClass[p.status]}`}>{p.status}</em>
                    <span className="mono small muted">
                      {p.ride
                        ? `${graph.name(p.ride.pickup)} → ${graph.name(p.ride.dropoff)}`
                        : p.request
                          ? `${graph.name(p.request.pickup)} → ${graph.name(p.request.dropoff)}`
                          : '—'}
                    </span>
                    <span className="mono">{p.rides}</span>
                    <span className="mono">{fmtPkr(p.spent)}</span>
                  </button>
                ))}
                {passengerRows.length === 0 && <p className="empty">No passengers match.</p>}
              </>
            )}
          </div>
          <div className="table-foot mono small muted">
            Showing {tab === 'drivers' ? driverRows.length : tab === 'rides' ? rideRows.length : passengerRows.length} of{' '}
            {tab === 'drivers' ? drivers.length : tab === 'rides' ? rides.length : passengers.length} · click a row for details
            {tab === 'rides' && rides.length > 0 && ` · total ${fmtPkr(rideRows.reduce((s, r) => s + r.fare, 0))}`}
          </div>
        </div>

        <div className="admin-detail">
          {tab === 'drivers' && selDriver ? (
            <DriverDetail graph={graph} snap={snap} d={selDriver} actions={actions} />
          ) : tab === 'passengers' && selPassenger ? (
            <PassengerDetail graph={graph} snap={snap} p={selPassenger} actions={actions} />
          ) : tab === 'rides' && selRide ? (
            <RideDetail graph={graph} r={selRide} onOpen={openRecord} />
          ) : (
            <div className="panel detail-empty">
              <span className="detail-empty-icon" aria-hidden>
                {tab === 'drivers' ? '🚗' : tab === 'rides' ? '🧾' : '🧍'}
              </span>
              <p>Select a {tab === 'drivers' ? 'driver' : tab === 'rides' ? 'ride' : 'passenger'} to see their full details.</p>
              {tab === 'drivers' && (
                <a className="btn btn-primary btn-small" href="#/join">
                  + Add a new driver
                </a>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
