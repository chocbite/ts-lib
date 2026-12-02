import type {
  State,
  StateHelper,
  StateRES,
  StateResult as SR,
} from "../types";

export type StateInit<T = any> =
  | SR<T>
  | (() => SR<T>)
  | (() => PromiseLike<SR<T>>)
  | undefined;

export type StateInitResult<T> = T extends () => PromiseLike<infer R>
  ? R
  : T extends () => infer R
    ? R
    : T extends SR<any>
      ? T
      : never;

/**What a helper holds that belongs to the values of its state, like the limits of a number, the related states.
 * Each helper has one, StateNumberRelated for the number helper, and a key telling it apart, which state.n.is_related checks*/
export interface StateRelatedBase {}

export interface StateHelperBaseOptions {}

export abstract class StateHelperBase<RRT extends SR<any>, WT>
  implements StateHelper<RRT, WT>, StateRelatedBase
{
  /**Called by state when value is set */
  on_change(_value: RRT): void {}

  abstract limit(value: WT): PromiseLike<SR<WT>>;

  abstract check(value: WT): PromiseLike<SR<WT>>;
}

/**The current result of a limit state of a helper, for the sync checks of helpers whose limit states are sync*/
export function sync_get<T>(state: State<T> | undefined): SR<T> | undefined {
  return (state as StateRES<T> | undefined)?.get();
}
