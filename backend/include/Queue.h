#pragma once
// FIFO queue built on a singly linked list. Used for pending ride requests.
template <typename T>
class Queue {
    struct Node { T data; Node* next; };
    Node* head = nullptr;
    Node* tail = nullptr;
    int count = 0;

public:
    Queue() = default;
    Queue(const Queue&) = delete;
    Queue& operator=(const Queue&) = delete;
    ~Queue() { while (!empty()) dequeue(); }

    void enqueue(const T& v) {             // O(1)
        Node* n = new Node{v, nullptr};
        if (tail) tail->next = n; else head = n;
        tail = n;
        ++count;
    }
    void dequeue() {                       // O(1)
        if (!head) return;
        Node* n = head;
        head = head->next;
        if (!head) tail = nullptr;
        delete n;
        --count;
    }
    T& front() { return head->data; }
    bool empty() const { return head == nullptr; }
    int size() const { return count; }
    void clear() { while (!empty()) dequeue(); }

    // Unlinks the first element matching pred (e.g. a cancelled or accepted
    // request in the middle of the queue). O(n). Copies it to *out if given.
    template <typename P>
    bool removeIf(P pred, T* out = nullptr) {
        Node* prev = nullptr;
        for (Node* n = head; n; prev = n, n = n->next) {
            if (pred(n->data)) {
                if (out) *out = n->data;
                if (prev) prev->next = n->next; else head = n->next;
                if (tail == n) tail = prev;
                delete n;
                --count;
                return true;
            }
        }
        return false;
    }

    // Linear search, O(n). Returns nullptr if nothing matches.
    template <typename P>
    T* findIf(P pred) {
        for (Node* n = head; n; n = n->next)
            if (pred(n->data)) return &n->data;
        return nullptr;
    }

    template <typename F>
    void forEach(F f) const {              // front -> back
        for (Node* n = head; n; n = n->next) f(n->data);
    }
    template <typename F>
    void forEachMut(F f) {                 // front -> back, may modify
        for (Node* n = head; n; n = n->next) f(n->data);
    }
};
