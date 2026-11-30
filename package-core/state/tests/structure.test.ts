import { sleep } from "#common";
import { NiceError, ok, type ResultOk } from "#result";
import { describe, expect, expectTypeOf, it } from "vitest";
import {
  state as st,
  type State,
  type StateResult,
  type StateROS,
  type StateStructureKey,
  type StateStructurePath,
} from "..";
import { TEST_ERROR } from "./tests_shared";

interface Told {
  path: StateStructureKey[];
  value: StateResult<unknown>;
  state: State<unknown, any>;
}

/**Subscribes to the structure of a state, every change is added to the list it gives*/
function tell(root: State<any, any>) {
  const told: Told[] = [];
  const func = (path: StateStructureKey[], value: StateResult<unknown>, state: State<unknown, any>) =>
    told.push({ path, value, state });
  root.sub_structure(func);
  return { told, paths: () => told.map((t) => t.path), stop: () => root.unsub_structure(func) };
}

describe("sub_structure", { timeout: 200 }, function () {
  describe("paths", function () {
    it("tells the path, value and state of the state that changed", function () {
      const a = st.ok_w(1);
      const root = st.ok({ a: a.state });
      const { told, stop } = tell(root);
      a.set_ok(2);
      expect(told).toHaveLength(1);
      expect(told[0]?.path).toEqual(["a"]);
      expect(told[0]?.value).toEqual(ok(2));
      expect(told[0]?.state).toBe(a.state);
      stop();
    });
    it("tells an empty path when the state subscribed to changes", function () {
      const root = st.ok_w(1);
      const { told, stop } = tell(root);
      root.set_ok(2);
      expect(told[0]?.path).toEqual([]);
      expect(told[0]?.value).toEqual(ok(2));
      expect(told[0]?.state).toBe(root);
      stop();
    });
    it("is not called for the values it starts from", function () {
      const a = st.ok_w(1);
      const { told, stop } = tell(st.ok({ a: a.state, list: [a.state] }));
      expect(told).toHaveLength(0);
      stop();
    });
    it("State<State<number>[]>", function () {
      const a = st.ok_w(1);
      const b = st.ok_w(2);
      const { paths, stop } = tell(st.ok([a.state, b.state]));
      b.set_ok(3);
      a.set_ok(4);
      expect(paths()).toEqual([[1], [0]]);
      stop();
    });
    it("State<{a: State<number>}[]>", function () {
      const a = st.ok_w(1);
      const b = st.ok_w(2);
      const { paths, stop } = tell(st.ok([{ a: a.state }, { a: b.state }]));
      b.set_ok(3);
      expect(paths()).toEqual([[1, "a"]]);
      stop();
    });
    it("State<{a: {a: State<number>}}>", function () {
      const a = st.ok_w(1);
      const { paths, stop } = tell(st.ok({ a: { a: a.state } }));
      a.set_ok(2);
      expect(paths()).toEqual([["a", "a"]]);
      stop();
    });
    it("a state inside a state adds no key", function () {
      const a = st.ok_w(1);
      const middle = st.ok_w(a.state);
      const { paths, stop } = tell(st.ok({ x: middle.state }));
      a.set_ok(2);
      middle.set_ok(st.ok_w(5).state);
      expect(paths()).toEqual([["x"], ["x"]]);
      stop();
    });
    it("states at every level of the tree", function () {
      const b = st.ok_w(1);
      const a = st.ok_w({ b: b.state });
      const root = st.ok_w({ a: a.state });
      const { paths, stop } = tell(root);
      b.set_ok(2);
      a.set_ok({ b: b.state });
      root.set_ok({ a: a.state });
      expect(paths()).toEqual([["a", "b"], ["a"], []]);
      stop();
    });
    it("skips values that are not states, and objects writing themselves to JSON", function () {
      const a = st.ok_w(1);
      const date = Object.assign(new Date(0), { a: a.state });
      const { told, stop } = tell(st.ok({ n: 1, s: "x", list: [1, null, undefined], date }));
      a.set_ok(2);
      expect(told).toHaveLength(0);
      expect(a.amount()).toBe(0);
      stop();
    });
  });

  describe("arrays", function () {
    it("tells a push as a change of the array, its change list readable in the callback", function () {
      const list = st.ok_w<State<number>[]>([]);
      const seen: unknown[] = [];
      const func = (path: StateStructureKey[], value: StateResult<unknown>) =>
        seen.push(path, st.a.read((value as ResultOk<State<number>[]>).value));
      list.sub_structure(func);
      const a = st.ok_w(1);
      list.array.push(a.state);
      expect(seen).toEqual([[], [{ type: "added", index: 0, items: [a.state] }]]);
      list.unsub_structure(func);
    });
    it("follows pushed states at their index", function () {
      const a = st.ok_w(1);
      const b = st.ok_w(2);
      const list = st.ok_w<State<number>[]>([a.state]);
      const { paths, stop } = tell(list);
      list.array.push(b.state);
      b.set_ok(3);
      expect(paths()).toEqual([[], [1]]);
      stop();
    });
    it("moves the paths of later states when states are added before them", function () {
      const a = st.ok_w(1);
      const b = st.ok_w(2);
      const list = st.ok_w<State<number>[]>([a.state, b.state]);
      const { paths, stop } = tell(list);
      list.array.unshift(st.ok_w(0).state, st.ok_w(0).state);
      b.set_ok(3);
      list.array.splice(1, 0, st.ok_w(0).state);
      a.set_ok(4);
      expect(paths()).toEqual([[], [3], [], [3]]);
      stop();
    });
    it("moves the paths of later states and stops following removed states", function () {
      const a = st.ok_w(1);
      const b = st.ok_w(2);
      const c = st.ok_w(3);
      const list = st.ok_w<State<number>[]>([a.state, b.state, c.state]);
      const { paths, stop } = tell(list);
      list.array.shift();
      c.set_ok(4);
      a.set_ok(5);
      expect(paths()).toEqual([[], [1]]);
      expect(a.amount()).toBe(0);
      stop();
    });
    it("follows moved states", function () {
      const a = st.ok_w(1);
      const b = st.ok_w(2);
      const c = st.ok_w(3);
      const list = st.ok_w<State<number>[]>([a.state, b.state, c.state]);
      const { paths, stop } = tell(list);
      list.array.move(0, 2);
      a.set_ok(4);
      b.set_ok(5);
      expect(paths()).toEqual([[], [2], [0]]);
      expect(a.amount()).toBe(1);
      stop();
    });
    it("follows changed entries and stops following the states they held", function () {
      const a = st.ok_w(1);
      const b = st.ok_w(2);
      const list = st.ok_w<State<number>[]>([a.state, b.state]);
      const { paths, stop } = tell(list);
      const c = st.ok_w(3);
      list.array.change(0, c.state);
      c.set_ok(4);
      a.set_ok(5);
      expect(paths()).toEqual([[], [0]]);
      expect(a.amount()).toBe(0);
      stop();
    });
    it("walks a new array again, keeping one subscription to the states still in it", function () {
      const a = st.ok_w(1);
      const b = st.ok_w(2);
      const list = st.ok_w<State<number>[]>([a.state, b.state]);
      const { paths, stop } = tell(list);
      list.set_ok([b.state]);
      b.set_ok(3);
      a.set_ok(4);
      expect(paths()).toEqual([[], [0]]);
      expect(a.amount()).toBe(0);
      expect(b.amount()).toBe(1);
      stop();
    });
    it("follows states in plain objects in an array, like pages of widgets", function () {
      const x = st.ok_w(1);
      type Widget = { path: string; options: { x: State<number>; y?: number } };
      const widgets = st.ok_w<Widget[]>([{ path: "/a", options: { x: x.state, y: 2 } }]);
      const page = st.ok({ width: 800, widgets: widgets.state });
      const { paths, stop } = tell(page);
      x.set_ok(5);
      const z = st.ok_w(1);
      widgets.array.unshift({ path: "/b", options: { x: z.state } });
      z.set_ok(3);
      x.set_ok(6);
      widgets.set_ok([]);
      expect(paths()).toEqual([
        ["widgets", 0, "options", "x"],
        ["widgets"],
        ["widgets", 0, "options", "x"],
        ["widgets", 1, "options", "x"],
        ["widgets"],
      ]);
      expect(x.amount()).toBe(0);
      expect(z.amount()).toBe(0);
      stop();
    });
    it("walks only the items a change list names, not the whole array", function () {
      let walked = 0;
      const item = () => ({
        [st.STRUCTURE_KEY]: () => {
          walked++;
          return { x: st.ok_w(1).state };
        },
      });
      const list = st.ok_w([item(), item(), item()]);
      const { stop } = tell(list);
      expect(walked).toBe(3);
      list.array.push(item());
      list.array.splice(1, 1);
      list.array.move(0, 1);
      expect(walked).toBe(4);
      list.set_ok([...list.ok()]);
      expect(walked).toBe(7);
      stop();
    });
    it("starts from a value that still carries the change list of an earlier change", function () {
      const a = st.ok_w(1);
      const list = st.ok_w<State<number>[]>([]);
      let told: ReturnType<typeof tell> | undefined;
      const once = () => {
        list.unsub(once);
        told = tell(list);
      };
      list.sub(once);
      //Subscribed while the list tells the push, its value carries the change list then, the push is not told
      list.array.push(a.state);
      a.set_ok(2);
      expect(told?.paths()).toEqual([[0]]);
      told?.stop();
      expect(a.amount()).toBe(0);
    });
  });

  describe("objects", function () {
    it("follows added keys and stops following removed and changed ones", function () {
      const a = st.ok_w(1);
      const b = st.ok_w(2);
      const obj = st.ok_w<Record<string, State<number>>>({ a: a.state });
      const { paths, stop } = tell(obj);
      obj.object.add("b", b.state);
      b.set_ok(3);
      obj.object.remove("a");
      a.set_ok(4);
      const c = st.ok_w(5);
      obj.object.change("b", c.state);
      b.set_ok(6);
      c.set_ok(7);
      expect(paths()).toEqual([[], ["b"], [], [], ["b"]]);
      expect(a.amount()).toBe(0);
      expect(b.amount()).toBe(0);
      stop();
    });
    it("walks a new object again, keeping one subscription to the states still in it", function () {
      const a = st.ok_w(1);
      const b = st.ok_w(2);
      const obj = st.ok_w<Record<string, State<number>>>({ a: a.state, b: b.state });
      const { paths, stop } = tell(obj);
      obj.set_ok({ c: b.state });
      b.set_ok(3);
      a.set_ok(4);
      expect(paths()).toEqual([[], ["c"]]);
      expect(a.amount()).toBe(0);
      expect(b.amount()).toBe(1);
      stop();
    });
  });

  describe("value kinds changing", function () {
    it("from an array to an object to a state to a plain value", function () {
      const a = st.ok_w(1);
      const root = st.ok_w<unknown>([a.state]);
      const { paths, stop } = tell(root);
      root.set_ok({ k: a.state });
      a.set_ok(2);
      root.set_ok(a.state);
      a.set_ok(3);
      root.set_ok(5);
      a.set_ok(4);
      expect(paths()).toEqual([[], ["k"], [], [], []]);
      expect(a.amount()).toBe(0);
      stop();
    });
    it("drops the states of a value that turns into an error, and follows them again after", function () {
      const a = st.ok_w(1);
      const root = st.from_w<unknown>({ a: a.state });
      const { told, paths, stop } = tell(root);
      root.set_err(new NiceError(TEST_ERROR, "gone"));
      expect(told[0]?.value.err).toBe(true);
      expect(a.amount()).toBe(0);
      root.set_ok({ a: a.state });
      a.set_ok(2);
      expect(paths()).toEqual([[], [], ["a"]]);
      stop();
    });
  });

  describe("shared states", function () {
    it("tells once per path for a state found more than once, and subscribes to it once", function () {
      const a = st.ok_w(1);
      const { paths, stop } = tell(st.ok({ first: a.state, second: [a.state] }));
      expect(a.amount()).toBe(1);
      a.set_ok(2);
      expect(paths()).toEqual([["first"], ["second", 0]]);
      stop();
      expect(a.amount()).toBe(0);
    });
    it("subscribes once to a state covered by several structure subscriptions, each told its own path", function () {
      const a = st.ok_w(1);
      const inner = st.ok_w({ a: a.state });
      const root = st.ok({ inner: inner.state });
      const outer_told = tell(root);
      const inner_told = tell(inner);
      expect(a.amount()).toBe(1);
      expect(inner.amount()).toBe(1);
      a.set_ok(2);
      expect(outer_told.paths()).toEqual([["inner", "a"]]);
      expect(inner_told.paths()).toEqual([["a"]]);
      outer_told.stop();
      a.set_ok(3);
      expect(inner_told.paths()).toEqual([["a"], ["a"]]);
      expect(root.amount()).toBe(0);
      inner_told.stop();
      expect(a.amount()).toBe(0);
      expect(inner.amount()).toBe(0);
    });
    it("keeps telling the other path of a state removed from one place", function () {
      const a = st.ok_w(1);
      const list = st.ok_w<State<number>[]>([a.state]);
      const { paths, stop } = tell(st.ok({ list: list.state, single: a.state }));
      list.set_ok([]);
      a.set_ok(2);
      expect(paths()).toEqual([["list"], ["single"]]);
      expect(a.amount()).toBe(1);
      stop();
      expect(a.amount()).toBe(0);
    });
    it("stops at a state found inside its own value", function () {
      const root = st.ok_w<unknown[]>([]);
      const { paths, stop } = tell(root);
      root.array.push(root.state);
      root.set_ok([root.state, root.state]);
      expect(paths()).toEqual([[], []]);
      stop();
      expect(root.amount()).toBe(0);
    });
    it("stops at states holding each other, and lets go of both", function () {
      const a = st.ok_w<unknown>(0);
      const b = st.ok_w<unknown>({ a: a.state });
      a.set_ok({ b: b.state });
      const { paths, stop } = tell(a);
      b.set_ok({ a: a.state, n: 1 });
      a.set_ok({ b: b.state });
      expect(paths()).toEqual([["b"], []]);
      stop();
      expect(a.amount()).toBe(0);
      expect(b.amount()).toBe(0);
    });
    it("lets go of states holding each other once they are removed from the tree", function () {
      const a = st.ok_w<unknown>(0);
      const b = st.ok_w<unknown>({ a: a.state });
      a.set_ok({ b: b.state });
      const root = st.ok_w<unknown>({ a: a.state });
      const { stop } = tell(root);
      root.set_ok(1);
      expect(a.amount()).toBe(0);
      expect(b.amount()).toBe(0);
      stop();
    });
  });

  describe("subscribing and unsubscribing", function () {
    it("lets go of every state when unsubscribed", function () {
      const c = st.ok_w(1);
      const b = st.ok_w([c.state]);
      const a = st.ok_w({ b: b.state });
      const root = st.ok_w([{ a: a.state }]);
      const { told, stop } = tell(root);
      stop();
      c.set_ok(2);
      expect(told).toHaveLength(0);
      for (const s of [root, a, b, c]) expect(s.amount()).toBe(0);
    });
    it("gives back the function, and logs a function given twice or not subscribed", function () {
      const root = st.ok_w(1);
      const errors: unknown[] = [];
      const error = console.error;
      console.error = (...args: unknown[]) => errors.push(args);
      let count = 0;
      const func = () => count++;
      expect(root.sub_structure(func)).toBe(func);
      root.sub_structure(func);
      root.set_ok(2);
      expect(root.unsub_structure(func)).toBe(func);
      root.unsub_structure(func);
      console.error = error;
      expect(count).toBe(1);
      expect(errors).toHaveLength(2);
    });
    it("does not tell a subscriber added while a change is told about that change", function () {
      const a = st.ok_w(1);
      const root = st.ok({ a: a.state });
      let late = 0;
      const added = () => late++;
      const first = () => root.sub_structure(added);
      root.sub_structure(first);
      a.set_ok(2);
      expect(late).toBe(0);
      root.unsub_structure(first);
      a.set_ok(3);
      expect(late).toBe(1);
      root.unsub_structure(added);
    });
    it("does not tell a subscriber removed before its turn", function () {
      const a = st.ok_w(1);
      const root = st.ok({ a: a.state });
      let second = 0;
      const other = () => second++;
      const first = () => root.unsub_structure(other);
      root.sub_structure(first);
      root.sub_structure(other);
      a.set_ok(2);
      expect(second).toBe(0);
      root.unsub_structure(first);
    });
    it("tells changes made from a callback", function () {
      const a = st.ok_w(1);
      const b = st.ok_w(1);
      const root = st.ok({ a: a.state, b: b.state });
      const paths: StateStructureKey[][] = [];
      const func = (path: StateStructureKey[]) => {
        paths.push(path);
        if (path[0] === "a") b.set_ok(2);
      };
      root.sub_structure(func);
      a.set_ok(2);
      expect(paths).toEqual([["a"], ["b"]]);
      root.unsub_structure(func);
    });
  });

  describe("kinds of states", function () {
    it("follows read only views, telling the view as the state", function () {
      const a = st.ok_w(1);
      const { told, stop } = tell(st.ok({ a: a.read_only }));
      a.set_ok(2);
      expect(told[0]?.path).toEqual(["a"]);
      expect(told[0]?.state).toBe(a.read_only);
      stop();
      expect(a.amount()).toBe(0);
    });
    it("subscribes on a read only view, telling the view and not the owner", function () {
      const a = st.ok_w(1);
      const { told, stop } = tell(a.read_only);
      a.set_ok(2);
      expect(told[0]?.state).toBe(a.read_only);
      stop();
      expect(a.amount()).toBe(0);
    });
    it("follows proxies", function () {
      const a = st.ok_w(1);
      const doubled = a.proxy_map((v) => v * 2);
      const { told, stop } = tell(st.ok({ doubled }));
      a.set_ok(2);
      expect(told[0]?.path).toEqual(["doubled"]);
      expect(told[0]?.value).toEqual(ok(4));
      stop();
      expect(a.amount()).toBe(0);
    });
  });

  describe("STRUCTURE_KEY", function () {
    it("walks the struct a class gives instead of the class", function () {
      class Point {
        readonly x = st.ok_w(0);
        readonly hidden = st.ok_w(0);
        [st.STRUCTURE_KEY]() {
          return { x: this.x.state };
        }
      }
      const point = new Point();
      const { paths, stop } = tell(st.ok([point]));
      point.x.set_ok(1);
      point.hidden.set_ok(1);
      expect(paths()).toEqual([[0, "x"]]);
      stop();
    });
    it("a class giving a state adds no key, giving an array adds the index", function () {
      const a = st.ok_w(1);
      const b = st.ok_w(2);
      const one = { [st.STRUCTURE_KEY]: () => a.state };
      const many = { [st.STRUCTURE_KEY]: () => [b.state] };
      const { paths, stop } = tell(st.ok({ one, many }));
      a.set_ok(3);
      b.set_ok(4);
      expect(paths()).toEqual([["one"], ["many", 0]]);
      stop();
    });
    it("is the key to_json writes by", async function () {
      const a = st.ok_w(1);
      const value = { hidden: 1, [st.STRUCTURE_KEY]: () => ({ a: a.state }) };
      expect(await st.ok(value).to_json()).toBe('{"a":1}');
    });
  });

  describe("async states", function () {
    it("follows an async state, not telling the first value it does not tell its subscribers either", async function () {
      const root = st.roa<number>(() => sleep(1, ok(1)));
      const { told, stop } = tell(root);
      await sleep(5);
      expect(told).toHaveLength(0);
      expect(root.amount()).toBe(1);
      root.set_ok(2);
      expect(told.map((t) => t.value)).toEqual([ok(2)]);
      stop();
      expect(root.amount()).toBe(0);
    });
    it("tells what the state tells its subscribers, like the values a remote state is given", async function () {
      let push: ((value: number) => void) | undefined;
      const remote = st.r.roa.from<number>(
        async () => {},
        (owner) => (push = (value) => owner.update_value(ok(value))),
        () => {},
      );
      const { told, stop } = tell(remote);
      await sleep(1);
      expect(told).toHaveLength(0);
      push?.(1);
      push?.(2);
      expect(told.map((t) => t.value)).toEqual([ok(1), ok(2)]);
      stop();
    });
    it("follows the states in the value of an async state", async function () {
      const inner = st.ok_w(1);
      const root = st.roa<unknown>(() => sleep(1, ok({ inner: inner.state })));
      const { paths, stop } = tell(root);
      await sleep(5);
      expect(inner.amount()).toBe(1);
      inner.set_ok(2);
      expect(paths()).toEqual([["inner"]]);
      stop();
      expect(inner.amount()).toBe(0);
    });
    it("follows an async state inside a sync one", async function () {
      const inner = st.roa<number>(() => sleep(1, ok(1)));
      const root = st.ok({ inner: inner.state });
      const { paths, stop } = tell(root);
      await sleep(5);
      inner.set_ok(2);
      expect(paths()).toEqual([["inner"]]);
      stop();
      expect(inner.amount()).toBe(0);
    });
    it("lets go when unsubscribed before the first value", async function () {
      const inner = st.ok_w(1);
      const root = st.roa<unknown>(() => sleep(5, ok({ inner: inner.state })));
      const { told, stop } = tell(root);
      stop();
      await sleep(10);
      expect(root.amount()).toBe(0);
      expect(inner.amount()).toBe(0);
      expect(told).toHaveLength(0);
    });
    it("lets go of an async state removed before its first value", async function () {
      const slow = st.roa<number>(() => sleep(10, ok(1)));
      const root = st.ok_w<unknown>({ slow: slow.state });
      const { stop } = tell(root);
      root.set_ok(1);
      await sleep(15);
      expect(slow.amount()).toBe(0);
      stop();
    });
  });
});

describe("sub_structure types", function () {
  const compile_only = (run: () => void) => expect(run).toBeTypeOf("function");

  it("types the path by the value of the state", function () {
    compile_only(() => {
      const n = st.ok_w(1).state;
      st.ok(n).sub_structure((path) => expectTypeOf(path).toEqualTypeOf<[]>());
      st.ok([n]).sub_structure((path) => expectTypeOf(path).toEqualTypeOf<[] | [number]>());
      st.ok({ a: n }).sub_structure((path) => expectTypeOf(path).toEqualTypeOf<[] | ["a"]>());
      st.ok([{ a: n }]).sub_structure((path) =>
        expectTypeOf(path).toEqualTypeOf<[] | [number, "a"]>(),
      );
      st.ok({ a: { a: n } }).sub_structure((path) =>
        expectTypeOf(path).toEqualTypeOf<[] | ["a", "a"]>(),
      );
      st.ok({ a: st.ok({ b: n }) }).sub_structure((path) =>
        expectTypeOf(path).toEqualTypeOf<[] | ["a"] | ["a", "b"]>(),
      );
      st.ok({ a: n, b: 1, c: [1, 2], d: { e: "x" } }).sub_structure((path) =>
        expectTypeOf(path).toEqualTypeOf<[] | ["a"]>(),
      );
      st.ok(1).sub_structure((path) => expectTypeOf(path).toEqualTypeOf<[]>());
    });
  });
  it("types optional keys, records and the struct of STRUCTURE_KEY", function () {
    compile_only(() => {
      const n = st.ok_w(1).state;
      st.ok<{ a?: State<number> }>({}).sub_structure((path) =>
        expectTypeOf(path).toEqualTypeOf<[] | ["a"]>(),
      );
      st.ok<Record<string, State<number>>>({}).sub_structure((path) =>
        expectTypeOf(path).toEqualTypeOf<[] | [string]>(),
      );
      class Point {
        [st.STRUCTURE_KEY]() {
          return { x: n };
        }
      }
      st.ok(new Point()).sub_structure((path) => expectTypeOf(path).toEqualTypeOf<[] | ["x"]>());
    });
  });
  it("gives any keys for values of any or unknown type", function () {
    compile_only(() => {
      st.ok<any>(1).sub_structure((path) => expectTypeOf(path).toEqualTypeOf<StateStructureKey[]>());
      st.ok<unknown>(1).sub_structure((path) =>
        expectTypeOf(path).toEqualTypeOf<StateStructureKey[]>(),
      );
    });
  });
  it("types the first 10 levels of a type holding itself, and any keys deeper", function () {
    interface Group {
      name: State<string>;
      widgets: State<(Group | Widget)[]>;
    }
    interface Widget {
      x: State<number>;
    }
    type Path = StateStructurePath<StateROS<Group>>;
    expectTypeOf<["widgets", 0, "widgets", 3, "x"]>().toExtend<Path>();
    expectTypeOf<["name"]>().toExtend<Path>();
    expectTypeOf<["widgets", "x"]>().not.toExtend<Path>();
    expectTypeOf<["widgets", 0, "widgets", 0, "widgets", 0, "widgets", 0, "widgets", 0, "anything", 1]>().toExtend<Path>();
    expectTypeOf<["widgets", 0, "x", 1]>().not.toExtend<Path>();
  });
  it("gives the value and the state untyped", function () {
    compile_only(() => {
      st.ok({ a: st.ok_w(1).state }).sub_structure((_path, value, state) => {
        expectTypeOf(value).toEqualTypeOf<StateResult<unknown>>();
        expectTypeOf(state).toEqualTypeOf<State<unknown, any>>();
      });
    });
  });
  it("takes a callback taking any path, and refuses one taking other paths", function () {
    compile_only(() => {
      const root = st.ok({ a: st.ok_w(1).state });
      const any = (path: StateStructureKey[]) => path;
      root.unsub_structure(root.sub_structure(any));
      // @ts-expect-error only the paths of the state
      root.sub_structure((_path: ["b"]) => {});
    });
  });
  it("works on states generic over their value", function () {
    function count<T>(state: State<T>): () => void {
      let n = 0;
      const func = (path: StateStructureKey[]) => (n += path.length);
      state.sub_structure(func);
      return () => state.unsub_structure(func);
    }
    const a = st.ok_w(1);
    count(st.ok({ a: a.state }))();
    expect(a.amount()).toBe(0);
  });
});
