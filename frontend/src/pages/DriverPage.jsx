import { useEffect, useState } from 'react';
import { useNow, useSystem } from '../store.jsx';
import { VEHICLES } from '../engine/vehicles.js';
import { etaMin, fmtKm, fmtPkr } from '../engine/format.js';
import CityMap, { legProgress } from '../components/CityMap.jsx';
import Appear from '../components/Appear.jsx';
import RideMessages from '../components/RideMessages.jsx';
import { Avatar, CnicField, FareStepper, PageHead, ProgressBar, Steps, VehicleTag } from '../components/ui.jsx';

function DriverHeader({ graph, snap, driver, actions }) {
  return (
    <div className="panel">
      <div className="rider-row">
        <label className="field grow">
          <span>Driving as</span>
          <select value={driver.id} onChange={(e) => actions.setMe({ driverId: Number(e.target.value) })}>
            {VEHICLES.map((v, t) => (
              <optgroup key={v.key} label={`${v.icon} ${v.name}`}>
                {snap.drivers
                  .filter((d) => d.type === t)
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} · #{d.id}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </label>
        <button
          className={`toggle${driver.online ? ' is-on' : ''}`}
          onClick={() => actions.setOnline(driver.id, !driver.online)}
          aria-pressed={driver.online}
        >
          <span className="toggle-knob" />
          {driver.online ? 'Online' : 'Offline'}
        </button>
      </div>
      <div className="driver-card">
        <Avatar name={driver.name} tone="lime" />
        <div>
          <strong>{driver.name}</strong>
          <div className="muted small">
            {driver.model} · <span className="plate">{driver.plate}</span>
          </div>
          <div className="mono small muted">at {graph.name(driver.location)}</div>
        </div>
        <div className="right">
          <VehicleTag type={driver.type} />
        </div>
      </div>
      <div className="mini-stats inner">
        <div>
          <span>Trips</span>
          <strong>{driver.trips}</strong>
        </div>
        <div>
          <span>Net earnings</span>
          <strong className="lime">{fmtPkr(driver.wallet.net)}</strong>
        </div>
        <div>
          <span>Status</span>
          <strong>{!driver.online ? 'offline' : driver.available ? 'free' : 'on a ride'}</strong>
        </div>
      </div>
      <div className="driver-rank">
        <strong>{driver.rank} · {driver.points}/1000 points</strong>
        <span className="small muted">{driver.rating == null ? 'No passenger ratings yet' : `${driver.rating.toFixed(1)}/5 from ${driver.reviewCount} passenger reviews`}</span>
        <span className="small muted">CNIC {driver.cnicMasked || 'not on file'}</span>
        {driver.points < 100 && (
          <p role="status" className="orange">
            {driver.points < 70 ? `Below 70 points. Serious warnings: ${driver.strikes}/3.` : 'Below 100 points.'} Complete rides and improve your passenger ratings to recover points.
          </p>
        )}
      </div>
    </div>
  );
}

function DriverCnicForm({ driver, actions }) {
  const [cnic, setCnic] = useState('');
  const [saving, setSaving] = useState(false);
  return (
    <form className="panel passenger-review-form" onSubmit={async (event) => {
      event.preventDefault();
      setSaving(true);
      try {
        await actions.setDriverCnic(driver.id, cnic.trim());
      } finally {
        setSaving(false);
      }
    }}>
      <h3>Add your CNIC to accept rides</h3>
      <CnicField value={cnic} onChange={(event) => setCnic(event.target.value)} />
      <button className="btn btn-primary" disabled={saving || !cnic.trim()}>Save CNIC</button>
    </form>
  );
}

function DriverWallet({ wallet }) {
  return (
    <section className="panel" aria-label="Driver wallet">
      <h3>Driver wallet</h3>
      <dl className="receipt-lines">
        <div><dt>Gross completed fares</dt><dd>{fmtPkr(wallet.gross)}</dd></div>
        <div><dt>Commission ({wallet.commissionPercent}%)</dt><dd>{fmtPkr(wallet.commission)}</dd></div>
        <div><dt>Net earnings</dt><dd className="lime">{fmtPkr(wallet.net)}</dd></div>
      </dl>
    </section>
  );
}

function PassengerReviewForm({ trip, limit, actions }) {
  const [stars, setStars] = useState('');
  const [comment, setComment] = useState('');
  const [sending, setSending] = useState(false);

  if (trip.passengerReview) {
    return (
      <div>
        <strong>Review given to {trip.passengerName} ({trip.passengerReview.stars}/5)</strong>
        <p className="review-comment">{trip.passengerReview.comment}</p>
      </div>
    );
  }

  const submit = async (event) => {
    event.preventDefault();
    setSending(true);
    try {
      await actions.reviewPassenger(trip.rideId, trip.driverId, Number(stars), comment.trim());
    } finally {
      setSending(false);
    }
  };

  return (
    <form className="passenger-review-form" onSubmit={submit}>
      <label className="field">
        <span>Rating for {trip.passengerName}</span>
        <select value={stars} onChange={(e) => setStars(e.target.value)} required>
          <option value="">Select a rating</option>
          {[5, 4, 3, 2, 1].map((value) => <option key={value} value={value}>{value} / 5</option>)}
        </select>
      </label>
      <label className="field">
        <span>Comment</span>
        <textarea value={comment} onChange={(e) => setComment(e.target.value)} maxLength={limit} rows={3} required />
      </label>
      <button className="btn btn-primary" disabled={sending || !stars || !comment.trim()}>Save review</button>
    </form>
  );
}

// One request card with the driver's fare decision.
function RequestCard({ graph, snap, req, driver, actions, onHover }) {
  const [fare, setFare] = useState(req.myOffer?.fare ?? req.offeredFare);
  const p = snap.passengers.find((x) => x.id === req.passengerId);
  const same = fare === req.offeredFare;
  return (
    <Appear
      className={`req-card${req.myOffer ? ' is-offered' : ''}`}
      onMouseEnter={() => onHover(req)}
      onMouseLeave={() => onHover(null)}
    >
      <div className="req-top">
        <div className="req-who">
          <Avatar name={p?.name ?? '?'} />
          <div>
            <strong>{p?.name}</strong>
            {p && <div className="mono small muted">Passenger rating {p.rating.toFixed(1)}/5</div>}
            <div className="mono small muted">Request #{req.requestId}</div>
          </div>
        </div>
        <div className="req-dist">
          <strong>{fmtKm(req.distKm)}</strong>
          <span className="mono small muted">to pickup · {etaMin(req.distKm)} min</span>
        </div>
      </div>
      <div className="req-route">
        <span className="dot pick" /> {graph.name(req.pickup)}
        <span className="req-arrow">→</span>
        <span className="dot drop" /> {graph.name(req.dropoff)}
        <span className="mono small muted"> · trip {fmtKm(req.tripKm)}</span>
      </div>
      <div className="req-offer mono small">
        Passenger offers <strong className="lime">{fmtPkr(req.offeredFare)}</strong>
        <span className="muted"> · recommended {req.suggestedFare}</span>
      </div>

      <div className="req-decide">
        <FareStepper value={fare} onChange={setFare} suggested={req.suggestedFare} minFare={req.minFare} maxFare={req.maxFare} compact />
        {same ? (
          <button className="btn btn-primary" onClick={() => actions.acceptRequest(driver.id, req.requestId)}>
            Accept · PKR {fare}
          </button>
        ) : (
          <button className="btn btn-orange" onClick={() => actions.offerFare(driver.id, req.requestId, fare)}>
            {req.myOffer ? 'Update offer' : 'Offer'} · PKR {fare}
          </button>
        )}
      </div>
      {req.myOffer && (
        <p className="sent mono small">
          <span className="pulse-dot orange" /> Your offer of {fmtPkr(req.myOffer.fare)} was sent — waiting for {p?.name}
        </p>
      )}
    </Appear>
  );
}

const STATUS_STEP = { to_pickup: 0, at_pickup: 1, in_trip: 2 };

function ActiveRide({ graph, snap, ride, actions, cancelPoints }) {
  const now = useNow(200);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const p = snap.passengers.find((x) => x.id === ride.passengerId);
  const prog = legProgress(ride, now);
  const reached = prog >= 1;
  const legKm = ride.status === 'to_pickup' ? ride.pickupDistKm : ride.tripDistKm;
  const left = legKm * (1 - prog);

  return (
    <div className="panel active-ride">
      <div className="panel-head">
        <h3>Current ride</h3>
        <span className="chip">Ride #{ride.rideId}</span>
      </div>
      {ride.status !== 'in_trip' && (
        <div className="ride-cancellation">
          {confirmCancel ? (
            <div className="req-decide">
              <button type="button" className="btn btn-orange" disabled={cancelling} onClick={async () => {
                setCancelling(true);
                try {
                  await actions.cancelDriverRide(ride.rideId, ride.driverId);
                } finally {
                  setCancelling(false);
                }
              }}>Confirm cancellation</button>
              <button type="button" className="btn btn-ghost" disabled={cancelling} onClick={() => setConfirmCancel(false)}>Keep ride</button>
            </div>
          ) : (
            <button type="button" className="btn btn-orange" onClick={() => setConfirmCancel(true)}>Cancel ride</button>
          )}
          <p className="small muted">Cancelling this ride deducts {cancelPoints} driver points.</p>
        </div>
      )}
      <div className="driver-card">
        <Avatar name={p?.name ?? '?'} />
        <div>
          <strong>{p?.name}</strong>
          <div className="mono small muted">{p?.phone}</div>
        </div>
        <div className="right offer-fare">
          <strong className="lime">{fmtPkr(ride.fare)}</strong>
          <span className="mono small muted">agreed fare</span>
        </div>
      </div>
      <div className="req-route">
        <span className="dot pick" /> {graph.name(ride.pickup)}
        <span className="req-arrow">→</span>
        <span className="dot drop" /> {graph.name(ride.dropoff)}
      </div>

      <Steps steps={['Drive to pickup', 'Pick up passenger', 'Drive to destination', 'Complete ride']} current={STATUS_STEP[ride.status] + (ride.status === 'in_trip' && reached ? 1 : 0)} />

      {ride.status !== 'at_pickup' && (
        <ProgressBar
          value={prog}
          label={
            reached
              ? ride.status === 'to_pickup'
                ? 'You are at the pickup point'
                : 'You have reached the destination'
              : `${fmtKm(left)} to ${ride.status === 'to_pickup' ? 'pickup' : 'destination'} · ~${etaMin(left)} min`
          }
        />
      )}

      {ride.status === 'to_pickup' && (
        <button className="btn btn-primary btn-block" disabled={!reached} onClick={() => actions.arrive(ride.rideId)}>
          {reached ? 'I have arrived at the pickup' : 'Driving to pickup…'}
        </button>
      )}
      {ride.status === 'at_pickup' && (
        <button className="btn btn-primary btn-block" onClick={() => actions.startTrip(ride.rideId)}>
          Passenger is in — start trip
        </button>
      )}
      {ride.status === 'in_trip' && (
        <button className="btn btn-primary btn-block" disabled={!reached} onClick={() => actions.complete(ride.rideId)}>
          {reached ? 'Complete ride' : 'Complete unlocks at the destination'}
        </button>
      )}
      <p className="mono small muted">{graph.routeToString(ride.status === 'to_pickup' ? ride.approach : ride.route)}</p>
      <RideMessages rideId={ride.rideId} role="driver" participantId={ride.driverId} contact={p} />
    </div>
  );
}

function OtherVehicleRequests({ snap, graph, driver, actions }) {
  const requests = snap.pending.filter((r) => r.type !== driver.type);
  if (!requests.length) return null;
  const eligibleDrivers = snap.drivers.filter((d) =>
    d.online && d.available && !d.blocked && (!d.joined || d.cnicMasked),
  );
  return (
    <section className="panel" aria-label="Requests for other vehicles">
      <h3>Requests for other vehicles</h3>
      <ul className="passenger-feedback">
        {requests.map((request) => {
          const eligible = eligibleDrivers.find((d) => d.type === request.type && !request.declined.includes(d.id));
          return (
            <li key={request.requestId}>
              <strong>#{request.requestId} · {VEHICLES[request.type].name}</strong>
              <p className="small muted">{graph.name(request.pickup)} to {graph.name(request.dropoff)}</p>
              {eligible ? (
                <button type="button" className="btn btn-ghost btn-small" onClick={() => actions.setMe({ driverId: eligible.id })}>
                  View as {eligible.name}
                </button>
              ) : <span className="small muted">Waiting for an available {VEHICLES[request.type].name} driver</span>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export default function DriverPage() {
  const { graph, snap, me, actions, ridePolicy } = useSystem();
  const [hover, setHover] = useState(null);
  const driver = snap.drivers.find((d) => d.id === me.driverId) || snap.drivers[0];
  const ride = snap.active.find((r) => r.driverId === driver?.id) || null;
  const needsCnic = driver?.joined && !driver.cnicMasked;
  const [requestResult, setRequestResult] = useState(null);
  const [refreshRequests, setRefreshRequests] = useState(0);
  const pendingKey = JSON.stringify(snap.pending);
  const requestKey = `${driver?.id}:${driver?.location}:${pendingKey}:${refreshRequests}`;
  const loadedRequests = requestResult?.key === requestKey ? requestResult.list : undefined;
  const requests = loadedRequests ?? [];
  useEffect(() => {
    let active = true;
    if (ride || !driver?.online || needsCnic || driver.blocked) return;
    actions.fetchDriverRequests(driver.id).then((list) => {
      if (active) setRequestResult({ key: requestKey, list });
    });
    return () => {
      active = false;
    };
  }, [driver?.id, driver?.online, driver?.blocked, ride, needsCnic, requestKey, actions]);
  useEffect(() => {
    if (driver && driver.id !== me.driverId) actions.setMe({ driverId: driver.id });
  }, [driver?.id, me.driverId, actions]);
  if (!driver) {
    return (
      <div className="app-page">
        <PageHead eyebrow="Driver" title="No drivers registered" />
        <a className="btn btn-primary" href="#/join">Register as a driver</a>
      </div>
    );
  }
  const trips = snap.history.filter((r) => r.driverId === driver.id);

  return (
    <div className="app-page">
      <PageHead
        eyebrow="Driver"
        title={ride ? 'You have a ride.' : `Assalam-o-Alaikum, ${driver.name}.`}
        lede="Requests for your vehicle type are listed nearest first. Accept at the passenger’s price, or set your own fare and send an offer."
      />
      <div className="app-grid">
        <div className="app-side">
          <DriverHeader graph={graph} snap={snap} driver={driver} actions={actions} />
          <DriverWallet wallet={driver.wallet} />

          {ride ? (
            <ActiveRide key={ride.rideId} graph={graph} snap={snap} ride={ride} actions={actions} cancelPoints={ridePolicy.driverCancelPoints} />
          ) : driver.blocked ? (
            <p className="panel orange">This driver account is blocked.</p>
          ) : needsCnic ? (
            <DriverCnicForm key={driver.id} driver={driver} actions={actions} />
          ) : !driver.online ? (
            <div className="panel">
              <p className="empty">You are offline. Go online to receive ride requests.</p>
              <button className="btn btn-primary" onClick={() => actions.setOnline(driver.id, true)}>
                Go online
              </button>
            </div>
          ) : (
            <div className="panel">
              <div className="panel-head">
                <h3>Requests near you</h3>
                <span className="chip">MinHeap · nearest first</span>
              </div>
              {loadedRequests === undefined ? (
                <p className="empty" role="status">Loading ride requests…</p>
              ) : loadedRequests === null ? (
                <button type="button" className="btn btn-ghost" onClick={() => setRefreshRequests((count) => count + 1)}>Retry loading requests</button>
              ) : requests.length === 0 ? (
                <p className="empty">No {VEHICLES[driver.type].name} requests right now.</p>
              ) : (
                <div className="req-list" data-lenis-prevent>
                  {requests.map((r) => (
                    <RequestCard key={`${driver.id}-${r.requestId}`} graph={graph} snap={snap} req={r} driver={driver} actions={actions} onHover={setHover} />
                  ))}
                </div>
              )}
              <button className="btn btn-ghost" onClick={() => actions.spawnRequest(driver.type)}>
                + Simulate a {VEHICLES[driver.type].name} request
              </button>
            </div>
          )}
          {!ride && <OtherVehicleRequests snap={snap} graph={graph} driver={driver} actions={actions} />}

          {trips.length > 0 && (
            <div className="panel">
              <div className="panel-head">
                <h3>Your completed trips</h3>
                <span className="chip">Stack · latest first</span>
              </div>
              <div className="driver-review-list" data-lenis-prevent>
                {trips.map((t) => (
                  <details key={t.rideId}>
                    <summary>
                      <span className="mono muted">#{t.rideId}</span>
                      <span>
                        {graph.name(t.pickup)} to {graph.name(t.dropoff)}
                      </span>
                      <span className="mono lime">{fmtPkr(t.fare)}</span>
                      <span className="small">{t.passengerReview ? 'View passenger review' : 'Review passenger (optional)'}</span>
                    </summary>
                    <PassengerReviewForm trip={t} limit={ridePolicy.reviewCommentLimit} actions={actions} />
                  </details>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="map-wrap sticky">
          <CityMap
            graph={graph}
            snap={snap}
            focusRide={ride}
            preview={hover ? hover.route : null}
            pickup={ride ? ride.pickup : hover?.pickup}
            dropoff={ride ? ride.dropoff : hover?.dropoff}
            requests={ride ? [] : requests}
            meDriverId={driver.id}
            driverFilter={(d) => d.type === driver.type}
          />
          {!ride && (
            <div className="map-note mono">
              Orange rings = {VEHICLES[driver.type].name} pickups waiting · hover a request to see its route
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
