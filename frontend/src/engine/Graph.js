// Renderable view of the road network returned by the backend.
export class Graph {
  constructor(places, roads, map) {
    this.names = places.map(({ name }) => name);
    this.pos = places.map(({ x, y }) => ({ x, y }));
    this.roads = roads;
    this.map = map;
    this.adj = places.map(() => []);
    for (const { u, v, km } of roads) {
      this.adj[u].push({ to: v, km });
      this.adj[v].push({ to: u, km });
    }
  }

  size() {
    return this.names.length;
  }
  name(id) {
    return this.names[id];
  }

  routeToString(path) {
    return path.map((id) => this.names[id]).join(' → ');
  }

  // Unique undirected edges, for drawing.
  edges() {
    return this.roads;
  }
}
