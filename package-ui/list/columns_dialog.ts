import { AccessTypes, define_element } from "#base";
import { ContentBase } from "#composition";
import form from "#form";
import { ok } from "@chocbite/ts-lib/result";
import { state, type StateResult } from "@chocbite/ts-lib/state";
import { list_dialog } from "./advanced";
import "./columns_dialog.scss";
import type { container } from "./container";
import { column, column_string } from "./types";

/**A column in the panel of the columns of a list */
export interface ListColumnEntry {
  readonly key: string;
  readonly title: string;
  readonly shown: boolean;
  /**Whether the column can be hidden at all, a column that can not has no switch */
  readonly hideable: boolean;
  /**Whether the user can show or hide it now, not the last shown column of a list without a key field, its switch is locked */
  readonly switchable: boolean;
  /**Whether the user can move it, the columns that can not be moved stay first */
  readonly movable: boolean;
}

/**What the user does in the panel of the columns, the list writes it to its layout and shows the panel the columns again */
export interface ListColumnsActions {
  /**Shows or hides the column */
  show(key: string, shown: boolean): void;
  /**Arranges the columns in the order, every column, the hidden ones too */
  move(order: readonly string[]): void;
  /**Arranges the columns by their options again */
  reset(): void;
}

/**Content of the panel of the columns, a list of them and the buttons, see list_columns_dialog */
export class ListColumnsDialog extends ContentBase {
  static element_name() {
    return "columnsdialog";
  }
  static element_name_space() {
    return "list";
  }

  /**The columns the list shows, a move of the user is written to it like to the rows of any list */
  readonly #rows = state.ok_w<ListColumnEntry[]>([]);
  /**The order of the columns the list gave last */
  #order: readonly string[] = [];
  /**While the columns the list gives are shown, the moves to their order are no moves of the user */
  #showing = false;
  readonly #list: HTMLElement;

  /**@param make the factory of the list, given so this file does not import it back */
  constructor(actions: ListColumnsActions, make: typeof container) {
    super();
    this.#list = make(
      {
        transform: (entry: ListColumnEntry) =>
          ok({
            movable: entry.movable,
            values: { shown: entry, title: entry.title },
          }),
        headless: true,
        reorder: {},
      },
      {
        columns: {
          shown: {
            ...column({
              title: "Shown",
              fixed_width: "min",
              field_gen: () => form.switch(),
              field_apply: (field, entry: ListColumnEntry) => {
                field.set({
                  value: entry.shown,
                  change: (shown) => actions.show(entry.key, shown),
                  access: entry.switchable
                    ? AccessTypes.Write
                    : AccessTypes.Read,
                });
                //Hidden, not removed, so the row keeps its height and it can not take the focus
                field.classList.toggle("fixed", !entry.hideable);
              },
            }),
            reorderable: false,
            hideable: false,
          },
          title: {
            ...column_string("Column", { align: "left" }),
            reorderable: false,
            hideable: false,
            sortable: false,
          },
        },
        rows: this.#rows,
      },
    );
    //A move of the user, written once the list of the panel has it, as the list refreshing the panel would otherwise reach it before the move
    this.attach_state(this.#rows, (entries: StateResult<ListColumnEntry[]>) => {
      if (!entries.ok || this.#showing) return;
      const order = entries.value.map((entry) => entry.key);
      if (order.some((key, i) => key !== this.#order[i]))
        queueMicrotask(() => {
          if (this.isConnected) actions.move(order);
        });
    });
    const buttons = document.createElement("div");
    buttons.className = "buttons";
    buttons.append(
      form.button({ text: "Reset", on_click: () => actions.reset() }),
      document.createElement("span"),
      form.button({ text: "Close", on_click: () => this.content_close() }),
    );
    this.append(this.#list, buttons);
    this.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      this.content_close();
    });
  }

  /**Shows the columns as the list has them now
   * The rows are moved to the new order first and then given the columns, so each row keeps its column, and the focus in it stays,
   * the rows of a list are given their data by place, so after a move the focus would otherwise be on the column now in its place */
  show(entries: readonly ListColumnEntry[]) {
    const doc = this.ownerDocument;
    const active = doc.activeElement as HTMLElement | null;
    const order = entries.map((entry) => entry.key);
    this.#order = order;
    const current = this.#rows.ok().map((entry) => entry.key);
    this.#showing = true;
    try {
      for (let i = 0; i < order.length; i++) {
        const at = current.indexOf(order[i], i + 1);
        if (at < 0) continue;
        void this.#rows.write(state.a.write.move(at, i, 1));
        current.splice(i, 0, ...current.splice(at, 1));
      }
      this.#rows.set_ok([...entries]);
    } finally {
      this.#showing = false;
    }
    //A moved row is out of the document for a moment, which loses the focus
    if (
      active &&
      this.contains(active) &&
      active.isConnected &&
      doc.activeElement !== active
    )
      active.focus({ preventScroll: true });
  }
}
define_element(ListColumnsDialog);

/**Opens a modal panel listing the columns of the list, in the document of the owner, every change applies right away
 * A switch per column shows or hides it, dragging the handles or alt with the arrow keys moves them, Reset arranges them by their options
 * The list shows the panel its columns again with show whenever they change
 * @param make the factory of the list, given so this file does not import it back */
export function list_columns_dialog(
  owner: Element,
  entries: readonly ListColumnEntry[],
  actions: ListColumnsActions,
  make: typeof container,
): ListColumnsDialog {
  const content = ListColumnsDialog.create<
    ListColumnsDialog,
    [ListColumnsActions, typeof container]
  >({ title: "Columns", closable: true }, actions, make);
  content.show(entries);
  list_dialog(owner, content);
  content.focus();
  return content;
}
