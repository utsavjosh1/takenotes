import { Button } from "@takenotes/ui/dom";
import { useState, type CSSProperties } from "react";
import { useSiteTheme } from "../theme";
import { pictures, sampleFile, type Picture } from "../site-content";

/** A screenshot of the real app, in the site's own theme. Phones get a narrower
 * app window where there is one, so its text stays readable. */
export function AppPicture({ picture, eager = false }: { picture: Picture; eager?: boolean }) {
  const theme = useSiteTheme();
  return <picture>
    {picture.small && <source media="(max-width: 760px)" srcSet={picture.small[theme]} width="1200" height="1500" />}
    <img src={picture.wide[theme]} width={picture.width} height={picture.height} alt={picture.alt} loading={eager ? undefined : "lazy"} decoding="async" />
  </picture>;
}

/** One note, two ways: the app on the left of the line, its file on the right. */
export function Compare() {
  const [at, setAt] = useState(56);
  return <figure className="compare" style={{ "--at": `${at}%` } as CSSProperties}>
    <figcaption>
      <Button variant="ghost" aria-pressed={at === 100} onClick={() => setAt(100)}>In the app</Button>
      <span>One note, two ways to see it. Drag the line.</span>
      <Button variant="ghost" aria-pressed={at === 0} onClick={() => setAt(0)}>As a file</Button>
    </figcaption>
    <div className="compare-frame">
      <AppPicture picture={pictures.write} eager />
      <div className="compare-file"><p>{sampleFile.path}</p><pre>{sampleFile.text}</pre></div>
      <input type="range" min="0" max="100" value={at} aria-label="Line between the app and the file" aria-valuetext={`${at}% app, ${100 - at}% file`} onChange={(event) => setAt(Number(event.target.value))} />
      <span className="compare-line" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m7 6-5 5 5 5M15 6l5 5-5 5" /></svg></span>
    </div>
  </figure>;
}
