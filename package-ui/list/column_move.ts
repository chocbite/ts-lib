/**Pixels the pointer moves sideways before a press on a title becomes a move, less is a click */
const MOVE_THRESHOLD = 5;
/**Width of the line showing where the column goes, in pixels */
const LINE_WIDTH = 4;
/**Distance from the left or right edge of the list in pixels where moving a column scrolls it */
const SCROLL_EDGE = 32;
/**Distance in pixels above or below the list the pointer can be and still drop, further away nothing is dropped */
const DROP_MARGIN = 48;

/**The titles of the shown columns of a list, for moving one */
export interface ListColumnTitles {
  /**The titles in the order shown */
  readonly titles: readonly HTMLElement[];
  /**How many of the first titles are of columns that can not be moved, nothing is dropped before them */
  readonly fixed: number;
}

/**Moving the columns of a list by dragging their titles sideways, the list writes the move to its layout */
export class ListColumnMove {
  readonly #container: HTMLElement;
  /**Shows where the column goes, made at the first move */
  #line?: HTMLSpanElement;
  /**Ends the press going on, without moving the column */
  #cancel?: () => void;

  constructor(container: HTMLElement) {
    this.#container = container;
  }

  /**Moves the column of a title once a press on it moves sideways, a press that does not is a click, a touch is left to scroll the list
   * Escape cancels, as does letting go away from the list
   * @param from the place of the title among the titles
   * @param label what the label following the pointer shows
   * @param move called with the place among the titles the column goes before, the amount of titles for after the last
   * @param moved called when the press became a move, so the click after it is no click on the title */
  press(
    e: PointerEvent,
    from: number,
    columns: ListColumnTitles,
    label: string,
    move: (to: number) => void,
    moved: () => void,
  ) {
    if (e.button !== 0 || e.pointerType === "touch") return;
    this.#cancel?.();
    const title = columns.titles[from];
    //No text selection while moving
    e.preventDefault();
    title.setPointerCapture(e.pointerId);
    const start_x = e.clientX;
    let x = start_x;
    let y = e.clientY;
    let moving = false;
    let frame = 0;
    //The document and window of the list, the move happens in it
    const doc = this.#container.ownerDocument;
    const view = doc.defaultView ?? window;
    const tag = doc.createElement("span");
    tag.className = "list-drag-label";
    tag.textContent = label;

    const update = () => {
      frame = view.requestAnimationFrame(update);
      this.#scroll(x);
      const to = this.#place(x, y, columns);
      this.#show(to, from, columns);
      tag.style.left = x + 12 + "px";
      tag.style.top = y + 12 + "px";
      tag.classList.toggle("none", to === undefined);
    };
    const end = (drop: boolean) => {
      this.#cancel = undefined;
      title.onpointermove = null;
      title.onpointerup = null;
      title.onpointercancel = null;
      title.onlostpointercapture = null;
      doc.removeEventListener("keydown", escape, true);
      if (!moving) return;
      view.cancelAnimationFrame(frame);
      this.#show(undefined, from, columns);
      tag.remove();
      title.parentElement?.classList.remove("moving");
      moved();
      if (!drop) return;
      const to = this.#place(x, y, columns);
      if (to !== undefined && to !== from && to !== from + 1) move(to);
    };
    const escape = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape") return;
      ev.preventDefault();
      ev.stopPropagation();
      end(false);
    };
    title.onpointermove = (ev) => {
      x = ev.clientX;
      y = ev.clientY;
      if (moving || Math.abs(x - start_x) < MOVE_THRESHOLD) return;
      moving = true;
      title.parentElement?.classList.add("moving");
      //In the body, a list is a stacking context, so a label in it would be covered by the lists after it
      doc.body.appendChild(tag);
      doc.addEventListener("keydown", escape, true);
      update();
    };
    title.onpointerup = (ev) => {
      x = ev.clientX;
      y = ev.clientY;
      end(true);
    };
    this.#cancel = () => end(false);
    title.onpointercancel = () => end(false);
    title.onlostpointercapture = () => end(false);
  }

  /**Ends a press on a title going on without moving the column, for a list leaving its window, where the pointer is never let go */
  cancel() {
    this.#cancel?.();
  }

  /**The place among the titles the column goes before, by the middles of the titles, undefined away from the list */
  #place(x: number, y: number, columns: ListColumnTitles): number | undefined {
    const box = this.#container.getBoundingClientRect();
    if (y < box.top - DROP_MARGIN || y > box.bottom + DROP_MARGIN)
      return undefined;
    const titles = columns.titles;
    for (let i = columns.fixed; i < titles.length; i++) {
      const rect = titles[i].getBoundingClientRect();
      if (x < rect.left + rect.width / 2) return i;
    }
    return titles.length;
  }

  /**Shows a line where the column goes, through the titles and the rows in view, none where it is already or for undefined */
  #show(to: number | undefined, from: number, columns: ListColumnTitles) {
    if (to === undefined || to === from || to === from + 1) {
      if (this.#line) this.#line.hidden = true;
      return;
    }
    const list = this.#container;
    const line = (this.#line ??= list.appendChild(
      list.ownerDocument.createElement("span"),
    ));
    line.className = "list-column-drop";
    const titles = columns.titles;
    const box = list.getBoundingClientRect();
    //After the last title the line is inside it, so it never makes the list wider and flashes a scrollbar
    const gap =
      to < titles.length
        ? titles[to].getBoundingClientRect().left - LINE_WIDTH / 2
        : titles[titles.length - 1].getBoundingClientRect().right - LINE_WIDTH;
    line.hidden = false;
    line.style.left = Math.max(gap - box.left + list.scrollLeft, 0) + "px";
    line.style.width = LINE_WIDTH + "px";
    line.style.top = list.scrollTop + "px";
    line.style.height = list.clientHeight + "px";
  }

  /**Scrolls the list sideways when the pointer is near its left or right edge */
  #scroll(x: number) {
    const list = this.#container;
    const rect = list.getBoundingClientRect();
    if (x < rect.left + SCROLL_EDGE)
      list.scrollLeft -= Math.ceil((rect.left + SCROLL_EDGE - x) / 4);
    else if (x > rect.right - SCROLL_EDGE)
      list.scrollLeft += Math.ceil((x - rect.right + SCROLL_EDGE) / 4);
  }
}
