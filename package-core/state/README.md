# @chocbite/ts-lib/state

A type-safe state management library for TypeScript with support for synchronous/asynchronous, read-only/writable, and result-based states.

## Overview

The library classifies states along three axes:

- **Sync** — Synchronous (`ROS`, `RES`) or Asynchronous (`ROA`, `REA`)
- **Error** — Always OK (`ROS`, `ROA`) or Error-capable (`RES`, `REA`)
- **Write** — Read-only or Writable (`ROSW`, `ROAW`, `RESW`, `REAW`)

This gives eight state types that cover every combination:

| Type   | Sync | OK-only | Writable |
| ------ | ---- | ------- | -------- |
| `ROS`  | ✓    | ✓       |          |
| `ROSW` | ✓    | ✓       | ✓        |
| `RES`  | ✓    |         |          |
| `RESW` | ✓    |         | ✓        |
| `ROA`  |      | ✓       |          |
| `ROAW` |      | ✓       | ✓        |
| `REA`  |      |         |          |
| `REAW` |      |         | ✓        |

## Quick Start

```typescript
import state from "@chocbite/ts-lib/state";
import { ok } from "@chocbite/ts-lib/result";

// Create a writable, sync, ok-only state
const counter = state.ok_w(0);

// Subscribe to changes (true = call immediately with current value)
counter.sub((result) => {
  console.log("Count:", result.value);
}, true);

// Owner change state value
counter.set(ok(1));

// User request change to state value
counter.write(ok(2));

// Read the current value synchronously
console.log(counter.ok()); // 2
console.log(counter.get()); // ResultOk<2>

// Read the current value asynchronously, works on every kind of state
console.log(await counter.read()); // ResultOk<2>
```

## State Methods

Every state has a common set of methods. The specific state type determines which additional methods are available and how return types are narrowed — all enforced at compile time by TypeScript.

### Common Methods

Available on every state type:

| Method                   | Description                                                                                                                                                                                         |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `read()`                 | The current value as a thenable, `await state.read()`. Gives `ResultOk<T>` on ok-only types, `ResultNice<T>` on error-capable types, see [Errors](#errors) and [Reading a state](#reading-a-state). |
| `sub(fn, immediate?)`    | Subscribe to value changes. Pass `true` to also call `fn` immediately with the current value.                                                                                                       |
| `unsub(fn)`              | Remove a subscription.                                                                                                                                                                              |
| `helper`                 | The helper of the state, see [Helpers](#helpers), with the states that go with the value, like the min and max of a number. `undefined` without one.
| `in_use()`               | Returns the state if it has any subscribers, `undefined` otherwise.                                                                                                                                 |
| `has(fn)`                | Returns the state if `fn` is a current subscriber.                                                                                                                                                  |
| `amount()`               | Returns the subscriber count.                                                                                                                                                                       |
| `proxy(fn)`              | A read only proxy, `fn` gets the result and gives a result. The proxy can fail, and is sync when the state is, see [Proxy States](#proxy-states).                                                   |
| `proxy_map(fn)`          | A read only proxy, `fn` gets the plain value and an error is passed on as it is. The proxy is of the same kind as the state.                                                                        |
| `proxy_ok(fn)`           | A read only ok proxy, `fn` gets the result and gives an ok result. The proxy is sync when the state is.                                                                                             |
| `nested(select, error?)` | The state in the value of the state, `select` picks it, see [Nested States](#nested-states).                                                                                                        |
| `sub_structure(fn)`      | Subscribe to changes of the state and of every state in its value, at any depth, see [Following a tree of states](#following-a-tree-of-states).                                                     |
| `unsub_structure(fn)`    | Remove a structure subscription.                                                                                                                                                                    |

### Narrowed Methods

These methods are only guaranteed on certain state types. TypeScript will error if you call them on the wrong type:

| Method                                           | Available when               | Description                                                                      |
| ------------------------------------------------ | ---------------------------- | -------------------------------------------------------------------------------- |
| `get()`                                          | Sync (`rsync: true`)         | Synchronously read the current `Result` value.                                   |
| `ok()`                                           | Sync + OK-only (`rok: true`) | Synchronously read the unwrapped value directly.                                 |
| `write(value)`                                   | Writable (`writable: true`)  | Request a value change, rejected if `check` fails.                               |
| `limit(value)`                                   | Writable                     | Clamp a value to the valid range via the helper.                                 |
| `check(value)`                                   | Writable                     | Validate a value without applying it.                                            |
| `proxy_w(fn, write?)`, `proxy_w_map(fn, write?)` | Writable                     | Writable versions of `proxy` and `proxy_map`, see [Proxy States](#proxy-states). |
| `proxy_ok_w(fn, write?)`                         | Writable                     | Writable version of `proxy_ok`.                                                  |
| `write_sync(value)`                              | Sync writes (`wsync: true`)  | `write` with the result given directly, see [Sync writes](#sync-writes).         |
| `limit_sync(value)`, `check_sync(value)`         | Sync writes                  | `limit` and `check` with the result given directly.                              |

### Per-Type Narrowing

Each of the eight state types narrows the available methods and result types:

| Type        | `get()`       | `ok()` | `write()/ limit()/ check()` | `read()` result |
| ----------- | ------------- | ------ | --------------------------- | --------------- |
| `StateROS`  | `ResultOk<T>` | `T`    | —                           | `ResultOk<T>`   |
| `StateROSW` | `ResultOk<T>` | `T`    | ✓                           | `ResultOk<T>`   |
| `StateRES`  | `Result<T>`   | —      | —                           | `Result<T>`     |
| `StateRESW` | `Result<T>`   | —      | ✓                           | `Result<T>`     |
| `StateROA`  | —             | —      | —                           | `ResultOk<T>`   |
| `StateROAW` | —             | —      | ✓                           | `ResultOk<T>`   |
| `StateREA`  | —             | —      | —                           | `Result<T>`     |
| `StateREAW` | —             | —      | ✓                           | `Result<T>`     |

Below `StateROSW` and `StateRESW` are `StateROSWS` and `StateRESWS`, writable sync states that also write synchronously, see [Sync writes](#sync-writes).

The four boolean properties `rsync`, `rok`, `writable` and `wsync` act as runtime discriminants matching the same axes:

- **Sync** (`rsync: true`) — enables `get()`, and `ok()` when also ok-only
- **OK-only** (`rok: true`) — narrows the `read()` result to `ResultOk<T>` (value is never an error)
- **Writable** (`writable: true`) — enables `write()`, `limit()`, and `check()`
- **Sync writes** (`wsync: true`) — enables `write_sync()`, `limit_sync()` and `check_sync()`, only on writable sync states

The types form a subtype hierarchy — more specific types are assignable to less specific ones. For example, a `StateROSW<number>` (sync + ok + writable) can be passed anywhere a `StateROS<number>`, `StateROA<number>`, or `State<number>` is expected. A state of a narrower value type fits a wider one too, a `StateROSW<"a" | "b">` is a `StateROSW<string>`.

### Writing with the value type

A state is written with the type it reads, `write`, `check` and `limit` of a `StateROSW<number>` take a `number`. The type of what a state of value type `T` takes is `StateWriteType<T>`, which is `T`, and for an array also the write instructions of `state.a.write`, so `list.write(state.a.write.push(4))` works on a `StateROSW<number[]>`. A value read from a state can always be written back, also in generic code taking a `T`.

What writes a state takes the same type, the setter of a local state, the `write_action` of a remote state and the write of a writable proxy, collected state or nested state. To accept something else, like a part of the value or a command, use a state of its own for it, or a writable proxy or collected state that turns it into the value, see [Proxy States](#proxy-states).

```typescript
function show_sync(s: StateROS<number>) {
  // Sync + OK → get() and ok() available
  console.log(s.ok()); // number — unwrapped value
  console.log(s.get().value); // number — via ResultOk
}

async function show_async(s: StateROA<number>) {
  // Async + OK → no get()/ok(), must read
  const result = await s.read(); // ResultOk<number>
  console.log(result.value); // always ok, no error check needed
}

function handle_errors(s: StateRES<number>) {
  // Sync + Error-capable → get() returns ResultNice<T>
  const result = s.get();
  if (result.ok) console.log(result.value);
  else console.log(result.error.nice); // "Value too high", the details are in result.error.message
}

async function update(s: StateROSW<number>) {
  // Writable → write(), limit(), check() available
  s.write(42);
  // This will only be correct if the state accepts the write
  console.log(s.ok()); // 42
  // If the write is denied it returns an error result with a NiceError saying why
  console.log(await s.write(42));
}
```

Each state type can be narrowed down to a less restricted state type with StateROS being the least restricted and State/StateREA being the most restricted.

```typescript
async function narrowing(s: State<number>) {
  if (s.ok) {
    //State -> StateROXX
    if (s.sync) {
      //StateROXX -> StateROSX
      if (s.writable) {
        //StateROSX -> StateROSW
      }
    }
  }
}
```

## Creating States

### Shorthand state generators

```typescript
state.ok(value); // ROS  — read-only, sync, always ok
state.ok_w(value); // ROSWS — writable, sync, always ok, writes synchronously
state.from(value); // RES  — read-only, sync, error-capable
state.from_w(value); // RESWS — writable, sync, error-capable, writes synchronously
state.err(error); // RES  — read-only, sync, starts with the NiceError error
state.err_w(error); // RESWS — writable, sync, starts with the NiceError error, writes synchronously
```

### Local States

For full control over initial values, use the lower-level local factories. Each accepts a `Result` value:

```typescript
import { ok, err_nice } from "@chocbite/ts-lib/result";

const NOT_CONNECTED = Symbol("Not connected");

const a = state.ros(ok(42)); // ROS
const b = state.rosw(ok(42)); // ROSW
const c = state.res(ok(42)); // RES
const d = state.resw(err_nice(NOT_CONNECTED, "n/a")); // RESW
const g = state.rosws(ok(42)); // ROSWS, see Sync writes
const h = state.resws(ok(42)); // RESWS
```

State generators also accept a function which will be lazily executed at first access of state value:

```typescript
import { ok } from "@chocbite/ts-lib/result";
const f = state.ros(() => ok(42)); // ROS
```

Async local states accept an async function, which is lazily executed at first state access:

```typescript
const e = state.roa(async () => ok(await fetchData()));
const f = state.roaw(async () => ok(await fetchData()));
```

#### Owner

Every local generator returns an **owner** — the full state object that includes both the public state interface and privileged methods for updating it. The owner is what you keep internally; you hand out `state.read_only` or `state.read_write` to consumers.

```typescript
const counter = state.rosw(ok(0));

// Owner methods
counter.set(ok(5)); // set the raw Result value
counter.set_ok(5); // shorthand: wraps the value in ok() for you
counter.set_err(new NiceError(Symbol("Sensor offline"), "fail")); // set an error (only on error-capable states: RES/REA)

// The owner can get basic state types without access to the owner methods for passing on, or just set them to a variable with appropriate typeing
const read_only = counter.read_only; //Returns a read only view as StateROS<number>
const read_only_type: StateROS<number> = counter; //Only read only by type, the owner methods are still there at runtime
const read_write = counter.read_write; // Returns as StateROSW<number>
const read_write_type: StateROSW<number> = counter;
const state = counter.state; // Returns as State<number>
const state_type: State<number> = counter.state;
```

`set` and `set_ok` bypass the setter/validation pipeline — they directly replace the state value and notify subscribers. Setting the number, string, boolean or `null` the state already has tells no one, an object or array always tells, as it can have been changed in place, and so does an error. In contrast, `.write()` is the public API that goes through the setter function, the default setter rejects values the helper's `check` fails. `write` never clamps, call `limit` first when clamping is wanted, like a slider does.

You can also provide a custom setter to control how writes are applied:

```typescript
const NOT_A_NUMBER = Symbol("Not a number");

const limited = state.rosw(ok(0), async (value, owner, old) => {
  // Custom write logic
  if (Number.isNaN(value)) return err_nice(NOT_A_NUMBER, "NaN is not allowed");
  owner.set_ok(Math.min(100, Math.max(0, value)));
  return ok(undefined);
});
```

#### Read only view

`read_only` returns a view, not the state itself. The view forwards reading and subscribing to the state but has no write, setter or owner methods, `writable` is always `false`, `check` and `limit` give a not writable error, and its `write_enabled` gate is always false. Narrowing (`if (s.writable)`, `instanceof`) can not get write access back from it. The view keeps no value or subscribers of its own, it is created on first access of `read_only` and reused after that, so `owner.read_only !== owner` but `owner.read_only === owner.read_only`. Remote, proxy and collected states give a view the same way.

Assigning the owner to a read only type (`const s: StateROS<number> = counter`) is only read only for TypeScript, use `read_only` when handing a state to code that must not write.

#### Write gate

`writable` says whether a state can be written at all. A state can also be disabled for writing temporarily with a write gate, a `State<boolean>` set by the owner. While the gate is not `ok(true)`, `write` and `check` give a not writable error, without calling the setter or helper. The gate is readable as `write_enabled`, so a UI can subscribe to it to show an input as disabled, it is `undefined` when writing is not gated.

```typescript
const logged_in = state.ok_w(false);
const name = state.ok_w("");
name.set_write_enabled(logged_in);
await name.write("a"); // error of kind state.errors.NOT_WRITABLE
logged_in.set_ok(true);
await name.write("a"); // ok
name.set_write_enabled(undefined); // remove the gate
```

Local and remote states have `set_write_enabled`. Writable proxies use the gate of their source, read only proxies and read only views have a gate that is always false. Custom states extending `state.class` run their write through `write_gated` to apply the gate.

#### Sync writes

A state of type `StateROSWS` or `StateRESWS` (`wsync: true`) writes synchronously. `write_sync` gives the result of the write directly, and the value is set and the subscribers are told before it returns. `check_sync` and `limit_sync` are the same for `check` and `limit`. A write can still be refused, by the gate, the helper or the setter, so the result must be checked like the result of `write`. Nothing else runs between two sync writes, apart from the subscribers of the states written, so code like moving an item from one list to another can put the item back when the second list refuses it:

```typescript
function move<T>(from: StateROSWS<T[]>, to: StateROSWS<T[]>, index: number): StateResult<void> {
  const item = from.ok()[index];
  const taken = from.write_sync(state.a.write.splice(index, 1));
  if (taken.err) return taken;
  const given = to.write_sync(state.a.write.push(item));
  if (given.err) from.write_sync(state.a.write.splice(index, 0, item));
  return given;
}
```

`state.ok_w`, `state.from_w` and `state.err_w` write synchronously, and `state.rosws` and `state.resws` make such states with a helper or setter. What they take is limited to what can be done synchronously:

- the setter gives its result directly instead of a promise, `(value, owner, old) => StateResult<void>`;
- the helper checks synchronously, the number, string, enum and enum multi helpers do when every state in their options that they check with is sync, the array and boolean helpers always do;
- the write gate is a sync state, `StateRES<boolean>`.

`write`, `check` and `limit` work on them as on any writable state. Their thenables call the function of `then` at once.

Writable proxies of such states write synchronously too, and so can [collected](#writable-collected-states) and [nested](#nested-states) states, see their sections. Read only views and remote states never write synchronously.

## Subscribing to State

```typescript
// Subscribe — callback receives a ResultNice<T>
const unsub = counter.sub((result) => {
  if (result.ok) {
    console.log(result.value);
  }
});

// Unsubscribe
counter.unsub(unsub);

// Subscribe with immediate invocation
counter.sub(callback, true);

// Reading, the then of a sync state calls the function at once
counter.read().then((result) => {
  console.log(result.value);
});
// await always waits for a microtask
console.log((await counter.read()).value);
```

A subscriber added while the state tells its subscribers of a change, for example by an element made in a subscriber, is not told that change, it only gets the value from `sub(fn, true)`. That value is whole, `state.a.read` and `state.o.read` give it as `fresh`, never the change being told to the others.

## Reading a state

`read()` gives the current value of any state as a thenable, the one way to read that works on every kind. A sync state has its value at once, so the `then` of the thenable calls its function without waiting for a microtask, an async state resolves once it has a value, a remote state fetches it when needed. `get()` and `ok()` read sync states without a thenable.

The state itself is not a thenable, so a promise can resolve to it: an async function can return a state, and `await` of a state gives the state, not its value. Always read with `read()`.

## Deriving a state

A state made from other states is a proxy, a collected state or a nested state:

- **From one state, use a proxy**, `state.proxy_map(...)` and the other proxy methods. It changes the value of that state, and can pass writes back to it, see [Proxy States](#proxy-states).
- **From several states, use a collected state**, `state.c`. It combines their values into one, see [Collected States](#collected-states).
- **From a state in the value of a state, use `nested`**, like the name of the selected person, see [Nested States](#nested-states).

They follow their states only while they have subscribers themselves, so a derived state nobody uses costs nothing. Without subscribers they run their transform on every read, subscribe or keep the value when reading one often. The states of `make_fetch_parser` of `@chocbite/ts-lib/parse` are async states that can fail, so values combined from several members are `state.c.rea_map`, one member changed is `member.proxy_map(...)`.

## Collected States

Combines the values of several states into one. The transform gets the result of every state, in the order the states are given, and returns the result of the collected state. Its subscribers are told in a microtask, so states changed in the same cycle tell them once. Reads in between are current: `get()` and `read()` run the transform when a state changed since, and so do proxies and collected states made from it, also when read in a subscriber of one of the states.

```typescript
const first_name = state.ok("Alice");
const last_name = state.ok("Smith");

const full_name = state.c.ros(
  (vals) => ok(`${vals[0].value} ${vals[1].value}`),
  first_name,
  last_name,
);
// full_name.ok() === "Alice Smith"
```

Available variants: `state.c.ros`, `state.c.roa`, `state.c.res`, `state.c.rea`, the map forms `res_map` and `rea_map` below, and the writable forms below.

### Errors of the states

With `res` and `rea` any state can give an error. **Return the failed result as it is** to pass the error on, it keeps its kind, message and cause, so the error shows where it came from. Returning a new error result works too, for an error that says what failed for the collected value.

```typescript
const temperature_text = state.c.rea(
  ([temperature, unit]) => {
    if (temperature.err) return temperature;
    if (unit.err) return unit;
    return ok(`${temperature.value} ${unit.value}`);
  },
  device.temperature,
  device.unit,
);
```

That is what the map forms do for you, and is the way to write most transforms:

**Map forms, `res_map` and `rea_map`,** give the transform the plain values and make an ok result of what it returns. The first error of the states is passed on as it is, without calling the transform. `set_getter` of such a state still takes the results.

```typescript
const temperature_text = state.c.rea_map(
  ([temperature, unit]) => `${temperature} ${unit}`,
  device.temperature,
  device.unit,
);
```

To report every error instead of the first, `result.all_nice(values, kind)` of `@chocbite/ts-lib/result` makes one error of a kind of your own, with every error of the states inside it:

```typescript
const settings = state.c.rea(
  (values) =>
    result
      .all_nice(values, SETTINGS_INVALID)
      .map(([speed, mode]) => ({ speed, mode })),
  device.speed,
  device.mode,
);
```

### Writable collected states

**Writable forms, `rosw`, `roaw`, `resw`, `reaw`, `resw_map` and `reaw_map`,** take a `StateCollectedWrite` before the states. Each function gets the written value, of the value type of the collected state, and the collected states:

- `write(value, states)` sends the value on, usually by writing parts of it to the collected states, and gives the result of that.
- `check(value, states)` tells if a value can be written, `limit(value, states)` gives the closest value that can. Both are optional, and give the value as it is when left out.

All three go through the write gate, `set_write_enabled(gate)` sets it, see [Write gate](#write-gate). The read only view is not writable.

```typescript
const span = state.c.resw(
  (values) =>
    result.all_nice(values, RANGE_INVALID).map(([min, max]) => max - min),
  {
    write: (value: number, [min, max]) => max.write(min.ok() + value),
    check: async (value) =>
      value >= 0 ? ok(value) : err_nice(RANGE_INVALID, "Span below 0"),
  },
  min,
  max,
);
```

**Sync writable forms, `rosws`, `resws` and `resws_map`,** write synchronously, see [Sync writes](#sync-writes). They take a `StateCollectedWriteSync`, the same with the results given directly, `write_sync(value, states)`, `check_sync(value, states)` and `limit_sync(value, states)`. Their write gate is a sync state.

```typescript
const span = state.c.resws(
  (values) => result.all_nice(values, RANGE_INVALID).map(([min, max]) => max - min),
  { write_sync: (value: number, [min, max]) => max.write_sync(min.ok() + value) },
  min,
  max,
);
```

## Proxy States

Changes the value of one state, for several states use a [collected state](#collected-states).

**Most proxies are made with the methods every state has:**

```typescript
// The function gets the plain value, an error of the state is passed on as it is
const fahrenheit = device.temperature.proxy_map(
  (celsius) => celsius * 1.8 + 32,
);

// The function gets the result and gives a result, to handle or make errors
const checked = device.temperature.proxy((result) =>
  result.ok && result.value > 90
    ? err_nice(TOO_HOT, `${result.value} °C is too hot`)
    : result,
);
```

- **`proxy_map(fn)`** gives a proxy of the same kind as the state: an ok state stays ok, a sync state stays sync.
- **`proxy(fn)`** gives a proxy that can fail, as `fn` can return an error. It is sync when the state is sync.
- **`proxy_ok(fn)`** gives an ok proxy, `fn` gets the result and gives an ok result, so it handles the error of a state that can fail. It is sync when the state is sync.

```typescript
// Shows 0 while the device is offline
const speed = device.speed.proxy_ok((result) => (result.ok ? result : ok(0)));
```

- **They are read only.** Writable states also have **`proxy_w(fn, write?)`**, **`proxy_w_map(fn, write?)`** and **`proxy_ok_w(fn, write?)`**, the same with writes going to the state. A proxy is written with its own value type, like every state, see [Writing with the value type](#writing-with-the-value-type). Without `write`, writes, `check` and `limit` go to the state as they are, so the value type of the proxy must be one the state can be written with, the same type or a narrower one, like a `number` proxy of a `number | undefined` state. A proxy that changes the type needs a `StateProxyWrite`, the types refuse it without:

```typescript
const speed_text = device.speed.proxy_w_map((speed) => `${speed}`, {
  write: (text, source) => source.write(Number(text)),
  check: async (text) =>
    isNaN(Number(text))
      ? err_nice(NOT_A_NUMBER, `${text} is not a number`)
      : ok(text),
});
```

A `StateProxyWrite` has `write(value, source)`, which sends the value on, usually by writing it, changed, to the source. `check(value, source)` and `limit(value, source)` are optional, and give the value as it is when left out. All three go through the write gate of the source. It is the same form as the write of [collected states](#writable-collected-states), with the source in place of the collected states.

**A writable proxy of a state that writes synchronously writes synchronously too**, see [Sync writes](#sync-writes), without `write`, or with a `StateProxyWriteSync`, the same form with the results given directly. A `StateProxyWrite` makes a proxy that does not:

```typescript
const speed_text = device.speed.proxy_w_map((speed) => `${speed}`, {
  write_sync: (text, source) => source.write_sync(Number(text)),
});
speed_text.write_sync("12");
```

**A proxy can be changed after it is made:**

- `set_state(other)` makes it follow another state of the same kind, like a value shown for another device.
- `set_transform_read(fn)` gives it another transform, a function of the result like the one of `proxy`, also for a proxy made with `proxy_map`.
- `set_write(write)` gives it another `StateProxyWrite`, `undefined` writes to the source as it is again.

A proxy that writes synchronously keeps doing so, `set_state` only takes states that write synchronously and `set_write` only a `StateProxyWriteSync`.

Its subscribers are told the new value. A proxy given on as a plain state type, like `StateREA<number>`, has no access to these.

```typescript
const shown = devices[0].temperature.proxy_map((celsius) => `${celsius} °C`);
shown.set_state(devices[1].temperature);
```

## Nested States

`nested(select)` gives the state in the value of a state, `select` picks it from the value. It follows the inner state, and moves to the new inner state when the outer state changes:

```typescript
const selected = state.ok_w({ name: state.ok_w("Ada") });
const name = selected.nested((person) => person.name);
name.ok(); // "Ada"
selected.set_ok({ name: state.ok_w("Bob") }); // name tells "Bob", and no longer follows the name of Ada

const inner = outer.nested((s) => s); // for a State<State<string>>

const place = state.ok({ address: state.ok({ city: state.ok_w("Paris") }) });
const city = place.nested((p) => p.address).nested((a) => a.city); // deeper, by chaining
```

- **`select` can give a plain value**, it is given as it is, or a state or a plain value, like `(p) => p.nickname ?? "none"`.
- **When `select` can give `undefined`** an error is needed, given while there is no inner state, the types refuse it without: `selected.nested((p) => p.nickname, new NiceError(NO_NICKNAME, "has no nickname"))`.
- **An error** of the outer state or the inner state is passed on as it is.
- **The kind follows from the states**: sync when the outer state and every inner state are, ok when they all are and no inner state can be missing, plain values count as sync and ok.
- **Writes go to the current inner state** as they are, through its write gate. It is writable when every inner value is a writable state, use `read_only` to hand it out read only. It writes synchronously, see [Sync writes](#sync-writes), when the state is sync and every inner value is a state that writes synchronously.

## Remote States

Remote states represent asynchronous resources that are fetched on demand or streamed via a subscription. They are always async (`ROA`/`REA`/`ROAW`/`REAW`).

Each remote generator (`state.r.*.from`) takes three callback functions and an optional timing configuration:

- **`once`** — called when the state value is read (one-shot fetch). Call `owner.update_single(value)` to deliver the result.
- **`setup`** — called when the first subscriber arrives. Use this to open a connection or start polling. Call `owner.update_value(value)` to push new values.
- **`teardown`** — called when the last subscriber leaves. Clean up connections here.

```typescript
let ws;
const user_data = state.r.roa.from<User>(
  // once: one-shot fetch when read
  async (owner) => {
    const data = await fetch("/api/user").then((r) => r.json());
    owner.update_single(ok(data));
  },
  // setup: called on first subscription
  (owner) => {
    const ws = new WebSocket("/api/user_subscribe");
    ws.onmessage = (e) => owner.update_value(ok(JSON.parse(e.data)));
  },
  // teardown: called when all subscribers leave
  () => {
    ws.close();
  },
);
```

Timing options control debounce, validity caching, and retention:

```typescript
state.r.rea.from(once, setup, teardown, {
  timeout: 1000, // ms before waiting reads get an error if no response, ok states (roa/roaw) keep waiting and the next read retries
  debounce: 50, // ms to batch multiple reads into one fetch
  validity: 5000, // ms the buffered value stays fresh (or true = while connected, until teardown after retention)
  retention: 200, // ms to keep the connection after last unsubscribe
});
```

Writable remote variants (`state.r.roaw`, `state.r.reaw`) additionally accept a `write_action` callback, which gets the written value, of the value type of the state:

```typescript
const setting = state.r.roaw.from<number>(
  once,
  setup,
  teardown,
  async (value, owner) => {
    await fetch("/api/setting", {
      method: "POST",
      body: JSON.stringify(value),
    });
    return ok(undefined);
  },
  { write_debounce: 300 }, // ms to wait before using the last value written
);
```

Available variants: `state.r.roa`, `state.r.rea`, `state.r.roaw`, `state.r.reaw`.

## Errors

The error of a state is a `NiceError` from `@chocbite/ts-lib/result`: a `kind` symbol whose description is a short text for the user, the `message` with the details, and for a failure caused by a thrown error, that error as `cause`, with its stack. `StateResult<T>` is `ResultNice<T>`. Two errors of the same kind and message count as the same value, so a state that fails the same way again doesn't notify its subscribers.

Errors you put into a state yourself, with `set_err`, `state.err`, `err_nice` from a setter or a remote state, use your own kinds. Make them with `Symbol("…")`, the description is the text the user sees.

Errors of normal use, like a value above its max, have only a message. Errors that aren't supposed to happen have an `Error` as `cause`, marked with ✱ below. For a write to a state that can't be written, its stack shows the code that tried to write.

The state system makes these kinds, in `state.errors`:

| Kind                | Nice text            | When                                                                                                     |
| ------------------- | -------------------- | -------------------------------------------------------------------------------------------------------- |
| `NOT_WRITABLE` ✱    | Not writable         | A write, check or limit on a state that can't be written, a bug.                                         |
| `WRITE_DISABLED`    | Writing disabled     | A write or check while the write gate of the state is closed.                                            |
| `NO_STATES`         | No data              | A collected state without states.                                                                        |
| `INIT_FAILED` ✱     | Failed to load value | The init function of a lazy state threw, the `cause` is what it threw.                                   |
| `TIMED_OUT` ✱       | No response          | A remote state got no value within its timeout.                                                          |
| `WRITE_FAILED` ✱    | Write failed         | The write action of a remote state threw, the `cause` is what it threw.                                  |
| `ABOVE_MAX`         | Value too high       | A number above `max`.                                                                                    |
| `BELOW_MIN`         | Value too low        | A number below `min`.                                                                                    |
| `OFF_STEP`          | Value not on a step  | A number not on `step` from `start`.                                                                     |
| `TOO_MANY_DECIMALS` | Too many decimals    | A number with more than `decimals` decimals.                                                             |
| `TEXT_TOO_LONG`     | Text too long        | A text longer than `max_length` characters or `max_length_bytes` bytes.                                  |
| `NOT_IN_LIST`       | Value not available  | An enum value that isn't in the list. While the list itself is an error, a check gives the list's error. |
| `DUPLICATE_VALUE`   | Value given twice    | An enum multi value with a value in it twice.                                                            |
| `TOO_MANY_VALUES`   | Too many values      | An enum multi value with more values than `max`.                                                         |
| `TOO_FEW_VALUES`    | Too few values       | An enum multi value with fewer values than `min`.                                                        |

```typescript
const result = await temperature.write(150);
if (result.err && result.error.kind === state.errors.ABOVE_MAX) show_max_hint();
```

## Helpers

A local or remote state can have a helper, given when the state is made, like `state.n.help(ok(20), { max })` for a number. The helper checks and limits what is written, and holds the states that go with the value, like the limits of a number or the list of an enum. A state gives it as `helper`, `undefined` for a state without one, like a proxy, a collected or a nested state. The state types carry its type as their second type argument, `StateROSW<number, StateNumberHelperSync>`, so `state.helper.max` is typed. Left out, like in `StateROSW<number>`, it is any helper or none, so a state with any helper fits.

`state.n.is_helper(state.helper)` and the like tell the kind of a helper when its type is not known, `state.e.is_multi_helper` for the enum multi helper.

### Array

States holding arrays get built-in mutation helpers:

```typescript
const list = state.rosw(ok([1, 2, 3]));

list.array.push(4); // [1, 2, 3, 4]
list.array.unshift(0); // [0, 1, 2, 3, 4]
list.array.pop(); // [0, 1, 2, 3]
list.array.shift(); // [1, 2, 3]
list.array.splice(1, 0, 99); // [1, 99, 2, 3]
list.array.splice(0, 1); // [99, 2, 3]
list.array.change(0, 50); // [50, 2, 3]
list.array.move(0, 2); // [2, 3, 50]
list.array.delete(3); // [2, 50]  (removes by value)
list.array.sort((a, b) => a - b);
```

Each mutation is tracked with metadata (`added`, `removed`, `changed`, `moved`, `fresh`).

### Object

States holding objects get field-level mutation helpers:

```typescript
const obj = state.rosw(ok({ a: 1, b: 2 }));

obj.object.change("a", 10); // { a: 10, b: 2 }
obj.object.add("c", 3); // { a: 10, b: 2, c: 3 }
obj.object.remove("b"); // { a: 10, c: 3 }
```

Each mutation is tracked with metadata (`added`, `removed`, `changed`, `fresh`).

### Number

```typescript
const temperature = state.rosw(
  state.n.help(ok(20), {
    min: state.ok(0),
    max: state.ok(100),
    step: state.ok(0.5),
  }),
  true,
);

await temperature.write(150); // error ABOVE_MAX, "150 is bigger than the limit of 100", value unchanged
await temperature.limit(150); // returns ok(100)
await temperature.check(20.3); // error OFF_STEP, "20.3 is not on a step of 0.5"
temperature.helper.min; // state holding 0
```

Options: `min`, `max`, `step`, `start`, `decimals`, `unit` — each is itself a `State`, so limits can be reactive. `check` rejects values outside `min`/`max` and values not on `step`/`start`/`decimals`, except `min` and `max` themselves. When `min`, `max`, `step`, `start` and `decimals` are sync states, the helper also checks synchronously and can be the helper of a state with [sync writes](#sync-writes), `state.rosws(state.n.help(ok(20), { max: state.ok(100) }))`.

Collected states of number states, as `ros`, `roa`, `res` and `rea` like [`state.c`](#collected-states), the ones that can fail pass the first error on as it is:

```typescript
const total = state.n.c.sum.ros(pump_a.flow, pump_b.flow); // the sum of the states
const load = state.n.c.percentage.res(capacity, used); // how many percent used is of capacity, a capacity of 0 counts as 1
```

### String

```typescript
const name = state.rosw(
  state.s.help(ok("hello"), {
    max_length: state.ok(10),
    max_length_bytes: state.ok(10),
  }),
  true,
);

await name.write("this is too long"); // error TEXT_TOO_LONG, "the text is longer than the limit of 10 characters", value unchanged
await name.limit("this is too long"); // returns ok("this is to")
await name.check("this is ææ"); // error TEXT_TOO_LONG, "the text is longer than the limit of 10 bytes"
```

Options: `max_length`, `max_length_bytes`. When both are sync states, the helper also checks synchronously, see [Sync writes](#sync-writes).

`state.s.c.concat` joins string states, without a separator, as `ros`, `roa`, `res` and `rea`:

```typescript
const title = state.s.c.concat.ros(
  device.name,
  state.ok(" - "),
  device.location,
);
```

### Enum

Enum values are strings. The list is an object, which turns number keys into strings, so number keys are rejected by the types.

```typescript
export const Color = {
  Red: "red",
  Green: "green",
  Blue: "blue",
} as const;
export type Color = (typeof Color)[keyof typeof Color];

const list = state.e.list<Color>({
  [Color.Red]: { name: "Red" },
  [Color.Green]: {
    name: "Green",
    description: "The color green, what more is needed",
  },
  [Color.Blue]: {
    name: "Blue",
    description: "I'm blue dabudedabuda",
    icon: () => blue_icon.cloneNode(),
  },
});

const color = state.rosw(
  state.e.help(ok(Color.Red as Color), { list: state.ok(list) }),
  true,
);
```

When the list is a sync state, as here, the helper also checks synchronously, see [Sync writes](#sync-writes).

### Enum multi

A state holding several values of an enum list, like the choices of a multi select, takes the list with `state.e.help_multi`, and optionally `min` and `max`, the fewest and most values it can have:

```typescript
const colors = state.rosw(
  state.e.help_multi(ok<Color[]>([Color.Red]), {
    list: state.ok(list),
    min: state.ok(1),
    max: state.ok(2),
  }),
  true,
);
await colors.write([Color.Green, Color.Blue]); // ok
await colors.write([Color.Red, Color.Red]); // DUPLICATE_VALUE
await colors.limit([Color.Red, Color.Green, Color.Blue]); // ok([Color.Red, Color.Green])
```

- **A check** passes when every value is in the list, none is given twice, and the count is within `min` and `max`. The order of the values is free. While the list is an error, a check gives the list's error.
- **A limit** drops values not in the list or given twice, and keeps the first values up to `max`. It can't add values, so too few stay too few. With nothing to drop it gives the same array.
- **The helper** has `list`, `min` and `max`. `state.e.is_multi_helper` tells it apart from the helper of a single enum, which `state.e.is_helper` is for.

When the list, `min` and `max` are sync states, the helper also checks synchronously.

### Boolean

```typescript
const flag = state.rosw(state.b.help(ok(true)), true);
```

## Type Guards

Check state types at runtime:

```typescript
state.is.state(obj); // Is any state?
state.is.ros(obj); // Is ROS?
state.is.rosw(obj); // Is ROSW?
state.is.res(obj); // Is RES?
// ... and so on for all eight types
state.is.rosws(obj); // Writes synchronously and is ok?
state.is.resws(obj); // Writes synchronously?
```

## Initial Value or State

`StateOrVal<T>` is either an initial value or a state giving the value. It is meant for inputs, like element options, where a user can give a value to start from or bind a state. An initial value is applied once and not followed, a state is followed, so a value changed from outside must be a state. A receiver that changes the value itself, like an element the user changes, starts from an initial value and keeps its changes.

There is one variant per state type, `StateOrValROS<T>`, `StateOrValROSW<T>` and so on, also `StateOrValROSWS<T>` and `StateOrValRESWS<T>` for states that write synchronously, each is `T | StateXXX<T>`. A writable variant lets the receiver write to the state when one is given, an initial value has nothing to write to.

The value type must not itself be a state, as it could not be told apart from the state.

```typescript
function show(text: StateOrValRES<string>) {
  // Narrows to the exact state type, the else branch is the initial value
  if (state.is.state_of(text)) text.sub((result) => console.log(result), true);
  else console.log(text);
}

function edit(value: StateOrValROSW<number>) {
  if (state.is.state_of(value)) value.write(5); // StateROSW<number>
}

// Returns the state, or the initial value wrapped in a read only ok state,
// for when a state is needed, like to pass on or hand out
const scale = state.as_state(options.scale ?? 1); // StateOrValROSW<number> gives StateROS<number>
```

`as_state` returns the read only type matching the input, `StateOrValROSW` and `StateOrValROS` give `StateROS`, `StateOrValRES` gives `StateRES` and so on.

## Following a tree of states

`sub_structure(fn)` tells `fn` when the state, or any state in its value, changes, at any depth: states holding states, and states inside arrays and objects, the same tree `to_json` writes. It is for state holding a tree of data, like a page of widgets stored whenever anything on it changes. `unsub_structure(fn)` stops it.

```typescript
const x = state.ok_w(1);
const widgets = state.ok_w([{ path: "/a", options: { x: x.state } }]);
const page = state.ok({ width: 800, widgets: widgets.state });
const told: StateStructureSub = (path, value, changed) => console.log(path, value, changed);
page.sub_structure(told);
x.set_ok(2); // ["widgets", 0, "options", "x"], ok(2), x.state
widgets.array.unshift({ path: "/b", options: { x: state.ok_w(3).state } }); // ["widgets"]
x.set_ok(4); // ["widgets", 1, "options", "x"]
widgets.set_ok([]); // ["widgets"], x is no longer followed
page.unsub_structure(told);
```

- `fn` gets the path from the state subscribed to down to the state that changed, an index for an array item and a key for an object value, `[]` when it is the state itself. A state inside a state adds no key. It also gets the new value and the state that changed.
- It is told what the changed state tells its subscribers, not the values it starts from. The first value of an async state is not told, as the state does not tell its subscribers either, the values a remote state is given are.
- During the call the value of an array or object still carries its change list, `state.a.read(value.value)` gives the change, like in a subscriber of the state.
- A state found in more than one place is told once per path.
- Every state in the tree is subscribed to once, however many structure subscriptions cover it, `sub_structure` on a state inside a followed tree uses what is already followed. A change of an array or object made with its helper methods only walks the items that changed.
- A state inside its own value, directly or through other states, is told once, the change stops where it comes back to a state it passed.
- A read only view in the tree is told as the view, not as the state it views.
- A function added while a change is told is not told that change, one removed before its turn is not told either.

The path is typed by the value of the state:

```typescript
const a = state.ok_w(1);
state.ok([{ a: a.state }]).sub_structure((path) => {}); // path is [] | [number, "a"]
state.ok({ a: { b: a.state } }).sub_structure((path) => {}); // path is [] | ["a", "b"]
```

A type holding itself, like a tree of groups holding groups, has endless paths. The type is exact for 10 levels, where each key and each state inside a state counts as one, the keys after that are `StateStructureKey[]` (`string | number`). A value of type `any` or `unknown` gives `StateStructureKey[]`. `value` is typed `StateResult<unknown>` and the state `State<unknown, any>`, checking the path does not narrow them.

### STRUCTURE_KEY

A value can give what is walked instead of itself with a method named `state.STRUCTURE_KEY`, like a class instance holding states. Paths go through the keys of what it gives. `to_json` uses the same key, and so does the `StateJsonCompatible` type, which checks what the method gives instead of the class, so a class with methods can be stored when it gives JSON values and states:

```typescript
class Point {
  readonly x = state.ok_w(0);
  move(by: number) {
    this.x.set_ok(this.x.ok() + by);
  }
  [state.STRUCTURE_KEY]() {
    return { x: this.x.state };
  }
}
```

`StateJsonCompatible` also takes types that hold themselves, like a tree of groups holding groups. It checks 30 levels deep, a type holding itself is cut off there, and deeper levels count as JSON, so a function nested deeper than that in plain data is not found.

## Utilities

```typescript
// Wait until a state has a value, true when it did within the timeout (ms, default 500), false when not
const reached = await state.u.await_value(5, myState, 1000);

// Compare the values of any two states with ===, false when either is in error
const equal = await state.u.compare(stateA, stateB);

// The same for two sync states, without a promise
const equal_sync = state.u.compare_sync(stateA, stateB);
```

## License

MIT
