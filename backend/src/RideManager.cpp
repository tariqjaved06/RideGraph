#include "RideManager.h"
#include "SeedData.h"

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdlib>
#include <filesystem>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <sstream>
#include <unordered_map>

namespace {

long long serverTimeMs() {
    using namespace std::chrono;
    return duration_cast<milliseconds>(system_clock::now().time_since_epoch()).count();
}

std::string normalizeCnic(const std::string& input) {
    std::string digits;
    for (char ch : input) {
        if (ch >= '0' && ch <= '9') digits += ch;
        else if (ch != '-' && ch != ' ') return {};
    }
    return digits.size() == 13 ? digits : std::string{};
}

std::string maskedCnic(const std::string& cnic) {
    return cnic.empty() ? "" : "*****-****" + cnic.substr(9, 3) + "-" + cnic.substr(12);
}

bool isDemoCnic(const std::string& cnic) {
    return cnic.rfind("00000", 0) == 0 || cnic.rfind("6110099", 0) == 0 ||
        cnic.rfind("3740099", 0) == 0 || cnic.rfind("3520099", 0) == 0 ||
        cnic.rfind("4210099", 0) == 0;
}

std::string demoCnic(int id, bool passenger) {
    // Reserved app-only range, formatted like a Pakistani CNIC.
    static const char* prefixes[] = {"61100", "37400", "35200", "42100"};
    const long long serial = 9900000 + (id * 7919LL + 28416) % 100000;
    return std::string(prefixes[id % 4]) + "-" + std::to_string(serial) + (passenger ? "-2" : "-1");
}

const char* driverRank(int points) {
    if (points >= 700) return "Platinum";
    if (points >= 300) return "Gold";
    if (points > 100) return "Silver";
    return "Bronze";
}

bool reject(std::string* error, const char* message) {
    if (error) *error = message;
    return false;
}

bool canMatch(const Driver& d) {
    return d.available && d.online && !d.blocked && (!d.joined || !d.cnic.empty());
}

Json intVecToJson(const std::vector<int>& v) {
    Json arr = Json::array();
    for (int x : v) arr.push(Json(x));
    return arr;
}

std::vector<int> jsonToIntVec(const Json& j) {
    std::vector<int> out;
    for (const Json& el : j.asArray()) out.push_back(el.asInt());
    return out;
}

Json distancesToJson(const std::vector<double>& distances) {
    Json out = Json::array();
    for (double km : distances) {
        if (km == Graph::INF || !std::isfinite(km)) out.push(Json(nullptr));
        else out.push(Json(km));
    }
    return out;
}

Json driverToJson(const Driver& d) {
    Json o = Json::object();
    o.set("id", d.id);
    o.set("name", d.name);
    o.set("phone", d.phone);
    o.set("type", static_cast<int>(d.type));
    o.set("model", d.model);
    o.set("plate", d.plate);
    o.set("location", d.location);
    o.set("available", d.available);
    o.set("online", d.online);
    o.set("trips", d.trips);
    o.set("earnings", d.earnings);
    const double commission = std::round(d.earnings * DRIVER_COMMISSION_PERCENT) / 100.0;
    Json wallet = Json::object();
    wallet.set("gross", d.earnings);
    wallet.set("commission", commission);
    wallet.set("net", d.earnings - commission);
    wallet.set("commissionPercent", DRIVER_COMMISSION_PERCENT);
    o.set("wallet", std::move(wallet));
    o.set("joined", d.joined);
    o.set("cnicMasked", maskedCnic(d.cnic));
    if (d.cnic.empty() && !d.joined) o.set("demoCnic", demoCnic(d.id, false));
    o.set("points", d.points);
    o.set("rank", driverRank(d.points));
    o.set("strikes", d.strikes);
    o.set("blocked", d.blocked);
    o.set("reviewCount", d.reviewCount);
    o.set("rating", d.reviewCount ? Json(static_cast<double>(d.reviewStarsTotal) / d.reviewCount) : Json(nullptr));
    return o;
}

Json passengerToJson(const Passenger& p) {
    Json o = Json::object();
    o.set("id", p.id);
    o.set("name", p.name);
    o.set("phone", p.phone);
    o.set("rides", p.rides);
    o.set("spent", p.spent);
    o.set("lateCancellations", p.lateCancellations);
    o.set("cnicMasked", maskedCnic(p.cnic));
    if (p.cnic.empty()) o.set("demoCnic", demoCnic(p.id, true));
    return o;
}

Json offerToJson(const FareOffer& f) {
    Json o = Json::object();
    o.set("driverId", f.driverId);
    o.set("fare", f.fare);
    o.set("distKm", f.distKm);
    o.set("at", f.at);
    return o;
}

Json requestToJson(const RideRequest& r) {
    Json o = Json::object();
    o.set("requestId", r.requestId);
    o.set("passengerId", r.passengerId);
    o.set("pickup", r.pickup);
    o.set("dropoff", r.dropoff);
    o.set("type", static_cast<int>(r.type));
    o.set("tripKm", r.tripKm);
    o.set("route", intVecToJson(r.route));
    o.set("suggestedFare", r.suggestedFare);
    o.set("offeredFare", r.offeredFare);
    Json offers = Json::array();
    for (const FareOffer& f : r.offers) offers.push(offerToJson(f));
    o.set("offers", std::move(offers));
    o.set("declined", intVecToJson(r.declined));
    o.set("createdAt", r.createdAt);
    o.set("botOffers", r.botOffers);
    o.set("requiresDriverRating", r.requiresDriverRating);
    return o;
}

Json messagesToJson(const std::vector<RideMessage>& messages) {
    Json out = Json::array();
    for (const auto& message : messages) {
        Json item = Json::object();
        item.set("role", message.fromDriver ? "driver" : "passenger");
        item.set("text", message.text);
        item.set("sentAt", message.sentAt);
        out.push(std::move(item));
    }
    return out;
}

bool canMessage(const Ride* ride, const std::string& role, int participantId) {
    return ride && ((role == "driver" && ride->driverId == participantId) ||
                    (role == "passenger" && ride->passengerId == participantId));
}

Json messageError(const char* error) {
    Json out = Json::object();
    out.set("ok", false);
    out.set("error", error);
    return out;
}

Json rideToJson(const Ride& r, bool includeMessages = false) {
    Json o = Json::object();
    o.set("rideId", r.rideId);
    o.set("requestId", r.requestId);
    o.set("passengerId", r.passengerId);
    o.set("driverId", r.driverId);
    o.set("driverName", r.driverName);
    o.set("passengerName", r.passengerName);
    o.set("pickup", r.pickup);
    o.set("dropoff", r.dropoff);
    o.set("type", static_cast<int>(r.type));
    o.set("pickupDistKm", r.pickupDistKm);
    o.set("tripDistKm", r.tripDistKm);
    o.set("fare", r.fare);
    o.set("suggestedFare", r.suggestedFare);
    o.set("route", intVecToJson(r.route));
    o.set("approach", intVecToJson(r.approach));
    o.set("status", statusKey(r.status));
    o.set("legStart", r.legStart);
    o.set("legMs", r.legMs);
    o.set("createdAt", r.createdAt);
    o.set("arrivedAt", r.arrivedAt);
    o.set("completedAt", r.completedAt);
    o.set("assignedAt", r.assignedAt);
    o.set("requiresDriverRating", r.requiresDriverRating);
    if (includeMessages) o.set("messages", messagesToJson(r.messages));
    if (r.passengerReviewStars > 0) {
        Json review = Json::object();
        review.set("stars", r.passengerReviewStars);
        review.set("comment", r.passengerReviewComment);
        o.set("passengerReview", std::move(review));
    }
    if (r.driverReviewStars > 0) {
        Json review = Json::object();
        review.set("stars", r.driverReviewStars);
        review.set("comment", r.driverReviewComment);
        o.set("driverReview", std::move(review));
    }
    return o;
}

} // namespace

// ---------------------------------------------------------------- helpers

void RideManager::trace(const std::string& ds, const std::string& op, const std::string& text) {
    ops.insert(ops.begin(), OpEntry{opSeq++, ds, op, text});
    if (ops.size() > 120) ops.pop_back();
}

void RideManager::clearOps() {
    ops.clear();
}

std::string RideManager::passengerName(int passengerId) const {
    const Passenger* p = passengers.get(passengerId);
    return p ? p->name : "?";
}

std::string RideManager::driverName(int driverId) const {
    const Driver* d = drivers.get(driverId);
    return d ? d->name : "?";
}

std::string RideManager::fmtKm(double km) const {
    std::ostringstream oss;
    oss << std::fixed << std::setprecision(1) << km;
    std::string s = oss.str();
    if (s.size() > 2 && s.substr(s.size() - 2) == ".0") s.resize(s.size() - 2);
    return s + " km";
}

bool RideManager::legDone(const Ride& r, long long nowMs) const {
    if (r.legMs <= 0 || nowMs <= 0) return true;
    return nowMs >= r.legStart + r.legMs;
}

// ---------------------------------------------------------------- people

int RideManager::addPassenger(const std::string& name, const std::string& phone,
                              const std::string& cnic, std::string* errOut) {
    const std::string normalized = normalizeCnic(cnic);
    if (errOut && (normalized.empty() || isDemoCnic(normalized))) {
        reject(errOut, "Enter a 13-digit CNIC outside the demo range.");
        return -1;
    }
    bool duplicate = false;
    passengers.forEach([&](int, const Passenger& p) {
        if (!normalized.empty() && p.cnic == normalized) duplicate = true;
    });
    if (duplicate) {
        reject(errOut, "This CNIC is already registered as a passenger.");
        return -1;
    }
    int id = nextPassengerId++;
    Passenger p{id, name, 0, phone, 0.0};
    p.cnic = normalized;
    passengers.put(id, p);
    trace("HashMap", "put", "passengers[" + std::to_string(id) + "] = " + name);
    return id;
}

int RideManager::addDriver(const std::string& name, VehicleType type, const std::string& model,
                           const std::string& plate, int location, const std::string& phone,
                           bool joined, std::string* errOut, const std::string& cnic) {
    const std::string normalized = normalizeCnic(cnic);
    if (joined && !validateDriverCnic(normalized, -1, errOut)) return -1;
    if (!graph.valid(location)) {
        if (errOut) *errOut = "Invalid location.";
        return -1;
    }
    int tIdx = static_cast<int>(type);
    if (tIdx < 0 || tIdx >= VEHICLE_TYPES) {
        if (errOut) *errOut = "Unknown vehicle type.";
        return -1;
    }
    int id = nextDriverId++;
    Driver d{id, name, type, model, plate, location, true, 0, 0.0, phone, true, joined};
    d.cnic = normalized;
    drivers.put(id, d);
    trace("HashMap", "put",
          "drivers[" + std::to_string(id) + "] = " + name + " \xC2\xB7 " +
          vehicleInfo(type).name + " @ " + graph.name(location));
    return id;
}

bool RideManager::validateDriverCnic(const std::string& cnic, int driverId, std::string* errOut) const {
    if (cnic.empty() || isDemoCnic(cnic)) return reject(errOut, "Enter a 13-digit CNIC outside the demo range.");
    if (std::any_of(blockedDrivers.begin(), blockedDrivers.end(), [&](const Driver& d) { return d.cnic == cnic; }))
        return reject(errOut, "This CNIC cannot register as a driver.");
    bool duplicate = false;
    drivers.forEach([&](int id, const Driver& d) {
        if (id != driverId && d.cnic == cnic) duplicate = true;
    });
    return !duplicate || reject(errOut, "This CNIC is already registered as a driver.");
}

bool RideManager::setDriverCnic(int driverId, const std::string& cnic, std::string* errOut) {
    Driver* driver = drivers.get(driverId);
    if (!driver || driver->blocked) return reject(errOut, "Driver is unavailable.");
    if (!driver->cnic.empty()) return reject(errOut, "This driver already has a CNIC.");
    const std::string normalized = normalizeCnic(cnic);
    if (!validateDriverCnic(normalized, driverId, errOut)) return false;
    driver->cnic = normalized;
    return true;
}

void RideManager::updateDriverPoints(int driverId, int delta) {
    Driver* driver = drivers.get(driverId);
    if (!driver) return;
    if (!driver->blocked) {
        driver->points = std::clamp(driver->points + delta, 0, DRIVER_MAX_POINTS);
        if (delta < 0 && driver->points < 70 && ++driver->strikes >= DRIVER_BLOCK_STRIKES) {
            driver->blocked = true;
            driver->online = false;
        }
    }
    if (driver->blocked && driver->available) {
        blockedDrivers.push_back(*driver);
        removeDriver(driverId);
    }
}

// ---------------------------------------------------------------- admin

bool RideManager::removeDriver(int driverId, std::string* errOut) {
    const Driver* d = drivers.get(driverId);
    if (!d) {
        if (errOut) *errOut = "Unknown driver.";
        return false;
    }
    if (!d->available) {
        if (errOut) *errOut = d->name + " is on a ride \xE2\x80\x94 try after it ends.";
        return false;
    }
    std::string name = d->name;
    pending.forEachMut([&](RideRequest& r) {
        for (size_t i = 0; i < r.offers.size();) {
            if (r.offers[i].driverId == driverId) r.offers.erase(r.offers.begin() + i);
            else ++i;
        }
    });
    drivers.remove(driverId);
    trace("HashMap", "remove", "drivers[" + std::to_string(driverId) + "] \xC2\xB7 " + name);
    return true;
}

bool RideManager::removePassenger(int passengerId, std::string* errOut) {
    const Passenger* p = passengers.get(passengerId);
    if (!p) {
        if (errOut) *errOut = "Unknown passenger.";
        return false;
    }
    if (pending.findIf([&](const RideRequest& r) { return r.passengerId == passengerId; })) {
        if (errOut) *errOut = p->name + " has a pending request.";
        return false;
    }
    bool riding = false;
    activeRides.forEach([&](int, const Ride& r) { if (r.passengerId == passengerId) riding = true; });
    if (riding) {
        if (errOut) *errOut = p->name + " is on a ride.";
        return false;
    }
    std::string name = p->name;
    passengers.remove(passengerId);
    trace("HashMap", "remove", "passengers[" + std::to_string(passengerId) + "] \xC2\xB7 " + name);
    return true;
}

bool RideManager::setDriverOnline(int driverId, bool online) {
    Driver* d = drivers.get(driverId);
    if (!d || d->blocked) return false;
    d->online = online;
    return true;
}

// ---------------------------------------------------------------- passenger side

bool RideManager::fareInRange(double suggested, double fare) const {
    return fare >= minAllowedFare(suggested) && fare <= maxAllowedFare(suggested);
}

int RideManager::requestRide(int passengerId, int pickup, int dropoff, VehicleType type,
                             double offeredFare, long long nowMs, std::string* errOut, bool requiresDriverRating) {
    auto fail = [&](const std::string& msg) {
        if (errOut) *errOut = msg;
        else std::cout << "  " << msg << "\n";
        return -1;
    };

    if (!passengers.get(passengerId)) return fail("Unknown passenger.");
    if (requiresDriverRating && history.findIf([&](const Ride& ride) {
        return ride.passengerId == passengerId && ride.requiresDriverRating && !ride.driverReviewStars;
    })) return fail("Rate the driver from your completed ride before booking another ride.");
    if (!graph.valid(pickup) || !graph.valid(dropoff)) return fail("Invalid location.");
    if (pickup == dropoff) return fail("Pickup and drop-off are the same.");

    // One open request or ride per passenger.
    if (pending.findIf([&](const RideRequest& r) { return r.passengerId == passengerId; }))
        return fail("You already have a pending request.");
    bool riding = false;
    activeRides.forEach([&](int, const Ride& r) { if (r.passengerId == passengerId) riding = true; });
    if (riding) return fail("You are already on a ride.");

    Graph::PathResult trip = graph.shortestPath(pickup, dropoff);
    if (trip.km == Graph::INF) return fail("No road route between these locations.");

    double sug = suggestedFare(type, trip.km);
    double fare = roundFare(offeredFare);
    if (!fareInRange(sug, fare)) {
        std::ostringstream oss;
        oss << "Fare must be between PKR " << static_cast<long long>(minAllowedFare(sug))
            << " and PKR " << static_cast<long long>(maxAllowedFare(sug)) << ".";
        return fail(oss.str());
    }

    RideRequest req;
    req.requestId = nextRequestId++;
    req.passengerId = passengerId;
    req.pickup = pickup;
    req.dropoff = dropoff;
    req.type = type;
    req.tripKm = trip.km;
    req.suggestedFare = sug;
    req.offeredFare = fare;
    req.route = std::move(trip.path);
    req.createdAt = nowMs;
    req.requiresDriverRating = requiresDriverRating;
    req.botOffers = 0;

    pending.enqueue(req);
    trace("Queue", "enqueue",
          "Request #" + std::to_string(req.requestId) + " \xC2\xB7 " + passengerName(passengerId) +
          ", " + graph.name(pickup) + " \xE2\x86\x92 " + graph.name(dropoff) + " \xC2\xB7 " +
          vehicleInfo(type).name + " \xC2\xB7 PKR " + std::to_string(static_cast<long long>(fare)));
    return req.requestId;
}

bool RideManager::cancelRequest(int requestId) {
    bool ok = pending.removeIf([&](const RideRequest& r) { return r.requestId == requestId; });
    if (ok) trace("Queue", "removeIf", "Request #" + std::to_string(requestId) + " cancelled");
    return ok;
}

int RideManager::acceptOffer(int requestId, int driverId, long long nowMs, std::string* errOut) {
    RideRequest* req = pending.findIf([&](const RideRequest& r) { return r.requestId == requestId; });
    if (!req) {
        if (errOut) *errOut = "That offer is no longer available.";
        return -1;
    }
    for (const FareOffer& o : req->offers) {
        if (o.driverId == driverId) return createRide(requestId, driverId, o.fare, nowMs, errOut);
    }
    if (errOut) *errOut = "That offer is no longer available.";
    return -1;
}

bool RideManager::declineOffer(int requestId, int driverId) {
    RideRequest* req = pending.findIf([&](const RideRequest& r) { return r.requestId == requestId; });
    if (!req) return false;
    for (size_t i = 0; i < req->offers.size();) {
        if (req->offers[i].driverId == driverId) req->offers.erase(req->offers.begin() + i);
        else ++i;
    }
    if (std::find(req->declined.begin(), req->declined.end(), driverId) == req->declined.end()) {
        req->declined.push_back(driverId);
    }
    trace("Queue", "update",
          "Request #" + std::to_string(requestId) + ": " + passengerName(req->passengerId) +
          " declined " + driverName(driverId));
    return true;
}

// ---------------------------------------------------------------- driver side

void RideManager::printRequestsFor(int driverId) const {
    const Driver* d = drivers.get(driverId);
    if (!d) { std::cout << "  Unknown driver.\n"; return; }

    std::vector<double> dist;
    std::vector<int> parent;
    graph.dijkstra(d->location, dist, parent);

    std::vector<const RideRequest*> list;
    MinHeap heap;
    pending.forEach([&](const RideRequest& r) {
        if (r.type == d->type && dist[r.pickup] != Graph::INF) {
            heap.push(dist[r.pickup], static_cast<int>(list.size()));
            list.push_back(&r);
        }
    });
    if (heap.empty()) {
        std::cout << "  No " << vehicleInfo(d->type).name << " requests right now.\n";
        return;
    }
    std::cout << "  Requests for " << d->name << " (" << vehicleInfo(d->type).name << ") at "
              << graph.name(d->location) << ", nearest first:\n";
    while (!heap.empty()) {
        MinHeap::Item it = heap.pop();
        const RideRequest& r = *list[it.value];
        const Passenger* p = passengers.get(r.passengerId);
        std::cout << "  Request #" << r.requestId << " | " << (p ? p->name : "?") << ", "
                  << graph.name(r.pickup) << " -> " << graph.name(r.dropoff) << " | " << it.key
                  << " km to pickup, trip " << r.tripKm << " km | offers PKR " << r.offeredFare
                  << " (suggested " << r.suggestedFare << ")\n";
    }
}

Json RideManager::requestsForDriverJson(int driverId) const {
    Json out = Json::array();
    const Driver* d = drivers.get(driverId);
    if (!d || !canMatch(*d)) return out;

    std::vector<double> dist;
    std::vector<int> parent;
    graph.dijkstra(d->location, dist, parent);

    std::vector<const RideRequest*> list;
    MinHeap heap;
    pending.forEach([&](const RideRequest& r) {
        bool declined = std::find(r.declined.begin(), r.declined.end(), driverId) != r.declined.end();
        if (r.type == d->type && dist[r.pickup] != Graph::INF && !declined) {
            heap.push(dist[r.pickup], static_cast<int>(list.size()));
            list.push_back(&r);
        }
    });

    while (!heap.empty()) {
        MinHeap::Item it = heap.pop();
        const RideRequest& r = *list[it.value];
        Json item = requestToJson(r);
        item.set("minFare", minAllowedFare(r.suggestedFare));
        item.set("maxFare", maxAllowedFare(r.suggestedFare));
        item.set("distKm", it.key);
        Json myOffer(nullptr);
        for (const FareOffer& o : r.offers) {
            if (o.driverId == driverId) {
                myOffer = offerToJson(o);
                break;
            }
        }
        item.set("myOffer", std::move(myOffer));
        out.push(std::move(item));
    }
    return out;
}

bool RideManager::offerFare(int driverId, int requestId, double fare, long long nowMs, std::string* errOut) {
    const Driver* d = drivers.get(driverId);
    RideRequest* req = pending.findIf([&](const RideRequest& r) { return r.requestId == requestId; });
    if (!d || !req) {
        if (errOut) *errOut = "Request is no longer available.";
        return false;
    }
    if (!canMatch(*d)) {
        if (errOut) *errOut = "Driver must be available and have a CNIC on file.";
        return false;
    }
    if (d->type != req->type) {
        if (errOut) *errOut = "Wrong vehicle type for this request.";
        return false;
    }
    fare = roundFare(fare);
    if (!fareInRange(req->suggestedFare, fare)) {
        if (errOut) {
            std::ostringstream oss;
            oss << "Fare must be between PKR " << static_cast<long long>(minAllowedFare(req->suggestedFare))
                << " and PKR " << static_cast<long long>(maxAllowedFare(req->suggestedFare)) << ".";
            *errOut = oss.str();
        }
        return false;
    }

    double distKm = graph.shortestPath(d->location, req->pickup).km;
    bool updated = false;
    for (FareOffer& o : req->offers) {
        if (o.driverId == driverId) {
            o.fare = fare;
            o.distKm = distKm;
            o.at = nowMs;
            updated = true;
            break;
        }
    }
    if (!updated) req->offers.push_back(FareOffer{driverId, fare, distKm, nowMs});
    trace("Queue", "update",
          "Request #" + std::to_string(requestId) + ": " + d->name + " offers PKR " +
          std::to_string(static_cast<long long>(fare)));
    return true;
}

int RideManager::acceptRequest(int driverId, int requestId, long long nowMs, std::string* errOut) {
    const Driver* d = drivers.get(driverId);
    RideRequest* req = pending.findIf([&](const RideRequest& r) { return r.requestId == requestId; });
    if (!d || !req) {
        if (errOut) *errOut = "Request is no longer available.";
        return -1;
    }
    if (d->type != req->type) {
        if (errOut) *errOut = "Wrong vehicle type for this request.";
        return -1;
    }
    return createRide(requestId, driverId, req->offeredFare, nowMs, errOut);
}

// Moves a request out of the queue and into the active-rides hash map.
int RideManager::createRide(int requestId, int driverId, double fare, long long nowMs, std::string* errOut) {
    Driver* d = drivers.get(driverId);
    if (!d || !canMatch(*d)) {
        if (errOut) *errOut = "Driver is unavailable or missing a CNIC.";
        return -1;
    }

    RideRequest req;
    if (!pending.removeIf([&](const RideRequest& r) { return r.requestId == requestId; }, &req)) {
        if (errOut) *errOut = "Request is no longer available.";
        return -1;
    }
    trace("Queue", "removeIf", "Request #" + std::to_string(requestId));

    // The driver is busy now: withdraw their offers on other requests.
    pending.forEachMut([&](RideRequest& r) {
        for (size_t i = 0; i < r.offers.size();) {
            if (r.offers[i].driverId == driverId) r.offers.erase(r.offers.begin() + i);
            else ++i;
        }
    });

    Graph::PathResult approach = graph.shortestPath(d->location, req.pickup);
    std::vector<int> tripRoute = req.route;
    if (tripRoute.empty()) tripRoute = graph.shortestPath(req.pickup, req.dropoff).path;
    d->available = false;

    Ride ride;
    ride.rideId = nextRideId++;
    ride.requestId = req.requestId;
    ride.passengerId = req.passengerId;
    ride.driverId = d->id;
    ride.pickup = req.pickup;
    ride.dropoff = req.dropoff;
    ride.type = req.type;
    ride.pickupDistKm = approach.km;
    ride.tripDistKm = req.tripKm;
    ride.fare = fare;
    ride.route = std::move(tripRoute);
    ride.status = RideStatus::ToPickup;
    ride.driverName = d->name;
    ride.passengerName = passengerName(req.passengerId);
    ride.suggestedFare = req.suggestedFare;
    ride.approach = std::move(approach.path);
    ride.legStart = nowMs;
    ride.legMs = nowMs > 0 ? std::max(1200LL, static_cast<long long>(std::llround(approach.km * MS_PER_KM))) : 0;
    ride.createdAt = nowMs;
    ride.assignedAt = serverTimeMs();
    ride.requiresDriverRating = req.requiresDriverRating;

    activeRides.put(ride.rideId, ride);
    trace("HashMap", "put",
          "activeRides[" + std::to_string(ride.rideId) + "] \xC2\xB7 " + d->name +
          " \xE2\x86\x92 " + ride.passengerName + " \xC2\xB7 PKR " +
          std::to_string(static_cast<long long>(fare)));
    return ride.rideId;
}

bool RideManager::arriveAtPickup(int rideId, long long nowMs, std::string* errOut) {
    Ride* r = activeRides.get(rideId);
    if (!r || r->status != RideStatus::ToPickup) {
        if (errOut) *errOut = "Not possible now.";
        return false;
    }
    if (!legDone(*r, nowMs)) {
        if (errOut) *errOut = "You have not reached the pickup point yet.";
        return false;
    }
    r->status = RideStatus::AtPickup;
    r->arrivedAt = nowMs;
    if (Driver* d = drivers.get(r->driverId)) d->location = r->pickup;
    trace("HashMap", "update",
          "activeRides[" + std::to_string(rideId) + "] \xC2\xB7 at pickup " + graph.name(r->pickup));
    return true;
}

bool RideManager::startTrip(int rideId, long long nowMs, std::string* errOut) {
    Ride* r = activeRides.get(rideId);
    if (!r || r->status != RideStatus::AtPickup) {
        if (errOut) *errOut = "Not possible now.";
        return false;
    }
    r->status = RideStatus::InTrip;
    r->legStart = nowMs;
    r->legMs = nowMs > 0 ? std::max(1500LL, static_cast<long long>(std::llround(r->tripDistKm * MS_PER_KM))) : 0;
    trace("HashMap", "update", "activeRides[" + std::to_string(rideId) + "] \xC2\xB7 trip started");
    return true;
}

bool RideManager::completeRide(int rideId, long long nowMs, std::string* errOut) {
    Ride* r = activeRides.get(rideId);
    if (!r || r->status != RideStatus::InTrip) {
        if (errOut) *errOut = "The trip has not started yet.";
        return false;
    }
    if (!legDone(*r, nowMs)) {
        if (errOut) *errOut = "You have not reached the destination yet.";
        return false;
    }

    Driver* d = drivers.get(r->driverId);
    std::string dName = d ? d->name : r->driverName;
    if (d) {
        d->location = r->dropoff;      // driver is now where the trip ended
        d->available = true;
        d->trips++;
        d->earnings += r->fare;
    }
    if (Passenger* p = passengers.get(r->passengerId)) {
        p->rides++;
        p->spent += r->fare;
    }

    Ride completed = *r;
    completed.messages.clear();
    completed.status = RideStatus::Completed;
    completed.completedAt = nowMs;
    double fare = completed.fare;

    history.push(completed);
    activeRides.remove(rideId);
    updateDriverPoints(completed.driverId, DRIVER_RIDE_POINTS);
    trace("HashMap", "remove", "activeRides[" + std::to_string(rideId) + "]");
    trace("Stack", "push",
          "Ride #" + std::to_string(rideId) + " \xC2\xB7 " + dName + " \xC2\xB7 PKR " +
          std::to_string(static_cast<long long>(fare)));
    return true;
}

Json RideManager::rideMessages(int rideId, const std::string& role, int participantId) const {
    const Ride* ride = activeRides.get(rideId);
    if (!canMessage(ride, role, participantId)) return messageError("This ride conversation is unavailable.");
    Json out = Json::object();
    out.set("ok", true);
    out.set("messages", messagesToJson(ride->messages));
    return out;
}

Json RideManager::sendRideMessage(int rideId, const std::string& role, int participantId,
                                  const std::string& text, const std::string& stateFile) {
    Ride* ride = activeRides.get(rideId);
    if (!canMessage(ride, role, participantId)) return messageError("This ride conversation is unavailable.");
    const auto first = text.find_first_not_of(" \t\r\n");
    if (first == std::string::npos) return messageError("Enter a message.");
    const auto last = text.find_last_not_of(" \t\r\n");
    const std::string cleaned = text.substr(first, last - first + 1);
    const auto length = std::count_if(cleaned.begin(), cleaned.end(), [](unsigned char ch) {
        return (ch & 0xc0) != 0x80;
    });
    if (length > 300) return messageError("Messages can be up to 300 characters.");
    if (ride->messages.size() >= 100) return messageError("This conversation has reached its message limit.");
    ride->messages.push_back({role == "driver", cleaned, serverTimeMs()});
    if (!saveToFile(stateFile)) {
        ride->messages.pop_back();
        return messageError("The message could not be saved. Please try again.");
    }
    return rideMessages(rideId, role, participantId);
}

bool RideManager::cancelRide(int rideId, int passengerId, bool& penalized, std::string* errOut) {
    auto fail = [&](const char* message) {
        if (errOut) *errOut = message;
        return false;
    };
    penalized = false;
    const Ride* ride = activeRides.get(rideId);
    Passenger* passenger = passengers.get(passengerId);
    if (!ride || !passenger || ride->passengerId != passengerId)
        return fail("No active ride for this passenger.");
    if (ride->status != RideStatus::ToPickup && ride->status != RideStatus::AtPickup)
        return fail("A ride can only be cancelled before the trip starts.");

    const long long assignedAt = ride->assignedAt > 0 ? ride->assignedAt : ride->createdAt;
    penalized = assignedAt > 0 && serverTimeMs() - assignedAt >= LATE_CANCELLATION_MS;
    if (penalized) ++passenger->lateCancellations;
    if (Driver* driver = drivers.get(ride->driverId)) {
        if (ride->status == RideStatus::AtPickup) driver->location = ride->pickup;
        driver->available = true;
    }
    const int driverId = ride->driverId;
    activeRides.remove(rideId);
    updateDriverPoints(driverId, 0);
    trace("HashMap", "remove", "Passenger cancelled ride #" + std::to_string(rideId));
    return true;
}

bool RideManager::cancelDriverRide(int rideId, int driverId, std::string* errOut) {
    const Ride* ride = activeRides.get(rideId);
    Driver* driver = drivers.get(driverId);
    if (!ride || !driver || ride->driverId != driverId)
        return reject(errOut, "No active ride for this driver.");
    if (ride->status == RideStatus::InTrip)
        return reject(errOut, "A ride can only be cancelled before the trip starts.");
    driver->available = true;
    activeRides.remove(rideId);
    updateDriverPoints(driverId, -DRIVER_CANCEL_POINTS);
    trace("HashMap", "remove", "Driver cancelled ride #" + std::to_string(rideId));
    return true;
}

bool RideManager::reviewPassenger(int rideId, int driverId, int stars, const std::string& comment,
                                  std::string* errOut) {
    auto fail = [&](const char* message) {
        if (errOut) *errOut = message;
        return false;
    };
    if (stars < 1 || stars > 5) return fail("Choose a rating from 1 to 5 stars.");
    const auto start = comment.find_first_not_of(" \t\r\n");
    if (start == std::string::npos) return fail("Enter a comment for the passenger.");
    const std::string cleaned = comment.substr(start, comment.find_last_not_of(" \t\r\n") - start + 1);
    // Count UTF-8 characters rather than bytes for comments from the web form.
    const auto length = std::count_if(cleaned.begin(), cleaned.end(), [](unsigned char c) {
        return (c & 0xc0) != 0x80;
    });
    if (length > REVIEW_COMMENT_LIMIT) return fail("The review comment is too long.");
    Ride* ride = history.findIf([&](const Ride& r) { return r.rideId == rideId; });
    if (!ride || ride->status != RideStatus::Completed || ride->driverId != driverId || !drivers.get(driverId))
        return fail("Only the assigned driver can review a completed ride.");
    if (ride->passengerReviewStars != 0) return fail("This ride already has a passenger review.");
    ride->passengerReviewStars = stars;
    ride->passengerReviewComment = cleaned;
    return true;
}

bool RideManager::reviewDriver(int rideId, int passengerId, int stars, const std::string& comment,
                               std::string* errOut) {
    if (stars < 1 || stars > 5) return reject(errOut, "Choose a rating from 1 to 5 stars.");
    const auto first = comment.find_first_not_of(" \t\r\n");
    const std::string cleaned = first == std::string::npos ? "" :
        comment.substr(first, comment.find_last_not_of(" \t\r\n") - first + 1);
    const auto length = std::count_if(cleaned.begin(), cleaned.end(), [](unsigned char c) {
        return (c & 0xc0) != 0x80;
    });
    if (length > REVIEW_COMMENT_LIMIT) return reject(errOut, "The review comment is too long.");
    Ride* ride = history.findIf([&](const Ride& r) { return r.rideId == rideId; });
    if (!ride || ride->status != RideStatus::Completed || ride->passengerId != passengerId || !passengers.get(passengerId))
        return reject(errOut, "Only the passenger on this completed ride can review the driver.");
    if (ride->driverReviewStars) return reject(errOut, "You have already reviewed this ride.");
    ride->driverReviewStars = stars;
    ride->driverReviewComment = cleaned;
    if (Driver* driver = drivers.get(ride->driverId)) {
        driver->reviewStarsTotal += stars;
        ++driver->reviewCount;
        updateDriverPoints(ride->driverId, (stars - 3) * DRIVER_REVIEW_POINTS_PER_STAR);
    }
    return true;
}

// ---------------------------------------------------------------- dispatcher

bool RideManager::findNearestDriverConst(int pickup, VehicleType type, Match& out) const {
    std::vector<double> dist;
    std::vector<int> parent;
    graph.dijkstra(pickup, dist, parent);

    MinHeap heap;
    drivers.forEach([&](int id, const Driver& d) {
        if (canMatch(d) && d.type == type && dist[d.location] != Graph::INF)
            heap.push(dist[d.location], id);
    });
    if (heap.empty()) return false;

    MinHeap::Item best = heap.pop();
    out = Match{best.value, best.key};
    return true;
}

bool RideManager::findNearestDriver(int pickup, VehicleType type, Match& out, int excludeDriverId) {
    std::vector<double> dist;
    std::vector<int> parent;
    graph.dijkstra(pickup, dist, parent);
    trace("Graph", "dijkstra", "from " + graph.name(pickup));

    MinHeap heap;
    drivers.forEach([&](int id, const Driver& d) {
        if (id != excludeDriverId && canMatch(d) && d.type == type && dist[d.location] != Graph::INF)
            heap.push(dist[d.location], id);
    });

    lastHeap.valid = true;
    lastHeap.pickup = pickup;
    lastHeap.type = static_cast<int>(type);
    lastHeap.dist = dist;
    lastHeap.heapArray = heap.toArray();

    if (heap.empty()) {
        lastHeap.chosen = -1;
        return false;
    }

    MinHeap::Item best = heap.pop();
    lastHeap.chosen = best.value;
    trace("MinHeap", "pop",
          std::string("nearest ") + vehicleInfo(type).name + " = " + driverName(best.value) +
          " (" + fmtKm(best.key) + ")");
    out = Match{best.value, best.key};
    return true;
}

int RideManager::processPending(long long nowMs, int excludeDriverId, std::vector<int>* createdRideIds) {
    int assigned = 0;
    while (!pending.empty()) {
        RideRequest req = pending.front();
        Match m;
        if (!findNearestDriver(req.pickup, req.type, m, excludeDriverId)) {
            trace("Queue", "wait",
                  "Request #" + std::to_string(req.requestId) + " stays at front \xE2\x80\x94 no free " +
                  vehicleInfo(req.type).name);
            break;
        }
        int rideId = createRide(req.requestId, m.driverId, req.offeredFare, nowMs);
        if (rideId == -1) break;
        if (createdRideIds) createdRideIds->push_back(rideId);
        if (nowMs == 0) {
            std::cout << "  Request #" << req.requestId << " -> Ride #" << rideId << ": driver "
                      << drivers.get(m.driverId)->name << " (" << m.distKm << " km away)\n";
        }
        ++assigned;
    }
    return assigned;
}

// ---------------------------------------------------------------- quotes & simulation

Json RideManager::quoteJson(int pickup, int dropoff) const {
    if (!graph.valid(pickup) || !graph.valid(dropoff) || pickup == dropoff) return Json(nullptr);
    Graph::PathResult trip = graph.shortestPath(pickup, dropoff);
    if (trip.km == Graph::INF) return Json(nullptr);

    std::vector<double> dist;
    std::vector<int> parent;
    graph.dijkstra(pickup, dist, parent);

    Json options = Json::array();
    for (int t = 0; t < VEHICLE_TYPES; ++t) {
        VehicleType vt = static_cast<VehicleType>(t);
        MinHeap heap;
        drivers.forEach([&](int id, const Driver& d) {
            if (d.type == vt && canMatch(d) && dist[d.location] != Graph::INF)
                heap.push(dist[d.location], id);
        });
        int count = heap.size();
        Json nearestKm(nullptr);
        if (!heap.empty()) nearestKm = Json(heap.pop().key);

        Json opt = Json::object();
        opt.set("type", t);
        double fare = suggestedFare(vt, trip.km);
        opt.set("fare", fare);
        opt.set("minFare", minAllowedFare(fare));
        opt.set("maxFare", maxAllowedFare(fare));
        opt.set("nearestKm", nearestKm);
        opt.set("drivers", count);
        options.push(std::move(opt));
    }

    Json out = Json::object();
    out.set("km", trip.km);
    out.set("path", intVecToJson(trip.path));
    out.set("options", std::move(options));
    return out;
}

Json RideManager::tickSimulation(long long nowMs, int mePassengerId, int meDriverId, bool& changed) {
    changed = false;
    Json events = Json::array();

    // 1. Bot drivers drive their rides.
    std::vector<int> activeIds;
    activeRides.forEach([&](int id, const Ride&) { activeIds.push_back(id); });

    for (int id : activeIds) {
        const Ride* r = activeRides.get(id);
        if (!r || r->driverId == meDriverId) continue;

        if (r->status == RideStatus::ToPickup && legDone(*r, nowMs)) {
            if (arriveAtPickup(id, nowMs)) changed = true;
        } else if (r->status == RideStatus::AtPickup && (nowMs - r->arrivedAt > 1400)) {
            if (startTrip(id, nowMs)) changed = true;
        } else if (r->status == RideStatus::InTrip && legDone(*r, nowMs)) {
            Ride copy = *r;
            if (completeRide(id, nowMs)) {
                changed = true;
                if (copy.passengerId == mePassengerId) {
                    Json ev = Json::object();
                    ev.set("kind", "passenger-arrived");
                    copy.status = RideStatus::Completed;
                    copy.completedAt = nowMs;
                    ev.set("ride", rideToJson(copy));
                    events.push(std::move(ev));
                }
            }
        }
    }

    // 2. Pending requests: collect IDs so mutating pending during iteration is safe.
    struct PendingSnap { int requestId; int passengerId; int pickup; VehicleType type; double offeredFare; double suggestedFare; long long createdAt; int botOffers; std::vector<FareOffer> offers; };
    std::vector<PendingSnap> reqs;
    pending.forEach([&](const RideRequest& req) {
        reqs.push_back(PendingSnap{req.requestId, req.passengerId, req.pickup, req.type, req.offeredFare, req.suggestedFare, req.createdAt, req.botOffers, req.offers});
    });

    for (const PendingSnap& req : reqs) {
        long long age = nowMs - req.createdAt;
        if (req.passengerId == mePassengerId) {
            int wanted = std::min(3, static_cast<int>(age / 2500));
            if (req.botOffers < wanted) {
                std::vector<double> dist;
                std::vector<int> parent;
                graph.dijkstra(req.pickup, dist, parent);
                MinHeap heap;
                drivers.forEach([&](int id, const Driver& d) {
                    if (id == meDriverId || d.type != req.type || !canMatch(d) || dist[d.location] == Graph::INF) return;
                    for (const FareOffer& o : req.offers) if (o.driverId == id) return;
                    heap.push(dist[d.location], id);
                });
                if (!heap.empty()) {
                    int botDriverId = heap.pop().value;
                    static const double bumps[3] = {0.0, 0.1, 0.2};
                    double bump = (req.botOffers >= 0 && req.botOffers < 3) ? bumps[req.botOffers] : 0.15;
                    double fare = roundFare(std::max(req.offeredFare, req.suggestedFare * 0.9) * (1.0 + bump));
                    if (!fareInRange(req.suggestedFare, fare)) fare = req.offeredFare;
                    if (offerFare(botDriverId, req.requestId, fare, nowMs)) {
                        changed = true;
                        Json ev = Json::object();
                        ev.set("kind", "offer");
                        ev.set("driverId", botDriverId);
                        events.push(std::move(ev));
                    }
                }
                if (RideRequest* live = pending.findIf([&](const RideRequest& x) { return x.requestId == req.requestId; })) {
                    live->botOffers++;
                    changed = true;
                }
            }
            continue;
        }

        // Bot passengers answer offers (yours) after a short think.
        for (const FareOffer& o : req.offers) {
            if (nowMs - o.at < 2200) continue;
            if (o.fare <= req.offeredFare * 1.3) {
                int rideId = acceptOffer(req.requestId, o.driverId, nowMs);
                if (rideId != -1) {
                    changed = true;
                    if (o.driverId == meDriverId) {
                        if (const Ride* newRide = activeRides.get(rideId)) {
                            Json ev = Json::object();
                            ev.set("kind", "offer-accepted");
                            ev.set("ride", rideToJson(*newRide));
                            events.push(std::move(ev));
                        }
                    }
                    break;
                }
            } else {
                if (declineOffer(req.requestId, o.driverId)) {
                    changed = true;
                    if (o.driverId == meDriverId) {
                        Json ev = Json::object();
                        ev.set("kind", "offer-declined");
                        ev.set("requestId", req.requestId);
                        events.push(std::move(ev));
                    }
                }
            }
        }
    }

    return events;
}

int RideManager::spawnBotRequest(long long nowMs, int mePassengerId, int preferType, std::string* errOut) {
    std::vector<int> idle;
    passengers.forEach([&](int id, const Passenger&) {
        if (id == mePassengerId) return;
        if (pending.findIf([&](const RideRequest& r) { return r.passengerId == id; })) return;
        bool riding = false;
        activeRides.forEach([&](int, const Ride& r) { if (r.passengerId == id) riding = true; });
        if (!riding) idle.push_back(id);
    });
    if (idle.empty()) {
        if (errOut) *errOut = "Every passenger is busy right now";
        return -1;
    }

    int pid = idle[std::rand() % idle.size()];
    int n = graph.size();
    int pickup = std::rand() % n;
    int dropoff = std::rand() % n;
    if (dropoff == pickup) dropoff = (pickup + 5) % n;

    int typeIdx = (preferType >= 0 && preferType < VEHICLE_TYPES) ? preferType : (std::rand() % VEHICLE_TYPES);
    VehicleType vt = static_cast<VehicleType>(typeIdx);
    double km = graph.shortestPath(pickup, dropoff).km;
    double sug = suggestedFare(vt, km);
    double factor = 0.85 + (static_cast<double>(std::rand() % 350) / 1000.0); // 0.85..1.20
    double fare = roundFare(sug * factor);
    return requestRide(pid, pickup, dropoff, vt, fare, nowMs, errOut);
}

// ---------------------------------------------------------------- serialization & persistence

Json RideManager::bootstrapJson() const {
    Json vehicles = Json::array();
    for (int t = 0; t < VEHICLE_TYPES; ++t) {
        const VehicleInfo& v = vehicleInfo(static_cast<VehicleType>(t));
        Json obj = Json::object();
        obj.set("key", v.key);
        obj.set("name", v.name);
        obj.set("icon", v.icon);
        obj.set("base", v.baseFare);
        obj.set("perKm", v.perKm);
        obj.set("seats", v.seats);
        obj.set("blurb", v.blurb);
        Json models = Json::array();
        for (int m = 0; m < 3; ++m) models.push(Json(SEED_MODELS[t][m]));
        obj.set("models", std::move(models));
        vehicles.push(std::move(obj));
    }

    Json places = Json::array();
    const auto& names = graph.getNames();
    int coordCount = static_cast<int>(sizeof(SEED_COORDS) / sizeof(SEED_COORDS[0]));
    for (int i = 0; i < static_cast<int>(names.size()); ++i) {
        Json p = Json::object();
        p.set("id", i);
        p.set("name", names[i]);
        p.set("x", i < coordCount ? SEED_COORDS[i].x : 0);
        p.set("y", i < coordCount ? SEED_COORDS[i].y : 0);
        places.push(std::move(p));
    }

    Json roads = Json::array();
    const auto& adj = graph.getAdj();
    for (int u = 0; u < static_cast<int>(adj.size()); ++u) {
        for (const Graph::Edge& e : adj[u]) {
            if (u < e.to) {
                Json r = Json::object();
                r.set("u", u);
                r.set("v", e.to);
                r.set("km", e.km);
                roads.push(std::move(r));
            }
        }
    }

    Json out = Json::object();
    out.set("vehicles", std::move(vehicles));
    out.set("minFareRatio", MIN_FARE_RATIO);
    out.set("maxFareRatio", MAX_FARE_RATIO);
    out.set("fareStep", FARE_STEP);
    Json cancellation = Json::object();
    cancellation.set("graceSeconds", LATE_CANCELLATION_MS / 1000);
    cancellation.set("ratingDeduction", LATE_CANCELLATION_DEDUCTION);
    out.set("cancellationPolicy", std::move(cancellation));
    out.set("reviewCommentLimit", REVIEW_COMMENT_LIMIT);
    out.set("driverCancelPoints", DRIVER_CANCEL_POINTS);
    out.set("estimatedMinutesPerKm", 2.2);
    out.set("places", std::move(places));
    out.set("roads", std::move(roads));

    const int pickup = graph.findLocation("F-7");
    Json map = Json::object();
    map.set("width", 1240);
    map.set("height", 820);
    map.set("defaultPickup", pickup);
    map.set("defaultDropoff", graph.findLocation("Faizabad"));
    map.set("defaultDriverLocation", pickup);

    std::vector<int> tour;
    const char* stops[] = {"Islamabad Airport", "COMSATS", "Daman-e-Koh", "Saddar", "G-13", "Islamabad Airport"};
    int from = graph.findLocation(stops[0]);
    for (std::size_t i = 1; i < sizeof(stops) / sizeof(stops[0]); ++i) {
        const int to = graph.findLocation(stops[i]);
        if (!graph.valid(from) || !graph.valid(to)) {
            tour.clear();
            break;
        }
        const auto leg = graph.shortestPath(from, to);
        if (leg.path.empty()) {
            tour.clear();
            break;
        }
        tour.insert(tour.end(), leg.path.begin() + (tour.empty() ? 0 : 1), leg.path.end());
        from = to;
    }
    map.set("tour", intVecToJson(tour));
    Json preview(nullptr);
    if (graph.valid(pickup)) {
        std::vector<double> dist;
        std::vector<int> parent;
        graph.dijkstra(pickup, dist, parent);
        preview = Json::object();
        preview.set("pickup", pickup);
        preview.set("dist", distancesToJson(dist));
    }
    map.set("distancePreview", std::move(preview));
    out.set("map", std::move(map));
    out.set("state", snapshotJson());
    return out;
}

Json RideManager::snapshotJson(bool includePrivate) const {
    std::vector<Driver> driverList;
    drivers.forEach([&](int, const Driver& d) { driverList.push_back(d); });
    std::sort(driverList.begin(), driverList.end(), [](const Driver& a, const Driver& b) { return a.id < b.id; });
    Json driversArr = Json::array();
    auto serializeDriver = [&](const Driver& d) {
        Json json = driverToJson(d);
        if (includePrivate) {
            json.set("cnic", d.cnic);
            json.set("reviewStarsTotal", d.reviewStarsTotal);
        }
        return json;
    };
    for (const Driver& d : driverList) driversArr.push(serializeDriver(d));
    Json blockedArr = Json::array();
    for (const Driver& d : blockedDrivers) blockedArr.push(serializeDriver(d));

    std::vector<Passenger> passList;
    passengers.forEach([&](int, const Passenger& p) { passList.push_back(p); });
    std::sort(passList.begin(), passList.end(), [](const Passenger& a, const Passenger& b) { return a.id < b.id; });
    struct ReviewTotals { int stars = 0; int count = 0; };
    std::unordered_map<int, ReviewTotals> reviewTotals;
    history.forEach([&](const Ride& r) {
        if (r.passengerReviewStars == 0) return;
        auto& totals = reviewTotals[r.passengerId];
        totals.stars += r.passengerReviewStars;
        ++totals.count;
    });
    Json passArr = Json::array();
    for (const Passenger& p : passList) {
        const auto totals = reviewTotals[p.id];
        const double average = totals.count ? static_cast<double>(totals.stars) / totals.count : 5.0;
        Json passenger = passengerToJson(p);
        if (includePrivate) passenger.set("cnic", p.cnic);
        const double rating = std::max(0.0, average - p.lateCancellations * LATE_CANCELLATION_DEDUCTION);
        passenger.set("rating", rating);
        passenger.set("level", !totals.count && !p.lateCancellations ? "Unrated" :
                      rating >= 4.8 ? "Platinum" : rating >= 4.3 ? "Gold" : rating >= 3.5 ? "Silver" : "Bronze");
        passenger.set("reviewCount", totals.count);
        passArr.push(std::move(passenger));
    }

    Json pendingArr = Json::array();
    pending.forEach([&](const RideRequest& r) {
        Json item = requestToJson(r);
        if (includePrivate) {
            pendingArr.push(std::move(item));
            return;
        }
        std::vector<FareOffer> ranked;
        for (const auto& offer : r.offers) {
            const Driver* driver = drivers.get(offer.driverId);
            if (driver && canMatch(*driver)) ranked.push_back(offer);
        }
        std::stable_sort(ranked.begin(), ranked.end(), [&](const FareOffer& a, const FareOffer& b) {
            const int ap = drivers.get(a.driverId)->points;
            const int bp = drivers.get(b.driverId)->points;
            if (ap != bp) return ap > bp;
            if (a.fare != b.fare) return a.fare < b.fare;
            return a.distKm < b.distKm;
        });
        Json offers = Json::array();
        for (const auto& offer : ranked) offers.push(offerToJson(offer));
        item.set("offers", std::move(offers));
        pendingArr.push(std::move(item));
    });

    std::vector<Ride> activeList;
    activeRides.forEach([&](int, const Ride& r) { activeList.push_back(r); });
    std::sort(activeList.begin(), activeList.end(), [](const Ride& a, const Ride& b) { return a.rideId < b.rideId; });
    Json activeArr = Json::array();
    for (const Ride& r : activeList) activeArr.push(rideToJson(r, includePrivate));

    std::vector<Ride> histList = history.toArray();
    Json histArr = Json::array();
    double revenue = 0.0;
    double km = 0.0;
    for (const Ride& r : histList) {
        histArr.push(rideToJson(r));
        revenue += r.fare;
        km += r.tripDistKm;
    }

    Json opsArr = Json::array();
    for (const OpEntry& op : ops) {
        Json o = Json::object();
        o.set("id", op.id);
        o.set("ds", op.ds);
        o.set("op", op.op);
        o.set("text", op.text);
        opsArr.push(std::move(o));
    }

    Json heapJson(nullptr);
    if (lastHeap.valid) {
        Json h = Json::object();
        h.set("pickup", lastHeap.pickup);
        h.set("type", lastHeap.type);
        if (lastHeap.chosen >= 0) h.set("chosen", lastHeap.chosen);
        else h.set("chosen", Json(nullptr));

        h.set("dist", distancesToJson(lastHeap.dist));

        Json arr = Json::array();
        for (const MinHeap::Item& it : lastHeap.heapArray) {
            Json cell = Json::object();
            cell.set("key", it.key);
            cell.set("value", it.value);
            arr.push(std::move(cell));
        }
        h.set("heapArray", std::move(arr));
        heapJson = std::move(h);
    }

    auto bucketsToJson = [](const std::vector<std::vector<int>>& b) {
        Json arr = Json::array();
        for (const auto& bucket : b) arr.push(intVecToJson(bucket));
        return arr;
    };
    Json buckets = Json::object();
    buckets.set("drivers", bucketsToJson(drivers.bucketLoads()));
    buckets.set("passengers", bucketsToJson(passengers.bucketLoads()));
    buckets.set("activeRides", bucketsToJson(activeRides.bucketLoads()));

    Json out = Json::object();
    out.set("drivers", std::move(driversArr));
    out.set("blockedDrivers", std::move(blockedArr));
    out.set("passengers", std::move(passArr));
    out.set("pending", std::move(pendingArr));
    out.set("active", std::move(activeArr));
    out.set("history", std::move(histArr));
    out.set("ops", std::move(opsArr));
    out.set("lastHeap", std::move(heapJson));
    out.set("buckets", std::move(buckets));
    out.set("revenue", revenue);
    out.set("km", km);
    return out;
}

bool RideManager::saveToFile(const std::string& path) const {
    namespace fs = std::filesystem;
    std::error_code ec;
    fs::path p(path);
    if (p.has_parent_path()) fs::create_directories(p.parent_path(), ec);

    Json root = snapshotJson(true);
    Json meta = Json::object();
    meta.set("nextPassengerId", nextPassengerId);
    meta.set("nextDriverId", nextDriverId);
    meta.set("nextRequestId", nextRequestId);
    meta.set("nextRideId", nextRideId);
    meta.set("opSeq", opSeq);
    root.set("meta", std::move(meta));

    std::string tmpPath = path + ".tmp";
    std::ofstream ofs(tmpPath, std::ios::binary | std::ios::trunc);
    if (!ofs) return false;
    ofs << root.dump(2) << "\n";
    ofs.close();
    if (!ofs) return false;

    fs::rename(tmpPath, p, ec);
    if (ec) {
        fs::remove(tmpPath, ec);
        return false;
    }
    return true;
}

bool RideManager::loadFromFile(const std::string& path) {
    std::ifstream ifs(path, std::ios::binary);
    if (!ifs) return false;
    std::ostringstream oss;
    oss << ifs.rdbuf();
    Json root;
    if (!Json::parse(oss.str(), root) || !root.isObject()) return false;

    drivers.clear();
    blockedDrivers.clear();
    passengers.clear();
    activeRides.clear();
    pending.clear();
    history.clear();
    ops.clear();
    lastHeap = HeapSnapshot{};

    int maxDriverId = 0, maxPassId = 0, maxReqId = 0, maxRideId = 0, maxOpId = 0;

    auto parseDriver = [](const Json& j) {
        Driver d;
        d.id = j.get("id").asInt();
        d.name = j.get("name").asString();
        d.phone = j.get("phone").asString();
        d.type = static_cast<VehicleType>(j.get("type").asInt());
        d.model = j.get("model").asString();
        d.plate = j.get("plate").asString();
        d.location = j.get("location").asInt();
        d.available = j.get("available").asBool(true);
        d.online = j.get("online").asBool(true);
        d.trips = j.get("trips").asInt();
        d.earnings = j.get("earnings").asDouble();
        d.joined = j.get("joined").asBool(false);
        d.cnic = normalizeCnic(j.get("cnic").asString());
        d.points = std::clamp(j.get("points").asInt(DRIVER_START_POINTS), 0, DRIVER_MAX_POINTS);
        d.strikes = std::max(0, j.get("strikes").asInt());
        d.reviewStarsTotal = j.get("reviewStarsTotal").asInt();
        d.reviewCount = j.get("reviewCount").asInt();
        d.blocked = j.get("blocked").asBool();
        return d;
    };
    for (const Json& j : root.get("drivers").asArray()) {
        Driver d = parseDriver(j);
        drivers.put(d.id, d);
        if (d.id > maxDriverId) maxDriverId = d.id;
    }
    for (const Json& j : root.get("blockedDrivers").asArray()) {
        Driver d = parseDriver(j);
        if (d.id > maxDriverId) maxDriverId = d.id;
        blockedDrivers.push_back(std::move(d));
    }

    for (const Json& j : root.get("passengers").asArray()) {
        Passenger p;
        p.id = j.get("id").asInt();
        p.name = j.get("name").asString();
        p.phone = j.get("phone").asString();
        p.rides = j.get("rides").asInt();
        p.spent = j.get("spent").asDouble();
        p.lateCancellations = std::max(0, j.get("lateCancellations").asInt());
        p.cnic = normalizeCnic(j.get("cnic").asString());
        passengers.put(p.id, p);
        if (p.id > maxPassId) maxPassId = p.id;
    }

    for (const Json& j : root.get("pending").asArray()) {
        RideRequest r;
        r.requestId = j.get("requestId").asInt();
        r.passengerId = j.get("passengerId").asInt();
        r.pickup = j.get("pickup").asInt();
        r.dropoff = j.get("dropoff").asInt();
        r.type = static_cast<VehicleType>(j.get("type").asInt());
        r.tripKm = j.get("tripKm").asDouble();
        r.route = jsonToIntVec(j.get("route"));
        r.suggestedFare = j.get("suggestedFare").asDouble();
        r.offeredFare = j.get("offeredFare").asDouble();
        for (const Json& o : j.get("offers").asArray()) {
            r.offers.push_back(FareOffer{o.get("driverId").asInt(), o.get("fare").asDouble(), o.get("distKm").asDouble(), o.get("at").asInt64()});
        }
        r.declined = jsonToIntVec(j.get("declined"));
        r.createdAt = j.get("createdAt").asInt64();
        r.botOffers = j.get("botOffers").asInt();
        r.requiresDriverRating = j.get("requiresDriverRating").asBool();
        pending.enqueue(r);
        if (r.requestId > maxReqId) maxReqId = r.requestId;
    }

    auto parseRide = [&](const Json& j) {
        Ride r;
        r.rideId = j.get("rideId").asInt();
        r.requestId = j.get("requestId").asInt();
        r.passengerId = j.get("passengerId").asInt();
        r.driverId = j.get("driverId").asInt();
        r.driverName = j.get("driverName").asString();
        r.passengerName = j.get("passengerName").asString();
        r.pickup = j.get("pickup").asInt();
        r.dropoff = j.get("dropoff").asInt();
        r.type = static_cast<VehicleType>(j.get("type").asInt());
        r.pickupDistKm = j.get("pickupDistKm").asDouble();
        r.tripDistKm = j.get("tripDistKm").asDouble();
        r.fare = j.get("fare").asDouble();
        r.suggestedFare = j.get("suggestedFare").asDouble();
        r.route = jsonToIntVec(j.get("route"));
        r.approach = jsonToIntVec(j.get("approach"));
        r.status = parseRideStatus(j.get("status").asString("to_pickup"));
        r.legStart = j.get("legStart").asInt64();
        r.legMs = j.get("legMs").asInt64();
        r.createdAt = j.get("createdAt").asInt64();
        r.arrivedAt = j.get("arrivedAt").asInt64();
        r.completedAt = j.get("completedAt").asInt64();
        r.assignedAt = j.get("assignedAt").asInt64();
        const Json& review = j.get("passengerReview");
        r.passengerReviewStars = std::clamp(review.get("stars").asInt(), 0, 5);
        r.passengerReviewComment = review.get("comment").asString();
        const Json& driverReview = j.get("driverReview");
        r.driverReviewStars = std::clamp(driverReview.get("stars").asInt(), 0, 5);
        r.driverReviewComment = driverReview.get("comment").asString();
        r.requiresDriverRating = j.get("requiresDriverRating").asBool();
        return r;
    };

    for (const Json& j : root.get("active").asArray()) {
        Ride r = parseRide(j);
        for (const Json& message : j.get("messages").asArray()) {
            const auto& role = message.get("role").asString();
            if (role == "driver" || role == "passenger") {
                r.messages.push_back({role == "driver", message.get("text").asString(),
                                      message.get("sentAt").asInt64()});
            }
        }
        activeRides.put(r.rideId, r);
        if (r.rideId > maxRideId) maxRideId = r.rideId;
    }

    const auto& histArr = root.get("history").asArray();
    for (size_t i = histArr.size(); i > 0; --i) {
        Ride r = parseRide(histArr[i - 1]);
        history.push(r);
        if (r.rideId > maxRideId) maxRideId = r.rideId;
    }

    for (const Json& j : root.get("ops").asArray()) {
        OpEntry op{j.get("id").asInt(), j.get("ds").asString(), j.get("op").asString(), j.get("text").asString()};
        if (op.id > maxOpId) maxOpId = op.id;
        ops.push_back(std::move(op));
    }

    const Json& lh = root.get("lastHeap");
    if (lh.isObject()) {
        lastHeap.valid = true;
        lastHeap.pickup = lh.get("pickup").asInt(-1);
        lastHeap.type = lh.get("type").asInt(0);
        lastHeap.chosen = lh.get("chosen").isNull() ? -1 : lh.get("chosen").asInt(-1);
        for (const Json& d : lh.get("dist").asArray()) {
            lastHeap.dist.push_back(d.isNull() ? Graph::INF : d.asDouble());
        }
        for (const Json& c : lh.get("heapArray").asArray()) {
            lastHeap.heapArray.push_back(MinHeap::Item{c.get("key").asDouble(), c.get("value").asInt()});
        }
    }

    const Json& meta = root.get("meta");
    nextPassengerId = std::max(maxPassId + 1, meta.get("nextPassengerId").asInt(maxPassId + 1));
    nextDriverId = std::max(maxDriverId + 1, meta.get("nextDriverId").asInt(maxDriverId + 1));
    nextRequestId = std::max(maxReqId + 1, meta.get("nextRequestId").asInt(maxReqId + 1));
    nextRideId = std::max(maxRideId + 1, meta.get("nextRideId").asInt(maxRideId + 1));
    opSeq = std::max(maxOpId + 1, meta.get("opSeq").asInt(maxOpId + 1));

    return true;
}

void RideManager::resetToSeed(long long nowMs) {
    // Keep the ban register even when the demo data is reset.
    drivers.forEach([&](int, const Driver& d) {
        if (d.blocked) blockedDrivers.push_back(d);
    });
    drivers.clear();
    passengers.clear();
    activeRides.clear();
    pending.clear();
    history.clear();
    ops.clear();
    lastHeap = HeapSnapshot{};
    nextPassengerId = 1;
    nextDriverId = 1;
    for (const Driver& d : blockedDrivers) nextDriverId = std::max(nextDriverId, d.id + 1);
    nextRequestId = 1;
    nextRideId = 1;
    opSeq = 1;

    SeedRandom rnd;
    int driverCount = static_cast<int>(sizeof(SEED_DRIVER_NAMES) / sizeof(SEED_DRIVER_NAMES[0]));
    for (int i = 0; i < driverCount; ++i) {
        int t = i % VEHICLE_TYPES;
        std::string model = SEED_MODELS[t][rnd.pick(3)];
        std::string plate = "ICT-" + std::to_string(1000 + rnd.pick(9000));
        int location = rnd.pick(graph.size());
        addDriver(SEED_DRIVER_NAMES[i], static_cast<VehicleType>(t), model, plate, location,
                  seedPhoneFor(i, 300), false);
    }

    int passCount = static_cast<int>(sizeof(SEED_PASSENGER_NAMES) / sizeof(SEED_PASSENGER_NAMES[0]));
    for (int i = 0; i < passCount; ++i) {
        addPassenger(SEED_PASSENGER_NAMES[i], seedPhoneFor(i, 321));
    }

    for (int k = 0; k < SEED_INITIAL_REQUESTS; ++k) {
        int pid = 6 + k;
        int pickup = rnd.pick(graph.size());
        int dropoff = rnd.pick(graph.size());
        if (dropoff == pickup) dropoff = (pickup + 7) % graph.size();
        VehicleType type = static_cast<VehicleType>(rnd.pick(VEHICLE_TYPES));
        double km = graph.shortestPath(pickup, dropoff).km;
        long long reqTs = nowMs > 0 ? (nowMs - static_cast<long long>(SEED_INITIAL_REQUESTS - k) * 4000) : 0;
        requestRide(pid, pickup, dropoff, type, suggestedFare(type, km), reqTs);
    }

    clearOps();
    int edgeCount = 0;
    for (const auto& list : graph.getAdj()) edgeCount += static_cast<int>(list.size());
    edgeCount /= 2;
    trace("System", "boot",
          "map \xC2\xB7 " + std::to_string(graph.size()) + " locations, " + std::to_string(edgeCount) +
          " roads \xC2\xB7 " + std::to_string(driverCount) + " drivers \xC2\xB7 " +
          std::to_string(passCount) + " passengers");
}

// ---------------------------------------------------------------- printing

void RideManager::printQuote(int pickup, int dropoff) const {
    if (!graph.valid(pickup) || !graph.valid(dropoff) || pickup == dropoff) {
        std::cout << "  Invalid locations.\n";
        return;
    }
    Graph::PathResult trip = graph.shortestPath(pickup, dropoff);
    std::cout << "  Route: " << graph.routeToString(trip.path) << " (" << trip.km << " km)\n";
    for (int t = 0; t < VEHICLE_TYPES; ++t) {
        VehicleType type = static_cast<VehicleType>(t);
        Match m;
        std::cout << "  [" << t << "] " << std::left << std::setw(12) << vehicleInfo(type).name
                  << std::right << " PKR " << suggestedFare(type, trip.km);
        if (findNearestDriverConst(pickup, type, m))
            std::cout << "  - nearest driver " << m.distKm << " km away\n";
        else
            std::cout << "  - no free driver\n";
    }
}

void RideManager::printRide(const Ride& r) const {
    const Passenger* p = passengers.get(r.passengerId);
    const Driver* d = drivers.get(r.driverId);
    std::cout << "  Ride #" << r.rideId << " | " << (p ? p->name : "?") << " with "
              << (d ? d->name : "?") << " (" << vehicleInfo(r.type).name << ") | "
              << statusName(r.status) << "\n"
              << "    Route: " << graph.routeToString(r.route) << "\n"
              << "    Pickup distance: " << r.pickupDistKm << " km, trip: " << r.tripDistKm
              << " km, fare: PKR " << std::fixed << std::setprecision(0) << r.fare << "\n"
              << std::defaultfloat << std::setprecision(6);
}

void RideManager::printDrivers() const {
    if (drivers.size() == 0) { std::cout << "  (no drivers)\n"; return; }
    for (int id = 1; id < nextDriverId; ++id) {   // id order; lookup is O(1)
        const Driver* d = drivers.get(id);
        if (!d) continue;
        std::cout << "  #" << d->id << " " << d->name << " - " << vehicleInfo(d->type).name << ", "
                  << d->model << " " << d->plate << " at " << graph.name(d->location) << " - "
                  << (d->available ? "available" : "on trip") << ", trips: " << d->trips
                  << ", earned PKR " << d->earnings << "\n";
    }
}

void RideManager::printPassengers() const {
    if (passengers.size() == 0) { std::cout << "  (no passengers)\n"; return; }
    for (int id = 1; id < nextPassengerId; ++id) {
        const Passenger* p = passengers.get(id);
        if (p) std::cout << "  #" << p->id << " " << p->name << " (" << p->rides << " rides)\n";
    }
}

void RideManager::printPending() const {
    if (pending.empty()) { std::cout << "  (no pending requests)\n"; return; }
    pending.forEach([&](const RideRequest& r) {
        const Passenger* p = passengers.get(r.passengerId);
        std::cout << "  Request #" << r.requestId << ": " << (p ? p->name : "?") << ", "
                  << graph.name(r.pickup) << " -> " << graph.name(r.dropoff) << ", "
                  << vehicleInfo(r.type).name << ", offers PKR " << r.offeredFare << "\n";
        for (const FareOffer& o : r.offers) {
            const Driver* d = drivers.get(o.driverId);
            std::cout << "      counter-offer: driver #" << o.driverId << " " << (d ? d->name : "?")
                      << " asks PKR " << o.fare << " (" << o.distKm << " km away)\n";
        }
    });
}

void RideManager::printActiveRides() const {
    if (activeRides.size() == 0) { std::cout << "  (no active rides)\n"; return; }
    activeRides.forEach([&](int, const Ride& r) { printRide(r); });
}

void RideManager::printHistory() const {
    if (history.empty()) { std::cout << "  (no completed rides)\n"; return; }
    std::cout << "  Most recent first:\n";
    history.forEach([&](const Ride& r) { printRide(r); });
}
