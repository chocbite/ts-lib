import list, { type ListLayout } from "@chocbite/ts-lib-ui/list";
import { array_from_length } from "@chocbite/ts-lib/common";
import { ok } from "@chocbite/ts-lib/result";
import state, { type State, type StateOrVal } from "@chocbite/ts-lib/state";
import { box, code, controls, row, section } from "../../../helpers";
//The page shows its own code under each section
import source from "./columns.ts?raw";

//#region people_list
const NAMES = ["Ann", "Bob", "Dan", "Eve", "Ida", "Kim", "Lea", "Max", "Nora"];
const CITIES = ["Oslo", "Rome", "Kyiv", "Bern", "Lima", "Riga"];
const STATUS = {
  running: { name: "Running" },
  paused: { name: "Paused" },
  stopped: { name: "Stopped" },
};
type Status = keyof typeof STATUS;
const STATUSES = Object.keys(STATUS) as Status[];

interface Person {
  id: number;
  name: string;
  age: number;
  city: { name: string };
  active: boolean;
  status: Status;
  tag: string;
}
const person = (i: number): Person => ({
  id: i,
  name: `${NAMES[i % NAMES.length]} ${i + 1}`,
  age: 20 + ((i * 7) % 50),
  city: { name: CITIES[(i * 5) % CITIES.length] },
  active: i % 4 !== 0,
  status: STATUSES[(i * 2) % STATUSES.length],
  tag: ["red", "blue", "green"][i % 3],
});

const person_columns = () => ({
  //Can not be moved, so it stays first, in front of the columns the layout moves
  id: list.column({
    title: "Id",
    type: "number",
    align: "right",
    reorderable: false,
    field_gen: () => list.text_field(),
    field_apply: (field, id: number) => (field.text = String(id)),
  }),
  //Can not be hidden, the layout can still move it
  name: { ...list.column_string("Name"), hideable: false },
  age: list.column({
    title: "Age",
    type: "number",
    align: "right",
    init_width: 5,
    field_gen: () => list.text_field(),
    field_apply: (field, age: number) => (field.text = String(age)),
  }),
  city: list.column({
    title: "City",
    type: "string",
    field_gen: () => list.text_field(),
    field_apply: (field, city: { name: string }) => (field.text = city.name),
    search_value: (city) => city.name,
  }),
  active: list.column({
    title: "Active",
    type: "bool",
    field_gen: () => list.text_field(),
    field_apply: (field, active: boolean) =>
      (field.text = active ? "yes" : "no"),
  }),
  status: list.column({
    title: "Status",
    type: "enum",
    choices: STATUS,
    field_gen: () => list.text_field(),
    field_apply: (field, status: Status) => (field.text = STATUS[status].name),
  }),
  //Starts hidden, until the layout shows it
  tag: list.column({
    title: "Tag",
    type: "string",
    hidden: true,
    field_gen: () => list.text_field(),
    field_apply: (field, tag: string) => (field.text = tag),
  }),
});

/**The layout of the people list, typed by the keys of its columns, so a state of it only takes them */
type PersonLayout = ListLayout<keyof ReturnType<typeof person_columns>>;

function people_list(
  rows: StateOrVal<Person[]>,
  options: {
    layout?: StateOrVal<PersonLayout>;
    search?: StateOrVal<string>;
    search_bar?: boolean;
    column_search?: boolean;
  } = {},
  config: { headless?: boolean } = {},
) {
  return list.container(
    {
      transform: (p: Person) =>
        ok({
          values: {
            id: p.id,
            name: p.name,
            age: p.age,
            city: p.city,
            active: p.active,
            status: p.status,
            tag: p.tag,
          },
        }),
      search_menu: true,
      headless: config.headless,
    },
    { columns: person_columns(), rows, ...options },
  );
}
//#endregion

/**Shows the value of the layout state under the list, an entry a line */
function show_layout(parent: HTMLElement, layout: State<ListLayout<string>>) {
  const pre = parent.appendChild(document.createElement("pre"));
  pre.style.whiteSpace = "pre-wrap";
  layout.sub(
    (value) =>
      (pre.textContent = value.ok
        ? value.value.length
          ? value.value.map((entry) => JSON.stringify(entry)).join("\n")
          : "[]"
        : value.error.nice),
    true,
  );
}

//      _           __     ______  _    _ _______
//     | |        /\\ \   / / __ \| |  | |__   __|
//     | |       /  \\ \_/ / |  | | |  | |  | |
//     | |      / /\ \\   /| |  | | |  | |  | |
//     | |____ / ____ \| | | |__| | |__| |  | |
//     |______/_/    \_\_|  \____/ \____/   |_|
{
  const sec = section(
    "Layout state",
    "The layout is a writable state, shown under the list. Drag a title sideways: once the pointer has gone a few pixels the title dims, a label with it follows the pointer and a blue line through the titles and rows shows where it goes, it goes in front of the title past whose middle you let go. A click without moving still sorts, the click ending a move does not. Escape, or letting go far above or below the list, cancels. Near the left or right edge the list scrolls sideways. Id can not be moved, it stays first and nothing drops in front of it, its title does not drag. Name can not be hidden, Tag starts hidden. The buttons write layouts like the app would: the columns move and hide right away, the cells of the rows move, nothing flickers or loses its place in the scroll. Columns the layout does not name follow in their own order. Resize a title: the column follows the pointer, the state is written once you let go, with the widths the other columns had, so they keep them. A double click on a handle gives the column its own width again, Age has an init width of 5rem, the rest fit their content. The unknown column button writes a column the list does not have, it is left out, and kept at the end when you resize",
  );
  //#region layout_state
  const layout = state.ok_w<PersonLayout>([]);
  box(sec, "writable layout state", {
    width: "50rem",
    height: "16rem",
    display: "grid",
  }).appendChild(people_list(array_from_length(40, person), { layout }));
  show_layout(sec, layout);
  controls(sec, {
    "City and status first": () =>
      void layout.write([{ column: "city" }, { column: "status" }]),
    "Hide age and active": () =>
      void layout.write([
        { column: "age", hidden: true },
        { column: "active", hidden: true },
      ]),
    "Show tag first": () =>
      void layout.write([{ column: "tag", hidden: false }]),
    "Id last, it stays first": () =>
      void layout.write([
        { column: "name" },
        { column: "age" },
        { column: "city" },
        { column: "active" },
        { column: "status" },
        { column: "id" },
      ]),
    "Hide name, it stays": () =>
      void layout.write([{ column: "name", hidden: true }]),
    "Unknown column": () =>
      void layout.write([
        //Like a layout stored before an update of the app, the type only takes the columns of the list
        { column: "gone" as "tag", width: 3 },
        { column: "city" },
      ]),
    Reset: () => void layout.write([]),
  });
  //#endregion
  code(sec, source, "layout_state", "people_list");
}

{
  const sec = section(
    "Menus and the panel of the columns",
    "Right click a title: after the sort lines come Move left, Move right, the Width submenu, Hide column and Columns…, Id has no move lines and nothing moves in front of it, Name has no Hide column. Width: Age has an init width of 5rem, so it has Default, checked until another width is picked, the others start at Auto. Maximum content width makes City as wide as its widest city, Minimum width as narrow as its longest word, Auto shares the space left again. Resize a title and none is checked, the minimum and maximum columns keep their widths while another column is resized. The layout under the list shows the widths as auto, min and max. Right click a cell: Hide column for its column and Columns…, also in the headless list, which has no titles. Columns… opens a panel with every column in the order shown, hidden ones too: a switch shows or hides a column right away, the list behind changes, Name can not be hidden so it has no switch, drag the handles to move columns, also on touch, Id can not be dragged. Move a title of the list while the panel is open, the panel follows. Reset arranges the columns by their options, Tag hidden again. Close, escape and the close button close it. The two column list never hides its last column: hide one, the other has no Hide column, and Hide both from the app shows the first anyway",
  );
  //#region menus
  const layout = state.ok_w<PersonLayout>([]);
  const r = row(sec);
  const people = people_list(array_from_length(20, person), { layout });
  box(r, "titles and cells", {
    width: "44rem",
    height: "14rem",
    display: "grid",
  }).appendChild(people);
  box(r, "headless", {
    width: "36rem",
    height: "14rem",
    display: "grid",
  }).appendChild(
    people_list(array_from_length(20, person), {}, { headless: true }),
  );
  show_layout(sec, layout);
  controls(sec, {
    "Columns… from the app": () => people.arrange_columns(),
  });
  const pair = state.ok_w<ListLayout<"name" | "city">>([]);
  box(sec, "two columns, no sub rows", {
    width: "20rem",
    height: "8rem",
    display: "grid",
  }).appendChild(
    list.container(
      {
        transform: (p: Person) =>
          ok({ values: { name: p.name, city: p.city.name } }),
      },
      {
        columns: {
          name: list.column_string("Name"),
          city: list.column_string("City"),
        },
        rows: array_from_length(5, person),
        layout: pair,
      },
    ),
  );
  controls(sec, {
    "Hide both": () =>
      void pair.write([
        { column: "name", hidden: true },
        { column: "city", hidden: true },
      ]),
    "Show both": () => void pair.write([]),
  });
  //#endregion
  code(sec, source, "menus", "people_list");
}

{
  const sec = section(
    "Read only layout",
    "The layout is a read only state, the titles have no resize handles, also the key column of the tree. Only the buttons change the layout",
  );
  //#region read_only
  const layout = state.ok<PersonLayout>([
    { column: "status" },
    { column: "age", width: 8 },
  ]);
  box(sec, "read only state", {
    width: "50rem",
    height: "12rem",
    display: "grid",
  }).appendChild(
    people_list(array_from_length(20, person), { layout: layout.read_only }),
  );
  controls(sec, {
    "Status first, age 8rem": () =>
      layout.set_ok([{ column: "status" }, { column: "age", width: 8 }]),
    "Hide city": () => layout.set_ok([{ column: "city", hidden: true }]),
    Reset: () => layout.set_ok([]),
  });
  //#endregion
  code(sec, source, "read_only", "people_list");
}

//      _  ________ __     __
//     | |/ /  ____|\ \   / /
//     | ' /| |__    \ \_/ /
//     |  < |  __|    \   /
//     | . \| |____    | |
//     |_|\_\______|   |_|
{
  const sec = section(
    "Key field column",
    "A tree has the names in the key field. Resize the key column: the layout gets a #key entry with its width, it can not be moved or hidden. The buttons hide and show the size column of the open folders and their files too",
  );
  //#region key_column
  interface Entry {
    name: string;
    size?: number;
    kind: string;
    children?: Entry[];
  }
  const file = (name: string, size: number, kind: string): Entry => ({
    name,
    size,
    kind,
  });
  const folder = (name: string, children: Entry[]): Entry => ({
    name,
    kind: "folder",
    children,
  });
  const layout = state.ok_w<ListLayout<"size" | "kind">>([
    { column: "#key", width: 16 },
  ]);
  box(sec, "tree, key width in the layout", {
    width: "34rem",
    height: "16rem",
    display: "grid",
  }).appendChild(
    list.container(
      {
        transform: (entry: Entry) =>
          ok({
            openable: Boolean(entry.children),
            opened: true,
            sub_rows: entry.children ? () => entry.children! : undefined,
            key_field: { text: entry.name },
            values: { size: entry.size, kind: entry.kind },
          }),
        sub_rows: true,
      },
      {
        columns: {
          size: list.column({
            title: "Size",
            type: "number",
            align: "right",
            field_gen: () => list.text_field(),
            field_apply: (field, size: number | undefined) =>
              (field.text = size === undefined ? "" : `${size} kB`),
          }),
          kind: list.column_string("Kind"),
        },
        rows: [
          folder("Documents", [
            file("report.pdf", 120, "pdf"),
            folder("Old", [file("2019.txt", 4, "text")]),
          ]),
          folder("Music", [file("song.mp3", 3000, "audio")]),
          file("readme.md", 2, "text"),
        ],
        layout,
      },
    ),
  );
  show_layout(sec, layout);
  controls(sec, {
    "Hide size": () =>
      void layout.write([
        ...layout.ok().filter((entry) => entry.column !== "size"),
        { column: "size", hidden: true },
      ]),
    "Kind first": () =>
      void layout.write([
        ...layout.ok().filter((entry) => entry.column === "#key"),
        { column: "kind" },
      ]),
    Reset: () => void layout.write([]),
  });
  //#endregion
  code(sec, source, "key_column");
}

//       _____ ______          _____   _____ _    _
//      / ____|  ____|   /\   |  __ \ / ____| |  | |
//     | (___ | |__     /  \  | |__) | |    | |__| |
//      \___ \|  __|   / /\ \ |  _  /| |    |  __  |
//      ____) | |____ / ____ \| | \ \| |____| |  | |
//     |_____/|______/_/    \_\_|  \_\\_____|_|  |_|
{
  const sec = section(
    "Search and hidden columns",
    "City is hidden. Type oslo in the search bar: nothing matches, the text is not searched in a column you can not see. Show city: the rows with Oslo show, their cells highlighted, and city gets a cell in the column search. Clear the text, hide city and press City is Rome: a condition on the hidden column still filters, only the Rome rows stay. Advanced search from the menu still has city among its columns, with the condition",
  );
  //#region search
  const layout = state.ok_w<PersonLayout>([{ column: "city", hidden: true }]);
  const container = people_list(array_from_length(40, person), {
    layout,
    search_bar: true,
    column_search: true,
  });
  box(sec, "city hidden, search bar and column search", {
    width: "50rem",
    height: "16rem",
    display: "grid",
  }).appendChild(container);
  controls(sec, {
    "Show city": () => void layout.write([]),
    "Hide city": () => void layout.write([{ column: "city", hidden: true }]),
    "City is Rome": () =>
      container.set({
        filter: {
          conditions: [
            { column: "city", type: "string", op: "is", value: "rome" },
          ],
        },
      }),
    "No condition": () => container.set({ filter: { conditions: [] } }),
  });
  //#endregion
  code(sec, source, "search", "people_list");
}

//      __  __          _   ___     __
//     |  \/  |   /\   | \ | \ \   / /
//     | \  / |  /  \  |  \| |\ \_/ /
//     | |\/| | / /\ \ | . ` | \   /
//     | |  | |/ ____ \| |\  |  | |
//     |_|  |_/_/    \_\_| \_|  |_|
{
  const sec = section(
    "Many rows",
    "5000 rows. The buttons move and hide columns, the time from the change until the next frame is drawn shows next to them. Moving a column moves its cell in every row, showing one makes its fields, hiding one removes them",
  );
  //#region many_rows
  const r = row(sec);
  const took = document.createElement("span");
  controls(sec, {
    "5000 rows": () => {
      const layout = state.ok_w<PersonLayout>([]);
      box(r, "5000 rows", {
        width: "50rem",
        height: "20rem",
        display: "grid",
      }).appendChild(people_list(array_from_length(5000, person), { layout }));
      /**Writes the layout and shows how long until the frame after it is drawn */
      const timed = (next: PersonLayout) => {
        const start = performance.now();
        void layout.write(next);
        requestAnimationFrame(() =>
          setTimeout(
            () =>
              (took.textContent = `${Math.round(performance.now() - start)} ms`),
          ),
        );
      };
      controls(sec, {
        "Status first": () => timed([{ column: "status" }]),
        "City last": () =>
          timed([
            { column: "name" },
            { column: "age" },
            { column: "active" },
            { column: "status" },
            { column: "tag" },
            { column: "city" },
          ]),
        "Hide age": () => timed([{ column: "age", hidden: true }]),
        "Show tag": () => timed([{ column: "tag", hidden: false }]),
        Reset: () => timed([]),
      }).appendChild(took);
    },
  });
  //#endregion
  code(sec, source, "many_rows", "people_list");
}
