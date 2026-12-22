let estimatedMinutesPerKm;

export function setEstimateConfig(boot) {
  estimatedMinutesPerKm = boot.estimatedMinutesPerKm;
}

export const fmtKm = (km) => `${Number(km.toFixed(1))} km`;
export const fmtPkr = (fare) => `PKR ${Math.round(fare).toLocaleString('en-US')}`;
export const etaMin = (km) => Math.max(1, Math.round(km * estimatedMinutesPerKm));
