import { DOCUMENT_HANDLER } from "./document";

//The browser stops the frames and observers of a minimized window and slows its timers, like the main window while the user works
//in another window of the page, and a window that closes or is refreshed never runs what it was asked.
//So the window of the node and the main window are both asked, the first to come runs the function and the other is cancelled

/**Asks the window of the node and the main window, the first one runs the function, gives a function that cancels it*/
function race(
  node: Node,
  ask: (view: Window, run: () => void) => () => void,
  func: () => void,
): () => void {
  const main = DOCUMENT_HANDLER.main.defaultView;
  const own = node.ownerDocument?.defaultView;
  const views = [...new Set([own, main])].filter((view) => !!view);
  const cancels: (() => void)[] = [];
  let done = false;
  const cancel = () => {
    done = true;
    for (const cancel of cancels.splice(0))
      try {
        cancel();
      } catch {
        //A window that closed has nothing left to cancel
      }
  };
  const run = () => {
    if (done) return;
    cancel();
    func();
  };
  for (const view of views)
    try {
      cancels.push(ask(view, run));
    } catch {
      //A window that closed can not be asked, the other one runs it
    }
  return cancel;
}

/**Runs the function before the next paint of the window of the node, or of the main window, whichever comes first,
 * so it runs while the main window is minimized and when the window of the node closes first, gives a function that cancels it*/
export function window_frame(node: Node, func: () => void): () => void {
  return race(
    node,
    (view, run) => {
      const id = view.requestAnimationFrame(run);
      return () => view.cancelAnimationFrame(id);
    },
    func,
  );
}

/**Runs the function after the delay in ms, by a timer of the window of the node or of the main window, whichever comes first,
 * so it runs on time while the main window is minimized and when the window of the node closes first, gives a function that cancels it*/
export function window_timeout(
  node: Node,
  func: () => void,
  delay = 0,
): () => void {
  return race(
    node,
    (view, run) => {
      const id = view.setTimeout(run, delay);
      return () => view.clearTimeout(id);
    },
    func,
  );
}

/**Waits the delay in ms with window_timeout, like for a focus change in progress to be done*/
export function window_sleep(node: Node, delay = 0): Promise<void> {
  return new Promise((resolve) => window_timeout(node, resolve, delay));
}
