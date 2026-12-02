//Type strings, the notation for the type of a plain value, used by the parse module for its schemas
//"n" is a number, "s" a string, "b" a boolean and "l" null, a string of several is a union of them, "nl" is a number or null
//The characters come in that order, so every union has one way to write it, a ? in front also allows undefined, a missing value

/**The type of each character of a type string*/
export type TypeStringChars = { n: number; s: string; b: boolean; l: null };

type TypeStringOrder = ["n", "s", "b", "l"];
type Ordered<Chars extends readonly string[]> = Chars extends readonly [
  infer First extends string,
  ...infer Rest extends readonly string[],
]
  ? First | `${First}${Ordered<Rest>}` | Ordered<Rest>
  : never;

/**A type string, one or more of the characters n, s, b and l in that order, the union of their types: "n" is a number, "sl" a string or null.
 * A ? in front also allows undefined, see TypeStringOptional*/
export type TypeString = Ordered<TypeStringOrder>;

/**A type string that also allows undefined, a missing value: "?n" is a number or undefined*/
export type TypeStringOptional = `?${TypeString}`;

/**The type of the values a type string allows, also with a ? in front.
 * A character that is not a type, like the w of a writable member of the fetch parser, adds nothing*/
export type TypeStringValue<S extends string> = S extends `?${infer Rest}`
  ? TypeStringValue<Rest> | undefined
  : S extends `${infer C}${infer Rest}`
    ? C extends keyof TypeStringChars
      ? TypeStringChars[C] | TypeStringValue<Rest>
      : never
    : never;

const NAMES: { readonly [C in keyof TypeStringChars]: string } = {
  n: "number",
  s: "string",
  b: "boolean",
  l: "null",
};

/**True when the value is of a type the type string allows, undefined only with a ? in front.
 * Characters that are not types are ignored*/
export function type_string_matches(type: string, value: unknown): boolean {
  let i = 0;
  if (type.charCodeAt(0) === 63) {
    if (value === undefined) return true;
    i = 1;
  }
  for (; i < type.length; i++) {
    const char = type[i];
    if (
      (char === "n" && typeof value === "number") ||
      (char === "s" && typeof value === "string") ||
      (char === "b" && typeof value === "boolean") ||
      (char === "l" && value === null)
    )
      return true;
  }
  return false;
}

/**The types of a type string in words, for messages: "number or null".
 * The ? in front and characters that are not types are left out*/
export function type_string_text(type: string): string {
  const names: string[] = [];
  for (const char of type)
    if (char in NAMES) names.push(NAMES[char as keyof TypeStringChars]);
  return names.join(" or ");
}
