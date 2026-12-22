CXX      := g++
CXXFLAGS := -std=c++17 -Wall -Wextra -O2 -Iinclude
SRC      := $(wildcard src/*.cpp)
OBJ      := $(SRC:src/%.cpp=build/%.o)
TARGET   := ride_system
LDFLAGS  :=
ifeq ($(OS),Windows_NT)
TARGET   := ride_system.exe
LDFLAGS  += -static
LDFLAGS  += -lws2_32
endif

all: $(TARGET)

$(TARGET): $(OBJ)
	$(CXX) $(OBJ) -o $@ $(LDFLAGS)

build/%.o: src/%.cpp | build
	$(CXX) $(CXXFLAGS) -c $< -o $@

build:
	mkdir -p build

demo: $(TARGET)
	./$(TARGET) --demo

server: $(TARGET)
	./$(TARGET) --server 8081 data/state.json

clean:
	rm -rf build $(TARGET)

.PHONY: all demo server clean
