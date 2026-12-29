import type { JSX } from "react";
import { Cover, type CoverProps } from "../../components/Cover";
import { useFoundCover } from "../../ports/foundCover";

/** A song's cover in the statistics; one the history came without is looked up. */
export function SongCover({ id, src, ...rest }: Omit<CoverProps, "src"> & { id: string | undefined; src: string | null | undefined }): JSX.Element {
  return <Cover src={useFoundCover(id, src)} {...rest} />;
}
