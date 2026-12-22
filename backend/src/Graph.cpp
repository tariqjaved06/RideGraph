#include "Graph.h"
#include "MinHeap.h"

#include <algorithm>
#include <cctype>
#include <iomanip>
#include <iostream>
#include <limits>
#include <sstream>

const double Graph::INF = std::numeric_limits<double>::infinity();

int Graph::addLocation(const std::string& name) {
    names.push_back(name);
    adj.emplace_back();
    return size() - 1;
}

void Graph::addRoad(int u, int v, double km) {
    adj[u].push_back({v, km});
    adj[v].push_back({u, km});
}

static std::string lower(std::string s) {
    std::transform(s.begin(), s.end(), s.begin(),
                   [](unsigned char c) { return std::tolower(c); });
    return s;
}

int Graph::findLocation(const std::string& name) const {
    std::string key = lower(name);
    for (int i = 0; i < size(); ++i)
        if (lower(names[i]) == key) return i;
    return -1;
}

// Dijkstra with a binary heap and lazy deletion: O((V + E) log V)
void Graph::dijkstra(int src, std::vector<double>& dist, std::vector<int>& parent) const {
    dist.assign(size(), INF);
    parent.assign(size(), -1);
    dist[src] = 0;

    MinHeap pq;
    pq.push(0, src);
    while (!pq.empty()) {
        MinHeap::Item cur = pq.pop();
        int u = cur.value;
        if (cur.key > dist[u]) continue;           // stale entry
        for (const Edge& e : adj[u]) {
            double nd = dist[u] + e.km;
            if (nd < dist[e.to]) {
                dist[e.to] = nd;
                parent[e.to] = u;
                pq.push(nd, e.to);
            }
        }
    }
}

Graph::PathResult Graph::shortestPath(int src, int dst) const {
    std::vector<double> dist;
    std::vector<int> parent;
    dijkstra(src, dist, parent);
    if (dist[dst] == INF) return {INF, {}};

    std::vector<int> path;
    for (int v = dst; v != -1; v = parent[v]) path.push_back(v);
    std::reverse(path.begin(), path.end());
    return {dist[dst], path};
}

std::string Graph::routeToString(const std::vector<int>& path) const {
    std::ostringstream out;
    for (size_t i = 0; i < path.size(); ++i) {
        if (i) out << " -> ";
        out << names[path[i]];
    }
    return out.str();
}

void Graph::printLocations() const {
    for (int i = 0; i < size(); ++i)
        std::cout << "  [" << std::setw(2) << i << "] " << names[i] << "\n";
}

void Graph::printMap() const {
    for (int i = 0; i < size(); ++i) {
        std::cout << "  " << names[i] << ":";
        for (const Edge& e : adj[i])
            std::cout << "  " << names[e.to] << " (" << e.km << " km)";
        std::cout << "\n";
    }
}
