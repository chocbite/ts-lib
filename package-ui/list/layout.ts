import type { Base } from "#base";
import { list_rising } from "./group";
import { LIST_SORT_KEY_FIELD, type ListSortKeyField } from "./sort";
import type { ListColumnOptions } from "./types";

/**A column of the layout of a list, plain JSON so the app can store it
 * @template C the keys of the columns */
export interface ListLayoutColumn<C extends string = string> {
  /**Key of the column, or #key for the column of the key field in a list with sub rows, which only takes a width as it can not be moved or hidden */
  column: C | ListSortKeyField;
  /**Whether the column is hidden, without it the column is hidden when its hidden option is true, a column that can not be hidden ignores it */
  hidden?: boolean;
  /**Width of the column, given by resizing it or by the width lines of the menu of its title, see ListLayoutWidth
   * Without it the column has its init_width, a column with a fixed width ignores it, the key field column only takes a number */
  width?: ListLayoutWidth;
}

/**A width of a column in the layout, a number of rem, or like the fixed_width of the column options:
 * auto shares the space left with the other auto columns, min is the width of its longest word, its text wrapping at every space,
 * max the width of its widest cell, its text never wrapping */
export type ListLayoutWidth = number | "auto" | "min" | "max";

/**Whether the value is a width of the layout, which is stored by the app, so checked */
const is_width = (value: unknown): value is ListLayoutWidth =>
  typeof value === "number" ||
  value === "auto" ||
  value === "min" ||
  value === "max";

/**The width the layout gives a column, of the first entry of the column, undefined without one or for a value that is no width */
export function list_layout_width(
  layout: readonly ListLayoutColumn[],
  column: string,
): ListLayoutWidth | undefined {
  const width = layout.find((entry) => entry.column === column)?.width;
  return is_width(width) ? width : undefined;
}

/**How the user arranged the columns of a list, their order, which are hidden and their widths, plain JSON so the app can store it
 * The columns show in the order of the array, the columns it does not name follow in their own order, and entries of columns the list does not have are left out
 * Columns that can not be reordered come first in their own order wherever the array has them
 * @template C the keys of the columns, a list takes only its own columns, like ListLayout<"name" | "age"> */
export type ListLayout<C extends string = string> = ListLayoutColumn<C>[];

/**Whether the user can move the column, see reorderable of the column options */
export const list_reorderable = (column: ListColumnOptions<any, Base>) =>
  column.reorderable ?? true;

/**Whether the user can hide the column, see hideable of the column options */
export const list_hideable = (column: ListColumnOptions<any, Base>) =>
  column.hideable ?? true;

/**How a list shows its columns, from their options and the layout */
export interface ListArrangement<K> {
  /**Every column in the order shown, the hidden ones too, the columns that can not be reordered first */
  readonly order: readonly K[];
  /**The hidden columns */
  readonly hidden: ReadonlySet<K>;
  /**Widths of the layout by column, a column without one has its init_width */
  readonly widths: ReadonlyMap<K, ListLayoutWidth>;
  /**Width of the layout in rem of the key field column */
  readonly key_width?: number;
}

/**The arrangement of the columns by the layout
 * @param columns the options of the columns by key
 * @param defaults the columns in their own order, by their order options
 * @param keep_one shows the first column when the layout hides every column, for a list without a key field, which would show nothing to open its menus on */
export function list_arrange<K>(
  columns: ReadonlyMap<K, ListColumnOptions<any, Base>>,
  defaults: readonly K[],
  layout: readonly ListLayoutColumn[],
  keep_one = false,
): ListArrangement<K> {
  //The first entry of a column counts, like for the sort
  const entries = new Map<string, ListLayoutColumn>();
  for (const entry of layout)
    if (!entries.has(entry.column)) entries.set(entry.column, entry);
  const fixed = defaults.filter((key) => !list_reorderable(columns.get(key)!));
  const placed: K[] = [];
  for (const name of entries.keys()) {
    const key = name as K;
    const column = columns.get(key);
    if (column && list_reorderable(column)) placed.push(key);
  }
  const named = new Set(placed);
  const order = [
    ...fixed,
    ...placed,
    ...defaults.filter(
      (key) => !named.has(key) && list_reorderable(columns.get(key)!),
    ),
  ];
  const hidden = new Set<K>();
  const widths = new Map<K, ListLayoutWidth>();
  for (const key of order) {
    const column = columns.get(key)!;
    const entry = entries.get(String(key));
    //Stored by the app, so checked
    const hide =
      typeof entry?.hidden === "boolean" ? entry.hidden : column.hidden;
    if (hide && list_hideable(column)) hidden.add(key);
    if (is_width(entry?.width) && column.fixed_width === undefined)
      widths.set(key, entry.width);
  }
  if (keep_one && order.length && hidden.size === order.length)
    hidden.delete(order[0]);
  const key_width = entries.get(LIST_SORT_KEY_FIELD)?.width;
  return {
    order,
    hidden,
    widths,
    key_width: typeof key_width === "number" ? key_width : undefined,
  };
}

/**The layout of an arrangement, an entry for every column in its order, a hidden only where it is not the hidden option of the column
 * Entries of columns the list does not have are kept after them, so they still apply when the column comes back */
export function list_layout_of<K>(
  columns: ReadonlyMap<K, ListColumnOptions<any, Base>>,
  arrangement: ListArrangement<K>,
  kept: readonly ListLayoutColumn[],
): ListLayout {
  const layout: ListLayout = [];
  if (arrangement.key_width !== undefined)
    layout.push({ column: LIST_SORT_KEY_FIELD, width: arrangement.key_width });
  for (const key of arrangement.order) {
    const column = columns.get(key)!;
    const entry: ListLayoutColumn = { column: String(key) };
    const hidden = arrangement.hidden.has(key);
    if (hidden !== Boolean(column.hidden) && list_hideable(column))
      entry.hidden = hidden;
    const width = arrangement.widths.get(key);
    if (width !== undefined) entry.width = width;
    layout.push(entry);
  }
  const seen = new Set<string>();
  for (const entry of kept)
    if (
      entry.column !== LIST_SORT_KEY_FIELD &&
      !columns.has(entry.column as K) &&
      !seen.has(entry.column)
    ) {
      seen.add(entry.column);
      layout.push(entry);
    }
  return layout;
}

/**How the cells of every row change from the columns shown before to those shown now, the same for every row, so the list works it out once */
export interface ListColumnsPlan {
  /**For each column shown now, its place among those shown before, -1 for a column that was hidden */
  readonly from: readonly number[];
  /**For each column shown now, whether its cell stays where it is, the longest run of the columns that keep their order, the others move */
  readonly keep: readonly boolean[];
  /**The places among the columns shown before of those hidden now */
  readonly gone: readonly number[];
  /**Whether a column is shown now that was hidden */
  readonly added: boolean;
}

/**The plan for the cells of the rows when the shown columns change, undefined when they are the same */
export function list_columns_plan<K>(
  before: readonly K[],
  after: readonly K[],
): ListColumnsPlan | undefined {
  if (
    before.length === after.length &&
    before.every((key, i) => key === after[i])
  )
    return undefined;
  const at = new Map(before.map((key, i) => [key, i]));
  const from = after.map((key) => at.get(key) ?? -1);
  const stays = new Set(from);
  return {
    from,
    keep: list_rising(from),
    gone: before.flatMap((_, i) => (stays.has(i) ? [] : [i])),
    added: from.includes(-1),
  };
}
