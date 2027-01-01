import { agreementIn, type Terms } from "./agreement";
import { DEVELOPERS_EN, DEVELOPERS_RU } from "./developers";
import { INFO_EN, INFO_RU } from "./info";
import { PRIVACY_EN, PRIVACY_RU } from "./privacy";

export const PAPERS = ["agreement", "legal", "privacy", "developers"] as const;
export type Paper = (typeof PAPERS)[number];

const OTHERS = {
  legal: [INFO_RU, INFO_EN],
  privacy: [PRIVACY_RU, PRIVACY_EN],
  developers: [DEVELOPERS_RU, DEVELOPERS_EN],
} as const;

export function paperIn(paper: Paper, locale: string): Terms {
  return paper === "agreement" ? agreementIn(locale) : OTHERS[paper][locale.startsWith("ru") ? 0 : 1];
}

const written = ({ title, edition, intro, parts }: Terms): string =>
  [
    `# ${title}`,
    edition,
    ...intro,
    ...parts.flatMap((part, index) => [`## ${index + 1}. ${part.title}`, part.points.map((point, row) => `${index + 1}.${row + 1}. ${point}`).join("\n\n")]),
  ].join("\n\n");

/** The same texts next to the source code, for whoever comes there first. */
export const PAPER_FILES = { "LEGAL.md": "legal", "PRIVACY.md": "privacy", "CONTRIBUTING.md": "developers" } as const;
export const paperFile = (paper: Paper): string => `${written(paperIn(paper, "ru"))}\n\n---\n\n${written(paperIn(paper, "en"))}\n`;
