import { useMemo, useState } from 'react';
import { navigate, useSystem } from '../store.jsx';
import { VEHICLES } from '../engine/vehicles.js';
import CityMap from '../components/CityMap.jsx';
import { CnicField, LocationSelect, PageHead } from '../components/ui.jsx';

const makeEmpty = (location) => ({ name: '', phone: '', cnic: '', type: 2, model: VEHICLES[2]?.models[0] ?? '', plate: '', location });
const registrationMapState = { drivers: [], active: [] };

function PassengerRegistration({ actions }) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [cnic, setCnic] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      const id = await actions.addPassenger(name.trim(), phone.trim(), cnic.trim());
      if (id) {
        actions.setMe({ passengerId: id });
        navigate('/passenger');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="panel join-form" onSubmit={submit}>
      <h3>Passenger details</h3>
      <label className="field"><span>Full name</span><input value={name} onChange={(e) => setName(e.target.value)} required /></label>
      <label className="field"><span>Phone</span><input value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" /></label>
      <CnicField value={cnic} onChange={(e) => setCnic(e.target.value)} />
      <button className="btn btn-primary" disabled={saving || !name.trim() || !cnic.trim()}>Register passenger</button>
    </form>
  );
}

export default function JoinPage() {
  const { graph, actions } = useSystem();
  const [f, setF] = useState(() => makeEmpty(graph.map.defaultDriverLocation));
  const [newDriver, setNewDriver] = useState(null);
  const [role, setRole] = useState('driver');
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const errors = useMemo(() => {
    const e = {};
    if (f.name.trim().length < 2) e.name = 'Enter the driver’s name';
    if (!/^0\d{3}-?\d{7}$/.test(f.phone.trim())) e.phone = 'Format: 0300-1234567';
    if (!/^[A-Z]{2,4}-\d{2,4}$/i.test(f.plate.trim())) e.plate = 'Format: ICT-1234';
    if (!f.model.trim()) e.model = 'Enter the vehicle model';
    if (!/^(?:\d{13}|\d{5}-\d{7}-\d)$/.test(f.cnic.trim())) e.cnic = 'Enter a 13-digit CNIC';
    return e;
  }, [f]);
  const [touched, setTouched] = useState(false);
  const valid = Object.keys(errors).length === 0;

  const submit = async (e) => {
    e.preventDefault();
    setTouched(true);
    if (!valid || saving) return;
    setSaving(true);
    try {
      const res = await actions.addDriver({
        name: f.name.trim(),
        phone: f.phone.trim(),
        cnic: f.cnic.trim(),
        type: f.type,
        model: f.model.trim(),
        plate: f.plate.trim().toUpperCase(),
        location: f.location,
      });
      if (res?.ok) {
        setNewDriver(res.state?.drivers?.find((d) => d.id === res.id) ?? null);
        setF(makeEmpty(graph.map.defaultDriverLocation));
        setTouched(false);
      }
    } finally {
      setSaving(false);
    }
  };

  const err = (k) => touched && errors[k] && <span className="field-error">{errors[k]}</span>;

  return (
    <div className="app-page">
      <PageHead
        eyebrow="Registration"
        title="Join RideGraph"
      />
      <div className="registration-roles" aria-label="Registration type">
        <button type="button" className="btn btn-ghost" aria-pressed={role === 'driver'} onClick={() => setRole('driver')}>Join as driver</button>
        <button type="button" className="btn btn-ghost" aria-pressed={role === 'passenger'} onClick={() => setRole('passenger')}>Join as passenger</button>
      </div>
      {role === 'passenger' ? <PassengerRegistration actions={actions} /> : <>
      <div className="app-grid">
        <div className="app-side">
          {newDriver ? (
            <div className="panel receipt">
              <span className="receipt-check" aria-hidden>
                ✓
              </span>
              <h3>{newDriver.name} is on the road</h3>
              <p className="muted">
                Driver #{newDriver.id} · {newDriver.model} · <span className="plate">{newDriver.plate}</span>
              </p>
              <p className="mono small muted">drivers.put({newDriver.id}, …) · online at {graph.name(newDriver.location)}</p>
              <button
                className="btn btn-primary btn-block"
                onClick={() => {
                  actions.setMe({ driverId: newDriver.id });
                  navigate('/drive');
                }}
              >
                Open the driver app as {newDriver.name}
              </button>
              <button className="btn btn-ghost btn-block" onClick={() => setNewDriver(null)}>
                Add another driver
              </button>
            </div>
          ) : (
            <form className="panel join-form" onSubmit={submit} noValidate>
              <div className="panel-head">
                <h3>Driver details</h3>
                <span className="muted mono">addDriver()</span>
              </div>
              <div className="two">
                <label className="field">
                  <span>Full name</span>
                  <input value={f.name} onChange={set('name')} placeholder="e.g. Shoaib Akhtar" />
                  {err('name')}
                </label>
                <label className="field">
                  <span>Phone</span>
                  <input value={f.phone} onChange={set('phone')} placeholder="0300-1234567" inputMode="tel" />
                  {err('phone')}
                </label>
              </div>
              <CnicField value={f.cnic} onChange={set('cnic')} />
              {err('cnic')}

              <span className="field-label">Vehicle type</span>
              <div className="vehicle-grid">
                {VEHICLES.map((v, t) => (
                  <button
                    type="button"
                    key={v.key}
                    className={`vehicle-opt v-${v.key}${f.type === t ? ' is-on' : ''}`}
                    onClick={() => setF({ ...f, type: t, model: v.models[0] })}
                  >
                    <span className="vehicle-emoji" aria-hidden>
                      {v.icon}
                    </span>
                    <span className="vo-name">{v.name}</span>
                    <span className="vo-meta mono">
                      {v.base} + {v.perKm}/km
                    </span>
                  </button>
                ))}
              </div>

              <div className="two">
                <label className="field">
                  <span>Model</span>
                  <input list="models" value={f.model} onChange={set('model')} />
                  <datalist id="models">
                    {VEHICLES[f.type].models.map((m) => (
                      <option key={m} value={m} />
                    ))}
                  </datalist>
                  {err('model')}
                </label>
                <label className="field">
                  <span>Number plate</span>
                  <input value={f.plate} onChange={set('plate')} placeholder="ICT-1234" style={{ textTransform: 'uppercase' }} />
                  {err('plate')}
                </label>
              </div>

              <LocationSelect graph={graph} label="Starting location (or tap the map)" value={f.location} onChange={(v) => setF({ ...f, location: v })} />

              <button className="btn btn-primary btn-block" type="submit" disabled={saving}>
                Register driver
              </button>
            </form>
          )}
        </div>

        <div className="map-wrap sticky">
          <CityMap
            graph={graph}
            snap={registrationMapState}
            pickup={newDriver?.location ?? f.location}
            onNodeClick={newDriver ? undefined : (id) => setF({ ...f, location: id })}
          />
          {!newDriver && <div className="map-note mono">Tap a location to set where the new driver starts</div>}
        </div>
      </div>

      </>}
    </div>
  );
}
