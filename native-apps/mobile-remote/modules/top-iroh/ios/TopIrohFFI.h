// rust/src/c_api.rs
#pragma once

#include <stdint.h>

// Strings returned here must be released with top_iroh_free.
char *top_iroh_call(const char *request);
char *top_iroh_next_event(uint32_t timeout_ms);
void top_iroh_free(char *s);
