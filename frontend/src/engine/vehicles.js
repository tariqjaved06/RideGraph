// Populated by the backend bootstrap response before the app renders.
export const VEHICLES = [];
export let fareStep;

export function setVehicleConfig(boot) {
  VEHICLES.splice(0, VEHICLES.length, ...boot.vehicles);
  fareStep = boot.fareStep;
}
