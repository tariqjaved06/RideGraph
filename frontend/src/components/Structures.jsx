import { useRef } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { fmtKm } from '../engine/format.js';

function Card({ ds, file, cost, title, children, wide }) {
  return (
    <article className={`ds-card ds-${ds}${wide ? ' wide' : ''}`}>
      <header>
        <span className="chip">{ds}</span>
        <span className="mono muted">{file}</span>
      </header>
      <h3>{title}</h3>
      <div className="ds-viz">{children}</div>
      <footer className="mono">{cost}</footer>
    </article>
  );
}

function LinkedList({ items, headLabel, tailLabel }) {
  return (
    <div className="ll">
      <span className="ll-ptr">{headLabel}</span>
      {items.length === 0 && <span className="ll-null">null</span>}
      {items.map((it, i) => (
        <span className="ll-node" key={i}>
          <span className="ll-box">{it}</span>
          <span className="ll-arrow">→</span>
        </span>
      ))}
      {items.length > 0 && <span className="ll-null">null</span>}
      {tailLabel && items.length > 0 && <span className="ll-tail">{tailLabel} = #{items.length}</span>}
    </div>
  );
}

export default function Structures({ graph, snap }) {
  const root = useRef(null);

  useGSAP(
    () => {
      gsap.from('.st-head > *', {
        y: 40,
        opacity: 0,
        stagger: 0.1,
        duration: 1,
        ease: 'power3.out',
        scrollTrigger: { trigger: root.current, start: 'top 75%' },
      });
      gsap.utils.toArray('.ds-card').forEach((card, i) => {
        gsap.from(card, {
          y: 80,
          opacity: 0,
          rotateX: -12,
          transformPerspective: 900,
          duration: 1,
          delay: (i % 3) * 0.08,
          ease: 'power3.out',
          scrollTrigger: { trigger: card, start: 'top 90%' },
        });
      });
    },
    { scope: root },
  );

  const dijkstra = snap.lastHeap ?? graph.map.distancePreview;
  const order = (dijkstra?.dist ?? [])
    .map((d, i) => ({ i, d }))
    .filter(({ d }) => Number.isFinite(d))
    .sort((a, b) => a.d - b.d);
  const maxDist = order.at(-1)?.d ?? 0;

  const heap = snap.lastHeap?.heapArray ?? [];
  const dname = (id) => snap.drivers.find((d) => d.id === id)?.name ?? '?';
  const degrees = graph.adj.map((l, i) => ({ i, deg: l.length })).sort((a, b) => b.deg - a.deg);

  return (
    <section className="structures" id="structures" ref={root}>
      <div className="st-head">
        <p className="eyebrow">Under the hood</p>
        <h2>Six structures, inspected live.</h2>
        <p className="lede">
          These views read the real state of the engine. Book, accept and dispatch rides on the other pages, then come back and see what changed.
        </p>
      </div>

      <div className="ds-grid">
        <Card ds="Graph" file="backend/include/Graph.h" cost="Adjacency list · O(V + E) space" title="Road network">
          <div className="deg-list">
            {degrees.slice(0, 7).map(({ i, deg }) => (
              <div key={i} className="deg-row">
                <span className="mono">{graph.name(i)}</span>
                <span className="deg-edges">
                  {graph.adj[i].map((e) => (
                    <em key={e.to}>
                      {graph.name(e.to)} <b>{e.km}</b>
                    </em>
                  ))}
                </span>
              </div>
            ))}
          </div>
          <p className="muted small">
            {graph.size()} vertices · {graph.edges().length} undirected edges · top 7 by degree
          </p>
        </Card>

        <Card
          ds="Dijkstra"
          file="backend/src/Graph.cpp"
          cost="Binary heap + lazy deletion · O((V + E) log V)"
          title={dijkstra ? `Shortest distances from ${graph.name(dijkstra.pickup)}` : 'Shortest distances'}
          wide
        >
          <div className="bars">
            {order.slice(0, 18).map(({ i, d }) => (
              <div className="bar-row" key={i}>
                <span className="mono">{graph.name(i)}</span>
                <span className="bar">
                  <span style={{ width: `${maxDist ? (d / maxDist) * 100 : 0}%` }} />
                </span>
                <span className="mono muted">{d === 0 ? 'source' : fmtKm(d)}</span>
              </div>
            ))}
          </div>
        </Card>

        <Card ds="MinHeap" file="backend/include/MinHeap.h" cost="push / pop · O(log n)" title="Last driver heap">
          {heap.length === 0 ? (
            <p className="empty">Run auto-dispatch to fill the heap with free drivers keyed by distance.</p>
          ) : (
            <>
              <div className="heap">
                {heap.map((h, idx) => (
                  <div key={idx} className={`heap-cell${idx === 0 ? ' is-root' : ''}`}>
                    <span className="mono muted">[{idx}]</span>
                    <strong>{dname(h.value)}</strong>
                    <span className="mono">{fmtKm(h.key)}</span>
                  </div>
                ))}
              </div>
              <p className="muted small">
                Index 0 is the root — the minimum. pop() returned it:{' '}
                <b className="lime">{dname(snap.lastHeap.chosen)}</b> for a pickup at {graph.name(snap.lastHeap.pickup)}.
              </p>
            </>
          )}
        </Card>

        <Card ds="Queue" file="backend/include/Queue.h" cost="enqueue / dequeue · O(1)" title="Pending requests (linked list)">
          <LinkedList items={snap.pending.map((r) => `R${r.requestId}`)} headLabel="head →" tailLabel="tail" />
          <p className="muted small">{snap.pending.length} node{snap.pending.length === 1 ? '' : 's'} · front is served first</p>
        </Card>

        <Card ds="Stack" file="backend/include/Stack.h" cost="push / pop · O(1)" title="Ride history (linked list)">
          <LinkedList items={snap.history.slice(0, 10).map((r) => `#${r.rideId}`)} headLabel="top →" />
          <p className="muted small">{snap.history.length} node{snap.history.length === 1 ? '' : 's'} · latest ride on top</p>
        </Card>

        <Card ds="HashMap" file="backend/include/HashMap.h" cost="put / get / remove · O(1) avg" title="Buckets (separate chaining)">
          {[
            ['drivers', snap.buckets.drivers],
            ['activeRides', snap.buckets.activeRides],
          ].map(([name, buckets]) => (
            <div key={name} className="buckets-block">
              <span className="mono muted small">
                {name} · {buckets.length} buckets · load {(buckets.flat().length / buckets.length).toFixed(2)}
              </span>
              <div className="buckets">
                {buckets.map((keys, b) => (
                  <span key={b} className={`bucket${keys.length ? ' full' : ''}`} title={`bucket ${b}`}>
                    {keys.join(',')}
                  </span>
                ))}
              </div>
            </div>
          ))}
          <p className="muted small">index = key mod capacity · rehash ×2 above 0.75 load</p>
        </Card>
      </div>
    </section>
  );
}
