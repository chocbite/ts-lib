import { ok } from "@chocbite/ts-lib/result";
import state from "@chocbite/ts-lib/state";
import { afterEach, describe, expect, it, vi } from "vitest";
import { panel, panel_container } from "../container";
import { TITLEBAR_HEIGHT, type Panel } from "../panel";
import { content, type ContentBase } from "../content";
import {
  layout,
  layout_split,
  layout_tabs,
  LayoutSide,
  type Layout,
  type LayoutNode,
  type LayoutSplit,
  type LayoutTabs,
  type LayoutTabsOptions,
  type LayoutTabsSide,
} from "../layout/index";
import { group_of, move_content, popout } from "../layout/actions";
import { TABS } from "../layout/tab";
import { write_if } from "../layout/common";
import { DOCUMENT_HANDLER } from "#document";
import { px_to_rem, rem_to_px } from "#theme";
import {
  workspace,
  workspace_panel,
  workspace_window,
  type Workspace,
} from "../workspace";
import { guarded, later } from "./guarded";

const shown: (Layout | Workspace)[] = [];
/**Puts the element in a sized box in the page, so its elements are connected and follow their states*/
const show = <T extends Layout | Workspace>(element: T): T => {
  const box = document.body.appendChild(document.createElement("div"));
  box.style.cssText = "width:600px;height:400px";
  box.appendChild(element);
  shown.push(element);
  return element;
};
afterEach(() => {
  for (const element of shown.splice(0)) element.parentElement?.remove();
});

const closable = (title: string) => content({ title, closable: true });
const tabs = (...contents: ContentBase[]) => layout_tabs({ content: contents });
const split = (direction: "row" | "column", ...children: LayoutNode[]) =>
  layout_split({ direction, children });
const tab_of = (c: ContentBase) =>
  [...document.querySelectorAll("composition-layouttab")].find(
    (t) => (t as HTMLElement).title === c.content_title,
  ) as HTMLElement;
/**Whether the tab of the content shows a close button*/
const has_close = (c: ContentBase) => {
  const close = tab_of(c).querySelector<HTMLElement>(".close")!;
  return !close.hidden && getComputedStyle(close).display !== "none";
};
const tabs_of = (group: LayoutTabs) => group.contents();
/**Titles of the tabs of the group holding the content*/
const titles_with = (element: Layout, c: ContentBase) =>
  group_of(element.root_node()!, c)
    ?.contents()
    .map((t) => t.content_title);

describe("Overflow", () => {
  /**Waits for the collected min sizes, they are worked out in a microtask, and a frame for the layout*/
  const settle = () =>
    new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );

  it("scrolls when the smallest size of its root is bigger than the layout, the groups keep their smallest size", async () => {
    const wide = (title: string) => content({ title, min_width: 30 });
    const element = show(
      layout({ root: split("row", tabs(wide("A")), tabs(wide("B"))) }),
    );
    await settle();
    //Two groups of 30rem and a sizer, in a 600px box, overflowing, and the user can scroll to it, not clipped
    expect(element.scrollWidth).toBeGreaterThan(element.clientWidth);
    expect(["auto", "scroll"]).toContain(getComputedStyle(element).overflowX);
    expect(["auto", "scroll"]).toContain(getComputedStyle(element).overflowY);
    for (const group of element.querySelectorAll("composition-layouttabs"))
      expect(group.getBoundingClientRect().width).toBeGreaterThanOrEqual(
        30 * 16,
      );
  });

  it("does not scroll when the layout is big enough", async () => {
    const element = show(
      layout({
        root: split(
          "row",
          tabs(content({ title: "A" })),
          tabs(content({ title: "B" })),
        ),
      }),
    );
    await settle();
    expect(element.scrollWidth).toBe(element.clientWidth);
    expect(element.scrollHeight).toBe(element.clientHeight);
  });
});

describe("Crossing sizers", () => {
  it("marks the sizers lining up across the hovered sizer only where they meet it", () => {
    const cell = (name: string) =>
      layout_tabs({ content: [content({ title: name })] });
    const row = (name: string) =>
      layout_split({
        direction: "row",
        children: [cell(name + " left"), cell(name + " right")],
      });
    const element = show(
      layout({
        root: layout_split({
          direction: "column",
          children: [row("Top"), row("Bottom")],
        }),
      }),
    );
    const sizers = [...element.querySelectorAll<HTMLElement>(".sizer")];
    const middle = sizers.find((s) => s.parentElement?.matches(".column"))!;
    const upright = sizers.filter((s) => s !== middle);
    expect(upright.length).toBe(2);
    const move = (x: number, y: number) =>
      middle.dispatchEvent(
        new PointerEvent("pointermove", { clientX: x, clientY: y }),
      );
    const crossing = upright[0].getBoundingClientRect();
    const y = middle.getBoundingClientRect().top + 2;
    move(crossing.left + crossing.width / 2, y);
    expect(upright.every((s) => s.classList.contains("joined"))).toBe(true);
    expect(middle.classList.contains("crossing")).toBe(true);
    //Along the same sizer, away from where the others meet it
    move(middle.getBoundingClientRect().left + 5, y);
    expect(upright.some((s) => s.classList.contains("joined"))).toBe(false);
    expect(middle.classList.contains("crossing")).toBe(false);
    middle.dispatchEvent(new PointerEvent("pointerleave"));
    expect(middle.classList.contains("crossing")).toBe(false);
  });
});

describe("Workspace layer", () => {
  /**Layer of the panel showing the content, the z-index of the layer box it is in*/
  const layer_of = (c: ContentBase) =>
    c.closest("composition-panel")?.parentElement?.style.zIndex;
  const make = (layer?: number | ReturnType<typeof state.ok_w<number>>) => {
    const c = closable("In panel");
    const ws = show(
      workspace({
        windows: [
          workspace_window(layout_tabs({ content: [closable("Main")] }), [
            workspace_panel(layout_tabs({ content: [c] }), {
              x: 1,
              y: 1,
              width: 20,
              height: 10,
            }),
          ]),
        ],
        layer,
      }),
    );
    return { c, ws };
  };

  it("puts the panels in layer 0 when not given", () => {
    expect(layer_of(make().c)).toBe("0");
  });

  it("puts the panels in the layer given as an initial value, and in the one set again", () => {
    const { c, ws } = make(3);
    expect(layer_of(c)).toBe("3");
    ws.set({ layer: 5 });
    expect(layer_of(c)).toBe("5");
  });

  it("puts the panels in the layer of a state, and follows it", async () => {
    const layer = state.ok_w(2);
    const { c } = make(layer);
    expect(layer_of(c)).toBe("2");
    await layer.write(4);
    expect(layer_of(c)).toBe("4");
  });
});

describe("Workspace snapping", () => {
  afterEach(() => {
    panel_container().set({ split_x: 0.5, split_y: 0.5 });
    document.dispatchEvent(
      new KeyboardEvent("keydown", { code: "Escape", bubbles: true }),
    );
  });
  const panel_of = (c: ContentBase) => c.closest<Panel>("composition-panel")!;
  const place = { x: 1, y: 1, width: 20, height: 10 };

  it("snaps a panel as its snap says, and writes the snap when the user changes it", () => {
    const c = closable("Snapped");
    const data = workspace_panel(layout_tabs({ content: [c] }), place, "left");
    show(workspace({ windows: [workspace_window(layout_tabs(), [data])] }));
    expect(panel_of(c).classList.contains("snapped")).toBe(true);
    panel_of(c).children[1].dispatchEvent(
      new MouseEvent("contextmenu", { bubbles: true, cancelable: true }),
    );
    [...document.querySelectorAll<HTMLElement>("contextmenu-option")]
      .find((o) => o.querySelector(".text")?.textContent === "Full screen")!
      .click();
    expect(data.snap?.ok()).toBe("full");
  });

  it("gives the split lines of the page to its panel container, written when the user moves them", () => {
    const c = closable("Snapped");
    const data = workspace_panel(layout_tabs({ content: [c] }), place, "left");
    const page = workspace_window(layout_tabs(), [data], undefined, {
      x: 0.3,
      y: 0.5,
    });
    show(workspace({ windows: [page] }));
    const width = panel_container().width;
    const shown = () => px_to_rem(panel_of(c).getBoundingClientRect().width);
    expect(shown()).toBeCloseTo(width * 0.3, 1);
    const handle = panel_of(c).children[0].querySelector<HTMLElement>(".e")!;
    handle.setPointerCapture = () => {};
    handle.releasePointerCapture = () => {};
    const at = (type: string, x: number) =>
      handle.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          button: 0,
          pointerId: 1,
          clientX: rem_to_px(x),
          clientY: 100,
        }),
      );
    at("pointerdown", width * 0.3);
    at("pointermove", width * 0.5);
    at("pointerup", width * 0.5);
    expect(page.split_x?.ok()).toBeCloseTo(0.5);
    expect(shown()).toBeCloseTo(width * 0.5, 1);
  });

  it("gives new panels and windows no snap, with the split lines in the middle", () => {
    const data = workspace_panel(layout_tabs(), place);
    expect(data.snap?.ok()).toBe("none");
    const window = workspace_window(layout_tabs(), [], place);
    expect([window.split_x?.ok(), window.split_y?.ok()]).toEqual([0.5, 0.5]);
  });
});

describe("Closing tabs that can not leave their group", () => {
  /**A read only split of two groups, the first with one tab, the second with two*/
  const locked_split = () => {
    const a = closable("A");
    const b1 = closable("B1");
    const b2 = closable("B2");
    const first = tabs(a);
    const second = tabs(b1, b2);
    show(
      layout({
        root: layout_split({
          direction: "row",
          children: state.ros(ok<LayoutNode[]>([first, second])),
        }),
      }),
    );
    return { a, b1, b2, first, second };
  };

  it("keeps the last tab of a group in a read only split when it is closed", async () => {
    const { a, first } = locked_split();
    expect(await a.content_close()).toBe(false);
    expect(tabs_of(first)).toEqual([a]);
  });

  it("shows no close button on the last tab of a group in a read only split", () => {
    const { a, b1, b2 } = locked_split();
    expect(has_close(a)).toBe(false);
    expect(has_close(b1)).toBe(true);
    expect(has_close(b2)).toBe(true);
  });

  it("closes a tab of a group in a read only split that has more, then keeps the last", async () => {
    const { b1, b2, second } = locked_split();
    expect(await b1.content_close()).toBe(true);
    expect(tabs_of(second)).toEqual([b2]);
    expect(has_close(b2)).toBe(false);
    await b2.content_close();
    expect(tabs_of(second)).toEqual([b2]);
  });

  it("shows no close buttons in a group with read only contents, and keeps them", async () => {
    const a = closable("A");
    const b = closable("B");
    const group = layout_tabs({ content: state.ros(ok([a, b])) });
    show(layout({ root: group }));
    expect(has_close(a)).toBe(false);
    expect(await a.content_close()).toBe(false);
    expect(tabs_of(group)).toEqual([a, b]);
  });

  it("treats a state that does not write synchronously as read only", async () => {
    const a = closable("A");
    const b = closable("B");
    const group = layout_tabs({ content: state.rosw(ok([a, b])) });
    show(layout({ root: group }));
    expect(has_close(a)).toBe(false);
    expect(await a.content_close()).toBe(false);
  });

  it("closes the last tab of a writable split, the group goes", () => {
    const a = closable("A");
    const b = closable("B");
    const root = state.ok_w<LayoutNode>(split("row", tabs(a), tabs(b)));
    show(layout({ root }));
    expect(has_close(a)).toBe(true);
    a.content_close();
    const after = root.ok() as LayoutTabs;
    expect(after.contents()).toEqual([b]);
  });

  it("closes the panel of content the app took out of a layout", async () => {
    const a = closable("A");
    const b = closable("B");
    const contents = state.ok_w<ContentBase[]>([a, b]);
    show(layout({ root: layout_tabs({ content: contents, active: a }) }));
    //The app takes the content out of the layout by writing the state, and shows it in a panel
    contents.write_sync([b]);
    const shown = panel(a);
    let closed = false;
    void shown.on_close().then(() => (closed = true));
    expect(await a.content_close()).toBe(true);
    expect(closed).toBe(true);
    expect(shown.isConnected).toBe(false);
  });

  it("keeps the panel of a layout open while a content in it can not leave its group", async () => {
    const a = closable("A");
    const b1 = closable("B1");
    const b2 = closable("B2");
    const locked = layout_tabs({ content: state.ros(ok([b1, b2])) });
    const element = layout({ root: split("row", tabs(a), locked) });
    const shown = panel(element);
    expect(await element.content_close()).toBe(false);
    expect(tabs_of(locked)).toEqual([b1, b2]);
    expect(shown.isConnected).toBe(true);
    shown.close();
  });

  it("closes the panel of a layout when every content in it closes", async () => {
    const group = tabs(closable("A"), closable("B"));
    const element = layout({ root: group });
    const shown = panel(element);
    expect(await element.content_close()).toBe(true);
    expect(tabs_of(group)).toEqual([]);
    expect(shown.isConnected).toBe(false);
  });

  it("keeps the last tab of a panel of read only panels when it is closed", async () => {
    const fixed = closable("Fixed");
    const group = tabs(fixed);
    show(
      workspace({
        windows: [
          {
            root: state.ok_w<LayoutNode>(tabs(closable("Main"))),
            panels: state.ros(
              ok([
                workspace_panel(group, { x: 1, y: 1, width: 20, height: 10 }),
              ]),
            ),
          },
        ],
      }),
    );
    expect(has_close(fixed)).toBe(false);
    expect(await fixed.content_close()).toBe(false);
    expect(tabs_of(group)).toEqual([fixed]);
  });
});

describe("Contents that ask before closing", () => {
  it("keeps the tab of a content that refuses to close", async () => {
    const a = guarded(false, { title: "A", closable: true });
    const b = closable("B");
    const group = tabs(a, b);
    show(layout({ root: group }));
    expect(await a.content_close()).toBe(false);
    expect(tabs_of(group)).toEqual([a, b]);
  });

  it("takes the tab out once the content agrees", async () => {
    const answer = later<boolean>();
    const a = guarded(answer.promise, { title: "A", closable: true });
    const b = closable("B");
    const group = tabs(a, b);
    show(layout({ root: group }));
    const closing = a.content_close();
    await Promise.resolve();
    expect(tabs_of(group)).toEqual([a, b]);
    answer.resolve(true);
    expect(await closing).toBe(true);
    expect(tabs_of(group)).toEqual([b]);
  });

  it("does not ask a content whose tab can not leave its group", async () => {
    const a = guarded(true, { title: "A", closable: true });
    const locked = layout_tabs({ content: state.ros(ok<ContentBase[]>([a])) });
    show(layout({ root: split("row", tabs(closable("B")), locked) }));
    expect(await a.content_close()).toBe(false);
    expect(a.asked).toBe(0);
  });

  it("closing a layout closes the contents that agree, its panel stays while one refuses", async () => {
    const keep = guarded(false, { title: "Keep", closable: true });
    const go = guarded(true, { title: "Go", closable: true });
    const group = tabs(keep, go);
    const element = layout({ root: group });
    const shown = panel(element);
    expect(await element.content_close()).toBe(false);
    expect(keep.asked).toBe(1);
    expect(go.asked).toBe(1);
    expect(tabs_of(group)).toEqual([keep]);
    expect(shown.isConnected).toBe(true);
    keep.answer = true;
    expect(await element.content_close()).toBe(true);
    expect(shown.isConnected).toBe(false);
  });
});

describe("Inputs of the nodes", () => {
  it("writes a state given for the contents, the app follows and changes it", () => {
    const a = closable("A");
    const b = closable("B");
    const contents = state.ok_w<ContentBase[]>([a]);
    const element = show(layout({ root: layout_tabs({ content: contents }) }));
    contents.write_sync(state.a.write.push(b));
    expect(element.querySelectorAll("composition-layouttab").length).toBe(2);
    a.content_close();
    expect(contents.ok()).toEqual([b]);
  });

  it("keeps the changes itself for initial values", () => {
    const a = closable("A");
    const group = tabs(a, closable("B"));
    show(layout({ root: group }));
    a.content_close();
    expect(tabs_of(group).map((c) => c.content_title)).toEqual(["B"]);
  });

  it("shows the active content, the user writes it", () => {
    const a = closable("A");
    const b = closable("B");
    const active = state.ok_w<ContentBase | undefined>(a);
    const group = layout_tabs({ content: [a, b], active });
    show(layout({ root: group }));
    expect(group.body.firstChild).toBe(a);
    tab_of(a).dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
    );
    expect(active.ok()).toBe(b);
    expect(group.body.firstChild).toBe(b);
    active.write_sync(a);
    expect(group.body.firstChild).toBe(a);
  });

  it("sets the side and compact again with set", () => {
    const group = tabs(closable("A"));
    show(layout({ root: group }));
    group.set({ side: "left", compact: true });
    expect(group.classList.contains("side-left")).toBe(true);
    expect(group.classList.contains("compact")).toBe(true);
  });

  it("tells a viewer of the tree when set gives an input another state, and follows the new state", async () => {
    const group = tabs(closable("A"));
    const other = tabs(closable("B"));
    const root = split("row", group, other);
    show(layout({ root }));
    const told = vi.fn();
    state.v.viewer(state.ok(root), told);
    //The viewer subscribes once it has the first value
    await Promise.resolve();
    const changes: [() => void, string][] = [
      [() => other.set({ side: "left" }), "side"],
      [() => write_if(other.side_state(), "right"), "side written"],
      [() => other.set({ compact: true }), "compact"],
      [() => other.set({ bar_width: 12 }), "bar width"],
      [() => write_if(other.bar_width_state(), 14), "bar width written"],
      [() => other.set({ size: 2 }), "size"],
      [() => root.set({ children: state.ok_w([group, other]) }), "children"],
    ];
    for (const [change, name] of changes) {
      told.mockClear();
      change();
      expect(told, name).toHaveBeenCalled();
    }
  });
});

describe("Opening", () => {
  it("opens in the first group, and shows content already in the layout", () => {
    const a = closable("A");
    const n = closable("N");
    const element = show(
      layout({ root: split("row", tabs(a), tabs(closable("B"))) }),
    );
    expect(element.open(n)).toBe(true);
    expect(titles_with(element, n)).toEqual(["A", "N"]);
    expect(group_of(element.root_node()!, n)?.active()).toBe(n);
    element.open(a);
    expect(group_of(element.root_node()!, a)?.active()).toBe(a);
  });

  it("opens in the group the user worked in last", () => {
    const b = closable("B");
    const element = show(
      layout({ root: split("row", tabs(closable("A")), tabs(b)) }),
    );
    tab_of(b).focus();
    const n = closable("N");
    element.open(n);
    expect(titles_with(element, n)).toEqual(["B", "N"]);
  });

  it("opens beside the group of a content", () => {
    const a = closable("A");
    const n = closable("N");
    const element = show(layout({ root: tabs(a) }));
    element.open(n, { beside: a, side: LayoutSide.BOTTOM });
    expect((element.root_node() as LayoutSplit).direction()).toBe("column");
    expect(titles_with(element, n)).toEqual(["N"]);
  });

  it("does not open in a group with read only contents", () => {
    const element = show(
      layout({
        root: layout_tabs({ content: state.ros(ok([closable("A")])) }),
      }),
    );
    expect(element.open(closable("N"))).toBe(false);
    expect(element.contents().length).toBe(1);
  });
});

describe("Moving tabs", () => {
  const two_groups = () => {
    const [a1, a2, b] = [closable("A1"), closable("A2"), closable("B")];
    const left = tabs(a1, a2);
    const right = tabs(b);
    const element = show(layout({ root: split("row", left, right) }));
    return { element, a1, a2, b, left, right };
  };

  it("moves a tab into another group at an index", () => {
    const { element, a1, right } = two_groups();
    move_content(a1, { layout: element, group: right, index: 0 });
    expect(titles_with(element, a1)).toEqual(["A1", "B"]);
    expect(right.active()).toBe(a1);
  });

  it("moves a tab in its group", () => {
    const { element, a1, left } = two_groups();
    move_content(a1, { layout: element, group: left, index: 2 });
    expect(titles_with(element, a1)).toEqual(["A2", "A1"]);
  });

  it("removes a group its last tab leaves, the split gives its space back", () => {
    const { element, b, left } = two_groups();
    move_content(b, { layout: element, node: left, side: LayoutSide.CENTER });
    expect(element.root_node()).toBe(left);
    expect(titles_with(element, b)).toEqual(["A1", "A2", "B"]);
    expect(element.querySelectorAll("composition-layouttabs").length).toBe(1);
  });

  it("splits a group at a side, and the whole layout at its edge", () => {
    const { element, a1, a2, right } = two_groups();
    move_content(a1, { layout: element, node: right, side: LayoutSide.BOTTOM });
    const root = element.root_node() as LayoutSplit;
    expect(root.direction()).toBe("row");
    expect((root.nodes()[1] as LayoutSplit).direction()).toBe("column");
    move_content(a2, { layout: element, root: true, side: LayoutSide.TOP });
    expect((element.root_node() as LayoutSplit).direction()).toBe("column");
    expect(titles_with(element, a2)).toEqual(["A2"]);
  });

  it("moves a tab to another layout", () => {
    const a = closable("A");
    const from = show(layout({ root: tabs(a, closable("A2")) }));
    const into = tabs(closable("B"));
    const to = show(layout({ root: into }));
    move_content(a, { layout: to, group: into, index: 1 });
    expect(from.contents().map((c) => c.content_title)).toEqual(["A2"]);
    expect(titles_with(to, a)).toEqual(["B", "A"]);
  });

  it("puts back what it changed when a later write is refused, nothing is moved", () => {
    const a = closable("A");
    const b = closable("B");
    const left = tabs(a);
    //The contents of the group it goes into refuse every write, its gate is closed
    const refusing = state.ok_w<ContentBase[]>([b]);
    refusing.set_write_enabled(state.ok(false));
    const right = layout_tabs({ content: refusing });
    const children = state.ok_w<LayoutNode[]>([left, right]);
    const element = show(
      layout({ root: layout_split({ direction: "row", children }) }),
    );
    move_content(a, { layout: element, group: right, index: 1 });
    expect(left.contents()).toEqual([a]);
    expect(children.ok()).toEqual([left, right]);
    expect(right.contents()).toEqual([b]);
    expect(tab_of(a).isConnected).toBe(true);
  });
});

describe("Popping out", () => {
  it("takes the tab out into a new panel of the workspace, which goes when its last tab leaves", async () => {
    const a = closable("A");
    const main = tabs(a, closable("Main"));
    const page = workspace_window(main);
    const panels = page.panels;
    const ws = show(workspace({ windows: [page] }));
    const main_layout = ws.querySelector<Layout>("composition-layout")!;
    popout(main_layout, main, a);
    await Promise.resolve();
    expect(panels.ok().length).toBe(1);
    expect((panels.ok()[0].root.ok() as LayoutTabs).contents()).toEqual([a]);
    //The layout of the panel has the tabs at the bottom, as the title bar is at the top
    expect(
      (panels.ok()[0].root.ok() as LayoutTabs).classList.contains(
        "side-bottom",
      ),
    ).toBe(true);
    expect(titles_with(main_layout, a)).toBeUndefined();
    //Dragged back into the main layout, the panel is removed
    move_content(a, { layout: main_layout, group: main, index: 0 });
    await Promise.resolve();
    await Promise.resolve();
    expect(panels.ok().length).toBe(0);
    expect(titles_with(main_layout, a)).toEqual(["A", "Main"]);
  });

  /**The panel and layout of a content popped out of a layout without an owner*/
  const popped_out = (c: ContentBase) => {
    const shown_in = c.closest<Panel>("composition-panel")!;
    return { shown_in, popped: shown_in.content as Layout };
  };

  it("takes the tab of a layout without an owner out into a layout in a new panel in layer 0, which goes when its last tab leaves", async () => {
    const a = closable("A");
    const main = tabs(a, closable("Main"));
    const element = show(layout({ root: main }));
    popout(element, main, a);
    const { shown_in, popped } = popped_out(a);
    expect(popped).not.toBe(element);
    expect(popped.owner).toBeUndefined();
    expect(popped.contents()).toEqual([a]);
    expect(shown_in.parentElement?.style.zIndex).toBe("0");
    expect(titles_with(element, a)).toBeUndefined();
    //Dragged back into the layout, the panel closes
    move_content(a, { layout: element, group: main, index: 0 });
    await Promise.resolve();
    expect(shown_in.isConnected).toBe(false);
    expect(titles_with(element, a)).toEqual(["A", "Main"]);
  });

  it("closes the panel when the last tab of the popped out layout is closed, other tabs can join it", async () => {
    const a = closable("A");
    const b = closable("B");
    const main = tabs(a, b, closable("Main"));
    const element = show(layout({ root: main }));
    popout(element, main, a);
    const { shown_in, popped } = popped_out(a);
    move_content(b, {
      layout: popped,
      group: popped.root_node() as LayoutTabs,
      index: 1,
    });
    expect(popped.contents()).toEqual([a, b]);
    expect(await a.content_close()).toBe(true);
    await Promise.resolve();
    expect(shown_in.isConnected).toBe(true);
    expect(await b.content_close()).toBe(true);
    await Promise.resolve();
    expect(shown_in.isConnected).toBe(false);
    expect(element.contents().map((c) => c.content_title)).toEqual(["Main"]);
  });

  it("pops out into the layer of the panel the layout is in", () => {
    const a = closable("A");
    const main = tabs(a, closable("Main"));
    const element = layout({ root: main });
    const own = panel(element, { layer: 3 });
    popout(element, main, a);
    const { shown_in } = popped_out(a);
    expect(shown_in).not.toBe(own);
    expect(shown_in.parentElement?.style.zIndex).toBe("3");
    shown_in.close();
    own.close();
  });

  it("pops out with the layer state of the panel the layout is in, both follow it", () => {
    const a = closable("A");
    const main = tabs(a, closable("Main"));
    const element = layout({ root: main });
    const layer = state.ok_w(2);
    const own = panel(element, { layer });
    popout(element, main, a);
    const { shown_in } = popped_out(a);
    expect(shown_in.parentElement?.style.zIndex).toBe("2");
    layer.set_ok(6);
    expect(shown_in.parentElement?.style.zIndex).toBe("6");
    expect(own.parentElement?.style.zIndex).toBe("6");
    shown_in.close();
    own.close();
  });

  it("keeps a panel the app made for a layout without an owner open when it is emptied", async () => {
    const a = closable("A");
    const main = tabs(closable("Main"));
    const element = show(layout({ root: main }));
    const own = layout({ root: tabs(a) });
    const shown_in = panel(own);
    move_content(a, { layout: element, group: main, index: 0 });
    await Promise.resolve();
    expect(own.contents()).toEqual([]);
    expect(shown_in.isConnected).toBe(true);
    shown_in.close();
  });
});

describe("Dragging with the mouse", () => {
  /**Drags the tab of the content with the drag and drop of the browser to the point of the document, like the browser does,
   * it drops only where the dragover was taken, gives whether it was*/
  const drag = (c: ContentBase, x: number, y: number, doc = document) => {
    const tab = TABS.get(c)!;
    tab.dispatchEvent(
      new PointerEvent("pointerdown", {
        bubbles: true,
        button: 0,
        pointerType: "mouse",
      }),
    );
    expect(tab.draggable).toBe(true);
    const data = new DataTransfer();
    const init = { bubbles: true, cancelable: true, dataTransfer: data };
    tab.dispatchEvent(new DragEvent("dragstart", init));
    const over = doc.elementFromPoint(x, y)!;
    const event = new DragEvent("dragover", {
      ...init,
      clientX: x,
      clientY: y,
    });
    over.dispatchEvent(event);
    const indicated = doc.querySelector(".indicator.shown") !== null;
    if (event.defaultPrevented)
      over.dispatchEvent(
        new DragEvent("drop", { ...init, clientX: x, clientY: y }),
      );
    tab.dispatchEvent(new DragEvent("dragend", init));
    return { taken: event.defaultPrevented, indicated };
  };
  const center = (element: Element) => {
    const r = element.getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2] as const;
  };

  it("drags only tabs of a group whose contents can be written", () => {
    const locked = layout_tabs({ content: state.ok([closable("Locked")]) });
    const free = tabs(closable("Free"));
    show(layout({ root: split("row", locked, free) }));
    const press = (c: ContentBase) => {
      TABS.get(c)!.dispatchEvent(
        new PointerEvent("pointerdown", {
          bubbles: true,
          button: 0,
          pointerType: "mouse",
        }),
      );
      return TABS.get(c)!.draggable;
    };
    expect(press(locked.contents()[0])).toBe(false);
    expect(press(free.contents()[0])).toBe(true);
  });

  it("moves the tab to where it is dropped, showing where while dragging", () => {
    const a = closable("A");
    const c = closable("C");
    const target = tabs(c);
    const element = show(
      layout({ root: split("column", tabs(a, closable("B")), target) }),
    );
    const result = drag(a, ...center(target.body));
    expect(result).toEqual({ taken: true, indicated: true });
    expect(titles_with(element, a)).toEqual(["C", "A"]);
    expect(element.querySelector(".indicator.shown")).toBeNull();
    expect(TABS.get(a)!.classList.contains("dragging")).toBe(false);
  });

  it("takes no drop where the tab can not go, nothing moves", () => {
    const a = closable("A");
    const locked = layout_tabs({ content: state.ok([closable("L")]) });
    const element = show(
      layout({ root: split("column", tabs(a, closable("B")), locked) }),
    );
    expect(drag(a, ...center(locked.body)).taken).toBe(false);
    expect(titles_with(element, a)).toEqual(["A", "B"]);
  });

  it("ends the drag dropped outside the layouts, nothing moves", () => {
    const a = closable("A");
    const element = show(layout({ root: tabs(a, closable("B")) }));
    const below = element.getBoundingClientRect().bottom + 20;
    expect(drag(a, 10, below).taken).toBe(false);
    expect(titles_with(element, a)).toEqual(["A", "B"]);
    expect(TABS.get(a)!.classList.contains("dragging")).toBe(false);
  });

  it("asks the window it is in for the frame that shows it dragged, which runs while the main window is minimized", () => {
    const frame = document.body.appendChild(document.createElement("iframe"));
    const view = frame.contentWindow!;
    try {
      const a = closable("A");
      const there = layout({ root: tabs(a, closable("B")) });
      view.document.body.appendChild(there);
      const asked = vi.spyOn(view, "requestAnimationFrame");
      const tab = TABS.get(a)!;
      tab.dispatchEvent(
        new DragEvent("dragstart", {
          bubbles: true,
          dataTransfer: new DataTransfer(),
        }),
      );
      tab.dispatchEvent(new DragEvent("dragend", { bubbles: true }));
      expect(asked).toHaveBeenCalled();
    } finally {
      frame.remove();
    }
  });

  it("ends a touch drag with the timers of the window it is in", () => {
    const frame = document.body.appendChild(document.createElement("iframe"));
    const view = frame.contentWindow!;
    try {
      const a = closable("A");
      view.document.body.appendChild(layout({ root: tabs(a, closable("B")) }));
      const tab = TABS.get(a)!;
      tab.setPointerCapture = () => {};
      tab.hasPointerCapture = () => false;
      const asked = vi.spyOn(view, "setTimeout");
      tab.dispatchEvent(
        new PointerEvent("pointerdown", {
          bubbles: true,
          button: 0,
          pointerId: 1,
          pointerType: "touch",
        }),
      );
      tab.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
      expect(asked).toHaveBeenCalled();
    } finally {
      frame.remove();
    }
  });

  it("moves the tab to a layout in another document, like a window of the page", () => {
    const frame = document.body.appendChild(document.createElement("iframe"));
    frame.style.cssText = "width:600px;height:400px;border:0";
    const doc = frame.contentDocument!;
    DOCUMENT_HANDLER.register_document(doc, true);
    try {
      doc.body.style.margin = "0";
      const x = closable("X");
      const there = layout({ root: tabs(x) });
      there.style.cssText = "display:block;width:600px;height:400px";
      doc.body.appendChild(there);
      const a = closable("A");
      const here = show(layout({ root: tabs(a, closable("B")) }));
      const group = group_of(there.root_node()!, x)!;
      expect(drag(a, ...center(group.body), doc).taken).toBe(true);
      expect(there.contents()).toEqual([x, a]);
      expect(a.ownerDocument).toBe(doc);
      expect(here.contents().map((t) => t.content_title)).toEqual(["B"]);
    } finally {
      DOCUMENT_HANDLER.deregister_document(doc);
      frame.remove();
    }
  });
});

describe("Dropping a tab outside the windows of the page", () => {
  /**Starts a drag of the tab of the content with the mouse, gives what the browser does after it*/
  const start = (c: ContentBase) => {
    const tab = TABS.get(c)!;
    tab.dispatchEvent(
      new PointerEvent("pointerdown", {
        bubbles: true,
        button: 0,
        pointerType: "mouse",
      }),
    );
    const data = new DataTransfer();
    tab.dispatchEvent(
      new DragEvent("dragstart", { bubbles: true, dataTransfer: data }),
    );
    return {
      /**A dragleave to no element, when the pointer leaves the window, and right before the drag ends*/
      leave: () =>
        document.body.dispatchEvent(
          new DragEvent("dragleave", { bubbles: true, dataTransfer: data }),
        ),
      /**The end of the drag, move when a place outside took the drop, none for Escape*/
      end: (effect: DataTransfer["dropEffect"]) => {
        //A transfer made outside a drag of the browser keeps none, whatever is written
        Object.defineProperty(data, "dropEffect", {
          value: effect,
          configurable: true,
        });
        tab.dispatchEvent(
          new DragEvent("dragend", { bubbles: true, dataTransfer: data }),
        );
      },
    };
  };
  /**Waits for what the page does after the events*/
  const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
  afterEach(() => {
    for (const made of panel_container().querySelectorAll<Panel>(
      "composition-panel",
    ))
      made.close();
  });

  it("opens a tab dropped outside the windows in a browser window of its own", async () => {
    const a = closable("A");
    const element = show(layout({ root: tabs(a, closable("B")) }));
    const drag = start(a);
    drag.leave();
    await settle();
    drag.end("move");
    await vi.waitFor(() => expect(a.ownerDocument).not.toBe(document));
    expect(element.contents().map((c) => c.content_title)).toEqual(["B"]);
  });

  it("opens no window for a drag ended with Escape, inside or outside the windows", async () => {
    const a = closable("A");
    const element = show(layout({ root: tabs(a, closable("B")) }));
    //Inside, the browser gives a dragleave to no element right before the end
    const inside = start(a);
    inside.leave();
    inside.end("none");
    const outside = start(a);
    outside.leave();
    await settle();
    outside.end("none");
    await settle();
    expect(a.ownerDocument).toBe(document);
    expect(element.contents().map((c) => c.content_title)).toEqual(["A", "B"]);
  });

  it("does not take the dragleave right before the end of the drag for leaving the window", async () => {
    const a = closable("A");
    show(layout({ root: tabs(a, closable("B")) }));
    const drag = start(a);
    drag.leave();
    drag.end("move");
    await settle();
    expect(a.ownerDocument).toBe(document);
  });

  it("makes a tab of a workspace dropped outside the windows a window of the workspace", async () => {
    const a = closable("A");
    const windows = state.ok_w([workspace_window(tabs(a, closable("B")))]);
    show(workspace({ windows }));
    const drag = start(a);
    drag.leave();
    await settle();
    drag.end("move");
    expect(windows.ok().length).toBe(2);
  });
});

describe("Tab defaults of a layout", () => {
  const side_of = (group: LayoutTabs) =>
    ["top", "bottom", "left", "right"].find((side) =>
      group.classList.contains("side-" + side),
    );
  const compact = (group: LayoutTabs) => group.classList.contains("compact");

  it("gives tab groups without a side or compact of their own the defaults of the layout", () => {
    const follows = tabs(closable("A"));
    const own = layout_tabs({
      content: [closable("B")],
      side: "left",
      compact: false,
    });
    show(
      layout({
        root: split("row", follows, own),
        tabs_side: "bottom",
        tabs_compact: true,
      }),
    );
    expect([side_of(follows), compact(follows)]).toEqual(["bottom", true]);
    expect([side_of(own), compact(own)]).toEqual(["left", false]);
    expect(follows.side_state()).toBeUndefined();
  });

  it("follows defaults given as states, and has the tabs at the top and not compact without them", () => {
    const side = state.ok_w<LayoutTabsSide>("right");
    const group = tabs(closable("A"));
    show(layout({ root: group, tabs_side: side }));
    expect(side_of(group)).toBe("right");
    side.write_sync("bottom");
    expect(side_of(group)).toBe("bottom");
    const plain = tabs(closable("B"));
    show(layout({ root: plain }));
    expect([side_of(plain), compact(plain)]).toEqual(["top", false]);
  });

  it("gives a new group the defaults of the layout it is made in", () => {
    const a = closable("A");
    show(layout({ root: tabs(a, closable("B")), tabs_side: "right" }));
    const target = tabs(closable("C"));
    const other = show(layout({ root: target, tabs_side: "left" }));
    move_content(a, { layout: other, node: target, side: LayoutSide.RIGHT });
    const made = group_of(other.root_node()!, a)!;
    expect(side_of(made)).toBe("left");
  });

  it("puts the tabs of a popped out panel at the bottom, as the default of the layout of the panel", () => {
    const a = closable("A");
    const main = tabs(a, closable("B"));
    const element = show(layout({ root: main }));
    popout(element, main, a);
    const popped = a.closest<Layout>("composition-layout")!;
    const group = group_of(popped.root_node()!, a)!;
    expect(side_of(group)).toBe("bottom");
    expect(group.side_state()).toBeUndefined();
    a.closest<Panel>("composition-panel")!.close();
  });

  it("gives a group a side of its own from the menu of its tab bar", () => {
    const a = closable("A");
    const group = tabs(a, closable("B"));
    show(layout({ root: group, tabs_side: "bottom" }));
    group.bar.dispatchEvent(
      new MouseEvent("contextmenu", { bubbles: true, cancelable: true }),
    );
    const find = (tag: string, text: string) =>
      [...document.querySelectorAll<HTMLElement>(tag)].find(
        (e) => e.textContent?.trim() === text,
      )!;
    find("contextmenu-submenu", "Tabs at").click();
    find("contextmenu-option", "Left").click();
    expect(side_of(group)).toBe("left");
    expect(group.side_state()?.get()).toMatchObject({
      ok: true,
      value: "left",
    });
    document.dispatchEvent(
      new KeyboardEvent("keydown", { code: "Escape", bubbles: true }),
    );
  });

  it("gives the main layout of a workspace the defaults of the workspace, its panels keep the tabs at the bottom", async () => {
    const a = closable("A");
    const main = tabs(a, closable("B"));
    const page = workspace_window(main);
    const side = state.ok_w<LayoutTabsSide>("left");
    const ws = show(
      workspace({ windows: [page], tabs_side: side, tabs_compact: true }),
    );
    expect([side_of(main), compact(main)]).toEqual(["left", true]);
    side.write_sync("right");
    expect(side_of(main)).toBe("right");
    ws.set({ tabs_compact: false });
    expect(compact(main)).toBe(false);
    popout(ws.querySelector<Layout>("composition-layout")!, main, a);
    await Promise.resolve();
    const popped = page.panels.ok()[0].root.ok() as LayoutTabs;
    expect([side_of(popped), compact(popped)]).toEqual(["bottom", false]);
  });

  it("saves no side or compact for a group that follows the layout", async () => {
    const group = tabs(closable("A"));
    show(layout({ root: group }));
    const saved = JSON.parse(await state.ok({ group }).to_json()) as {
      group: object;
    };
    expect(saved.group).not.toHaveProperty("side");
    expect(saved.group).not.toHaveProperty("compact");
  });
});

describe("Sizing a tab bar at a side", () => {
  const width_of = (group: LayoutTabs) =>
    px_to_rem(group.bar.getBoundingClientRect().width);
  const sizer_of = (group: LayoutTabs) =>
    group.querySelector<HTMLElement>(":scope > .bar-sizer")!;
  /**Presses the sizer of the bar of the group in its middle, moves and lets go by distances in rem from there*/
  const drag = (group: LayoutTabs) => {
    const sizer = sizer_of(group);
    sizer.setPointerCapture = () => {};
    sizer.releasePointerCapture = () => {};
    const rect = sizer.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const at = (type: string, dx: number) =>
      sizer.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          button: 0,
          pointerId: 1,
          clientX: x + rem_to_px(dx),
          clientY: rect.top + 20,
        }),
      );
    at("pointerdown", 0);
    return {
      move: (dx: number) => at("pointermove", dx),
      up: (dx: number) => at("pointerup", dx),
    };
  };
  const at_left = (options: Partial<LayoutTabsOptions> = {}) =>
    layout_tabs({ content: [closable("A")], side: "left", ...options });

  it("has a sizer at the inner edge of a tab bar at the left or right, none at the top or bottom", () => {
    const side = state.ok_w<LayoutTabsSide>("left");
    const group = at_left({ side });
    show(layout({ root: group }));
    const sizer = sizer_of(group);
    const middle = () => {
      const rect = sizer.getBoundingClientRect();
      return rect.left + rect.width / 2;
    };
    expect(sizer.checkVisibility()).toBe(true);
    expect(
      px_to_rem(middle() - group.getBoundingClientRect().left),
    ).toBeCloseTo(10, 1);
    side.write_sync("right");
    expect(
      px_to_rem(group.getBoundingClientRect().right - middle()),
    ).toBeCloseTo(10, 1);
    side.write_sync("top");
    expect(sizer.checkVisibility()).toBe(false);
    side.write_sync("bottom");
    expect(sizer.checkVisibility()).toBe(false);
  });

  it("sizes the bar from its inner edge, writing its width", () => {
    const bar_width = state.ok_w(10);
    const left = at_left({ bar_width });
    show(layout({ root: left }));
    const d = drag(left);
    d.move(4);
    d.up(4);
    expect(bar_width.ok()).toBeCloseTo(14);
    expect(width_of(left)).toBeCloseTo(14, 1);
    const right = at_left({ side: "right" });
    show(layout({ root: right }));
    const r = drag(right);
    r.move(-3);
    r.up(-3);
    expect(width_of(right)).toBeCloseTo(13, 1);
  });

  it("gives a group following its layout a width of its own, the others keep following", () => {
    const a = tabs(closable("A"));
    const b = tabs(closable("B"));
    const element = show(
      layout({
        root: split("column", a, b),
        tabs_side: "left",
        tabs_width: 12,
      }),
    );
    expect(width_of(a)).toBeCloseTo(12, 1);
    const d = drag(a);
    d.move(3);
    d.up(3);
    expect(a.bar_width_state()?.get()).toMatchObject({ ok: true, value: 15 });
    expect(b.bar_width_state()).toBeUndefined();
    element.set({ tabs_width: 8 });
    expect([width_of(a), width_of(b)].map(Math.round)).toEqual([15, 8]);
  });

  it("stays at its minimum, snaps to compact past half of it and opens again at the minimum, keeping the width from before", () => {
    const bar_width = state.ok_w(10);
    const compact = state.ok_w(false);
    const group = at_left({ bar_width, compact });
    show(layout({ root: group }));
    const d = drag(group);
    d.move(-5);
    expect(bar_width.ok()).toBeCloseTo(6);
    expect(compact.ok()).toBe(false);
    d.move(-7.5);
    expect(compact.ok()).toBe(true);
    expect(bar_width.ok()).toBe(10);
    d.move(-6.5);
    expect(compact.ok()).toBe(false);
    expect(bar_width.ok()).toBeCloseTo(6);
    d.move(-8);
    d.up(-8);
    expect(compact.ok()).toBe(true);
    expect(bar_width.ok()).toBe(10);
    expect(width_of(group)).toBeCloseTo(TITLEBAR_HEIGHT, 1);
    //From compact, dragged out past half of the minimum it opens
    const out = drag(group);
    out.move(1);
    expect(compact.ok()).toBe(true);
    out.move(3);
    expect(compact.ok()).toBe(false);
    expect(bar_width.ok()).toBeCloseTo(6);
    out.move(8);
    out.up(8);
    expect(bar_width.ok()).toBeCloseTo(TITLEBAR_HEIGHT + 8);
    //Compact from the menu keeps the width, which comes back
    compact.write_sync(true);
    compact.write_sync(false);
    expect(width_of(group)).toBeCloseTo(TITLEBAR_HEIGHT + 8, 1);
  });

  it("is not wider than leaves the content its minimum width", async () => {
    const group = layout_tabs({
      content: [content({ title: "A", min_width: 20 })],
      side: "left",
    });
    show(layout({ root: group }));
    //The smallest sizes are collected after the group is shown
    await new Promise((resolve) => setTimeout(resolve));
    const d = drag(group);
    d.move(30);
    d.up(30);
    expect(width_of(group)).toBeCloseTo(
      px_to_rem(group.getBoundingClientRect().width) - 20,
      1,
    );
  });

  it("has the width of its bar in its minimum width", async () => {
    const bar_width = state.ok_w(14);
    const group = at_left({ bar_width });
    show(layout({ root: group }));
    //The smallest sizes are collected after the group is shown
    await new Promise((resolve) => setTimeout(resolve));
    expect(group.shown_min_width).toBe(8 + 14);
    bar_width.write_sync(12);
    await new Promise((resolve) => setTimeout(resolve));
    expect(group.shown_min_width).toBe(8 + 12);
  });

  it("has no sizer for a read only width or a read only compact of true, and stops at the minimum with a read only compact of false", () => {
    const locked = at_left({ bar_width: state.ok(10) });
    const compact = at_left({ compact: state.ok(true) });
    const open = at_left({ compact: state.ok(false) });
    show(layout({ root: split("column", locked, compact, open) }));
    expect(sizer_of(locked).checkVisibility()).toBe(false);
    expect(sizer_of(compact).checkVisibility()).toBe(false);
    const d = drag(open);
    d.move(-9);
    d.up(-9);
    expect(open.classList.contains("compact")).toBe(false);
    expect(width_of(open)).toBeCloseTo(6, 1);
  });

  it("saves the width of its own, not the one it follows", async () => {
    const own = at_left({ bar_width: 12 });
    const follows = at_left();
    show(layout({ root: split("row", own, follows) }));
    const saved = JSON.parse(
      await state.ok({ own, follows }).to_json(),
    ) as Record<string, object>;
    expect(saved.own).toHaveProperty("bar_width", 12);
    expect(saved.follows).not.toHaveProperty("bar_width");
  });

  it("gives the main layout of a workspace the tabs_width of the workspace", () => {
    const main = at_left();
    const ws = show(
      workspace({ windows: [workspace_window(main)], tabs_width: 14 }),
    );
    expect(width_of(main)).toBeCloseTo(14, 1);
    ws.set({ tabs_width: 9 });
    expect(width_of(main)).toBeCloseTo(9, 1);
  });
});

describe("Split and join from the menu of a tab", () => {
  /**Opens the menu of the tab of the content and its Split/Join submenu*/
  const open = (c: ContentBase) => {
    TABS.get(c)!.dispatchEvent(
      new MouseEvent("contextmenu", { bubbles: true, cancelable: true }),
    );
    const find = (tag: string, text: string) =>
      [...document.querySelectorAll<HTMLElement>(tag)].find(
        (e) => e.textContent?.trim() === text,
      );
    const sub = find("contextmenu-submenu", "Split/Join");
    sub?.click();
    return {
      sub,
      lines: () =>
        [...document.querySelectorAll("contextmenu-option")]
          .map((o) => o.textContent?.trim() ?? "")
          .filter((t) => t.startsWith("Split ") || t.startsWith("Join ")),
      click: (text: string) => find("contextmenu-option", text)!.click(),
    };
  };
  afterEach(() => {
    document.dispatchEvent(
      new KeyboardEvent("keydown", { code: "Escape", bubbles: true }),
    );
  });

  it("has the split lines, and the join lines towards the groups beside it, in a Split/Join submenu", () => {
    const a = closable("A");
    show(
      layout({
        root: split("row", tabs(a, closable("X")), tabs(closable("B"))),
      }),
    );
    const menu = open(a);
    expect(menu.sub).toBeDefined();
    expect(menu.lines()).toEqual([
      "Split right",
      "Split left",
      "Split down",
      "Split up",
      "Join right",
    ]);
  });

  it("has no join lines without a group beside it", () => {
    const a = closable("A");
    show(layout({ root: tabs(a, closable("B")) }));
    expect(open(a).lines()).toEqual([
      "Split right",
      "Split left",
      "Split down",
      "Split up",
    ]);
  });

  it("splits the tab to the left and up", () => {
    const a = closable("A");
    const b = closable("B");
    const element = show(layout({ root: tabs(a, b, closable("C")) }));
    open(a).click("Split left");
    const row = element.root_node() as LayoutSplit;
    expect(row.direction()).toBe("row");
    expect(row.nodes()[0]).toBe(group_of(row, a));
    document.dispatchEvent(
      new KeyboardEvent("keydown", { code: "Escape", bubbles: true }),
    );
    open(b).click("Split up");
    const column = element.parent_of(group_of(row, b)!)!;
    expect(column.direction()).toBe("column");
    expect(column.nodes()[0]).toBe(group_of(row, b));
  });

  it("joins the tab into the group beside it, the group it leaves goes when emptied", () => {
    const a = closable("A");
    const b = closable("B");
    const right = tabs(b);
    const element = show(layout({ root: split("row", tabs(a), right) }));
    open(a).click("Join right");
    expect(element.root_node()).toBe(right);
    expect(right.contents()).toEqual([b, a]);
    expect(right.active()).toBe(a);
  });

  it("joins into the group it shares the most of that edge with", () => {
    const a = closable("A");
    const big = layout_tabs({ content: [closable("B")], size: 3 });
    const small = layout_tabs({ content: [closable("C")], size: 1 });
    show(
      layout({
        root: split(
          "row",
          tabs(a, closable("X")),
          layout_split({ direction: "column", children: [big, small] }),
        ),
      }),
    );
    open(a).click("Join right");
    expect(big.contents()).toContain(a);
  });
});

describe("Closing tabs from the menus", () => {
  /**Opens the menu of the element, gives the texts of its lines and a click on one*/
  const open = (element: Element) => {
    element.dispatchEvent(
      new MouseEvent("contextmenu", { bubbles: true, cancelable: true }),
    );
    const lines = () =>
      [
        ...document.querySelectorAll("contextmenu-option, contextmenu-submenu"),
      ].map((o) => o.textContent?.trim() ?? "");
    return {
      lines,
      click: (text: string) =>
        [...document.querySelectorAll<HTMLElement>("contextmenu-option")]
          .find((o) => o.textContent?.trim() === text)!
          .click(),
    };
  };
  afterEach(() => {
    document.dispatchEvent(
      new KeyboardEvent("keydown", { code: "Escape", bubbles: true }),
    );
  });
  const titles = (group: LayoutTabs) =>
    group.contents().map((c) => c.content_title);

  it("closes the other tabs, asking each one after another, keeping those that refuse or can not be closed", async () => {
    const a = closable("A");
    const group = tabs(
      a,
      guarded(false, { title: "Refuses", closable: true }),
      closable("C"),
      content({ title: "Fixed" }),
    );
    show(layout({ root: group }));
    open(TABS.get(a)!).click("Close others");
    await vi.waitFor(() =>
      expect(titles(group)).toEqual(["A", "Refuses", "Fixed"]),
    );
  });

  it("closes the tabs to the right, below for tabs at a side", async () => {
    const b = closable("B");
    const group = tabs(closable("A"), b, closable("C"), closable("D"));
    show(layout({ root: group }));
    open(TABS.get(b)!).click("Close to the right");
    await vi.waitFor(() => expect(titles(group)).toEqual(["A", "B"]));
    const side = layout_tabs({
      content: [closable("E"), closable("F")],
      side: "left",
    });
    show(layout({ root: side }));
    document.dispatchEvent(
      new KeyboardEvent("keydown", { code: "Escape", bubbles: true }),
    );
    const lines = open(TABS.get(side.contents()[0])!).lines();
    expect(lines).toContain("Close below");
    expect(lines).not.toContain("Close to the right");
  });

  it("has no close lines that would close nothing, and Close all and the tab settings on every tab, for a full tab bar", () => {
    const a = closable("A");
    const b = closable("B");
    show(layout({ root: tabs(a, b) }));
    expect(open(TABS.get(b)!).lines()).toEqual([
      "Close",
      "Close others",
      "Close all",
      "Pop out",
      "Split/Join",
      "Tabs at",
      "Compact tabs",
    ]);
    document.dispatchEvent(
      new KeyboardEvent("keydown", { code: "Escape", bubbles: true }),
    );
    const alone = closable("Alone");
    show(layout({ root: tabs(alone) }));
    const lines = open(TABS.get(alone)!).lines();
    expect(lines).not.toContain("Close others");
    expect(lines).not.toContain("Close to the right");
    expect(lines).toContain("Close all");
  });

  it("closes all tabs it can from the menu of a tab", async () => {
    const a = closable("A");
    const group = tabs(a, content({ title: "Fixed" }), closable("C"));
    show(layout({ root: group }));
    open(TABS.get(a)!).click("Close all");
    await vi.waitFor(() => expect(titles(group)).toEqual(["Fixed"]));
  });

  it("closes all tabs it can from the menu of the empty space of the tab bar, which has the tab settings", async () => {
    const group = tabs(
      closable("A"),
      content({ title: "Fixed" }),
      closable("C"),
    );
    show(layout({ root: group }));
    const menu = open(group.bar);
    expect(menu.lines()).toEqual(["Close all", "Tabs at", "Compact tabs"]);
    menu.click("Close all");
    await vi.waitFor(() => expect(titles(group)).toEqual(["Fixed"]));
  });

  it("has no Close all in the menu of a tab bar with nothing to close", () => {
    const group = tabs(content({ title: "Fixed" }));
    show(layout({ root: group }));
    expect(open(group.bar).lines()).toEqual(["Tabs at", "Compact tabs"]);
  });
});
