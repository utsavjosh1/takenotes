import type { JSX } from "react";
import { appZoom } from "./types";

/** Hover preview card: rendered excerpt + full-path footer (disambiguation). */
export function PreviewCard({ html, fullPath, x, y }: { html: string; fullPath: string; x: number; y: number }): JSX.Element {
  // The pointer is measured in screen pixels, the card in app pixels.
  const zoom = appZoom();
  const left = Math.max(8, Math.min(x / zoom, window.innerWidth / zoom - 330));
  const top = Math.max(8, Math.min(y / zoom + 16, window.innerHeight / zoom - 240));
  return (
    <div className="hover-preview" role="tooltip" style={{ left, top }}>
      <div className="hover-preview-body" dangerouslySetInnerHTML={{ __html: html }} />
      <div className="hover-preview-path" title={fullPath}>{fullPath}</div>
    </div>
  );
}
