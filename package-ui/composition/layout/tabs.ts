import { CREATE, define_element, input_key, type InputOptions } from "#base";
import ctm from "#context_menu";
import { px_to_rem } from "#theme";
import type { Result } from "@chocbite/ts-lib/result";
import state, {
  type StateArrayRead,
  type StateOrValRES,
  type StateRES,
} from "@chocbite/ts-lib/state";
import { ContentBase } from "../content";
import { TITLEBAR_HEIGHT_TOUCH } from "../panel";
import { clamp } from "../shared";
import type { LayoutTabsSide } from "./tree";
import {
  as_any_state,
  BAR_MIN_WIDTH,
  collect,
  MIN_HEIGHT,
  MIN_WIDTH,
  own,
  SIDE_BAR_WIDTH,
  value_or,
  writable,
  write_if,
} from "./common";
import { can_leave } from "./actions";
import { type LayoutNodeOptions, NodeElement } from "./node";
import { group_lines, type LayoutTab, tab_of } from "./tab";
import "./tabs.scss";

//      _______       ____   _____
//     |__   __|/\   |  _ \ / ____|
//        | |  /  \  | |_) | (___
//        | | / /\ \ |  _ < \___ \
//        | |/ ____ \| |_) |____) |
//        |_/_/    \_\____/|_____/
/**Inputs of a tab group, the user changes each of them,
 * a state that does not write synchronously is read only to the layout, the user then can not change it*/
const GROUP = {
  /**Contents shown as tabs, in order, the user moves tabs in and out, a read only state keeps them in the group*/
  content: input_key<StateOrValRES<ContentBase[]>>(),
  /**Content of the shown tab, the first tab is shown when it is not among the tabs*/
  active: input_key<StateOrValRES<ContentBase | undefined>>(),
  /**Side the tabs are on, the user changes it from the menu of a tab, not given the group follows the tabs_side of its layout*/
  side: input_key<StateOrValRES<LayoutTabsSide>>(),
  /**Whether the tabs show only their icon, the user changes it from the menu of a tab, not given the group follows the tabs_compact of its layout*/
  compact: input_key<StateOrValRES<boolean>>(),
  /**Width in rem of the tab bar at the left or right side, the user sizes it by dragging its inner edge, dragged below its smallest width
   * the bar becomes compact, and dragged out again it opens, the width is kept while compact.
   * Not given the group follows the tabs_width of its layout until the user sizes it*/
  bar_width: input_key<StateOrValRES<number>>(),
};

/**The side, compact and bar width of a group outside a layout without values of its own*/
const TOP = state.ok<LayoutTabsSide>("top");
const NOT_COMPACT = state.ok(false);
const SIDE_WIDTH = state.ok(SIDE_BAR_WIDTH);
export type LayoutTabsOptions = LayoutNodeOptions & InputOptions<typeof GROUP>;

/**A tab bar and the content of the shown tab, the other contents are not in the document*/
class LayoutTabs extends NodeElement {
  static element_name() {
    return "layouttabs";
  }

  readonly bar = this.appendChild(document.createElement("div"));
  readonly body = this.appendChild(document.createElement("div"));
  /**On the line between the tab bar at the left or right and the content, sizes the bar*/
  readonly #bar_sizer = this.insertBefore(
    document.createElement("div"),
    this.body,
  );
  /**Tabs in order, a tab moved to another group is no longer a child of the bar*/
  #tabs: LayoutTab[] = [];
  #side: LayoutTabsSide = "top";
  #compact = false;
  #bar_width = SIDE_BAR_WIDTH;
  /**The side, compact and bar width shown, the inputs of the group, or the defaults of its layout without them*/
  readonly #side_shown = as_any_state<LayoutTabsSide>("top").proxy_map(
    (side) => side,
  );
  readonly #compact_shown = as_any_state(false).proxy_map((compact) => compact);
  readonly #width_shown = as_any_state(SIDE_BAR_WIDTH).proxy_map((w) => w);
  /**Content whose title and icon are shown*/
  #shown?: ContentBase;
  /**The active state as saved, null without an active content, as JSON has no undefined*/
  readonly #active_saved = as_any_state<ContentBase | undefined>(
    undefined,
  ).proxy_map((active) => active ?? null);
  /**Closable when the tabs can be changed and every content can be closed*/
  readonly closable = collect(
    (contents) =>
      writable(this.content_state()) &&
      contents.length > 0 &&
      contents.every((c) => value_or(c, false)),
  );
  /**The biggest content, and the bar beside it at the left or right side, or above or below it*/
  readonly min_width = collect(([side, compact, bar_width, ...contents]) => {
    const width = biggest(contents, MIN_WIDTH);
    if (!at_side(side)) return width;
    return (
      width +
      (value_or(compact, false)
        ? TITLEBAR_HEIGHT_TOUCH
        : value_or<number>(bar_width, SIDE_BAR_WIDTH))
    );
  });
  readonly min_height = collect(([side, ...contents]) => {
    const height = biggest(contents, MIN_HEIGHT);
    return at_side(side) ? height : height + TITLEBAR_HEIGHT_TOUCH;
  });

  constructor() {
    super();
    this.bar.className = "bar";
    this.body.className = "body";
    this.#bar_sizer.className = "bar-sizer";
    this.#bar_sizer.onpointerdown = (e) => this.#size_bar(e);
    //The empty space of the bar, the tabs have menus of their own
    ctm.attach(
      this.bar,
      ctm.combine(() => group_lines(this)),
    );
    this.classList.add("side-top");
    this.attach_state(this.#side_shown, (side) => {
      this.classList.remove("side-" + this.#side);
      this.#side = value_or(side, "top");
      this.classList.add("side-" + this.#side);
      this.#show_bar();
    });
    this.attach_state(this.#compact_shown, (compact) => {
      this.#compact = value_or(compact, false);
      this.classList.toggle("compact", this.#compact);
      this.#show_bar();
    });
    this.attach_state(this.#width_shown, (width) => {
      this.#bar_width = value_or(width, SIDE_BAR_WIDTH);
      this.#show_bar();
    });
  }

  /**In a layout, a side or compact not given follows the defaults of the layout*/
  protected connectedCallback(): void {
    super.connectedCallback();
    const layout = this.layout();
    if (!this.side_state())
      this.#side_shown.set_state(layout?.tabs_side_state() ?? TOP);
    if (!this.compact_state())
      this.#compact_shown.set_state(
        layout?.tabs_compact_state() ?? NOT_COMPACT,
      );
    if (!this.bar_width_state())
      this.#width_shown.set_state(layout?.tabs_width_state() ?? SIDE_WIDTH);
  }

  [CREATE](options: LayoutTabsOptions): void {
    super[CREATE](options);
    this.set({
      content: options.content === undefined ? [] : undefined,
      //undefined is no input, so the default is a state
      active:
        options.active === undefined
          ? state.ok_w<ContentBase | undefined>(undefined)
          : undefined,
    });
  }

  set(options: LayoutTabsOptions): this {
    super.set(options);
    this.set_input(GROUP.content, own(options.content), (contents) =>
      this.#apply(contents.ok ? contents.value : []),
    );
    this.set_input(GROUP.active, own(options.active), () =>
      this.#show_active(),
    );
    if (options.active !== undefined)
      this.#active_saved.set_state(this.active_state());
    //Shown through the shown states, the inputs are only kept
    this.set_input(GROUP.side, own(options.side), () => {});
    this.set_input(GROUP.compact, own(options.compact), () => {});
    this.set_input(GROUP.bar_width, own(options.bar_width), () => {});
    const side = this.side_state();
    if (options.side !== undefined && side) this.#side_shown.set_state(side);
    const compact = this.compact_state();
    if (options.compact !== undefined && compact)
      this.#compact_shown.set_state(compact);
    const bar_width = this.bar_width_state();
    if (options.bar_width !== undefined && bar_width)
      this.#width_shown.set_state(bar_width);
    this.#show_bar();
    if (options.content) this.#collect();
    this.save_inputs();
    return this;
  }

  /**The states of the inputs, internal to this module*/
  content_state(): StateRES<ContentBase[]> {
    return this.input_state(GROUP.content)!;
  }
  active_state(): StateRES<ContentBase | undefined> {
    return this.input_state(GROUP.active)!;
  }
  /**The side and compact of the group itself, undefined when it follows its layout, internal to this module*/
  side_state(): StateRES<LayoutTabsSide> | undefined {
    return this.input_state(GROUP.side);
  }
  compact_state(): StateRES<boolean> | undefined {
    return this.input_state(GROUP.compact);
  }
  /**The bar width of the group itself, undefined when it follows its layout, internal to this module*/
  bar_width_state(): StateRES<number> | undefined {
    return this.input_state(GROUP.bar_width);
  }
  /**The side and compact shown, of the group itself or of its layout, internal to this module*/
  shown_side(): LayoutTabsSide {
    return this.#side;
  }
  shown_compact(): boolean {
    return this.#compact;
  }
  /**The contents as the state gives them, internal to this module*/
  contents(): readonly ContentBase[] {
    return value_or(this.content_state().get(), []);
  }
  /**The content of the shown tab as the state gives it, internal to this module*/
  active(): ContentBase | undefined {
    return value_or(this.active_state().get(), undefined);
  }

  /**The states of its inputs, a side, compact and bar width it follows from its layout are not saved, it follows them again*/
  protected saved_inputs() {
    const side = this.side_state();
    const compact = this.compact_state();
    const bar_width = this.bar_width_state();
    return {
      content: this.content_state(),
      active: this.#active_saved,
      size: this.size_state(),
      ...(side && { side }),
      ...(compact && { compact }),
      ...(bar_width && { bar_width }),
    };
  }

  /**Whether the tabs are above each other, at the left or right side*/
  get vertical(): boolean {
    return this.#side === "left" || this.#side === "right";
  }

  //      ____          _____     __          _______ _____ _______ _    _
  //     |  _ \   /\   |  __ \    \ \        / /_   _|  __ \__   __| |  | |
  //     | |_) | /  \  | |__) |    \ \  /\  / /  | | | |  | | | |  | |__| |
  //     |  _ < / /\ \ |  _  /      \ \/  \/ /   | | | |  | | | |  |  __  |
  //     | |_) / ____ \| | \ \       \  /\  /   _| |_| |__| | | |  | |  | |
  //     |____/_/    \_\_|  \_\       \/  \/   |_____|_____/  |_|  |_|  |_|
  /**The width of a tab bar at the left or right, a compact one is as wide as a tab is high, and whether the user can size it,
   * not with a read only width, or a read only compact of true*/
  #show_bar(): void {
    const sized = this.vertical && !this.#compact;
    this.bar.style.width = sized ? this.#bar_width + "rem" : "";
    const width = this.bar_width_state();
    const compact = this.compact_state();
    this.classList.toggle(
      "bar-sizable",
      this.vertical &&
        (!width || writable(width)) &&
        !(this.#compact && compact && !writable(compact)),
    );
  }

  /**Sizes the tab bar at the left or right from its inner edge, it stops at its smallest width, dragged past half of that it becomes compact
   * with the width from before the drag kept, and a compact bar dragged out past that opens at its smallest width.
   * It is not made wider than leaves the content its smallest width*/
  #size_bar(e: PointerEvent): void {
    if (e.button !== 0 || !this.classList.contains("bar-sizable")) return;
    e.preventDefault();
    e.stopPropagation();
    const sizer = this.#bar_sizer;
    sizer.setPointerCapture(e.pointerId);
    sizer.classList.add("active");
    const right = this.#side === "right";
    const start = px_to_rem(this.bar.getBoundingClientRect().width);
    const kept = this.#bar_width;
    const compact = this.compact_state();
    const can_compact = !compact || writable(compact);
    const content =
      this.shown_min_width -
      (this.#compact ? TITLEBAR_HEIGHT_TOUCH : this.#bar_width);
    const most = Math.max(
      BAR_MIN_WIDTH,
      px_to_rem(this.getBoundingClientRect().width) - content,
    );
    sizer.onpointermove = (ev) => {
      const moved = px_to_rem(ev.clientX - e.clientX);
      const wanted = start + (right ? -moved : moved);
      if (can_compact && wanted < BAR_MIN_WIDTH / 2) {
        this.#write_bar_width(kept);
        this.#write_compact(true);
      } else {
        this.#write_compact(false);
        this.#write_bar_width(clamp(wanted, BAR_MIN_WIDTH, most));
      }
    };
    sizer.onpointerup = (ev) => {
      sizer.releasePointerCapture(ev.pointerId);
      sizer.classList.remove("active");
      sizer.onpointermove = null;
      sizer.onpointerup = null;
    };
  }

  /**Writes the bar width, a group following its layout gets a width of its own*/
  #write_bar_width(width: number): void {
    if (width === this.#bar_width) return;
    const own = this.bar_width_state();
    if (own) write_if(own, width);
    else this.set({ bar_width: width });
  }

  /**Writes compact, a group following its layout gets a compact of its own*/
  #write_compact(compact: boolean): void {
    if (compact === this.#compact) return;
    const own = this.compact_state();
    if (own) write_if(own, compact);
    else this.set({ compact });
  }

  /**Applies only the changes the array write carries*/
  #apply(contents: StateArrayRead<ContentBase>): void {
    for (const change of state.a.read(contents)) {
      switch (change.type) {
        case "fresh":
          this.#remove(0, this.#tabs.length);
          this.#insert(0, change.items);
          break;
        case "added":
          this.#insert(change.index, change.items);
          break;
        case "removed":
          this.#remove(change.index, change.items.length);
          break;
        case "changed":
          this.#remove(change.index, change.items.length);
          this.#insert(change.index, change.items);
          break;
        case "moved": {
          const moved = this.#tabs.splice(
            change.from_index,
            change.items.length,
          );
          this.#tabs.splice(change.to_index, 0, ...moved);
          const ref = this.#tabs[change.to_index + moved.length] ?? null;
          for (const tab of moved) this.bar.insertBefore(tab, ref);
        }
      }
    }
    this.#show_active();
    this.#collect();
    //Close buttons are hidden when the tabs can not leave, like the last tab of a group in a read only split
    this.show_locked();
  }

  /**Whether its tabs can be closed, they can leave the group, the last tab of a group in a read only split,
   * or of a layout whose owner keeps it, can not*/
  can_close(): boolean {
    const layout = this.layout();
    return layout ? can_leave(layout, this) : writable(this.content_state());
  }

  /**Hides the close buttons when the tabs can not leave*/
  show_locked(): void {
    this.classList.toggle("locked", !this.can_close());
  }

  /**Collects from the contents again*/
  #collect(): void {
    const contents = this.#tabs.map((t) => t.content);
    this.closable.set_states(
      ...contents.map((c) => as_any_state(c.content_closable)),
    );
    this.min_width.set_states(
      this.#side_shown,
      this.#compact_shown,
      this.#width_shown,
      ...contents.map((c) => as_any_state(c.content_min_width)),
    );
    this.min_height.set_states(
      this.#side_shown,
      ...contents.map((c) => as_any_state(c.content_min_height)),
    );
  }

  #insert(index: number, contents: readonly ContentBase[]): void {
    const tabs = contents.map(tab_of);
    const ref = this.#tabs[index] ?? null;
    for (const tab of tabs) this.bar.insertBefore(tab, ref);
    this.#tabs.splice(index, 0, ...tabs);
  }

  #remove(index: number, count: number): void {
    for (const tab of this.#tabs.splice(index, count)) {
      //A tab already moved to another group stays there
      if (tab.parentElement !== this.bar) continue;
      tab.remove();
      tab.set_selected(false);
      if (tab.content.parentElement === this.body) tab.content.remove();
    }
  }

  /**Shows the content of the active tab, the first tab when the active content is not a tab here*/
  #show_active(): void {
    const active = this.active();
    const shown = this.#tabs.find((t) => t.content === active) ?? this.#tabs[0];
    for (const tab of this.#tabs) tab.set_selected(tab === shown);
    if (!shown) this.body.replaceChildren();
    else if (this.body.firstChild !== shown.content)
      this.body.replaceChildren(shown.content);
    const content = shown?.content;
    if (content === this.#shown) return;
    this.#shown = content;
    this.shown_title.set_state(
      as_any_state(content ? content.content_title : ""),
    );
    this.shown_icon.set_state(as_any_state(content?.content_icon));
  }
}
define_element(LayoutTabs);

export type { LayoutTabs };

/**Creates a tab group, its contents shown as tabs*/
export function layout_tabs(options: LayoutTabsOptions = {}): LayoutTabs {
  return LayoutTabs.create(options);
}

/**Whether the element is a tab group*/
export const is_tabs = (element: unknown): element is LayoutTabs =>
  element instanceof LayoutTabs;

const at_side = (side: Result<any, unknown>) => {
  const at = value_or<LayoutTabsSide>(side, "top");
  return at === "left" || at === "right";
};
const biggest = (contents: Result<any, unknown>[], least: number) =>
  Math.max(least, ...contents.map((c) => value_or<number>(c, 0)));
