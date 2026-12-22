# Intelligent Ride Management System (Islamabad)

DSA course project: a ride-hailing system for Islamabad and Rawalpindi, built on
hand-written data structures.

    ride-management-system/
    ├── backend/    C++17 console app: the data structures and ride logic
    └── frontend/   React web app (GSAP + Lenis) that displays data from the C++ HTTP API

## Backend (C++)

    cd backend
    make            # builds ./ride_system  (needs g++ with C++17)
    make demo       # scripted walkthrough
    ./ride_system   # interactive menu

## Frontend (React)

    cd frontend
    npm install
    npm run dev     # http://localhost:5173

The C++ API supplies the road network, routes, fare quotes, fare limits and ride records.
Passenger and driver registrations are saved by the backend in `backend/data/state.json`.
`npm run dev` starts the compiled backend on port 8081 if it is not already running.

On Windows, build from the project root with MinGW-w64 g++ available on PATH.

    $sources = (Get-ChildItem backend/src/*.cpp).FullName
    g++ -std=c++17 -O2 -static -Ibackend/include @sources -o backend/ride_system.exe -lws2_32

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
