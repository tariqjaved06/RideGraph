#include "HttpServer.h"
#include "Json.h"

#include <algorithm>
#include <cctype>
#include <chrono>
#include <cstdlib>
#include <cstring>
#include <iostream>
#include <map>
#include <sstream>
#include <string>

#ifdef _WIN32
#define WIN32_LEAN_AND_MEAN
#include <winsock2.h>
#include <ws2tcpip.h>
using SocketType = SOCKET;
static constexpr SocketType kInvalidSocket = INVALID_SOCKET;
inline void closeSocket(SocketType s) { closesocket(s); }
#else
#include <arpa/inet.h>
#include <netinet/in.h>
#include <sys/socket.h>
#include <unistd.h>
using SocketType = int;
static constexpr SocketType kInvalidSocket = -1;
inline void closeSocket(SocketType s) { close(s); }
#endif

namespace {

long long currentEpochMs() {
    using namespace std::chrono;
    return duration_cast<milliseconds>(system_clock::now().time_since_epoch()).count();
}

std::string toLowerStr(std::string s) {
    for (char& c : s) c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
    return s;
}

std::map<std::string, std::string> parseQuery(const std::string& query) {
    std::map<std::string, std::string> out;
    std::istringstream iss(query);
    std::string pair;
    while (std::getline(iss, pair, '&')) {
        size_t eq = pair.find('=');
        if (eq == std::string::npos) {
            if (!pair.empty()) out[pair] = "";
        } else {
            out[pair.substr(0, eq)] = pair.substr(eq + 1);
        }
    }
    return out;
}

bool queryInt(const std::map<std::string, std::string>& q, const std::string& k, int& out) {
    auto it = q.find(k);
    if (it == q.end() || it->second.empty()) return false;
    try {
        size_t used = 0;
        out = std::stoi(it->second, &used);
        return used == it->second.size();
    } catch (...) {
        return false;
    }
}

struct HttpRequest {
    std::string method;
    std::string path;
    std::map<std::string, std::string> query;
    std::string body;
    bool rideChat = false;
};

bool readHttpRequest(SocketType client, HttpRequest& req) {
    std::string raw;
    char buf[4096];
    size_t headerEnd = std::string::npos;

    while (headerEnd == std::string::npos) {
        int n = recv(client, buf, sizeof(buf), 0);
        if (n <= 0) return false;
        raw.append(buf, n);
        headerEnd = raw.find("\r\n\r\n");
        if (raw.size() > 1024 * 1024) return false;
    }

    std::string headerBlock = raw.substr(0, headerEnd);
    std::string rest = raw.substr(headerEnd + 4);

    std::istringstream hs(headerBlock);
    std::string requestLine;
    if (!std::getline(hs, requestLine)) return false;
    if (!requestLine.empty() && requestLine.back() == '\r') requestLine.pop_back();

    std::istringstream rl(requestLine);
    std::string target;
    rl >> req.method >> target;
    if (req.method.empty() || target.empty()) return false;

    size_t qPos = target.find('?');
    if (qPos == std::string::npos) {
        req.path = target;
    } else {
        req.path = target.substr(0, qPos);
        req.query = parseQuery(target.substr(qPos + 1));
    }

    size_t contentLength = 0;
    std::string line;
    while (std::getline(hs, line)) {
        if (!line.empty() && line.back() == '\r') line.pop_back();
        size_t colon = line.find(':');
        if (colon == std::string::npos) continue;
        std::string key = toLowerStr(line.substr(0, colon));
        std::string val = line.substr(colon + 1);
        size_t first = val.find_first_not_of(" \t");
        if (first != std::string::npos) val = val.substr(first);
        if (key == "content-length") {
            contentLength = static_cast<size_t>(std::strtoull(val.c_str(), nullptr, 10));
        } else if (key == "x-ridegraph-chat") {
            // A cross-origin browser request cannot supply this header through CORS.
            req.rideChat = val == "1";
        }
    }

    if (contentLength > 2 * 1024 * 1024) return false;
    while (rest.size() < contentLength) {
        int n = recv(client, buf, sizeof(buf), 0);
        if (n <= 0) break;
        rest.append(buf, n);
    }
    if (rest.size() >= contentLength) req.body = rest.substr(0, contentLength);
    else req.body = std::move(rest);
    return true;
}

void sendResponse(SocketType client, int status, const std::string& statusText, const std::string& jsonBody) {
    std::ostringstream oss;
    oss << "HTTP/1.1 " << status << " " << statusText << "\r\n"
        << "Content-Type: application/json; charset=utf-8\r\n"
        << "Content-Length: " << jsonBody.size() << "\r\n"
        << "Access-Control-Allow-Origin: *\r\n"
        << "Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n"
        << "Access-Control-Allow-Headers: Content-Type\r\n"
        << "Cache-Control: no-store\r\n"
        << "Connection: close\r\n\r\n"
        << jsonBody;
    std::string msg = oss.str();
    size_t sent = 0;
    while (sent < msg.size()) {
        int n = send(client, msg.data() + sent, static_cast<int>(msg.size() - sent), 0);
        if (n <= 0) break;
        sent += static_cast<size_t>(n);
    }
}

Json errJson(const std::string& msg) {
    Json o = Json::object();
    o.set("ok", false);
    o.set("error", msg);
    return o;
}

Json okWithState(const RideManager& rm) {
    Json o = Json::object();
    o.set("ok", true);
    o.set("state", rm.snapshotJson());
    return o;
}

Json parseBody(const HttpRequest& req) {
    if (req.body.empty()) return Json::object();
    Json j;
    if (!Json::parse(req.body, j) || !j.isObject()) return Json::object();
    return j;
}

long long bodyNow(const Json& body) {
    long long now = body.get("now").asInt64(0);
    return now > 0 ? now : currentEpochMs();
}

} // namespace

int runHttpServer(RideManager& rm, int port, const std::string& stateFilePath) {
#ifdef _WIN32
    WSADATA wsa;
    if (WSAStartup(MAKEWORD(2, 2), &wsa) != 0) {
        std::cerr << "WSAStartup failed.\n";
        return 1;
    }
#endif

    if (!rm.loadFromFile(stateFilePath)) {
        rm.resetToSeed(currentEpochMs());
        rm.saveToFile(stateFilePath);
        std::cout << "Initialized seed state -> " << stateFilePath << "\n";
    } else {
        std::cout << "Loaded persisted state <- " << stateFilePath << "\n";
    }

    SocketType serverFd = socket(AF_INET, SOCK_STREAM, 0);
    if (serverFd == kInvalidSocket) {
        std::cerr << "Failed to create socket.\n";
        return 1;
    }

    int opt = 1;
#ifdef _WIN32
    setsockopt(serverFd, SOL_SOCKET, SO_EXCLUSIVEADDRUSE, reinterpret_cast<const char*>(&opt), sizeof(opt));
#else
    setsockopt(serverFd, SOL_SOCKET, SO_REUSEADDR, reinterpret_cast<const char*>(&opt), sizeof(opt));
#endif

    sockaddr_in addr{};
    addr.sin_family = AF_INET;
    addr.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    addr.sin_port = htons(static_cast<uint16_t>(port));

    if (bind(serverFd, reinterpret_cast<sockaddr*>(&addr), sizeof(addr)) != 0) {
        std::cerr << "Failed to bind 127.0.0.1:" << port << "\n";
        closeSocket(serverFd);
#ifdef _WIN32
        WSACleanup();
#endif
        return 1;
    }

    if (listen(serverFd, 32) != 0) {
        std::cerr << "Failed to listen on port " << port << "\n";
        closeSocket(serverFd);
#ifdef _WIN32
        WSACleanup();
#endif
        return 1;
    }

    std::cout << "C++ RideManager API listening on http://127.0.0.1:" << port
              << " (state file: " << stateFilePath << ")\n" << std::flush;

    while (true) {
        sockaddr_in clientAddr{};
        socklen_t clientLen = sizeof(clientAddr);
        SocketType client = accept(serverFd, reinterpret_cast<sockaddr*>(&clientAddr), &clientLen);
        if (client == kInvalidSocket) continue;

        HttpRequest req;
        if (!readHttpRequest(client, req)) {
            closeSocket(client);
            continue;
        }

        if (req.method == "OPTIONS") {
            sendResponse(client, 200, "OK", "{}");
            closeSocket(client);
            continue;
        }

        int status = 200;
        std::string statusText = "OK";
        Json resp = Json::object();

        if (req.method == "GET" && req.path == "/api/health") {
            resp.set("ok", true);
        } else if (req.method == "GET" && req.path == "/api/bootstrap") {
            resp = rm.bootstrapJson();
        } else if (req.path == "/api/rides/messages" && !req.rideChat) {
            status = 403;
            statusText = "Forbidden";
            resp = errJson("Open ride messages from the RideGraph app.");
        } else if (req.method == "GET" && req.path == "/api/rides/messages") {
            int rideId = -1, participantId = -1;
            const auto role = req.query.find("role");
            if (role == req.query.end() || !queryInt(req.query, "rideId", rideId) ||
                !queryInt(req.query, "participantId", participantId)) {
                resp = errJson("A ride and participant are required.");
            } else {
                resp = rm.rideMessages(rideId, role->second, participantId);
            }
        } else if (req.method == "POST" && req.path == "/api/rides/messages") {
            const Json body = parseBody(req);
            resp = rm.sendRideMessage(body.get("rideId").asInt(-1), body.get("role").asString(),
                                      body.get("participantId").asInt(-1), body.get("text").asString(),
                                      stateFilePath);
        } else if (req.method == "GET" && req.path == "/api/state") {
            resp = rm.snapshotJson();
        } else if (req.method == "GET" && req.path == "/api/quote") {
            int pickup = -1, dropoff = -1;
            if (!queryInt(req.query, "pickup", pickup) || !queryInt(req.query, "dropoff", dropoff)) {
                resp = Json::object();
                resp.set("quote", Json(nullptr));
            } else {
                resp = Json::object();
                resp.set("quote", rm.quoteJson(pickup, dropoff));
            }
        } else if (req.method == "GET" && req.path == "/api/driver-requests") {
            int driverId = -1;
            if (!queryInt(req.query, "driverId", driverId)) {
                resp = Json::object();
                resp.set("requests", Json::array());
            } else {
                resp = Json::object();
                resp.set("requests", rm.requestsForDriverJson(driverId));
            }
        } else if (req.method == "POST" && req.path == "/api/passengers") {
            Json body = parseBody(req);
            std::string name = body.get("name").asString();
            std::string phone = body.get("phone").asString();
            if (name.empty()) {
                resp = errJson("Passenger name is required.");
            } else {
                std::string err;
                int id = rm.addPassenger(name, phone, body.get("cnic").asString(), &err);
                if (id < 0) resp = errJson(err);
                else {
                    rm.saveToFile(stateFilePath);
                    resp = okWithState(rm);
                    resp.set("id", id);
                }
            }
        } else if (req.method == "POST" && req.path == "/api/passengers/remove") {
            Json body = parseBody(req);
            int id = body.get("passengerId").asInt(-1);
            std::string err;
            if (!rm.removePassenger(id, &err)) {
                resp = errJson(err.empty() ? "Could not remove passenger." : err);
            } else {
                rm.saveToFile(stateFilePath);
                resp = okWithState(rm);
            }
        } else if (req.method == "POST" && req.path == "/api/drivers") {
            Json body = parseBody(req);
            std::string name = body.get("name").asString();
            std::string phone = body.get("phone").asString();
            int type = body.get("type").asInt(-1);
            std::string model = body.get("model").asString();
            std::string plate = body.get("plate").asString();
            int location = body.get("location").asInt(-1);
            std::string err;
            int id = name.find_first_not_of(" \t\r\n") == std::string::npos ? -1 :
                rm.addDriver(name, static_cast<VehicleType>(type), model, plate, location, phone, true, &err,
                             body.get("cnic").asString());
            if (id == -1) {
                resp = errJson(err.empty() ? "Could not add driver." : err);
            } else {
                rm.saveToFile(stateFilePath);
                resp = okWithState(rm);
                resp.set("id", id);
            }
        } else if (req.method == "POST" && req.path == "/api/drivers/cnic") {
            const Json body = parseBody(req);
            std::string err;
            if (!rm.setDriverCnic(body.get("driverId").asInt(-1), body.get("cnic").asString(), &err))
                resp = errJson(err);
            else {
                rm.saveToFile(stateFilePath);
                resp = okWithState(rm);
            }
        } else if (req.method == "POST" && req.path == "/api/drivers/online") {
            Json body = parseBody(req);
            int id = body.get("driverId").asInt(-1);
            bool online = body.get("online").asBool(true);
            rm.setDriverOnline(id, online);
            rm.saveToFile(stateFilePath);
            resp = okWithState(rm);
        } else if (req.method == "POST" && req.path == "/api/drivers/remove") {
            Json body = parseBody(req);
            int id = body.get("driverId").asInt(-1);
            std::string err;
            if (!rm.removeDriver(id, &err)) {
                resp = errJson(err.empty() ? "Could not remove driver." : err);
            } else {
                rm.saveToFile(stateFilePath);
                resp = okWithState(rm);
            }
        } else if (req.method == "POST" && req.path == "/api/requests") {
            Json body = parseBody(req);
            int pid = body.get("passengerId").asInt(-1);
            int pickup = body.get("pickup").asInt(-1);
            int dropoff = body.get("dropoff").asInt(-1);
            int type = body.get("type").asInt(-1);
            double fare = body.get("fare").asDouble(0.0);
            long long now = bodyNow(body);
            std::string err;
            int id = rm.requestRide(pid, pickup, dropoff, static_cast<VehicleType>(type), fare, now, &err, true);
            if (id == -1) {
                resp = errJson(err.empty() ? "Could not create request." : err);
            } else {
                rm.saveToFile(stateFilePath);
                resp = okWithState(rm);
                resp.set("id", id);
            }
        } else if (req.method == "POST" && req.path == "/api/requests/cancel") {
            Json body = parseBody(req);
            int reqId = body.get("requestId").asInt(-1);
            bool ok = rm.cancelRequest(reqId);
            if (ok) rm.saveToFile(stateFilePath);
            resp = ok ? okWithState(rm) : errJson("Request not found.");
        } else if (req.method == "POST" && req.path == "/api/requests/offer") {
            Json body = parseBody(req);
            int driverId = body.get("driverId").asInt(-1);
            int reqId = body.get("requestId").asInt(-1);
            double fare = body.get("fare").asDouble(0.0);
            long long now = bodyNow(body);
            std::string err;
            if (!rm.offerFare(driverId, reqId, fare, now, &err)) {
                resp = errJson(err.empty() ? "Could not send offer." : err);
            } else {
                rm.saveToFile(stateFilePath);
                resp = okWithState(rm);
            }
        } else if (req.method == "POST" && req.path == "/api/requests/accept") {
            Json body = parseBody(req);
            int driverId = body.get("driverId").asInt(-1);
            int reqId = body.get("requestId").asInt(-1);
            long long now = bodyNow(body);
            std::string err;
            int rideId = rm.acceptRequest(driverId, reqId, now, &err);
            if (rideId == -1) {
                resp = errJson(err.empty() ? "Could not accept request." : err);
            } else {
                rm.saveToFile(stateFilePath);
                resp = okWithState(rm);
                resp.set("rideId", rideId);
            }
        } else if (req.method == "POST" && req.path == "/api/requests/accept-offer") {
            Json body = parseBody(req);
            int reqId = body.get("requestId").asInt(-1);
            int driverId = body.get("driverId").asInt(-1);
            long long now = bodyNow(body);
            std::string err;
            int rideId = rm.acceptOffer(reqId, driverId, now, &err);
            if (rideId == -1) {
                resp = errJson(err.empty() ? "Could not accept offer." : err);
            } else {
                rm.saveToFile(stateFilePath);
                resp = okWithState(rm);
                resp.set("rideId", rideId);
            }
        } else if (req.method == "POST" && req.path == "/api/requests/decline-offer") {
            Json body = parseBody(req);
            int reqId = body.get("requestId").asInt(-1);
            int driverId = body.get("driverId").asInt(-1);
            bool ok = rm.declineOffer(reqId, driverId);
            if (ok) rm.saveToFile(stateFilePath);
            resp = okWithState(rm);
            resp.set("ok", ok);
        } else if (req.method == "POST" && req.path == "/api/rides/cancel") {
            const Json body = parseBody(req);
            bool penalized = false;
            std::string err;
            if (!rm.cancelRide(body.get("rideId").asInt(-1), body.get("passengerId").asInt(-1), penalized, &err)) {
                resp = errJson(err);
            } else {
                rm.saveToFile(stateFilePath);
                resp = okWithState(rm);
                resp.set("penalized", penalized);
            }
        } else if (req.method == "POST" && req.path == "/api/rides/cancel-driver") {
            const Json body = parseBody(req);
            std::string err;
            if (!rm.cancelDriverRide(body.get("rideId").asInt(-1), body.get("driverId").asInt(-1), &err))
                resp = errJson(err);
            else {
                rm.saveToFile(stateFilePath);
                resp = okWithState(rm);
            }
        } else if (req.method == "POST" &&
                   (req.path == "/api/rides/review-passenger" || req.path == "/api/rides/review-driver")) {
            const Json body = parseBody(req);
            const double value = body.get("stars").asDouble();
            const int stars = value >= 1 && value <= 5 && std::floor(value) == value
                ? static_cast<int>(value) : 0;
            std::string err;
            const int rideId = body.get("rideId").asInt(-1);
            const std::string& comment = body.get("comment").asString();
            const bool ok = req.path == "/api/rides/review-driver"
                ? rm.reviewDriver(rideId, body.get("passengerId").asInt(-1), stars, comment, &err)
                : rm.reviewPassenger(rideId, body.get("driverId").asInt(-1), stars, comment, &err);
            if (!ok) {
                resp = errJson(err);
            } else {
                rm.saveToFile(stateFilePath);
                resp = okWithState(rm);
            }
        } else if (req.method == "POST" && req.path == "/api/rides/arrive") {
            Json body = parseBody(req);
            int rideId = body.get("rideId").asInt(-1);
            long long now = bodyNow(body);
            std::string err;
            if (!rm.arriveAtPickup(rideId, now, &err)) {
                resp = errJson(err.empty() ? "Not possible now." : err);
            } else {
                rm.saveToFile(stateFilePath);
                resp = okWithState(rm);
            }
        } else if (req.method == "POST" && req.path == "/api/rides/start") {
            Json body = parseBody(req);
            int rideId = body.get("rideId").asInt(-1);
            long long now = bodyNow(body);
            std::string err;
            if (!rm.startTrip(rideId, now, &err)) {
                resp = errJson(err.empty() ? "Not possible now." : err);
            } else {
                rm.saveToFile(stateFilePath);
                resp = okWithState(rm);
            }
        } else if (req.method == "POST" && req.path == "/api/rides/complete") {
            Json body = parseBody(req);
            int rideId = body.get("rideId").asInt(-1);
            long long now = bodyNow(body);
            std::string err;
            if (!rm.completeRide(rideId, now, &err)) {
                resp = errJson(err.empty() ? "Could not complete ride." : err);
            } else {
                rm.saveToFile(stateFilePath);
                resp = okWithState(rm);
            }
        } else if (req.method == "POST" && req.path == "/api/dispatch") {
            Json body = parseBody(req);
            long long now = bodyNow(body);
            int exclude = body.get("excludeDriverId").asInt(-1);
            std::vector<int> rideIds;
            int assigned = rm.processPending(now, exclude, &rideIds);
            rm.saveToFile(stateFilePath);
            resp = okWithState(rm);
            resp.set("assigned", assigned);
        } else if (req.method == "POST" && req.path == "/api/spawn-request") {
            Json body = parseBody(req);
            long long now = bodyNow(body);
            int mePid = body.get("mePassengerId").asInt(-1);
            int type = body.get("type").isNull() ? -1 : body.get("type").asInt(-1);
            std::string err;
            int id = rm.spawnBotRequest(now, mePid, type, &err);
            if (id == -1) {
                resp = errJson(err.empty() ? "Every passenger is busy right now" : err);
            } else {
                rm.saveToFile(stateFilePath);
                resp = okWithState(rm);
                resp.set("id", id);
            }
        } else if (req.method == "POST" && req.path == "/api/tick") {
            Json body = parseBody(req);
            long long now = bodyNow(body);
            int mePid = body.get("mePassengerId").asInt(1);
            int meDid = body.get("meDriverId").asInt(3);
            bool changed = false;
            Json events = rm.tickSimulation(now, mePid, meDid, changed);
            if (changed) rm.saveToFile(stateFilePath);
            resp = okWithState(rm);
            resp.set("events", std::move(events));
            resp.set("changed", changed);
        } else if (req.method == "POST" && req.path == "/api/reset") {
            Json body = parseBody(req);
            long long now = bodyNow(body);
            rm.resetToSeed(now);
            rm.saveToFile(stateFilePath);
            resp = okWithState(rm);
        } else {
            status = 404;
            statusText = "Not Found";
            resp = errJson("Unknown endpoint: " + req.path);
        }

        sendResponse(client, status, statusText, resp.dump());
        closeSocket(client);
    }

    closeSocket(serverFd);
#ifdef _WIN32
    WSACleanup();
#endif
    return 0;
}
