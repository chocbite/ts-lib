import { DOCUMENT_HANDLER } from "#document";
import { theme_init } from "#theme";
import { ok } from "@chocbite/ts-lib/result";
import { state, type State } from "@chocbite/ts-lib/state";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import list, { type ListSort } from "..";
import type { ListRow } from "../row";

//Row sizes come from theme variables
theme_init();

type AnyRow = ListRow<any, any, any, any>;

/**The document and window of an iframe, a second window like a window the app opens, with the styles of the main document */
let doc: Document;
let view: Window;

beforeEach(() => {
  const frame = document.body.appendChild(document.createElement("iframe"));
  frame.style.width = "900px";
  frame.style.height = "700px";
  doc = frame.contentDocument!;
  view = frame.contentWindow!;
  DOCUMENT_HANDLER.register_document(doc, true);
});

afterEach(() => {
  //The dialog is a panel of the panel container, outside the body
  for (const panel of document.querySelectorAll("composition-panel"))
    (panel as HTMLElement & { close(): void }).close();
  if (DOCUMENT_HANDLER.documents.includes(doc))
    DOCUMENT_HANDLER.deregister_document(doc);
  document.body.replaceChildren();
});

const rows_of = (container: HTMLElement) =>
  [...container.querySelectorAll("list-row")] as AnyRow[];
const data_of = (container: HTMLElement) =>
  rows_of(container).map((row) => row.data as number);
const key_field = (row: AnyRow) =>
  row.querySelector<HTMLElement>(":scope > div > list-keyfield")!;
/**Waits for the frames of the main window and of the second window */
const frames = async () => {
  for (let i = 0; i < 2; i++) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
    await new Promise((resolve) => view.requestAnimationFrame(resolve));
  }
};
const settle = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};
const key = (
  element: HTMLElement,
  key: string,
  modifiers: { shiftKey?: boolean } = {},
) =>
  element.dispatchEvent(
    new KeyboardEvent("keydown", {
      key,
      code: key,
      bubbles: true,
      cancelable: true,
      ...modifiers,
    }),
  );

/**A list of numbers in the second window */
function numbers(rows: number[], inputs: { sort?: State<ListSort> } = {}) {
  const container = list.container(
    { transform: (n: number) => ok({ values: { n } }) },
    {
      columns: {
        n: list.column({
          title: "N",
          type: "number",
          field_gen: () => list.text_field(),
          field_apply: (field, n: number) => (field.text = String(n)),
        }),
      },
      rows,
      ...inputs,
    },
  );
  doc.body.append(container);
  return container;
}

describe("List whose window goes away", () => {
  /**Moves the list out of the second window into the main document and removes the window, with its frames and timers,
   * like a browser window of the page that closes or is refreshed */
  const gone = (container: HTMLElement) => {
    document.body.append(container);
    DOCUMENT_HANDLER.deregister_document(doc);
    document.querySelector("iframe")!.remove();
  };
  /**Waits for the frames of the main window */
  const main_frames = async () => {
    for (let i = 0; i < 2; i++)
      await new Promise((resolve) => requestAnimationFrame(resolve));
  };
  const live = () => {
    const sizes = [1, 2, 3].map((n) => state.ok_w(n));
    const container = list.container(
      { transform: (i: number) => ok({ values: { size: sizes[i] } }) },
      {
        columns: {
          size: list.column({
            title: "Size",
            type: "number",
            field_gen: () => list.text_field(),
            field_apply: () => {},
          }),
        },
        rows: [0, 1, 2],
        sort: [{ column: "size", direction: "asc" }],
      },
    );
    doc.body.append(container);
    return { sizes, container };
  };

  it("places changed values that waited for a frame of the window, and keeps following them", async () => {
    const { sizes, container } = live();
    await frames();
    sizes[0].set_ok(5);
    gone(container);
    await main_frames();
    expect(data_of(container)).toEqual([1, 2, 0]);
    sizes[1].set_ok(9);
    await main_frames();
    expect(data_of(container)).toEqual([2, 0, 1]);
  });
});

describe("List in a second window", () => {
  it("lets the rows go when the pointer is let go in the window of the list", async () => {
    const sizes = [1, 2, 3].map((n) => state.ok_w(n));
    const container = list.container(
      {
        transform: (i: number) => ok({ values: { size: sizes[i] } }),
      },
      {
        columns: {
          size: list.column({
            title: "Size",
            type: "number",
            field_gen: () => list.text_field(),
            field_apply: () => {},
          }),
        },
        rows: [0, 1, 2],
        sort: [{ column: "size", direction: "asc" }],
      },
    );
    doc.body.append(container);
    rows_of(container)[1].dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true }),
    );
    sizes[0].set_ok(5);
    await frames();
    expect(data_of(container)).toEqual([0, 1, 2]);
    view.dispatchEvent(new PointerEvent("pointerup"));
    await frames();
    expect(data_of(container)).toEqual([1, 2, 0]);
  });

  it("moves the rows in the document of the list, not through the main document", () => {
    const sort = state.ok_w<ListSort>([]);
    const container = numbers([1, 2, 3], { sort });
    const fragments = vi.spyOn(document, "createDocumentFragment");
    void sort.write([{ column: "n", direction: "desc" }]);
    expect(data_of(container)).toEqual([3, 2, 1]);
    expect(fragments).not.toHaveBeenCalled();
    fragments.mockRestore();
  });

  it("keeps the focus on an input in a row that is clicked", () => {
    const container = list.container(
      {
        transform: (i: number) => ok({ values: { note: i } }),
        sub_rows: true,
        selection: { mode: "single", key: (i: number) => i },
      },
      {
        columns: {
          note: list.column({
            title: "Note",
            field_gen: () => list.node_field(doc.createElement("input")),
            field_apply: () => {},
          }),
        },
        rows: [0, 1],
      },
    );
    doc.body.append(container);
    const input = rows_of(container)[0].querySelector("input")!;
    input.focus();
    input.click();
    expect(doc.activeElement).toBe(input);
  });

  it("extends the selection with shift and the arrow keys", () => {
    const selected = state.ok_w<number[]>([]);
    const container = list.container(
      {
        transform: () => ok({ values: {} }),
        sub_rows: true,
        selection: { mode: "multi", key: (i: number) => i },
      },
      { columns: {}, rows: [1, 2, 3], selected },
    );
    doc.body.append(container);
    const rows = rows_of(container);
    key_field(rows[0]).focus();
    key(key_field(rows[0]), " ");
    expect(selected.ok()).toEqual([1]);
    key(key_field(rows[0]), "ArrowDown", { shiftKey: true });
    expect(doc.activeElement).toBe(key_field(rows[1]));
    expect(selected.ok()).toEqual([1, 2]);
  });

  it("keeps the focus in the row when it shows a warning", () => {
    const container = list.container(
      {
        transform: (i: number) => ok({ selectable: i !== 2, values: {} }),
        sub_rows: true,
        selection: { mode: "multi", key: (i: number) => i },
      },
      { columns: {}, rows: [1, 2] },
    );
    doc.body.append(container);
    const field = key_field(rows_of(container)[1]);
    //Showing the message can move the focus, the list gives it back to the row
    const warn = container.querySelector<HTMLInputElement>("input.list-warn")!;
    const other = doc.body.appendChild(doc.createElement("button"));
    const report = warn.reportValidity.bind(warn);
    warn.reportValidity = () => {
      other.focus();
      return report();
    };
    field.focus();
    key(field, " ");
    expect(
      container.querySelector<HTMLInputElement>("input.list-warn")!
        .validationMessage,
    ).not.toBe("");
    expect(doc.activeElement).toBe(field);
  });
});

describe("List drag in a second window", () => {
  const tree = () => {
    const rows = state.ok_w([1, 2, 3]);
    const container = list.container(
      {
        transform: (i: number) => ok({ values: { name: "n" + i } }),
        sub_rows: true,
        reorder: {},
      },
      { columns: { name: list.column_string("Name") }, rows },
    );
    container.style.height = "20rem";
    doc.body.append(container);
    return { container, rows };
  };
  const pointer = (target: HTMLElement, type: string, x: number, y: number) =>
    target.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        button: 0,
        pointerId: 1,
        clientX: x,
        clientY: y,
      }),
    );
  const handle = (row: AnyRow) =>
    row.querySelector<HTMLElement>(":scope > div > list-dragfield")!;
  /**Point at the bottom part of the row, a drop there puts the rows after it */
  const below = (row: AnyRow) => {
    const rect = row.anchor!.getBoundingClientRect();
    return { x: rect.right + 20, y: rect.top + rect.height * 0.9 };
  };

  it("shows the label in the window of the list and drops where the pointer is in it", async () => {
    const { container, rows } = tree();
    const [first, , last] = rows_of(container);
    const grip = handle(first);
    const start = grip.getBoundingClientRect();
    pointer(grip, "pointerdown", start.left + 2, start.top + 2);
    const to = below(last);
    pointer(grip, "pointermove", to.x, to.y);
    await frames();
    expect(doc.body.querySelector(".list-drag-label")).not.toBeNull();
    expect(document.body.querySelector(".list-drag-label")).toBeNull();
    pointer(grip, "pointerup", to.x, to.y);
    await settle();
    expect(rows.ok()).toEqual([2, 3, 1]);
  });

  it("cancels with escape in the window of the list", async () => {
    const { container, rows } = tree();
    const [first, , last] = rows_of(container);
    const grip = handle(first);
    const start = grip.getBoundingClientRect();
    pointer(grip, "pointerdown", start.left + 2, start.top + 2);
    const to = below(last);
    pointer(grip, "pointermove", to.x, to.y);
    await frames();
    expect(doc.body.querySelector(".list-drag-label")).not.toBeNull();
    doc.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", cancelable: true }),
    );
    expect(doc.body.querySelector(".list-drag-label")).toBeNull();
    pointer(grip, "pointerup", to.x, to.y);
    await settle();
    expect(rows.ok()).toEqual([1, 2, 3]);
  });
});

describe("List advanced search with elements of another window", () => {
  const dialog = () =>
    document.querySelector<HTMLElement>("list-advancedsearch");
  const searchable = () => {
    const container = list.container(
      { transform: (i: number) => ok({ values: { n: i } }), search_menu: true },
      {
        columns: {
          n: list.column({
            title: "N",
            type: "number",
            field_gen: () => list.text_field(),
            field_apply: (field, n: number) => (field.text = String(n)),
          }),
        },
        rows: [1, 2],
      },
    );
    document.body.append(container);
    return container;
  };

  it("applies with enter in an input made by another window", () => {
    const container = searchable();
    container.advanced_search();
    const input = dialog()!.appendChild(doc.createElement("input"));
    key(input, "Enter");
    expect(dialog()).toBeNull();
  });

  it("gives the focus back to an element made by another window", async () => {
    const container = searchable();
    const input = document.body.appendChild(doc.createElement("input"));
    input.focus();
    container.advanced_search();
    key(dialog()!, "Escape");
    await settle();
    expect(document.activeElement).toBe(input);
  });
});
