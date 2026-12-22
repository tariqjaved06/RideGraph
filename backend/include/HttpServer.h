#pragma once
#include <string>
#include "RideManager.h"

// Runs a lightweight local HTTP/JSON server backed by RideManager and a persistent state file.
int runHttpServer(RideManager& rm, int port, const std::string& stateFilePath);
