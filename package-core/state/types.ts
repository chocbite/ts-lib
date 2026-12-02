import {
  ResultInferOk,
  type NiceError,
  type ResultNice,
  type ResultOk,
} from "#result";
import type {
  StateArrayRead,
  StateArrayWriteInstruction,
} from "./helpers/array";
import type { StateObjectRead } from "./helpers/object";
import type {
  StateProxyREA,
  StateProxyREAW,
  StateProxyRES,
  StateProxyRESW,
  StateProxyROA,
  StateProxyROAW,
  StateProxyROS,
  StateProxyROSW,
  StateProxyROSWS,
  StateProxyRESWS,
  StateProxyWrite,
  StateProxyWriteSync,
} from "./proxy";

/**Key of a method giving what is walked instead of the value it is on, by sub_structure and to_json, like a class instance giving its states*/
export const STATE_STRUCTURE_KEY = Symbol("state_structure");

export type StateResult<T> = ResultNice<T>;

/**Automatically maps array types to StateArrayRead and object record types to StateObjectRead when reading state values.
 * For primitive types and non-record objects, returns the type unchanged.*/
export type StateReadType<T> = 0 extends 1 & T
  ? T
  : T extends readonly (infer E)[]
    ? number extends T["length"]
      ? StateArrayRead<E>
      : T
    : string extends keyof T
      ? StateObjectRead<T[string & keyof T]>
      : T;

/**What a state with values of type T is written with, the value itself, and for arrays also the write instructions of state.a.write.
 * T is in it as it is, so a value read from the state, and in generic code a value of type T, can be written back.
 * T is only the checked type of the conditional type, TypeScript relates two of them only when what follows extends is the same,
 * so a state of a narrower type, like StateROS<"a">, still fits a wider one, like StateROS<string>*/
export type StateWriteType<T> =
  | T
  | (T extends readonly (infer E)[] ? StateArrayWriteInstruction<E> : never);

/**The result a state gives its subscribers, read from its read, so sub and unsub are the same in every kind of state
 * and can be called on the union types like StateREA, which gives the result of all its kinds*/
export type SubValue<S> = S extends {
  read(): PromiseLike<infer R extends StateResult<any>>;
}
  ? R
  : never;

/**Function used to subscribe to state changes
 * @template RRT - The result the state gives, of the type of its value*/
export type StateSub<RRT extends StateResult<any>> = (value: RRT) => void;

//###########################################################################################################################################################
//      _____ _______ _____  _    _  _____ _______ _    _ _____  ______
//     / ____|__   __|  __ \| |  | |/ ____|__   __| |  | |  __ \|  ____|
//    | (___    | |  | |__) | |  | | |       | |  | |  | | |__) | |__
//     \___ \   | |  |  _  /| |  | | |       | |  | |  | |  _  /|  __|
//     ____) |  | |  | | \ \| |__| | |____   | |  | |__| | | \ \| |____
//    |_____/   |_|  |_|  \_\\____/ \_____|  |_|   \____/|_|  \_\______|

/**A key in the path to a state inside the value of a state, an index of an array or a key of an object*/
export type StateStructureKey = string | number;

/**Levels StateStructurePart gives exactly, each key and each state inside a state is one,
 * a type holding itself, like a tree of groups, would give paths forever, deeper levels are any keys*/
type StateStructureDepth = 10;

/**The paths to the states inside a value of type T, a state inside a state adds no key,
 * a value giving what is walked instead of itself with STATE_STRUCTURE_KEY gives the paths in what it gives*/
type StateStructurePart<T, D extends 0[]> = D["length"] extends StateStructureDepth
  ? StateStructureKey[]
  : 0 extends 1 & T
    ? StateStructureKey[]
    : unknown extends T
      ? StateStructureKey[]
      : T extends StateBase<infer R, any>
        ? [] | StateStructurePart<ResultInferOk<R>, [...D, 0]>
        : T extends { [STATE_STRUCTURE_KEY](): infer W }
          ? StateStructurePart<W, [...D, 0]>
          : T extends (...args: any[]) => any
            ? never
            : T extends { toJSON(): any }
              ? never
              : T extends readonly (infer E)[]
                ? [number, ...StateStructurePart<E, [...D, 0]>]
                : T extends object
                  ? {
                      [K in keyof T & StateStructureKey]-?: [
                        K extends number ? `${K}` : K,
                        ...StateStructurePart<Exclude<T[K], undefined>, [...D, 0]>,
                      ];
                    }[keyof T & StateStructureKey]
                  : never;

/**The paths sub_structure of a state of type S gives, [] is the state itself.
 * The infer keeps the paths of a generic state a list of keys to TypeScript, without it TypeScript would walk every branch of
 * StateStructurePart to see that the paths are a list, which runs out of stack*/
export type StateStructurePath<S> =
  StateStructureWithSelf<StateStructurePart<ResultInferOk<SubValue<S>>, []>> extends infer P extends
    StateStructureKey[]
    ? P
    : never;
/**Adds the path of the state itself, a value of any type already has any path*/
type StateStructureWithSelf<P> = StateStructureKey[] extends P ? StateStructureKey[] : [] | P;

/**Function told by sub_structure of a change of a state in the tree of a state.
 * path is the keys from the state subscribed to down to the state that changed, value and state are the ones of the state that changed*/
export type StateStructureSub<P = StateStructureKey[]> = (
  path: P,
  value: StateResult<unknown>,
  state: State<unknown, any>,
) => void;

export type StateInferResult<S extends State<any>> =
  S extends StateROA<infer T>
    ? ResultOk<T>
    : S extends StateREA<infer T>
      ? StateResult<T>
      : never;

export type StateInferType<S extends State<any>> =
  S extends State<infer T> ? T : never;

export type StateInferSub<S extends State<any>> = StateSub<StateInferResult<S>>;

/**The helper of a state, it checks and limits the values written to the state, and holds what belongs to its values, like the limits of a number.
 * A state gives its helper as helper, see StateBase*/
export interface StateHelper<RRT, WT> {
  /**Limits given value to valid range if possible or error reason if not possible */
  limit(value: WT): PromiseLike<StateResult<WT>>;
  /**Checks if the value is valid and returns reason for invalidity */
  check(value: WT): PromiseLike<StateResult<WT>>;
  /**Called with every new value of the state, an empty function when not needed*/
  on_change(value: RRT): void;
}

/**A helper that can also check and limit synchronously, which the helper of a state with sync writes must be.
 * The number, string and enum helpers are when every state in their options is a sync state*/
export interface StateHelperSync<RRT, WT> extends StateHelper<RRT, WT> {
  /**Limits given value to valid range if possible or error reason if not possible */
  limit_sync(value: WT): StateResult<WT>;
  /**Checks if the value is valid and returns reason for invalidity */
  check_sync(value: WT): StateResult<WT>;
}

/**What the helper of a state can be, any helper, or undefined for a state without one*/
export type StateHelperAny = StateHelper<any, any> | undefined;

//###########################################################################################################################################################
//###########################################################################################################################################################
//      _____  ______          _____  ______ _____     _____ ____  _   _ _______ ________   _________
//     |  __ \|  ____|   /\   |  __ \|  ____|  __ \   / ____/ __ \| \ | |__   __|  ____\ \ / /__   __|
//     | |__) | |__     /  \  | |  | | |__  | |__) | | |   | |  | |  \| |  | |  | |__   \ V /   | |
//     |  _  /|  __|   / /\ \ | |  | |  __| |  _  /  | |   | |  | | . ` |  | |  |  __|   > <    | |
//     | | \ \| |____ / ____ \| |__| | |____| | \ \  | |___| |__| | |\  |  | |  | |____ / . \   | |
//     |_|  \_\______/_/    \_\_____/|______|_|  \_\  \_____\____/|_| \_|  |_|  |______/_/ \_\  |_|

export const STATE_KEY = Symbol("state");

/**Levels StateJsonPart checks, a type holding itself, like a tree, would be walked forever
 * Deeper levels count as JSON, plain data is rarely nested that deep*/
type StateJsonDepth = 30;

/**true for types JSON can represent, states holding such types included, false otherwise
 * A value giving what is walked instead of itself with STATE_STRUCTURE_KEY is checked by what it gives, like to_json writes it
 * Counts the levels in D, so a type holding itself, like a tree of groups, stops at StateJsonDepth instead of making TypeScript give up*/
type StateJsonPart<T, D extends 0[] = []> = D["length"] extends StateJsonDepth
  ? true
  : 0 extends 1 & T
    ? true
    : T extends string | number | boolean | null
      ? true
      : T extends StateBase<infer R, any>
        ? StateJsonPart<ResultInferOk<R>, [...D, 0]>
        : T extends { [STATE_STRUCTURE_KEY](): infer W }
          ? StateJsonPart<W, [...D, 0]>
          : T extends (...args: any[]) => any
            ? false
            : T extends { toJSON(): any }
              ? true
              : T extends readonly (infer E)[]
                ? StateJsonPart<E, [...D, 0]>
                : T extends object
                  ? //Optional fields are allowed, undefined values are left out of the JSON
                    StateJsonPart<
                      Exclude<T[Exclude<keyof T, symbol>], undefined>,
                      [...D, 0]
                    >
                  : false;

/**true when a value of type T can be stored as JSON, states holding such values included*/
export type StateJsonCompatible<T> =
  false extends StateJsonPart<T> ? false : true;

/**The value type of a state from the result it gives*/
type ValueOf<RRT extends StateResult<any>> = ResultInferOk<RRT>;
/**What a state giving results of type RRT is written with, see StateWriteType, for the state classes which know the result type*/
export type StateWriteOf<RRT extends StateResult<any>> = StateWriteType<
  ResultInferOk<RRT>
>;

export interface StateBase<
  RRT extends StateResult<any>,
  HEL extends StateHelperAny,
> {
  [STATE_KEY]: true;

  //#Reader Context
  /**Gives the current value of the state, the thenable resolves once the state has a value.
   * On a sync state the then of the thenable calls its function at once, without waiting for a microtask.
   * The state itself is not a thenable, so promises can resolve to it*/
  read(): PromiseLike<RRT>;
  /**Returns the value as JSON, use StateJsonCompatible to require a value type JSON can represent.
   * States in error, NaN and Infinity are written as null and logged with console.error*/
  to_json(): PromiseLike<string>;

  /**Is state guarenteed sync*/
  readonly rsync: boolean;
  /**Gets the current value of the state if state is sync*/
  get?(): RRT;

  /**Is state guarenteed OK*/
  readonly rok: boolean;
  /**Gets the value of the state without result, only works when state is OK */
  ok?(): ResultInferOk<RRT>;

  /**This adds a function as a subscriber to changes to the state
   * @param update set true to update subscriber immediatly*/
  sub<S, F extends StateSub<SubValue<S>>>(
    this: S,
    func: F,
    update?: boolean,
  ): NoInfer<F>;
  /**This removes a function as a subscriber to the state*/
  unsub<S, F extends StateSub<SubValue<S>>>(this: S, func: F): NoInfer<F>;

  /**Adds a function told when the state, or any state in its value, changes, at any depth: states in states, and states in arrays and objects.
   * It gets the path to the state that changed, its new value and the state, not the values it starts from.
   * A state found in more than one place is told once per path*/
  sub_structure<S, F extends StateStructureSub<StateStructurePath<S>>>(
    this: S,
    func: F,
  ): NoInfer<F>;
  /**Removes a function added with sub_structure*/
  unsub_structure<S, F extends StateStructureSub<StateStructurePath<S>>>(
    this: S,
    func: F,
  ): NoInfer<F>;

  /**The helper of the state, which checks and limits what is written and holds what belongs to its values, like the limits of a number.
   * undefined for a state without one, like proxies and collected states*/
  readonly helper: HEL;

  /**Returns if the state is being used */
  in_use(): this | undefined;
  /**Returns if the state has a subscriber */
  has(subscriber: StateSub<RRT>): this | undefined;
  /**Returns the amount of subscribers the state has */
  amount(): number;

  //#Writer Context
  /**Is state guarenteed writable*/
  readonly writable: boolean;
  /**State that decides if writing is allowed right now, undefined when writing is not gated.
   * writable says if the state can be written at all, this can disable writing temporarily,
   * write and check give a not writable error while it is not true*/
  readonly write_enabled?: State<boolean>;
  /** This attempts a write to the state, write is not guaranteed to succeed.
   * A state is written with its value type, see StateWriteType
   * @returns promise of result with error for the write*/
  write?(value: StateWriteType<ValueOf<RRT>>): PromiseLike<StateResult<void>>;
  /**Limits given value to valid range if possible returns None if not possible */
  limit?(
    value: StateWriteType<ValueOf<RRT>>,
  ): PromiseLike<StateResult<StateWriteType<ValueOf<RRT>>>>;
  /**Checks if the value is valid and returns reason for invalidity */
  check?(
    value: StateWriteType<ValueOf<RRT>>,
  ): PromiseLike<StateResult<StateWriteType<ValueOf<RRT>>>>;

  /**Is state guarenteed to write synchronously, its write gate is then a sync state*/
  readonly wsync: boolean;
  /**Writes to the state synchronously, only when wsync is true, the value is set when it gives ok.
   * Like write it is not guaranteed to succeed*/
  write_sync?(value: StateWriteType<ValueOf<RRT>>): StateResult<void>;
  /**Limits given value to valid range synchronously, only when wsync is true*/
  limit_sync?(
    value: StateWriteType<ValueOf<RRT>>,
  ): StateResult<StateWriteType<ValueOf<RRT>>>;
  /**Checks if the value is valid synchronously, only when wsync is true*/
  check_sync?(
    value: StateWriteType<ValueOf<RRT>>,
  ): StateResult<StateWriteType<ValueOf<RRT>>>;
}

/**What a state of type S is written with, over every kind of a union like StateROSW.
 * The writable proxy methods use it for the value a proxy without write can have, as a constraint on the type of the state they are called on,
 * one on the type of the interface would make a state of a narrower type, like StateROSW<"a">, no longer fit a wider one, like StateROSW<string>*/
type WriteOfState<S> = S extends { write(value: infer V): any } ? V : never;

/**The kind of a state type, the most specific of the ten it fits.
 * Wrapped in [] so a union like StateREA is one kind, not one per member*/
type KindOf<S> = [S] extends [StateROSWS<any, any>]
  ? "ROSWS"
  : [S] extends [StateRESWS<any, any>]
    ? "RESWS"
    : [S] extends [StateROSW<any, any>]
      ? "ROSW"
      : [S] extends [StateRESW<any, any>]
        ? "RESW"
        : [S] extends [StateROAW<any, any>]
          ? "ROAW"
          : [S] extends [StateREAW<any, any>]
            ? "REAW"
            : [S] extends [StateROS<any, any>]
              ? "ROS"
              : [S] extends [StateRES<any, any>]
                ? "RES"
                : [S] extends [StateROA<any, any>]
                  ? "ROA"
                  : "REA";
type ReadKind<K> = K extends "ROSWS" | "ROSW" | "ROS"
  ? "ROS"
  : K extends "RESWS" | "RESW" | "RES"
    ? "RES"
    : K extends "ROAW" | "ROA"
      ? "ROA"
      : "REA";
type IsSync<K> = K extends "ROS" | "ROSW" | "ROSWS" | "RES" | "RESW" | "RESWS"
  ? true
  : false;
type IsOk<K> = K extends "ROS" | "ROSW" | "ROSWS" | "ROA" | "ROAW"
  ? true
  : false;
/**Writes synchronously*/
type IsWS<K> = K extends "ROSWS" | "RESWS" ? true : false;
/**The kind without sync writes, of a proxy with an async write form*/
type DropWS<K> = K extends "ROSWS" ? "ROSW" : K extends "RESWS" ? "RESW" : K;
/**The result a state of a kind gives*/
type ResultOf<K, T> = IsOk<K> extends true ? ResultOk<T> : StateResult<T>;
type IsWritable<K> = K extends
  "ROSWS" | "RESWS" | "ROSW" | "RESW" | "ROAW" | "REAW"
  ? true
  : false;
/**A state a proxy can follow, what set_state of a proxy takes, narrowed to the kind of the proxy by SourceOf.
 * Made of StateBase, which has no proxy methods, the state types would make TypeScript recurse,
 * as their proxy methods give owners which take them again*/
export interface StateProxySource<
  RRT extends StateResult<any>,
> extends StateBase<RRT, any> {}
/**A state of the kind a proxy of a kind follows*/
type SourceOf<K, T> = StateProxySource<ResultOf<K, T>> &
  (IsSync<K> extends true
    ? { readonly rsync: true; get(): ResultOf<K, T> }
    : unknown) &
  (IsOk<K> extends true ? { readonly rok: true } : unknown) &
  (IsWritable<K> extends true
    ? {
        readonly writable: true;
        write(value: StateWriteType<T>): PromiseLike<StateResult<void>>;
      }
    : unknown) &
  (IsWS<K> extends true
    ? {
        readonly wsync: true;
        write_sync(value: StateWriteType<T>): StateResult<void>;
      }
    : unknown);
/**The proxy of a kind with its owner, see the StateProxy types*/
type ProxyOwner<K, SRC, RT, T> = K extends "ROSWS"
  ? StateProxyROSWS<SRC, RT, T>
  : K extends "RESWS"
    ? StateProxyRESWS<SRC, RT, T>
    : K extends "ROSW"
      ? StateProxyROSW<SRC, RT, T>
      : K extends "RESW"
        ? StateProxyRESW<SRC, RT, T>
        : K extends "ROAW"
          ? StateProxyROAW<SRC, RT, T>
          : K extends "REAW"
            ? StateProxyREAW<SRC, RT, T>
            : K extends "ROS"
              ? StateProxyROS<SRC, RT, T>
              : K extends "RES"
                ? StateProxyRES<SRC, RT, T>
                : K extends "ROA"
                  ? StateProxyROA<SRC, RT, T>
                  : StateProxyREA<SRC, RT, T>;
/**Read only proxies follow the read kind of the state, ROSW is followed as ROS*/
type ReadProxy<S, K, RT, T> = ProxyOwner<
  K,
  SourceOf<ReadKind<KindOf<S>>, RT>,
  RT,
  T
>;
/**A writable proxy of kind K, following states of kind SK*/
type WriteProxy<SK, K, RT, T> = ProxyOwner<K, SourceOf<SK, RT>, RT, T>;
/**The kind of a writable proxy from the kind of the state, see the proxy methods.
 * sync and ok decide the kind, else it is the kind of the state, it writes synchronously when the state does*/
type WriteKind<K, OK> =
  IsSync<K> extends true
    ? IsWS<K> extends true
      ? OK extends true
        ? "ROSWS"
        : OK extends false
          ? "RESWS"
          : K
      : OK extends true
        ? "ROSW"
        : OK extends false
          ? "RESW"
          : K
    : OK extends true
      ? "ROAW"
      : OK extends false
        ? "REAW"
        : K;

/**What nested can get from its select, a state, the rest are plain values*/
type StateLike = StateBase<any, any>;
type NestedStates<R> = Extract<Exclude<R, undefined>, StateLike>;
type NestedPlain<R> = Exclude<Exclude<R, undefined>, StateLike>;
/**The value of a state, distributed over a union of states*/
type ValueOfState<X> = X extends {
  read(): PromiseLike<infer RR extends StateResult<any>>;
}
  ? ResultInferOk<RR>
  : never;
/**The kind of state nested gives, from the kind of the state it is called on and what its select can give.
 * Sync when the state and every inner state are, plain values are sync and ok.
 * Ok when the state and every inner state are, and no inner state can be missing.
 * Writable when every inner value is a writable state*/
type NestedKind<K, R> = [
  IsSync<K> extends true
    ? [NestedStates<R>] extends [StateRES<any, any>]
      ? true
      : false
    : false,
  IsOk<K> extends true
    ? undefined extends R
      ? false
      : [NestedStates<R>] extends [StateROA<any, any>]
        ? true
        : false
    : false,
  undefined extends R
    ? false
    : [NestedPlain<R>] extends [never]
      ? [NestedStates<R>] extends [never]
        ? false
        : [NestedStates<R>] extends [StateREAW<any, any>]
          ? true
          : false
      : false,
  //Sync writes need the inner state at once, so the state must be sync
  IsSync<K> extends true
    ? undefined extends R
      ? false
      : [NestedPlain<R>] extends [never]
        ? [NestedStates<R>] extends [never]
          ? false
          : [NestedStates<R>] extends [StateRESWS<any, any>]
            ? true
            : false
        : false
    : false,
];
/**The state type of a kind given as [sync, ok, writable, sync writes], without a helper, like nested states*/
type StateOfFlags<F, T> = F extends [true, true, true, true]
  ? StateROSWS<T, undefined>
  : F extends [true, false, true, true]
    ? StateRESWS<T, undefined>
    : F extends [true, true, true, boolean]
      ? StateROSW<T, undefined>
      : F extends [true, false, true, boolean]
        ? StateRESW<T, undefined>
        : F extends [false, true, true, boolean]
          ? StateROAW<T, undefined>
          : F extends [false, false, true, boolean]
            ? StateREAW<T, undefined>
            : F extends [true, true, false, boolean]
              ? StateROS<T, undefined>
              : F extends [true, false, false, boolean]
                ? StateRES<T, undefined>
                : F extends [false, true, false, boolean]
                  ? StateROA<T, undefined>
                  : StateREA<T, undefined>;
/**The state nested gives*/
type Nested<S, R> = StateOfFlags<
  NestedKind<KindOf<S>, R>,
  ValueOfState<NestedStates<R>> | NestedPlain<R>
>;

/**The proxy methods of every state, they give the proxy with its owner, so it can be pointed at another state or get another transform.
 * The same in all eight kinds, so they can be called on the union types like StateREA, this is the declared type of the state,
 * and decides the kind of the proxy and what set_state takes.
 * proxy: transform gets the result and gives a result, the proxy can fail, it is sync when the state is.
 * proxy_map: map gets the plain value, an error of the state is passed on as it is, the proxy is of the same kind as the state.
 * proxy_ok: transform gets the result and gives an ok result, handling the error of a state that can fail, the proxy is ok*/
interface ProxyMethods<RT> {
  /**A state of the state in the value of this state, select picks it from the value, like (person) => person.name.
   * Follows the inner state, and moves to the new one when the value of this state changes.
   * select can give a plain value, which is given as it is, or a state or plain value.
   * When select can give undefined, error is given for it, and is needed.
   * An error of this state or the inner state is passed on as it is, writes go to the inner state.
   * The kind follows from this state and every inner state select can give*/
  nested<S, R extends {} | null>(
    this: S,
    select: (value: RT) => R,
  ): Nested<S, R>;
  /**The same as nested, for a select that can give undefined, error is given for it.
   * Two overloads of fixed length, with a rest parameter TypeScript fixes R before it looks at select*/
  nested<S, R>(
    this: S,
    select: (value: RT) => R,
    error: undefined extends R ? NiceError : never,
  ): Nested<S, R>;
  /**A read only proxy of the state, transform gets the result and gives a result, the proxy can fail, it is sync when the state is*/
  proxy<S, T>(
    this: S,
    transform: (value: ResultOf<KindOf<S>, RT>) => StateResult<T>,
  ): ReadProxy<S, IsSync<KindOf<S>> extends true ? "RES" : "REA", RT, T>;
  /**A read only proxy of the state, map gets the plain value and an error of the state is passed on as it is,
   * the proxy is of the same kind as the state*/
  proxy_map<S, T>(
    this: S,
    map: (value: RT) => T,
  ): ReadProxy<S, ReadKind<KindOf<S>>, RT, T>;
  /**A read only ok proxy of the state, transform gets the result and gives an ok result, handling the error of a state that can fail.
   * The proxy is sync when the state is*/
  proxy_ok<S, T>(
    this: S,
    transform: (value: ResultOf<KindOf<S>, RT>) => ResultOk<T>,
  ): ReadProxy<S, IsSync<KindOf<S>> extends true ? "ROS" : "ROA", RT, T>;
}

/**proxy_w, proxy_w_map and proxy_ok_w of a writable state, writable proxies, like the read only ones.
 * A proxy is written with its own value type, like every state.
 * Without write, writes, check and limit go to the state as they are, so the value type of the proxy must be one the state can be written with,
 * like the same type or a narrower one. A proxy that changes the type needs write, see StateProxyWrite.
 * The proxy writes synchronously when the state does, and write, if given, is a StateProxyWriteSync, which only those states take*/
interface WriteProxyMethods<RT> {
  /**A writable proxy of the state, transform gets the result and gives a result, the proxy can fail, it is sync when the state is.
   * Writes go to the state as they are, or through write, see StateProxyWrite*/
  proxy_w<S, T extends WriteOfState<S>>(
    this: S,
    transform: (value: ResultOf<KindOf<S>, RT>) => StateResult<T>,
  ): WriteProxy<KindOf<S>, WriteKind<KindOf<S>, false>, RT, T>;
  proxy_w<S, T>(
    this: S & { readonly wsync: true },
    transform: (value: ResultOf<KindOf<S>, RT>) => StateResult<T>,
    write: StateProxyWriteSync<StateRESWS<RT>, StateWriteType<NoInfer<T>>>,
  ): WriteProxy<KindOf<S>, WriteKind<KindOf<S>, false>, RT, T>;
  proxy_w<S, T>(
    this: S,
    transform: (value: ResultOf<KindOf<S>, RT>) => StateResult<T>,
    write: StateProxyWrite<StateREAW<RT>, StateWriteType<NoInfer<T>>>,
  ): WriteProxy<
    DropWS<KindOf<S>>,
    DropWS<WriteKind<KindOf<S>, false>>,
    RT,
    T
  >;
  /**A writable proxy of the state, map gets the plain value and an error of the state is passed on as it is,
   * the proxy is of the same kind as the state. Writes go to the state as they are, or through write, see StateProxyWrite*/
  proxy_w_map<S, T extends WriteOfState<S>>(
    this: S,
    map: (value: RT) => T,
  ): WriteProxy<KindOf<S>, KindOf<S>, RT, T>;
  proxy_w_map<S, T>(
    this: S & { readonly wsync: true },
    map: (value: RT) => T,
    write: StateProxyWriteSync<StateRESWS<RT>, StateWriteType<NoInfer<T>>>,
  ): WriteProxy<KindOf<S>, KindOf<S>, RT, T>;
  proxy_w_map<S, T>(
    this: S,
    map: (value: RT) => T,
    write: StateProxyWrite<StateREAW<RT>, StateWriteType<NoInfer<T>>>,
  ): WriteProxy<DropWS<KindOf<S>>, DropWS<KindOf<S>>, RT, T>;
  /**A writable ok proxy of the state, like proxy_ok.
   * Writes go to the state as they are, or through write, see StateProxyWrite*/
  proxy_ok_w<S, T extends WriteOfState<S>>(
    this: S,
    transform: (value: ResultOf<KindOf<S>, RT>) => ResultOk<T>,
  ): WriteProxy<KindOf<S>, WriteKind<KindOf<S>, true>, RT, T>;
  proxy_ok_w<S, T>(
    this: S & { readonly wsync: true },
    transform: (value: ResultOf<KindOf<S>, RT>) => ResultOk<T>,
    write: StateProxyWriteSync<StateRESWS<RT>, StateWriteType<NoInfer<T>>>,
  ): WriteProxy<KindOf<S>, WriteKind<KindOf<S>, true>, RT, T>;
  proxy_ok_w<S, T>(
    this: S,
    transform: (value: ResultOf<KindOf<S>, RT>) => ResultOk<T>,
    write: StateProxyWrite<StateREAW<RT>, StateWriteType<NoInfer<T>>>,
  ): WriteProxy<
    DropWS<KindOf<S>>,
    DropWS<WriteKind<KindOf<S>, true>>,
    RT,
    T
  >;
}

interface REA<T, HEL extends StateHelperAny>
  extends StateBase<StateResult<T>, HEL>, ProxyMethods<T> {
  readonly rsync: false;
  readonly rok: false;
  readonly writable: false;
  readonly wsync: false;
}

interface ROA<T, HEL extends StateHelperAny>
  extends StateBase<ResultOk<T>, HEL>, ProxyMethods<T> {
  readonly rsync: false;
  readonly rok: true;
  readonly writable: false;
  readonly wsync: false;
}

interface RES<T, HEL extends StateHelperAny>
  extends StateBase<StateResult<T>, HEL>, ProxyMethods<T> {
  readonly rsync: true;
  get(): StateResult<T>;
  readonly rok: false;
  readonly writable: false;
  readonly wsync: false;
}

interface ROS<T, HEL extends StateHelperAny>
  extends StateBase<ResultOk<T>, HEL>, ProxyMethods<T> {
  readonly rsync: true;
  get(): ResultOk<T>;
  readonly rok: true;
  ok(): T;
  readonly writable: false;
  readonly wsync: false;
}

interface REAW<T, HEL extends StateHelperAny>
  extends
    StateBase<StateResult<T>, HEL>,
    ProxyMethods<T>,
    WriteProxyMethods<T> {
  readonly rsync: false;
  readonly rok: false;
  readonly writable: true;
  write(value: StateWriteType<T>): PromiseLike<StateResult<void>>;
  limit(
    value: StateWriteType<T>,
  ): PromiseLike<StateResult<StateWriteType<T>>>;
  check(
    value: StateWriteType<T>,
  ): PromiseLike<StateResult<StateWriteType<T>>>;
  readonly wsync: false;
}

interface ROAW<T, HEL extends StateHelperAny>
  extends
    StateBase<ResultOk<T>, HEL>,
    ProxyMethods<T>,
    WriteProxyMethods<T> {
  readonly rsync: false;
  readonly rok: true;
  readonly writable: true;
  write(value: StateWriteType<T>): PromiseLike<StateResult<void>>;
  limit(
    value: StateWriteType<T>,
  ): PromiseLike<StateResult<StateWriteType<T>>>;
  check(
    value: StateWriteType<T>,
  ): PromiseLike<StateResult<StateWriteType<T>>>;
  readonly wsync: false;
}

interface RESW<T, HEL extends StateHelperAny>
  extends
    StateBase<StateResult<T>, HEL>,
    ProxyMethods<T>,
    WriteProxyMethods<T> {
  readonly rsync: true;
  get(): StateResult<T>;
  readonly rok: false;
  readonly writable: true;
  write(value: StateWriteType<T>): PromiseLike<StateResult<void>>;
  limit(
    value: StateWriteType<T>,
  ): PromiseLike<StateResult<StateWriteType<T>>>;
  check(
    value: StateWriteType<T>,
  ): PromiseLike<StateResult<StateWriteType<T>>>;
  readonly wsync: false;
}

interface ROSW<T, HEL extends StateHelperAny>
  extends
    StateBase<ResultOk<T>, HEL>,
    ProxyMethods<T>,
    WriteProxyMethods<T> {
  readonly rsync: true;
  get(): ResultOk<T>;
  readonly rok: true;
  ok(): T;
  readonly writable: true;
  write(value: StateWriteType<T>): PromiseLike<StateResult<void>>;
  limit(
    value: StateWriteType<T>,
  ): PromiseLike<StateResult<StateWriteType<T>>>;
  check(
    value: StateWriteType<T>,
  ): PromiseLike<StateResult<StateWriteType<T>>>;
  readonly wsync: false;
}

interface RESWS<T, HEL extends StateHelperAny>
  extends
    StateBase<StateResult<T>, HEL>,
    ProxyMethods<T>,
    WriteProxyMethods<T> {
  readonly rsync: true;
  get(): StateResult<T>;
  readonly rok: false;
  readonly writable: true;
  write(value: StateWriteType<T>): PromiseLike<StateResult<void>>;
  limit(
    value: StateWriteType<T>,
  ): PromiseLike<StateResult<StateWriteType<T>>>;
  check(
    value: StateWriteType<T>,
  ): PromiseLike<StateResult<StateWriteType<T>>>;
  readonly wsync: true;
  readonly write_enabled?: StateRES<boolean>;
  write_sync(value: StateWriteType<T>): StateResult<void>;
  limit_sync(value: StateWriteType<T>): StateResult<StateWriteType<T>>;
  check_sync(value: StateWriteType<T>): StateResult<StateWriteType<T>>;
}

interface ROSWS<T, HEL extends StateHelperAny>
  extends
    StateBase<ResultOk<T>, HEL>,
    ProxyMethods<T>,
    WriteProxyMethods<T> {
  readonly rsync: true;
  get(): ResultOk<T>;
  readonly rok: true;
  ok(): T;
  readonly writable: true;
  write(value: StateWriteType<T>): PromiseLike<StateResult<void>>;
  limit(
    value: StateWriteType<T>,
  ): PromiseLike<StateResult<StateWriteType<T>>>;
  check(
    value: StateWriteType<T>,
  ): PromiseLike<StateResult<StateWriteType<T>>>;
  readonly wsync: true;
  readonly write_enabled?: StateRES<boolean>;
  write_sync(value: StateWriteType<T>): StateResult<void>;
  limit_sync(value: StateWriteType<T>): StateResult<StateWriteType<T>>;
  check_sync(value: StateWriteType<T>): StateResult<StateWriteType<T>>;
}

//###########################################################################################################################################################
//      _________     _______  ______  _____
//     |__   __\ \   / /  __ \|  ____|/ ____|
//        | |   \ \_/ /| |__) | |__  | (___
//        | |    \   / |  ___/|  __|  \___ \
//        | |     | |  | |    | |____ ____) |
//        |_|     |_|  |_|    |______|_____/
//A state is written with its value type, see StateWriteType

export type State<T, HEL extends StateHelperAny = StateHelperAny> =
  | StateREA<T, HEL>
  | StateROA<T, HEL>
  | StateRES<T, HEL>
  | StateROS<T, HEL>
  | StateREAW<T, HEL>
  | StateROAW<T, HEL>
  | StateRESW<T, HEL>
  | StateROSW<T, HEL>;

export type StateREA<T, HEL extends StateHelperAny = StateHelperAny> =
  | REA<T, HEL>
  | StateREAW<T, HEL>
  | StateROA<T, HEL>
  | StateROS<T, HEL>
  | StateRES<T, HEL>;

export type StateROA<T, HEL extends StateHelperAny = StateHelperAny> =
  | ROA<T, HEL>
  | StateROAW<T, HEL>
  | StateROS<T, HEL>;

export type StateRES<T, HEL extends StateHelperAny = StateHelperAny> =
  | RES<T, HEL>
  | StateRESW<T, HEL>
  | StateROS<T, HEL>;

export type StateROS<T, HEL extends StateHelperAny = StateHelperAny> =
  | ROS<T, HEL>
  | StateROSW<T, HEL>;

export type StateREAW<T, HEL extends StateHelperAny = StateHelperAny> =
  | REAW<T, HEL>
  | StateROAW<T, HEL>
  | StateROSW<T, HEL>
  | StateRESW<T, HEL>;

export type StateROAW<T, HEL extends StateHelperAny = StateHelperAny> =
  | ROAW<T, HEL>
  | StateROSW<T, HEL>;

export type StateRESW<T, HEL extends StateHelperAny = StateHelperAny> =
  | RESW<T, HEL>
  | StateROSW<T, HEL>
  | StateRESWS<T, HEL>;

export type StateROSW<T, HEL extends StateHelperAny = StateHelperAny> =
  | ROSW<T, HEL>
  | StateROSWS<T, HEL>;

/**A writable sync state that writes synchronously, see write_sync, its write gate is a sync state*/
export type StateRESWS<T, HEL extends StateHelperAny = StateHelperAny> =
  | RESWS<T, HEL>
  | StateROSWS<T, HEL>;

/**A writable sync ok state that writes synchronously, see write_sync, its write gate is a sync state*/
export type StateROSWS<
  T,
  HEL extends StateHelperAny = StateHelperAny,
> = ROSWS<T, HEL>;

//###########################################################################################################################################################
//       _____ _______    _______ ______    ____  _____   __      __     _
//      / ____|__   __|/\|__   __|  ____|  / __ \|  __ \  \ \    / /\   | |
//     | (___    | |  /  \  | |  | |__    | |  | | |__) |  \ \  / /  \  | |
//      \___ \   | | / /\ \ | |  |  __|   | |  | |  _  /    \ \/ / /\ \ | |
//      ____) |  | |/ ____ \| |  | |____  | |__| | | \ \     \  / ____ \| |____
//     |_____/   |_/_/    \_\_|  |______|  \____/|_|  \_\     \/_/    \_\______|
//An initial value or a state giving the value, an initial value is applied once and not followed, so a value changed from outside must be a state
//The value type must not itself be a state, as it could not be told apart from the state

/**An initial value or any state */
export type StateOrVal<T, HEL extends StateHelperAny = StateHelperAny> =
  | T
  | State<T, HEL>;
/**An initial value or an async errorable state */
export type StateOrValREA<T, HEL extends StateHelperAny = StateHelperAny> =
  | T
  | StateREA<T, HEL>;
/**An initial value or an async ok state */
export type StateOrValROA<T, HEL extends StateHelperAny = StateHelperAny> =
  | T
  | StateROA<T, HEL>;
/**An initial value or a sync errorable state */
export type StateOrValRES<T, HEL extends StateHelperAny = StateHelperAny> =
  | T
  | StateRES<T, HEL>;
/**An initial value or a sync ok state */
export type StateOrValROS<T, HEL extends StateHelperAny = StateHelperAny> =
  | T
  | StateROS<T, HEL>;
/**An initial value or a writable async errorable state */
export type StateOrValREAW<T, HEL extends StateHelperAny = StateHelperAny> =
  | T
  | StateREAW<T, HEL>;
/**An initial value or a writable async ok state */
export type StateOrValROAW<T, HEL extends StateHelperAny = StateHelperAny> =
  | T
  | StateROAW<T, HEL>;
/**An initial value or a writable sync errorable state */
export type StateOrValRESW<T, HEL extends StateHelperAny = StateHelperAny> =
  | T
  | StateRESW<T, HEL>;
/**An initial value or a writable sync errorable state that writes synchronously */
export type StateOrValRESWS<
  T,
  HEL extends StateHelperAny = StateHelperAny,
> = T | StateRESWS<T, HEL>;
/**An initial value or a writable sync ok state that writes synchronously */
export type StateOrValROSWS<
  T,
  HEL extends StateHelperAny = StateHelperAny,
> = T | StateROSWS<T, HEL>;
/**An initial value or a writable sync ok state */
export type StateOrValROSW<T, HEL extends StateHelperAny = StateHelperAny> =
  | T
  | StateROSW<T, HEL>;
