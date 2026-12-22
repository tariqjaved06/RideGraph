import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Graph } from "./engine/Graph.js";
import { setVehicleConfig } from "./engine/vehicles.js";
import { fmtPkr, setEstimateConfig } from "./engine/format.js";
import { api } from "./engine/api.js";

const SystemContext = createContext(null);

function normalizeSnap(raw) {
  if (!raw) return null;
  if (raw.lastHeap && Array.isArray(raw.lastHeap.dist)) {
    return {
      ...raw,
      lastHeap: {
        ...raw.lastHeap,
        dist: raw.lastHeap.dist.map((d) => (d == null ? Infinity : d)),
      },
    };
  }
  return raw;
}

function buildGraphFromBootstrap(boot) {
  return new Graph(boot.places, boot.roads, boot.map);
}

// One RideManager (running in the C++ backend) for the whole app.
// Pages read `snap` and call `actions`, which persist through the C++ HTTP API.
export function SystemProvider({ children }) {
  const [graph, setGraph] = useState(null);
  const [snap, setSnap] = useState(null);
  const [bootError, setBootError] = useState(null);
  const [ridePolicy, setRidePolicy] = useState(null);
  const [me, setMeState] = useState({ passengerId: null, driverId: null });
  const [toast, setToast] = useState(null);

  const meRef = useRef(me);
  meRef.current = me;
  const snapRef = useRef(snap);
  snapRef.current = snap;
  const tickInFlight = useRef(false);

  const notify = useCallback(
    (text, tone = "info") => setToast({ text, tone, key: Math.random() }),
    [],
  );

  const loadBootstrap = useCallback(async () => {
    setBootError(null);
    try {
      const boot = await api.bootstrap();
      if (!boot.map || !Number.isFinite(boot.fareStep)) {
        throw new Error("The backend is missing the current map and fare configuration");
      }
      if (!boot.cancellationPolicy || !Number.isFinite(boot.driverCancelPoints)) {
        throw new Error("Restart the app with the updated C++ backend to load driver ranks");
      }
      const nextGraph = buildGraphFromBootstrap(boot);
      setMeState({
        passengerId: boot.state.passengers[0]?.id ?? null,
        driverId: boot.state.drivers[0]?.id ?? null,
      });
      setVehicleConfig(boot);
      setEstimateConfig(boot);
      setRidePolicy({ cancellation: boot.cancellationPolicy, reviewCommentLimit: boot.reviewCommentLimit, driverCancelPoints: boot.driverCancelPoints });
      setGraph(nextGraph);
      setSnap(normalizeSnap(boot.state));
    } catch (err) {
      setBootError(err?.message || "Could not reach C++ backend on port 8081");
    }
  }, []);

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap]);

  // Simulation clock: C++ backend ticks bots once a second and persists state changes.
  useEffect(() => {
    if (!graph) return;
    const id = setInterval(async () => {
      if (tickInFlight.current) return;
      tickInFlight.current = true;
      try {
        const res = await api.post("/api/tick", {
          now: Date.now(),
          mePassengerId: meRef.current.passengerId,
          meDriverId: meRef.current.driverId,
        });
        if (res.state) setSnap(normalizeSnap(res.state));
        const curSnap = res.state || snapRef.current;
        const pname = (pid) =>
          curSnap?.passengers?.find((p) => p.id === pid)?.name ?? "?";
        const dname = (did) =>
          curSnap?.drivers?.find((d) => d.id === did)?.name ?? "?";
        for (const e of res.events || []) {
          if (e.kind === "offer-accepted") {
            notify(
              `${pname(e.ride.passengerId)} accepted your fare of ${fmtPkr(e.ride.fare)} — head to the pickup`,
              "ok",
            );
          }
          if (e.kind === "offer-declined")
            notify("The passenger declined your fare", "err");
          if (e.kind === "offer")
            notify(`New fare offer from ${dname(e.driverId)}`, "info");
        }
      } catch {
        // Ignore transient poll errors during server restarts.
      } finally {
        tickInFlight.current = false;
      }
    }, 1000);
    return () => clearInterval(id);
  }, [graph, notify]);

  const callApi = useCallback(
    async (path, body, okText) => {
      try {
        const res = await api.post(path, body);
        if (res.state) setSnap(normalizeSnap(res.state));
        if (res.ok === false) notify(res.error || "Request failed", "err");
        else if (okText)
          notify(typeof okText === "function" ? okText(res) : okText, "ok");
        return res;
      } catch (err) {
        notify(err?.message || "Backend error", "err");
        return { ok: false, error: err?.message || "Backend error" };
      }
    },
    [notify],
  );

  const actions = useMemo(
    () => ({
      setMe: (patch) => setMeState((m) => ({ ...m, ...patch })),
      fetchQuote: async (pickup, dropoff) => {
        if (pickup === dropoff || pickup == null || dropoff == null)
          return null;
        try {
          const res = await api.quote(pickup, dropoff);
          return res.quote || null;
        } catch {
          return null;
        }
      },
      fetchDriverRequests: async (driverId) => {
        if (driverId == null) return [];
        try {
          const res = await api.driverRequests(driverId);
          return Array.isArray(res.requests) ? res.requests : null;
        } catch {
          return null;
        }
      },
      requestRide: (passengerId, pickup, dropoff, type, fare) =>
        callApi(
          "/api/requests",
          { passengerId, pickup, dropoff, type, fare, now: Date.now() },
          (r) => `Request #${r.id} sent to nearby drivers`,
        ),
      cancelRequest: (requestId) =>
        callApi("/api/requests/cancel", { requestId }, "Request cancelled"),
      cancelRide: (rideId, passengerId) =>
        callApi("/api/rides/cancel", { rideId, passengerId }, (res) =>
          res.penalized ? "Ride cancelled. Your passenger rating was reduced." : "Ride cancelled.",
        ),
      reviewPassenger: (rideId, driverId, stars, comment) =>
        callApi("/api/rides/review-passenger", { rideId, driverId, stars, comment }, "Passenger review saved"),
      reviewDriver: (rideId, passengerId, stars, comment) =>
        callApi("/api/rides/review-driver", { rideId, passengerId, stars, comment }, "Driver review saved"),
      cancelDriverRide: (rideId, driverId) =>
        callApi("/api/rides/cancel-driver", { rideId, driverId }, (res) =>
          res.state?.blockedDrivers?.some((d) => d.id === driverId)
            ? "Ride cancelled. This driver account has been blocked."
            : "Ride cancelled. Points were deducted from the driver profile.",
        ),
      setDriverCnic: (driverId, cnic) =>
        callApi("/api/drivers/cnic", { driverId, cnic }, "CNIC saved"),
      acceptOffer: (requestId, driverId) =>
        callApi(
          "/api/requests/accept-offer",
          { requestId, driverId, now: Date.now() },
          (r) => {
            const ride = r.state?.active?.find((x) => x.rideId === r.rideId);
            const dname =
              r.state?.drivers?.find((d) => d.id === ride?.driverId)?.name ??
              "Driver";
            return `${dname} is on the way`;
          },
        ),
      declineOffer: (requestId, driverId) =>
        callApi("/api/requests/decline-offer", { requestId, driverId }),
      offerFare: (driverId, requestId, fare) =>
        callApi(
          "/api/requests/offer",
          { driverId, requestId, fare, now: Date.now() },
          "Fare sent — waiting for the passenger",
        ),
      acceptRequest: (driverId, requestId) =>
        callApi(
          "/api/requests/accept",
          { driverId, requestId, now: Date.now() },
          "Ride accepted — drive to the pickup point",
        ),
      arrive: (rideId) =>
        callApi(
          "/api/rides/arrive",
          { rideId, now: Date.now() },
          "Marked as arrived at pickup",
        ),
      startTrip: (rideId) =>
        callApi(
          "/api/rides/start",
          { rideId, now: Date.now() },
          "Trip started",
        ),
      complete: (rideId) =>
        callApi("/api/rides/complete", { rideId, now: Date.now() }, (r) => {
          const ride = r.state?.history?.[0];
          return ride
            ? `Ride #${ride.rideId} completed. Earnings added to your wallet.`
            : "Ride completed";
        }),
      setOnline: (driverId, online) =>
        callApi("/api/drivers/online", { driverId, online }),
      addDriver: (info) =>
        callApi(
          "/api/drivers",
          info,
          (r) => `Welcome aboard! Driver #${r.id} is online`,
        ),
      removeDriver: async (driverId) => {
        const name =
          snapRef.current?.drivers?.find((d) => d.id === driverId)?.name ??
          "driver";
        const res = await callApi(
          "/api/drivers/remove",
          { driverId },
          `Driver ${name} removed`,
        );
        if (res.ok && meRef.current.driverId === driverId) {
          const next = res.state?.drivers?.[0];
          if (next) setMeState((m) => ({ ...m, driverId: next.id }));
        }
        return res;
      },
      removePassenger: async (passengerId) => {
        const name =
          snapRef.current?.passengers?.find((p) => p.id === passengerId)
            ?.name ?? "passenger";
        const res = await callApi(
          "/api/passengers/remove",
          { passengerId },
          `Passenger ${name} removed`,
        );
        if (res.ok && meRef.current.passengerId === passengerId) {
          const next = res.state?.passengers?.[0];
          if (next) setMeState((m) => ({ ...m, passengerId: next.id }));
        }
        return res;
      },
      addPassenger: async (name, phone, cnic) => {
        const res = await callApi(
          "/api/passengers",
          { name, phone, cnic },
          (r) => `Passenger #${r.id} ${name} registered`,
        );
        return res.ok ? res.id : null;
      },
      spawnRequest: (type) =>
        callApi(
          "/api/spawn-request",
          {
            now: Date.now(),
            mePassengerId: meRef.current.passengerId,
            type: type ?? null,
          },
          "A new ride request came in",
        ),
      autoDispatch: async () => {
        const res = await callApi("/api/dispatch", {
          now: Date.now(),
          excludeDriverId: meRef.current.driverId,
        });
        if (res.ok !== false) {
          notify(
            res.assigned
              ? `${res.assigned} request(s) dispatched to the nearest drivers`
              : "No free driver for the request at the front of the queue",
            res.assigned ? "ok" : "err",
          );
        }
        return res;
      },
      reset: () =>
        callApi(
          "/api/reset",
          { now: Date.now() },
          "City reset to seed data (C++ backend)",
        ),
    }),
    [callApi, notify],
  );

  if (!graph || !snap) {
    return (
      <div
        className="app-page"
        style={{ padding: "4rem 2rem", textAlign: "center" }}
      >
        {bootError ? (
          <div className="panel" style={{ maxWidth: 480, margin: "0 auto" }}>
            <h3>C++ Backend Not Reachable</h3>
            <p className="muted small" style={{ margin: "0.75rem 0 1.25rem" }}>
              {bootError}. Start the C++ server with{" "}
              <code>backend/ride_system.exe --server</code> and retry.
            </p>
            <button className="btn btn-primary" onClick={loadBootstrap}>
              Retry connection
            </button>
          </div>
        ) : (
          <p className="muted mono">Connecting to C++ RideManager backend…</p>
        )}
      </div>
    );
  }

  const value = { graph, snap, me, actions, toast, ridePolicy };
  return (
    <SystemContext.Provider value={value}>{children}</SystemContext.Provider>
  );
}

export const useSystem = () => useContext(SystemContext);

// Re-render every `ms` — for progress bars and countdowns.
export function useNow(ms = 250) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

// Minimal hash router for the app pages.
export function useRoute() {
  const read = () =>
    (window.location.hash.replace(/^#/, "") || "/").split("?")[0];
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const on = () => setRoute(read());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return route;
}

export const navigate = (path) => {
  window.location.hash = path;
};
