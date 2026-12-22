#pragma once
#include <utility>
#include <vector>

// Binary min-heap of (key, value) pairs.
// Used by Dijkstra (key = distance) and by driver matching (key = distance to pickup).
class MinHeap {
public:
    struct Item { double key; int value; };

private:
    std::vector<Item> a;

    void siftUp(int i) {
        while (i > 0) {
            int p = (i - 1) / 2;
            if (a[p].key <= a[i].key) break;
            std::swap(a[p], a[i]);
            i = p;
        }
    }
    void siftDown(int i) {
        int n = static_cast<int>(a.size());
        while (true) {
            int l = 2 * i + 1, r = 2 * i + 2, s = i;
            if (l < n && a[l].key < a[s].key) s = l;
            if (r < n && a[r].key < a[s].key) s = r;
            if (s == i) break;
            std::swap(a[s], a[i]);
            i = s;
        }
    }

public:
    void push(double key, int value) {     // O(log n)
        a.push_back({key, value});
        siftUp(static_cast<int>(a.size()) - 1);
    }
    Item pop() {                           // O(log n)
        Item top = a[0];
        a[0] = a.back();
        a.pop_back();
        if (!a.empty()) siftDown(0);
        return top;
    }
    bool empty() const { return a.empty(); }
    int size() const { return static_cast<int>(a.size()); }
    const std::vector<Item>& toArray() const { return a; }
};
