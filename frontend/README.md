# RideGraph / ISB — web frontend

React interface for the C++ ride management API in `../backend`. Build the backend before starting Vite.

    npm install
    npm run dev       # http://localhost:5173
    npm run build     # production build in dist/

Stack: React 19 + Vite, GSAP (ScrollTrigger, MotionPathPlugin, `@gsap/react`),
Lenis smooth scroll driven by the GSAP ticker (`src/lenis.js`).

## Layout

    src/engine/api.js         backend HTTP requests
    src/engine/Graph.js       map data for rendering
    src/engine/vehicles.js    backend vehicle and fare settings
    src/store.jsx             API state, actions and hash router
    src/pages/                 HomePage, RidePage, DriverPage, JoinPage, DispatchPage
    src/components/            CityMap, RoadmapFlow, Hero, Structures, ...

## Simulation

Only the passenger you pick on **Book a ride** and the driver you pick on
**Driver app** are controlled by you. Nothing is generated automatically: the
city starts with 3 open requests, and new ones appear only when you book a ride
or press a "Simulate request" button. Bots only react to you: bot drivers answer
your request with offers and drive the rides you give them; bot passengers accept
or decline your fare offers. A kilometre takes 0.65 s of
simulated driving, and a ride can only be marked "arrived" or "completed" once
the car has reached that point on the map.
