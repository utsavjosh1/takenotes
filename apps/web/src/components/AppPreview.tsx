import { Segment } from "@takenotes/ui/dom";
import { useState } from "react";
import { appViews, type AppView, type Picture } from "../pictures";
import { useSiteTheme, type Theme } from "../theme";

const PHONE = "(max-width: 760px)";
const DARK = "(prefers-color-scheme: dark)";

/** A screenshot of the real app in the site's theme. Until the theme is known,
 * as in the built HTML, the browser picks by the computer's own setting. */
export function AppPicture({ picture, first = false }: { picture: Picture; first?: boolean }) {
  const theme = useSiteTheme();
  const wide = (t: Theme) => picture.mid ? `${picture.mid[t]} 1200w, ${picture.wide[t]} 2240w` : picture.wide[t];
  const narrow = (t: Theme) => picture.phone ? `${picture.phone[t]} 800w, ${picture.small![t]} 1200w` : picture.small![t];
  const narrowSizes = picture.phone ? "calc(100vw - 40px)" : undefined;
  const sizes = picture.mid ? "(max-width: 1200px) 92vw, 1088px" : undefined;
  const shown = theme ?? "light";
  return <picture>
    {theme === null && picture.small && <source media={`${PHONE} and ${DARK}`} srcSet={narrow("dark")} sizes={narrowSizes} width={picture.small.width} height={picture.small.height} />}
    {theme === null && <source media={DARK} srcSet={wide("dark")} sizes={sizes} />}
    {picture.small && <source media={PHONE} srcSet={narrow(shown)} sizes={narrowSizes} width={picture.small.width} height={picture.small.height} />}
    <img src={picture.mid?.[shown] ?? picture.wide[shown]} srcSet={picture.mid && wide(shown)} sizes={sizes} width={picture.width} height={picture.height} alt={picture.alt}
      loading={first ? "eager" : "lazy"} fetchPriority={first ? "high" : undefined} decoding="async" />
  </picture>;
}

/** The app, one screen at a time. */
export function AppPreview() {
  const [viewId, setViewId] = useState<AppView["id"]>("write");
  const view = appViews.find((v) => v.id === viewId) ?? appViews[0]!;
  return <div className="stage" id="preview">
    <Segment label="Choose a screen" options={appViews.map(({ id, label }) => ({ id, label }))} value={view.id} onChange={setViewId} />
    <AppPicture key={view.id} picture={view.picture} first />
  </div>;
}
