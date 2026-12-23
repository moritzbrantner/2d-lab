import { type SnapshotFrom, setup } from "xstate";

/**
 * What a visitor can do and what they must then see, written by hand. It imports
 * nothing from the site, so a wrong page cannot make its own expectation wrong.
 */

type Shown = {
  heading: string;
  /** Chosen values of the two menus on pages with a scene. */
  scene?: string;
  engine?: string;
  /** The chosen buttons, from the top. */
  pressed?: string[];
};

const map = { scene: "Navigate a dense map" };
const curves = { scene: "Draw curved figures" };
const canvas = { engine: "Canvas 2D" };
const lab = { engine: "Lab engine" };
const startPage = { heading: "Four ways to draw the same picture", ...map };
const check = (...pressed: string[]): Shown => ({ heading: "Curves", pressed });
const benchmarks = (pressed: string): Shown => ({
  heading: "What keeping shapes on the GPU saves",
  pressed: [pressed],
});

/** The addresses the journeys visit. Every other scene and image check uses the same pages. */
export const addresses: Record<string, Shown> = {
  "/": { ...startPage, ...canvas },
  "/?engine=lab": { ...startPage, ...lab },
  "/scenarios/retained-map/": { heading: map.scene, ...map, ...canvas },
  "/scenarios/retained-map/?engine=lab": { heading: map.scene, ...map, ...lab },
  "/scenarios/flat-stories-curves/": { heading: curves.scene, ...curves, ...canvas },
  "/scenarios/flat-stories-curves/?engine=lab": { heading: curves.scene, ...curves, ...lab },
  "/oracle/": { heading: "Does the lab engine draw the right picture?" },
  "/oracle/curves/": check("Swipe", "Lab engine and Vello"),
  "/oracle/curves/?with=skia": check("Swipe", "Lab engine and Skia"),
  "/oracle/curves/?view=toggle": check("One at a time", "Lab engine"),
  "/oracle/curves/?view=all": check("All six"),
  "/benchmarks/": benchmarks("Data sent"),
  "/benchmarks/?measure=vertices_built": benchmarks("Triangle corners built"),
  "/benchmarks/?measure=draw_calls": benchmarks("Draw calls"),
};

const path = (address: string) => address.split("?")[0]!;
const search = (address: string) => address.slice(path(address).length);

export type Event =
  | { type: "OPEN"; link: string; to: string }
  | { type: "PICK"; button: string; to: string }
  | { type: "SCENE"; option: string; to: string }
  | { type: "ENGINE"; option: string; search: string }
  | { type: "BACK" | "FORWARD" | "RELOAD" | "STOP" | "ANIMATE" | "MEASURE" };

export const events: Event[] = [
  { type: "OPEN", link: "Scenes", to: "/" },
  { type: "OPEN", link: "Image checks", to: "/oracle/" },
  { type: "OPEN", link: "Benchmarks", to: "/benchmarks/" },
  { type: "OPEN", link: "Curves", to: "/oracle/curves/" },
  { type: "SCENE", option: map.scene, to: "/scenarios/retained-map/" },
  { type: "SCENE", option: curves.scene, to: "/scenarios/flat-stories-curves/" },
  { type: "ENGINE", option: "Canvas 2D", search: "" },
  { type: "ENGINE", option: "Lab engine", search: "?engine=lab" },
  { type: "PICK", button: "Swipe", to: "/oracle/curves/" },
  { type: "PICK", button: "One at a time", to: "/oracle/curves/?view=toggle" },
  { type: "PICK", button: "All six", to: "/oracle/curves/?view=all" },
  { type: "PICK", button: "Lab engine and Skia", to: "/oracle/curves/?with=skia" },
  { type: "PICK", button: "Data sent", to: "/benchmarks/" },
  { type: "PICK", button: "Triangle corners built", to: "/benchmarks/?measure=vertices_built" },
  { type: "PICK", button: "Draw calls", to: "/benchmarks/?measure=draw_calls" },
  { type: "BACK" },
  { type: "FORWARD" },
  { type: "RELOAD" },
  { type: "STOP" },
  { type: "ANIMATE" },
  { type: "MEASURE" },
];

/** Longest history the model follows. */
const depth = 4;

type Context = { history: string[]; at: number; still: boolean };
const address = ({ history, at }: Context) => history[at]!;
const shown = (context: Context) => addresses[address(context)]!;

/** A stopped animation stays stopped until another page opens. */
function go(context: Context, next: Pick<Context, "history" | "at">): Context {
  const same = path(address(context)) === path(next.history[next.at]!);
  return { ...next, still: same && context.still };
}

function visit(context: Context, to: string): Context {
  if (to === address(context)) return context;
  const history = [...context.history.slice(0, context.at + 1), to];
  return go(context, { history, at: history.length - 1 });
}

function target(context: Context, event: Event): string | undefined {
  const here = address(context);
  switch (event.type) {
    case "OPEN":
      return event.link !== "Curves" || here === "/oracle/" ? event.to : undefined;
    case "PICK":
      // The two pictures are only chosen while swiping.
      return path(here) === path(event.to) &&
        (event.button !== "Lab engine and Skia" || shown(context).pressed?.[0] === "Swipe")
        ? event.to
        : undefined;
    case "SCENE":
      // Choosing the chosen option of a menu changes nothing, so a visitor cannot do it.
      return shown(context).scene && shown(context).scene !== event.option
        ? event.to + search(here)
        : undefined;
    case "ENGINE":
      return shown(context).engine && shown(context).engine !== event.option
        ? path(here) + event.search
        : undefined;
    default:
      return undefined;
  }
}

const site = setup({ types: { context: {} as Context, events: {} as Event } });
const move = (next: (context: Context, event: Event) => Context) =>
  site.assign(({ context, event }) => next(context, event));
const visits = {
  guard: ({ context, event }: { context: Context; event: Event }) => {
    const to = target(context, event);
    return to !== undefined && (to === address(context) || context.at + 1 < depth);
  },
  actions: move((context, event) => visit(context, target(context, event)!)),
};
const onScene = (context: Context) => shown(context).scene !== undefined;

export const machine = site.createMachine({
  context: { history: ["/"], at: 0, still: false },
  on: {
    OPEN: visits,
    PICK: visits,
    SCENE: visits,
    ENGINE: visits,
    BACK: {
      guard: ({ context }) => context.at > 0,
      actions: move((context) => go(context, { ...context, at: context.at - 1 })),
    },
    FORWARD: {
      guard: ({ context }) => context.at + 1 < context.history.length,
      actions: move((context) => go(context, { ...context, at: context.at + 1 })),
    },
    RELOAD: { actions: move((context) => ({ ...context, still: false })) },
    STOP: {
      guard: ({ context }) => onScene(context) && !context.still,
      actions: move((context) => ({ ...context, still: true })),
    },
    ANIMATE: {
      guard: ({ context }) => onScene(context) && context.still,
      actions: move((context) => ({ ...context, still: false })),
    },
    MEASURE: {
      guard: ({ context }) => onScene(context) && !context.still,
      actions: move((context) => ({ ...context })),
    },
  },
});

export type State = SnapshotFrom<typeof machine>;
export const addressOf = (state: State) => address(state.context);
/** What the visitor sees, without the history behind it. */
export const screenOf = (state: State) =>
  addressOf(state) + (state.context.still ? " standing still" : "");
