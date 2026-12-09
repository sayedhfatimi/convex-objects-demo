import authSource from "../convex/auth.ts?raw";
import filesSource from "../convex/files.ts?raw";
import guardSource from "../convex/guard.ts?raw";
import hooksSource from "../convex/hooks.ts?raw";
import objectsSource from "../convex/objects.ts?raw";
import uploadsSource from "../convex/uploads.ts?raw";
import uploadPanelSource from "./Upload.tsx?raw";

export type Region = { file: string; source: string; region: string };

/** The code the page shows: excerpts of the real files the deployment runs. */
export const REGIONS: Region[] = [
  { file: "convex/auth.ts", source: authSource, region: "signup" },
  { file: "convex/guard.ts", source: guardSource, region: "signed-in" },
  { file: "src/Upload.tsx", source: uploadPanelSource, region: "use-upload" },
  { file: "convex/uploads.ts", source: uploadsSource, region: "start" },
  { file: "convex/uploads.ts", source: uploadsSource, region: "finish" },
  { file: "convex/files.ts", source: filesSource, region: "mine" },
  { file: "convex/files.ts", source: filesSource, region: "link" },
  { file: "convex/uploads.ts", source: uploadsSource, region: "replace" },
  { file: "convex/files.ts", source: filesSource, region: "remove" },
  { file: "convex/files.ts", source: filesSource, region: "note" },
  { file: "convex/objects.ts", source: objectsSource, region: "stores" },
  { file: "convex/files.ts", source: filesSource, region: "move" },
  { file: "convex/files.ts", source: filesSource, region: "capabilities" },
  { file: "convex/guard.ts", source: guardSource, region: "owns" },
  { file: "convex/hooks.ts", source: hooksSource, region: "hooks" },
];

/** The entries for the named regions, in the order given. */
export const regionsNamed = (...names: string[]): Region[] =>
  names.map((name) => {
    const found = REGIONS.find((r) => r.region === name);
    if (!found) throw new Error(`region ${name} not found`);
    return found;
  });
