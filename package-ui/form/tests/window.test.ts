import st from "@chocbite/ts-lib/state";
import { afterEach, describe, expect, it } from "vitest";
import { form_button } from "../boolean/button/button";
import { form_switch } from "../boolean/switch/switch";
import { form_slider } from "../number/slider/slider";
import { form_stepper } from "../number/stepper/stepper";
import { form_text_multiline } from "../text/multi_line/text_multi_line";

//A pointer pressed in a browser window of the page is never let go in it once the window is gone,
//the element ends what the press started when it leaves the window, like when the app moves it to another window

afterEach(() => {
  document.querySelector("iframe")?.remove();
  document.body.replaceChildren();
});

const wait = (ms: number = 10) =>
  new Promise((resolve) => setTimeout(resolve, ms));

/**Puts the element in a second window, an iframe of the main document */
function in_window<E extends HTMLElement>(element: E): E {
  const frame = document.body.appendChild(document.createElement("iframe"));
  frame.contentDocument!.body.appendChild(element);
  return element;
}

/**Moves the element into the main document and removes its window, with a pointer still pressed in it */
function gone(element: HTMLElement) {
  document.body.append(element);
  document.querySelector("iframe")!.remove();
}

//Synthetic pointer events have no active pointer to capture
const allow_capture = (element: Element) => {
  element.setPointerCapture = () => {};
  element.releasePointerCapture = () => {};
};

const pointer = (target: Element, type: string, init: PointerEventInit = {}) =>
  target.dispatchEvent(
    new PointerEvent(type, {
      button: 0,
      pointerId: 1,
      pointerType: "mouse",
      bubbles: true,
      ...init,
    }),
  );

describe("Form elements whose window goes away while pressed", () => {
  it("releases a momentary button", async () => {
    const button = in_window(form_button({ text: "Hold" }));
    allow_capture(button);
    pointer(button, "pointerdown");
    await wait();
    expect(button.buffer).toBe(true);
    gone(button);
    await wait();
    expect(button.buffer).toBe(false);
  });

  it("ends the press on a switch, a pointer moving over it after does not switch it", async () => {
    const value = st.ok_w(false);
    const element = in_window(form_switch({ value }));
    const knob = element.firstElementChild as HTMLElement;
    allow_capture(knob);
    const box = knob.getBoundingClientRect();
    pointer(knob, "pointerdown", { clientX: box.left + 2 });
    pointer(knob, "pointermove", { clientX: box.left + 2, clientY: 20 });
    gone(element);
    const now = knob.getBoundingClientRect();
    pointer(knob, "pointermove", { clientX: now.right - 2 });
    await wait();
    expect(value.ok()).toBe(false);
    expect(knob.classList.contains("active")).toBe(false);
  });

  it("ends the drag of a slider, a pointer moving over it after does not change it, and it shows its state again", async () => {
    const value = st.ok_w(5);
    const element = in_window(
      form_slider({ value, min: 0, max: 10, live: true }),
    );
    element.style.width = "400px";
    const slider = element.querySelector(":scope > div")!
      .firstElementChild as HTMLElement;
    allow_capture(slider);
    const box = slider.getBoundingClientRect();
    pointer(element, "pointerdown", { clientX: box.left + box.width / 2 });
    await wait();
    //The press itself gives the value where it is, it is live
    const pressed = value.ok();
    gone(element);
    await wait();
    const track = element
      .querySelector(":scope > div")!
      .getBoundingClientRect();
    pointer(slider, "pointermove", { clientX: track.right });
    await wait();
    expect(value.ok()).toBe(pressed);
    expect(slider.classList.contains("active")).toBe(false);
    value.set_ok(3);
    expect(slider.textContent).toContain("3");
  });

  it("ends the drag on the value of a stepper, a moving pointer does not change it and a new press works", async () => {
    const value = st.ok_w(5);
    const element = in_window(form_stepper({ value }));
    const text = element.children[1] as HTMLElement;
    allow_capture(text);
    pointer(text, "pointerdown", { clientX: 100 });
    gone(element);
    pointer(text, "pointermove", { clientX: 300 });
    await wait();
    expect(value.ok()).toBe(5);
    //A state change shows, the stepper is not left selected
    value.set_ok(7);
    expect(text.firstElementChild!.textContent).toBe("7");
    pointer(text, "pointerdown", { clientX: 100 });
    pointer(text, "pointermove", { clientX: 110 });
    pointer(text, "pointermove", { clientX: 200 });
    pointer(text, "pointerup", { clientX: 200 });
    await wait();
    expect(value.ok()).not.toBe(7);
  });

  it.each([
    ["stepper", () => form_stepper({ value: st.ok_w(5) })],
    ["slider", () => form_slider({ value: st.ok_w(5), min: 0, max: 10 })],
  ])("ends the hold of a step button of a %s", (_name, make) => {
    const element = in_window(make());
    const icon = element.querySelector("svg")!;
    allow_capture(icon);
    pointer(icon, "pointerdown");
    expect(icon.classList.contains("active")).toBe(true);
    gone(element);
    expect(icon.classList.contains("active")).toBe(false);
  });

  it("ends the resize of a multi line text, a pointer moving over it after does not resize it", () => {
    const element = in_window(form_text_multiline({ value: "text" }));
    const [box, resizer] = element.children as unknown as [
      HTMLTextAreaElement,
      HTMLElement,
    ];
    allow_capture(resizer);
    pointer(resizer, "pointerdown", { clientY: 100 });
    gone(element);
    const height = box.style.height;
    pointer(resizer, "pointermove", { clientY: 300 });
    expect(box.style.height).toBe(height);
  });
});
