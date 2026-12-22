async function request(path, options = {}) {
  const res = await fetch(path, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok && !data.error) {
    throw new Error(`HTTP ${res.status}`);
  }
  return data;
}

export const api = {
  bootstrap: () => request("/api/bootstrap"),
  state: () => request("/api/state"),
  quote: (pickup, dropoff) =>
    request(
      `/api/quote?pickup=${encodeURIComponent(pickup)}&dropoff=${encodeURIComponent(dropoff)}`,
    ),
  driverRequests: (driverId) =>
    request(`/api/driver-requests?driverId=${encodeURIComponent(driverId)}`),
  rideMessages: (participant) =>
    request(`/api/rides/messages?${new URLSearchParams(participant)}`, {
      headers: { "X-RideGraph-Chat": "1" },
    }),
  sendRideMessage: (participant, text) =>
    request("/api/rides/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-RideGraph-Chat": "1" },
      body: JSON.stringify({ ...participant, text }),
    }),
  post: (path, body = {}) =>
    request(path, {
      method: "POST",
      body: JSON.stringify(body),
    }),
};
