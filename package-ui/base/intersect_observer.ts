import { window_timeout } from "#document";
import type { Base } from "./base";

export type BaseIntersectObserverOptions = {
  /**Deffers updating visible state for so many milliseconds, defaults to 250
   * this will also batch updates if they are constantly coming*/
  deffered_visible?: number;
  /**Deffers updating visible state for so many milliseconds, defaults to 250
   * this will also batch updates if they are constantly coming*/
  deffered_hidden?: number;
} & IntersectionObserverInit;

/**Tells elements when they are visible, with one intersection observer of the browser for every document, made by the window of the
 * document, as the browser stops the observers of a minimized window, like the main window while the user works in another window of the page.
 * An element is observed by the observer of the document it is in, elements observe again when they move to another document*/
export class BaseIntersectObserver {
  readonly #options: IntersectionObserverInit;
  readonly #observers = new WeakMap<Document, IntersectionObserver>();
  /**The observer observing each element*/
  readonly #observing = new WeakMap<Element, IntersectionObserver>();
  #deffered_visible_time: number;
  #deffered_visible_timeout: (() => void) | null = null;
  #deffered_visible_queue: Set<Base> = new Set();
  #deffered_hidden_time: number;
  #deffered_hidden_timeout: (() => void) | null = null;
  /**Elements with the time they hide, in order of that time as the deferral is the same for all*/
  #deffered_hidden_queue: Map<Base, number> = new Map();

  constructor(options: BaseIntersectObserverOptions) {
    const { deffered_visible, deffered_hidden, ...init } = options;
    this.#options = init;
    this.#deffered_visible_time = deffered_visible ?? 250;
    this.#deffered_hidden_time = deffered_hidden ?? 250;
  }

  /**The element the visibility is measured against, the viewport of the document when null*/
  get root(): Element | Document | null {
    return this.#options.root ?? null;
  }

  /**Observes the element with the observer of the document it is in*/
  observe(target: Element): void {
    const doc = target.ownerDocument;
    let observer = this.#observers.get(doc);
    if (!observer) {
      observer = new (doc.defaultView ?? window).IntersectionObserver(
        this.#entries,
        this.#options,
      );
      this.#observers.set(doc, observer);
    }
    this.#observing.set(target, observer);
    observer.observe(target);
  }

  #entries = (e: IntersectionObserverEntry[]) => {
    if (this.#deffered_hidden_time === 0 && this.#deffered_visible_time === 0) {
      for (let i = 0; i < e.length; i++) {
        //@ts-expect-error Call of private method, is private to prevent external usage
        (<Base>e[i].target).internal_set_visible(e[i].isIntersecting);
      }
      return;
    }
    const now = performance.now();
    for (let i = 0; i < e.length; i++) {
      const target = e[i].target as Base;
      if (e[i].isIntersecting) {
        this.#deffered_visible_queue.add(target);
        this.#deffered_hidden_queue.delete(target);
      } else {
        this.#deffered_hidden_queue.delete(target);
        this.#deffered_hidden_queue.set(
          target,
          now + this.#deffered_hidden_time,
        );
        this.#deffered_visible_queue.delete(target);
      }
    }
    //The deferrals wait with the timers of the window of the elements, or of the main window when it is first
    const node = e[0].target;
    if (!this.#deffered_visible_timeout && this.#deffered_visible_queue.size)
      this.#deffered_visible_timeout = window_timeout(
        node,
        () => {
          for (const element of this.#deffered_visible_queue)
            //@ts-expect-error Call of private method, is private to prevent external usage
            element.internal_set_visible(true);
          this.#deffered_visible_queue.clear();
          this.#deffered_visible_timeout = null;
        },
        this.#deffered_visible_time,
      );
    if (!this.#deffered_hidden_timeout && this.#deffered_hidden_queue.size)
      this.#hide_after(node, this.#deffered_hidden_time);
  };

  /**Hides the elements whose time has come, then waits for the next*/
  #hide_after(node: Node, time: number): void {
    this.#deffered_hidden_timeout = window_timeout(
      node,
      () => {
        this.#deffered_hidden_timeout = null;
        const now = performance.now();
        for (const [element, at] of this.#deffered_hidden_queue) {
          if (at > now) return this.#hide_after(node, at - now);
          this.#deffered_hidden_queue.delete(element);
          //@ts-expect-error Call of private method, is private to prevent external usage
          element.internal_set_visible(false);
        }
      },
      time,
    );
  }

  /**Also drops the element from pending deferred updates, so it does not change visibility after it is unobserved*/
  unobserve(target: Element): void {
    this.#observing.get(target)?.unobserve(target);
    this.#observing.delete(target);
    this.#deffered_visible_queue.delete(target as Base);
    this.#deffered_hidden_queue.delete(target as Base);
  }
}
