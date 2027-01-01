import { translate } from "@/i18n";
import { useToastStore } from "@/ui/feedback/toastStore";
import type { SaveDocumentRequest } from "@/shell/nuvoShell";

/** Writes a list of songs or the statistics to a file: names and links, never the songs themselves. */
export async function exportDocument(request: SaveDocumentRequest): Promise<void> {
  const result = await window.nuvoShell?.saveDocument(request);
  if (result && "error" in result) useToastStore.getState().show({ message: translate("ui.export.failed"), variant: "error", description: result.error });
}
