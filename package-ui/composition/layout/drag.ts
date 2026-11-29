import { DOCUMENT_HANDLER, window_frame, window_timeout } from "#document";
import { page_on_screen } from "../window";
import { rem_to_px } from "#theme";
import { LayoutSide } from "./tree";
import { EDGE_PART, ROOT_EDGE, writable } from "./common";
import {
  can_leave,
  can_split,
  type DropTarget,
  move_content,
  popout,
} from "./actions";
import { is_split } from "./split";
import type { LayoutTabs } from "./tabs";
import { type LayoutTab, TABS } from "./tab";
import type { Layout } from "./layout";

//      _____  _____            _____
//     |  __ \|  __ \     /\   / ____|
//     | |  | | |__) |   /  \ | |  __
//     | |  | |  _  /   / /\ \| | |_ |
//     | |__| | | \ \  / ____ \ |__| |
//     |_____/|_|  \_\/_/    \_\_____|
/**The layout showing the drop indicator*/
let indicated: Layout | undefined;
export function show_indicator(target: DropTarget | undefined): void {
  if (indicated && indicated !== target?.layout) indicated.indicate(undefined);
  indicated = target?.layout;
  indicated?.indicate(target?.rect);
}

/**Part of the rect at the side*/
function side_rect(rect: DOMRect, side: LayoutSide, part: number): DOMRect {
  const { x, y, width: w, height: h } = rect;
  switch (side) {
    case LayoutSide.LEFT:
      return new DOMRect(x, y, w * part, h);
    case LayoutSide.RIGHT:
      return new DOMRect(x + w * (1 - part), y, w * part, h);
    case LayoutSide.TOP:
      return new DOMRect(x, y, w, h * part);
    case LayoutSide.BOTTOM:
      return new DOMRect(x, y + h * (1 - part), w, h * part);
    default:
      return rect;
  }
}

/**Nearest side of the rect when the point is within the part of it from the edge*/
function near_side(
  rect: DOMRect,
  x: number,
  y: number,
  part: number,
): LayoutSide | undefined {
  const distances: [LayoutSide, number][] = [
    [LayoutSide.LEFT, (x - rect.left) / rect.width],
    [LayoutSide.RIGHT, (rect.right - x) / rect.width],
    [LayoutSide.TOP, (y - rect.top) / rect.height],
    [LayoutSide.BOTTOM, (rect.bottom - y) / rect.height],
  ];
  const [side, distance] = distances.reduce((a, b) => (b[1] < a[1] ? b : a));
  return distance < part ? side : undefined;
}

/**Finds where the tab would go when dropped at the point of the document, nothing where dropping changes nothing or is not allowed*/
export function find_target(
  tab: LayoutTab,
  x: number,
  y: number,
  doc: Document = tab.ownerDocument,
): DropTarget | undefined {
  const element = doc.elementFromPoint(x, y);
  const layout = element?.closest<Layout>("composition-layout");
  if (!element || !layout) return;
  const source = tab.group_element();
  const alone = (group: LayoutTabs) =>
    source === group && group.contents().length === 1;
  const source_layout = source?.layout();
  if (!source || !source_layout || !can_leave(source_layout, source)) return;
  //Tabs stay among the layouts of their owner
  if (source_layout.owner !== layout.owner) return;

  //Along the edges of a layout with splits, the whole layout is split
  const root = layout.root_node();
  if (root && is_split(root) && layout.root_writable()) {
    const rect = layout.getBoundingClientRect();
    const edge = rem_to_px(ROOT_EDGE);
    const side = near_side(
      rect,
      x,
      y,
      Math.min(edge / rect.width, edge / rect.height),
    );
    if (side)
      return { layout, root: true, side, rect: side_rect(rect, side, 0.25) };
  }

  const group = element.closest<LayoutTabs>("composition-layouttabs");
  if (!group || group.layout() !== layout) return;

  //Over the tab bar, the tab goes between the tabs
  const bar = group.bar.getBoundingClientRect();
  const vertical = group.vertical;
  if (x >= bar.left && x <= bar.right && y >= bar.top && y <= bar.bottom) {
    if (alone(group) || !writable(group.content_state())) return;
    const contents = group.contents();
    let index = contents.findIndex((content) => {
      const r = TABS.get(content)?.getBoundingClientRect();
      return (
        r && (vertical ? y < r.top + r.height / 2 : x < r.left + r.width / 2)
      );
    });
    if (index === -1) index = contents.length;
    if (source === group) {
      const at = contents.indexOf(tab.content);
      if (index === at || index === at + 1) return;
    }
    const before = contents[index] && TABS.get(contents[index]);
    const last = contents.at(-1);
    const after = last && TABS.get(last);
    const r = (before ?? after)?.getBoundingClientRect();
    if (vertical) {
      const line = r ? (before ? r.top : r.bottom) : bar.top;
      return {
        layout,
        group,
        index,
        rect: new DOMRect(bar.left, line - 1.5, bar.width, 3),
      };
    }
    const line = r ? (before ? r.left : r.right) : bar.left;
    return {
      layout,
      group,
      index,
      rect: new DOMRect(line - 1.5, bar.top, 3, bar.height),
    };
  }

  //Over the content, near an edge splits the group, in the middle joins it
  const body = group.body.getBoundingClientRect();
  const side = near_side(body, x, y, EDGE_PART) ?? LayoutSide.CENTER;
  if (side === LayoutSide.CENTER) {
    if (source === group || !writable(group.content_state())) return;
  } else if (alone(group) || !can_split(layout, group)) return;
  return { layout, node: group, side, rect: side_rect(body, side, 0.5) };
}

//      _____  _____   ____  _____
//     |  __ \|  __ \ / __ \|  __ \
//     | |  | | |__) | |  | | |__) |
//     | |  | |  _  /| |  | |  ___/
//     | |__| | | \ \| |__| | |
//     |_____/|_|  \_\\____/|_|
//The mouse drags tabs with the drag and drop of the browser, which reaches the layouts in every window of the page,
//touch drags them with pointer events, within the window of the tab
/**Type of the data of a dragged tab, so other pages and apps take nothing from it*/
const TAB_DATA = "application/x-chocbite-layout-tab";
/**The tab dragged with the drag and drop of the browser, and where it would go*/
let dragged: LayoutTab | undefined;
let drop_target: DropTarget | undefined;
/**Whether the pointer is outside the windows of the page*/
let outside = false;

/**Starts a drag of the tab, from its dragstart*/
export function drag_start(tab: LayoutTab, e: DragEvent): void {
  dragged = tab;
  drop_target = undefined;
  outside = false;
  e.dataTransfer?.setData(TAB_DATA, "");
  if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
  //After the browser took the picture of the tab it shows while dragging
  window_frame(tab, () => {
    if (dragged === tab) tab.classList.add("dragging");
  });
}

/**Ends the drag, from the dragend of the tab, and from the drop, the browser leaves out the dragend of a tab the drop moved
 * A drag that ends with the pointer outside the windows of the page, in a drop taken there, makes the tab a browser window of its own,
 * Escape ends a drag as a drop taken by nothing*/
export function drag_end(e?: DragEvent): void {
  const tab = dragged;
  const away =
    outside && !!e?.dataTransfer && e.dataTransfer.dropEffect !== "none";
  dragged?.classList.remove("dragging");
  dragged = undefined;
  drop_target = undefined;
  outside = false;
  show_indicator(undefined);
  if (tab && e && away) drop_as_window(tab, e);
}

/**Makes the tab a browser window of its own, at the point of the screen it was dropped, where the browser tells it*/
function drop_as_window(tab: LayoutTab, e: DragEvent): void {
  const group = tab.group_element();
  const layout = group?.layout();
  if (!group || !layout || !can_leave(layout, group)) return;
  const view = layout.ownerDocument.defaultView;
  const page =
    view && (e.screenX !== 0 || e.screenY !== 0)
      ? page_on_screen(view)
      : undefined;
  popout(layout, group, tab.content, {
    window: true,
    at: page && { x: e.screenX - page.left, y: e.screenY - page.top },
  });
}

//Every page of the app tells whether the pointer of a dragged tab is in one of the windows
const follow = (doc: Document) => {
  doc.addEventListener("dragover", () => {
    if (dragged) outside = false;
  });
  //A dragleave to no element is the pointer leaving the window, the browser also gives one right before the drag ends,
  //so it is looked at after the event, when such a drag has ended, with the timers of the window that was left
  doc.addEventListener("dragleave", (e) => {
    if (!dragged || e.relatedTarget !== null) return;
    window_timeout(doc.documentElement, () => {
      if (dragged) outside = true;
    });
  });
};
DOCUMENT_HANDLER.for_documents(follow);
DOCUMENT_HANDLER.events.on("added", (e) => follow(e.data));

/**Takes tabs dragged with the mouse, from any layout of the page in any of its windows*/
export function accept_drops(layout: Layout): void {
  //A layout inside another one takes the drags over it
  const over = (e: DragEvent) =>
    (e.target as Element).closest?.("composition-layout") === layout;
  layout.addEventListener("dragover", (e) => {
    if (!dragged || !over(e)) return;
    drop_target = find_target(
      dragged,
      e.clientX,
      e.clientY,
      layout.ownerDocument,
    );
    show_indicator(drop_target);
    if (!drop_target) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
  });
  layout.addEventListener("dragleave", (e) => {
    if (drop_target?.layout !== layout) return;
    if (layout.contains(e.relatedTarget as Node | null)) return;
    drop_target = undefined;
    show_indicator(undefined);
  });
  layout.addEventListener("drop", (e) => {
    if (!dragged || !over(e)) return;
    e.preventDefault();
    const tab = dragged;
    const target = drop_target;
    drag_end();
    if (target) move_content(tab.content, target);
  });
}
