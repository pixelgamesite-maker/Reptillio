import { memo, useId, useMemo } from "react";
import { geckoSvg, poseOpts, type GeckoPose, type Skin } from "../art/gecko";
import { itemSvg } from "../art/items";

/** The Reptilio gecko (see src/art/gecko.ts). `animated` adds idle breathing, blinking and a little sway. */
export const Gecko = memo(function Gecko({
  level,
  skin = "green",
  size = 200,
  pose = "idle",
  animated = false,
  walking = false,
  flip = false,
  className = "",
}: {
  level: number;
  skin?: Skin;
  size?: number;
  pose?: GeckoPose;
  animated?: boolean;
  /** CSS walk cycle (legs + arms) */
  walking?: boolean;
  flip?: boolean;
  className?: string;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const svg = useMemo(() => geckoSvg({ level, skin, uid, animated, flip, ...poseOpts(pose) }), [level, skin, uid, animated, flip, pose]);
  return (
    <span
      className={`gecko ${animated ? "is-alive" : ""} ${walking ? "is-walking" : ""} ${className}`}
      style={{ width: size, height: (size * 160) / 120 }}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
});

/** One of the six specimen items. */
export const ItemArt = memo(function ItemArt({ k, size = 56, className = "" }: { k: string; size?: number; className?: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const svg = useMemo(() => itemSvg(k, uid), [k, uid]);
  return <span className={`item-art ${className}`} style={{ width: size, height: size }} aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} />;
});
