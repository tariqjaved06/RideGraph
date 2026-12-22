#pragma once
#include <cmath>
#include <cstdint>
#include <map>
#include <string>
#include <vector>

// Minimal C++17 JSON value, parser, and serializer (no external libraries).
class Json {
public:
    enum class Type { Null, Bool, Number, String, Array, Object };
    using Array = std::vector<Json>;
    using Object = std::map<std::string, Json>;

    Json() : type_(Type::Null) {}
    Json(std::nullptr_t) : type_(Type::Null) {}
    Json(bool b) : type_(Type::Bool), bool_(b) {}
    Json(int n) : type_(Type::Number), num_(static_cast<double>(n)), isInt_(true), int_(n) {}
    Json(long long n) : type_(Type::Number), num_(static_cast<double>(n)), isInt_(true), int_(n) {}
    Json(double n) : type_(std::isfinite(n) ? Type::Number : Type::Null), num_(n) {}
    Json(const char* s) : type_(Type::String), str_(s ? s : "") {}
    Json(std::string s) : type_(Type::String), str_(std::move(s)) {}
    Json(Array arr) : type_(Type::Array), arr_(std::move(arr)) {}
    Json(Object obj) : type_(Type::Object), obj_(std::move(obj)) {}

    static Json array() { return Json(Array{}); }
    static Json object() { return Json(Object{}); }

    Type type() const { return type_; }
    bool isNull() const { return type_ == Type::Null; }
    bool isBool() const { return type_ == Type::Bool; }
    bool isNumber() const { return type_ == Type::Number; }
    bool isString() const { return type_ == Type::String; }
    bool isArray() const { return type_ == Type::Array; }
    bool isObject() const { return type_ == Type::Object; }

    bool asBool(bool def = false) const { return isBool() ? bool_ : def; }
    int asInt(int def = 0) const {
        if (!isNumber()) return def;
        return isInt_ ? static_cast<int>(int_) : static_cast<int>(std::llround(num_));
    }
    long long asInt64(long long def = 0) const {
        if (!isNumber()) return def;
        return isInt_ ? int_ : std::llround(num_);
    }
    double asDouble(double def = 0.0) const { return isNumber() ? num_ : def; }
    const std::string& asString() const {
        static const std::string empty;
        return isString() ? str_ : empty;
    }
    std::string asString(const std::string& def) const { return isString() ? str_ : def; }

    const Array& asArray() const {
        static const Array empty;
        return isArray() ? arr_ : empty;
    }
    Array& asArrayMut() { return arr_; }
    const Object& asObject() const {
        static const Object empty;
        return isObject() ? obj_ : empty;
    }
    Object& asObjectMut() { return obj_; }

    void push(Json v) {
        if (type_ != Type::Array) { *this = array(); }
        arr_.push_back(std::move(v));
    }
    void set(const std::string& k, Json v) {
        if (type_ != Type::Object) { *this = object(); }
        obj_[k] = std::move(v);
    }
    bool has(const std::string& k) const {
        return isObject() && obj_.find(k) != obj_.end();
    }
    const Json& get(const std::string& k) const {
        static const Json nullVal;
        if (!isObject()) return nullVal;
        auto it = obj_.find(k);
        return it == obj_.end() ? nullVal : it->second;
    }

    std::string dump(int indent = -1) const;
    static bool parse(const std::string& text, Json& out);

private:
    Type type_ = Type::Null;
    bool bool_ = false;
    double num_ = 0.0;
    bool isInt_ = false;
    long long int_ = 0;
    std::string str_;
    Array arr_;
    Object obj_;

    void writeTo(std::string& out, int indent, int depth) const;
};
