#pragma once
#include <string>
#include <vector>

#include "Graph.h"
#include "HashMap.h"
#include "Json.h"
#include "MinHeap.h"
#include "Models.h"
#include "Queue.h"
#include "Stack.h"

// Core backend: ties the graph, queue, heap, hash maps and stack together.
//
// Passenger side
//   requestRide()      -> validated, priced, enqueued in the pending Queue (FIFO)
//   acceptOffer()      -> passenger takes a driver's counter-offer
//   cancelRequest()    -> unlinks the request from the middle of the Queue
// Driver side
//   printRequestsFor() -> Dijkstra from the driver + MinHeap: nearest requests first
//   acceptRequest()    -> driver accepts at the passenger's fare
//   offerFare()        -> driver proposes a different fare
//   arriveAtPickup() / startTrip() / completeRide()
// Dispatcher
//   processPending()   -> auto-match: Dijkstra + MinHeap picks the nearest free driver
//   completeRide()     -> moves the Ride from activeRides (HashMap) to history (Stack)
class RideManager {
public:
    static constexpr long long MS_PER_KM = 650;     // web simulation speed per km

    struct OpEntry {
        int id;
        std::string ds;
        std::string op;
        std::string text;
    };

    struct HeapSnapshot {
        bool valid = false;
        int pickup = -1;
        int type = 0;
        int chosen = -1;
        std::vector<double> dist;
        std::vector<MinHeap::Item> heapArray;
    };

    explicit RideManager(const Graph& g) : graph(g) {}

    int addPassenger(const std::string& name, const std::string& phone = "",
                     const std::string& cnic = "", std::string* errOut = nullptr);
    int addDriver(const std::string& name, VehicleType type, const std::string& model,
                  const std::string& plate, int location, const std::string& phone = "",
                  bool joined = false, std::string* errOut = nullptr, const std::string& cnic = "");
    bool setDriverCnic(int driverId, const std::string& cnic, std::string* errOut);

    // ----- admin -----
    bool removeDriver(int driverId, std::string* errOut = nullptr);        // only when not on a ride
    bool removePassenger(int passengerId, std::string* errOut = nullptr);  // only with no open request or ride
    bool setDriverOnline(int driverId, bool online);

    // ----- passenger -----
    // Returns the request id, or -1 if input is invalid / no route / fare out of range.
    int requestRide(int passengerId, int pickup, int dropoff, VehicleType type, double offeredFare,
                    long long nowMs = 0, std::string* errOut = nullptr, bool requiresDriverRating = false);
    bool cancelRequest(int requestId);
    bool cancelRide(int rideId, int passengerId, bool& penalized, std::string* errOut);
    bool cancelDriverRide(int rideId, int driverId, std::string* errOut);
    int acceptOffer(int requestId, int driverId, long long nowMs = 0, std::string* errOut = nullptr);
    bool declineOffer(int requestId, int driverId);

    // ----- driver -----
    void printRequestsFor(int driverId) const;
    bool offerFare(int driverId, int requestId, double fare, long long nowMs = 0, std::string* errOut = nullptr);
    int acceptRequest(int driverId, int requestId, long long nowMs = 0, std::string* errOut = nullptr);
    bool arriveAtPickup(int rideId, long long nowMs = 0, std::string* errOut = nullptr);
    bool startTrip(int rideId, long long nowMs = 0, std::string* errOut = nullptr);
    bool completeRide(int rideId, long long nowMs = 0, std::string* errOut = nullptr);
    bool reviewPassenger(int rideId, int driverId, int stars, const std::string& comment, std::string* errOut);
    bool reviewDriver(int rideId, int passengerId, int stars, const std::string& comment, std::string* errOut);

    // ----- dispatcher -----
    // Assigns pending requests (FIFO) to the nearest free driver of the right vehicle
    // type, at the passenger's offered fare. Returns the number assigned.
    int processPending(long long nowMs = 0, int excludeDriverId = -1, std::vector<int>* createdRideIds = nullptr);

    void printQuote(int pickup, int dropoff) const;
    void printDrivers() const;
    void printPassengers() const;
    void printPending() const;
    void printActiveRides() const;
    void printHistory() const;

    // ----- web API & persistence -----
    void trace(const std::string& ds, const std::string& op, const std::string& text);
    void clearOps();
    const Ride* getActiveRide(int rideId) const { return activeRides.get(rideId); }
    std::string passengerName(int passengerId) const;
    std::string driverName(int driverId) const;

    Json quoteJson(int pickup, int dropoff) const;
    Json requestsForDriverJson(int driverId) const;
    Json rideMessages(int rideId, const std::string& role, int participantId) const;
    Json sendRideMessage(int rideId, const std::string& role, int participantId,
                         const std::string& text, const std::string& stateFile);
    Json tickSimulation(long long nowMs, int mePassengerId, int meDriverId, bool& changed);
    int spawnBotRequest(long long nowMs, int mePassengerId, int preferType, std::string* errOut = nullptr);
    Json bootstrapJson() const;
    Json snapshotJson(bool includePrivate = false) const;
    bool saveToFile(const std::string& path) const;
    bool loadFromFile(const std::string& path);
    void resetToSeed(long long nowMs = 0);

private:
    struct Match { int driverId; double distKm; };
    bool findNearestDriverConst(int pickup, VehicleType type, Match& out) const;
    bool findNearestDriver(int pickup, VehicleType type, Match& out, int excludeDriverId = -1);
    bool fareInRange(double suggested, double fare) const;
    int createRide(int requestId, int driverId, double fare, long long nowMs, std::string* errOut = nullptr);
    bool legDone(const Ride& r, long long nowMs) const;
    bool validateDriverCnic(const std::string& cnic, int driverId, std::string* errOut) const;
    void updateDriverPoints(int driverId, int delta);
    void printRide(const Ride& r) const;
    std::string fmtKm(double km) const;

    const Graph& graph;
    HashMap<Driver> drivers;
    HashMap<Passenger> passengers;
    HashMap<Ride> activeRides;
    Queue<RideRequest> pending;
    Stack<Ride> history;
    std::vector<Driver> blockedDrivers;

    std::vector<OpEntry> ops;
    int opSeq = 1;
    HeapSnapshot lastHeap;

    int nextPassengerId = 1;
    int nextDriverId = 1;
    int nextRequestId = 1;
    int nextRideId = 1;
};
