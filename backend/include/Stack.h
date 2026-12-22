#pragma once
// LIFO stack built on a singly linked list. Used for ride history (latest on top).
template <typename T>
class Stack {
    struct Node { T data; Node* next; };
    Node* topNode = nullptr;
    int count = 0;

public:
    Stack() = default;
    Stack(const Stack&) = delete;
    Stack& operator=(const Stack&) = delete;
    ~Stack() { while (!empty()) pop(); }

    void push(const T& v) { topNode = new Node{v, topNode}; ++count; }
    void pop() {
        if (!topNode) return;
        Node* n = topNode;
        topNode = topNode->next;
        delete n;
        --count;
    }
    T& top() { return topNode->data; }
    bool empty() const { return topNode == nullptr; }
    int size() const { return count; }
    void clear() { while (!empty()) pop(); }

    template <typename F>
    T* findIf(F matches) {
        for (Node* n = topNode; n; n = n->next) {
            if (matches(n->data)) return &n->data;
        }
        return nullptr;
    }

    std::vector<T> toArray() const {
        std::vector<T> out;
        out.reserve(count);
        for (Node* n = topNode; n; n = n->next) out.push_back(n->data);
        return out;
    }

    template <typename F>
    void forEach(F f) const {              // top -> bottom
        for (Node* n = topNode; n; n = n->next) f(n->data);
    }
};
