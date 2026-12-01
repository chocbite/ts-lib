import { sync_reject, sync_resolve } from "#common";
import {
  err,
  none,
  ok,
  type OptionNone,
  type ResultInferOk as RIOK,
  type ResultOk as RO,
  err_nice,
  type NiceError,
} from "#result";
import { not_writable, state_errors } from "./errors";
import { StateBase } from "./base";
import {
  ARRAY,
  STATE_ARRAY_READ_KEY as SARK,
  type StateArrayRead as SAR,
  type StateArrayReadTypes as SART,
} from "./helpers/array";
import {
  type StateNoHelper as NoHelper,
  type StateNoHelperSync as NoHelperSync,
} from "./helpers/helpers";
import {
  OBJECT,
  STATE_OBJECT_READ_KEY as SORK,
  type StateObjectRead as SOR,
  type StateObjectReadTypes as SORT,
} from "./helpers/object";
import type {
  StateHelper as Helper,
  StateHelperSync as HelperSync,
  HelperRelated as HELToREL,
  StateResult as SR,
  StateReadType as SRT,
  State,
  StateREA,
  StateREAW,
  StateRES,
  StateResult,
  StateRESW,
  StateROA,
  StateROAW,
  StateROS,
  StateROSW,
  StateRESWS,
  StateROSWS,
  StateWriteType as SWT,
  StateWriteOf,
} from "./types";

//##################################################################################################################################################
//      _________     _______  ______  _____
//     |__   __\ \   / /  __ \|  ____|/ ____|
//        | |   \ \_/ /| |__) | |__  | (___
//        | |    \   / |  ___/|  __|  \___ \
//        | |     | |  | |    | |____ ____) |
//        |_|     |_|  |_|    |______|_____/

/**What a local state giving results of type RRT is written with, see StateWriteType*/
type W<RRT extends StateResult<any>> = StateWriteOf<RRT>;

type Setter<
  RRT extends StateResult<any>,
  HEL extends Helper<RRT, W<RRT>, any>,
> = (
  value: W<RRT>,
  state: Owner<RRT, HEL>,
  old?: RRT,
) => PromiseLike<StateResult<void>>;

/**The setter of a state with sync writes, it gives its result directly*/
type SetterSync<
  RRT extends StateResult<any>,
  HEL extends Helper<RRT, W<RRT>, any>,
> = (
  value: W<RRT>,
  state: Owner<RRT, HEL>,
  old?: RRT,
) => StateResult<void>;

/**Init of a delayed state, func gives the first value, running while it does*/
interface DelayedInit<RRT> {
  func: (() => PromiseLike<RRT>) | undefined;
  running: boolean;
}

export interface Owner<
  RRT extends StateResult<any>,
  HEL extends Helper<RRT, W<RRT>, any>,
> {
  /**Changes state value */
  set(value: RRT | RO<SRT<RIOK<RRT>>>): void;
  /**Changes state value to a ResultOk value */
  set_ok(value: RIOK<RRT> | SRT<RIOK<RRT>>): void;
  /**Changes state setter function, if done on a none writable state, it will become writable */
  setter?: Setter<RRT, HEL>;
  /**Returns state as a simple state type */
  readonly state: State<RIOK<RRT>, HELToREL<HEL>>;
  /**Sets the state that decides if writing is allowed right now, undefined removes the gate */
  set_write_enabled(gate: State<boolean> | undefined): void;
  /**Sets a function to be called when the state is initially subscribed to */
  set_onsub(func: () => void): void;
  /**Sets a function to be called when the state is terminally unsubscribed from */
  set_onunsub(func: () => void): void;
  /**Array operations when the state is an array type */
  readonly array: RRT extends SR<readonly any[]> ? LocalArrayOwner<RRT> : never;
  /**Object operations when the state is an object record type */
  readonly object: RRT extends SR<readonly any[]>
    ? never
    : RRT extends SR<Record<string, any>>
      ? LocalObjectOwner<RRT>
      : never;
}

/**The owner of a state with sync writes, its setter is sync and its write gate a sync state*/
export type OwnerSync<
  RRT extends StateResult<any>,
  HEL extends Helper<RRT, W<RRT>, any>,
> = Omit<Owner<RRT, HEL>, "setter" | "set_write_enabled"> & {
  /**Changes state setter function, it must give its result directly */
  setter: SetterSync<RRT, HEL>;
  /**Sets the sync state that decides if writing is allowed right now, undefined removes the gate */
  set_write_enabled(gate: StateRES<boolean> | undefined): void;
};

export type StateLocalROS<
  T,
  HEL extends Helper<RO<T>, SWT<T>, any> = any,
> = StateROS<T, HELToREL<HEL>> &
  Owner<RO<T>, HEL> & {
    readonly read_only: StateROS<T, HELToREL<HEL>>;
    readonly read_write?: StateROSW<T, HELToREL<HEL>>;
  };

export type StateLocalRES<
  T,
  HEL extends Helper<RO<T>, SWT<T>, any> = any,
> = StateRES<T, HELToREL<HEL>> &
  Owner<StateResult<T>, HEL> & {
    set_err(error: NiceError): void;
    readonly read_only: StateRES<T, HELToREL<HEL>>;
    readonly read_write?: StateRESW<T, HELToREL<HEL>>;
  };

export type StateLocalROA<
  T,
  HEL extends Helper<RO<T>, SWT<T>, any> = any,
> = StateROA<T, HELToREL<HEL>> &
  Owner<RO<T>, HEL> & {
    readonly read_only: StateROA<T, HELToREL<HEL>>;
    readonly read_write?: StateROAW<T, HELToREL<HEL>>;
  };

export type StateLocalREA<
  T,
  HEL extends Helper<RO<T>, SWT<T>, any> = any,
> = StateREA<T, HELToREL<HEL>> &
  Owner<StateResult<T>, HEL> & {
    set_err(error: NiceError): void;
    readonly read_only: StateREA<T, HELToREL<HEL>>;
    readonly read_write?: StateREAW<T, HELToREL<HEL>>;
  };

export type StateLocalROSW<
  T,
  HEL extends Helper<RO<T>, SWT<T>, any> = any,
> = StateROSW<T, HELToREL<HEL>> &
  Owner<RO<T>, HEL> & {
    setter: Setter<RO<T>, HEL>;
    readonly read_only: StateROS<T, HELToREL<HEL>>;
    readonly read_write: StateROSW<T, HELToREL<HEL>>;
  };

export type StateLocalRESW<
  T,
  HEL extends Helper<RO<T>, SWT<T>, any> = any,
> = StateRESW<T, HELToREL<HEL>> &
  Owner<StateResult<T>, HEL> & {
    set_err(error: NiceError): void;
    readonly read_only: StateRES<T, HELToREL<HEL>>;
    readonly read_write: StateRESW<T, HELToREL<HEL>>;
  };

export type StateLocalROSWS<
  T,
  HEL extends HelperSync<RO<T>, SWT<T>, any> = any,
> = StateROSWS<T, HELToREL<HEL>> &
  OwnerSync<RO<T>, HEL> & {
    readonly read_only: StateROS<T, HELToREL<HEL>>;
    readonly read_write: StateROSWS<T, HELToREL<HEL>>;
  };

export type StateLocalRESWS<
  T,
  HEL extends HelperSync<RO<T>, SWT<T>, any> = any,
> = StateRESWS<T, HELToREL<HEL>> &
  OwnerSync<StateResult<T>, HEL> & {
    set_err(error: NiceError): void;
    readonly read_only: StateRES<T, HELToREL<HEL>>;
    readonly read_write: StateRESWS<T, HELToREL<HEL>>;
  };

export type StateLocalROAW<
  T,
  HEL extends Helper<RO<T>, SWT<T>, any> = any,
> = StateROAW<T, HELToREL<HEL>> &
  Owner<RO<T>, HEL> & {
    readonly read_only: StateROA<T, HELToREL<HEL>>;
    readonly read_write: StateROAW<T, HELToREL<HEL>>;
  };

export type StateLocalREAW<
  T,
  HEL extends Helper<RO<T>, SWT<T>, any> = any,
> = StateREAW<T, HELToREL<HEL>> &
  Owner<StateResult<T>, HEL> & {
    set_err(error: NiceError): void;
    readonly read_only: StateREA<T, HELToREL<HEL>>;
    readonly read_write: StateREAW<T, HELToREL<HEL>>;
  };

//##################################################################################################################################################
//               _____  _____        __     __
//         /\   |  __ \|  __ \     /\\ \   / /
//        /  \  | |__) | |__) |   /  \\ \_/ /
//       / /\ \ |  _  /|  _  /   / /\ \\   /
//      / ____ \| | \ \| | \ \  / ____ \| |
//     /_/    \_\_|  \_\_|  \_\/_/    \_\_|

export class LocalArrayOwner<T extends StateResult<SAR<any>>> {
  #local: RXXX<T, any>;
  constructor(local: RXXX<T, any>) {
    this.#local = local;
  }
  get get(): Readonly<RIOK<T>> {
    return this.#local.get().unwrap_or([]) as RIOK<T>;
  }
  /** Sorts the elements of an array in place and returns the LocalArrayOwner instance.
   * @param fn — Function used to determine the order of the elements. */
  sort(fn: (a: RIOK<T>[number], b: RIOK<T>[number]) => number): this {
    const arr = this.#local.get().unwrap_or<RIOK<T>>([] as RIOK<T>);
    (arr as any[]).sort(fn);
    arr[SARK] = [{ type: "fresh", items: arr }];
    this.#local.set(ok(arr) as T);
    delete arr[SARK];
    return this;
  }
  /** Appends new elements to the end of an array, and returns the new length of the array.
   * @param items — New elements to add to the array.*/
  push(...items: RIOK<T>): number {
    const arr = this.#local.get().unwrap_or<RIOK<T>>([] as RIOK<T>);
    if (items.length === 0) return arr.length;
    const index = arr.length;
    const new_len = (arr as any[]).push(...items);
    arr[SARK] = [{ type: "added", index, items }];
    this.#local.set(ok(arr) as T);
    delete arr[SARK];
    return new_len;
  }
  /** Inserts new elements at the start of an array, and returns the new length of the array.
   * @param items — Elements to insert at the start of the array.*/
  unshift(...items: RIOK<T>): number {
    const arr = this.#local.get().unwrap_or<RIOK<T>>([] as RIOK<T>);
    if (items.length === 0) return arr.length;
    const new_len = (arr as any[]).unshift(...items);
    arr[SARK] = [{ type: "added", index: 0, items }];
    this.#local.set(ok(arr) as T);
    delete arr[SARK];
    return new_len;
  }
  /**Removes the last element from an array and returns it. If the array is empty, undefined is returned and the array is not modified. */
  pop(): RIOK<T> | undefined {
    const r = this.#local.get();
    if (r.err) return undefined;
    const arr = r.value;
    const l = arr.length;
    const p = (arr as RIOK<T>[number][]).pop();
    if (arr.length < l) {
      arr[SARK] = [{ type: "removed", index: arr.length, items: [p!] }];
      this.#local.set(ok(arr) as T);
      delete arr[SARK];
    }
    return p;
  }
  /**Removes the first element from an array and returns it. If the array is empty, undefined is returned and the array is not modified. */
  shift(): RIOK<T> | undefined {
    const r = this.#local.get();
    if (r.err) return undefined;
    const arr = r.value;
    const l = arr.length;
    const s = (arr as RIOK<T>[number][]).shift();
    if (arr.length < l) {
      arr[SARK] = [{ type: "removed", index: 0, items: [s!] }];
      this.#local.set(ok(arr) as T);
      delete arr[SARK];
    }
    return s;
  }
  /**Removes all elements that are equal to the given value from an array*/
  delete(val: RIOK<T>[number]): this {
    const arr = this.#local.get().unwrap_or<RIOK<T>>([] as RIOK<T>);
    const operations = [] as SART<RIOK<T>>[];
    for (let i = 0; i < arr.length; i++)
      if (arr[i] === val) {
        (arr as any[]).splice(i, 1);
        operations.push({ type: "removed", index: i, items: [val] });
        i--;
      }
    arr[SARK] = operations;
    this.#local.set(ok(arr) as T);
    delete arr[SARK];
    return this;
  }
  /**Changes elements at the specified index in an array*/
  change(index: number, ...items: RIOK<T>): this {
    if (items.length === 0) return this;
    const arr = this.#local.get().unwrap_or<RIOK<T>>([] as RIOK<T>);
    const old_length = arr.length;
    for (let i = 0; i < items.length; i++)
      (arr as RIOK<T>[number][])[index + i] = (items as RIOK<T>[number][])[i];
    const operations = [] as SART<RIOK<T>>[];
    const changed_length = Math.max(
      0,
      Math.min(items.length, old_length - index),
    );
    if (changed_length > 0)
      operations.push({
        type: "changed",
        index,
        items: items.slice(0, changed_length),
      });
    if (changed_length < items.length)
      operations.push({
        type: "added",
        index: index + changed_length,
        items: items.slice(changed_length),
      });
    arr[SARK] = operations;
    this.#local.set(ok(arr) as T);
    delete arr[SARK];
    return this;
  }
  /**Removes elements from an array and, if necessary, inserts new elements in their place, returning the deleted elements.
   * @param start — The zero-based location in the array from which to start removing elements.
   * @param deleteCount — The number of elements to remove. If value of this argument is either a negative number, zero, undefined, or a type that cannot be converted to an integer, the function will evaluate the argument as zero and not remove any elements.
   * @param items — Elements to insert into the array in place of the deleted elements.
   * @returns — An array containing the elements that were deleted.*/
  splice(
    index: number,
    delete_count: number = 0,
    ...items: RIOK<T>
  ): RIOK<T> {
    const arr = this.#local.get().unwrap_or<RIOK<T>>([] as RIOK<T>);
    const removed = (arr as any[]).splice(index, delete_count, ...items);
    const operations = [] as SART<RIOK<T>>[];
    if (removed.length > 0)
      operations.push({ type: "removed", index: index, items: removed });
    if (items.length > 0)
      operations.push({ type: "added", index: index, items });
    arr[SARK] = operations;
    this.#local.set(ok(arr) as T);
    delete arr[SARK];
    return removed as RIOK<T>;
  }
  /**Moves elements within the array from one position to another.
   * @param from_index — The zero-based index from which to start taking elements.
   * @param to_index — The zero-based index at which to insert the elements (after they have been removed).
   * @param count — The number of elements to move. Defaults to 1.
   * @returns — this, for chaining.*/
  move(from_index: number, to_index: number, count: number = 1): this {
    const arr = this.#local.get().unwrap_or<RIOK<T>>([] as RIOK<T>);
    if (count <= 0 || from_index < 0 || from_index >= arr.length) return this;
    const capped = Math.min(count, arr.length - from_index);
    const items = (arr as RIOK<T>[number][]).splice(from_index, capped);
    (arr as RIOK<T>[number][]).splice(to_index, 0, ...items);
    arr[SARK] = [{ type: "moved", from_index, to_index, items }];
    this.#local.set(ok(arr) as T);
    delete arr[SARK];
    return this;
  }
}

//##################################################################################################################################################
//       ____  ____       _ ______ _____ _______
//      / __ \|  _ \     | |  ____/ ____|__   __|
//     | |  | | |_) |    | | |__ | |      | |
//     | |  | |  _ < _   | |  __|| |      | |
//     | |__| | |_) | |__| | |___| |____  | |
//      \____/|____/ \____/|______\\_____||_|

type WithObjReadKey<T> = { [SORK]?: SORT<T>[] };

export class LocalObjectOwner<T extends StateResult<Record<string, any>>> {
  #local: RXXX<T, any>;
  constructor(local: RXXX<T, any>) {
    this.#local = local;
  }
  get get(): Readonly<RIOK<T>> {
    return this.#local.get().unwrap_or({}) as RIOK<T>;
  }
  /**Adds a key-value pair to the object
   * @param key — The key to add.
   * @param value — The value to add.*/
  add(key: string, value: RIOK<T>[string]): this {
    const obj = this.#local.get().unwrap_or<RIOK<T>>({} as RIOK<T>);
    const items = { [key]: value } as Record<string, RIOK<T>[string]>;
    (obj as Record<string, any>)[key] = value;
    (obj as RIOK<T> & WithObjReadKey<RIOK<T>[string]>)[SORK] = [
      { type: "added", items },
    ];
    this.#local.set(ok(obj) as T);
    delete (obj as RIOK<T> & WithObjReadKey<RIOK<T>[string]>)[SORK];
    return this;
  }
  /**Removes a key-value pair from the object
   * @param key — The key to remove.*/
  remove(key: string): this {
    const obj = this.#local.get().unwrap_or<RIOK<T>>({} as RIOK<T>);
    if (!(key in (obj as Record<string, any>))) return this;
    const removed: Record<string, RIOK<T>[string]> = {
      [key]: (obj as Record<string, RIOK<T>[string]>)[key]!,
    };
    delete (obj as Record<string, RIOK<T>[string]>)[key];
    (obj as RIOK<T> & WithObjReadKey<RIOK<T>[string]>)[SORK] = [
      { type: "removed", items: removed },
    ];
    this.#local.set(ok(obj) as T);
    delete (obj as RIOK<T> & WithObjReadKey<RIOK<T>[string]>)[SORK];
    return this;
  }
  /**Changes the value for a key in the object
   * @param key — The key to change.
   * @param value — The new value.*/
  change(key: string, value: RIOK<T>[string]): this {
    const obj = this.#local.get().unwrap_or<RIOK<T>>({} as RIOK<T>);
    const items = { [key]: value } as Record<string, RIOK<T>[string]>;
    (obj as Record<string, any>)[key] = value;
    (obj as RIOK<T> & WithObjReadKey<RIOK<T>[string]>)[SORK] = [
      { type: "changed", items },
    ];
    this.#local.set(ok(obj) as T);
    delete (obj as RIOK<T> & WithObjReadKey<RIOK<T>[string]>)[SORK];
    return this;
  }
}

//##################################################################################################################################################
//       _____ _                _____ _____
//      / ____| |        /\    / ____/ ____|
//     | |    | |       /  \  | (___| (___
//     | |    | |      / /\ \  \___ \\___ \
//     | |____| |____ / ____ \ ____) |___) |
//      \_____|______/_/    \_\_____/_____/

/**Flags of a local state, in one field so a state with sync writes is no bigger than one without*/
const ROK = 1;
/**Sync from the start, lazy states included, a delayed state is sync once it has a value*/
const RSYNC = 2;
/**Writes synchronously, its setter is a SetterSync*/
const WSYNC = 4;

class RXXX<
  RRT extends StateResult<any>,
  HEL extends Helper<RRT, W<RRT>, OptionNone>,
>
  extends StateBase<RRT, HELToREL<HEL>>
  implements Owner<RRT, HEL>
{
  constructor(
    init:
      | [0, boolean, RRT]
      | [1, boolean, () => RRT]
      | [2, boolean, (() => PromiseLike<RRT>) | undefined],
    helper?: HEL,
    setter?: Setter<RRT, HEL> | SetterSync<RRT, HEL> | true,
    wsync?: boolean,
  ) {
    super();
    if (helper) this.#helper = helper;
    this.#flags = (init[1] ? ROK : 0) | (init[0] !== 2 ? RSYNC : 0) | (wsync ? WSYNC : 0);
    if (setter !== true) this.#setter = setter;
    if (init[0] === 0) {
      if (setter === true) this.#setter = this.#default_setter(init[2]);
      this.set(init[2]);
    } else if (setter === true) this.#setter = this.#default_setter(undefined);
  }

  #default_setter(type?: StateResult<any>): Setter<RRT, HEL> | SetterSync<RRT, HEL> {
    return this.#flags & WSYNC ? this.#make_setter_sync(type) : this.#make_setter(type);
  }

  /**Gives the state its first value from its init, without telling subscribers, used by RXXXInit*/
  protected init_value(value: RRT, on_change: boolean): void {
    this.#value = value;
    if (on_change) this.#helper?.on_change(value);
  }

  #helper?: Helper<any, any, any>;

  #value?: RRT;
  /**A SetterSync when the state writes synchronously, see WSYNC*/
  #setter?: Setter<RRT, HEL> | SetterSync<RRT, HEL>;

  #make_setter(type?: StateResult<any>): Setter<RRT, HEL> {
    if (type === undefined || type.err) {
      return (value, state, old) => {
        if (old && !old.err && value === old.value)
          return sync_resolve(ok(undefined));
        if (this.#helper) {
          return this.#helper.check(value).then((e) => {
            if (e.err) return err(e.error);
            if (ARRAY.is_write(e.value))
              ARRAY.read_set(
                ARRAY.write_apply(e.value, old?.unwrap_or(undefined) as never),
                state.set_ok.bind(state) as (value: any[] | SAR<any>) => void,
              );
            else if (OBJECT.is_write(e.value))
              OBJECT.read_set(
                OBJECT.write_apply(e.value, old?.unwrap_or(undefined) as never),
                state.set_ok.bind(state) as (
                  value: Record<PropertyKey, any> | SOR<any>,
                ) => void,
              );
            else state.set_ok(e.value as RIOK<RRT>);
            return ok(undefined);
          });
        }
        if (ARRAY.is_write(value))
          ARRAY.read_set(
            ARRAY.write_apply(value, old?.unwrap_or(undefined) as never),
            state.set_ok.bind(state) as (value: any[] | SAR<any>) => void,
          );
        else if (OBJECT.is_write(value))
          OBJECT.read_set(
            OBJECT.write_apply(value, old?.unwrap_or(undefined) as never),
            state.set_ok.bind(state) as (
              value: Record<PropertyKey, any> | SOR<any>,
            ) => void,
          );
        else state.set_ok(value);
        return sync_resolve(ok(undefined));
      };
    } else if (typeof type.value !== "object") {
      return (value, state, old) => {
        if (old && !old.err && value === old.value)
          return sync_resolve(ok(undefined));
        if (this.#helper)
          return this.#helper.check(value).then((e) => {
            if (e.err) return err(e.error);
            return ok(state.set_ok(e.value as RIOK<RRT>));
          });
        return sync_resolve(ok(state.set_ok(value as RIOK<RRT>)));
      };
    } else if (Array.isArray(type.value)) {
      return (value, state, old) => {
        if (old && !old.err && value === old.value)
          return sync_resolve(ok(undefined));
        if (this.#helper) {
          return this.#helper.check(value).then((e) => {
            if (e.err) return err(e.error);
            if (ARRAY.is_write(e.value))
              ARRAY.read_set(
                ARRAY.write_apply(e.value, old?.unwrap_or([]) as never),
                state.set_ok.bind(state) as (value: any[] | SAR<any>) => void,
              );
            else state.set_ok(e.value as RIOK<RRT>);
            return ok(undefined);
          });
        }
        if (ARRAY.is_write(value))
          ARRAY.read_set(
            ARRAY.write_apply(value, old?.unwrap_or([]) as never),
            state.set_ok.bind(state) as (value: any[] | SAR<any>) => void,
          );
        else state.set_ok(value);
        return sync_resolve(ok(undefined));
      };
    } else {
      return (value, state, old) => {
        if (old && !old.err && value === old.value)
          return sync_resolve(ok(undefined));
        if (this.#helper) {
          return this.#helper.check(value).then((e) => {
            if (e.err) return err(e.error);
            if (OBJECT.is_write(e.value))
              OBJECT.read_set(
                OBJECT.write_apply(e.value, old?.unwrap_or({}) as never),
                state.set_ok.bind(state) as (
                  value: Record<PropertyKey, any> | SOR<any>,
                ) => void,
              );
            else state.set_ok(e.value as RIOK<RRT>);
            return ok(undefined);
          });
        }
        if (OBJECT.is_write(value))
          OBJECT.read_set(
            OBJECT.write_apply(value, old?.unwrap_or({}) as never),
            state.set_ok.bind(state) as (
              value: Record<PropertyKey, any> | SOR<any>,
            ) => void,
          );
        else state.set_ok(value as RIOK<RRT>);
        return sync_resolve(ok(undefined));
      };
    }
  }

  /**The default setter of a state with sync writes, like make_setter, with the sync checks of the helper.
   * Kept apart from make_setter, so writes of the other states do not get slower*/
  #make_setter_sync(type?: StateResult<any>): SetterSync<RRT, HEL> {
    if (type === undefined || type.err) {
      return (value, state, old) => {
        if (old && !old.err && value === old.value) return ok(undefined);
        if (this.#helper) {
          const e = (this.#helper as HelperSync<RRT, W<RRT>, any>).check_sync(value);
          if (e.err) return err(e.error);
          value = e.value;
        }
        if (ARRAY.is_write(value))
          ARRAY.read_set(
            ARRAY.write_apply(value, old?.unwrap_or(undefined) as never),
            state.set_ok.bind(state) as (value: any[] | SAR<any>) => void,
          );
        else if (OBJECT.is_write(value))
          OBJECT.read_set(
            OBJECT.write_apply(value, old?.unwrap_or(undefined) as never),
            state.set_ok.bind(state) as (
              value: Record<PropertyKey, any> | SOR<any>,
            ) => void,
          );
        else state.set_ok(value);
        return ok(undefined);
      };
    } else if (typeof type.value !== "object") {
      return (value, state, old) => {
        if (old && !old.err && value === old.value) return ok(undefined);
        if (this.#helper) {
          const e = (this.#helper as HelperSync<RRT, W<RRT>, any>).check_sync(value);
          if (e.err) return err(e.error);
          value = e.value;
        }
        state.set_ok(value as RIOK<RRT>);
        return ok(undefined);
      };
    } else if (Array.isArray(type.value)) {
      return (value, state, old) => {
        if (old && !old.err && value === old.value) return ok(undefined);
        if (this.#helper) {
          const e = (this.#helper as HelperSync<RRT, W<RRT>, any>).check_sync(value);
          if (e.err) return err(e.error);
          value = e.value;
        }
        if (ARRAY.is_write(value))
          ARRAY.read_set(
            ARRAY.write_apply(value, old?.unwrap_or([]) as never),
            state.set_ok.bind(state) as (value: any[] | SAR<any>) => void,
          );
        else state.set_ok(value);
        return ok(undefined);
      };
    } else {
      return (value, state, old) => {
        if (old && !old.err && value === old.value) return ok(undefined);
        if (this.#helper) {
          const e = (this.#helper as HelperSync<RRT, W<RRT>, any>).check_sync(value);
          if (e.err) return err(e.error);
          value = e.value;
        }
        if (OBJECT.is_write(value))
          OBJECT.read_set(
            OBJECT.write_apply(value, old?.unwrap_or({}) as never),
            state.set_ok.bind(state) as (
              value: Record<PropertyKey, any> | SOR<any>,
            ) => void,
          );
        else state.set_ok(value as RIOK<RRT>);
        return ok(undefined);
      };
    }
  }

  //#Owner Context
  set(value: RRT | RO<SRT<RIOK<RRT>>>) {
    //The same primitive value again changes nothing, objects and arrays can have changed in place, errors always tell
    const old = this.#value;
    if (old && old.ok && value.ok && old.value === value.value) {
      const kind = typeof value.value;
      if (value.value === null || (kind !== "object" && kind !== "function")) return;
    }
    this.#helper?.on_change(value);
    this.update_subs((this.#value = value as RRT));
  }
  set_ok(value: RIOK<RRT> | SRT<RIOK<RRT>>): void {
    this.set(ok(value) as RRT);
  }
  set_err(error: NiceError): void {
    this.set(err(error) as RRT);
  }
  //A SetterSync on a state with sync writes, the owner types decide which
  set setter(setter: Setter<RRT, HEL> | undefined) {
    this.#setter = setter;
  }
  get setter(): Setter<RRT, HEL> | undefined {
    return this.#setter as Setter<RRT, HEL> | undefined;
  }
  get state() {
    return this as State<RIOK<RRT>, HELToREL<HEL>>;
  }
  get read_only() {
    return this.read_only_view() as State<RIOK<RRT>, HELToREL<HEL>>;
  }
  get read_write() {
    return this.#setter
      ? (this as State<RIOK<RRT>, HELToREL<HEL>>)
      : undefined;
  }
  set_write_enabled(gate: State<boolean> | undefined): void {
    super.set_write_enabled(gate);
  }
  #on_sub?: () => void;
  #on_unsub?: () => void;
  set_onsub(func: () => void): void {
    this.#on_sub = func;
  }
  set_onunsub(func: () => void): void {
    this.#on_unsub = func;
  }
  protected on_sub(): void {
    this.#on_sub?.();
  }
  protected on_unsub(): void {
    this.#on_unsub?.();
  }
  #array?: LocalArrayOwner<RRT>;
  get array(): RRT extends SR<readonly any[]> ? LocalArrayOwner<RRT> : never {
    return (this.#array ??= new LocalArrayOwner(this)) as RRT extends SR<
      readonly any[]
    >
      ? LocalArrayOwner<RRT>
      : never;
  }
  #object?: LocalObjectOwner<RRT>;
  get object(): RRT extends SR<readonly any[]>
    ? never
    : RRT extends SR<Record<string, any>>
      ? LocalObjectOwner<RRT>
      : never {
    return (this.#object ??= new LocalObjectOwner(this)) as RRT extends SR<
      readonly any[]
    >
      ? never
      : RRT extends SR<Record<string, any>>
        ? LocalObjectOwner<RRT>
        : never;
  }

  //#Reader Context
  /**ROK, RSYNC and WSYNC*/
  #flags: number;
  get rok(): boolean {
    return (this.#flags & ROK) !== 0;
  }
  //Lazy states are sync before their first read, delayed states once they have a value
  get rsync(): boolean {
    return (this.#flags & RSYNC) !== 0 || Boolean(this.#value);
  }
  read(): PromiseLike<RRT> {
    try {
      return sync_resolve(this.get());
    } catch (error) {
      //A lazy init function can throw
      return sync_reject(error);
    }
  }
  /**Kept to the field alone, plain states are the most common and get is their most common read*/
  get(): RRT {
    return this.#value!;
  }
  ok(): RIOK<RRT> {
    return (this.get() as RO<RIOK<RRT>>).value;
  }
  related(): HELToREL<HEL> {
    return (this.#helper?.related() ?? none()) as HELToREL<HEL>;
  }

  //#Writer Context
  get writable(): boolean {
    return this.#setter !== undefined;
  }
  get wsync(): boolean {
    return (this.#flags & WSYNC) !== 0;
  }
  write(value: W<RRT>): PromiseLike<StateResult<void>> {
    if (this.#flags & WSYNC) return sync_resolve(this.write_sync(value));
    const setter = this.#setter as Setter<RRT, HEL> | undefined;
    if (!setter) return sync_resolve(not_writable());
    return this.write_gated(() => setter(value, this, this.#value));
  }
  //The sync methods are only in the types of states with sync writes, the others give the not writable error
  write_sync(value: W<RRT>): StateResult<void> {
    const setter = this.#setter as SetterSync<RRT, HEL> | undefined;
    if (!setter || !(this.#flags & WSYNC)) return not_writable();
    return this.write_closed_sync() ?? setter(value, this, this.#value);
  }
  limit_sync(value: W<RRT>): StateResult<W<RRT>> {
    if (!(this.#flags & WSYNC)) return not_writable();
    return (this.#helper as HelperSync<RRT, W<RRT>, any> | undefined)?.limit_sync(value) ?? ok(value);
  }
  check_sync(value: W<RRT>): StateResult<W<RRT>> {
    if (!(this.#flags & WSYNC)) return not_writable();
    return (
      this.write_closed_sync() ??
      (this.#helper as HelperSync<RRT, W<RRT>, any> | undefined)?.check_sync(value) ??
      ok(value)
    );
  }
  limit(value: W<RRT>): PromiseLike<StateResult<W<RRT>>> {
    return this.#helper?.limit(value) ?? sync_resolve(ok(value));
  }
  check(value: W<RRT>): PromiseLike<StateResult<W<RRT>>> {
    return this.write_gated(
      () => this.#helper?.check(value) ?? sync_resolve(ok(value)),
    );
  }
}

/**Lazy and delayed local states, plain states are RXXX, so their get stays a field read.
 * One class for both, so a call site seeing any local state sees at most two shapes*/
class RXXXInit<
  RRT extends StateResult<any>,
  HEL extends Helper<RRT, W<RRT>, OptionNone>,
> extends RXXX<RRT, HEL> {
  constructor(
    init: [1, boolean, () => RRT] | [2, boolean, (() => PromiseLike<RRT>) | undefined],
    helper?: HEL,
    setter?: Setter<RRT, HEL> | SetterSync<RRT, HEL> | true,
    wsync?: boolean,
  ) {
    super(init, helper, setter, wsync);
    this.#init = init[0] === 1 ? init[2] : { func: init[2], running: false };
  }

  /**Gives the state its first value, undefined once it has one.
   * Lazy states, a function: run by the first get.
   * Delayed states, a DelayedInit: started by the first read, readers wait until the state has a value.
   * A field instead of methods put on the instance, so the state keeps one shape for V8*/
  #init?: (() => RRT) | DelayedInit<RRT>;

  get(): RRT {
    const init = this.#init;
    if (typeof init === "function") {
      //Cleared first, an init function that throws is not run again
      this.#init = undefined;
      this.init_value(init(), false);
    }
    return super.get();
  }
  read(): PromiseLike<RRT> {
    const init = this.#init;
    if (init && typeof init !== "function") return this.#read_delayed(init);
    return super.read();
  }
  set(value: RRT | RO<SRT<RIOK<RRT>>>) {
    const init = this.#init;
    if (init) {
      //A delayed state tells its waiting readers, a lazy state never runs its init function
      if (typeof init !== "function") this.ful_r_prom(value as RRT);
      this.#init = undefined;
    }
    super.set(value);
  }

  /**A read of a delayed state before it has a value, starts the init function once*/
  #read_delayed(init: DelayedInit<RRT>): PromiseLike<RRT> {
    if (init.func && !init.running) {
      init.running = true;
      void this.#run_delayed(init, init.func);
    }
    return this.append_r_prom();
  }

  async #run_delayed(init: DelayedInit<RRT>, func: () => PromiseLike<RRT>) {
    try {
      const value = await func();
      //A value set before init finishes wins over the init result
      if (this.#init !== init) return;
      this.#init = undefined;
      this.init_value(value, true);
      this.ful_r_prom(value);
    } catch (e) {
      console.error("Failed to initialize delayed RO state: ", e, this);
      if (this.#init !== init) return;
      //Ok states have no error value, reads wait for a set or retry init on next read
      if (this.rok) return void (init.running = false);
      this.#init = undefined;
      const error = err_nice(
        state_errors.INIT_FAILED,
        e instanceof Error ? e : `Failed to initialize state: ${String(e)}`,
      ) as RRT;
      this.init_value(error, false);
      this.ful_r_prom(error);
    }
  }
}

/**Makes a plain local state, or a lazy or delayed one*/
function make_local<
  RRT extends StateResult<any>,
  HEL extends Helper<RRT, W<RRT>, OptionNone>,
>(
  init:
    | [0, boolean, RRT]
    | [1, boolean, () => RRT]
    | [2, boolean, (() => PromiseLike<RRT>) | undefined],
  helper?: HEL,
  setter?: Setter<RRT, HEL> | SetterSync<RRT, HEL> | true,
  wsync?: boolean,
): RXXX<RRT, HEL> {
  return init[0] === 0
    ? new RXXX<RRT, HEL>(init, helper, setter, wsync)
    : new RXXXInit<RRT, HEL>(init, helper, setter, wsync);
}

//##################################################################################################################################################
//       _______     ___   _  _____
//      / ____\ \   / / \ | |/ ____|
//     | (___  \ \_/ /|  \| | |
//      \___ \  \   / | . ` | |
//      ____) |  | |  | |\  | |____
//     |_____/   |_|  |_| \_|\_____|


/**Creates a sync ok state from an initial result.
 * @param init initial result for state or helper.*/
export function ros<
  T,
  HEL extends Helper<RO<T>, SWT<T>, any> = NoHelper,
>(init: (RO<T> | (() => RO<T>)) | [RO<T> | (() => RO<T>), HEL]) {
  const [i, h] = Array.isArray(init) ? [init[0], init[1]] : [init, undefined];
  return make_local<RO<T>, HEL>(
    typeof i === "function" ? [1, true, i] : [0, true, i],
    h,
  ) as StateLocalROS<T, HEL>;
}

/**Creates a sync ok state from an initial result.
 * @param init initial result for state or helper.*/
export function rosw<
  T,
  HEL extends Helper<RO<T>, SWT<T>, any> = NoHelper,
>(
  init: (RO<T> | (() => RO<T>)) | [RO<T> | (() => RO<T>), HEL],
  setter: Setter<RO<T>, HEL> | true = true,
) {
  const [i, h] = Array.isArray(init) ? [init[0], init[1]] : [init, undefined];
  return make_local<RO<T>, HEL>(
    typeof i === "function" ? [1, true, i] : [0, true, i],
    h,
    setter,
  ) as StateLocalROSW<T, HEL>;
}

/**Creates a sync state from an initial result.
 * @param init initial result for state.
 * @param helper functions to check and limit the value, and to return related states.*/
export function res<
  T,
  HEL extends Helper<SR<T>, SWT<T>, any> = NoHelper,
>(init: (SR<T> | (() => SR<T>)) | [SR<T> | (() => SR<T>), HEL]) {
  const [i, h] = Array.isArray(init) ? [init[0], init[1]] : [init, undefined];
  return make_local<SR<T>, HEL>(
    typeof i === "function" ? [1, false, i] : [0, false, i],
    h,
  ) as StateLocalRES<T, HEL>;
}

/**Creates a writable sync state from an initial result.
 * @param init initial result for state.
 * @param helper functions to check and limit the value, and to return related states.*/
export function resw<
  T,
  HEL extends Helper<SR<T>, SWT<T>, any> = NoHelper,
>(
  init: (SR<T> | (() => SR<T>)) | [SR<T> | (() => SR<T>), HEL],
  setter: Setter<SR<T>, HEL> | true = true,
) {
  const [i, h] = Array.isArray(init) ? [init[0], init[1]] : [init, undefined];
  return make_local<SR<T>, HEL>(
    typeof i === "function" ? [1, false, i] : [0, false, i],
    h,
    setter,
  ) as StateLocalRESW<T, HEL>;
}

/**Creates a writable sync ok state that writes synchronously, see write_sync.
 * Its setter gives its result directly, a helper must check synchronously, and its write gate is a sync state.
 * @param init initial result for state or helper.*/
export function rosws<
  T,
  HEL extends HelperSync<RO<T>, SWT<T>, any> = NoHelperSync,
>(
  init: (RO<T> | (() => RO<T>)) | [RO<T> | (() => RO<T>), HEL],
  setter: SetterSync<RO<T>, HEL> | true = true,
) {
  const [i, h] = Array.isArray(init) ? [init[0], init[1]] : [init, undefined];
  return make_local<RO<T>, HEL>(
    typeof i === "function" ? [1, true, i] : [0, true, i],
    h,
    setter,
    true,
  ) as unknown as StateLocalROSWS<T, HEL>;
}

/**Creates a writable sync state that writes synchronously, see write_sync.
 * Its setter gives its result directly, a helper must check synchronously, and its write gate is a sync state.
 * @param init initial result for state or helper.*/
export function resws<
  T,
  HEL extends HelperSync<SR<T>, SWT<T>, any> = NoHelperSync,
>(
  init: (SR<T> | (() => SR<T>)) | [SR<T> | (() => SR<T>), HEL],
  setter: SetterSync<SR<T>, HEL> | true = true,
) {
  const [i, h] = Array.isArray(init) ? [init[0], init[1]] : [init, undefined];
  return make_local<SR<T>, HEL>(
    typeof i === "function" ? [1, false, i] : [0, false, i],
    h,
    setter,
    true,
  ) as unknown as StateLocalRESWS<T, HEL>;
}

/**Creates an async ok state from an init function, called on first read.
 * @param init init function giving an ok result, or init function and helper.*/
export function roa<
  T,
  HEL extends Helper<RO<T>, SWT<T>, any> = NoHelper,
>(init?: (() => Promise<RO<T>>) | [() => Promise<RO<T>>, HEL]) {
  const [i, h] = Array.isArray(init) ? [init[0], init[1]] : [init, undefined];
  return make_local<RO<T>, HEL>([2, true, i], h) as StateLocalROA<T, HEL>;
}

/**Creates a writable async ok state from an init function, called on first read.
 * @param init init function giving an ok result, or init function and helper.*/
export function roaw<
  T,
  HEL extends Helper<RO<T>, SWT<T>, any> = NoHelper,
>(
  init?: (() => Promise<RO<T>>) | [() => Promise<RO<T>>, HEL],
  setter: Setter<RO<T>, HEL> | true = true,
) {
  const [i, h] = Array.isArray(init) ? [init[0], init[1]] : [init, undefined];
  return make_local<RO<T>, HEL>(
    [2, true, i],
    h,
    setter,
  ) as StateLocalROAW<T, HEL>;
}

/**Creates a sync state from an initial result.
 * @param init initial result for state.
 * @param helper functions to check and limit the value, and to return related states.*/
export function rea<
  T,
  HEL extends Helper<SR<T>, SWT<T>, any> = NoHelper,
>(init?: (() => Promise<SR<T>>) | [() => Promise<SR<T>>, HEL]) {
  const [i, h] = Array.isArray(init) ? [init[0], init[1]] : [init, undefined];
  return make_local<SR<T>, HEL>([2, false, i], h) as StateLocalREA<T, HEL>;
}

/**Creates a writable sync state from an initial result.
 * @param init initial result for state.
 * @param helper functions to check and limit the value, and to return related states.*/
export function reaw<
  T,
  HEL extends Helper<SR<T>, SWT<T>, any> = NoHelper,
>(
  init?: (() => Promise<SR<T>>) | [() => Promise<SR<T>>, HEL],
  setter: Setter<SR<T>, HEL> | true = true,
) {
  const [i, h] = Array.isArray(init) ? [init[0], init[1]] : [init, undefined];
  return make_local<SR<T>, HEL>(
    [2, false, i],
    h,
    setter,
  ) as StateLocalREAW<T, HEL>;
}
