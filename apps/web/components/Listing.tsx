import s from "./Listing.module.css";

export interface Line {
  n: number;
  code: string;
  /** The part of the line a change reaches. */
  mark?: string;
}

/** A few lines of source on listing paper, with the affected part highlighted. */
export function Listing({ file, href, lines }: { file: string; href?: string; lines: readonly Line[] }) {
  return (
    <figure className={s.figure}>
      <figcaption className={s.file}>{href ? <a href={href}>{file}</a> : file}</figcaption>
      <div className={s.scroll} tabIndex={0} role="region" aria-label={`Code from ${file}`}>
        <ol className={s.lines}>
          {lines.map(({ n, code, mark }) => {
            const [before, after] = mark ? code.split(mark) : [code, ""];
            return (
              <li key={n}>
                <span className={s.n}>{n}</span>
                <code>
                  {before}
                  {mark ? <mark>{mark}</mark> : null}
                  {after}
                </code>
              </li>
            );
          })}
        </ol>
      </div>
    </figure>
  );
}
