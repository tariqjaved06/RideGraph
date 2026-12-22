# Intelligent Ride Management System (Islamabad)

C++17 console backend for a DSA course project. All core data structures are
implemented by hand (no STL containers for the DSA parts, except `std::vector`
as the backing array in the heap and graph).

## Build and run

    make            # builds ./ride_system
    make demo       # scripted walkthrough of the whole flow
    ./ride_system   # interactive menu

Requires g++ with C++17 support.

Seed data (42 locations, 72 roads, 24 auto-generated drivers, 16 passengers,
3 open requests) lives in `include/SeedData.h`. The HTTP server exposes the map and ride data
to the web frontend and saves registrations and ride state to `data/state.json`.

## Menu

Passenger: fare quote, book a ride (vehicle type + your fare), accept a
driver's counter-offer, cancel. Driver: nearby requests (nearest first), offer
a fare, accept at the passenger's fare, arrived at pickup, start trip,
complete ride. Dispatcher: pending queue, active rides, history, auto-match. Admin: remove a driver (20) or passenger (21); refused while they have a ride or pending request.

## Flow

1. Map is loaded as a weighted graph (places = nodes, roads = km).
2. The passenger picks pickup, drop-off and vehicle type. Dijkstra gives the
   trip distance; recommended fare = base + per-km x distance (per vehicle).
   The passenger offers 70%-200% of it and the request is enqueued (FIFO).
3. A driver lists requests for their vehicle type: Dijkstra from the driver,
   each request pushed into a min-heap keyed by distance to its pickup, popped
   nearest first.
4. The driver accepts at the passenger's fare, or sends a counter-offer that
   the passenger may accept. The request is unlinked from the queue
   (`removeIf`) and the ride is stored in the active-rides hash map.
5. Driver: arrived at pickup -> start trip -> complete ride.
6. On completion the driver moves to the drop-off point, becomes available,
   earns the fare, and the ride is pushed onto the history stack.
7. Dispatcher auto-match: FIFO; the nearest free driver of the right type
   (Dijkstra + min-heap) takes the front request; if none, it stays in front.
## Data structures

| Structure              | File                  | Used for                          | Cost            |
|------------------------|-----------------------|-----------------------------------|-----------------|
| Graph (adjacency list) | include/Graph.h       | Islamabad road network            | O(V+E) space    |
| Dijkstra               | src/Graph.cpp         | shortest routes and distances     | O((V+E) log V)  |
| Binary min-heap        | include/MinHeap.h     | Dijkstra queue, nearest driver    | O(log n) ops    |
| Linked-list queue      | include/Queue.h       | pending ride requests             | O(1) ops        |
| Linked-list stack      | include/Stack.h       | ride history (latest first)       | O(1) ops        |
| Hash map (chaining)    | include/HashMap.h     | drivers, passengers, active rides | O(1) average    |

## Layout

    include/   headers (templates, class declarations, SeedData.h)
    src/       Graph.cpp, RideManager.cpp, main.cpp
    Makefile

Distances in `include/SeedData.h` are approximate.

## Ideas to extend

- Driver ratings and a max-heap to prefer higher-rated drivers on ties.
- A* search with straight-line distance as heuristic.
