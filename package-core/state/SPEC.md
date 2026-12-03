# State module: specification

Three things from outside this module are kept and may be used by name:

- **Result**, from the result module: a value that is either ok with a value or an error.
- **NiceError**, from the result module: an error with a kind, a message and an optional cause.
  - The kind is a symbol whose description is a short text for the user.
  - The message holds the details.
  - The cause is a thrown error, with its stack.
- **Type strings**, the `type_string` part of the common module: a compact runtime notation for primitive types, including unions and optional values. It is used by the parse module and is the base of the planned runtime types.

The document has four kinds of sections:

- Most sections describe **current behaviour**, which exists today and is relied on.
- Sections marked **planned** describe designs agreed but not built.
- **Open decisions** are collected at the end.
- **Lessons** list what went wrong in the current implementation.

## 1. Purpose and setting

A state is a value that changes over time, which others can read, follow and ask to change. The state module is the backbone of the libraries:

- ts-lib-ui elements bind to states;
- the parse module builds states from fetched data;
- apps talk to device servers whose values are states.

The setting puts constraints on the design:

- **No browser features.** The module is platform independent: no DOM, no window, no browser storage. It runs in plain Node.
- **Runtime performance wins.** The apps are single page apps that run offline on low end hardware.
  - Anything nobody uses must cost nothing: derived states without subscribers, and following trees of states when no one does.
  - Hot paths, like telling subscribers, must not allocate needlessly.
- **Fully typed.**
  - Every capability difference between states is visible to TypeScript, so misuse fails at compile time.
  - The same differences are visible at runtime, so code can narrow at runtime too.
  - Type checking cost matters as well, since the library is large and is checked often.
- **Results everywhere.** Every value a state gives is a Result, and every error is a NiceError.

## 2. Core model

### Values are Results

Reading a state gives a Result. States come in two kinds here:

- a state that can fail gives ok or an error;
- an always-ok state never gives an error, and its types say so, so no error check is needed.

### Owner and consumers

Whoever creates a state holds its owner. The owner can:

- set the value directly, bypassing every check;
- set an error;
- configure the state.

Consumers get the state without owner powers: they read, subscribe and, if it is writable, request writes.

A **read-only view** is a separate object that forwards reading and subscribing. It has no write, no setter and no owner powers:

- narrowing at runtime cannot get write access back from it;
- it is made on first request and reused after that;
- it holds no value or subscribers of its own.

Giving a writable state a read-only type is only a compile-time restriction. The view is the real guard.

### Capabilities

Every state sits on four axes:

- **Sync read.**
  - A sync state has its current value available immediately.
  - An async state only through an asynchronous read.
- **Always ok, or can fail.**
- **Writable, or read-only.**
- **Sync writing**, a refinement of writable sync states. A write completes immediately and gives its result directly.

Each axis also has a runtime flag that matches the compile-time type, so code can narrow either way.

A state can be used wherever a state with fewer guarantees is expected. This must hold for every combination, and in generic code:

- a more capable state, like sync where async is accepted, always ok where can fail is accepted, writable where read-only is accepted, or sync writing where writable is accepted;
- a state of a narrower value type, like a state of two string literals where a state of string is expected;
- a state with a narrower helper type, see Helpers.

### Reading

- **One way to read every kind.** It gives a thenable that resolves once the state has a value. For a sync state the thenable calls its function immediately, not in a microtask.
- **The state itself is not a thenable.** That way an async function can return a state, and awaiting a state gives the state.
- **Direct reads.** Sync states also give their current Result directly. Sync always-ok states give the plain value.

### Subscribing

- **Subscribing.**
  - A function subscribes, optionally being called immediately with the current value.
  - The same function unsubscribes.
- **Queries.** A state tells whether it has subscribers, whether a function is subscribed, and how many there are.
- **Throwing subscribers.** A subscriber that throws is logged and does not stop the others.
- **Subscribers added during a notification.** A subscriber added while a state tells its subscribers of a change is not told that change. If it asked for an immediate call, it gets the whole current value, never a partial change description, see Arrays and objects.
- **When subscribers are told:**
  - Setting the same primitive value again (number, string, boolean, null) tells no one.
  - Objects and arrays always tell, since they may have been changed in place.
  - For errors, see Open decisions.

### Writing

- **One value type.** A state is written with exactly the type it reads. Anything read from a state can be written back, also in generic code.
  - The one addition: an array state also takes change instructions, see Arrays and objects.
  - To accept anything else, like a part of the value or a command, use a separate state, or a writable derived state that translates.
- **A write is a request.** It passes through, in order:
  1. the write gate;
  2. the helper's check;
  3. the setter.

  The setter is a function of the owner that decides how a write is applied. The default checks with the helper, then sets. The write gives a Result saying it was applied, or why not as a NiceError.

- **Check and limit.**
  - A write never clamps.
  - Limit gives the closest acceptable value, for things like sliders that clamp before writing.
  - Check validates a value without applying it.
  - Both use the helper.
- **Write gate.** The owner can gate writing with a boolean state.
  - While the gate is not ok and true, writes and checks fail with a "writing disabled" error, without calling the setter or the helper.
  - Consumers can read and follow the gate, so a UI can show an input as disabled. It is absent when writing is not gated.
  - Read-only views and read-only derived states behave as if the gate were always closed.
  - Writable derived states use the gate of their source.
- **Sync writing.**
  - Write, check and limit give their Results directly.
  - The value is set and the subscribers are told before the write returns.
  - Nothing else runs between two sync writes, apart from those subscribers. So code can undo a first write when a second one is refused, like moving an item between two lists.
  - It needs a sync setter, a helper that checks synchronously and a sync gate.
  - Writable derived states of sync-writing states write synchronously when their translation is synchronous.
  - Read-only views and remote states never write synchronously.
- **Writing a read-only state** is a bug. The error carries a cause whose stack shows the code that tried to write.

## 3. Kinds of states

### Local states

A local state holds its value itself.

- **Initial value.** It starts from a Result, or from a function that runs lazily on first access.
  - Async local states take an async function, which also runs lazily.
  - An initial function that throws gives an "init failed" error, with what it threw as the cause.
- **Owner powers.** The owner sets a Result, an ok value or, on states that can fail, an error.
- **Setter.** The owner may give a custom setter in place of the default one.
- **Shorthands.** There are shorthands for the common cases, made from a plain value: a read-only always-ok state, a writable sync-writing always-ok state, the same for states that can fail, and states that start with an error.

### Remote states

A remote state represents a value held elsewhere, like on a server or a device.

- **Kinds.** It is always async. It is read-only or writable, and always ok or can fail.
- **Three owner functions:**
  - a one-shot fetch, called when the state is read and has no fresh value;
  - a setup, called when the first subscriber arrives, to open a stream or start polling;
  - a teardown, called when the last subscriber leaves.

  Delivering a one-shot value and pushing streamed values are separate owner actions.

- **Timing options:**
  - a timeout, after which waiting reads of a state that can fail get a "no response" error, while an always-ok state keeps waiting and the next read retries;
  - a debounce that batches reads into one fetch;
  - how long a buffered value stays fresh, as a time or "while connected";
  - a retention time that keeps the connection after the last subscriber leaves;
  - for writable states, a write debounce that sends only the last value written within a window.
- **Writing.** A writable remote state has a write action. It gets the written value, or the array change instruction, and gives a Result. A write action that throws gives a "write failed" error with a cause.
- **Equal Results** do not tell subscribers again.

### Derived states

**Common behaviour.** Derived states follow their sources only while they have subscribers themselves. Without subscribers they compute on every read, so a derived state nobody uses costs nothing. Derived states have no helper.

**A proxy** is made from one state. It has three read forms:

- transform the plain value, passing an error on as it is, which gives a proxy of the same kind as the source;
- transform the Result into a Result, which can fail, and is sync when the source is;
- transform the Result into an ok Result, which is always ok and handles the source's errors, and is sync when the source is.

**Writable proxies** exist for each form:

- Without a translation, writes go to the source as they are. The proxy's value type must then be writable to the source, the same or narrower, and the types refuse it otherwise.
- A proxy that changes the type must supply a translation: a write, plus an optional check and limit. All of them go through the source's write gate.
- A proxy can be changed after it is made:
  - to follow another source of the same kind;
  - to get another transform;
  - to get another translation.

  A sync-writing proxy stays sync-writing through these changes. Its subscribers are told the new value.

**A collected state** is made from several states.

- **Transform.** The transform gets all their Results, in order.
  - A map form gets the plain values and passes the first error on as it is, without calling the transform.
  - The transform can be replaced later.
- **Telling.** Subscribers are told in a microtask, so changes in the same cycle are told once.
- **Reads stay current.** Reads in between recompute when a source changed, also inside a subscriber of a source, and also for states derived from the collected one.
- **No sources.** A collected state without sources gives a "no data" error.
- **Writing.** Writable forms take a translation (write, optional check and limit) that gets the written value and the source states. Sync-writing forms take a sync translation.

**Ready-made collected states:**

- the sum of number states;
- how many percent one number state is of another, where a total of zero counts as one;
- the concatenation of string states;

each in every read kind.

**A nested state** is the state inside the value of a state, like the name of the selected person.

- **Selection.**
  - A selection function picks the inner state, or a plain value, out of the outer value.
  - The nested state follows the inner state, and moves to the new inner state when the outer value changes.
  - Nested states chain, to go deeper.
- **Missing inner state.** When the selection can give nothing, an error must be given, which is used while there is no inner state. The types demand it.
- **Errors** of the outer or the inner state are passed on as they are.
- **Kind.** The kind follows from the states:
  - sync when the outer state and every possible inner state are sync;
  - always ok when all are always ok and none can be missing.

  Plain values count as sync and ok.

- **Writing.**
  - Writes go to the current inner state, through its gate.
  - The nested state is writable when every inner value is a writable state.
  - It is sync-writing when all are sync-writing and the outer state is sync.

### Custom states

Library users can make their own kinds of states on a provided base. The write gate is available to them.

## 4. Arrays and objects

- **Change instructions for arrays.** Changes to an array state can be described as instructions:
  - replace whole;
  - push;
  - unshift;
  - pop;
  - shift;
  - splice;
  - change at an index;
  - move from one index to another;
  - delete by value.

  The owner has them as direct operations, plus sort. Consumers send them through writes, and remote write actions receive them.

- **Change descriptions.** The value a subscriber gets carries a description of what changed, so a list can update only the affected items:
  - added at an index, with the items;
  - removed at an index, with the items;
  - changed at an index, with the items;
  - moved from one index to another;
  - fresh, meaning everything is new.

  A subscriber that joins late gets the value as fresh.

- **Applying a description.** Helpers apply a change description to another array, optionally mapping the items. This keeps a derived array in step without rebuilding it.
- **Objects** have the same idea with add, remove and change of keys, and the descriptions added, removed, changed and fresh.

## 5. Trees of states

A value may contain states: directly, inside arrays and objects, at any depth.

**Structure method.** A value can name what is walked instead of itself through a structure method, like a class instance giving an object of its states. A value with its own JSON conversion, like a date, is treated as a plain value and not walked.

**Following a tree.** One subscription is told of changes to the state, or to any state in its value, at any depth. It gets:

- the path from the subscribed state down to the changed one, an index for an array item and a key for an object value, where a state inside a state adds no key;
- the new value;
- the state that changed.

The rules:

- **What is told.** It is told what the changed state tells its own subscribers, not the values states start from. The first value of an async state is not told, the values a remote state is given are.
- **Change descriptions.** During the call, the change description of an array or object value is available.
- **More than one place.** A state found in more than one place is told once per path.
- **One subscription per state.** Each state in the tree is subscribed once, however many tree subscriptions cover it. A tree subscription on a state inside a followed tree reuses what is already followed.
- **Granular changes.** A change made with change instructions walks only the changed items.
- **Cycles.** A state inside its own value, directly or through other states, is told once. The change stops where it comes back to a state it passed.
- **Read-only views** in the tree are told as the view.
- **Added and removed functions.** A function added while a change is told is not told that change. One removed before its turn is not told either.
- **Cost.** The bookkeeping is kept outside the states, so a state no tree subscription reaches pays nothing.
- **Typed paths.** Paths are typed from the value type, exactly up to a fixed depth, then as generic keys. Recursive types must not make the type checker give up.

**JSON export** walks the same tree:

- states are read, and their values written;
- states in error, non-finite numbers, bigints and functions are written as null and logged;
- undefined object fields are left out;
- objects with their own JSON conversion are written by it and not walked.

A compile-time check tells whether a value type can be exported:

- states holding exportable values are allowed;
- for a value with a structure method, what the method gives is checked instead of the class;
- self-referencing types are cut off at a fixed depth.

The ts-lib-ui settings use this check before storing states in browser storage.

## 6. Helpers

A helper is an optional companion of a local or remote state, given when the state is made. It has three roles:

- **Checking and limiting writes**, see Writing.
- **Holding the states that go with the value,** like the limits and unit of a number or the list of an enum. These are states themselves, so limits can change at runtime and the UI follows them.
- **Being told every value change,** like the array helper keeping a length state up to date.

**Access and typing:**

- The state exposes its helper, and its type is part of the state's type. A function can demand:
  - a state with a certain kind of helper, which also accepts helpers that extend it, generic ones included;
  - a state with either that helper or none.

  Leaving the helper type out means any helper or none.

- Each helper kind can be recognised at runtime.

**Sync checking.** A helper checks synchronously when every state it checks with is sync. That decides, at compile time too, whether its state can be sync-writing.

**The kinds:**

- **Number**
  - Options: min, max, step, start offset for the step, decimals and unit, each a state.
  - Check fails above max, below min, off the step from start, and with too many decimals.
  - Min and max themselves are always valid, even when they are off the step.
  - Floating point noise is tolerated.
  - Limit snaps to the step and decimals, then clamps.
- **String**
  - Options: a maximum length in characters and in bytes.
  - Limit truncates.
- **Boolean**: no constraints.
- **Enum**
  - A list of entries keyed by value, each with a name, an optional description and an optional icon.
  - The icon type is supplied by ts-lib-ui through a type registry, so without ts-lib-ui no icon can be given.
  - The list is a state.
  - Check fails when the value is not in the list, where only the list's own keys count. While the list is in error, a check gives the list's error.
- **Enum multi**: a value made of several entries of an enum list.
  - Options: the list, plus a minimum and maximum count.
  - Check requires every value in the list, none twice, and the count within bounds. The order is free.
  - Limit drops values not in the list and duplicates, and keeps the first ones up to the maximum. It never adds, so too few stays too few. With nothing to drop it gives the same array.
- **Array**: gives the length as a state.
- **Object**: no constraints yet.

## 7. Errors

All errors are NiceErrors. Errors the module makes itself have their own kinds. Errors of normal use have only a message. Errors that are not supposed to happen also carry a cause, marked with ✱ below:

- not writable ✱;
- writing disabled;
- no data, for a collected state without states;
- failed to load value, for a throwing initial function ✱;
- no response, for a remote timeout ✱;
- write failed, for a throwing remote write action ✱;
- value too high;
- value too low;
- value not on a step;
- too many decimals;
- text too long;
- value not available, for a value not in an enum list;
- value given twice;
- too many values;
- too few values.

Users put their own kinds into states for their own failures.

## 8. Inputs that take a value or a state

For options like those of UI elements, an input type accepts either an initial value or a state:

- an initial value is applied once;
- a state is followed.

There is a variant for each state kind. The writable variants let the receiver write to the state when one is given. The value type must not itself be a state, since it could not be told apart from the state.

A runtime check tells a state from a value and narrows to the exact state kind. A conversion wraps a plain value in a read-only always-ok state.

## 9. Runtime checks and utilities

- **Kind checks.** Runtime checks tell whether something is a state, and whether it is of each kind, including the sync-writing kinds.
- **Waiting for a value.** A utility waits until a state has a given value, within a timeout.
- **Comparing states.** Utilities compare the values of two states, one asynchronous and one for sync states.

## 10. Built-in state support in ts-lib-ui

The base element of ts-lib-ui (`package-ui/base`), which every element extends, is built around states. A new state module must support all of this.

- **Inputs.**
  - Every element input takes an initial value or a state.
  - An initial value is applied right away.
  - A state is followed, and setting the input again replaces the state it had.
  - An element can get the state an input has now, to write to it when the user changes the value.
- **Following only while shown.**
  - States of inputs, and states an element follows itself, are subscribed only while the element is in the document.
  - An element that is not shown costs nothing for its states, and catches up when it comes back.
  - With the intersection observer of its scrolling parent, an element follows its states only while it is in view, and gets a visibility flag and hook.
  - A hidden element keeps the last values it had, so code must read the states, not elements that can be out of view.
- **Attachments.**
  - An element can attach a state with a function, which is followed under the same rules.
  - The function identifies the attachment, so it can only be attached once per element.
  - An attachment can also be stored under a key, which replaces what was attached under that key before.
- **Faults.**
  - Every error of an input is a fault of the element, shown as an icon with a prompt listing the NiceErrors with their details.
  - Elements can add faults of their own, under their own keys.
- **Access.**
  - Every element has an access input: write, read (inert) or none (hidden).
  - A state in error gives read access.
- **Arrays.**
  - Looping elements and the state_ui module apply an array state's change descriptions to child nodes, touching only the nodes that changed.
  - A node can ask for its index as a state, which follows inserts, removals and moves. Nodes that never ask cost nothing.
- **Size.** The state_ui module gives an element's width and height as states.
- **Form elements.**
  - Values are bound as initial values, writable states (live) or read-only states (shown, and user changes are refused with a warning).
  - A write the state refuses is warned about, and the element shows the state's value again.
  - Settings not given are taken from the value state's helper:
    - min, max, step, start, decimals and unit from a number helper;
    - the maximum length from a string helper;
    - the selections, with names, descriptions and icons, from an enum list.

    They are followed as they change.

  - Elements follow the write gate to show themselves disabled, and limit before writing where they clamp.

## 11. Other consumers

- **The parse module.** Its fetch parser builds async states that can fail, one per member of fetched data. They include writable members, array members with change instructions, and members written whole. It shares the type notation, see the next section.
- **ts-lib-ui settings.** They store states as JSON in browser storage. Their enum settings use string values.
- **ts-lib-ui composition.** It stores layouts, which are trees of states, often inside class instances with structure methods. It follows them with tree subscriptions and exports them as JSON, and it needs the reverse, see the next section.
- **Apps.** They use remote states over websockets and polling against device servers, whose enums are numbers.

## 12. Planned: runtime types and loading from JSON

### Why

Composition needs to load what it exported. A depot feature being built needs to know at runtime what a state holds. Neither is possible while a state does not know its own type at runtime.

### Agreed so far

- **The helper knows the type.** Every helper can say what type of value its state holds. A state without a helper has no known type.
- **The notation is shared.** It is the notation of the parse module's schemas, built on type strings:
  - primitives and their unions, optionally undefined;
  - arrays of any length and of fixed length;
  - tuples;
  - objects with named members;
  - records with any keys.

  It lives in the common module, next to type strings, so parse and state share it. Parse keeps only what it adds on top: defaults, parser functions, and the fetch parser's read and write markers. The type string part has already moved to common.

- **The basic helpers are the basic types.** The number helper holds a number, the string helper a string, the boolean helper a boolean, and so on.
- **Two enum helpers.**
  - String values suit browser storage: they are readable, and survive reordering the enum.
  - Number values are what device servers use.
  - Their types are string or number, and arrays of them for the multi variants. The list is a constraint like a number's limits, not part of the type, since it can change at runtime.
  - Number lists list their entries in ascending order, since object keys are strings at runtime and the helper converts them back.
  - Value checks also check the value's type, so a string cannot pass as a number key.
- **Loading.** A state can be loaded from JSON when its helper can load. Loading checks the parsed JSON against the type, then against the helper's constraints.
- **Helpers with their own loading.** A helper may provide its own loading. This covers values the notation cannot describe, like class instances or maps, and values that need new states made.
- **Values that contain states.** Their type is not declared but found by walking the value, the same way JSON export and tree subscriptions do. Each state found contributes its own helper's type.
  - Loading mirrors export: where the current value holds a state, that part of the JSON is handed to that state's loading instead of replacing it.
  - Walking can only fill states that exist. Making new ones, like more list items than there are now, needs a helper with its own loading.

### Proposed, not yet agreed

- **Helpers made on their own.** Helpers are made without an initial value and passed to the state factory separately. The state's value type then comes from the helper when one is given, so an enum state gets the enum's type without annotations. Remote states can get helpers this way too.
- **The complex case.** It is marked only by the helper having its own loading, with no separate "complex" type in the notation. A marker can be added later if something must tell "complex" apart from "no type".

## 13. Open decisions

- **Equal errors.** Should an error equal to the current one (same kind and message) tell subscribers again?
  - Today remote, proxy and nested states skip it, but local states always tell.
  - Pick one rule for every state.
- **How loading writes.** Should loading from JSON write through the normal write path (gate, check, setter), or set as the owner?
- **Partial loads.** When part of a load fails, should the whole load fail, or should the valid parts be applied and the failures reported per path?
- **Nulls from errors.** How should loading treat the null that JSON export writes for a state that was in error?

## 14. Lessons from the current implementation

- **A separate write type was not needed.** States once had a write type separate from their read type. Nothing used it, and removing it simplified the types and made type checking faster.
- **Value types and assignability.** Conditional types that tested something against the value type, with the value type on the right-hand side of the test, in the types of writing, once broke assignability: a state of number stopped fitting where a state of unknown was expected.
  - Keep the value type only where TypeScript can relate two instantiations.
  - Keep type tests for every substitution in section 2: narrower value type, narrower or extended helper type, more capable kind.
- **Helper given with the initial value.** Giving the helper as a pair with the initial value caused three problems:
  - the state's type came from the initial value rather than the helper, so enum states needed explicit annotations;
  - helpers could not be made without an initial value, so remote states could not get one;
  - the shorthands could not take a helper.
- **Extending helpers.** The helper classes were not exported, so users could not extend them.
- **Leaky helper restrictions.** Some owner types defaulted their helper type to "any", which let any state pass a helper restriction.
- **Type checking cost.** Many small conditional types add up. Measure instantiation counts when changing the core types.
- **The old "related" mechanism.** It duplicated what helpers hold, and was replaced by exposing the helper itself.
