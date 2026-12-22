import { VEHICLES, fareStep } from '../engine/vehicles.js';

export function PageHead({ eyebrow, title, lede, children }) {
  return (
    <div className="page-head">
      <p className="eyebrow">{eyebrow}</p>
      <h1>{title}</h1>
      {lede && <p className="lede">{lede}</p>}
      {children}
    </div>
  );
}

export function CnicField({ value, onChange }) {
  return (
    <label className="field">
      <span>CNIC</span>
      <input value={value} onChange={onChange} inputMode="numeric" placeholder="12345-1234567-1" maxLength={15} required autoComplete="off" />
    </label>
  );
}

export function VehicleTag({ type }) {
  const v = VEHICLES[type];
  return (
    <span className={`vtag v-${v.key}`}>
      <span aria-hidden>{v.icon}</span> {v.name}
    </span>
  );
}

// Fare picker: − / + buttons, big number and a slider limited to the allowed window.
export function FareStepper({ value, onChange, suggested, minFare, maxFare, compact }) {
  const clamp = (v) => Math.min(maxFare, Math.max(minFare, v));
  return (
    <div className={`fare-stepper${compact ? ' compact' : ''}`}>
      <div className="fare-row">
        <button type="button" className="step-btn" onClick={() => onChange(clamp(value - fareStep))} aria-label={`Lower fare by ${fareStep}`}>
          −
        </button>
        <div className="fare-value">
          <span>PKR</span>
          <strong>{value.toLocaleString('en-US')}</strong>
        </div>
        <button type="button" className="step-btn" onClick={() => onChange(clamp(value + fareStep))} aria-label={`Raise fare by ${fareStep}`}>
          +
        </button>
      </div>
      {!compact && (
        <>
          <input
            type="range"
            min={minFare}
            max={maxFare}
            step={fareStep}
            value={value}
            onChange={(e) => onChange(Number(e.target.value))}
            aria-label="Fare"
          />
          <div className="fare-scale mono">
            <span>PKR {minFare}</span>
            <button type="button" className="link" onClick={() => onChange(suggested)}>
              recommended {suggested}
            </button>
            <span>PKR {maxFare}</span>
          </div>
        </>
      )}
    </div>
  );
}

// Vertical progress steps; `current` is the index of the active step.
export function Steps({ steps, current }) {
  return (
    <ol className="steps">
      {steps.map((s, i) => (
        <li key={s} className={i < current ? 'done' : i === current ? 'current' : ''}>
          <span className="step-dot">{i < current ? '✓' : i + 1}</span>
          {s}
        </li>
      ))}
    </ol>
  );
}

export function ProgressBar({ value, label }) {
  return (
    <div className="progress">
      <div className="progress-track">
        <span style={{ width: `${Math.round(value * 100)}%` }} />
      </div>
      {label && <span className="mono muted small">{label}</span>}
    </div>
  );
}

export function Avatar({ name, tone }) {
  return <span className={`avatar${tone ? ` tone-${tone}` : ''}`}>{name[0]}</span>;
}

export function LocationSelect({ graph, value, onChange, label, highlight, onFocus }) {
  return (
    <label className={`field${highlight ? ' is-target' : ''}`} onClick={onFocus}>
      <span>{label}</span>
      <select value={value ?? ''} onChange={(e) => onChange(Number(e.target.value))}>
        {graph.names
          .map((n, i) => [n, i])
          .sort((a, b) => a[0].localeCompare(b[0], 'en', { numeric: true }))
          .map(([n, i]) => (
            <option key={n} value={i}>
              {n}
            </option>
          ))}
      </select>
    </label>
  );
}
