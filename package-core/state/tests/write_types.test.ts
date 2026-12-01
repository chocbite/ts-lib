import { ok } from "#result";
import { describe, expect, expectTypeOf, it } from "vitest";
import {
  state as st,
  type State,
  type StateREA,
  type StateREAW,
  type StateRES,
  type StateROAW,
  type StateROS,
  type StateROSW,
  type StateROSWS,
  type StateWriteType,
} from "..";

//A state is written with its value type, see StateWriteType, mostly checked by the typecheck

type WriteOf<S> = S extends { write(value: infer W): unknown } ? W : never;

describe("A state is written with its value type", function () {
  it("writes a value of its type, and for arrays and records also the write instructions", function () {
    expectTypeOf<WriteOf<StateROSW<number>>>().toEqualTypeOf<number>();
    expectTypeOf<WriteOf<StateROSW<"a" | "b">>>().toEqualTypeOf<"a" | "b">();
    expectTypeOf<StateWriteType<number[]>>().toEqualTypeOf<
      number[] | ReturnType<typeof st.a.write.push<number>>
    >();
    const list = st.ok_w([1, 2]);
    list.write_sync(st.a.write.push(3));
    list.write_sync([4]);
    const compile_only = () => {
      // @ts-expect-error the items of the list are numbers
      list.write_sync(st.a.write.push("x"));
      // @ts-expect-error the state holds numbers
      st.ok_w(1).write_sync("1");
    };
    expect(compile_only).toBeTypeOf("function");
    expect(list.ok()).toEqual([4]);
  });

  it("writes back a value read from it, also a readonly array", function () {
    const list = st.ok_w<readonly number[]>([1, 2]);
    list.write_sync(list.ok());
    expect(list.ok()).toEqual([1, 2]);
  });

  it("writes a value of the value type in generic code", function () {
    function set<T>(target: StateROSWS<T>, value: T) {
      return target.write_sync(value);
    }
    const a = st.ok_w("a");
    expect(set(a, "b")).toEqual(ok(undefined));
    expect(a.ok()).toBe("b");
  });

  it("fits a state of a narrower value type into a wider one, of every kind", function () {
    const letters = st.ok_w<"a" | "b">("a");
    const as_string: StateROSW<string> = letters;
    const as_unknown: StateREA<unknown> = letters;
    const as_state: State<string> = letters;
    const as_wider: StateROAW<"a" | "b" | "c"> = letters;
    const as_read: StateROS<unknown> = letters;
    const result: StateRES<number> = st.from(5);
    const result_unknown: StateRES<unknown> = result;
    const list: StateROSWS<unknown[]> = st.ok_w([1, 2]);
    function generic<T>(target: StateROSW<T>) {
      const wide: StateREA<unknown> = target;
      return wide;
    }
    expect(generic(letters)).toBe(letters);
    expect([as_string, as_unknown, as_state, as_wider, as_read, result_unknown, list]).toHaveLength(7);
  });
});

describe("Derived states are written with their own value type", function () {
  it("types the setter of a local state by the value type", function () {
    const text = st.rosw(ok("a"), (value, owner) => {
      expectTypeOf(value).toEqualTypeOf<string>();
      owner.set_ok(value.toUpperCase());
      return Promise.resolve(ok(undefined));
    });
    expectTypeOf<WriteOf<typeof text>>().toEqualTypeOf<string>();
  });

  it("types the write form of a writable proxy by the value type of the proxy", function () {
    const celsius = st.ok_w(20);
    const text = celsius.proxy_w_map((c) => `${c} °C`, {
      write_sync: (value, source) => {
        expectTypeOf(value).toEqualTypeOf<string>();
        return source.write_sync(parseFloat(value));
      },
    });
    expectTypeOf<WriteOf<typeof text>>().toEqualTypeOf<string>();
    expect(text.write_sync("25 °C")).toEqual(ok(undefined));
    expect(celsius.ok()).toBe(25);
  });

  it("lets a proxy without write form narrow the type, its writes reach the state as they are", function () {
    const maybe = st.ok_w<number | undefined>(undefined);
    const number = maybe.proxy_w_map((v) => v ?? 0);
    expectTypeOf(number).toMatchTypeOf<StateROSWS<number>>();
    number.write_sync(5);
    expect(maybe.ok()).toBe(5);
  });

  it("types the write form of a writable collected state by its value type", function () {
    const low = st.ok_w(1);
    const high = st.ok_w(5);
    const span = st.c.rosws(([l, h]) => ok(h.value - l.value), {
      write_sync: (value, [l, h]) => {
        expectTypeOf(value).toEqualTypeOf<number>();
        return h.write_sync(l.ok() + value);
      },
    }, low, high);
    expectTypeOf<WriteOf<typeof span>>().toEqualTypeOf<number>();
    expect(span.write_sync(10)).toEqual(ok(undefined));
    expect(high.ok()).toBe(11);
  });

  it("types the write action of a remote state by its value type", function () {
    const remote = st.r.roaw.from<{ a: number }>(
      () => {},
      () => {},
      () => {},
      (value) => {
        expectTypeOf(value).toEqualTypeOf<{ a: number }>();
        return Promise.resolve(ok(undefined));
      },
    );
    const as_writable: StateREAW<{ a: number }> = remote;
    expect(as_writable.writable).toBe(true);
  });
});
