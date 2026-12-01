import { input_key } from "#base";
import state, {
  type State,
  type StateEnumRelated,
  type StateOrVal,
} from "@chocbite/ts-lib/state";
import type { SVGFunc } from "#svg";
import {
  FormSetting,
  FormValueWrite,
  type FormValueCreateOptions,
  type FormValueWriteOptions,
} from "../base";

export interface FormSelectorOption<T> {
  /**Value to set when option is selected */
  value: T;
  /**Text for selection */
  text: string;
  /**Icon to display for option*/
  icon?: SVGFunc;
}

/**Selection options for a form selector */
export type FormSelections<T> = FormSelectorOption<T>[];

/**Inputs of selectors, loosely typed as selectors are generic in their value*/
const SELECTOR = {
  selections: input_key<StateOrVal<FormSelections<any>>>(),
};
/**The list of an enum value state, followed while no selections are given*/
/**Value of the list state of an enum value state*/
type EnumList =
  StateEnumRelated["list"] extends State<infer L, any> ? L : never;
const SELECTOR_RELATED = {
  list: input_key<StateOrVal<EnumList | null>>(),
};

/**Options of a selector with selections of T, and a value V, which is one of them unless the selector picks several*/
export interface FormSelectorOptions<T, V = T> extends FormValueWriteOptions<V> {
  /**Choices of the selector, not given the choices of an enum value state are used, an error shows none*/
  selections?: StateOrVal<FormSelections<T>>;
}
export type FormSelectorCreateOptions<
  T,
  ID extends string | undefined,
  V = T,
> = FormSelectorOptions<T, V> & FormValueCreateOptions<ID>;

/**Base for selectors, choosing a value from a list of selections of T
 * The value V is one of them, or for a selector picking several, an array of them*/
export abstract class FormSelectorBase<
  T,
  ID extends string | undefined = string | undefined,
  V = T,
> extends FormValueWrite<V, ID> {
  #selections = new FormSetting<FormSelections<T>>((selections) =>
    this.apply_selections(selections),
  );

  set(options: FormSelectorOptions<T, V>): this {
    super.set(options);
    this.set_input(SELECTOR.selections, options.selections, (selections) =>
      this.#selections.input(selections.ok ? selections.value : undefined),
    );
    return this;
  }

  /**Shows the selections that count now, undefined for none*/
  protected abstract apply_selections(
    selections: FormSelections<T> | undefined,
  ): void;

  protected state_related(related: Partial<StateEnumRelated>): void {
    this.follow_related(SELECTOR_RELATED.list, related.list, (list) =>
      this.#selections.related(
        list
          ? state.e.map(list, (key, val) => ({
              text: val.name,
              value: key as T,
              icon: val.icon,
            }))
          : undefined,
      ),
    );
  }
}
