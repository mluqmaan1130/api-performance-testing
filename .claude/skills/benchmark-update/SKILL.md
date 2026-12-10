---
name: benchmark-update
description: >
  Use this skill to update a benchmark value in a benchmark file.
  The user provides the config name (or confId), the benchmark key, and the new value.
  Reads scripts/trend-monitoring.json to resolve the target benchmark file, verifies the key
  exists, then applies the update on user confirmation.
---

# 🔧 Benchmark Update

Update a benchmark property value in the benchmark file for a given Testable config.

The user provides:
- The **config name** or **confId** (e.g. "Core V2 Staging", `24652`)
- The **benchmark key** to update (e.g. `client_lookup_median`) — OR an endpoint path if they are not sure of the key
- The **new value** in milliseconds (e.g. `2500`)

---

## Step 1: Resolve the Benchmark File

Read `scripts/trend-monitoring.json`. Under `testable_configs`, find the entry where `name` or `confId` matches what the user provided.

Extract:
- `benchmark_file` — the path to edit (relative to repo root)
- `endpoint_to_benchmark_mappings` — used if the user gave an endpoint path instead of the key directly

**Example lookup:**

```
User: "Core V2 Staging" or confId 24652
→ testable_configs.core_v2_staging
→ benchmark_file: "testable/test_config/v2/core/benchmark_staging.properties"
→ endpoint_to_benchmark_mappings:
    "post /data-platform/v1/client-lookup" → "client_lookup_median"
    "(set password) post /self-service/settings" → "ory_set_password_median"
    ...
```

**If the user gave an endpoint path instead of a key** — look it up in `endpoint_to_benchmark_mappings`. If no exact match, try a case-insensitive partial match on the path.

**If the config is not in `trend-monitoring.json`** — scan `testable/test_scripts/` for a `.jmx` file associated with that config. Inspect it for a `<stringProp>` referencing a benchmark `.properties` or `.csv` file path. Use that as the target file.

---

## Step 2: Verify the Key Exists

Read the resolved benchmark file. Confirm the key is present.

- **If found:** note the current value — you will show it in the next step.
- **If not found:** report the error and list the available keys from that file. Do not proceed.

> The benchmark files use `key=value` format, one entry per line. For `.csv` files, keys appear in the header row.

---

## Step 3: Present the Change and Apply on Confirmation

Always show a summary before writing to the file:

```
Proposed benchmark update:
  File:      <benchmark_file>
  Key:       <key>
  Old value: <current_value>ms
  New value: <new_value>ms

Apply this change?
```

On user confirmation, edit the file — replace `<key>=<old_value>` with `<key>=<new_value>`.

> **Never apply the change without explicit user confirmation.**

---

## Complete Example

```
User: "Update client_lookup_median to 2500 for Core V2 Staging"

Step 1: Read scripts/trend-monitoring.json
  → entry: core_v2_staging (confId: 24652)
  → benchmark_file: testable/test_config/v2/core/benchmark_staging.properties

Step 2: Read testable/test_config/v2/core/benchmark_staging.properties
  → found: client_lookup_median=2290

Step 3: Present change
  File:      testable/test_config/v2/core/benchmark_staging.properties
  Key:       client_lookup_median
  Old value: 2290ms
  New value: 2500ms

  Apply this change?

User: yes
→ Edit file: client_lookup_median=2290 → client_lookup_median=2500
→ Confirm: "Updated client_lookup_median from 2290ms to 2500ms in benchmark_staging.properties."
```

---

## Example — User Provides Endpoint Path Instead of Key

```
User: "Update the benchmark for 'post /data-platform/v1/client-lookup' to 2500ms for Core V2 Staging"

Step 1: Read scripts/trend-monitoring.json
  → core_v2_staging.endpoint_to_benchmark_mappings
  → "post /data-platform/v1/client-lookup" → "client_lookup_median"
  → benchmark_file: testable/test_config/v2/core/benchmark_staging.properties

Step 2: Read benchmark_staging.properties
  → found: client_lookup_median=2290

Step 3: Present and apply (same as above)
```

---

**Files used:** `scripts/trend-monitoring.json` (config lookup) | benchmark file resolved from lookup
**MCP Tools:** None
