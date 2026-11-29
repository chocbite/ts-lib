import { state } from "@chocbite/ts-lib/state";
import { define_element } from "#base";
import { sync_resolve } from "@chocbite/ts-lib/common";
import {
  material_add_rounded,
  material_remove_rounded,
} from "#icons";
import { number_step_start_decimal } from "@chocbite/ts-lib/math";
import {
  err_nice,
  type ResultNice,
} from "@chocbite/ts-lib/result";
import {
  FormNumberWrite,
  number_decimals,
  STEPPER,
  type FormStepperOptions,
  type FormStepperCreateOptions,
} from "../number_base";
import "./slider.scss";

/**Slider, a number moved along a bar, with buttons to step it*/
class FormSlider<
  ID extends string | undefined = string | undefined,
> extends FormNumberWrite<ID> {
  static element_name() {
    return "slider";
  }
  static element_name_space(): string {
    return "form";
  }

  #unit: string = "";
  #decimals_set?: number;
  #decimals: number = 0;
  #min: number = -Infinity;
  #max: number = Infinity;
  #span: number = Infinity;
  #step: number = 0;
  #start: number = 0;
  #live: boolean = false;
  /**Ends the drag or hold of a step button going on, a drag is undone like a cancel */
  #cancel?: () => void;
  #icon_dec = this.#stepper_func(
    this.appendChild(material_remove_rounded()),
    false,
  );
  #slide = this.appendChild(document.createElement("div"));
  #legend = this.appendChild(document.createElement("span"));
  #left_legend = this.#legend.appendChild(document.createElement("span"));
  #right_legend = this.#legend.appendChild(document.createElement("span"));
  #icon_inc = this.#stepper_func(
    this.appendChild(material_add_rounded()),
    true,
  );
  #slider = this.#slide.appendChild(document.createElement("div"));
  #value_box = this.#slider.appendChild(document.createElement("span"));
  #unit_box = this.#slider.appendChild(document.createElement("span"));

  constructor() {
    super();
    this.#slider.setAttribute("tabindex", "0");
    this.appendChild(this.warn_input);

    this.onpointerdown = (e) => {
      if (e.button !== 0) return;
      if (e.pointerType !== "mouse" && !this.#slider.contains(e.target as Node))
        return;
      e.stopPropagation();
      this.#cancel?.();
      this.#slider.classList.add("active");
      this.selected = true;
      const box = this.#slider.getBoundingClientRect();
      const offset = this.#slider.contains(e.target as Node)
        ? e.clientX >= box.x
          ? e.clientX <= box.x + box.width
            ? box.x - e.clientX
            : -box.width
          : 0
        : -box.width / 2;
      if (this.#min === -Infinity || this.#max === Infinity) {
        let value = this.buffer || 0;
        //The timer of the window of the element, the main window can be minimized, the drag ends with the press in that window
        const view = this.ownerDocument.defaultView ?? window;
        const interval = view.setInterval(async () => {
          const val = (value += diff / 50);
          if (this.#live)
            (await this.set_value_limit(val)).map((v) => (value = v));
          else {
            (await this.limit_value(val)).map((v) => {
              this.#move_value(v);
              value = v;
            });
          }
        }, 100);
        let diff = this.#x_to_perc(e.clientX + offset) - 50;
        this.#move_slide(this.#x_to_perc(e.clientX + offset));
        this.#slider.setPointerCapture(e.pointerId);
        this.#slider.onpointermove = (ev) => {
          ev.stopPropagation();
          const perc = this.#x_to_perc(ev.clientX + offset);
          diff = (this.#step || 1) * ((perc - 50) * 2);
          this.#move_slide(perc);
        };
        const reset = () => {
          this.#cancel = undefined;
          this.#slider.classList.remove("active");
          this.selected = false;
          if (this.#slider.hasPointerCapture(e.pointerId))
            this.#slider.releasePointerCapture(e.pointerId);
          this.#slider.onpointermove = null;
          this.#slider.onpointerup = null;
          this.#slider.onpointercancel = null;
          this.#slider.onkeydown = null;
          this.#move_slide(50);
          view.clearInterval(interval);
        };
        this.#slider.onpointerup = (ev) => {
          ev.stopPropagation();
          reset();
          if (!this.#live) this.set_value_limit(value);
        };
        //A cancelled drag, like a touch turning into a scroll, is undone like Escape
        this.#cancel = this.#slider.onpointercancel = () => {
          reset();
          if (this.buffer !== undefined) this.new_value(this.buffer);
          else this.clear_value();
        };
        this.#slider.onkeydown = (e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            reset();
            if (this.buffer !== undefined) this.new_value(this.buffer);
            else this.clear_value();
          }
        };
      } else {
        const value = this.buffer || 0;
        this.#move_absolute(e.clientX + offset);
        this.#slider.setPointerCapture(e.pointerId);
        this.#slider.onpointermove = (ev) => {
          ev.stopPropagation();
          this.#move_absolute(ev.clientX + offset);
        };
        const reset = () => {
          this.#cancel = undefined;
          this.#slider.classList.remove("active");
          this.selected = false;
          if (this.#slider.hasPointerCapture(e.pointerId))
            this.#slider.releasePointerCapture(e.pointerId);
          this.#slider.onpointermove = null;
          this.#slider.onpointerup = null;
          this.#slider.onpointercancel = null;
          this.#slider.onkeydown = null;
        };
        this.#slider.onpointerup = (ev) => {
          ev.stopPropagation();
          reset();
          this.#move_absolute(ev.clientX + offset, value);
        };
        //A cancelled drag, like a touch turning into a scroll, is undone like Escape
        this.#cancel = this.#slider.onpointercancel = () => {
          reset();
          if (this.buffer !== undefined) this.new_value(this.buffer);
          else this.clear_value();
        };
        this.#slider.onkeydown = (e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            reset();
            if (this.buffer !== undefined) this.new_value(this.buffer);
            else this.clear_value();
          }
        };
      }
    };
    this.#slide.onkeydown = (e) => {
      if (e.key === "ArrowRight") this.#step_value(true);
      else if (e.key === "ArrowLeft") this.#step_value(false);
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
  }

  focus(options?: FocusOptions): void {
    this.#slider.focus(options);
  }

  /**Ends a drag or a hold of a step button, a drag is undone like a cancel, a pointer pressed in a window is never let go in it once the window is gone,
   * like a browser window of the page that closes while the app moves the slider to another one */
  protected disconnectedCallback() {
    super.disconnectedCallback();
    this.#cancel?.();
  }

  protected apply_unit(unit: string | undefined): void {
    this.#unit = unit || "";
    this.#unit_box.textContent = this.#unit;
  }

  protected apply_min(min: number | undefined): void {
    this.#min = min ?? -Infinity;
    this.#update_min_max();
    this.#update_min_legend();
  }
  #update_min_legend() {
    this.#left_legend.textContent =
      this.#min === -Infinity ? "" : "Min:" + this.#min.toFixed(this.#decimals);
  }

  protected apply_max(max: number | undefined): void {
    this.#max = max ?? Infinity;
    this.#update_min_max();
    this.#update_max_legend();
  }

  #update_max_legend() {
    this.#right_legend.textContent =
      this.#max === Infinity ? "" : this.#max.toFixed(this.#decimals) + ":Max";
  }

  #update_min_max() {
    this.#span = this.#max - this.#min;
    if (this.#span === Infinity) this.#move_slide(50);
    else if (this.buffer !== undefined) this.new_value(this.buffer);
  }

  protected apply_decimals(dec: number | undefined): void {
    this.#decimals_set = dec;
    this.#update_decimals();
  }

  protected apply_step(step: number | undefined): void {
    this.#step = step || 0;
    this.#update_decimals();
  }

  protected apply_start(step: number | undefined): void {
    this.#start = step || 0;
    this.#update_decimals();
  }

  /**Updates the decimals from the set decimals, step and start, and redraws with them*/
  #update_decimals() {
    const dec = number_decimals(this.#decimals_set, this.#step, this.#start);
    if (dec === this.#decimals) return;
    this.#decimals = dec;
    this.#update_min_legend();
    this.#update_max_legend();
    if (this.buffer !== undefined && !this.selected)
      this.new_value(this.buffer);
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

  protected new_value(value: number): void {
    this.#move_value(value);
    //Without both limits the handle stays centered
    this.#move_slide(
      this.#span === Infinity
        ? 50
        : Math.min(Math.max(((-this.#min + value) / this.#span) * 100, 0), 100),
    );
  }

  protected clear_value(): void {
    this.#value_box.textContent = "";
    this.#move_slide(50);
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

  async #move_absolute(x: number, last?: number) {
    const perc = this.#x_to_perc(x);
    if (this.#live) this.set_value_limit(this.#perc_to_value(perc));
    else {
      if (last === undefined) {
        const value = await this.limit_value(this.#perc_to_value(perc));
        if (value.ok) {
          this.#move_slide(((-this.#min + value.value) / this.#span) * 100);
          this.#move_value(value.value);
        }
      } else {
        this.set_value_limit(this.#perc_to_value(perc));
      }
    }
  }

  #x_to_perc(x: number) {
    const box = this.#slide.getBoundingClientRect();
    return Math.min(100, Math.max(0, ((x - box.x) / box.width) * 100));
  }

  #perc_to_value(perc: number) {
    return (perc / 100) * this.#span + this.#min;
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

  #move_slide(perc: number) {
    this.#slider.style.left = perc + "%";
  }
  #move_value(value: number) {
    this.#value_box.textContent = value.toFixed(this.#decimals);
  }
}
define_element(FormSlider);

export type { FormSlider };

/**Creates a slider, a number moved along a bar, with buttons to step it*/
export function form_slider<ID extends string | undefined = undefined>(
  options: FormStepperCreateOptions<ID> = {},
): FormSlider<ID> {
  return FormSlider.create(options) as FormSlider<ID>;
}
