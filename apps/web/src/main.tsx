import { StrictMode } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import "@takenotes/ui/tokens.css";
import "@takenotes/ui/dom.css";
import "./brand.css";
import "./App.css";
import { App } from "./App";
import { movedAddress, pageFromPath } from "./navigation";

const moved = () => location.pathname === "/" ? movedAddress(location.hash) : null;
const followMoved = () => { const address = moved(); if (address) location.replace(address); };
addEventListener("hashchange", followMoved);
if (moved()) followMoved();
else {
  const root = document.getElementById("root")!;
  const app = <StrictMode><App page={pageFromPath(location.pathname)} /></StrictMode>;
  if (!root.firstElementChild) createRoot(root).render(app); // the development server
  else {
    const built = root.cloneNode(true);
    // If a script fails, put the built page back: every word and link works without one.
    hydrateRoot(root, app, { onUncaughtError(error) { console.error(error); queueMicrotask(() => root.replaceWith(built)); } });
  }
}
