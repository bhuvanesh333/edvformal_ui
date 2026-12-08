declare module 'netlistsvg/built/Skin' {
  interface SkinModule {
    skin: unknown;
    getProperties(): {
      readonly constants?: boolean;
      readonly splitsAndJoins?: boolean;
      readonly layoutEngine?: unknown;
    };
  }
  const skin: SkinModule;
  export default skin;
}

declare module 'netlistsvg/built/FlatModule' {
  export class FlatModule {
    constructor(netlist: unknown);
    addConstants(): void;
    addSplitsJoins(): void;
    createWires(): void;
  }
}

declare module 'netlistsvg/built/elkGraph' {
  export function buildElkGraph(module: unknown): unknown;
}

declare module 'netlistsvg/built/drawModule' {
  export default function drawModule(graph: unknown, flatModule: unknown): string;
}

/** `onml` ships without bundled type declarations. */
declare module 'onml' {
  const onml: { p(xml: string): unknown; s(tree: unknown): string };
  export default onml;
}
