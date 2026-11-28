import { afterEach, describe, expect, it, vi } from "vitest";
import { window_frame, window_timeout } from "../timing";

const frames = () =>
  new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  );
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const opened: Window[] = [];
afterEach(() => {
  for (const w of opened.splice(0)) w.close();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});
/**An element in a browser window of the page*/
const in_window = () => {
  const w = window.open("", "", "popup,width=300,height=200")!;
  opened.push(w);
  return {
    w,
    element: w.document.body.appendChild(document.createElement("div")),
  };
};

describe.each([
  [
    "window_frame",
    (node: Node, func: () => void) => window_frame(node, func),
    () => frames(),
  ],
  [
    "window_timeout",
    (node: Node, func: () => void) => window_timeout(node, func, 10),
    () => wait(60),
  ],
] as const)("%s", (_name, schedule, later) => {
  it("runs once for an element of the main document", async () => {
    const func = vi.fn();
    schedule(document.body.appendChild(document.createElement("div")), func);
    await later();
    expect(func).toHaveBeenCalledTimes(1);
  });

  it("runs once for an element in another window, asked of that window and the main window", async () => {
    const { w, element } = in_window();
    const own = vi.spyOn(w, "setTimeout");
    const own_frame = vi.spyOn(w, "requestAnimationFrame");
    const func = vi.fn();
    schedule(element, func);
    expect(own.mock.calls.length + own_frame.mock.calls.length).toBe(1);
    await later();
    expect(func).toHaveBeenCalledTimes(1);
  });

  it("runs when the window of the element closes first", async () => {
    const { w, element } = in_window();
    const func = vi.fn();
    schedule(element, func);
    w.close();
    await later();
    expect(func).toHaveBeenCalledTimes(1);
  });

  it("does not run when cancelled", async () => {
    const { element } = in_window();
    const func = vi.fn();
    const cancel = schedule(element, func);
    cancel();
    await later();
    expect(func).not.toHaveBeenCalled();
  });
});
