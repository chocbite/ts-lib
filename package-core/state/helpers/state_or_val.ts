import { ok, type Option } from "#result";
import { ros } from "../local";
import type {
  State,
  StateREA,
  StateRelated,
  StateRES,
  StateROA,
  StateROS,
} from "../types";
import { IS } from "./is";

//The value type is only inferred from the state part, with NoInfer on the value part,
//otherwise the value type would swallow any state not matching the overload, so every state would match the first overload
//T defaults to never, so a plain value fails the state overloads and falls through to the last overload

/**Returns the state, or the initial value wrapped in a read only sync ok state
 * For elements that need a state internally, like to pass it on to a child or to hand it out,
 * while their users can give an initial value
 * A wrapped value is read only, as there is nothing to write an initial value to*/
export function as_state<
  T = never,
  REL extends Option<StateRelated> = Option<{}>,
>(sov: NoInfer<T> | StateROS<T, REL>): StateROS<T, REL>;
export function as_state<
  T = never,
  REL extends Option<StateRelated> = Option<{}>,
>(sov: NoInfer<T> | StateRES<T, REL>): StateRES<T, REL>;
export function as_state<
  T = never,
  REL extends Option<StateRelated> = Option<{}>,
>(sov: NoInfer<T> | StateROA<T, REL>): StateROA<T, REL>;
export function as_state<
  T = never,
  REL extends Option<StateRelated> = Option<{}>,
>(sov: NoInfer<T> | StateREA<T, REL>): StateREA<T, REL>;
export function as_state<T>(sov: T): StateROS<T>;
export function as_state(sov: unknown): State<unknown, any> {
  return IS.state_of(sov) ? sov : ros(ok(sov));
}
