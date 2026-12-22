#pragma once
#include <string>
#include <vector>

// Weighted undirected graph (adjacency list): nodes = Islamabad locations,
// edges = roads with distance in km. Shortest paths via Dijkstra + MinHeap.
class Graph {
public:
    struct Edge { int to; double km; };
    struct PathResult {
        double km;                 // total distance, INF if unreachable
        std::vector<int> path;     // node ids from source to target (empty if unreachable)
    };

    static const double INF;

    int addLocation(const std::string& name);
    void addRoad(int u, int v, double km);

    int size() const { return static_cast<int>(names.size()); }
    bool valid(int id) const { return id >= 0 && id < size(); }
    const std::string& name(int id) const { return names[id]; }
    int findLocation(const std::string& name) const;   // case-insensitive, -1 if missing

    void dijkstra(int src, std::vector<double>& dist, std::vector<int>& parent) const;
    PathResult shortestPath(int src, int dst) const;

    std::string routeToString(const std::vector<int>& path) const;
    void printLocations() const;
    void printMap() const;

    const std::vector<std::string>& getNames() const { return names; }
    const std::vector<std::vector<Edge>>& getAdj() const { return adj; }

private:
    std::vector<std::string> names;
    std::vector<std::vector<Edge>> adj;
};
