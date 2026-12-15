<!-- © 2026 Dtwo, Inc. -->

# Commonly used Rego built-in functions

The functions below are frequently used in Dtwo policies. All standard OPA Rego built-ins are also available.

### String Matching & Manipulation
- `contains(string, search)` — check if string contains substring
- `startswith(string, prefix)` / `endswith(string, suffix)`
- `lower(string)` / `upper(string)` — case conversion
- `concat(delimiter, array)` — join array elements
- `sprintf(format, values)` — formatted string output
- `split(string, delimiter)` — split string into array
- `indexof(string, search)` — find position of substring
- `trim_space(string)` — trim whitespace

### Regex
- `regex.match(pattern, value)` — test if value matches pattern
- `regex.replace(string, pattern, replacement)` — regex replace

### Object & Collection
- `object.get(obj, key, default)` — safe key access with default
- `object.keys(obj)` — get object keys
- `object.union(a, b)` — merge objects
- `object.remove(obj, keys)` — remove keys from object
- `count(collection)` — length of string/array/set/object
- `sort(array)` — sort array
- `some x in collection` — iteration / membership test

### Encoding
- `json.marshal(x)` / `json.unmarshal(string)` — JSON encode/decode

### Time
- `time.now_ns()` — current time in nanoseconds
- `time.parse_rfc3339_ns(string)` — parse RFC 3339 timestamp
- `time.weekday(ns)` — day of week as string
