import { state } from "@chocbite/ts-lib/state";
import { define_element } from "#base";
import { sync_resolve } from "@chocbite/ts-lib/common";
import { material_add_rounded, material_remove_rounded } from "#icons";
import { number_step_start_decimal } from "@chocbite/ts-lib/math";
import {
  err_nice,
  type ResultNice,
} from "@chocbite/ts-lib/result";
import { set_cursor_end } from "#selection";
import {
  FormNumberWrite,
  number_decimals,
  STEPPER,
  type FormStepperOptions,
  type FormStepperCreateOptions,
} from "../number_base";
import "./stepper.scss";

/**Stepper, a number with buttons to step it, dragging the number changes it*/
class FormStepper<
  ID extends string | undefined = string | undefined,
> extends FormNumberWrite<ID> {
  static element_name() {
    return "stepper";
  }
  static element_name_space(): string {
    return "form";
  }

  #unit: string = "";
  #decimals_set?: number;
  #decimals: number = 0;
  /**Text last drawn from a value, and whether the user typed since*/
  #shown: string = "";
  #edited: boolean = false;
  #min: number = -Infinity;
  #max: number = Infinity;
  #step: number = 0;
  #start: number = 0;
  #live: boolean = false;
  /**Ends the drag on the value or the hold of a step button going on, a drag is undone like a cancel */
  #cancel?: () => void;
  #icon_dec = this.#stepper_func(
    this.appendChild(material_remove_rounded()),
    false,
  );
  #text = this.appendChild(document.createElement("span"));
  #icon_inc = this.#stepper_func(
    this.appendChild(material_add_rounded()),
    true,
  );
  #value_box = this.#text.appendChild(document.createElement("span"));
  #unit_box = this.#text.appendChild(document.createElement("span"));
  #legend = this.#text.appendChild(document.createElement("span"));
  #max_legend = this.#legend.appendChild(document.createElement("span"));
  #min_legend = this.#legend.appendChild(document.createElement("span"));

  constructor() {
    super();
    this.setAttribute("tabindex", "0");
    this.appendChild(this.warn_input);

    this.#value_box.setAttribute("tabindex", "-1");
    this.#value_box.contentEditable = "true";
    this.#value_box.onfocus = async () => {
      this.selected = true;
    };
    //Set at once, a click that moved the focus away, like on the submit button of a prompt, comes right after
    this.#value_box.onblur = () => {
      this.selected = false;
      const text = this.#value_box.textContent || "";
      //Not edited, a value that arrived while focused is shown instead of writing the old text back
      if (!this.#edited && text === this.#shown) {
        if (this.buffer !== undefined) this.new_value(this.buffer);
      } else this.set_value_check(parseFloat(text.replace(",", ".")) || 0);
    };
    this.#value_box.oninput = () => (this.#edited = true);
    this.#value_box.onpointerdown = () => {
      this.selected = true;
    };
    let pointer_id: number | undefined;
    const reset = () => {
      this.#cancel = undefined;
      this.selected = false;
      this.#value_box.contentEditable = "true";
      if (pointer_id !== undefined) {
        //A pointer that is gone, like a finger lifted in a window that closed, can not be released
        try {
          this.#text.releasePointerCapture(pointer_id);
        } catch {
          /* empty */
        }
        pointer_id = undefined;
      }
      this.#text.onpointermove = null;
      this.#text.onpointerup = null;
      this.#text.onpointercancel = null;
    };
    this.#text.onpointerdown = (e) => {
      if (e.button === 0 && !this.selected) {
        e.stopPropagation();
        this.#cancel?.();
        this.selected = true;
        const initial_val = this.buffer || 0;
        let moving = false;
        this.#text.setPointerCapture(e.pointerId);
        pointer_id = e.pointerId;
        this.#text.onpointermove = (ev) => {
          ev.stopPropagation();
          if (moving) {
            this.#move_diff(
              initial_val + ((ev.clientX - e.clientX) / 10) * (this.#step || 1),
            );
          } else if (Math.abs(e.clientX - ev.clientX) > 5) {
            this.#value_box.contentEditable = "false";
            moving = true;
          }
        };
        this.#text.onpointerup = (ev) => {
          ev.stopPropagation();
          reset();
          if (!moving && e.target !== this.#value_box) {
            set_cursor_end(this.#value_box);
          } else if (moving) {
            this.#move_diff(
              initial_val + ((ev.clientX - e.clientX) / 10) * (this.#step || 1),
              true,
            );
            moving = false;
          }
        };
        //A cancelled drag, like a touch turning into a scroll, is undone like Escape
        this.#cancel = this.#text.onpointercancel = () => {
          reset();
          if (this.buffer !== undefined) this.new_value(this.buffer);
          else this.clear_value();
        };
      }
    };

    this.onkeydown = (e) => {
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        e.stopPropagation();
        this.#step_value(e.key === "ArrowRight");
      } else if (e.key === "Escape") {
        //With nothing typed to revert, escape is left to parents, like a prompt closing, a drag is undone
        if (pointer_id === undefined && this.#unchanged()) return;
        e.preventDefault();
        e.stopPropagation();
        reset();
        if (this.buffer !== undefined) this.new_value(this.buffer);
        else this.clear_value();
      } else {
        if (
          this.ownerDocument.activeElement !== this.#value_box &&
          /[\d,.-]/g.test(e.key)
        ) {
          this.#value_box.textContent = "";
          this.#value_box.focus();
        }
      }
    };
    this.#value_box.onkeydown = (e) => {
      if (e.key === "Enter") {
        HTMLElement.prototype.focus.call(this);
      } else if (e.key === "Escape") {
        //With nothing typed to revert, escape is left to parents, like a prompt closing
        if (this.#unchanged()) return;
        e.preventDefault();
        e.stopPropagation();
        if (this.buffer !== undefined) this.new_value(this.buffer);
        else this.clear_value();
      } else if (e.key === "ArrowRight" || e.key === "ArrowLeft")
        e.stopPropagation();
    };
    this.#value_box.onbeforeinput = (e) => {
      if (e.inputType === "insertParagraph") e.preventDefault();
      if (e.data) {
        //A minus with a min of 0 or more is allowed, the check tells the user why such a value is refused,
        //and a decimal separator without decimals, the value is rounded to its decimals
        if (!/[\d,.-]/g.test(e.data)) e.preventDefault();
        else if (
          /-/g.test(e.data) &&
          this.#value_box.textContent?.includes("-")
        )
          e.preventDefault();
      }
    };
  }

  /**Whether the text is the one last drawn from the value, nothing typed to revert*/
  #unchanged(): boolean {
    return (this.#value_box.textContent || "") === this.#shown;
  }

  /**Ends a drag on the value or a hold of a step button, a drag is undone like a cancel, a pointer pressed in a window is never let go in it once the window is gone,
   * like a browser window of the page that closes while the app moves the stepper to another one */
  protected disconnectedCallback() {
    super.disconnectedCallback();
    this.#cancel?.();
  }

  focus(options?: FocusOptions): void {
    this.#value_box.focus(options);
  }

  protected apply_unit(unit: string | undefined): void {
    this.#unit = unit || "";
    this.#unit_box.textContent = this.#unit;
  }

  protected apply_decimals(dec: number | undefined): void {
    this.#decimals_set = dec;
    this.#update_decimals();
  }

  /**Updates the decimals from the set decimals, step and start, and redraws with them*/
  #update_decimals() {
    const dec = number_decimals(this.#decimals_set, this.#step, this.#start);
    if (dec === this.#decimals) return;
    this.#decimals = dec;
    this.#update_min_legend();
    this.#update_max_lengend();
    if (this.buffer !== undefined && !this.selected)
      this.new_value(this.buffer);
  }

  protected apply_min(min: number | undefined): void {
    this.#min = min ?? -Infinity;
    this.#update_min_legend();
  }
  #update_min_legend() {
    this.#min_legend.textContent =
      this.#min === -Infinity ? "" : "Min:" + this.#min.toFixed(this.#decimals);
  }

  protected apply_max(max: number | undefined): void {
    this.#max = max ?? Infinity;
    this.#update_max_lengend();
  }
  #update_max_lengend() {
    this.#max_legend.textContent =
      this.#max === Infinity ? "" : "Max:" + this.#max.toFixed(this.#decimals);
  }

  protected apply_step(step: number | undefined): void {
    this.#step = step || 0;
    this.#update_decimals();
  }

  protected apply_start(step: number | undefined): void {
    this.#start = step || 0;
    this.#update_decimals();
  }

  set(options: FormStepperOptions): this {
    super.set(options);
    this.set_input(STEPPER.live, options.live, (live) => {
      this.#live = live.ok && live.value;
    });
    this.set_input(STEPPER.icon_decrease, options.icon_decrease, (icon) => {
      const old = this.#icon_dec;
      this.#icon_dec = this.#stepper_func(
        icon.ok && icon.value ? icon.value() : material_remove_rounded(),
        false,
      );
      this.replaceChild(this.#icon_dec, old);
    });
    this.set_input(STEPPER.icon_increase, options.icon_increase, (icon) => {
      const old = this.#icon_inc;
      this.#icon_inc = this.#stepper_func(
        icon.ok && icon.value ? icon.value() : material_add_rounded(),
        true,
      );
      this.replaceChild(this.#icon_inc, old);
    });
    return this;
  }

  protected new_value(value: number) {
    this.#value_box.textContent = this.#shown = value.toFixed(this.#decimals);
    this.#edited = false;
  }

  protected clear_value(): void {
    this.#value_box.textContent = this.#shown = "";
    this.#edited = false;
  }

  protected limit_value(val: number): PromiseLike<ResultNice<number>> {
    let lim = number_step_start_decimal(
      Math.min(Math.max(val, this.#min), this.#max),
      this.#step,
      this.#start,
      this.#decimals,
    );
    if (lim < this.#min) lim += this.#step;
    if (lim > this.#max) lim -= this.#step;
    return super.limit_value(lim);
  }

  protected check_value(val: number): PromiseLike<ResultNice<number>> {
    if (val < this.#min)
      return sync_resolve(
        err_nice(state.errors.BELOW_MIN, "Minimum value " + this.#min.toFixed(this.#decimals) + this.#unit),
      );
    if (val > this.#max)
      return sync_resolve(
        err_nice(state.errors.ABOVE_MAX, "Maximum value " + this.#max.toFixed(this.#decimals) + this.#unit),
      );
    let lim = number_step_start_decimal(
      val,
      this.#step,
      this.#start,
      this.#decimals,
    );
    if (lim < this.#min) lim += this.#step;
    if (lim > this.#max) lim -= this.#step;
    return super.check_value(lim);
  }

  /**Moves the value to a position by the mouse x coordinates*/
  async #move_diff(value: number, last: boolean = false) {
    if (this.#live) this.set_value_limit(value);
    else {
      if (last) this.set_value_limit(value);
      else {
        const lim = await this.limit_value(value);
        if (lim.ok) this.#move_value(lim.value);
      }
    }
  }

  /**Moves the slider to the given percent position*/
  #move_value(value: number) {
    this.#value_box.textContent = value.toFixed(this.#decimals);
  }

  /**Attaches click action to over time increase speed of stepping when holding step buttons */
  #stepper_func(icon: SVGSVGElement, dir: boolean) {
    icon.onpointerdown = (e) => {
      if (e.button === 0) {
        e.stopPropagation();
        let interval = 0;
        let scaler_interval = 0;
        let scaler = 250;
        //The timers of the window of the element, the main window can be minimized, a hold ends with the press in that window
        const view = icon.ownerDocument.defaultView ?? window;
        this.#cancel?.();
        const release = () => {
          this.#cancel = undefined;
          view.clearInterval(interval);
          view.clearInterval(scaler_interval);
          view.clearTimeout(timeout);
          icon.onpointerup = null;
          icon.onpointercancel = null;
          if (icon.hasPointerCapture(e.pointerId))
            icon.releasePointerCapture(e.pointerId);
          icon.classList.remove("active");
        };
        this.#cancel = release;
        icon.setPointerCapture(e.pointerId);
        icon.classList.add("active");
        const timeout = view.setTimeout(() => {
          this.#step_value(dir);
          interval = view.setInterval(() => this.#step_value(dir), scaler);
          scaler_interval = view.setInterval(() => {
            if (scaler > 20) scaler /= 1.1;
            view.clearInterval(interval);
            interval = view.setInterval(() => this.#step_value(dir), scaler);
          }, 1000);
        }, 500);
        icon.onpointerup = () => {
          if (interval === 0) this.#step_value(dir);
          release();
        };
        icon.onpointercancel = release;
      }
    };
    return icon;
  }

  #step_value(dir: boolean) {
    const step =
      this.#step ||
      Math.max(
        this.#decimals ? 10 ** -this.#decimals : 1,
        Math.floor(Math.abs(this.buffer || 0) / 150),
      );
    return this.set_value_check((this.buffer || 0) + (dir ? step : -step));
  }
}
define_element(FormStepper);

export type { FormStepper };

/**Creates a stepper, a number with buttons to step it, dragging the number changes it*/
export function form_stepper<ID extends string | undefined = undefined>(
  options: FormStepperCreateOptions<ID> = {},
): FormStepper<ID> {
  return FormStepper.create(options) as FormStepper<ID>;
}
