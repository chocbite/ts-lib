import { px_to_rem, theme_init } from "#theme";
import { err, ok } from "@chocbite/ts-lib/result";
import {
  state,
  type State,
  type StateJsonCompatible,
  type StateOrVal,
} from "@chocbite/ts-lib/state";
import { afterEach, describe, expect, expectTypeOf, it } from "vitest";
import list, { type ListFilter, type ListLayout, type ListSort } from "..";
import type { ListTextField } from "../field";
import { list_arrange, list_layout_of } from "../layout";
import type { ListRow } from "../row";
import type { ListColumnOptions } from "../types";

//Widths come from theme variables
theme_init();

afterEach(() => {
  //The advanced search is a panel of the panel container, outside the body
  for (const panel of document.querySelectorAll("composition-panel"))
    (panel as HTMLElement & { close(): void }).close();
  document.body.replaceChildren();
});

type AnyRow = ListRow<any, any, any, any>;

interface Machine {
  id: number;
  name: string;
  load: number;
  place: string;
  note: string;
  broken?: boolean;
  sub?: Machine[];
}
type Column = "name" | "load" | "place" | "note";
const machines = (): Machine[] => [
  { id: 1, name: "Press", load: 40, place: "Oslo", note: "oiled" },
  { id: 2, name: "Lathe", load: 75, place: "Rome", note: "new belt" },
  { id: 3, name: "Drill", load: 10, place: "Kyiv", note: "oslo spare" },
];

/**How often fields were made and given values, by column */
let made: Record<Column, number>;
let applied: Record<Column, number>;
const count = () => {
  made = { name: 0, load: 0, place: 0, note: 0 };
  applied = { name: 0, load: 0, place: 0, note: 0 };
};

type Extra = Partial<ListColumnOptions<string | number, ListTextField>>;
const column = (key: Column, title: string, extra: Extra = {}) =>
  list.column({
    title,
    field_gen: () => {
      made[key]++;
      return list.text_field();
    },
    field_apply: (field, value: string | number) => {
      applied[key]++;
      field.text = String(value);
    },
    ...extra,
  });
const columns = (extra: Partial<Record<Column, Extra>> = {}) => ({
  name: column("name", "Name", { type: "string", ...extra.name }),
  load: column("load", "Load", { type: "number", ...extra.load }),
  place: column("place", "Place", { type: "string", ...extra.place }),
  note: column("note", "Note", extra.note),
});

interface Inputs {
  layout?: StateOrVal<ListLayout<Column>>;
  search?: StateOrVal<string>;
  filter?: StateOrVal<ListFilter<Column>>;
  sort?: StateOrVal<ListSort<Column>>;
  column_search?: boolean;
}

/**A list of machines, a tree with sub_rows, the fields count how often they are made and given values */
function machine_list(
  inputs: Inputs = {},
  extra: Partial<Record<Column, Extra>> = {},
  rows: StateOrVal<Machine[]> = machines(),
  sub_rows = false,
  headless = false,
) {
  count();
  const container = list.container(
    {
      transform: (m: Machine) =>
        m.broken
          ? err("Broken")
          : ok({
              openable: Boolean(m.sub),
              opened: true,
              sub_rows: () => m.sub ?? [],
              key_field: { text: m.name },
              values: {
                name: m.name,
                load: m.load,
                place: m.place,
                note: m.note,
              },
            }),
      sub_rows,
      headless,
      search_delay: 0,
      search_menu: true,
    },
    { columns: columns(extra), rows, ...inputs },
  );
  container.style.width = "50rem";
  document.body.append(container);
  return container;
}

const rows_of = (container: HTMLElement) =>
  [...container.querySelectorAll("list-row")] as AnyRow[];
const ids = (container: HTMLElement) =>
  rows_of(container)
    .filter((row) => !row.search_hidden)
    .map((row) => (row.data as Machine).id);
/**The cells of the columns of a row, in the order shown */
const cells_of = (row: Element) => [
  ...row.querySelectorAll<HTMLElement>(":scope > div > list-textfield"),
];
const texts_of = (row: Element) =>
  cells_of(row).map((cell) => cell.textContent);
/**The titles of the columns, without the key field column */
const headers = (container: HTMLElement) => [
  ...container.querySelectorAll<HTMLElement>("list-headerfield:not(.key)"),
];
const titles = (container: HTMLElement) =>
  headers(container).map((header) => header.querySelector("span")!.textContent);
const grid = (container: HTMLElement) =>
  (container.firstElementChild as HTMLElement).style.gridTemplateColumns;
const search_cell = (header: HTMLElement) =>
  header.querySelector(":scope > [class~=list-search-cell]");

/**Drags the resize handle of the title by the distance, the handle captures the pointer */
function resize(header: HTMLElement, by: number) {
  header.setPointerCapture = () => {};
  header.releasePointerCapture = () => {};
  const sizer = header.firstElementChild!.lastElementChild as HTMLElement;
  const start = (header.firstElementChild as HTMLElement).offsetWidth;
  sizer.dispatchEvent(
    new PointerEvent("pointerdown", { clientX: 100, pointerId: 1 }),
  );
  header.dispatchEvent(
    new PointerEvent("pointermove", { clientX: 100 + by, pointerId: 1 }),
  );
  return {
    width: px_to_rem(start + by),
    end: () =>
      header.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 })),
    /**A second press within 300 ms, which sizes the column by its options */
    double: () =>
      sizer.dispatchEvent(
        new PointerEvent("pointerdown", { clientX: 100, pointerId: 1 }),
      ),
  };
}

//      _________     _______  ______  _____
//     |__   __\ \   / /  __ \|  ____|/ ____|
//        | |   \ \_/ /| |__) | |__  | (___
//        | |    \   / |  ___/|  __|  \___ \
//        | |     | |  | |    | |____ ____) |
//        |_|     |_|  |_|    |______|_____/

describe("List layout types", () => {
  it("takes only the columns of the list in the layout, the sort and the filter, and is plain JSON", () => {
    expectTypeOf<StateJsonCompatible<ListLayout>>().toEqualTypeOf<true>();
    const options = {
      transform: (n: number) => ok({ values: { a: String(n) } }),
    };
    const columns = { a: list.column_string("A") };
    list.container(options, {
      columns,
      layout: [
        { column: "a", hidden: true, width: 5 },
        { column: "#key", width: 10 },
        // @ts-expect-error not a column of the list
        { column: "b" },
      ],
      sort: [
        { column: "#key", direction: "asc" },
        // @ts-expect-error not a column of the list
        { column: "b", direction: "asc" },
      ],
      filter: {
        conditions: [
          // @ts-expect-error not a column of the list
          { column: "b", type: "bool", value: true },
        ],
      },
    });
    const wide: State<ListLayout> = state.ok_w<ListLayout>([]);
    list.container(options, {
      columns,
      // @ts-expect-error a state has the type of the columns of the list, like ListLayout<"a">
      layout: wide,
    });
    list.container(options, {
      columns,
      layout: state.ok_w<ListLayout<"a">>([]),
      sort: state.ok_w<ListSort<"a">>([]),
      filter: state.ok_w<ListFilter<"a">>({ conditions: [] }),
    });
  });
});

//       ____  _____  _____  ______ _____
//      / __ \|  __ \|  __ \|  ____|  __ \
//     | |  | | |__) | |  | | |__  | |__) |
//     | |  | |  _  /| |  | |  __| |  _  /
//     | |__| | | \ \| |__| | |____| | \ \
//      \____/|_|  \_\_____/|______|_|  \_\

describe("List layout of the columns", () => {
  it("orders the columns by the layout, those it does not name after them in their own order, without columns the list does not have", () => {
    const container = machine_list({
      layout: [
        { column: "place" },
        // @ts-expect-error a column the list does not have, like in a layout stored before an update of the app
        { column: "gone" },
        { column: "load" },
        //The first entry of a column counts
        { column: "place", hidden: true },
      ],
    });
    expect(titles(container)).toEqual(["Place", "Load", "Name", "Note"]);
    expect(texts_of(rows_of(container)[0])).toEqual([
      "Oslo",
      "40",
      "Press",
      "oiled",
    ]);
  });

  it("puts the columns that can not be moved first, in their own order", () => {
    const container = machine_list(
      { layout: [{ column: "note" }, { column: "place" }, { column: "name" }] },
      { name: { reorderable: false }, note: { reorderable: false } },
    );
    expect(titles(container)).toEqual(["Name", "Note", "Place", "Load"]);
  });

  it("hides columns by their option and by the layout, a column that can not be hidden stays shown", () => {
    const layout = state.ok_w<ListLayout<Column>>([
      { column: "note", hidden: true },
      { column: "name", hidden: true },
    ]);
    const container = machine_list(
      { layout },
      { place: { hidden: true }, name: { hideable: false } },
    );
    expect(titles(container)).toEqual(["Name", "Load"]);
    expect(texts_of(rows_of(container)[0])).toEqual(["Press", "40"]);
    void layout.write([{ column: "place", hidden: false }]);
    expect(titles(container)).toEqual(["Place", "Name", "Load", "Note"]);
  });

  it("makes no fields for hidden columns", () => {
    machine_list({ layout: [{ column: "note", hidden: true }] });
    expect(made).toEqual({ name: 3, load: 3, place: 3, note: 0 });
    expect(applied.note).toBe(0);
  });

  it("moves the cells of the rows when the layout changes, keeping their fields", () => {
    const layout = state.ok_w<ListLayout<Column>>([]);
    const container = machine_list({ layout });
    const [name, load, place, note] = cells_of(rows_of(container)[1]);
    const before = { ...made };
    const values = { ...applied };
    void layout.write([{ column: "note" }, { column: "load" }]);
    expect(cells_of(rows_of(container)[1])).toEqual([note, load, name, place]);
    expect(texts_of(rows_of(container)[1])).toEqual([
      "new belt",
      "75",
      "Lathe",
      "Rome",
    ]);
    expect(made).toEqual(before);
    expect(applied).toEqual(values);
  });

  it("makes the fields of a column that is shown with their values, and removes those of a hidden one", () => {
    const layout = state.ok_w<ListLayout<Column>>([
      { column: "note", hidden: true },
    ]);
    const container = machine_list({ layout });
    void layout.write([{ column: "load", hidden: true }]);
    expect(made).toEqual({ name: 3, load: 3, place: 3, note: 3 });
    expect(applied.note).toBe(3);
    expect(rows_of(container).map(texts_of)).toEqual([
      ["Press", "Oslo", "oiled"],
      ["Lathe", "Rome", "new belt"],
      ["Drill", "Kyiv", "oslo spare"],
    ]);
  });

  it("arranges the cells of sub rows, and of a row that was invalid once it is valid", () => {
    const rows = state.ok_w<Machine[]>([
      {
        ...machines()[0],
        sub: [{ id: 11, name: "Die", load: 5, place: "Oslo", note: "cut" }],
      },
      { ...machines()[1], broken: true },
    ]);
    const layout = state.ok_w<ListLayout<Column>>([]);
    const container = machine_list({ layout }, {}, rows, true);
    void layout.write([{ column: "place" }, { column: "name", hidden: true }]);
    expect(rows_of(container).map(texts_of)).toEqual([
      ["Oslo", "40", "oiled"],
      ["Oslo", "5", "cut"],
      [],
    ]);
    rows.array.change(1, machines()[1]);
    expect(texts_of(rows_of(container)[2])).toEqual(["Rome", "75", "new belt"]);
  });

  it("keeps the titles and the cells of the column search of the columns that stay, a column that is shown gets its own", () => {
    const layout = state.ok_w<ListLayout<Column>>([
      { column: "place", hidden: true },
    ]);
    const container = machine_list({ layout, column_search: true });
    const [name, load, note] = headers(container);
    const cell = search_cell(load);
    void layout.write([{ column: "note" }, { column: "load" }]);
    const [first, second, third, fourth] = headers(container);
    expect([first, second, third]).toEqual([note, load, name]);
    expect(search_cell(load)).toBe(cell);
    expect(titles(container)[3]).toBe("Place");
    expect(search_cell(fourth)).not.toBeNull();
  });

  it("keeps the arrangement when the columns change", () => {
    const container = machine_list({ layout: [{ column: "note" }] });
    container.set({ columns: columns() });
    expect(titles(container)).toEqual(["Note", "Name", "Load", "Place"]);
  });
});

//       _____ ______          _____   _____ _    _
//      / ____|  ____|   /\   |  __ \ / ____| |  | |
//     | (___ | |__     /  \  | |__) | |    | |__| |
//      \___ \|  __|   / /\ \ |  _  /| |    |  __  |
//      ____) | |____ / ____ \| | \ \| |____| |  | |
//     |_____/|______/_/    \_\_|  \_\\_____|_|  |_|

describe("List layout with the search and the sort", () => {
  it("does not find the text in hidden columns, and finds it once the column is shown", () => {
    const layout = state.ok_w<ListLayout<Column>>([
      { column: "note", hidden: true },
    ]);
    const container = machine_list({ layout, search: "oslo" });
    expect(ids(container)).toEqual([1]);
    void layout.write([]);
    expect(ids(container)).toEqual([1, 3]);
    const drill = rows_of(container)[2];
    expect(cells_of(drill)[3].classList.contains("search-found")).toBe(true);
  });

  it("filters by the conditions of hidden columns", () => {
    const container = machine_list({
      layout: [{ column: "load", hidden: true }],
      filter: {
        conditions: [{ column: "load", type: "number", op: ">", value: 30 }],
      },
    });
    expect(ids(container)).toEqual([1, 2]);
  });

  it("sorts by hidden columns", () => {
    const container = machine_list({
      layout: [{ column: "load", hidden: true }],
      sort: [{ column: "load", direction: "asc" }],
    });
    expect(ids(container)).toEqual([3, 1, 2]);
  });

  it("has the hidden columns in the advanced search", () => {
    const container = machine_list({
      layout: [{ column: "load", hidden: true }],
    });
    container.advanced_search("load");
    const condition = document.querySelector("list-advancedcondition")!;
    expect(
      condition.querySelector("form-dropdown")!.firstElementChild!.textContent,
    ).toBe("Load");
  });
});

//     __          _______ _____ _______ _    _  _____
//     \ \        / /_   _|  __ \__   __| |  | |/ ____|
//      \ \  /\  / /  | | | |  | | | |  | |__| | (___
//       \ \/  \/ /   | | | |  | | | |  |  __  |\___ \
//        \  /\  /   _| |_| |__| | | |  | |  | |____) |
//         \/  \/   |_____|_____/  |_|  |_|  |_|_____/

describe("List layout widths", () => {
  it("sizes the columns by the widths of the layout, a column with a fixed width ignores it", () => {
    const container = machine_list(
      {
        layout: [
          { column: "name", width: 12 },
          { column: "note", width: 9 },
        ],
      },
      { note: { fixed_width: 4 }, place: { init_width: 6 } },
    );
    //The columns the layout names come first
    expect(grid(container)).toBe("12rem 4rem auto 6rem");
  });

  it("writes the widths to the layout once a resize ends, and the column takes its options again at a double press", () => {
    const layout = state.ok_w<ListLayout<Column>>([]);
    const container = machine_list({ layout }, { place: { init_width: 6 } });
    const drag = resize(headers(container)[0], 50);
    expect(layout.ok()).toEqual([]);
    expect(parseFloat(grid(container))).toBeCloseTo(drag.width);
    drag.end();
    const written = layout.ok();
    expect(written.map((entry) => entry.column)).toEqual([
      "name",
      "load",
      "place",
      "note",
    ]);
    expect(written[0].width).toBeCloseTo(drag.width);
    //The other auto width columns keep the width they had, so resizing one does not resize them, place keeps its init width
    expect(typeof written[1].width).toBe("number");
    expect(written[2].width).toBeUndefined();
    drag.double();
    expect(layout.ok()[0]).toEqual({ column: "name" });
    expect(grid(container).split(" ")[0]).toBe("auto");
  });

  it("writes the width of the key field column as #key", () => {
    const layout = state.ok_w<ListLayout<Column>>([]);
    const container = machine_list({ layout }, {}, machines(), true);
    const key = container.querySelector<HTMLElement>("list-headerfield.key")!;
    const drag = resize(key, 40);
    drag.end();
    expect(layout.ok()[0].column).toBe("#key");
    expect(layout.ok()[0].width).toBeCloseTo(drag.width);
    document.body.replaceChildren();
    const again = machine_list({ layout: layout.ok() }, {}, machines(), true);
    expect(
      parseFloat(
        (again.firstElementChild as HTMLElement).style.getPropertyValue(
          "--list-key-width",
        ),
      ),
    ).toBeCloseTo(drag.width);
  });

  it("has no resize handles while the layout is a read only state", () => {
    const layout = state.ok<ListLayout<Column>>([]);
    const container = machine_list(
      { layout: layout.read_only },
      {},
      machines(),
      true,
    );
    const key = container.querySelector<HTMLElement>("list-headerfield.key")!;
    for (const header of [key, ...headers(container)])
      expect(header.firstElementChild!.childElementCount).toBe(1);
  });

  it("keeps the entries of columns the list does not have when it writes the layout", () => {
    const layout = state.ok_w<ListLayout<Column>>([
      // @ts-expect-error a column the list does not have, like in a layout stored before an update of the app
      { column: "gone", width: 3 },
    ]);
    const container = machine_list({ layout });
    resize(headers(container)[0], 20).end();
    expect(layout.ok().at(-1)).toEqual({ column: "gone", width: 3 });
  });
});

//      __  __  ______      _______ _   _  _____
//     |  \/  |/ __ \ \    / /_   _| \ | |/ ____|
//     | \  / | |  | \ \  / /  | | |  \| | |  __
//     | |\/| | |  | |\ \/ /   | | | . ` | | |_ |
//     | |  | | |__| | \  /   _| |_| |\  | |__| |
//     |_|  |_|\____/   \/   |_____|_| \_|\_____|

/**The box of a title, which takes the press that moves its column */
const title_box = (container: HTMLElement, title: string) =>
  headers(container).find(
    (header) => header.querySelector("span")!.textContent === title,
  )!.firstElementChild as HTMLElement;
const pointer = (
  target: HTMLElement,
  type: string,
  x: number,
  y: number,
  more: PointerEventInit = {},
) =>
  target.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      button: 0,
      pointerId: 1,
      clientX: x,
      clientY: y,
      ...more,
    }),
  );
/**Presses the title and moves the pointer to the place, a part of the width into the title there, 0.2 is its left part, without letting go
 * @returns lets go */
function drag(
  container: HTMLElement,
  title: string,
  to: string,
  part: number,
  more: PointerEventInit = {},
) {
  const box = title_box(container, title);
  const start = box.getBoundingClientRect();
  const target = title_box(container, to).getBoundingClientRect();
  const y = start.top + start.height / 2;
  pointer(box, "pointerdown", start.left + 10, y, more);
  pointer(box, "pointermove", start.left + 20, y, more);
  const x = target.left + target.width * part;
  pointer(box, "pointermove", x, y, more);
  return (at_y = y) => pointer(box, "pointerup", x, at_y, more);
}

describe("List columns moved by their titles", () => {
  it("moves a column in front of the title past whose middle it is let go, and writes the layout", () => {
    const layout = state.ok_w<ListLayout<Column>>([]);
    const container = machine_list({ layout });
    drag(container, "Note", "Load", 0.3)();
    expect(titles(container)).toEqual(["Name", "Note", "Load", "Place"]);
    expect(layout.ok().map((entry) => entry.column)).toEqual([
      "name",
      "note",
      "load",
      "place",
    ]);
    drag(container, "Name", "Place", 0.7)();
    expect(titles(container)).toEqual(["Note", "Load", "Place", "Name"]);
  });

  it("shows a line where the column goes and a label with its title while it moves", async () => {
    const container = machine_list();
    const done = drag(container, "Note", "Load", 0.3);
    //Drawn at the frames while it moves
    await new Promise((resolve) => requestAnimationFrame(resolve));
    const line = container.querySelector<HTMLElement>(".list-column-drop")!;
    expect(line.hidden).toBe(false);
    const load = title_box(container, "Load").getBoundingClientRect();
    expect(line.getBoundingClientRect().left).toBeCloseTo(load.left - 2, 0);
    expect(document.querySelector(".list-drag-label")!.textContent).toBe(
      "Note",
    );
    expect(headers(container)[3].classList.contains("moving")).toBe(true);
    done();
    expect(line.hidden).toBe(true);
    expect(document.querySelector(".list-drag-label")).toBeNull();
  });

  it("sorts at a click that did not move, not at the click after a move", () => {
    const sort = state.ok_w<ListSort<Column>>([]);
    const container = machine_list({ sort });
    const box = title_box(container, "Name");
    const rect = box.getBoundingClientRect();
    pointer(box, "pointerdown", rect.left + 10, rect.top + 5);
    pointer(box, "pointermove", rect.left + 12, rect.top + 5);
    pointer(box, "pointerup", rect.left + 12, rect.top + 5);
    box.click();
    expect(sort.ok()).toEqual([{ column: "name", direction: "asc" }]);
    drag(container, "Name", "Place", 0.7)();
    title_box(container, "Name").click();
    expect(sort.ok()).toEqual([{ column: "name", direction: "asc" }]);
  });

  it("does not drop in front of the columns that can not be moved", () => {
    const container = machine_list({}, { name: { reorderable: false } });
    drag(container, "Note", "Name", 0.1)();
    expect(titles(container)).toEqual(["Name", "Note", "Load", "Place"]);
  });

  it("keeps the hidden columns in their places", () => {
    const layout = state.ok_w<ListLayout<Column>>([
      { column: "load", hidden: true },
    ]);
    const container = machine_list({ layout });
    drag(container, "Name", "Note", 0.7)();
    expect(
      layout
        .ok()
        .map((entry) => entry.column + (entry.hidden ? " hidden" : "")),
    ).toEqual(["load hidden", "place", "note", "name"]);
  });

  it("cancels with escape and when let go away from the list", () => {
    const layout = state.ok_w<ListLayout<Column>>([]);
    const container = machine_list({ layout });
    drag(container, "Note", "Name", 0.1);
    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", cancelable: true }),
    );
    expect(document.querySelector(".list-drag-label")).toBeNull();
    pointer(title_box(container, "Note"), "pointerup", 0, 0);
    const away = container.getBoundingClientRect().bottom + 200;
    drag(container, "Note", "Name", 0.1)(away);
    expect(layout.ok()).toEqual([]);
    expect(titles(container)).toEqual(["Name", "Load", "Place", "Note"]);
  });

  it("does not move with a read only layout or a touch, which scrolls the list", () => {
    const fixed = machine_list({
      layout: state.ok<ListLayout<Column>>([]).read_only,
    });
    drag(fixed, "Note", "Name", 0.1)();
    expect(titles(fixed)).toEqual(["Name", "Load", "Place", "Note"]);
    document.body.replaceChildren();
    const layout = state.ok_w<ListLayout<Column>>([]);
    const touch = machine_list({ layout });
    drag(touch, "Note", "Name", 0.1, { pointerType: "touch" })();
    expect(layout.ok()).toEqual([]);
  });
});

//      __  __ ______ _   _ _    _  _____
//     |  \/  |  ____| \ | | |  | |/ ____|
//     | \  / | |__  |  \| | |  | | (___
//     | |\/| |  __| | . ` | |  | |\___ \
//     | |  | | |____| |\  | |__| |____) |
//     |_|  |_|______|_| \_|\____/|_____/

const right_click = (element: Element) =>
  element.dispatchEvent(
    new MouseEvent("contextmenu", { bubbles: true, cancelable: true }),
  );
const options = () => [
  ...document.documentElement.querySelectorAll<HTMLElement>(
    "contextmenu-option",
  ),
];
const texts = () => options().map((option) => option.textContent);
const choose = (text: string) =>
  options()
    .find((option) => option.textContent === text)!
    .click();
/**Closes the open menu with escape, the focus is in it */
const close_menu = () => {
  document.activeElement?.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Escape",
      code: "Escape",
      bubbles: true,
    }),
  );
  expect(options()).toEqual([]);
};
/**The lines of the columns in the menu of a title, without the sort and search lines */
const column_lines = () =>
  texts().filter((text) =>
    ["Move left", "Move right", "Hide column", "Columns…"].includes(text),
  );
const title_span = (container: HTMLElement, title: string) =>
  title_box(container, title).querySelector("span")!;

describe("List column lines in the menus", () => {
  it("moves a column left and right and hides it from the menu of its title", () => {
    const layout = state.ok_w<ListLayout<Column>>([]);
    const container = machine_list({ layout });
    right_click(title_span(container, "Load"));
    expect(column_lines()).toEqual([
      "Move left",
      "Move right",
      "Hide column",
      "Columns…",
    ]);
    choose("Move left");
    expect(titles(container)).toEqual(["Load", "Name", "Place", "Note"]);
    right_click(title_span(container, "Load"));
    expect(column_lines()).toEqual(["Move right", "Hide column", "Columns…"]);
    choose("Move right");
    right_click(title_span(container, "Load"));
    choose("Move right");
    expect(titles(container)).toEqual(["Name", "Place", "Load", "Note"]);
    right_click(title_span(container, "Note"));
    expect(column_lines()).toEqual(["Move left", "Hide column", "Columns…"]);
    choose("Hide column");
    expect(titles(container)).toEqual(["Name", "Place", "Load"]);
    expect(layout.ok().find((entry) => entry.column === "note")).toEqual({
      column: "note",
      hidden: true,
    });
  });

  it("does not move a column in front of the columns that can not be moved, nor those", () => {
    const container = machine_list({}, { name: { reorderable: false } });
    right_click(title_span(container, "Load"));
    expect(column_lines()).toEqual(["Move right", "Hide column", "Columns…"]);
    close_menu();
    right_click(title_span(container, "Name"));
    expect(column_lines()).toEqual(["Hide column", "Columns…"]);
    close_menu();
  });

  it("hides the column of a cell from the menu of its row", () => {
    const container = machine_list();
    right_click(cells_of(rows_of(container)[0])[2]);
    expect(texts()).toContain("Hide column");
    choose("Hide column");
    expect(titles(container)).toEqual(["Name", "Load", "Note"]);
  });

  it("does not hide the last column of a list without sub rows, a tree can hide every column as its key column stays", () => {
    const flat = machine_list({
      layout: [
        { column: "name", hidden: true },
        { column: "load", hidden: true },
        { column: "place", hidden: true },
      ],
    });
    right_click(title_span(flat, "Note"));
    expect(column_lines()).toEqual(["Columns…"]);
    close_menu();
    document.body.replaceChildren();
    const tree = machine_list(
      {
        layout: [
          { column: "name", hidden: true },
          { column: "load", hidden: true },
          { column: "place", hidden: true },
        ],
      },
      {},
      machines(),
      true,
    );
    right_click(title_span(tree, "Note"));
    choose("Hide column");
    expect(titles(tree)).toEqual([]);
    expect(rows_of(tree).map(texts_of)).toEqual([[], [], []]);
  });

  it("shows the first column when the layout hides every column of a list without sub rows", () => {
    const container = machine_list({
      layout: [
        { column: "load", hidden: true },
        { column: "name", hidden: true },
        { column: "place", hidden: true },
        { column: "note", hidden: true },
      ],
    });
    expect(titles(container)).toEqual(["Load"]);
  });

  it("has no column lines while the layout is a read only state", () => {
    const container = machine_list({
      layout: state.ok<ListLayout<Column>>([]).read_only,
    });
    right_click(title_span(container, "Load"));
    expect(column_lines()).toEqual([]);
    close_menu();
    right_click(cells_of(rows_of(container)[0])[1]);
    expect(column_lines()).toEqual([]);
    close_menu();
  });

  it("has the line opening the panel of the columns in the menus of a headless list", () => {
    const container = machine_list({}, {}, machines(), false, true);
    right_click(cells_of(rows_of(container)[0])[1]);
    expect(column_lines()).toEqual(["Hide column", "Columns…"]);
    close_menu();
    right_click(container);
    expect(texts().at(-1)).toBe("Columns…");
    close_menu();
  });

  it("has no column lines for a single column that can not be hidden by its list", () => {
    count();
    const container = list.container(
      { transform: (n: number) => ok({ values: { a: String(n) } }) },
      { columns: { a: list.column_string("A") }, rows: [1] },
    );
    document.body.append(container);
    right_click(cells_of(rows_of(container)[0])[0]);
    expect(column_lines()).toEqual([]);
    close_menu();
  });
});

/**Opens the width submenu of the open menu, its lines with a checkmark in front of the checked one */
function width_menu() {
  const sub = document.querySelector<HTMLElement>("contextmenu-submenu")!;
  expect(sub.textContent).toContain("Width");
  sub.click();
  return [...sub.querySelectorAll<HTMLElement>("contextmenu-option")].map(
    (option) => {
      const text = option.textContent.replace("✓", "");
      return option.textContent.includes("✓") ? "✓ " + text : text;
    },
  );
}

describe("List column widths from the menu", () => {
  it("sizes the columns by auto, minimum and maximum widths of the layout", () => {
    const container = machine_list(
      {
        layout: [
          { column: "name", width: "max" },
          { column: "load", width: "min" },
          { column: "place", width: "auto" },
        ],
      },
      { place: { init_width: 6 } },
    );
    expect(grid(container)).toBe("max-content min-content auto auto");
  });

  it("has the widths in a submenu of the title, the one the column has checked, and writes the layout", () => {
    const layout = state.ok_w<ListLayout<Column>>([]);
    const container = machine_list({ layout }, { place: { init_width: 6 } });
    const place = () => grid(container).split(" ")[2];
    right_click(title_span(container, "Place"));
    expect(width_menu()).toEqual([
      "✓ Default",
      "Auto",
      "Minimum width",
      "Maximum content width",
    ]);
    choose("Maximum content width");
    expect(layout.ok().find((entry) => entry.column === "place")).toEqual({
      column: "place",
      width: "max",
    });
    expect(place()).toBe("max-content");
    right_click(title_span(container, "Place"));
    expect(width_menu()).toEqual([
      "Default",
      "Auto",
      "Minimum width",
      "✓ Maximum content width",
    ]);
    choose("Auto");
    expect(place()).toBe("auto");
    right_click(title_span(container, "Place"));
    expect(width_menu()).toEqual([
      "Default",
      "✓ Auto",
      "Minimum width",
      "Maximum content width",
    ]);
    choose("Default");
    expect(place()).toBe("6rem");
    expect(layout.ok().find((entry) => entry.column === "place")).toEqual({
      column: "place",
    });
  });

  it("checks the width the layout state has while the submenu is open", () => {
    const layout = state.ok_w<ListLayout<Column>>([]);
    const container = machine_list({ layout });
    right_click(title_span(container, "Name"));
    expect(width_menu()[0]).toBe("✓ Auto");
    void layout.write([{ column: "name", width: "max" }]);
    const lines = [
      ...document.querySelectorAll("contextmenu-submenu contextmenu-option"),
    ].map((option) => option.textContent);
    expect(lines).toEqual(["Auto", "Minimum width", "Maximum content width✓"]);
    close_menu();
  });

  it("has an icon on every line of the menus of the list", () => {
    count();
    const container = list.container(
      {
        transform: (m: Machine) =>
          ok({
            openable: true,
            sub_rows: () => [],
            values: { name: m.name, load: m.load },
          }),
        sub_rows: true,
        search_menu: true,
        selection: { mode: "multi", key: (m: Machine) => m.id },
      },
      {
        columns: {
          name: column("name", "Name", { type: "string", init_width: 8 }),
          load: column("load", "Load", { type: "number" }),
        },
        rows: machines(),
        search: "e",
        sort: [{ column: "name", direction: "asc" }],
      },
    );
    document.body.append(container);
    const missing = new Set<string>();
    const check = () => {
      for (const option of document.querySelectorAll(
        "contextmenu-option, contextmenu-submenu",
      ))
        if (!option.querySelector("svg"))
          missing.add(option.textContent.replace("✓", ""));
    };
    right_click(cells_of(rows_of(container)[0])[0]);
    check();
    close_menu();
    right_click(title_span(container, "Name"));
    width_menu();
    check();
    close_menu();
    expect([...missing]).toEqual([]);
  });

  it("has no default for a column without a width of its own, auto is its own, a resized one checks none", () => {
    const layout = state.ok_w<ListLayout<Column>>([
      { column: "name", width: "min" },
    ]);
    const container = machine_list({ layout });
    right_click(title_span(container, "Name"));
    expect(width_menu()).toEqual([
      "Auto",
      "✓ Minimum width",
      "Maximum content width",
    ]);
    choose("Auto");
    expect(layout.ok()[0]).toEqual({ column: "name" });
    resize(headers(container)[0], 30).end();
    right_click(title_span(container, "Name"));
    expect(width_menu()).toEqual([
      "Auto",
      "Minimum width",
      "Maximum content width",
    ]);
    close_menu();
  });

  it("keeps the minimum and maximum widths when another column is resized", () => {
    const layout = state.ok_w<ListLayout<Column>>([
      { column: "name", width: "max" },
      { column: "load", width: "min" },
    ]);
    const container = machine_list({ layout });
    resize(headers(container)[2], 30).end();
    expect(layout.ok().slice(0, 2)).toEqual([
      { column: "name", width: "max" },
      { column: "load", width: "min" },
    ]);
    //The auto column that was not resized got the width it had
    expect(typeof layout.ok()[3].width).toBe("number");
  });

  it("has no width lines for a column with a fixed width or with a read only layout", () => {
    const container = machine_list({}, { load: { fixed_width: 4 } });
    right_click(title_span(container, "Load"));
    expect(document.querySelector("contextmenu-submenu")).toBeNull();
    close_menu();
    document.body.replaceChildren();
    const fixed = machine_list({
      layout: state.ok<ListLayout<Column>>([]).read_only,
    });
    right_click(title_span(fixed, "Name"));
    expect(document.querySelector("contextmenu-submenu")).toBeNull();
    close_menu();
  });
});

//      _____        _   _ ______ _
//     |  __ \ /\   | \ | |  ____| |
//     | |__) /  \  |  \| | |__  | |
//     |  ___/ /\ \ | . ` |  __| | |
//     | |  / ____ \| |\  | |____| |____
//     |_| /_/    \_\_| \_|______|______|

const panel = () => document.querySelector<HTMLElement>("list-columnsdialog");
const panel_rows = () => [...panel()!.querySelectorAll<AnyRow>("list-row")];
/**The columns in the panel, with their switch on or off, locked ones in brackets, without a switch only the title */
const panel_columns = () =>
  panel_rows().map((row) => {
    const title = row.querySelector("list-textfield")!.textContent;
    const toggle = switch_of(row);
    if (!toggle.checkVisibility({ visibilityProperty: true })) return title;
    const on = toggle.querySelector(":scope > div")!.classList.contains("on");
    const text = title + (on ? " on" : " off");
    return toggle.inert ? `[${text}]` : text;
  });
const switch_of = (row: Element) =>
  row.querySelector<HTMLElement>("form-switch")!;
const panel_button = (text: string) =>
  [...panel()!.querySelectorAll<HTMLElement>("form-button")].find(
    (button) => button.textContent === text,
  )!;
const settle = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

describe("List panel of the columns", () => {
  it("opens from the menu with every column in the order shown, and shows or hides one with its switch right away", async () => {
    const layout = state.ok_w<ListLayout<Column>>([
      { column: "place", hidden: true },
      { column: "note" },
    ]);
    const container = machine_list({ layout });
    right_click(title_span(container, "Load"));
    choose("Columns…");
    expect(panel_columns()).toEqual([
      "Place off",
      "Note on",
      "Name on",
      "Load on",
    ]);
    //A switch checks its value before it gives it on, a moment later
    switch_of(panel_rows()[0]).click();
    await settle();
    expect(titles(container)).toEqual(["Place", "Note", "Name", "Load"]);
    switch_of(panel_rows()[3]).click();
    await settle();
    expect(titles(container)).toEqual(["Place", "Note", "Name"]);
    expect(panel_columns()).toEqual([
      "Place on",
      "Note on",
      "Name on",
      "Load off",
    ]);
  });

  it("has no switch for a column that can not be hidden, and locks that of the last shown column of a list without sub rows", async () => {
    const container = machine_list(
      {
        layout: [
          { column: "load", hidden: true },
          { column: "place", hidden: true },
        ],
      },
      { name: { hideable: false } },
    );
    container.arrange_columns();
    expect(panel_columns()).toEqual([
      "Load off",
      "Place off",
      "Name",
      "Note on",
    ]);
    switch_of(panel_rows()[3]).click();
    await settle();
    expect(panel_columns()).toEqual([
      "Load off",
      "Place off",
      "Name",
      "Note off",
    ]);
    panel_button("Close").click();
    document.body.replaceChildren();
    machine_list({
      layout: [
        { column: "load", hidden: true },
        { column: "place", hidden: true },
        { column: "note", hidden: true },
      ],
    }).arrange_columns();
    expect(panel_columns()[3]).toBe("[Name on]");
  });

  it("moves a column by dragging its handle, and follows changes of the layout while open", async () => {
    const layout = state.ok_w<ListLayout<Column>>([]);
    const container = machine_list({ layout });
    container.arrange_columns();
    const [name, , , note] = panel_rows();
    const grip = name.querySelector<HTMLElement>(
      ":scope > div > list-dragfield",
    )!;
    const start = grip.getBoundingClientRect();
    const end = note.anchor!.getBoundingClientRect();
    const x = start.left + 2;
    pointer(grip, "pointerdown", x, start.top + 2);
    pointer(grip, "pointermove", x, end.top + end.height * 0.9);
    pointer(grip, "pointerup", x, end.top + end.height * 0.9);
    await settle();
    expect(titles(container)).toEqual(["Load", "Place", "Note", "Name"]);
    expect(layout.ok().map((entry) => entry.column)).toEqual([
      "load",
      "place",
      "note",
      "name",
    ]);
    void layout.write([{ column: "note" }]);
    expect(panel_columns()).toEqual([
      "Note on",
      "Name on",
      "Load on",
      "Place on",
    ]);
  });

  it("keeps the columns that can not be moved first", async () => {
    const container = machine_list({}, { name: { reorderable: false } });
    container.arrange_columns();
    const [name, , , note] = panel_rows();
    //A drag of note in front of name puts it right after it
    const grip = note.querySelector<HTMLElement>(
      ":scope > div > list-dragfield",
    )!;
    const start = grip.getBoundingClientRect();
    const top = name.anchor!.getBoundingClientRect().top + 1;
    pointer(grip, "pointerdown", start.left + 2, start.top + 2);
    pointer(grip, "pointermove", start.left + 2, top);
    pointer(grip, "pointerup", start.left + 2, top);
    await settle();
    expect(titles(container)).toEqual(["Name", "Note", "Load", "Place"]);
    expect(panel_columns().slice(0, 2)).toEqual(["Name on", "Note on"]);
  });

  it("has no grip for the columns that can not be moved, and moves the others with alt and the arrow keys, the focus staying on the column", async () => {
    const container = machine_list({}, { name: { reorderable: false } });
    container.arrange_columns();
    const grip = (title: string) =>
      panel_rows()
        .find(
          (row) => row.querySelector("list-textfield")!.textContent === title,
        )!
        .querySelector<HTMLElement>(":scope > div > list-dragfield")!;
    expect(getComputedStyle(grip("Name"), "::before").content).toBe("none");
    const load = grip("Load");
    load.focus();
    const alt = (key: string) =>
      document.activeElement!.dispatchEvent(
        new KeyboardEvent("keydown", { key, altKey: true, bubbles: true }),
      );
    //In front of name, which stays first, so load goes back after it
    alt("ArrowUp");
    await settle();
    expect(titles(container)).toEqual(["Name", "Load", "Place", "Note"]);
    expect(document.activeElement).toBe(grip("Load"));
    alt("ArrowDown");
    await settle();
    expect(titles(container)).toEqual(["Name", "Place", "Load", "Note"]);
    expect(panel_columns()).toEqual([
      "Name on",
      "Place on",
      "Load on",
      "Note on",
    ]);
    expect(document.activeElement).toBe(grip("Load"));
  });

  it("arranges the columns by their options at reset, and closes with escape giving the focus back", async () => {
    const layout = state.ok_w<ListLayout<Column>>([
      { column: "note", hidden: true, width: 10 },
      { column: "place" },
    ]);
    const container = machine_list({ layout }, { load: { hidden: true } });
    const before = document.body.appendChild(document.createElement("button"));
    before.focus();
    container.arrange_columns();
    panel_button("Reset").click();
    expect(layout.ok()).toEqual([]);
    expect(titles(container)).toEqual(["Name", "Place", "Note"]);
    panel()!.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    await settle();
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(before);
  });

  it("does not open while the layout is a read only state or nothing can be changed", () => {
    machine_list({
      layout: state.ok<ListLayout<Column>>([]).read_only,
    }).arrange_columns();
    expect(panel()).toBeNull();
    const single = list.container(
      { transform: (n: number) => ok({ values: { a: String(n) } }) },
      { columns: { a: list.column_string("A") }, rows: [1] },
    );
    document.body.append(single);
    single.arrange_columns();
    expect(panel()).toBeNull();
  });
});

describe("List layout arrangement", () => {
  const options = new Map<string, ListColumnOptions<any, any>>(
    Object.entries(columns({ place: { hidden: true } })),
  );
  const defaults = ["name", "load", "place", "note"];

  it("writes hidden only where it is not the hidden option of the column", () => {
    const arrangement = list_arrange(options, defaults, [
      { column: "place", hidden: false },
      { column: "note", hidden: true },
    ]);
    expect(list_layout_of(options, arrangement, [])).toEqual([
      { column: "place", hidden: false },
      { column: "note", hidden: true },
      { column: "name" },
      { column: "load" },
    ]);
  });

  it("leaves out widths and hidden of the wrong type, like from a damaged store", () => {
    const arrangement = list_arrange(options, defaults, [
      { column: "name", width: "12", hidden: "yes" },
      { column: "place", hidden: 0 },
    ] as unknown as ListLayout);
    expect(arrangement.widths.size).toBe(0);
    expect([...arrangement.hidden]).toEqual(["place"]);
  });
});
