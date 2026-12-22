#pragma once
#include <cmath>
#include <string>
#include <vector>

// ---------- vehicle types and fares ----------
enum class VehicleType { Bike = 0, Rickshaw = 1, Economy = 2, Comfort = 3 };
constexpr int VEHICLE_TYPES = 4;
constexpr int FARE_STEP = 10;
constexpr double MIN_FARE_RATIO = 0.7;
constexpr double MAX_FARE_RATIO = 2.0;
constexpr int DRIVER_COMMISSION_PERCENT = 10;
constexpr long long LATE_CANCELLATION_MS = 10000;
constexpr double LATE_CANCELLATION_DEDUCTION = 0.5;
constexpr int REVIEW_COMMENT_LIMIT = 500;
constexpr int DRIVER_START_POINTS = 100;
constexpr int DRIVER_RIDE_POINTS = 10;
constexpr int DRIVER_CANCEL_POINTS = 20;
constexpr int DRIVER_REVIEW_POINTS_PER_STAR = 5;
constexpr int DRIVER_MAX_POINTS = 1000;
constexpr int DRIVER_BLOCK_STRIKES = 3;

struct VehicleInfo {
    const char* name;
    double baseFare;   // PKR
    double perKm;      // PKR per km
    int seats;
    const char* key;
    const char* icon;
    const char* blurb;
};

inline const VehicleInfo& vehicleInfo(VehicleType t) {
    static const VehicleInfo info[VEHICLE_TYPES] = {
        {"Bike",        60,  22, 1, "bike",     "\xF0\x9F\x8F\x8D\xEF\xB8\x8F", "Fastest through traffic"},
        {"Rickshaw",    80,  32, 3, "rickshaw", "\xF0\x9F\x9B\xBA",             "Cheap for short hops"},
        {"Economy Car", 100, 50, 4, "economy",  "\xF0\x9F\x9A\x97",             "Everyday car rides"},
        {"Comfort AC",  150, 65, 4, "comfort",  "\xF0\x9F\x9A\x99",             "Air-conditioned sedans"},
    };
    return info[static_cast<int>(t)];
}

// Fares are rounded to the nearest 10 PKR.
inline double roundFare(double pkr) { return std::round(pkr / FARE_STEP) * FARE_STEP; }

// Recommended fare = base + perKm x trip distance.
inline double suggestedFare(VehicleType t, double km) {
    const VehicleInfo& v = vehicleInfo(t);
    return roundFare(v.baseFare + v.perKm * km);
}

inline double minAllowedFare(double suggested) {
    return std::ceil((suggested * MIN_FARE_RATIO - 1e-9) / FARE_STEP) * FARE_STEP;
}

inline double maxAllowedFare(double suggested) {
    return std::floor((suggested * MAX_FARE_RATIO + 1e-9) / FARE_STEP) * FARE_STEP;
}

// ---------- people ----------
struct Passenger {
    int id;
    std::string name;
    int rides = 0;
    std::string phone = "";
    double spent = 0.0;
    int lateCancellations = 0;
    std::string cnic = "";
};

struct Driver {
    int id;
    std::string name;
    VehicleType type;
    std::string model;     // e.g. "Suzuki Alto"
    std::string plate;     // e.g. "ICT-4821"
    int location;          // graph node id where the driver currently is
    bool available = true; // false while on a ride
    int trips = 0;
    double earnings = 0.0; // gross completed fares in PKR
    std::string phone = "";
    bool online = true;
    bool joined = false;
    std::string cnic = "";
    int points = DRIVER_START_POINTS;
    int strikes = 0;
    int reviewStarsTotal = 0;
    int reviewCount = 0;
    bool blocked = false;
};

// ---------- requests and rides ----------
struct FareOffer {
    int driverId;
    double fare;           // PKR the driver asks for
    double distKm;         // driver -> pickup at the time of the offer
    long long at = 0;      // timestamp ms (used by web simulation)
};

struct RideRequest {
    int requestId;
    int passengerId;
    int pickup;            // graph node id
    int dropoff;           // graph node id
    VehicleType type;
    double tripKm;
    double suggestedFare;  // what the system recommends
    double offeredFare;    // what the passenger is willing to pay
    std::vector<FareOffer> offers;   // counter-offers from drivers
    std::vector<int> route;          // pickup -> dropoff (node ids)
    std::vector<int> declined;       // driver ids declined by passenger
    long long createdAt = 0;
    int botOffers = 0;
    bool requiresDriverRating = false;
};

enum class RideStatus { ToPickup, AtPickup, InTrip, Completed };

struct RideMessage {
    bool fromDriver;
    std::string text;
    long long sentAt;
};

struct Ride {
    int rideId;
    int requestId;
    int passengerId;
    int driverId;
    int pickup;
    int dropoff;
    VehicleType type;
    double pickupDistKm;           // driver -> passenger
    double tripDistKm;             // pickup -> dropoff
    double fare;                   // agreed fare, PKR
    std::vector<int> route;        // pickup -> dropoff (node ids)
    RideStatus status;
    std::string driverName = "";
    std::string passengerName = "";
    double suggestedFare = 0.0;
    std::vector<int> approach;     // driver -> pickup (node ids)
    long long legStart = 0;
    long long legMs = 0;
    long long createdAt = 0;
    long long arrivedAt = 0;
    long long completedAt = 0;
    long long assignedAt = 0;     // server clock for the passenger cancellation window
    int passengerReviewStars = 0;
    std::string passengerReviewComment;
    int driverReviewStars = 0;
    std::string driverReviewComment;
    bool requiresDriverRating = false;
    std::vector<RideMessage> messages = {};
};

inline const char* statusName(RideStatus s) {
    switch (s) {
    case RideStatus::ToPickup: return "driver on the way";
    case RideStatus::AtPickup: return "driver at pickup";
    case RideStatus::InTrip: return "on trip";
    case RideStatus::Completed: return "completed";
    }
    return "?";
}

inline const char* statusKey(RideStatus s) {
    switch (s) {
    case RideStatus::ToPickup: return "to_pickup";
    case RideStatus::AtPickup: return "at_pickup";
    case RideStatus::InTrip: return "in_trip";
    case RideStatus::Completed: return "completed";
    }
    return "to_pickup";
}

inline RideStatus parseRideStatus(const std::string& s) {
    if (s == "at_pickup") return RideStatus::AtPickup;
    if (s == "in_trip") return RideStatus::InTrip;
    if (s == "completed") return RideStatus::Completed;
    return RideStatus::ToPickup;
}
