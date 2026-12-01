# List

Table-like lists of rows with resizable columns, optional sub rows, add row buttons and row selection. Rows come from an array or an array state. Only the rows that changed are touched when an array state changes.

```ts
import list from "@chocbite/ts-lib-ui/list";
import { ok } from "@chocbite/ts-lib/result";
```

## `list.container(config, options)`

The list follows the element pattern, see [PATTERN.md](../PATTERN.md). The configuration is fixed for the life of the list, as the header, the lead columns and the rows are built from it. The options are its inputs, `container.set(options)` changes them later, options left out stay as they are.

The row elements are internal. The list is used through its data, its transform, its options and states, never by reading or changing its row elements.

Configuration:

- `transform(data, row, rows)`: turns the data of a row into row options. It returns `ok({ values, ... })`, where `values` has a value per column key. Returning `err(text)` makes the row invalid: the text replaces its fields, and it gets no sub rows, add row, context menu or selection.
- `headless`, `sub_rows`, `observer`, `selection` (mode and key) and `reorder`.
- `search_delay` and `search_menu`, see [Search](#search).

Inputs:

- `columns`: an object of columns made with `list.column({...})` or `list.column_string(title)`, the keys are the column keys. Required at creation, as it decides the keys and value types the transform gives values for. `set` can replace them with columns of the same keys and types, to change titles, widths or order.
- `rows`: an array or an array state of row data. An error of the state shows as the error row and the fault icon.
- `add_row`: the add row below the rows, `{ text, icon, on_add, access }`, `null` removes it. Each option is a fixed value or a state, `access` locks it like any element.
- `selected`: the keys of the selected rows, with the selection configuration, see [Selection](#selection).
- `search` and `search_bar`: the text the rows are searched for, and a search bar above the list, see [Search](#search).
- `filter` and `column_search`: conditions on the values of the columns, and the cells under the titles that edit them, see [Column search](#column-search).
- `sort`: the columns the rows are sorted by, see [Sort](#sort).
- `layout`: how the user arranged the columns, their order, which are hidden and their widths, see [Layout of the columns](#layout-of-the-columns).
- `access`, like every element.

```ts
const users = state.ok_w([{ id: 1, name: "Ann" }]);
const container = list.container(
  { transform: (user) => ok({ values: { name: user.name } }) },
  { columns: { name: list.column_string("Name") }, rows: users },
);
container.set({ rows: other_users });
```

### Fields

A column makes a field per row with `field_gen()` and gives it the value of the row with `field_apply(field, value)`. A field can be any element of the library:

- **`list.text_field()`, `list.number_field()`, `list.node_field(node)`** are the plain fields, the cheapest for columns that only show values. `column_string(title)` is a column of text fields.
- **An element following the element pattern, like a form element,** is used directly, `field_apply` gives it its value with `set`. A writable state then changes with the user, and a row reused for other data swaps its states. The row wraps it in a `list-cell`, which gets the row background, borders and padding, so the element keeps its own look and fills the width of the column, giving up minimum widths of its own like the 14rem of a stepper in touch mode:

```ts
list.column({
  title: "Speed",
  field_gen: () => form.stepper({ min: 0, max: 100 }),
  field_apply: (field, speed: StateROSW<number>) => field.set({ value: speed }),
});
```

With the `observer` option every field gets the observer, so the states of a field are only subscribed while it is in view, see the base README. Without it they are subscribed while the field is in the document, which for a long list is every row.

Row options besides `values`: `openable`, `opened`, `sub_rows` (with the `sub_rows` container option), `key_field`, `add_row`, `context_menu`, `selectable`, `movable` (see [Reorder](#reorder)) and `search` (see [Search](#search)).

With sub rows, add rows and error texts sit in the key field after the tree lines and run from the key column to the end of the row. A list can therefore have no value columns at all, `{}` as columns with the names as key field text.

### Open rows

`opened` is whether a row is open, an input the user changes, like the selected keys:

- **A plain value** is where the row starts, applied when the row is made. Later data does not open or close it, so a row the user closed stays closed when the rows are set again. The row keeps the user's opening and closing itself, also when it is reused for other data, so give a state when whether an entry is open has to follow the entry.
- **A writable state** is written when the user opens or closes the row: with the opener, the keys of the key field, a click on a row that can only be opened, the "Open" and "Close" lines of the row menu, open all, close all and a drag that opens a row. The row opens and closes when the state gives the value back, so a state that rejects a write leaves the row as it is.
- **A read only state** is only followed. The user can not open or close the row: it has no opener arrow, the tree lines show in its place and an open row keeps its line down to the sub rows, its row menu has no "Open" or "Close" line, and open all and close all leave it as it is.

A row opens to its state whenever it can be opened: an `openable` state that is false first, or turns false and back to true, opens the row again while the state is true. Closing because the row can not be opened, or has no sub rows, does not write the state, the list only writes it on user actions. An error of the state closes the row.

Because the state belongs to the data and not to the row element, a list that rebuilds its rows keeps them open. Keep one state per entry and give it in the transform. A row reused for other data follows the state of the new data and lets go of the old one.

```ts
const open = new Map<string, StateROSW<boolean>>();
const opened = (name: string) =>
  open.get(name) ?? open.set(name, state.ok_w(false)).get(name)!;

list.container(
  {
    transform: (section: Section) =>
      ok({
        openable: true,
        opened: opened(section.name),
        sub_rows: () => section.properties,
        values: {},
      }),
    sub_rows: true,
  },
  { columns: {}, rows: sections },
);
```

## Opening and closing all rows

With sub rows the key column header has an open all and a close all button. The [menu of the list](#the-menu-of-the-list) has "Open all", and "Close all" while a row is open, also on every row, so lists without a header can open and close all too. `container.open_all()` and `container.close_all()` do the same for buttons of the app.

Open all opens level by level, so the upper levels are open first. It stops after opening 1000 rows and warns at the key column header, opening all again continues. That keeps a mistake that makes the sub rows recursive from freezing the app. Rows whose sub rows come from a state that delivers later open with what they have.

Close all closes every open row, sub rows included, so every writable `opened` state is set to false and sub rows do not open again with their parent.

## Resizing columns

Columns without a `fixed_width` get a handle at the right of their header, a double click on it gives the column its `init_width` again, or an automatic width without one. The first resize gives every auto width column the width it has, so only the dragged column changes, columns of the minimum or maximum width keep theirs. The "Width" submenu of the menu of a title sets the width without dragging, see [Moving and hiding](#moving-and-hiding). The widths go into the [layout](#layout-of-the-columns) once the resize ends, also those the other columns got, and a read only layout state has no handles. The key field column of sub rows never gets smaller than its widest key field needs for the indent, the opener, the icon and 4rem of the text, so it grows when deeper sub rows open. Text that does not fit wraps. A list without value columns has its key column fill the list until it is resized.

A `headless` list has no handles, so `init_width` and the widths of the layout do not apply and columns without a `fixed_width` get an automatic width.

## Layout of the columns

The `layout` input is how the user arranged the columns, an input the user changes, like the sort:

- **A fixed value** is where the columns start, moving and resizing them changes it.
- **A writable state** is written when the user changes the columns, so the app can store it.
- **A read only state** is only followed, the columns can not be moved or resized.
- **Not given**, the columns start as their options say.

It is plain JSON, an entry per column, in the order the columns show:

```ts
const layout = state.ok_w<ListLayout<"name" | "age" | "city">>([
  { column: "city", width: 12 },
  { column: "name" },
  { column: "age", hidden: true },
  { column: "#key", width: 20 },
]);
list.container(config, { columns, rows: users, layout });
```

- `column`: the key of the column, or `#key` for the key field column of a list with sub rows, which only takes a width, as it can not be moved or hidden.
- `hidden`: whether the column is hidden. Without it the column is hidden when its `hidden` option is true.
- `width`: the width in rem, written by resizing, or like `fixed_width`, `"auto"`, `"min"` or `"max"`, written by the width lines of the menu of the title. Auto shares the space left with the other auto columns, min is the width of the longest word of the column, its text wrapping at every space, and max the width of its widest cell, its text never wrapping. Without it the column has its `init_width`, and a column with a `fixed_width` ignores it. The key field column only takes a number.

The columns the layout does not name come after the ones it names, in their own order, so a column added by an update of the app shows at the end. The first entry of a column counts. Entries of columns the list does not have are left out, and kept when the list writes the layout, so they apply again when the column comes back. An empty array arranges the columns by their options. A layout that changes the columns, also while the list is shown, moves the cells of the rows without making them again, and the arrangement stays when the `columns` input changes.

### Moving and hiding

The user moves a column by dragging its title sideways. The move starts once the pointer has gone a few pixels sideways, so a click on the title still sorts, and the click that ends a move does not. While it moves, the title is dimmed, a label with it follows the pointer and a line through the titles and the rows shows the gap it goes into, the column goes in front of the title past whose middle it is let go. The list scrolls sideways near its edges. Escape, or letting go away from the list, leaves the columns as they were. Hidden columns keep their places among the others. A touch on a title scrolls the list instead, the menu of the title moves it on touch.

The menu of a title has "Move left" and "Move right", which move the column past the shown column next to it, a "Width" submenu, and "Hide column", after the lines of the sort, with "Columns…". The submenu has "Default" for a column with an `init_width`, which gives it that width again, "Auto", "Minimum width" and "Maximum content width", the one the column has checked, none after it was resized. The checkmarks follow a layout state also while the submenu is open. A column with a `fixed_width` has no submenu. The menu of a cell has "Hide column" for its column and "Columns…", after the lines of the sort, so a headless list hides and arranges its columns too. A list without sub rows always shows a column, so its last shown column has no "Hide column", and when a layout hides every column it shows the first anyway, it has something to right click to show the others again. A tree always shows its key column, so it can hide every value column. With a read only layout state the menus have none of these lines.

### The panel of the columns

"Columns…" opens a panel listing every column, the hidden ones too, in the order shown, also from `container.arrange_columns()` for a button of the app. Every change applies right away:

- A switch per column shows or hides it. A column that can not be hidden has none, and the last shown column of a list without sub rows has a locked one, it can be hidden once another column shows.
- Dragging the handle in front of a column moves it, also on touch, and alt with arrow up or down moves the column whose handle has the focus. The columns that can not be moved have no grip and stay first, a column moved in front of them goes back after them.
- "Reset" arranges the columns by their options again, it writes an empty layout, the widths go too.
- "Close", escape and the close button close it, the focus goes back to where it was.

It is a modal panel of `composition` in the document of the list, like the advanced search. It follows the layout while it is open. A list with a read only layout state, or nothing to move or hide, does not open it.

### The column options

- `order`: where the column starts, the layout changes it.
- `hidden`: the column starts hidden, until the layout shows it.
- `hideable: false`: the column is always shown, its `hidden` and the layout are ignored.
- `reorderable: false`: the column can not be dragged, it comes before the columns that can be moved, in its own order, wherever the layout has it, and nothing is dropped in front of it.

### Hidden columns

A hidden column has no title and its rows have no fields, `field_gen` and `field_apply` are not called for it, so hiding columns makes a big list cheaper. Showing it makes its fields then. The search text is not searched in hidden columns, so a row does not match on a value the user can not see, but the conditions of the filter on them still apply and the advanced search has them. The rows still sort by them.

### Types

The layout, the sort and the filter are typed by the column keys of the list, `ListLayout<"name" | "age">`, `ListSort<"name" | "age">` and `ListFilter<"name" | "age">`, so a column the list does not have is a type error. A state of them is made with the keys. A state of plain `ListLayout`, `ListSort` or `ListFilter` takes any column, so it is not accepted.

## The menu of the list

The list has a context menu of its own, a group of lines each:

1. With sub rows, "Open all", and "Close all" while a row is open.
2. In multi mode, "Select all" and "Deselect all".
3. With `search_menu`, the lines of the search, see [The search menu](#the-search-menu).
4. "Columns…", which opens the [panel of the columns](#the-panel-of-the-columns), unless the layout is a read only state or there is nothing to move or hide.

Every line of the menus of the list has an icon. It opens for a right click on any part of the list without a menu of its own: the headers, the titles with the lines of the sort and of the column in front, see [Sort](#sort) and [Layout of the columns](#layout-of-the-columns), the search bar and the cells of the column search, their text inputs included, the space below the rows, a sub row without a menu, like an invalid one, and the add rows and error rows of sub rows. Rows put their own lines in front of it, see [Row menu](#row-menu). A list with none of these still takes the right clicks on it, the menu has no lines then and nothing opens, so the menu of the browser never opens on a list.

## Selection

The `selection` configuration lets the user select rows. It adds a column in front of the rows, with radio buttons in single mode and checkboxes in multi mode, so selection works on touch without modifier keys. Single mode with sub rows has no such column, a click on the row selects it and the key field takes the keyboard, so radio buttons would only take space.

The selected keys are the `selected` input, an input the user changes, like the value of a form element:

- **A fixed value** is where the selection starts, the list keeps the user's changes itself.
- **A writable state** is written when the user changes the selection, so several lists, or any other element, can share one state.
- **A read only state** is only shown, a change by the user is refused with "Selection read only" at the row, an error of kind `list.errors.SELECTION_READ_ONLY`.
- **Not given**, the list starts with nothing selected and keeps the selection itself.

```ts
const selected = state.ok_w<number[]>([]);
const container = list.container(
  { transform, selection: { mode: "multi", key: (user) => user.id } },
  { columns, rows: users, selected },
);

selected.sub((keys) => console.log("selected", keys.value));
selected.write([1, 4]); // selects the rows with these keys
```

Options:

- `mode`: `"single"` (radio buttons, none with sub rows) or `"multi"` (checkboxes). In multi mode the header checkbox selects all rows or clears, and shows whether some or all rows are selected, and the [menu of the list](#the-menu-of-the-list) has "Select all" and "Deselect all". In single mode the header cell is empty.
- `key`: the identity of the data of a row. Defaults to the data itself. Give a key whenever the data can be equal between rows, like primitives, or is replaced by new objects on updates. Keys must be unique among all rows, sub rows included.

A row with `selectable: false` in its row options, or an invalid row, can not be selected. Its radio button or checkbox cell is empty, and trying to select it shows "Not selectable" at the row, an error of kind `list.errors.NOT_SELECTABLE`.

A row that can not be selected but can be opened, like a folder in a tree where only the entries are picked, opens and closes with a click on the row or space in its key field instead, without a warning. Only the first click of a double click counts, so a double click opens it and leaves it open. A click on its radio button or checkbox cell still warns.

### The state

- The list shows a row as selected when its key is in the state. Keys without a visible row are kept in the state, they show as soon as their row is visible again, for example when its parent is opened, or the row comes back in the data.
- The list writes the state only on user actions, never on its own. Rows that are removed, closed away, hidden by the search, become invalid or unselectable, or get another key do not change the state.
- Writes use array write instructions, so only the changed keys are sent and only their rows are touched: a toggle writes a `push` or `delete`, while a plain click, a range and single mode replace the selection with a `fresh` array. The bound state must apply these instructions, which local writable states like `state.ok_w` do.
- A toggle or ctrl shift range keeps the keys the list does not show, so lists showing different rows can share a state. Select all replaces the selection with all visible selectable rows of the list, deselect all and escape clear the whole selection.
- The rows show a change when the state gives it back, so a state that rejects a write, or writes asynchronously, is shown as it is. The nice text of the error of a rejected write is shown at the row as the validation message of the browser. An error of the state shows nothing selected.
- The state is attached while the list is in the document, like other element states.
- `set({ selected })` swaps the state, and a fixed value gives the list a selection of its own again.

The selection follows the data, not the row elements. When a whole new array reuses row elements by position, each row shows the selection of its new key.

### Input

| Input                         | single                                                        | multi                                      |
| ----------------------------- | ------------------------------------------------------------- | ------------------------------------------ |
| click                         | select only it                                                | select only it                             |
| ctrl click                    | toggle                                                        | toggle                                     |
| shift click                   | select only it                                                | select the range from the last clicked row |
| ctrl shift click              | select only it                                                | add the range                              |
| radio button / checkbox click | select only it                                                | toggle                                     |
| right click                   | only opens the menu of the row, the selection does not change | same                                       |

The keyboard works in the key field (lists with sub rows), or else in the radio button or checkbox cell:

- Arrow up and down only move the focus, the selection changes with space.
- Shift with arrows extends the range (multi).
- Space selects only the focused row in single mode, and toggles it in multi mode or with ctrl.
- Enter opens and closes sub rows. Right and left open and close.
- Ctrl+A selects all visible rows (multi). Escape clears.

### Row menu

The list adds lines in front of the row's own `context_menu`, each group with a divider after it:

1. In lists with sub rows, "Open" or "Close" for a row that can be opened, not for a row with a read only `opened` state, then "Open all", and "Close all" while a row is open.
2. "Select" or "Deselect" for a selectable row, then in multi mode "Select all" and "Deselect all".
3. The lines to sort by the column of the cell that was right clicked, or by the key field, see [Sort](#sort).
4. "Hide column" for the column of the cell, and "Columns…", see [Layout of the columns](#layout-of-the-columns).
5. With `search_menu`, the lines of the search, see [The search menu](#the-search-menu).
6. The row's own lines.

Groups 1, 2, 5 and "Columns…" without the lines of the row are the [menu of the list](#the-menu-of-the-list), so every row has them.

Nothing has to be done for it, `context_menu` stays a menu or a function giving an option of a menu.

The menu is combined with `ctm.combine` of the context menu module when it opens, so it shows the open state and the selection at that moment (also for an `openable` state), and rows that are never right clicked cost nothing. A right click never changes the selection by itself, so the row line says "Select" or "Deselect" by the state of the row. A row with nothing to select, in a list without a menu of its own, without a column or key field to sort by and without columns the user can move or hide, uses its own menu as it is, and has no menu without one.

## Search

The `search` input is the text the rows are searched for, an input the user changes, like the selected keys:

- **A fixed value** is where the search starts, the search bar changes it.
- **A writable state** is written by the search bar, so a search field elsewhere in the app can share the state.
- **A read only state** is only followed, the search bar is locked.
- **Not given**, the list starts without a search.

`search_bar: true` shows a bar with a text input and a clear button above the list, the header sticks below it and escape clears it. Without the bar the search still applies, so the app can put its own field anywhere. With `search_menu` the user shows and hides the bar from the menu, so `search_bar` is an input the user changes like the others: a writable state is written, a read only state has no line. An empty or blank text shows every row, otherwise the text is matched as part of a value, ignoring case.

The search waits until the text has not changed for the `search_delay` of the configuration, 200 ms by default, so typing searches once the user pauses instead of at every key. The first text of the input, and enter, the clear button and escape in the bar, search right away. `search_delay: 0` searches at every change.

```ts
const text = state.ok_w("");
list.container(config, {
  columns,
  rows: users,
  search: text,
  search_bar: true,
});
```

### What matches

Each row answers with its `search` row option, a function of the query that gives:

- What `query.match(values, key)` found: the row matches, and the columns and the key field text it found the text in are highlighted.
- `"match"`: the row matches without highlighting anything, like for text it does not show.
- `"below"`: the row does not match, but something below it does. The list opens it for the search and filters its sub rows by their own answers.
- `"none"`: the row is hidden.

A row that matches is shown as it is, its sub rows are not filtered when it is open.

A row without the option matches when the text is in one of its values or in its key field text, which are highlighted, and the search never opens it. The values of [hidden columns](#layout-of-the-columns) are left out of the text search, also those an answer gives to `query.match`. Strings and numbers are matched as text, a state by its value, and anything else only through the `search_value(value)` option of its column, which gives a string or number for it, or a state of one, like the name of an object a node field shows. States are followed while the list searches, see [Live values](#live-values). The value of an enum column with `choices` is matched by the name of its choice.

A value can also be given as `{ value, text }`, a value shown as a text: the search text matches the text and conditions check the value, the way an enum value is shown by its name.

The list never opens rows to search them, it has no rows for sub rows that are not open, while the app has the data. So in a tree, rows below closed rows are only found through the `search` option. `query.match(values, key)` matches the text the way the list does, also for data without a row. `values` are by column key, so the answer can return what it found, and it gives `undefined` when nothing has the text:

```ts
const found_below = (folder: Folder, query: ListSearchQuery): boolean =>
  folder.children.some(
    (child) => query.match({}, child.name) || found_below(child, query),
  );

list.container(
  {
    transform: (folder: Folder) =>
      ok({
        openable: folder.children.length > 0,
        key_field: { text: folder.name },
        sub_rows: () => folder.children,
        search: (query) =>
          query.match({}, folder.name) ??
          (found_below(folder, query) ? "below" : "none"),
        values: {},
      }),
    sub_rows: true,
  },
  { columns: {}, rows: folders, search: text, search_bar: true },
);
```

An answer can also give the columns itself, `{ columns: ["name"], key: true }`. A row opened for what is below it highlights nothing.

The values and the key text given to `query.match` can be states, it reads them by their value. While a row answers, the list follows the states its answer gives to `match`, and asks the row again when one changes, see [Live values](#live-values). Give the states themselves, like `query.match({}, child.name)` with `name` a state, not `child.name.ok()`, which the list can not see.

### Live values

A row without a `search` option follows the states it reads while the list searches, and answers again at the next frame when one changes, so it shows or hides and its highlights move:

- a value given as a state, in a column without `search_value`, by the value of the state;
- a state returned by `search_value`;
- the text of the key field given as a state, while the search has text.

While the search has no text, a row reads only the columns of the conditions, so it follows only their states. An error of a state, or an async state without a value yet, is no value. The list stops following the states once the search ends.

A row with a `search` option follows the states its answer gives to `query.match`, the list asks the row again when one changes. It only reads the states that decided the answer, an answer that stops at the first child that matches follows the children up to that one, which is enough to see the answer change. A state the answer reads another way, like `size.ok() > 5`, is not followed, the row then answers again when the text or its data changes.

Rows do not disappear or show up under the user, the same way as sorted rows do not move, see [Live sorting](#live-sorting):

- **The row with the focus** keeps its answer, so it stays shown while the user types in it, until the focus leaves it. A change of its data waits too.
- **While a pointer is pressed** anywhere on the list, no row shows or hides until it is let go.

A changed search applies to every row at once. The changes of states are applied once a frame, together with the sort, with the same wait after a slow frame.

### Rows the search opens

- The search opens level by level, and stops after opening 1000 rows with a warning at the bar, like open all, so an answer that keeps finding something below can not freeze the app.
- Opening for the search is not the user's, it does not write `opened` states. When the search no longer finds something below a row it opened, the row closes again, unless its `opened` state is true. Rows that were open before the search stay open.
- A row the user closes stays closed until the text changes.

### Hidden rows

- Hidden rows leave the selection like rows that are closed away, their keys stay in the state and show as selected again when the search clears. Select all selects only the rows that are shown.
- The arrow keys and open all skip them, and alt with the arrow keys moves a row past them.
- Invalid rows are hidden while searching, and "No matches" shows while nothing matches.
- The rows that are shown keep alternating their backgrounds, see [Look](#look).

### Column search

The `filter` input holds conditions on the values of the columns. A row matches when it meets every condition and has the search text, and only the text is highlighted. It is plain JSON typed by the column keys of the list, so the app can store it in a state and restore it, and conditions of columns the list does not have are left out, like after an update of the app:

```ts
const filter = state.ok_w<ListFilter<"name" | "age" | "active">>({
  conditions: [
    { column: "age", type: "number", op: ">=", value: 30 },
    { column: "name", type: "string", op: "contains", value: "an" },
  ],
});
```

| `type`   | `op`                                                         | `value`                                               |
| -------- | ------------------------------------------------------------ | ----------------------------------------------------- |
| `string` | `contains`, `not_contains`, `is`, `is_not`, `starts`, `ends` | text, ignoring case                                   |
| `number` | `=`, `!=`, `<`, `<=`, `>`, `>=`                              | number                                                |
| `number` | `between`, `not_between`                                     | `[from, to]`, both ends in the range, in either order |
| `bool`   | none                                                         | `true` or `false`                                     |
| `enum`   | `in`, `not_in`                                               | array of values                                       |

The conditions check the value the search reads from a column, see [What matches](#what-matches), and a row without a value of the type of a condition does not meet it.

The filter is a tree. Its `mode` says how its conditions combine: `"all"` of them are met, the default, `"any"` one of them, or `"none"` of them. A condition can also be a group, with a mode and conditions of its own, also groups, to any depth:

```ts
//Active, and younger than 20 or paused
const filter = state.ok_w<ListFilter<"name" | "age" | "active" | "status">>({
  conditions: [
    { column: "active", type: "bool", value: true },
    {
      type: "group",
      mode: "any",
      conditions: [
        { column: "age", type: "number", op: "<", value: 20 },
        { column: "status", type: "enum", op: "in", value: ["paused"] },
      ],
    },
  ],
});
```

None of a group is not the group: none of status paused or younger than 20 keeps the rows that are neither. An empty group is no condition, and a group left empty by leaving out conditions of columns the list does not have is left out with them. `filter` is an input the user changes like `search`: a writable state is written by the cells, a read only state locks them, a fixed value is where the list starts.

The `column_search` input shows a cell under the title of each column, by the `type` of the column, `column_string` gives `"string"`:

- `string` and `number`: a text input, the value typed after an operator, see below.
- `bool`: a press goes from any to yes to no and back.
- `enum`: a press folds the `choices` of the column down under the cell, over the rows, a press on one picks it or leaves it out, rows with one of the picked values show. They stay until a press outside, escape or another press on the cell, and fit in the list, turning to the left at its right side. The cell shows the names of the picked choices.
- A column without a type gets an empty cell.

The choices are the values by the name they are shown by, the shape of the list of an enum of the state module, so its value can be given as is:

```ts
const STATUS = { running: { name: "Running" }, stopped: { name: "Stopped" } };
list.column({
  title: "Status",
  type: "enum",
  choices: STATUS,
  field_gen: () => list.text_field(),
  field_apply: (field, status: keyof typeof STATUS) =>
    (field.text = STATUS[status].name),
});
```

The values are the keys, so they are strings, a row value written as a number matches the key it is written as.

A text or number cell starts with `~`, and focusing it puts the caret after it, so typing finds a similar value. Backspace and another operator change it, a value typed without one is `~`:

| Operator | Text column               | Number column                                |
| -------- | ------------------------- | -------------------------------------------- |
| `~`      | contains the text         | has the number as text, `4` finds 45 and 2.4 |
| `!~`     | does not contain the text | does not have the number as text             |
| `=`      | is the whole text         | is the number                                |
| `!=`     | is not the whole text     | is not the number                            |
| `^`      | starts with the text      |                                              |
| `$`      | ends with the text        |                                              |
| `>` `>=` |                           | is bigger, or bigger or the same             |
| `<` `<=` |                           | is smaller, or smaller or the same           |

Two numbers with `..` between them are a range with both ends in it: `30..50` is between, also after `=` or `~`, and `!=30..50` is not between, `!~` as well. A range can not be bigger or smaller.

Text is compared ignoring case. `≥ ≤ ≠`, single keys on the symbol page of the keyboard module, are the same as `>= <= !=`, and a comma is a decimal point. A value the cell can not read, like `=4x` or `>b` on text, shows in the error color and does not filter. What is typed stays as it is while it means the same, a condition from the app shows written with its operator, like `>=30`.

A cell means "and its condition": it edits the conditions of its column on the root of the filter while the root is all of them. A column with a condition in a group, or on a root of any or none, shows a summary ending in `…`, as more goes into it than the cell can show. A condition typed in a cell of a column without one goes on the root, and a root of any or none is first put in a group under all of them, so what it says stays the same. The cross of a cell clears its column in the whole tree.

Typing waits for the search delay, enter searches right away, escape and the cross clear a cell back to `~`. The cells do not change the widths of the columns. Conditions a cell can not edit, like a range the app gives, show as a summary after `&`, the sign of the advanced filter, like `& >=30, <=50`, with a cross that clears them. A press on the summary opens the [advanced search](#advanced-search), and so does `&` typed in a text or number cell, starting a new condition of its column. The enum cell has "Clear all" above its choices. `column_search` is an input the user changes too, the menu writes it. Without it the filter still applies, and a headless list shows only the cells.

A row answering the search itself gives `query.match` the values of the columns with conditions, a condition of a column `match` gets no value for is not met. In a tree that is also what decides whether something below a row meets them:

```ts
search: (query) =>
  query.match({ size: file.size }, file.name) ??
  (found_below(file, query) ? "below" : "none"),
```

`query.filter` gives the tree of conditions to an answer that checks them itself, only of columns the list has and without empty groups.

### The search menu

With `search_menu: true` in the configuration the [menu of the list](#the-menu-of-the-list) and the menus of the rows get the lines of the search:

- "Search bar", checked while the bar shows, a click shows or hides it, unless `search_bar` is a read only state. Hiding it also clears the search text, so no text that can not be seen stays.
- "Column search", checked while the cells show, a click shows or hides them, unless `column_search` is a read only state. It needs a shown column with a type to show them. Hiding them also clears the filter, so no filter that can not be seen stays.
- The checkmarks follow the states of the inputs, also while the menu is open.
- "Advanced search…", while there is a column with a type and the filter is not a read only state, see below.
- "Clear search", while there is a text or a filter the user can change, clears both.

### Advanced search

A dialog for what a cell can not make, like a range, `>=30` and `<=50` on one column, and for groups of conditions. It opens from the menu, from a press on the summary of a cell, from `&` typed in a text or number cell, and from `container.advanced_search(column?)` for a button of the app, given a column it starts a new condition of it.

It shows the filter as a tree of groups. A group has a header with its mode, "All of these", "Any of these" or "None of these", Add condition, Add group and a button that removes it with what is in it. Under the header are its conditions and groups, a nested group indented with a line down its left, in a collapser of `form`, whose Collapse button under them hides them, the button then shows a line of what is in it. The root is the whole filter, it can not be collapsed or removed.

A condition is a row: a dropdown of the columns with a type, a dropdown of the operators of the type, the value, and a button that removes the row. The operators are those of the cells, written with words, `>= at least`, with "between" and "not between" for numbers. The value is a text input for text and numbers, two for a range, yes or no for a bool, and the choices of an enum to pick several from. A row without a value is left out, and a group left empty with it. A condition of a column without a type or not in the list is shown as it is, it is kept, and its button removes it. Clear all removes everything.

It edits a copy: Apply, or enter in a value, writes the filter and closes, Cancel, escape and the close button close without changing it. It is a modal panel of `composition` in the document of the list, and gives the focus back to where it was when it closes. The panel fits the dialog until the user sizes it, then only the conditions scroll and the buttons stay at its bottom. A read only filter state does not open it.

## Sort

The `sort` input is the columns the rows are sorted by, an input the user changes, like the search:

- **A fixed value** is where the sort starts, the titles change it.
- **A writable state** is written when the user sorts, so the app can store it.
- **A read only state** is only followed, the titles do not sort and their menus have no sort lines.
- **Not given**, the rows start in the order of the data.

It is plain JSON, typed by the column keys of the list. The first column sorts the rows, each next one sorts the rows the ones before it find equal, and rows every column finds equal keep the order of the data, in both directions. An empty array shows the rows in the order of the data. Columns the list does not have or can not sort by are left out, like those of a sort stored before an update of the app, and a column given again counts once:

```ts
const sort = state.ok_w<ListSort<"name" | "age" | "city">>([
  { column: "city", direction: "asc" },
  { column: "age", direction: "desc" },
]);
list.container(config, { columns, rows: users, sort });
```

The user sorts with the titles:

- **A click on a title** sorts by its column alone, A to Z. A click on the title of the column the list sorts by alone turns it to Z to A, the next shows the order of the data again.
- **A shift click** adds the column after the columns that sort, a shift click on a column that sorts turns it, and after Z to A leaves it out.
- **The menu of a title** has "Sort A to Z" and "Sort Z to A", "Then sort A to Z" and "Then sort Z to A" while another column sorts, which put the column last, and "Clear sort" while the list sorts. A number column says 1 to 9 and 9 to 1. The lines come in front of the [menu of the list](#the-menu-of-the-list).
- **The menu of a cell** has the same lines for the column of the cell, the key field for the key field, after the lines to open and select the row and before the search lines and the menu of the row. A cell of a column that can not be sorted has only "Clear sort", and cells outside the columns, like the checkbox, have none.
- **The icon after a title** shows the direction, `icon_sort_a_z_rounded` and `icon_sort_z_a_rounded`, or the digits of `icon_sort_1_9_rounded` and `icon_sort_9_1_rounded` for a number column. While several columns sort, it shows the place of the column, 1, 2 and so on.

A headless list has no titles, the user sorts it with the menus of its cells.

### The key field

In a list with sub rows the key field sorts by its text, as a string, with the column name `#key`. A key of a column can not start with `#` without quotes, so it is no column. The header of the key column sorts like a title, the open all and close all buttons in it do not sort. In a list without sub rows, which has no key field, `#key` is left out.

```ts
const sort = state.ok_w<ListSort<"size">>([
  { column: "#key", direction: "asc" },
  { column: "size", direction: "desc" },
]);
```

### What it sorts by

A column can be sorted when it has a `type` or a `sort_value`, `sortable` on the column overrides that. A row sorts by the `sort_value(value)` of the column, else by its `search_value(value)`, else by the value as the search reads it, see [What matches](#what-matches):

- Strings in the order of the language, with the numbers in them by number, so `item 2` comes before `item 10`. Case only decides between strings that are otherwise the same.
- Numbers by number, and false before true.
- An enum value by the name of its choice, so the choices sort alphabetically.
- A value shown as a text, `{ value, text }`, by its text, as that is what the user sees, and in a number column by its value, so `"1.5 kW"` sorts by `1500`.
- An empty value, `undefined`, `null`, `NaN` or `""`, comes before every other value, so first A to Z and last Z to A. An invalid row has no values, it sorts as empty.

```ts
list.column({
  title: "Level",
  field_gen: () => list.text_field(),
  field_apply: (field, level: Level) => (field.text = level.name),
  //Sorted by its rank, not by its name
  sort_value: (level) => level.rank,
});
```

### Live sorting

A row follows the states it sorts by while the list sorts by them, and moves to its new place at the next frame:

- a value given as a state, in a column without `sort_value` or `search_value`, by the value of the state;
- a state returned by `sort_value`, for values that are not states themselves or should sort by something else, or else by `search_value`;
- the text of the key field given as a state.

An error of a state, or an async state without a value yet, sorts as empty. Plain values are read when the data or the sort changes, so a list without states follows nothing. The list stops following a state once it no longer sorts by its column.

```ts
//The field follows the state under a key, so a field given another state stops following the one before
const LOAD = Symbol("load");

list.column({
  title: "Load",
  type: "number",
  field_gen: () => list.number_field(),
  //The field shows the state, the list sorts by it, both follow it
  field_apply: (field, load: State<number>) =>
    field.attach_state_to_symbol(LOAD, load, (v) => {
      field.number = v.ok ? v.value : NaN;
    }),
});
```

The rows do not move away under the user:

- **The row with the focus**, like a row with an input the user types in, stays where it was sorted and keeps its old values in the sort, the other rows still move past it. It moves once the focus leaves it. The rows it is below stay too.
- **While a pointer is pressed** anywhere on the list, no row moves, so a click or a long press lands on the row it started on. The rows move once it is let go.

A change of the data of such a row waits the same way. A changed sort applies to every row at once.

Changed rows are placed once a frame, together. Placing rows makes the browser restyle every row of the list, on a list of thousands of rows that takes several frames. When placing took longer than about three frames, the list waits four times as long before it places rows again, so it uses at most about a quarter of the time and the page keeps reacting. With 5000 rows and 500 changes a second it places the rows about twice a second on a desktop computer, a slower computer places them less often.

### Sorted rows

- Sub rows are sorted inside their row by the same columns, a row moves with its sub rows.
- The arrow keys, shift click selection, open all and the tree lines follow the order shown. The rows alternate their backgrounds in the order shown, see [Look](#look).
- A row added to or changed in an array state goes to its place, the other rows stay where they are.
- Rows can not be moved while the list sorts, as the sort decides their order. Their handles are dimmed, see [Reorder](#reorder).
- A row with the focus in it, or in a row below it, is never taken out of the row box when the rows move, the other rows move around it, so it keeps the focus.

## Reorder

The `reorder` option adds a column of drag handles in front of the rows, before the selection column. Rows are moved by dragging their handle, or with alt and arrow up or down in the keyboard cell of the row: the key field, else the selection cell. A list without either has its handles take the keyboard, so its rows can be gone through with the arrow keys and moved with alt and them.

```ts
const group = list.drag_group<File>();
list.container(
  {
    transform,
    sub_rows: true,
    reorder: {
      group, // optional, lists of one group give rows to each other
      can_drop: (file, target) => target.parent?.kind !== "file",
    },
  },
  { columns, rows: files },
);
```

- Only rows in a writable array state can be moved, they show a handle. Rows of a plain array or a read only state have an empty handle cell.
- A row with `movable: false` in its row options has an empty handle cell too, it is neither dragged nor moved with the keys, but rows can be moved before and after it, past it with the keys, and in a multi mode drag it stays where it is.
- While the list sorts, the handles are dimmed and nothing moves rows, the sort decides the order, see [Sort](#sort).
- Like the selection, the list only writes the moves to the rows states, the rows move when the states give the change back. A rejected write leaves the rows where they are and shows the reason at the row, like the form elements do.
- A drop goes before or after a row, or into an openable row as its last sub rows. Dropping after an open row puts the rows first in its sub rows. Hovering into a closed row opens it after a moment, and a drop into it opens it. Below the last row drops at the end. Escape cancels a drag.
- Inside one parent a move is one `move` write. Moving to another parent or list first inserts into the target and then removes from the source, so a failed write can leave a row in both places but never loses it. If the app removes rows itself when they are added somewhere else, `no_remove: true` on the list the rows are dragged from makes it only insert.
- Dragging a selected row in multi mode moves all visible selected rows, in their order. Rows next to each other in one parent move with one write. Sub rows of a dragged row move with it.
- A row can not be dropped into itself or its sub rows. `can_drop(data, target)` decides the rest, `target.parent` is the data of the row the rows go into, undefined for the top level, and `target.list` the list.
- `list.drag_group<R>()` makes a group of lists that can give rows to each other. Only lists with exactly the same row type can join a group. Without a group rows only move inside their list.
- A row moved to another parent is a new row element, so its sub rows close.

## Look

The rows alternate their backgrounds, `list.colors.background.row_odd` and `row_even`, over every row shown in the order shown, sub rows included, so a parent and its first sub row never look alike. Selected rows get the `selected` class and the theme variables `list.colors.background.row_selected` and `row_selected_hover`. The cells the search found its text in are covered by `list.colors.background.found`, see through so the background of the row shows under it. The radio buttons, checkboxes and drag handles are glyphs of the bundled Material icon font, colored by `list.colors.icon.check` and `list.colors.icon.drag`. The drop line, the box around a row dropped into and the focus use `list.colors.focus.normal`. Dragged rows are dimmed until the move comes back from the state.
