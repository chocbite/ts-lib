import { sync_resolve } from "#common";
import { ok, err_nice } from "#result";
import { describe, expect, expectTypeOf, it, vi } from "vitest";
import {
  state as st,
  type State,
  type StateHelperAny,
  type StateNumberHelperSync,
  type StateResult,
  type StateROS,
  type StateROSW,
} from "..";
import { TEST_ERROR } from "./tests_shared";

//##################################################################################################################################################
//      _   _ _    _ __  __ ____  ______ _____
//     | \ | | |  | |  \/  |  _ \|  ____|  __ \
//     |  \| | |  | | \  / | |_) | |__  | |__) |
//     | . ` | |  | | |\/| |  _ <|  __| |  _  /
//     | |\  | |__| | |  | | |_) | |____| | \ \
//     |_| \_|\____/|_|  |_|____/|______|_|  \_\
describe("State Number Min Max", async () => {
  it("Checking limiter min max", async () => {
    const state_inst = st.rosw(
      st.n.help(ok(5), { min: st.ok(0), max: st.ok(10) }),
      true,
    );
    expect((await state_inst.read()).unwrap()).to.equal(5);
    expect((await state_inst.limit(11)).unwrap()).to.equal(10);
    expect((await state_inst.limit(-11)).unwrap()).to.equal(0);
    expect(await state_inst.write(11)).toEqual(
      err_nice(st.errors.ABOVE_MAX, "11 is bigger than the limit of 10"),
    );
    expect((await state_inst.read()).unwrap()).to.equal(5);
    expect(await state_inst.write(-11)).toEqual(
      err_nice(st.errors.BELOW_MIN, "-11 is smaller than the limit of 0"),
    );
    expect((await state_inst.read()).unwrap()).to.equal(5);
    expect(await state_inst.write(7)).toEqual(ok(undefined));
    expect((await state_inst.read()).unwrap()).to.equal(7);
  });
  it("Checking checker min max", async () => {
    const state_inst = st.rosw(
      st.n.help(ok(5), { min: st.ok(0), max: st.ok(10) }),
      true,
    );
    expect((await state_inst.read()).unwrap()).to.equal(5);
    expect(await state_inst.check(11)).toEqual(
      err_nice(st.errors.ABOVE_MAX, "11 is bigger than the limit of 10"),
    );
    expect(await state_inst.check(-11)).toEqual(
      err_nice(st.errors.BELOW_MIN, "-11 is smaller than the limit of 0"),
    );
  });
  it("Checking the helper min max", async () => {
    const state_inst = st.rosw(
      st.n.help(ok(5), { min: st.ok(0), max: st.ok(10) }),
      true,
    );
    const helper = state_inst.helper;
    expect((await helper.min!.read()).unwrap()).to.equal(0);
    expect((await helper.max!.read()).unwrap()).to.equal(10);
  });
});
describe("State Number Unit", async () => {
  it("Checking the helper unit", async () => {
    const state_inst = st.rosw(st.n.help(ok(5), { unit: st.ok("test") }), true);
    const helper = state_inst.helper;
    expect((await helper.unit!.read()).unwrap()).to.equal("test");
  });
});
describe("State Number decimals", async () => {
  it("Checking the helper decimals", async () => {
    const state_inst = st.rosw(st.n.help(ok(5), { decimals: st.ok(2) }), true);
    const helper = state_inst.helper;
    expect((await helper.decimals!.read()).unwrap()).to.equal(2);
  });
  it("Checking limiter decimals step", async () => {
    const state_inst = st.rosw(
      st.n.help(ok(5), { decimals: st.ok(1), step: st.ok(0.13) }),
      true,
    );
    expect((await state_inst.read()).unwrap()).to.equal(5);
    expect((await state_inst.limit(11)).unwrap()).to.equal(11.1);
    expect((await state_inst.limit(-11)).unwrap()).to.equal(-11.1);
    expect((await state_inst.write(11)).ok).toBe(false);
    expect((await state_inst.read()).unwrap()).to.equal(5);
    expect(await state_inst.write(11.1)).toEqual(ok(undefined));
    expect((await state_inst.read()).unwrap()).to.equal(11.1);
    expect(await state_inst.write(-11.1)).toEqual(ok(undefined));
    expect((await state_inst.read()).unwrap()).to.equal(-11.1);
  });
  it("Checking limiter decimals step start", async () => {
    const state_inst = st.rosw(
      st.n.help(ok(5), {
        decimals: st.ok(3),
        step: st.ok(0.003),
        start: st.ok(0.07),
      }),
      true,
    );
    expect((await state_inst.read()).unwrap()).to.equal(5);
    expect((await state_inst.limit(11)).unwrap()).to.equal(10.999);
    expect((await state_inst.limit(-11)).unwrap()).to.equal(-11);
    expect((await state_inst.write(11)).ok).toBe(false);
    expect((await state_inst.read()).unwrap()).to.equal(5);
    expect(await state_inst.write(10.999)).toEqual(ok(undefined));
    expect((await state_inst.read()).unwrap()).to.equal(10.999);
    expect(await state_inst.write(-11)).toEqual(ok(undefined));
    expect((await state_inst.read()).unwrap()).to.equal(-11);
  });
  it("Checking checker decimals", async () => {
    const state_inst = st.rosw(st.n.help(ok(5), { decimals: st.ok(2) }), true);
    expect(await state_inst.check(5.12)).toEqual(ok(5.12));
    expect(await state_inst.check(5.123)).toEqual(
      err_nice(st.errors.TOO_MANY_DECIMALS, "5.123 has more than 2 decimals"),
    );
  });
});
describe("State Number step start", async () => {
  it("Checking limiter step", async () => {
    const state_inst = st.rosw(st.n.help(ok(5), { step: st.ok(0.13) }), true);
    expect((await state_inst.read()).unwrap()).to.equal(5);
    expect((await state_inst.limit(11)).unwrap()).to.equal(11.05);
    expect((await state_inst.limit(-11)).unwrap()).to.equal(-11.05);
    expect(await state_inst.write(11)).toEqual(
      err_nice(st.errors.OFF_STEP, "11 is not on a step of 0.13"),
    );
    expect((await state_inst.read()).unwrap()).to.equal(5);
    expect(await state_inst.write(11.05)).toEqual(ok(undefined));
    expect((await state_inst.read()).unwrap()).to.equal(11.05);
    expect(await state_inst.write(-11.05)).toEqual(ok(undefined));
    expect((await state_inst.read()).unwrap()).to.equal(-11.05);
  });
  it("Checking limiter step start", async () => {
    const state_inst = st.rosw(
      st.n.help(ok(5), { step: st.ok(0.13), start: st.ok(0.02) }),
      true,
    );
    expect((await state_inst.read()).unwrap()).to.equal(5);
    expect((await state_inst.limit(11)).unwrap()).to.equal(10.94);
    expect((await state_inst.limit(-11)).unwrap().toFixed(2)).to.equal(
      "-11.03",
    );
    expect(await state_inst.write(11)).toEqual(
      err_nice(st.errors.OFF_STEP, "11 is not on a step of 0.13 starting from 0.02"),
    );
    expect((await state_inst.read()).unwrap()).to.equal(5);
    expect(await state_inst.write(10.94)).toEqual(ok(undefined));
    expect((await state_inst.read()).unwrap()).to.equal(10.94);
  });
  it("Checking checker accepts floating point noise", async () => {
    const state_inst = st.rosw(st.n.help(ok(0), { step: st.ok(0.1) }), true);
    expect((await state_inst.check(0.1 + 0.2)).ok).toBe(true);
    expect(await state_inst.write(0.1 + 0.2)).toEqual(ok(undefined));
    expect((await state_inst.read()).unwrap()).toBeCloseTo(0.3);
  });
  it("Checking checker accepts min and max when they are not on a step", async () => {
    const state_inst = st.rosw(
      st.n.help(ok(5), { min: st.ok(0.05), max: st.ok(10), step: st.ok(0.13) }),
      true,
    );
    expect(await state_inst.check(10)).toEqual(ok(10));
    expect(await state_inst.check(0.05)).toEqual(ok(0.05));
  });
  it("Checking checker accepts every value limit returns", async () => {
    const state_inst = st.rosw(
      st.n.help(ok(5), {
        min: st.ok(-3),
        max: st.ok(10),
        step: st.ok(0.13),
        start: st.ok(0.02),
        decimals: st.ok(2),
      }),
      true,
    );
    for (let value = -5; value <= 12; value += 0.37) {
      const limited = (await state_inst.limit(value)).unwrap();
      expect(await state_inst.check(limited)).toEqual(ok(limited));
    }
  });
});
//##################################################################################################################################################
//       _____ _______ _____  _____ _   _  _____
//      / ____|__   __|  __ \|_   _| \ | |/ ____|
//     | (___    | |  | |__) | | | |  \| | |  __
//      \___ \   | |  |  _  /  | | | . ` | | |_ |
//      ____) |  | |  | | \ \ _| |_| |\  | |__| |
//     |_____/   |_|  |_|  \_\_____|_| \_|\_____|
describe("State String Max Len", async () => {
  it("Checking limiter max len", async () => {
    const state_inst = st.rosw(
      st.s.help(ok("5"), { max_length: st.ok(10) }),
      true,
    );
    expect((await state_inst.read()).unwrap()).to.equal("5");
    expect((await state_inst.limit("12345678901")).unwrap()).to.equal(
      "1234567890",
    );
    await state_inst.write("12345678901");
    expect((await state_inst.read()).unwrap()).to.equal("5");
  });
  it("Checking checker max len", async () => {
    const state_inst = st.rosw(
      st.s.help(ok("5"), { max_length: st.ok(10) }),
      true,
    );
    expect((await state_inst.read()).unwrap()).to.equal("5");
    expect(await state_inst.check("123456789012")).toEqual(
      err_nice(st.errors.TEXT_TOO_LONG, "the text is longer than the limit of 10 characters"),
    );
  });
  it("Checking the helper max len", async () => {
    const state_inst = st.rosw(
      st.s.help(ok("5"), { max_length: st.ok(10) }),
      true,
    );
    const helper = state_inst.helper;
    expect((await helper.max_length!.read()).unwrap()).to.equal(10);
  });
});

describe("State String Max Byte Len", async () => {
  it("Checking limiter max byte len", async () => {
    const state_inst = st.rosw(
      st.s.help(ok("5"), { max_length_bytes: st.ok(10) }),
      true,
    );
    expect((await state_inst.read()).unwrap()).to.equal("5");
    expect((await state_inst.limit("1æøåæ01")).unwrap()).to.equal("1æøåæ0");
    await state_inst.write("1æøåæ01");
    expect((await state_inst.read()).unwrap()).to.equal("5");
  });
  it("Checking checker max byte len", async () => {
    const state_inst = st.rosw(
      st.s.help(ok("5"), { max_length_bytes: st.ok(10) }),
      true,
    );
    expect((await state_inst.read()).unwrap()).to.equal("5");
    expect(await state_inst.check("1æøåæ01")).toEqual(
      err_nice(st.errors.TEXT_TOO_LONG, "the text is longer than the limit of 10 bytes"),
    );
  });
  it("Checking the helper max byte len", async () => {
    const state_inst = st.rosw(
      st.s.help(ok("5"), { max_length_bytes: st.ok(10) }),
      true,
    );
    const helper = state_inst.helper;
    expect((await helper.max_length_bytes!.read()).unwrap()).to.equal(10);
  });
});

describe("Helper limit", async () => {
  it("Number helper limit rounds with only decimals", async () => {
    const state_inst = st.rosw(st.n.help(ok(5), { decimals: st.ok(2) }), true);
    expect(await state_inst.limit(5.126)).toEqual(ok(5.13));
  });
});

describe("Helper validation on write", async () => {
  const list = st.e.list<"a" | "b">({ a: { name: "A" }, b: { name: "B" } });
  it("Enum write with a value not in the list fails and keeps the value", async () => {
    const state_inst = st.rosw(
      st.e.help(ok<"a" | "b">("a"), { list: st.ok(list) }),
      true,
    );
    const result = await state_inst.write("zzz" as "a");
    expect(result.ok).toBe(false);
    expect(state_inst.ok()).toBe("a");
  });
  it("Enum write with a key every object has, like toString, fails", async () => {
    const state_inst = st.rosw(
      st.e.help(ok<"a" | "b">("a"), { list: st.ok(list) }),
      true,
    );
    for (const key of ["toString", "constructor", "__proto__"]) {
      expect(await state_inst.write(key as "a")).toEqual(
        err_nice(st.errors.NOT_IN_LIST, key + " is not in list"),
      );
    }
    expect(state_inst.ok()).toBe("a");
  });
  it("Enum write with a value in the list works", async () => {
    const state_inst = st.rosw(
      st.e.help(ok<"a" | "b">("a"), { list: st.ok(list) }),
      true,
    );
    expect(await state_inst.write("b")).toEqual(ok(undefined));
    expect(state_inst.ok()).toBe("b");
  });
});

/**Type tests, only type checked, never called
 * Enum keys are strings only, an object gives number keys back as strings*/
function enum_type_tests() {
  // @ts-expect-error Number keys are not allowed
  st.e.list<1 | 2>({ 1: { name: "One" }, 2: { name: "Two" } });
  st.e.list<"1" | "2">({ 1: { name: "One" }, 2: { name: "Two" } });
}
void enum_type_tests;

describe("Util await_value", async () => {
  it("Resolves true when the state already has the value", async () => {
    expect(await st.u.await_value(5, st.ok(5), 100)).toBe(true);
  });
  it("Resolves true when the state changes to the value", async () => {
    const state_inst = st.ok_w(1);
    const result = st.u.await_value(2, state_inst, 100);
    state_inst.set_ok(2);
    expect(await result).toBe(true);
  });
  it("Resolves false when the timeout is reached", async () => {
    expect(await st.u.await_value(2, st.ok(1), 20)).toBe(false);
  });
  it("Clears its timeout when the value arrives", async () => {
    vi.useFakeTimers();
    try {
      const state_inst = st.ok_w(1);
      const result = st.u.await_value(2, state_inst, 1000);
      state_inst.set_ok(2);
      expect(await result).toBe(true);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("Custom helper", async () => {
  /**Helper written only to the public StateHelper interface*/
  const make_helper = () => ({
    limit: (value: number) => sync_resolve(ok(value)),
    check: (value: number) =>
      sync_resolve(value < 0 ? err_nice(TEST_ERROR, "negative") : ok(value)),
    on_change: vi.fn<(value: StateResult<number>) => void>(),
  });

  it("Works with a local state and gets every new value", async () => {
    const helper = make_helper();
    const state_inst = st.rosw([ok(1), helper], true);
    state_inst.set_ok(2);
    expect(await state_inst.write(3)).toEqual(ok(undefined));
    expect(await state_inst.write(-1)).toEqual(err_nice(TEST_ERROR, "negative"));
    expect(state_inst.ok()).toBe(3);
    expect(helper.on_change.mock.calls.map(([value]) => value)).toEqual([
      ok(1),
      ok(2),
      ok(3),
    ]);
  });

  it("Must have on_change", async () => {
    //Only type checked, never called
    const check = () => {
      const { on_change: _, ...without_on_change } = make_helper();
      // @ts-expect-error a helper without on_change is not a helper
      st.rosw([ok(1), without_on_change], true);
    };
    expect(check).toBeTypeOf("function");
  });
});

//##################################################################################################################################################
//      _    _ ______ _      _____  ______ _____     ____  ______    _____ _______    _______ ______
//     | |  | |  ____| |    |  __ \|  ____|  __ \   / __ \|  ____|  / ____|__   __|/\|__   __|  ____|
//     | |__| | |__  | |    | |__) | |__  | |__) | | |  | | |__    | (___    | |  /  \  | |  | |__
//     |  __  |  __| | |    |  ___/|  __| |  _  /  | |  | |  __|    \___ \   | | / /\ \ | |  |  __|
//     | |  | | |____| |____| |    | |____| | \ \  | |__| | |       ____) |  | |/ ____ \| |  | |____
//     |_|  |_|______|______|_|    |______|_|  \_\  \____/|_|      |_____/   |_/_/    \_\_|  |______|
describe("The helper of a state", () => {
  it("gives the helper a local state was made with, typed by it", () => {
    const max = st.ok(10);
    const number = st.rosw(st.n.help(ok(5), { max }));
    expect(number.helper.max).toBe(max);
    expect(st.n.is_helper(number.helper)).toBe(true);
    expectTypeOf(number.helper.max).toEqualTypeOf<State<number> | undefined>();
  });

  it("is undefined for a state without one, a local state made without, a proxy, a collected and a nested state", () => {
    const plain = st.ok_w(1);
    expectTypeOf(plain.helper).toEqualTypeOf<undefined>();
    expect(plain.helper).toBeUndefined();
    expect(plain.proxy_map((v) => v + 1).helper).toBeUndefined();
    expect(st.c.ros(false, plain).helper).toBeUndefined();
    expect(st.ok({ inner: plain }).nested((v) => v.inner).helper).toBeUndefined();
  });

  it("gives the helper of the state from its read only view, and of a remote state", () => {
    const number = st.rosw(st.n.help(ok(5), { max: st.ok(10) }));
    expect(number.read_only.helper).toBe(number.helper);
    const remote = st.r.roaw.from<number, StateNumberHelperSync>(
      () => {},
      () => {},
      () => {},
      () => sync_resolve(ok(undefined)),
      undefined,
      number.helper,
    );
    expect(remote.helper).toBe(number.helper);
  });

  it("fits a state with a helper into the state types without one, and keeps the helper type in its own", () => {
    const number = st.rosw(st.n.help(ok(5), { max: st.ok(10) }));
    const any_helper: StateROSW<number> = number;
    const as_state: State<number> = number;
    const typed: StateROS<number, StateNumberHelperSync> = number;
    expectTypeOf(any_helper.helper).toEqualTypeOf<StateHelperAny>();
    expect([any_helper, as_state, typed.helper.max]).toHaveLength(3);
    const compile_only = () => {
      // @ts-expect-error a state without a helper is not one with a number helper
      const wrong: StateROS<number, StateNumberHelperSync> = st.ok(1);
      return wrong;
    };
    expect(compile_only).toBeTypeOf("function");
  });
});
