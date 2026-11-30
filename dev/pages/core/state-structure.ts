import state, {
  type State,
  type StateStructureSub,
} from "@chocbite/ts-lib/state";
import { box, controls, row, section } from "../../helpers";

/**Adds a monospace log to the parent, returns a function writing a line to it*/
function log_box(parent: HTMLElement, label: string) {
  const log = box(parent, label, {
    width: "26rem",
    height: "14rem",
    overflow: "auto",
    border: "1px solid gray",
    padding: "0.4rem",
    fontFamily: "monospace",
    fontSize: "0.8rem",
    whiteSpace: "pre",
  });
  const write = (text: string) => {
    log.appendChild(document.createElement("div")).textContent = text;
    log.scrollTop = log.scrollHeight;
  };
  write.clear = () => log.replaceChildren();
  return write;
}

/**A structure subscriber writing the path, value and kind of state to a log*/
function logger(write: (text: string) => void): StateStructureSub {
  return (path, value, changed) =>
    write(
      `${JSON.stringify(path)} ${value.ok ? JSON.stringify(value.value)?.slice(0, 40) : "error"}` +
        (changed.writable ? "" : " (read only)"),
    );
}

interface Widget {
  name: string;
  options: { x: State<number>; y: number };
}

const make_x = () => state.ok_w(0);
type X = ReturnType<typeof make_x>;

let made = 0;
function widget(): { widget: Widget; x: X } {
  const x = make_x();
  return { widget: { name: "w" + made++, options: { x: x.state, y: 1 } }, x };
}

//##################################################################################################################################################
{
  const sec = section(
    "Paths of a page of widgets",
    "A page holds a list state of widgets, each with a state in its options. Every button should log one line: a widget change logs the path to its x with its current index, " +
      'a list change logs ["widgets"]. After adding at the front, the paths of the later widgets go one up. After removing or replacing, ' +
      "the widgets no longer in the list should show 0 subscriptions",
  );
  const r = row(sec);
  const write = log_box(r, "sub_structure on the page");
  const counts = log_box(r, "subscriptions of each x");
  const all: { widget: Widget; x: X }[] = [widget(), widget(), widget()];
  const widgets = state.ok_w<Widget[]>(all.map((w) => w.widget));
  const page = state.ok({ width: 800, widgets: widgets.state });
  page.sub_structure(logger(write));
  const show_counts = () => {
    counts.clear();
    for (const w of all)
      counts(
        `${w.widget.name}: ${w.x.amount()}${widgets.ok().includes(w.widget) ? "" : " (not in list)"}`,
      );
  };
  show_counts();
  const in_list = () =>
    widgets.ok().map((w) => all.find((a) => a.widget === w)!);
  controls(sec, {
    "change first x": () =>
      in_list()[0]?.x.set_ok(Math.round(Math.random() * 100)),
    "change last x": () =>
      in_list()
        .at(-1)
        ?.x.set_ok(Math.round(Math.random() * 100)),
    "add at front": () => {
      const w = widget();
      all.push(w);
      widgets.array.unshift(w.widget);
    },
    "remove first": () => widgets.array.shift(),
    "move first to end": () => widgets.array.move(0, widgets.ok().length - 1),
    "replace list, keeping the last": () =>
      widgets.set_ok(widgets.ok().slice(-1)),
    "show subscriptions": show_counts,
    "clear log": () => write.clear(),
  });
}

//##################################################################################################################################################
{
  const sec = section(
    "A state in two places, and two subscriptions sharing states",
    "a is in the tree twice, so changing it logs two lines in the left log, one per path. The right log subscribes on the inner state only and logs paths from there. " +
      "a and inner should show 1 subscription each however many subscriptions there are. After unsubscribing the page, the right log keeps working and inner still shows 1",
  );
  const r = row(sec);
  const outer_log = log_box(r, "sub_structure on the root");
  const inner_log = log_box(r, "sub_structure on inner");
  const a = state.ok_w(1);
  const inner = state.ok_w({ a: a.state, list: [a.state] });
  const root = state.ok({ inner: inner.state });
  const outer = logger(outer_log);
  root.sub_structure(outer);
  inner.sub_structure(logger(inner_log));
  controls(sec, {
    "change a": () => a.set_ok(a.ok() + 1),
    "count subscriptions": () =>
      inner_log(
        `subscriptions: a ${a.amount()}, inner ${inner.amount()}, root ${root.amount()}`,
      ),
    "unsubscribe the root": () => {
      if (root.amount()) root.unsub_structure(outer);
    },
  });
}

//##################################################################################################################################################
{
  const sec = section(
    "A thousand widgets",
    "Builds a list of 1000 widgets and follows it, then times a push and pop on the list and a change of one widget. A push should take a few microseconds, " +
      "not a walk of the whole list",
  );
  const r = row(sec);
  const write = log_box(r, "timing");
  controls(sec, {
    "build and time": () => {
      let t = performance.now();
      const xs = Array.from({ length: 1000 }, (_, i) => state.ok_w(i));
      const widgets = state.ok_w(
        xs.map((x) => ({ options: { x: x.state, y: 1 } })),
      );
      const page = state.ok({ widgets: widgets.state });
      let told = 0;
      const count = () => told++;
      page.sub_structure(count);
      write(`subscribe: ${(performance.now() - t).toFixed(2)} ms`);
      const extra = { options: { x: state.ok_w(0).state, y: 1 } };
      t = performance.now();
      for (let i = 0; i < 1000; i++) {
        widgets.array.push(extra);
        widgets.array.pop();
      }
      write(
        `push+pop: ${(((performance.now() - t) / 1000) * 1000).toFixed(2)} µs each`,
      );
      t = performance.now();
      for (let i = 0; i < 10000; i++) xs[500]!.set_ok(i + 1000);
      write(
        `change one widget: ${(((performance.now() - t) / 10000) * 1000).toFixed(3)} µs each`,
      );
      write(`told ${told} times`);
      page.unsub_structure(count);
      write(`subscriptions left: ${xs.reduce((n, x) => n + x.amount(), 0)}`);
    },
  });
}
