import { getLenis } from '../lenis.js';

export default function Footer() {
  return (
    <footer className="footer">
      <div className="footer-big">
        RideGraph<span>/ISB</span>
      </div>
      <div className="footer-row">
        <p>
          Intelligent Ride Management System — DSA course project. The C++17 backend (Graph, Dijkstra, MinHeap, Queue,
          Stack, HashMap) is mirrored in JavaScript so this React app runs the same algorithms.
        </p>
        <nav className="footer-links">
          <a href="#/passenger">Passenger App</a>
          <a href="#/drive">Driver app</a>
          <a href="#/join">Join</a>
          <a href="#/admin">Admin &amp; Dispatch</a>
        </nav>
        <button className="btn btn-ghost" onClick={() => getLenis()?.scrollTo(0)}>
          Back to top ↑
        </button>
      </div>
    </footer>
  );
}
