#pragma once
// Starter map and records used by the C++ console app and HTTP server.

// ---------- Islamabad / Rawalpindi map (42 locations) ----------
static const char* const SEED_PLACES[] = {
    "Daman-e-Koh", "Faisal Mosque", "Bharakahu", "E-7", "E-11",
    "F-6", "F-7", "F-8", "F-9 Park", "F-10", "F-11",
    "Blue Area", "Centaurus Mall",
    "G-6", "G-7", "G-8", "G-9", "G-10", "G-11", "G-13",
    "Secretariat", "Diplomatic Enclave", "Quaid-i-Azam Uni", "Rawal Lake",
    "Zero Point", "Shakarparian", "Lok Virsa",
    "H-8", "H-9", "H-12 NUST", "Golra Mor",
    "I-8", "I-9", "I-10", "I-11",
    "Faizabad", "COMSATS", "Committee Chowk", "Saddar",
    "Bahria Town", "DHA Phase 2", "Islamabad Airport",
};

// Map drawing coordinates (1240 x 820 canvas), parallel to SEED_PLACES.
struct SeedCoord { int x; int y; };
static const SeedCoord SEED_COORDS[] = {
    {720, 70},  {600, 120}, {1180, 110}, {800, 175}, {400, 175},
    {900, 260}, {800, 260}, {700, 260},  {600, 260}, {500, 260}, {400, 260},
    {985, 320}, {750, 315},
    {900, 375}, {800, 375}, {700, 375},  {600, 375}, {500, 375}, {400, 375}, {230, 375},
    {1070, 270},{1110, 195},{1170, 330}, {1160, 455},
    {830, 465}, {940, 470}, {990, 535},
    {700, 475}, {600, 475}, {330, 485},  {185, 490},
    {700, 575}, {600, 575}, {500, 575},  {400, 575},
    {870, 600}, {1150, 575},{905, 695},  {805, 760},
    {1040, 765},{1160, 700},{95, 670},
};

struct SeedRoad { const char* a; const char* b; double km; };

// Distances are approximate road kilometres; edit freely.
static const SeedRoad SEED_ROADS[] = {
    {"Daman-e-Koh", "Faisal Mosque", 6.0}, {"Daman-e-Koh", "E-7", 4.0},
    {"Faisal Mosque", "E-7", 4.0},        {"Faisal Mosque", "F-8", 3.0},
    {"Faisal Mosque", "E-11", 6.5},
    {"Bharakahu", "Diplomatic Enclave", 7.0}, {"Bharakahu", "Quaid-i-Azam Uni", 6.0},
    {"E-7", "F-7", 1.8},   {"E-7", "F-6", 2.5},
    {"E-11", "F-11", 2.0}, {"E-11", "F-10", 3.0},
    {"F-6", "F-7", 2.0},   {"F-7", "F-8", 2.0},   {"F-8", "F-9 Park", 2.0},
    {"F-9 Park", "F-10", 2.0}, {"F-10", "F-11", 2.5},
    {"F-6", "G-6", 1.8},   {"F-7", "G-7", 1.8},   {"F-9 Park", "G-9", 2.0},
    {"F-10", "G-10", 2.0}, {"F-11", "G-11", 2.0},
    {"F-6", "Blue Area", 1.5}, {"G-6", "Blue Area", 1.6},
    {"Centaurus Mall", "F-8", 1.2}, {"Centaurus Mall", "G-8", 1.5},
    {"Centaurus Mall", "G-7", 1.4}, {"Centaurus Mall", "F-7", 1.5},
    {"G-6", "G-7", 2.0},   {"G-7", "G-8", 2.0},   {"G-8", "G-9", 2.0},
    {"G-9", "G-10", 2.0},  {"G-10", "G-11", 2.0}, {"G-11", "G-13", 4.0},
    {"Blue Area", "Secretariat", 2.5},
    {"Secretariat", "Diplomatic Enclave", 2.0}, {"Secretariat", "Quaid-i-Azam Uni", 5.0},
    {"Diplomatic Enclave", "Quaid-i-Azam Uni", 4.0},
    {"Quaid-i-Azam Uni", "Rawal Lake", 5.0},
    {"Rawal Lake", "COMSATS", 6.0}, {"Rawal Lake", "Shakarparian", 5.5},
    {"Blue Area", "Zero Point", 4.0},
    {"Zero Point", "G-7", 3.0},   {"Zero Point", "G-6", 3.2},
    {"Zero Point", "H-8", 2.5},   {"Zero Point", "Shakarparian", 2.5},
    {"Zero Point", "I-8", 3.5},
    {"Shakarparian", "Lok Virsa", 1.5}, {"Lok Virsa", "Faizabad", 3.0},
    {"H-8", "G-8", 2.5},   {"H-8", "H-9", 2.0},   {"H-8", "I-8", 2.0},
    {"H-9", "G-9", 2.5},   {"H-9", "I-9", 2.0},
    {"I-8", "I-9", 2.0},   {"I-9", "I-10", 2.0},  {"I-10", "I-11", 2.0},
    {"G-10", "I-10", 3.5},
    {"H-12 NUST", "G-13", 3.5}, {"H-12 NUST", "G-11", 3.5},
    {"H-12 NUST", "I-11", 3.0}, {"H-12 NUST", "Golra Mor", 3.0},
    {"Golra Mor", "G-13", 3.0}, {"Golra Mor", "Islamabad Airport", 14.0},
    {"I-11", "Islamabad Airport", 18.0},
    {"I-8", "Faizabad", 3.0},
    {"Faizabad", "Committee Chowk", 4.0}, {"Committee Chowk", "Saddar", 2.5},
    {"Saddar", "I-9", 7.0},
    {"Faizabad", "Bahria Town", 14.0}, {"Bahria Town", "DHA Phase 2", 4.0},
    {"DHA Phase 2", "COMSATS", 12.0},  {"Faizabad", "COMSATS", 9.0},
};

// ---------- people (generated automatically) ----------
static const char* const SEED_DRIVER_NAMES[] = {
    "Usman", "Bilal", "Hamza", "Ali", "Imran", "Zubair", "Kashif", "Faisal",
    "Naveed", "Shahid", "Waqas", "Junaid", "Asad", "Fahad", "Rizwan", "Adnan",
    "Kamran", "Sohail", "Tahir", "Yasir", "Nadeem", "Arif", "Saqib", "Danish",
};
static const char* const SEED_PASSENGER_NAMES[] = {
    "Tariq", "Ahmad", "Salman", "Ujala", "Ayesha", "Hira", "Zainab", "Mariam",
    "Sana", "Fatima", "Omer", "Hassan", "Iqra", "Noor", "Saad", "Areeba",
};
// Models per vehicle type, in VehicleType order (Bike, Rickshaw, Economy, Comfort).
static const char* const SEED_MODELS[4][3] = {
    {"Honda CD-70", "Yamaha YBR-125", "Suzuki GS-150"},
    {"Sazgar Auto", "New Asia Rickshaw", "Tez Raftar"},
    {"Suzuki Alto", "Suzuki WagonR", "Toyota Vitz"},
    {"Toyota Corolla", "Honda City", "Honda Civic"},
};
static const int SEED_INITIAL_REQUESTS = 3;   // from passengers #6 onwards

// Park-Miller "minimal standard" generator. The JS frontend uses the same one.
struct SeedRandom {
    long long s = 20251203;
    long long next() { s = (s * 16807) % 2147483647; return s; }
    int pick(int n) { return static_cast<int>(next() % n); }
};

inline std::string seedPhoneFor(int index, int prefix) {
    std::string num = std::to_string(1234567 + index * 7919);
    if (num.size() > 7) num = num.substr(0, 7);
    return "0" + std::to_string(prefix) + "-" + num;
}
