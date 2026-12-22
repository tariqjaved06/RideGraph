<div align="center">

# RideGraph

A ride-management system for Islamabad and Rawalpindi built around hand-written C++ data structures.

<sub>C++17 · React · Vite · DSA semester project</sub>

</div>

## At a glance

| Area | Details |
| --- | --- |
| Routing and fares | Find the shortest road route, then calculate vehicle-specific fare quotes. |
| Dispatch | Match pending requests to the closest eligible driver in FIFO order. |
| Ride lifecycle | Track requests, negotiations, active rides, and completed trips through the console or web UI. |

## Quick start

Build the C++ backend before starting the React development server. Use a C++17 compiler and the Node.js version supported by the frontend dependencies.

### Windows with MinGW-w64

From the repository root:

```powershell
$sources = (Get-ChildItem backend/src/*.cpp).FullName
g++ -std=c++17 -O2 -static -Ibackend/include @sources -o backend/ride_system.exe -lws2_32
cd frontend
npm ci
npm run dev
```

### Linux

From the repository root:

```sh
make -C backend
cd frontend
npm ci
npm run dev
```

Open the local URL printed by Vite. The Vite server starts the compiled C++ API on port 8081 when needed and proxies API requests to it. Local ride state is stored in `backend/data/state.json`.

For the Windows console walkthrough, run `.\backend\ride_system.exe --demo` from the repository root. On Linux, run `make -C backend demo`.

[Backend documentation](backend/README.md) · [Frontend documentation](frontend/README.md)

## What it does

- **42 locations, 72 roads** (Islamabad sectors, Blue Area, Faizabad, Saddar,
  Bahria Town, the airport, ...).
- **24 drivers and 16 passengers are generated automatically** with a seeded
  random generator; 3 requests are already waiting at start.
- **4 vehicle types** with their own fares: Bike, Rickshaw, Economy Car, Comfort AC
  (fare = base + per-km × Dijkstra distance, rounded to 10 PKR).
- **Passenger:** chooses pickup and drop-off, vehicle and the fare they will pay
  (70%–200% of the recommended fare), then picks a driver's offer.
- **Driver:** sees requests for their vehicle nearest first, accepts at the
  passenger's fare or sends a counter-offer, then arrives → starts trip →
  completes the ride at the destination.
- **Dispatcher:** auto-matches the queue in FIFO order to the nearest free driver.

## Web pages

| Page | URL | |
|------|-----|---|
| Home | `#/` | hero, scroll-driven road map of the ride flow, vehicle types |
| Passenger App | `#/passenger` | passenger registration, booking, fare offers, ride status, cancellation and feedback |
| Driver app | `#/drive` | nearby requests, fare decision, accept, arrive / start / complete |
| Join | `#/join` | driver and passenger registration |
| Dispatch | `#/dispatch` | live city map, queue, active rides, history, operation trace, structure inspector |
| Admin | `#/admin` | every driver and passenger: search, filter, sort, CSV export, full details, remove |

## Data structures

| Structure | File | Used for | Cost |
|-----------|------|----------|------|
| Graph (adjacency list) | backend/include/Graph.h | road network | O(V+E) space |
| Dijkstra | backend/src/Graph.cpp | routes, distances, fares | O((V+E) log V) |
| Binary min-heap | backend/include/MinHeap.h | Dijkstra queue, nearest driver / nearest requests | O(log n) |
| Linked-list queue | backend/include/Queue.h | pending requests (FIFO, cancel = removeIf) | O(1) / O(n) |
| Linked-list stack | backend/include/Stack.h | ride history, latest first | O(1) |
| Hash map (chaining) | backend/include/HashMap.h | drivers, passengers, active rides | O(1) average |
