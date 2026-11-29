import { NiceError } from "@chocbite/ts-lib/result";
import { material_save_rounded } from "#icons";
import { px_to_rem, rem_to_px, SCALE, theme_init } from "#theme";
import state from "@chocbite/ts-lib/state";
import { afterEach, describe, expect, it, vi } from "vitest";
import { panel_container, panel_layer } from "../container";
import { content, type ContentCreateOptions } from "../content";
import {
  TITLEBAR_HEIGHT,
  TITLEBAR_HEIGHT_TOUCH,
  type Panel,
  type PanelOptions,
  type PanelSnap,
} from "../panel";
import { CompAnchor } from "../shared";
import { guarded } from "./guarded";

/**A test error whose nice text is its message, so shown texts read as before*/
const nice_err = (text: string) => new NiceError(Symbol(text), text);

const panels: Panel[] = [];
const panel_with = (
  content_options: ContentCreateOptions = {},
  options: PanelOptions = {},
) => {
  const panel = panel_container().panel(content(content_options), options);
  panels.push(panel);
  return panel;
};
const title_of = (panel: Panel) => panel.querySelector(".title")!;
const titlebar_of = (panel: Panel) => panel.children[1] as HTMLElement;
const sizer_of = (panel: Panel) => panel.children[0];
//Where the panel is shown, its top left corner in rem from the top left of the page, where the container is
const left_of = (panel: Panel) => px_to_rem(panel.getBoundingClientRect().left);
const top_of = (panel: Panel) => px_to_rem(panel.getBoundingClientRect().top);
const press = (panel: Panel, key: string) =>
  titlebar_of(panel).dispatchEvent(
    new KeyboardEvent("keydown", { key, bubbles: true }),
  );

//The scale test needs the scale applied to the page
theme_init();

afterEach(() => {
  for (const panel of panels.splice(0)) if (panel.isConnected) panel.close();
});

describe("Panel container", () => {
  it("is one per document, made when first asked for", () => {
    const container = panel_container();
    expect(container.isConnected).toBe(true);
    expect(panel_container(document.body)).toBe(container);
    expect(panel_container(document)).toBe(container);
  });

  it("knows the panel the user worked in last", () => {
    const a = panel_with();
    const b = panel_with();
    expect(panel_container().active_panel).toBe(b);
    a.focus();
    expect(panel_container().active_panel).toBe(a);
  });
});

describe("Panel content", () => {
  it("releases the states of the content when closed", () => {
    const title = state.ok_w("a");
    const panel = panel_with({ title });
    expect(title.amount()).toBe(1);
    panel.close();
    expect(title.amount()).toBe(0);
  });

  it("shows the title of the content, initial, as a state and its error", () => {
    expect(title_of(panel_with({ title: "Initial" })).textContent).toBe(
      "Initial",
    );
    const title = state.from_w("a");
    const panel = panel_with({ title });
    expect(title_of(panel).textContent).toBe("a");
    title.set_ok("b");
    expect(title_of(panel).textContent).toBe("b");
    title.set_err(nice_err("gone"));
    expect(title_of(panel).textContent).toBe("⚠ gone");
  });

  it("shows the icon and a close button when the content says so", () => {
    const closable = state.ok_w(false);
    const panel = panel_with({ icon: material_save_rounded, closable });
    expect(panel.querySelector(".icon svg")).not.toBeNull();
    expect(panel.querySelector(".close-button")).toBeNull();
    closable.set_ok(true);
    expect(panel.querySelector(".close-button")).not.toBeNull();
  });

  it("does not get smaller than the minimum width of the content", () => {
    const panel = panel_with({ min_width: 12 }, { width: 5 });
    expect(panel.getBoundingClientRect().width).toBeCloseTo(12 * 16, 0);
  });
});

describe("Panel closing", () => {
  it("closing the panel resolves content_on_close and on_close", async () => {
    const panel = panel_with();
    const content_closed = panel.content.content_on_close();
    const closed = panel.on_close();
    panel.close();
    await content_closed;
    await closed;
    expect(panel.isConnected).toBe(false);
  });

  it("content_close closes the panel", () => {
    const panel = panel_with();
    panel.content.content_close();
    expect(panel.isConnected).toBe(false);
  });

  it("stays open when its content refuses to close", async () => {
    const panel = panel_container().panel(guarded(false));
    panels.push(panel);
    expect(await panel.content.content_close()).toBe(false);
    expect(panel.isConnected).toBe(true);
  });
});

describe("Panel layers", () => {
  it("moves to another layer and leaves the old one", () => {
    const layer = state.ok_w(0);
    const panel = panel_with({}, { layer });
    const old_box = panel.parentElement!;
    expect(old_box.style.zIndex).toBe("0");
    layer.set_ok(2);
    expect(panel.parentElement!.style.zIndex).toBe("2");
    expect(old_box.contains(panel)).toBe(false);
  });

  it("keeps the layers in order in the container", () => {
    panel_with({}, { layer: 3 });
    panel_with({}, { layer: 1 });
    const order = [...panel_container().children].map((box) =>
      Number((box as HTMLElement).style.zIndex),
    );
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("gives the layer state of the panel a node is in", () => {
    const layer = state.ok_w(2);
    const panel = panel_with({}, { layer });
    const inner = panel.content.appendChild(document.createElement("div"));
    const text = inner.appendChild(document.createTextNode("text"));
    expect(panel_layer(panel)).toBe(layer);
    expect(panel_layer(inner)).toBe(layer);
    expect(panel_layer(text)).toBe(layer);
  });

  it("gives the layer value of the panel a node is in, the one set again, and 0 outside a panel", () => {
    const panel = panel_with({}, { layer: 2 });
    expect(panel_layer(panel.content)).toBe(2);
    panel.set({ layer: 5 });
    expect(panel_layer(panel.content)).toBe(5);
    expect(panel_layer(panel_with())).toBe(0);
    expect(panel_layer(document.body)).toBe(0);
    expect(panel_layer(panel_container())).toBe(0);
  });

  it("comes above the other panels of its layer when focused", () => {
    const a = panel_with();
    const b = panel_with();
    expect(Number(b.style.zIndex)).toBeGreaterThan(Number(a.style.zIndex));
    a.focus();
    expect(Number(a.style.zIndex)).toBeGreaterThan(Number(b.style.zIndex));
  });
});

describe("Panel position", () => {
  it("places the anchor of the panel at x and y, zero included", () => {
    const panel = panel_with({}, { x: 0, y: 0, width: 10, height: 6 });
    expect(left_of(panel)).toBeCloseTo(0);
    expect(top_of(panel)).toBeCloseTo(0);
    const right = panel_with(
      {},
      { x: 30, y: 20, width: 10, height: 6, anchor: CompAnchor.BOT_RIGHT },
    );
    expect(left_of(right)).toBeCloseTo(20);
    expect(top_of(right)).toBeCloseTo(14);
  });

  it("keeps its anchor in place when its content changes its size, right away, the browser keeps it", () => {
    const panel = panel_with(
      {},
      { x: 20, y: 15, anchor: CompAnchor.BOT_RIGHT },
    );
    const grow = panel.content.appendChild(document.createElement("div"));

    grow.style.cssText = "width:15rem;height:9rem";

    const rect = panel.getBoundingClientRect();
    expect(px_to_rem(rect.right)).toBeCloseTo(20);
    expect(px_to_rem(rect.bottom)).toBeCloseTo(15);
  });

  it("keeps a centered panel centered when its content changes its size, right away", () => {
    const panel = panel_with();
    const grow = panel.content.appendChild(document.createElement("div"));

    grow.style.cssText = "width:15rem;height:9rem";

    const rect = panel.getBoundingClientRect();
    const container = panel_container().getBoundingClientRect();
    expect(rect.left + rect.width / 2).toBeCloseTo(container.width / 2, 0);
    expect(rect.top + rect.height / 2).toBeCloseTo(container.height / 2, 0);
  });

  it("does not observe its own size, the container observes its size", () => {
    const observe = vi.spyOn(ResizeObserver.prototype, "observe");
    try {
      const panel = panel_with({}, { x: 5, y: 5 });
      expect(observe.mock.calls.some(([target]) => target === panel)).toBe(
        false,
      );
    } finally {
      observe.mockRestore();
    }
  });

  it("is placed again, inside the container, when the container gets smaller", async () => {
    const container = panel_container();
    const panel = panel_with({}, { x: 20, y: 5, width: 4, height: 8 });
    expect(left_of(panel)).toBeCloseTo(20);
    container.style.width = "10rem";
    try {
      //Resize observations come after the next layout
      await new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      );
      //Half the panel is kept inside the container
      expect(left_of(panel)).toBeCloseTo(8);
    } finally {
      container.style.width = "";
      await new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      );
    }
  });

  it("measures itself at most once per axis when it is created, not once per input", () => {
    const measure = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect");
    try {
      panel_with(
        {},
        { x: 5, y: 5, width: 10, height: 6, anchor: CompAnchor.CENTER },
      );
      expect(measure.mock.calls.length).toBeLessThanOrEqual(2);
    } finally {
      measure.mockRestore();
    }
  });

  it("does not measure itself when width and height give its size", () => {
    //Above the minimum and the title bar, which only measuring tells, so the height is known
    const options = {
      x: 20,
      y: 15,
      width: 10,
      height: 8,
      anchor: CompAnchor.BOT_RIGHT,
    };
    panel_container().size(); //The container measures itself once, that is not the panel
    const measure = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect");
    let panel: Panel;
    try {
      panel = panel_with({}, options);
      panel.set({ x: 18 });
      expect(
        measure.mock.contexts.filter((element) => element === panel),
      ).toEqual([]);
    } finally {
      measure.mockRestore();
    }
    const rect = panel.getBoundingClientRect();
    expect(px_to_rem(rect.right)).toBeCloseTo(18);
    expect(px_to_rem(rect.bottom)).toBeCloseTo(15);
  });

  it("has the title bar heights its size calculation uses, with and without touch mode", () => {
    const panel = panel_with();
    const height = () =>
      px_to_rem(titlebar_of(panel).getBoundingClientRect().height);
    expect(height()).toBeCloseTo(TITLEBAR_HEIGHT);
    document.documentElement.classList.add("touch");
    try {
      expect(height()).toBeCloseTo(TITLEBAR_HEIGHT_TOUCH);
    } finally {
      document.documentElement.classList.remove("touch");
    }
  });

  it("places by its minimum width when the width is below it", () => {
    const panel = panel_with(
      { min_width: 8 },
      { x: 20, y: 15, width: 5, height: 6, anchor: CompAnchor.BOT_RIGHT },
    );
    const rect = panel.getBoundingClientRect();
    expect(px_to_rem(rect.width)).toBeCloseTo(8);
    expect(px_to_rem(rect.right)).toBeCloseTo(20);
  });

  it("is centered when no position is given", () => {
    const panel = panel_with({}, { width: 10, height: 6 });
    const container = panel_container();
    expect(left_of(panel)).toBeCloseTo((container.width - 10) / 2);
    expect(top_of(panel)).toBeCloseTo((container.height - 6) / 2);
  });

  it("follows a state, and shows a position outside the container clamped without changing it", () => {
    const x = state.ok_w(5);
    const panel = panel_with({}, { x, y: 5, width: 10, height: 6 });
    expect(left_of(panel)).toBeCloseTo(5);
    x.set_ok(100000);
    expect(left_of(panel)).toBeLessThan(panel_container().width);
    expect(x.ok()).toBe(100000);
  });

  it("moves when the position is a writable state, and writes it", () => {
    const x = state.ok_w(5);
    const y = state.ok_w(5);
    const panel = panel_with({}, { x, y, width: 10, height: 6 });
    press(panel, "ArrowRight");
    press(panel, "ArrowDown");
    expect(x.ok()).toBe(6);
    expect(y.ok()).toBe(6);
    expect(left_of(panel)).toBeCloseTo(6);
  });

  it("does not move along an axis with a read only state", () => {
    const y = state.ok_w(5);
    const panel = panel_with({}, { x: state.ok(5), y, width: 10, height: 6 });
    press(panel, "ArrowRight");
    press(panel, "ArrowDown");
    expect(left_of(panel)).toBeCloseTo(5);
    expect(y.ok()).toBe(6);
  });

  it("starts at an initial position and moves from there by itself", () => {
    const panel = panel_with({}, { x: 5, y: 5, width: 10, height: 6 });
    press(panel, "ArrowRight");
    expect(left_of(panel)).toBeCloseTo(6);
  });

  it("moves by itself when no position is given", () => {
    const panel = panel_with({}, { width: 10, height: 6 });
    const left = left_of(panel);
    press(panel, "ArrowLeft");
    expect(left_of(panel)).toBeCloseTo(left - 1);
  });

  it("is laid out again when the scale changes", async () => {
    const scale = SCALE.ok();
    const panel = panel_with({}, { x: 10000, y: 5, width: 10, height: 6 });
    const left = left_of(panel);
    await SCALE.write(scale * 2);
    try {
      //The container is half as many rem wide, the clamp follows
      expect(left_of(panel)).toBeCloseTo(left - panel_container().width, 0);
    } finally {
      await SCALE.write(scale);
    }
  });
});

describe("Panel sizing", () => {
  it("has sizers where the size can be changed", () => {
    expect(sizer_of(panel_with()).className).toBe("n s e w");
    const width = state.ok_w(10);
    expect(
      sizer_of(panel_with({}, { width, height: state.ok(6) })).className,
    ).toBe("e w");
    //An initial size is where the panel starts, the user sizes it from there
    expect(sizer_of(panel_with({}, { width: 10, height: 6 })).className).toBe(
      "n s e w",
    );
  });

  it("has no sizers when not sizeable", () => {
    expect(sizer_of(panel_with({}, { sizeable: false })).className).toBe("");
  });
});

describe("Panel hiding", () => {
  const press_outside = () =>
    document.body.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true }),
    );

  it("auto_hide writes hidden when the user presses outside", () => {
    const hidden = state.ok_w(false);
    const panel = panel_with({}, { hidden, auto_hide: true });
    panel.content.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true }),
    );
    expect(hidden.ok()).toBe(false);
    press_outside();
    expect(hidden.ok()).toBe(true);
    expect(panel.classList.contains("hidden")).toBe(true);
    hidden.set_ok(false);
    expect(panel.classList.contains("hidden")).toBe(false);
  });

  it("auto_hide hides a panel with an initial hidden by itself", () => {
    const panel = panel_with({}, { hidden: false, auto_hide: true });
    press_outside();
    expect(panel.classList.contains("hidden")).toBe(true);
  });

  it("auto_hide can not hide a panel with a read only hidden", () => {
    const panel = panel_with({}, { hidden: state.ok(false), auto_hide: true });
    press_outside();
    expect(panel.classList.contains("hidden")).toBe(false);
  });

  it("auto_close closes when the user presses outside", () => {
    const panel = panel_with({}, { auto_close: true });
    press_outside();
    expect(panel.isConnected).toBe(false);
  });

  it("auto_close asks the content, and stays open when it refuses", async () => {
    const c = guarded(false);
    const panel = panel_container().panel(c, { auto_close: true });
    panels.push(panel);
    press_outside();
    await Promise.resolve();
    expect(c.asked).toBe(1);
    expect(panel.isConnected).toBe(true);
  });
});

describe("Panel title bar and modal", () => {
  /**Whether the point of the page is covered by the backdrop of a modal panel, a panel itself is not a backdrop*/
  const covered = (x: number, y: number) => {
    const hit = document.elementFromPoint(x, y);
    return (
      !!hit?.closest("composition-panelcontainer") &&
      !hit.closest("composition-panel")
    );
  };

  it("darkens the whole page with a modal, wherever the panel is placed", () => {
    panel_with({}, { modal: true, x: 20, y: 10, width: 10, height: 6 });
    expect(covered(1, 1)).toBe(true);
    expect(covered(innerWidth - 2, innerHeight - 2)).toBe(true);
  });

  it("the backdrop follows the panel, hidden, raised, to another layer and closed", () => {
    const hidden = state.ok_w(false);
    const layer = state.ok_w(0);
    const modal = panel_with(
      {},
      { modal: true, hidden, layer, x: 20, y: 10, width: 10, height: 6 },
    );
    const other = panel_with({}, { x: 0, y: 0, width: 10, height: 6 });
    //The other panel is in front, the backdrop of the modal one is behind it
    expect(document.elementFromPoint(5, 5)?.closest("composition-panel")).toBe(
      other,
    );
    modal.focus();
    expect(covered(5, 5)).toBe(true);
    hidden.set_ok(true);
    expect(covered(1, 1)).toBe(false);
    hidden.set_ok(false);
    layer.set_ok(2);
    expect(covered(innerWidth - 2, innerHeight - 2)).toBe(true);
    modal.close();
    expect(covered(1, 1)).toBe(false);
  });

  it("hides the title bar", () => {
    const titlebar = state.ok_w(true);
    const panel = panel_with({}, { titlebar });
    expect(panel.classList.contains("no-titlebar")).toBe(false);
    titlebar.set_ok(false);
    expect(panel.classList.contains("no-titlebar")).toBe(true);
  });

  it("modal adds a focus catcher, which gives the focus to the content", () => {
    const modal = state.ok_w(true);
    const panel = panel_with({}, { modal });
    expect(panel.classList.contains("modal")).toBe(true);
    (panel.children[3] as HTMLElement).focus();
    expect(document.activeElement).toBe(panel.content);
    modal.set_ok(false);
    expect(panel.children.length).toBe(3);
  });
});

describe("Panel snapping", () => {
  const W = () => panel_container().width;
  const H = () => panel_container().height;
  const rect_of = (element: Element) => {
    const rect = element.getBoundingClientRect();
    return {
      left: px_to_rem(rect.left),
      top: px_to_rem(rect.top),
      width: px_to_rem(rect.width),
      height: px_to_rem(rect.height),
    };
  };
  const expect_rect = (
    element: Element,
    left: number,
    top: number,
    width: number,
    height: number,
  ) => {
    const rect = rect_of(element);
    expect(rect.left).toBeCloseTo(left, 1);
    expect(rect.top).toBeCloseTo(top, 1);
    expect(rect.width).toBeCloseTo(width, 1);
    expect(rect.height).toBeCloseTo(height, 1);
  };
  /**Pointer events on the element at positions in rem, as the mouse*/
  const pointer = (element: Element) => {
    const target = element as HTMLElement;
    target.setPointerCapture = () => {};
    target.releasePointerCapture = () => {};
    const at = (type: string, x: number, y: number) =>
      target.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          button: 0,
          buttons: type === "pointerup" ? 0 : 1,
          pointerId: 1,
          clientX: rem_to_px(x),
          clientY: rem_to_px(y),
        }),
      );
    return {
      down: (x: number, y: number) => at("pointerdown", x, y),
      move: (x: number, y: number) => at("pointermove", x, y),
      up: (x: number, y: number) => at("pointerup", x, y),
      click: (x: number, y: number) => {
        at("pointerdown", x, y);
        at("pointerup", x, y);
      },
    };
  };
  /**Opens the menu of the element, its lines by their text, the checked ones, and a click on one*/
  const menu_of = (element: Element) => {
    element.dispatchEvent(
      new MouseEvent("contextmenu", {
        bubbles: true,
        cancelable: true,
        clientX: 10,
        clientY: 10,
      }),
    );
    const lines = () => [
      ...document.querySelectorAll<HTMLElement>(
        "contextmenu-option, contextmenu-submenu",
      ),
    ];
    const text_of = (line: Element) =>
      line.querySelector(".text")?.textContent ?? "";
    return {
      texts: () => lines().map(text_of),
      checked: () =>
        lines()
          .filter((l) => l.querySelector(".checkmark")?.textContent === "✓")
          .map(text_of),
      click: (text: string) =>
        lines()
          .find((l) => text_of(l) === text)!
          .click(),
    };
  };
  const preview = () =>
    document.querySelector<HTMLElement>(
      "composition-panelcontainer .snap-preview",
    );
  const SNAP_LINES = [
    "Left",
    "Right",
    "Top",
    "Bottom",
    "Top left",
    "Top right",
    "Bottom left",
    "Bottom right",
  ];

  afterEach(() => {
    panel_container().set({ split_x: 0.5, split_y: 0.5 });
    document.dispatchEvent(
      new KeyboardEvent("keydown", { code: "Escape", bubbles: true }),
    );
  });

  it("fills the container in full screen, and is back at its place and size when unsnapped", () => {
    const snap = state.ok_w<PanelSnap>("full");
    const panel = panel_with({}, { x: 5, y: 5, width: 10, height: 6, snap });
    expect_rect(panel, 0, 0, W(), H());
    snap.set_ok("none");
    expect_rect(panel, 5, 5, 10, 6);
  });

  it("takes its half or quarter of the container", () => {
    const snap = state.ok_w<PanelSnap>("none");
    const panel = panel_with({}, { x: 5, y: 5, width: 10, height: 6, snap });
    const [w, h] = [W(), H()];
    const cases: [PanelSnap, number, number, number, number][] = [
      ["left", 0, 0, w / 2, h],
      ["right", w / 2, 0, w / 2, h],
      ["top", 0, 0, w, h / 2],
      ["bottom", 0, h / 2, w, h / 2],
      ["top_left", 0, 0, w / 2, h / 2],
      ["top_right", w / 2, 0, w / 2, h / 2],
      ["bottom_left", 0, h / 2, w / 2, h / 2],
      ["bottom_right", w / 2, h / 2, w / 2, h / 2],
    ];
    for (const [value, ...rect] of cases) {
      snap.set_ok(value);
      expect_rect(panel, ...rect);
    }
  });

  it("is placed by the split lines of the container, which stay away from its sides", () => {
    const split_x = state.ok_w(0.25);
    panel_container().set({ split_x, split_y: 0.75 });
    const panel = panel_with({}, { snap: "bottom_right" });
    const [w, h] = [W(), H()];
    expect_rect(panel, w * 0.25, h * 0.75, w * 0.75, h * 0.25);
    split_x.set_ok(0);
    expect(rect_of(panel).left).toBeGreaterThan(2);
    split_x.set_ok(1);
    expect(rect_of(panel).width).toBeGreaterThan(2);
  });

  it("ignores the minimum size of its content while snapped", () => {
    const panel = panel_with(
      { min_width: 1000, min_height: 1000 },
      { snap: "top_left" },
    );
    expect_rect(panel, 0, 0, W() / 2, H() / 2);
  });

  it("snaps from the menu of its title bar, Full screen and the Snap submenu with the current one checked, chosen again it is unsnapped", () => {
    const snap = state.ok_w<PanelSnap>("none");
    const panel = panel_with({}, { snap });
    let menu = menu_of(titlebar_of(panel));
    expect(menu.texts()).toEqual(["Full screen", "Snap", "Open in window"]);
    menu.click("Full screen");
    expect(snap.ok()).toBe("full");
    menu = menu_of(titlebar_of(panel));
    expect(menu.checked()).toEqual(["Full screen"]);
    menu.click("Snap");
    expect(menu.texts().filter((t) => SNAP_LINES.includes(t))).toEqual(SNAP_LINES);
    menu.click("Top right");
    expect(snap.ok()).toBe("top_right");
    menu = menu_of(titlebar_of(panel));
    menu.click("Snap");
    expect(menu.checked()).toEqual(["Top right"]);
    menu.click("Top right");
    expect(snap.ok()).toBe("none");
    menu = menu_of(titlebar_of(panel));
    menu.click("Full screen");
    menu = menu_of(titlebar_of(panel));
    menu.click("Full screen");
    expect(snap.ok()).toBe("none");
  });

  it("toggles full screen with a double click on its title bar", () => {
    const snap = state.ok_w<PanelSnap>("left");
    const panel = panel_with({}, { x: 5, y: 5, width: 10, height: 6, snap });
    const titlebar = pointer(titlebar_of(panel));
    titlebar.click(1, 0.5);
    titlebar.click(1, 0.5);
    expect(snap.ok()).toBe("full");
    titlebar.click(1, 0.5);
    titlebar.click(1, 0.5);
    expect(snap.ok()).toBe("none");
    //Two clicks far apart are not a double click
    titlebar.click(8, 5.5);
    titlebar.click(12, 5.5);
    expect(snap.ok()).toBe("none");
  });

  it("can not be snapped when it can not be moved or sized, or has no title bar", () => {
    const locked: PanelOptions[] = [
      { x: state.ok(5) },
      { y: state.ok(5) },
      { width: state.ok(10) },
      { height: state.ok(6) },
      { sizeable: false },
      { snap: state.ok("none") },
    ];
    for (const options of locked) {
      const panel = panel_with(
        {},
        { x: 5, y: 5, width: 10, height: 6, ...options },
      );
      const menu = menu_of(titlebar_of(panel));
      expect(menu.texts()).not.toContain("Full screen");
      expect(menu.texts()).not.toContain("Snap");
      const titlebar = pointer(titlebar_of(panel));
      titlebar.click(6, 5.5);
      titlebar.click(6, 5.5);
      expect(rect_of(panel).width).toBeCloseTo(10, 1);
      document.dispatchEvent(
        new KeyboardEvent("keydown", { code: "Escape", bubbles: true }),
      );
    }
    const titlebar = state.ok_w(true);
    const panel = panel_with({}, { titlebar, snap: state.ok("full") });
    expect_rect(panel, 0, 0, W(), H());
  });

  it("has sizers only on its inner sides, on the split lines, none in full screen", () => {
    const snap = state.ok_w<PanelSnap>("left");
    const panel = panel_with({}, { snap });
    expect(sizer_of(panel).className).toBe("e");
    snap.set_ok("bottom_right");
    expect(sizer_of(panel).className).toBe("n w");
    snap.set_ok("top");
    expect(sizer_of(panel).className).toBe("s");
    snap.set_ok("full");
    expect(sizer_of(panel).className).toBe("");
    snap.set_ok("none");
    expect(sizer_of(panel).className).toBe("n s e w");
    //A read only split line can not be moved
    panel_container().set({ split_x: state.ok(0.5) });
    snap.set_ok("top_left");
    expect(sizer_of(panel).className).toBe("s");
  });

  it("moves the split line with a sizer, for all panels snapped to it", () => {
    const split_x = state.ok_w(0.5);
    panel_container().set({ split_x });
    const a = panel_with({}, { snap: "left" });
    const b = panel_with({}, { snap: "top_right" });
    const [w, h] = [W(), H()];
    const handle = pointer(sizer_of(a).querySelector(".e")!);
    handle.down(w / 2, h / 2);
    handle.move(w / 2 - 5, h / 2);
    handle.up(w / 2 - 5, h / 2);
    expect(split_x.ok()).toBeCloseTo((w / 2 - 5) / w);
    expect(rect_of(a).width).toBeCloseTo(w / 2 - 5, 1);
    expect(rect_of(b).left).toBeCloseTo(w / 2 - 5, 1);
    //The corner of a quarter moves both lines
    const corner = pointer(sizer_of(b).querySelector(".sw")!);
    corner.down(w / 2 - 5, h / 2);
    corner.move(w / 2, h / 2 + 3);
    corner.up(w / 2, h / 2 + 3);
    expect(rect_of(b).left).toBeCloseTo(w / 2, 1);
    expect(rect_of(b).height).toBeCloseTo(h / 2 + 3, 1);
  });

  it("puts the split lines back in the middle when the user snaps a panel while none is snapped", () => {
    const split_x = state.ok_w(0.3);
    panel_container().set({ split_x });
    const a = panel_with({}, { snap: "left" });
    expect(rect_of(a).width).toBeCloseTo(W() * 0.3, 1);
    const b = panel_with();
    let menu = menu_of(titlebar_of(b));
    menu.click("Snap");
    menu.click("Right");
    expect(split_x.ok()).toBe(0.3);
    expect(rect_of(b).left).toBeCloseTo(W() * 0.3, 1);
    a.close();
    b.close();
    const c = panel_with();
    menu = menu_of(titlebar_of(c));
    menu.click("Snap");
    menu.click("Left");
    expect(split_x.ok()).toBe(0.5);
  });

  it("stays snapped when dragged a short way by its title bar, then is unsnapped under the pointer at its own size", () => {
    const snap = state.ok_w<PanelSnap>("full");
    const panel = panel_with({}, { x: 5, y: 5, width: 10, height: 6, snap });
    const titlebar = pointer(titlebar_of(panel));
    const w = W();
    titlebar.down(w * 0.75, 0.5);
    titlebar.move(w * 0.75 + 0.5, 0.5);
    expect(snap.ok()).toBe("full");
    expect_rect(panel, 0, 0, w, H());
    titlebar.move(w * 0.75, 6);
    expect(snap.ok()).toBe("none");
    //At the same spot of the title bar, three quarters along it
    expect_rect(panel, w * 0.75 - 7.5, 5.5, 10, 6);
    titlebar.move(w * 0.75 + 1, 7);
    titlebar.up(w * 0.75 + 1, 7);
    expect_rect(panel, w * 0.75 - 6.5, 6.5, 10, 6);
  });

  it("shows where it snaps when dragged to an edge, snaps there when let go, and keeps its place from before the drag", () => {
    const [w, h] = [W(), H()];
    const cases: [number, number, PanelSnap, number, number, number, number][] =
      [
        [0, h / 2, "left", 0, 0, w / 2, h],
        [w, h / 2, "right", w / 2, 0, w / 2, h],
        [w / 2, 0, "full", 0, 0, w, h],
        [w / 2, h, "bottom", 0, h / 2, w, h / 2],
        [0, 0, "top_left", 0, 0, w / 2, h / 2],
        [0, 2, "top_left", 0, 0, w / 2, h / 2],
        [2, 0, "top_left", 0, 0, w / 2, h / 2],
        [w, 0, "top_right", w / 2, 0, w / 2, h / 2],
        [0, h, "bottom_left", 0, h / 2, w / 2, h / 2],
        [w, h, "bottom_right", w / 2, h / 2, w / 2, h / 2],
      ];
    for (const [px, py, value, ...area] of cases) {
      const x = state.ok_w(10);
      const y = state.ok_w(10);
      const snap = state.ok_w<PanelSnap>("none");
      const panel = panel_with({}, { x, y, width: 10, height: 6, snap });
      const titlebar = pointer(titlebar_of(panel));
      titlebar.down(15, 10.5);
      titlebar.move(px, py);
      expect(preview()?.hidden).toBe(false);
      expect_rect(preview()!, ...area);
      titlebar.up(px, py);
      expect(snap.ok()).toBe(value);
      expect([x.ok(), y.ok()]).toEqual([10, 10]);
      expect(preview()?.hidden ?? true).toBe(true);
      expect_rect(panel, ...area);
      panel.close();
    }
  });

  it("does not snap when dragged away from the edge before it is let go", () => {
    const snap = state.ok_w<PanelSnap>("none");
    const panel = panel_with({}, { x: 10, y: 10, width: 10, height: 6, snap });
    const titlebar = pointer(titlebar_of(panel));
    titlebar.down(15, 10.5);
    titlebar.move(0, H() / 2);
    titlebar.move(8, H() / 2);
    expect(preview()?.hidden ?? true).toBe(true);
    titlebar.up(8, H() / 2);
    expect(snap.ok()).toBe("none");
    expect(rect_of(panel).left).toBeCloseTo(3, 1);
  });

  it("does not snap when dragged to an edge when it can not be snapped", () => {
    const panel = panel_with(
      {},
      { x: 10, y: 10, width: state.ok(10), height: 6 },
    );
    const titlebar = pointer(titlebar_of(panel));
    titlebar.down(15, 10.5);
    titlebar.move(0, H() / 2);
    expect(preview()?.hidden ?? true).toBe(true);
    titlebar.up(0, H() / 2);
    expect(rect_of(panel).width).toBeCloseTo(10, 1);
  });
});
