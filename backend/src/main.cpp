#include <cstdlib>
#include <ctime>
#include <filesystem>
#include <iostream>
#include <string>

#include "Graph.h"
#include "HttpServer.h"
#include "RideManager.h"
#include "SeedData.h"

// ---------- seed data (see include/SeedData.h) ----------
static void buildIslamabadMap(Graph& g) {
    for (const char* p : SEED_PLACES) g.addLocation(p);
    for (const SeedRoad& r : SEED_ROADS) g.addRoad(g.findLocation(r.a), g.findLocation(r.b), r.km);
}

// Drivers, passengers and a few open requests are generated automatically.
static void seedPeople(const Graph& g, RideManager& rm) {
    SeedRandom rnd;
    int driverId = 0;
    for (const char* name : SEED_DRIVER_NAMES) {
        int t = driverId++ % VEHICLE_TYPES;
        std::string model = SEED_MODELS[t][rnd.pick(3)];
        std::string plate = "ICT-" + std::to_string(1000 + rnd.pick(9000));
        int location = rnd.pick(g.size());
        rm.addDriver(name, static_cast<VehicleType>(t), model, plate, location);
    }
    for (const char* name : SEED_PASSENGER_NAMES) rm.addPassenger(name);

    for (int k = 0; k < SEED_INITIAL_REQUESTS; ++k) {
        int passengerId = 6 + k;
        int pickup = rnd.pick(g.size());
        int dropoff = rnd.pick(g.size());
        if (dropoff == pickup) dropoff = (pickup + 7) % g.size();
        VehicleType type = static_cast<VehicleType>(rnd.pick(VEHICLE_TYPES));
        double km = g.shortestPath(pickup, dropoff).km;
        rm.requestRide(passengerId, pickup, dropoff, type, suggestedFare(type, km));
    }
}

// ---------- input helpers ----------
static std::string readLine(const std::string& prompt) {
    std::string s;
    std::cout << prompt;
    std::getline(std::cin, s);
    return s;
}

static bool readInt(const std::string& prompt, int& out) {
    std::string s = readLine(prompt);
    try {
        size_t used = 0;
        out = std::stoi(s, &used);
        return used == s.size();
    } catch (...) {
        return false;
    }
}

static bool readDouble(const std::string& prompt, double& out) {
    std::string s = readLine(prompt);
    try {
        size_t used = 0;
        out = std::stod(s, &used);
        return used == s.size();
    } catch (...) {
        return false;
    }
}

// Accepts either a location id or a name such as "f-7".
static int readLocation(const Graph& g, const std::string& prompt) {
    std::string s = readLine(prompt);
    int id = g.findLocation(s);
    if (id != -1) return id;
    try {
        size_t used = 0;
        id = std::stoi(s, &used);
        if (used == s.size() && g.valid(id)) return id;
    } catch (...) {}
    return -1;
}

static bool readVehicle(VehicleType& out) {
    for (int t = 0; t < VEHICLE_TYPES; ++t)
        std::cout << "  [" << t << "] " << vehicleInfo(static_cast<VehicleType>(t)).name << "\n";
    int t;
    if (!readInt("Vehicle type: ", t) || t < 0 || t >= VEHICLE_TYPES) return false;
    out = static_cast<VehicleType>(t);
    return true;
}

// ---------- scripted demo ----------
static void runDemo(const Graph& g, RideManager& rm) {
    auto loc = [&](const char* n) { return g.findLocation(n); };
    const int tariq = 1;
    const int from = loc("F-7"), to = loc("COMSATS");
    const double km = g.shortestPath(from, to).km;
    const double fare = suggestedFare(VehicleType::Economy, km);

    std::cout << "\n== 1. Tariq asks for a quote F-7 -> COMSATS ==\n";
    rm.printQuote(from, to);

    std::cout << "\n== 2. Tariq books an Economy Car and offers the suggested fare ==\n";
    int req = rm.requestRide(tariq, from, to, VehicleType::Economy, fare);
    std::cout << "  Request #" << req << " queued (PKR " << fare << ").\n";
    rm.printPending();

    std::cout << "\n== 3. Economy driver #3 looks at nearby requests (Dijkstra + MinHeap) ==\n";
    rm.printRequestsFor(3);

    std::cout << "\n== 4. Two drivers decide their fare ==\n";
    rm.offerFare(3, req, fare + 100);
    rm.offerFare(7, req, fare + 50);
    rm.printPending();

    std::cout << "\n== 5. Tariq accepts the cheaper counter-offer (driver #7) ==\n";
    int ride = rm.acceptOffer(req, 7);
    rm.printActiveRides();

    std::cout << "\n== 6. Driver arrives, starts the trip, completes at the destination ==\n";
    rm.arriveAtPickup(ride);
    rm.startTrip(ride);
    std::cout << (rm.completeRide(ride) ? "  Ride completed.\n" : "  Could not complete.\n");

    std::cout << "\n== 7. Dispatcher auto-matches the remaining queue (FIFO) ==\n";
    int n = rm.processPending();
    std::cout << "  " << n << " request(s) assigned.\n";
    for (int id = ride + 1; id <= ride + n; ++id) {
        rm.arriveAtPickup(id);
        rm.startTrip(id);
        rm.completeRide(id);
    }
    rm.printPending();

    std::cout << "\n== 8. Ride history (stack, latest first) ==\n";
    rm.printHistory();

    std::cout << "\n== 9. Drivers ==\n";
    rm.printDrivers();
}

static void printMenu() {
    std::cout << "\n=== Intelligent Ride Management System (Islamabad) ===\n"
                 " Map           1. Locations        2. Road network\n"
                 " People        3. Add passenger    4. Add driver        5. Drivers / passengers\n"
                 " Passenger     6. Fare quote       7. Book a ride       8. Accept a driver's offer\n"
                 "               9. Cancel request\n"
                 " Driver       10. Nearby requests 11. Offer a fare     12. Accept at passenger's fare\n"
                 "              13. Arrived at pickup 14. Start trip     15. Complete ride\n"
                 " Dispatcher   16. Pending queue   17. Active rides     18. Ride history\n"
                 "              19. Auto-match pending requests\n"
                 " Admin        20. Remove driver   21. Remove passenger\n"
                 "  0. Exit\n";
}

int main(int argc, char** argv) {
    std::srand(static_cast<unsigned int>(std::time(nullptr)));

    Graph graph;
    buildIslamabadMap(graph);
    RideManager rm(graph);

    if (argc > 1 && std::string(argv[1]) == "--server") {
        int port = 8081;
        if (argc > 2) {
            try { port = std::stoi(argv[2]); } catch (...) {}
        }
        std::string statePath;
        if (argc > 3) {
            statePath = argv[3];
        } else {
            namespace fs = std::filesystem;
            if (fs::exists("backend/include")) statePath = "backend/data/state.json";
            else statePath = "data/state.json";
        }
        return runHttpServer(rm, port, statePath);
    }

    seedPeople(graph, rm);

    if (argc > 1 && std::string(argv[1]) == "--demo") {
        runDemo(graph, rm);
        return 0;
    }

    while (true) {
        printMenu();
        int choice;
        if (!readInt("Choice: ", choice)) {
            if (!std::cin) break;                  // EOF
            std::cout << "Enter a number from the menu.\n";
            continue;
        }
        if (choice == 0) break;

        int a, b;
        switch (choice) {
        case 1: graph.printLocations(); break;
        case 2: graph.printMap(); break;
        case 3: {
            std::string name = readLine("Passenger name: ");
            if (name.empty()) { std::cout << "Name cannot be empty.\n"; break; }
            std::cout << "Added passenger #" << rm.addPassenger(name) << "\n";
            break;
        }
        case 4: {
            std::string name = readLine("Driver name: ");
            VehicleType type;
            if (name.empty() || !readVehicle(type)) { std::cout << "Invalid input.\n"; break; }
            std::string model = readLine("Vehicle model: ");
            std::string plate = readLine("Number plate: ");
            graph.printLocations();
            int loc = readLocation(graph, "Current location (id or name): ");
            if (loc == -1) { std::cout << "Invalid location.\n"; break; }
            std::cout << "Added driver #" << rm.addDriver(name, type, model, plate, loc) << "\n";
            break;
        }
        case 5:
            std::cout << "Drivers:\n";    rm.printDrivers();
            std::cout << "Passengers:\n"; rm.printPassengers();
            break;
        case 6: {
            graph.printLocations();
            int from = readLocation(graph, "Pickup (id or name): ");
            int to = readLocation(graph, "Drop-off (id or name): ");
            rm.printQuote(from, to);
            break;
        }
        case 7: {
            int pid;
            if (!readInt("Passenger id: ", pid)) { std::cout << "Invalid id.\n"; break; }
            graph.printLocations();
            int from = readLocation(graph, "Pickup (id or name): ");
            int to = readLocation(graph, "Drop-off (id or name): ");
            if (from == -1 || to == -1) { std::cout << "Invalid location.\n"; break; }
            rm.printQuote(from, to);
            VehicleType type;
            double fare;
            if (!readVehicle(type) || !readDouble("Your fare (PKR): ", fare)) { std::cout << "Invalid input.\n"; break; }
            int rid = rm.requestRide(pid, from, to, type, fare);
            if (rid != -1) std::cout << "Request #" << rid << " queued. Drivers can now accept or counter-offer.\n";
            break;
        }
        case 8:
            if (!readInt("Request id: ", a) || !readInt("Driver id (from the offer): ", b)) { std::cout << "Invalid id.\n"; break; }
            b = rm.acceptOffer(a, b);
            if (b == -1) std::cout << "No such offer.\n"; else std::cout << "Ride #" << b << " created.\n";
            break;
        case 9:
            if (!readInt("Request id: ", a)) { std::cout << "Invalid id.\n"; break; }
            std::cout << (rm.cancelRequest(a) ? "Request cancelled.\n" : "No such request.\n");
            break;
        case 10:
            if (!readInt("Driver id: ", a)) { std::cout << "Invalid id.\n"; break; }
            rm.printRequestsFor(a);
            break;
        case 11: {
            double fare;
            if (!readInt("Driver id: ", a) || !readInt("Request id: ", b) || !readDouble("Your fare (PKR): ", fare)) {
                std::cout << "Invalid input.\n";
                break;
            }
            std::cout << (rm.offerFare(a, b, fare) ? "Offer sent to the passenger.\n"
                                                    : "Offer refused (wrong vehicle, busy driver or fare out of range).\n");
            break;
        }
        case 12:
            if (!readInt("Driver id: ", a) || !readInt("Request id: ", b)) { std::cout << "Invalid id.\n"; break; }
            b = rm.acceptRequest(a, b);
            if (b == -1) std::cout << "Could not accept.\n"; else std::cout << "Ride #" << b << " created.\n";
            break;
        case 13:
            if (!readInt("Ride id: ", a)) { std::cout << "Invalid id.\n"; break; }
            std::cout << (rm.arriveAtPickup(a) ? "Driver is at the pickup point.\n" : "Not possible now.\n");
            break;
        case 14:
            if (!readInt("Ride id: ", a)) { std::cout << "Invalid id.\n"; break; }
            std::cout << (rm.startTrip(a) ? "Trip started.\n" : "Not possible now.\n");
            break;
        case 15:
            if (!readInt("Ride id: ", a)) { std::cout << "Invalid id.\n"; break; }
            std::cout << (rm.completeRide(a) ? "Ride completed.\n" : "The trip has not started yet.\n");
            break;
        case 16: rm.printPending(); break;
        case 17: rm.printActiveRides(); break;
        case 18: rm.printHistory(); break;
        case 19: {
            int n = rm.processPending();
            std::cout << n << " request(s) assigned.\n";
            break;
        }
        case 20:
            if (!readInt("Driver id: ", a)) { std::cout << "Invalid id.\n"; break; }
            std::cout << (rm.removeDriver(a) ? "Driver removed.\n" : "Not possible (unknown id or on a ride).\n");
            break;
        case 21:
            if (!readInt("Passenger id: ", a)) { std::cout << "Invalid id.\n"; break; }
            std::cout << (rm.removePassenger(a) ? "Passenger removed.\n"
                                                : "Not possible (unknown id, pending request or on a ride).\n");
            break;
        default: std::cout << "Unknown option.\n";
        }
    }
    std::cout << "Goodbye.\n";
    return 0;
}
