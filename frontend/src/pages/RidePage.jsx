import { useEffect, useRef, useState } from 'react';
import { useNow, useSystem } from '../store.jsx';
import { VEHICLES } from '../engine/vehicles.js';
import { etaMin, fmtKm, fmtPkr } from '../engine/format.js';
import CityMap, { legProgress } from '../components/CityMap.jsx';
import Appear from '../components/Appear.jsx';
import RideMessages from '../components/RideMessages.jsx';
import { Avatar, FareStepper, LocationSelect, PageHead, ProgressBar, Steps, VehicleTag } from '../components/ui.jsx';

// ------------------------------------------------------------------ booking form
function BookingForm({ graph, snap, me, actions, sel, setSel, pickTarget, setPickTarget, quote }) {
  const [type, setType] = useState(2);
  const [chosenFare, setChosenFare] = useState(null);
  const option = quote?.options[type];

  const fareKey = `${sel.pickup}:${sel.dropoff}:${type}:${option?.fare}`;
  const fare = chosenFare?.key === fareKey ? chosenFare.value : option?.fare;
  const setFare = (value) => setChosenFare({ key: fareKey, value });


  return (
    <div className="panel book">
      <div className="panel-head">
        <h3>Where to?</h3>
        <span className="muted mono">requestRide()</span>
      </div>

      <div className="rider-row">
        <label className="field grow">
          <span>Riding as</span>
          <select value={me.passengerId ?? ''} onChange={(e) => actions.setMe({ passengerId: Number(e.target.value) })}>
            {!snap.passengers.length && <option value="">Register a passenger</option>}
            {snap.passengers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · #{p.id}
              </option>
            ))}
          </select>
        </label>
        {!snap.passengers.length && <a className="btn btn-ghost" href="#/join">Go to registration</a>}
      </div>

      <div className="stop-pair">
        <LocationSelect
          graph={graph}
          label="Pickup area"
          value={sel.pickup}
          highlight={pickTarget === 'pickup'}
          onFocus={() => setPickTarget('pickup')}
          onChange={(v) => setSel((s) => ({ ...s, pickup: v }))}
        />
        <button
          type="button"
          className="swap"
          title="Swap pickup and drop-off"
          onClick={() => setSel((s) => ({ pickup: s.dropoff, dropoff: s.pickup }))}
        >
          ⇅
        </button>
        <LocationSelect
          graph={graph}
          label="Drop-off area"
          value={sel.dropoff}
          highlight={pickTarget === 'dropoff'}
          onFocus={() => setPickTarget('dropoff')}
          onChange={(v) => setSel((s) => ({ ...s, dropoff: v }))}
        />
      </div>
      <p className="hint">
        Or tap the map — next tap sets the <b>{pickTarget === 'pickup' ? 'pickup' : 'drop-off'}</b>.
      </p>

      {!quote ? (
        <div className="quote-empty">Choose two different places to see vehicles and fares.</div>
      ) : (
        <>
          <div className="trip-line mono">
            <span>{fmtKm(quote.km)}</span>
            <span>~{etaMin(quote.km)} min trip</span>
            <span>{quote.path.length - 2} stops between</span>
          </div>

          <div className="vehicle-grid" role="radiogroup" aria-label="Vehicle">
            {quote.options.map((o) => {
              const v = VEHICLES[o.type];
              return (
                <button
                  type="button"
                  role="radio"
                  aria-checked={type === o.type}
                  key={v.key}
                  className={`vehicle-opt v-${v.key}${type === o.type ? ' is-on' : ''}`}
                  onClick={() => {
                    if (type !== o.type) setChosenFare(null);
                    setType(o.type);
                  }}
                >
                  <span className="vehicle-emoji" aria-hidden>
                    {v.icon}
                  </span>
                  <span className="vo-name">{v.name}</span>
                  <span className="vo-fare">PKR {o.fare}</span>
                  <span className="vo-meta mono">
                    {o.nearestKm == null ? 'none nearby' : `${etaMin(o.nearestKm)} min away · ${o.drivers} free`}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="fare-block">
            <div className="fare-block-head">
              <span className="field-label">Your fare</span>
              <span className="muted small">Drivers can accept it or send their own price.</span>
            </div>
            {option && <FareStepper value={fare} onChange={setFare} suggested={option.fare} minFare={option.minFare} maxFare={option.maxFare} />}
          </div>

          <button
            className="btn btn-primary btn-block"
            disabled={fare == null || !snap.passengers.some((p) => p.id === me.passengerId)}
            onClick={() => actions.requestRide(me.passengerId, sel.pickup, sel.dropoff, type, fare)}
          >
            Find a {VEHICLES[type].name} · PKR {fare}
          </button>
        </>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ waiting for offers
function OffersPanel({ graph, snap, request, actions }) {
  const now = useNow(500);
  const drivers = new Map(snap.drivers.map((d) => [d.id, d]));
  const secs = Math.floor((now - request.createdAt) / 1000);
  const offers = request.offers;

  return (
    <div className="panel">
      <div className="searching">
        <span className="radar" aria-hidden>
          <i />
          <i />
          <i />
        </span>
        <div>
          <h3>Waiting for a driver</h3>
          <p className="muted small">
            Request #{request.requestId} · {secs}s · nearby drivers are looking at your fare
          </p>
        </div>
      </div>
      <div className="req-summary">
        <div className="mono">
          {graph.name(request.pickup)} → {graph.name(request.dropoff)}
        </div>
        <div className="req-summary-nums">
          <VehicleTag type={request.type} />
          <span className="mono">{fmtKm(request.tripKm)}</span>
          <strong className="lime">You offered {fmtPkr(request.offeredFare)}</strong>
        </div>
      </div>

      <div className="panel-head">
        <h3>Offers</h3>
        <span className="chip">{offers.length} received</span>
      </div>
      {offers.length === 0 ? (
        <p className="empty">Waiting for drivers to respond…</p>
      ) : (
        <ul className="offers">
          {offers.map((o) => {
            const d = drivers.get(o.driverId);
            if (!d) return null;
            const diff = o.fare - request.offeredFare;
            return (
              <Appear as="li" key={o.driverId} className="offer" from={{ x: 30, opacity: 0 }}>
                <Avatar name={d.name} />
                <div className="offer-who">
                  <strong>{d.name}</strong>
                  <span className="small">{d.rank} · {d.points} points</span>
                  <span className="muted small">
                    {d.model} · {d.plate}
                  </span>
                  <span className="mono small muted">
                    {fmtKm(o.distKm)} away · {etaMin(o.distKm)} min
                  </span>
                </div>
                <div className="offer-fare">
                  <strong>{fmtPkr(o.fare)}</strong>
                  <span className={`mono small ${diff > 0 ? 'orange' : 'lime'}`}>
                    {diff === 0 ? 'your price' : `${diff > 0 ? '+' : '−'}${Math.abs(diff)}`}
                  </span>
                </div>
                <div className="offer-actions">
                  <button className="btn btn-primary btn-small" onClick={() => actions.acceptOffer(request.requestId, o.driverId)}>
                    Accept
                  </button>
                  <button className="btn btn-text" onClick={() => actions.declineOffer(request.requestId, o.driverId)}>
                    Decline
                  </button>
                </div>
              </Appear>
            );
          })}
        </ul>
      )}
      <button className="btn btn-ghost" onClick={() => actions.cancelRequest(request.requestId)}>
        Cancel request
      </button>
    </div>
  );
}

// ------------------------------------------------------------------ ride in progress
const STATUS_STEP = { to_pickup: 0, at_pickup: 1, in_trip: 2 };

function RideStatus({ graph, snap, ride, actions, cancellation }) {
  const now = useNow(250);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const d = snap.drivers.find((x) => x.id === ride.driverId);
  const prog = legProgress(ride, now);
  const leftKm = (ride.status === 'to_pickup' ? ride.pickupDistKm : ride.tripDistKm) * (1 - prog);
  const reached = prog >= 1;
  const headline =
    ride.status === 'to_pickup'
      ? reached
        ? `${d.name} has reached ${graph.name(ride.pickup)}`
        : `${d.name} is on the way`
      : ride.status === 'at_pickup'
        ? `${d.name} is waiting at the pickup`
        : reached
          ? `You have arrived at ${graph.name(ride.dropoff)}`
          : `On the way to ${graph.name(ride.dropoff)}`;

  const cancelRide = async () => {
    setCancelling(true);
    try {
      await actions.cancelRide(ride.rideId, ride.passengerId);
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="panel">
      <div className="panel-head">
        <h3>{headline}</h3>
        <span className="chip">Ride #{ride.rideId}</span>
      </div>
      {ride.status !== 'in_trip' && (
        <div className="ride-cancellation">
          <div className="req-decide">
            {confirmCancel ? (
              <>
                <button type="button" className="btn btn-orange" disabled={cancelling} onClick={cancelRide}>
                  {cancelling ? 'Cancelling…' : 'Confirm cancellation'}
                </button>
                <button type="button" className="btn btn-ghost" disabled={cancelling} onClick={() => setConfirmCancel(false)}>
                  Keep ride
                </button>
              </>
            ) : (
              <button type="button" className="btn btn-orange" aria-describedby="ride-cancellation-policy" onClick={() => setConfirmCancel(true)}>
                Cancel ride
              </button>
            )}
          </div>
          <p id="ride-cancellation-policy" className="small muted">
            Cancelling {cancellation.graceSeconds} seconds or more after a driver is assigned deducts {cancellation.ratingDeduction} points from your rating.
          </p>
        </div>
      )}
      <div className="driver-card">
        <Avatar name={d.name} tone="lime" />
        <div>
          <strong>{d.name}</strong>
          <div className="muted small">
            {d.model} · <span className="plate">{d.plate}</span>
          </div>
          <div className="mono small muted">{d.phone}</div>
        </div>
        <div className="right offer-fare">
          <strong>{fmtPkr(ride.fare)}</strong>
          <VehicleTag type={ride.type} />
        </div>
      </div>
      <Steps steps={['Driver on the way', 'Driver arrived at pickup', 'On trip', 'Dropped off']} current={STATUS_STEP[ride.status]} />
      {ride.status !== 'at_pickup' && (
        <ProgressBar
          value={prog}
          label={reached ? 'arrived' : `${fmtKm(leftKm)} left · ~${etaMin(leftKm)} min`}
        />
      )}
      <div className="mono small muted">{graph.routeToString(ride.route)}</div>
      <RideMessages rideId={ride.rideId} role="passenger" participantId={ride.passengerId} contact={d} />
    </div>
  );
}

function Receipt({ graph, snap, ride, onDone, onReview }) {
  const d = snap.drivers.find((x) => x.id === ride.driverId);
  return (
    <div className="panel receipt">
      <span className="receipt-check" aria-hidden>
        ✓
      </span>
      <h3>You have arrived</h3>
      <p className="muted">
        {graph.name(ride.pickup)} → {graph.name(ride.dropoff)} with {d?.name}
      </p>
      <dl className="receipt-lines">
        <div>
          <dt>Vehicle</dt>
          <dd>
            <VehicleTag type={ride.type} />
          </dd>
        </div>
        <div>
          <dt>Distance</dt>
          <dd className="mono">{fmtKm(ride.tripDistKm)}</dd>
        </div>
        <div>
          <dt>Paid</dt>
          <dd className="lime big">{fmtPkr(ride.fare)}</dd>
        </div>
      </dl>
      <p className="mono small muted">Ride #{ride.rideId} was pushed onto the history stack.</p>
      {ride.requiresDriverRating && !ride.driverReview ? (
        <button type="button" className="btn btn-primary btn-block" onClick={onReview}>Rate driver to book again</button>
      ) : (
        <button type="button" className="btn btn-primary btn-block" onClick={onDone}>Book another ride</button>
      )}
    </div>
  );
}

function DriverReviewDialog({ ride, limit, actions, onClose }) {
  const dialog = useRef(null);
  const [stars, setStars] = useState('');
  const [comment, setComment] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => { if (element.open) element.close(); };
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await actions.reviewDriver(ride.rideId, ride.passengerId, Number(stars), comment.trim());
      if (res?.ok) onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <dialog className="panel driver-review-dialog" aria-labelledby="driver-review-title" ref={dialog} onCancel={(e) => {
      e.preventDefault();
      if (!saving) onClose();
    }}>
      <form className="passenger-review-form" onSubmit={submit}>
        <h3 id="driver-review-title">Rate {ride.driverName || 'your driver'}</h3>
        {ride.requiresDriverRating && <p className="small muted">A star rating is required before you can book your next ride.</p>}
        <label className="field">
          <span>Rating</span>
          <select value={stars} onChange={(e) => setStars(e.target.value)} required autoFocus>
            <option value="">Choose stars</option>
            {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} / 5</option>)}
          </select>
        </label>
        <label className="field">
          <span>Comment (optional)</span>
          <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={3} maxLength={limit} />
        </label>
        <div className="req-decide">
          <button className="btn btn-primary" disabled={!stars || saving}>Submit review</button>
          <button type="button" className="btn btn-ghost" disabled={saving} onClick={onClose}>Review later</button>
        </div>
      </form>
    </dialog>
  );
}

// ------------------------------------------------------------------ page
export default function RidePage() {
  const { graph, snap, me, actions, ridePolicy } = useSystem();
  const [sel, setSel] = useState({ pickup: graph.map.defaultPickup, dropoff: graph.map.defaultDropoff });
  const [pickTarget, setPickTarget] = useState('pickup');
  const mountedAt = useRef(Date.now());
  const [dismissed, setDismissed] = useState(null);
  const [reviewRideId, setReviewRideId] = useState(null);
  const [deferredReviews, setDeferredReviews] = useState([]);

  const request = snap.pending.find((r) => r.passengerId === me.passengerId) || null;
  const ride = snap.active.find((r) => r.passengerId === me.passengerId) || null;
  const history = snap.history.filter((r) => r.passengerId === me.passengerId);
  const requiredReview = history.find((r) => r.requiresDriverRating && !r.driverReview);
  const lastDone = history.find((r) => r.completedAt > mountedAt.current && r.rideId !== dismissed);
  const receipt = !request && !ride ? requiredReview || lastDone : null;
  const reviewRide = reviewRideId == null
    ? (receipt && !deferredReviews.includes(receipt.rideId) ? receipt : null)
    : history.find((r) => r.rideId === reviewRideId);

  const [quoteResult, setQuoteResult] = useState(null);
  const quote = quoteResult?.pickup === sel.pickup && quoteResult?.dropoff === sel.dropoff
    ? quoteResult.data
    : null;
  useEffect(() => {
    let active = true;
    if (request || ride || sel.pickup === sel.dropoff) {
      setQuoteResult(null);
      return;
    }
    actions.fetchQuote(sel.pickup, sel.dropoff).then((q) => {
      if (active) setQuoteResult({ pickup: sel.pickup, dropoff: sel.dropoff, data: q });
    });
    return () => {
      active = false;
    };
  }, [sel.pickup, sel.dropoff, snap, request, ride, actions]);
  const passenger = snap.passengers.find((p) => p.id === me.passengerId);
  const reviews = snap.history.filter((r) => r.passengerId === passenger?.id && r.passengerReview);

  const onNodeClick =
    request || ride
      ? undefined
      : (id) => {
          setSel((s) => ({ ...s, [pickTarget]: id }));
          setPickTarget((t) => (t === 'pickup' ? 'dropoff' : 'pickup'));
        };

  const focus = request || ride || receipt;
  return (
    <div className="app-page">
      <PageHead
        eyebrow="Passenger App"
        title={`Salam, ${passenger?.name ?? 'rider'}.`}
        lede="Choose your area, the vehicle you want and the fare you are willing to pay. Nearby drivers answer with offers."
      />
      <div className="app-grid">
        <div className="app-side">
          {ride ? (
            <RideStatus key={ride.rideId} graph={graph} snap={snap} ride={ride} actions={actions} cancellation={ridePolicy.cancellation} />
          ) : request ? (
            <OffersPanel graph={graph} snap={snap} request={request} actions={actions} />
          ) : receipt ? (
            <Receipt
              graph={graph}
              snap={snap}
              ride={receipt}
              onDone={() => setDismissed(receipt.rideId)}
              onReview={() => setReviewRideId(receipt.rideId)}
            />
          ) : (
            <BookingForm
              graph={graph}
              snap={snap}
              me={me}
              actions={actions}
              sel={sel}
              setSel={setSel}
              pickTarget={pickTarget}
              setPickTarget={setPickTarget}
              quote={quote}
            />
          )}
          {passenger && (
            <div className="mini-stats">
              <div>
                <span>Rides</span>
                <strong>{passenger.rides}</strong>
              </div>
              <div>
                <span>Spent</span>
                <strong>{fmtPkr(passenger.spent)}</strong>
              </div>
              <div>
                <span>Rating</span>
                <strong>{passenger.rating.toFixed(1)}/5</strong>
              </div>
            </div>
          )}
          {reviews.length > 0 && (
            <section className="panel" aria-label="Driver feedback">
              <h3>Driver feedback</h3>
              <ul className="passenger-feedback">
                {reviews.map((r) => (
                  <li key={r.rideId}>
                    <strong>{r.driverName} ({r.passengerReview.stars}/5)</strong>
                    <p className="review-comment">{r.passengerReview.comment}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {history.length > 0 && (
            <section className="panel" aria-label="Ride history">
              <h3>Ride history</h3>
              <ul className="passenger-feedback">
                {history.map((t) => (
                  <li key={t.rideId}>
                    <strong>{graph.name(t.pickup)} to {graph.name(t.dropoff)}</strong>
                    <p className="small muted">{t.driverName} · {fmtPkr(t.fare)}</p>
                    {t.driverReview ? (
                      <p className="review-comment">Your rating {t.driverReview.stars}/5 {t.driverReview.comment}</p>
                    ) : (
                      <button type="button" className="btn btn-ghost" onClick={() => setReviewRideId(t.rideId)}>Rate driver</button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {reviewRide && !reviewRide.driverReview && (
            <DriverReviewDialog key={reviewRide.rideId} ride={reviewRide} limit={ridePolicy.reviewCommentLimit} actions={actions} onClose={() => {
              setDeferredReviews((ids) => [...ids, reviewRide.rideId]);
              setReviewRideId(null);
            }} />
          )}
        </div>
        <div className="map-wrap sticky">
          <CityMap
            graph={graph}
            snap={snap}
            preview={focus ? focus.route : quote?.path}
            focusRide={ride}
            pickup={focus ? focus.pickup : sel.pickup}
            dropoff={focus ? focus.dropoff : sel.dropoff}
            driverFilter={(d) =>
              ride ? d.id === ride.driverId : request ? d.type === request.type && d.online : d.online && d.available
            }
            onNodeClick={onNodeClick}
            pickTarget={onNodeClick ? pickTarget : null}
          />
        </div>
      </div>
    </div>
  );
}
