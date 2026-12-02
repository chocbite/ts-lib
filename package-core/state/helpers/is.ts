import {
  STATE_KEY,
  type StateHelperAny,
  type State,
  type StateREA,
  type StateREAW,
  type StateRES,
  type StateRESW,
  type StateRESWS,
  type StateROA,
  type StateROAW,
  type StateROS,
  type StateROSW,
  type StateROSWS,
} from "../types";

function state_of<T = never, H extends StateHelperAny = StateHelperAny>(
  sov: NoInfer<T> | StateROSWS<T, H>,
): sov is StateROSWS<T, H>;
function state_of<T = never, H extends StateHelperAny = StateHelperAny>(
  sov: NoInfer<T> | StateRESWS<T, H>,
): sov is StateRESWS<T, H>;
function state_of<T = never, H extends StateHelperAny = StateHelperAny>(
  sov: NoInfer<T> | StateROSW<T, H>,
): sov is StateROSW<T, H>;
function state_of<T = never, H extends StateHelperAny = StateHelperAny>(
  sov: NoInfer<T> | StateRESW<T, H>,
): sov is StateRESW<T, H>;
function state_of<T = never, H extends StateHelperAny = StateHelperAny>(
  sov: NoInfer<T> | StateROAW<T, H>,
): sov is StateROAW<T, H>;
function state_of<T = never, H extends StateHelperAny = StateHelperAny>(
  sov: NoInfer<T> | StateREAW<T, H>,
): sov is StateREAW<T, H>;
function state_of<T = never, H extends StateHelperAny = StateHelperAny>(
  sov: NoInfer<T> | StateROS<T, H>,
): sov is StateROS<T, H>;
function state_of<T = never, H extends StateHelperAny = StateHelperAny>(
  sov: NoInfer<T> | StateRES<T, H>,
): sov is StateRES<T, H>;
function state_of<T = never, H extends StateHelperAny = StateHelperAny>(
  sov: NoInfer<T> | StateROA<T, H>,
): sov is StateROA<T, H>;
function state_of<T = never, H extends StateHelperAny = StateHelperAny>(
  sov: NoInfer<T> | StateREA<T, H>,
): sov is StateREA<T, H>;
function state_of(sov: unknown): sov is State<unknown, any>;
function state_of(sov: unknown): boolean {
  return Boolean(sov && (sov as { [STATE_KEY]: boolean })[STATE_KEY]);
}

export const IS = {
  state(s: any): s is State<any, any> {
    return Boolean(s && (s as { [STATE_KEY]: boolean })[STATE_KEY]);
  },
  /**Narrows a StateOrVal to its state, the else branch is the initial value
   * Unlike state it keeps the exact state type, so a StateOrValROSW narrows to StateROSW, also in generic code
   * The value type is only inferred from the state part, see as_state*/
  state_of,
  rea(s: any): s is StateREA<any> {
    return Boolean(s && (s as { [STATE_KEY]: boolean })[STATE_KEY]);
  },
  roa(s: any): s is StateROA<any> {
    return (
      Boolean(s && (s as { [STATE_KEY]: boolean })[STATE_KEY]) &&
      (s as State<any>).rok
    );
  },
  res(s: any): s is StateRES<any> {
    return (
      Boolean(s && (s as { [STATE_KEY]: boolean })[STATE_KEY]) &&
      (s as State<any>).rsync
    );
  },
  ros(s: any): s is StateROS<any> {
    return (
      Boolean(s && (s as { [STATE_KEY]: boolean })[STATE_KEY]) &&
      (s as State<any>).rsync &&
      (s as State<any>).rok
    );
  },
  reaw(s: any): s is StateREAW<any> {
    return (
      Boolean(s && (s as { [STATE_KEY]: boolean })[STATE_KEY]) &&
      (s as State<any>).writable
    );
  },
  roaw(s: any): s is StateROAW<any> {
    return (
      Boolean(s && (s as { [STATE_KEY]: boolean })[STATE_KEY]) &&
      (s as State<any>).writable &&
      (s as State<any>).rok
    );
  },
  resw(s: any): s is StateRESW<any> {
    return (
      Boolean(s && (s as { [STATE_KEY]: boolean })[STATE_KEY]) &&
      (s as State<any>).writable &&
      (s as State<any>).rsync
    );
  },
  rosw(s: any): s is StateROSW<any> {
    return (
      Boolean(s && (s as { [STATE_KEY]: boolean })[STATE_KEY]) &&
      (s as State<any>).writable &&
      (s as State<any>).rsync &&
      (s as State<any>).rok
    );
  },
  resws(s: any): s is StateRESWS<any> {
    return (
      Boolean(s && (s as { [STATE_KEY]: boolean })[STATE_KEY]) &&
      (s as State<any>).wsync
    );
  },
  rosws(s: any): s is StateROSWS<any> {
    return (
      Boolean(s && (s as { [STATE_KEY]: boolean })[STATE_KEY]) &&
      (s as State<any>).wsync &&
      (s as State<any>).rok
    );
  },
};
