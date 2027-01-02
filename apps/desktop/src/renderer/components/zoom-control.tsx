import type { JSX } from "react";
import { Button, IconButton } from "@takenotes/ui/dom";

/** Bottom right of the graph and the canvas. */
export function ZoomControl({ zoom, fit, fitted }: { zoom: (factor: number) => void; fit: () => void; fitted: boolean }): JSX.Element {
  return (
    <div className="ovl ovl--zoom" role="group" aria-label="Zoom">
      <IconButton label="Zoom out" onClick={() => zoom(0.8)}>−</IconButton>
      <IconButton label="Zoom in" onClick={() => zoom(1.25)}>+</IconButton>
      <Button variant="ghost" size="sm" disabled={fitted} title="Show everything" onClick={fit}>Fit</Button>
    </div>
  );
}
