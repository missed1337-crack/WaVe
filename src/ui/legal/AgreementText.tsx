import type { JSX } from "react";
import { agreementIn, type Agreement } from "./agreement";
import styles from "./legal.module.css";

/** The whole agreement, numbered so that a point can be named. */
export function AgreementText({
  locale,
  terms = agreementIn(locale),
}: {
  locale: string;
  terms?: Pick<Agreement, "edition" | "intro" | "parts">;
}): JSX.Element {
  const { edition, intro, parts } = terms;
  return (
    <div className={styles.text}>
      <p className={styles.edition}>{edition}</p>
      {intro.map((line) => (
        <p key={line}>{line}</p>
      ))}
      <ol className={styles.parts}>
        {parts.map(({ title, points }) => (
          <li key={title}>
            <h3>{title}</h3>
            <ol>
              {points.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ol>
          </li>
        ))}
      </ol>
    </div>
  );
}
