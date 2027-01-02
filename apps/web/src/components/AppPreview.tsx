import { Segment } from "@takenotes/ui/dom";
import { useState } from "react";
import { useSiteTheme } from "../theme";
import { appViews, type AppView } from "../site-content";

/** Screenshots of the real app with made-up notes, one at a time, in the site's
 * own theme. Phones get a narrower app window, so its text stays readable. */
export function AppPreview() {
  const theme = useSiteTheme();
  const [viewId, setViewId] = useState<AppView["id"]>("write");
  const view = appViews.find((v) => v.id === viewId) ?? appViews[0]!;
  const picture = view.pictures[theme];
  return <figure className="app-preview">
    <div className="app-preview-bar">
      <Segment label="Choose a screen" options={appViews.map(({ id, label }) => ({ id, label }))} value={view.id} onChange={setViewId} />
      <figcaption>{view.caption}</figcaption>
    </div>
    <picture>
      <source media="(max-width: 760px)" srcSet={picture.small} width="1200" height="1500" />
      <img src={picture.wide} width="2240" height="1400" alt={view.alt} loading="lazy" decoding="async" />
    </picture>
  </figure>;
}
