import { IS } from "./helpers/is";
import { STATE_ARRAY_READ_KEY, STATE_OBJECT_READ_KEY } from "./helpers/read_keys";
import type { StateArrayReadTypes } from "./helpers/array";
import type { StateObjectReadTypes } from "./helpers/object";
import {
  STATE_STRUCTURE_KEY,
  type State,
  type StateResult,
  type StateStructureKey as Key,
  type StateStructureSub,
  type StateSub,
} from "./types";

//The states covered by structure subscriptions form a graph of nodes, one node per state, kept outside the states,
//so a state no structure subscription reaches has no node and costs nothing.
//A node subscribes once to its state, however many structure subscriptions cover it, and finds the states in its value,
//it adds a link to the node of each, a change of a state goes up through the links, each adding its keys to the path.
//A state found in more than one place has a link per place, so its changes are told once per path.

type AnyState = State<unknown, any>;

/**One change on its way up the graph, from the node of the state that changed to the structure subscribers*/
interface Change {
  /**The keys from the state that changed upwards, the path is them reversed*/
  readonly keys: Key[];
  /**The nodes the change has passed, a node passed again is a state inside its own value, where the change stops*/
  readonly nodes: Node[];
  readonly value: StateResult<unknown>;
  readonly state: AnyState;
}

/**What a node tells its changes, a structure subscriber or the link of a node holding its state*/
interface Listener {
  /**Removed while a change was being told, a node tells the listeners it had when the change started*/
  dead: boolean;
  tell(change: Change): void;
}

class Subscriber implements Listener {
  dead = false;
  readonly func: StateStructureSub<any>;
  constructor(func: StateStructureSub<any>) {
    this.func = func;
  }
  tell(change: Change): void {
    try {
      this.func(change.keys.slice().reverse(), change.value, change.state);
    } catch (e) {
      console.error("Failed while calling structure subscriber ", e, change.state, this.func);
    }
  }
}

/**A place in the value of a node, the item at an index of an array, the value at a key of an object, or the value itself*/
interface Entry {
  /**Changed when entries are added or removed before it in an array, undefined for the value itself*/
  key: Key | undefined;
  readonly links: Link[];
}

/**A state found in an entry, keys is the path from the entry to the state*/
class Link implements Listener {
  dead = false;
  readonly parent: Node;
  readonly entry: Entry;
  readonly keys: Key[];
  readonly child: Node;
  constructor(parent: Node, entry: Entry, keys: Key[], child: Node) {
    this.parent = parent;
    this.entry = entry;
    this.keys = keys;
    this.child = child;
  }
  tell(change: Change): void {
    const parent = this.parent;
    if (change.nodes.includes(parent)) return;
    const keys = this.keys;
    const path = change.keys;
    for (let i = keys.length - 1; i >= 0; i--) path.push(keys[i]!);
    const key = this.entry.key;
    if (key !== undefined) path.push(key);
    change.nodes.push(parent);
    parent.tell(change);
    change.nodes.pop();
    if (key !== undefined) path.pop();
    for (let i = 0; i < keys.length; i++) path.pop();
  }
}

const NODES = new WeakMap<AnyState, Node>();

function node_of(state: AnyState): Node {
  let node = NODES.get(state);
  if (!node) NODES.set(state, (node = new Node(state)));
  return node;
}

/**What is walked instead of a value, what it gives with STATE_STRUCTURE_KEY, or the value itself*/
function structure_of(value: object): unknown {
  return (value as { [STATE_STRUCTURE_KEY]?: () => unknown })[STATE_STRUCTURE_KEY]?.() ?? value;
}

/**The objects and arrays on the path being walked, an object inside itself is walked once*/
const WALKING: object[] = [];

/**Adds the states in a value to found with the keys to them, going into arrays and objects but not into states,
 * objects writing themselves to JSON are values, like dates, to_json does not go into them either*/
function find(value: unknown, keys: Key[], found: [Key[], AnyState][]): void {
  if (typeof value !== "object" || value === null) return;
  const walked = structure_of(value);
  if (IS.state(walked)) {
    found.push([keys.slice(), walked]);
    return;
  }
  if (typeof walked !== "object" || walked === null || WALKING.includes(walked)) return;
  if (Array.isArray(walked)) {
    WALKING.push(walked);
    for (let i = 0; i < walked.length; i++) {
      keys.push(i);
      find(walked[i], keys, found);
      keys.pop();
    }
    WALKING.pop();
    return;
  }
  if (typeof (walked as { toJSON?: unknown }).toJSON === "function") return;
  WALKING.push(walked);
  for (const key of Object.keys(walked)) {
    keys.push(key);
    find((walked as Record<string, unknown>)[key], keys, found);
    keys.pop();
  }
  WALKING.pop();
}

/**Whether two entries hold the same states at the same keys, then the old one is kept instead of linking again*/
function same(entry: Entry, found: [Key[], AnyState][]): boolean {
  const links = entry.links;
  if (links.length !== found.length) return false;
  for (let i = 0; i < links.length; i++) {
    const link = links[i]!;
    const [keys, state] = found[i]!;
    if (link.child.state !== state || link.keys.length !== keys.length) return false;
    for (let k = 0; k < keys.length; k++) if (link.keys[k] !== keys[k]) return false;
  }
  return true;
}

class Node {
  readonly state: AnyState;
  /**Replaced instead of changed, so a change is told to the listeners there were when it started*/
  #listeners: Listener[] = [];
  #subscribers?: Map<StateStructureSub<any>, Subscriber>;
  #live = false;
  /**A value came to the subscriber before the first read resolved, which then is not walked*/
  #walked = false;
  #func?: StateSub<any>;

  //Where the states in the value are, only one is set, by the kind of the value
  /**The value is a state, or gives a state with STATE_STRUCTURE_KEY*/
  #single?: Entry;
  /**The value is an array, an entry per index, undefined where the item holds no state*/
  #array?: (Entry | undefined)[];
  /**The value is an object, an entry per key holding states*/
  #object?: Map<string, Entry>;
  /**The array or object the entries are of, a change list is only applied to the same array or object*/
  #of?: object;

  constructor(state: AnyState) {
    this.state = state;
  }

  //#Listeners
  subscribe(func: StateStructureSub<any>): void {
    const subscribers = (this.#subscribers ??= new Map());
    if (subscribers.has(func)) {
      console.error("Function already registered as structure subscriber", this.state, func);
      return;
    }
    const subscriber = new Subscriber(func);
    subscribers.set(func, subscriber);
    this.#add(subscriber);
  }
  unsubscribe(func: StateStructureSub<any>): void {
    const subscriber = this.#subscribers?.get(func);
    if (!subscriber) {
      console.error("Structure subscriber not found with state", this.state, func);
      return;
    }
    this.#subscribers!.delete(func);
    this.#remove(subscriber);
  }
  #add(listener: Listener): void {
    this.#listeners = [...this.#listeners, listener];
    if (!this.#live) this.#start();
  }
  #remove(listener: Listener): void {
    listener.dead = true;
    this.#listeners = this.#listeners.filter((l) => l !== listener);
    if (!this.#live) return;
    if (this.#listeners.length === 0) this.#stop();
    //What is left can be links of states inside this state's own value, which keep each other without a subscriber
    else if (!this.#subscribers?.size) stop_unrooted(this);
  }
  /**The nodes holding this node, for finding states that hold each other*/
  parents(): Node[] {
    const parents: Node[] = [];
    for (const l of this.#listeners) if (l instanceof Link) parents.push(l.parent);
    return parents;
  }
  get subscribed(): boolean {
    return !!this.#subscribers?.size;
  }
  link(link: Link): void {
    this.#add(link);
  }
  unlink(link: Link): void {
    this.#remove(link);
  }

  /**Tells a change to the listeners this node has now*/
  tell(change: Change): void {
    const listeners = this.#listeners;
    for (let i = 0; i < listeners.length; i++) {
      const listener = listeners[i]!;
      if (!listener.dead) listener.tell(change);
    }
  }

  //#Lifetime
  #start(): void {
    this.#live = true;
    //Subscribes before reading, so no change is missed between the read and the subscription
    this.#func = this.state.sub(this.#changed);
    this.state.read().then((value) => {
      //The value given before the first read is newer than the read
      if (this.#live && !this.#walked) this.#walk(value);
    });
  }
  #stop(): void {
    if (!this.#live) return;
    this.#live = false;
    if (NODES.get(this.state) === this) NODES.delete(this.state);
    this.state.unsub(this.#func!);
    for (const l of this.#listeners) l.dead = true;
    this.#listeners = [];
    this.#subscribers = undefined;
    const old = this.#entries();
    this.#single = this.#array = this.#object = this.#of = undefined;
    unlink(old);
  }
  /**Stops this node, for stop_unrooted*/
  stop(): void {
    this.#stop();
  }
  get live(): boolean {
    return this.#live;
  }

  //#Changes
  /**Told what the state tells its subscribers, an async state that gets its first value without telling it is not told either*/
  readonly #changed = (value: StateResult<unknown>): void => {
    this.#walked = true;
    this.#update(value);
    if (this.#live) this.tell({ keys: [], nodes: [this], value, state: this.state });
  };

  /**Updates the entries from a new value, by its change list when it has one, otherwise by walking all of it*/
  #update(value: StateResult<unknown>): void {
    const v = value.ok ? value.value : undefined;
    if (typeof v !== "object" || v === null) {
      if (this.#single || this.#array || this.#object) this.#walk(value);
      return;
    }
    if (v === this.#of) {
      if (this.#array) {
        const list = (v as { [STATE_ARRAY_READ_KEY]?: StateArrayReadTypes<unknown>[] })[
          STATE_ARRAY_READ_KEY
        ];
        if (list && this.#apply_array(list, (v as unknown[]).length)) return;
      } else if (this.#object) {
        const list = (v as { [STATE_OBJECT_READ_KEY]?: StateObjectReadTypes<unknown>[] })[
          STATE_OBJECT_READ_KEY
        ];
        if (list && this.#apply_object(list)) return;
      }
    }
    this.#walk(value);
  }

  /**Finds the states of the whole value, keeping the entries that hold the same states*/
  #walk(value: StateResult<unknown>): void {
    const old_single = this.#single;
    const old_array = this.#array;
    const old_object = this.#object;
    this.#single = this.#array = this.#object = this.#of = undefined;
    const kept = new Set<Entry>();
    const v = value.ok ? value.value : undefined;
    if (typeof v === "object" && v !== null) {
      const walked = structure_of(v);
      if (IS.state(walked)) {
        this.#single =
          old_single?.links[0]?.child.state === walked
            ? keep(old_single, kept)
            : this.#entry(undefined, walked);
      } else if (Array.isArray(walked)) {
        if (walked === v) this.#of = v;
        const entries: (Entry | undefined)[] = [];
        for (let i = 0; i < walked.length; i++) {
          const found = found_in(walked[i]);
          const old = old_array?.[i];
          if (!found) entries.push(undefined);
          else if (old && same(old, found)) entries.push(keep(old, kept));
          else entries.push(this.#entry_found(i, found));
        }
        this.#array = entries;
      } else if (
        typeof walked === "object" &&
        walked !== null &&
        typeof (walked as { toJSON?: unknown }).toJSON !== "function"
      ) {
        if (walked === v) this.#of = v;
        const entries = new Map<string, Entry>();
        for (const key of Object.keys(walked)) {
          const found = found_in((walked as Record<string, unknown>)[key]);
          if (!found) continue;
          const old = old_object?.get(key);
          entries.set(key, old && same(old, found) ? keep(old, kept) : this.#entry_found(key, found));
        }
        this.#object = entries;
      }
    }
    const gone: Entry[] = [];
    if (old_single && !kept.has(old_single)) gone.push(old_single);
    if (old_array) for (const e of old_array) if (e && !kept.has(e)) gone.push(e);
    if (old_object) for (const e of old_object.values()) if (!kept.has(e)) gone.push(e);
    unlink(gone);
  }

  /**Applies the change list of the array to the entries, false when they do not match the array after, then it is walked*/
  #apply_array(list: StateArrayReadTypes<unknown>[], length: number): boolean {
    const entries = this.#array!;
    const gone: Entry[] = [];
    for (const change of list) {
      switch (change.type) {
        case "added": {
          const added = change.items.map((item, i) => this.#entry_of(change.index + i, item));
          entries.splice(change.index, 0, ...added);
          reindex(entries, change.index + added.length);
          break;
        }
        case "removed": {
          for (const e of entries.splice(change.index, change.items.length)) if (e) gone.push(e);
          reindex(entries, change.index);
          break;
        }
        case "changed": {
          change.items.forEach((item, i) => {
            const index = change.index + i;
            const old = entries[index];
            if (old) gone.push(old);
            entries[index] = this.#entry_of(index, item);
          });
          break;
        }
        case "moved": {
          entries.splice(change.to_index, 0, ...entries.splice(change.from_index, change.items.length));
          reindex(entries, Math.min(change.from_index, change.to_index));
          break;
        }
        case "fresh":
          unlink(gone);
          return false;
      }
    }
    unlink(gone);
    return entries.length === length;
  }

  /**Applies the change list of the object to the entries, false when it starts over, then it is walked*/
  #apply_object(list: StateObjectReadTypes<unknown>[]): boolean {
    const entries = this.#object!;
    const gone: Entry[] = [];
    for (const change of list) {
      if (change.type === "fresh") {
        unlink(gone);
        return false;
      }
      for (const key of Object.keys(change.items)) {
        const old = entries.get(key);
        if (old) {
          entries.delete(key);
          gone.push(old);
        }
        if (change.type === "removed") continue;
        const entry = this.#entry_of(key, change.items[key]);
        if (entry) entries.set(key, entry);
      }
    }
    unlink(gone);
    return true;
  }

  /**The entry of an item, undefined when it holds no state*/
  #entry_of(key: Key, item: unknown): Entry | undefined {
    const found = found_in(item);
    return found && this.#entry_found(key, found);
  }
  #entry(key: Key | undefined, state: AnyState): Entry {
    return this.#entry_found(key, [[[], state]]);
  }
  #entry_found(key: Key | undefined, found: [Key[], AnyState][]): Entry {
    const entry: Entry = { key, links: [] };
    for (const [keys, state] of found) {
      const child = node_of(state);
      const link = new Link(this, entry, keys, child);
      entry.links.push(link);
      child.link(link);
    }
    return entry;
  }
  #entries(): Entry[] {
    const entries: Entry[] = [];
    if (this.#single) entries.push(this.#single);
    if (this.#array) for (const e of this.#array) if (e) entries.push(e);
    if (this.#object) entries.push(...this.#object.values());
    return entries;
  }
}

/**The states in an item with the keys to them, undefined when there are none*/
function found_in(item: unknown): [Key[], AnyState][] | undefined {
  if (typeof item !== "object" || item === null) return undefined;
  const found: [Key[], AnyState][] = [];
  find(item, [], found);
  return found.length ? found : undefined;
}

function keep(entry: Entry, kept: Set<Entry>): Entry {
  kept.add(entry);
  return entry;
}

/**Sets the keys of the entries from an index on to their index*/
function reindex(entries: (Entry | undefined)[], from: number): void {
  for (let i = from; i < entries.length; i++) {
    const entry = entries[i];
    if (entry) entry.key = i;
  }
}

/**Removes the links of entries no longer in the value, a node left without listeners stops*/
function unlink(entries: Entry[]): void {
  for (const entry of entries) for (const link of entry.links) link.child.unlink(link);
}

/**Stops a node and the nodes holding it when none of them has a structure subscriber,
 * they are states holding each other, kept by their links to each other after the rest of the tree let go of them*/
function stop_unrooted(node: Node): void {
  const seen = new Set<Node>([node]);
  const todo = [node];
  while (todo.length) {
    for (const parent of todo.pop()!.parents()) {
      if (parent.subscribed) return;
      if (!seen.has(parent)) {
        seen.add(parent);
        todo.push(parent);
      }
    }
  }
  for (const n of seen) n.stop();
}

/**Adds a structure subscriber to a state, see sub_structure of the state*/
export function structure_sub(state: AnyState, func: StateStructureSub<any>): void {
  node_of(state).subscribe(func);
}

/**Removes a structure subscriber from a state, see unsub_structure of the state*/
export function structure_unsub(state: AnyState, func: StateStructureSub<any>): void {
  const node = NODES.get(state);
  if (node) node.unsubscribe(func);
  else console.error("Structure subscriber not found with state", state, func);
}
