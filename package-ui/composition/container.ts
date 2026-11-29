import {
  Base,
  define_element,
  input_key,
  type BaseOptions,
  type InputOptions,
} from "#base";
import { DOCUMENT_HANDLER } from "#document";
import { state_ui } from "#state_ui";
import { px_to_rem, SCALE } from "#theme";
import type { StateOrVal, StateOrValROS } from "@chocbite/ts-lib/state";
import type { ContentBase } from "./content";
import "./container.scss";
import {
  HOST_ADOPT,
  HOST_CAN_SPLIT,
  HOST_LAYER,
  HOST_RAISE,
  HOST_REMOVE,
  HOST_SNAPPED,
  HOST_SPLIT,
  HOST_SPLITS,
  Panel,
  PANEL_ADDED,
  PANEL_LAYER,
  PANEL_MOVE,
  PANEL_PLACE,
  PANEL_SNAPPED,
  type PanelHost,
  type PanelOptions,
  type SplitAxis,
} from "./panel";

/**Internal input, the scale changes the size of the container in rem*/
const SCALE_KEY = input_key<StateOrValROS<number>>();

/**Inputs of the panel container*/
const CONTAINER = {
  /**Where the upright line dividing the panels snapped left and right is, as a part of the width from the left, 0.5 when not given,
   * kept a little away from the sides. An initial value is where it starts, the user moves it by sizing a snapped panel,
   * a writable state is written when the user moves it, a read only state can not be moved.
   * It goes back to the middle when the user snaps a panel while no panel is snapped to the edges, see the snap of a panel*/
  split_x: input_key<StateOrValROS<number>>(),
  /**Where the level line dividing the panels snapped top and bottom is, as a part of the height from the top, works like split_x*/
  split_y: input_key<StateOrValROS<number>>(),
};
export type PanelContainerOptions = BaseOptions &
  InputOptions<typeof CONTAINER>;
const SPLIT_KEYS = { x: CONTAINER.split_x, y: CONTAINER.split_y };

/**Layer over the whole page that panels float in, one per document*/
class PanelContainer extends Base implements PanelHost {
  static element_name() {
    return "panelcontainer";
  }
  static element_name_space() {
    return "composition";
  }

  #layers = new Map<number, HTMLDivElement>();
  #panels = new Set<Panel>();
  #raised = 0;
  #active?: Panel;
  /**Values of the split inputs, the container owns them until they are given*/
  #splits: Record<SplitAxis, number> = { x: 0.5, y: 0.5 };

  readonly #size = state_ui.size(this);

  constructor() {
    super();
    //Panels are placed again when the container changes size, a function can only be attached once per element, so one per state
    this.attach_state(this.#size.width, () => this.#layout());
    this.attach_state(this.#size.height, () => this.#layout());
    this.set_input(SCALE_KEY, SCALE, () => this.#layout());
  }

  set(options: PanelContainerOptions): this {
    super.set(options);
    for (const axis of ["x", "y"] as const)
      this.set_input(SPLIT_KEYS[axis], options[`split_${axis}`], (at) => {
        this.#splits[axis] = at.ok ? at.value : 0.5;
        this.#layout();
      });
    return this;
  }

  /**Width in rem*/
  get width(): number {
    return this.size().width;
  }
  /**Height in rem*/
  get height(): number {
    return this.size().height;
  }
  /**Width and height in rem, from the observed size, measured when not observed yet*/
  size(): { width: number; height: number } {
    let width = this.#size.width.ok();
    let height = this.#size.height.ok();
    //The container covers the page, 0 means the observer has not measured it yet
    if (width === 0 || height === 0)
      ({ width, height } = this.getBoundingClientRect());
    return { width: px_to_rem(width), height: px_to_rem(height) };
  }
  /**Panel the user worked in last*/
  get active_panel(): Panel | undefined {
    return this.#active;
  }

  /**Creates a panel showing the content in this container
   * The title, icon, close button and minimum size come from the content, see content*/
  panel(content: ContentBase, options: PanelOptions = {}): Panel {
    const panel = Panel.create(options, content, this);
    this.#panels.add(panel);
    panel[PANEL_ADDED]();
    return panel;
  }

  #layout(): void {
    for (const panel of this.#panels) panel[PANEL_PLACE]();
  }

  [HOST_LAYER](panel: Panel, layer: number): void {
    let box = this.#layers.get(layer);
    if (!box) {
      box = document.createElement("div");
      box.style.zIndex = String(layer);
      this.#layers.set(layer, box);
      //Layers in order, so the DOM order matches what is shown
      const above = [...this.#layers].filter(([l]) => l > layer);
      const next = above.sort(([a], [b]) => a - b)[0]?.[1];
      this.insertBefore(box, next ?? null);
    }
    //Moving an element reconnects it, which applies its states again
    if (panel.parentElement !== box) box.appendChild(panel);
  }

  [HOST_RAISE](panel: Panel): void {
    this.#active = panel;
    panel.style.zIndex = String(++this.#raised);
  }

  [HOST_REMOVE](panel: Panel): void {
    this.#panels.delete(panel);
    if (this.#active === panel) this.#active = undefined;
  }

  [HOST_SPLITS](): Record<SplitAxis, number> {
    return { ...this.#splits };
  }

  [HOST_CAN_SPLIT](axis: SplitAxis): boolean {
    const given = this.input_state(SPLIT_KEYS[axis]);
    return given === undefined || given.writable;
  }

  [HOST_SPLIT](axis: SplitAxis, at: number): void {
    const given = this.input_state(SPLIT_KEYS[axis]);
    if (given) {
      if (given.writable) void given.write?.(at);
    } else if (this.#splits[axis] !== at) {
      this.#splits[axis] = at;
      this.#layout();
    }
  }

  [HOST_SNAPPED](panel: Panel): boolean {
    for (const other of this.#panels)
      if (other !== panel && other[PANEL_SNAPPED]()) return true;
    return false;
  }

  [HOST_ADOPT](from: Document, dx: number, dy: number): void {
    const other = CONTAINERS.get(from);
    if (!other || other === this) return;
    for (const panel of other.#panels) {
      this.#panels.add(panel);
      panel[PANEL_MOVE](this, dx, dy);
    }
  }
}
define_element(PanelContainer);

export type { PanelContainer };

const CONTAINERS = new WeakMap<Document, PanelContainer>();
//The container is taken out of a document whose page goes away, the browser takes the event listeners off what is left in it,
//it goes into the new document of the window, like a refreshed window, or gives its panels to the main document when it closes
DOCUMENT_HANDLER.events.on("leaving", (e) => {
  const container = CONTAINERS.get(e.data);
  if (container)
    DOCUMENT_HANDLER.main.createDocumentFragment().append(container);
});
DOCUMENT_HANDLER.events.on("replaced", ({ data: { from, to } }) => {
  const container = CONTAINERS.get(from);
  if (!container) return;
  const there = CONTAINERS.get(to);
  if (there) return there[HOST_ADOPT](from, 0, 0);
  CONTAINERS.delete(from);
  CONTAINERS.set(to, container);
  to.documentElement.appendChild(container);
});
//The panels of a document that goes away, like a window that closed, go to the main document, so none of them closes
DOCUMENT_HANDLER.events.on("removed", (e) => {
  panel_container()[HOST_ADOPT](e.data, 0, 0);
  CONTAINERS.get(e.data)?.remove();
  CONTAINERS.delete(e.data);
});

/**The panel container of the document the given node is in, the main document by default
 * The container is made the first time it is asked for*/
export function panel_container(
  owner: Node = DOCUMENT_HANDLER.main,
): PanelContainer {
  const doc = owner.ownerDocument ?? (owner as Document);
  let container = CONTAINERS.get(doc);
  if (!container) {
    container = PanelContainer.create();
    doc.documentElement.appendChild(container);
    CONTAINERS.set(doc, container);
  }
  return container;
}

/**Creates a panel showing the content, in the main document
 * Use panel_container(element).panel for another document*/
export function panel(content: ContentBase, options: PanelOptions = {}): Panel {
  return panel_container().panel(content, options);
}

/**Layer of the panel the node is in, the nearest one around it, the state the panel was given or its value, 0 when it is not in a panel
 * A panel opened from the node with that layer comes above the panel the node is in, and follows it to another layer*/
export function panel_layer(node: Node): StateOrVal<number> {
  for (let at: Node | null = node; at; at = at.parentNode)
    if (at instanceof Panel) return at[PANEL_LAYER]();
  return 0;
}
