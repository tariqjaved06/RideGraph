#pragma once
#include <vector>

// Hash table with separate chaining, int keys. Average O(1) put/get/remove.
// Used for drivers, passengers and active rides.
template <typename V>
class HashMap {
    struct Node { int key; V value; Node* next; };
    std::vector<Node*> buckets;
    int count = 0;

    int index(int key, int cap) const { return ((key % cap) + cap) % cap; }

    void rehash() {
        int newCap = static_cast<int>(buckets.size()) * 2;
        std::vector<Node*> nb(newCap, nullptr);
        for (Node* head : buckets) {
            while (head) {
                Node* next = head->next;
                int i = index(head->key, newCap);
                head->next = nb[i];
                nb[i] = head;
                head = next;
            }
        }
        buckets.swap(nb);
    }

public:
    explicit HashMap(int cap = 16) : buckets(cap, nullptr) {}
    HashMap(const HashMap&) = delete;
    HashMap& operator=(const HashMap&) = delete;
    ~HashMap() {
        for (Node* head : buckets)
            while (head) { Node* n = head; head = head->next; delete n; }
    }

    void put(int key, const V& value) {
        if (V* existing = get(key)) { *existing = value; return; }
        if (count + 1 > static_cast<int>(buckets.size()) * 3 / 4) rehash();
        int i = index(key, static_cast<int>(buckets.size()));
        buckets[i] = new Node{key, value, buckets[i]};
        ++count;
    }

    V* get(int key) {
        for (Node* n = buckets[index(key, static_cast<int>(buckets.size()))]; n; n = n->next)
            if (n->key == key) return &n->value;
        return nullptr;
    }
    const V* get(int key) const {
        for (Node* n = buckets[index(key, static_cast<int>(buckets.size()))]; n; n = n->next)
            if (n->key == key) return &n->value;
        return nullptr;
    }

    bool remove(int key) {
        int i = index(key, static_cast<int>(buckets.size()));
        Node* prev = nullptr;
        for (Node* n = buckets[i]; n; prev = n, n = n->next) {
            if (n->key == key) {
                if (prev) prev->next = n->next; else buckets[i] = n->next;
                delete n;
                --count;
                return true;
            }
        }
        return false;
    }

    int size() const { return count; }

    void clear(int cap = 16) {
        for (Node* head : buckets)
            while (head) { Node* n = head; head = head->next; delete n; }
        buckets.assign(cap, nullptr);
        count = 0;
    }

    std::vector<std::vector<int>> bucketLoads() const {
        std::vector<std::vector<int>> out;
        out.reserve(buckets.size());
        for (Node* head : buckets) {
            std::vector<int> keys;
            for (Node* n = head; n; n = n->next) keys.push_back(n->key);
            out.push_back(std::move(keys));
        }
        return out;
    }

    template <typename F>
    void forEach(F f) {
        for (Node* head : buckets)
            for (Node* n = head; n; n = n->next) f(n->key, n->value);
    }
    template <typename F>
    void forEach(F f) const {
        for (Node* head : buckets)
            for (Node* n = head; n; n = n->next) f(n->key, n->value);
    }
};
