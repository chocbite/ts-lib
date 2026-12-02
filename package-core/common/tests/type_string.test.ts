import { describe, expect, expectTypeOf, it } from "vitest";
import {
  type_string_matches,
  type_string_text,
  type TypeString,
  type TypeStringOptional,
  type TypeStringValue,
} from "../index";

describe("type strings", function () {
  it("matches a value of each type character", function () {
    expect(type_string_matches("n", 1)).toBe(true);
    expect(type_string_matches("s", "a")).toBe(true);
    expect(type_string_matches("b", false)).toBe(true);
    expect(type_string_matches("l", null)).toBe(true);
    expect(type_string_matches("n", "1")).toBe(false);
    expect(type_string_matches("s", null)).toBe(false);
    expect(type_string_matches("l", undefined)).toBe(false);
    expect(type_string_matches("b", 0)).toBe(false);
  });

  it("matches any type of a union", function () {
    expect(type_string_matches("nl", 1)).toBe(true);
    expect(type_string_matches("nl", null)).toBe(true);
    expect(type_string_matches("nl", "1")).toBe(false);
    expect(type_string_matches("nsbl", true)).toBe(true);
  });

  it("matches undefined only with a ? in front", function () {
    expect(type_string_matches("?n", undefined)).toBe(true);
    expect(type_string_matches("?n", 1)).toBe(true);
    expect(type_string_matches("n", undefined)).toBe(false);
    expect(type_string_matches("?n", null)).toBe(false);
  });

  it("matches no objects, arrays or functions", function () {
    expect(type_string_matches("nsbl", {})).toBe(false);
    expect(type_string_matches("nsbl", [])).toBe(false);
    expect(type_string_matches("nsbl", () => 1)).toBe(false);
  });

  it("ignores characters that are not types", function () {
    expect(type_string_matches("nw", 1)).toBe(true);
    expect(type_string_matches("swo", "a")).toBe(true);
    expect(type_string_matches("swo", 1)).toBe(false);
  });

  it("gives the types in words for messages, without the ? and other characters", function () {
    expect(type_string_text("n")).toBe("number");
    expect(type_string_text("?nsbl")).toBe("number or string or boolean or null");
    expect(type_string_text("nwo")).toBe("number");
  });

  it("types the strings in their order and the values they allow", function () {
    expectTypeOf<"n">().toExtend<TypeString>();
    expectTypeOf<"nl">().toExtend<TypeString>();
    expectTypeOf<"nsbl">().toExtend<TypeString>();
    expectTypeOf<"ln">().not.toExtend<TypeString>();
    expectTypeOf<"?nl">().toExtend<TypeStringOptional>();
    expectTypeOf<TypeStringValue<"n">>().toEqualTypeOf<number>();
    expectTypeOf<TypeStringValue<"nl">>().toEqualTypeOf<number | null>();
    expectTypeOf<TypeStringValue<"?sb">>().toEqualTypeOf<string | boolean | undefined>();
    expectTypeOf<TypeStringValue<"nw">>().toEqualTypeOf<number>();
  });
});
