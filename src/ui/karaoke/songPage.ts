import { createContext } from "react";
import { phone } from "../ports/platform";

/** The parts of the lyrics stand on the page of the song and not in the full screen. */
export const OnSongPage = createContext(phone);
